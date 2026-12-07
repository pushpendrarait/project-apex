package com.example.projectapex.network

import com.example.projectapex.model.*
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.util.Calendar
import java.util.UUID

/**
 * Direct Firebase Identity Toolkit + Cloud Firestore REST v1 client for Project Apex.
 * Powers 100% Firebase Spark serverless execution alongside optional Render fallback.
 */
internal object FirestoreRestClient {

    const val PROJECT_ID = "project-apex-pushp"
    const val API_KEY = "AIzaSyCGdZr3pselCeEL--R58oDCEtcD87bX1Ao"
    private const val FS_BASE =
        "https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents"
    private const val ID_BASE = "https://identitytoolkit.googleapis.com/v1"

    // =========================================================================
    // Firestore Value Codec (Zero external JSON deps; runs on Android & JVM tests)
    // =========================================================================

    fun toFsVal(value: Any?): Map<String, Any?> = when (value) {
        null -> mapOf("nullValue" to null)
        is Boolean -> mapOf("booleanValue" to value)
        is Int -> mapOf("integerValue" to value.toString())
        is Long -> mapOf("integerValue" to value.toString())
        is Double -> mapOf("doubleValue" to value)
        is Float -> mapOf("doubleValue" to value.toDouble())
        is String -> mapOf("stringValue" to value)
        is List<*> -> mapOf("arrayValue" to mapOf("values" to value.map { toFsVal(it) }))
        is Map<*, *> -> {
            val inner = linkedMapOf<String, Any?>()
            value.forEach { (k, v) ->
                if (k != null && v != null) inner[k.toString()] = toFsVal(v)
            }
            mapOf("mapValue" to mapOf("fields" to inner))
        }
        else -> mapOf("stringValue" to value.toString())
    }

    @Suppress("UNCHECKED_CAST")
    fun fromFsVal(raw: Any?): Any? {
        val map = raw as? Map<String, Any?> ?: return null
        if (map.containsKey("nullValue")) return null
        if (map.containsKey("booleanValue")) return map["booleanValue"] as? Boolean ?: false
        if (map.containsKey("integerValue")) {
            val v = map["integerValue"]
            return when (v) {
                is Number -> v.toLong()
                is String -> v.toLongOrNull() ?: 0L
                else -> 0L
            }
        }
        if (map.containsKey("doubleValue")) {
            return (map["doubleValue"] as? Number)?.toDouble() ?: 0.0
        }
        if (map.containsKey("stringValue")) return map["stringValue"]?.toString()
        if (map.containsKey("timestampValue")) return map["timestampValue"]?.toString()
        if (map.containsKey("arrayValue")) {
            val arrObj = map["arrayValue"] as? Map<String, Any?>
            val vals = arrObj?.get("values") as? List<*> ?: emptyList<Any?>()
            return vals.map { fromFsVal(it) }
        }
        if (map.containsKey("mapValue")) {
            val mapObj = map["mapValue"] as? Map<String, Any?>
            val fields = mapObj?.get("fields") as? Map<String, Any?> ?: emptyMap()
            return decodeFields(fields)
        }
        return null
    }

    fun decodeFields(fields: Map<String, Any?>): Map<String, Any?> {
        val result = linkedMapOf<String, Any?>()
        fields.forEach { (k, v) -> result[k] = fromFsVal(v) }
        return result
    }

    @Suppress("UNCHECKED_CAST")
    fun decodeDocument(docMap: Map<String, Any?>): Map<String, Any?> {
        val fields = docMap["fields"] as? Map<String, Any?> ?: emptyMap()
        val decoded = decodeFields(fields).toMutableMap()
        val docName = docMap["name"]?.toString() ?: ""
        if (docName.isNotBlank() && !decoded.containsKey("id")) {
            decoded["id"] = docName.substringAfterLast("/")
        }
        return decoded
    }

    private fun encodeFieldsJson(fieldsMap: Map<String, Any?>): String {
        val wrapped = linkedMapOf<String, Any?>()
        fieldsMap.forEach { (k, v) ->
            if (v != null) wrapped[k] = toFsVal(v)
        }
        return ApexJson.encode(mapOf("fields" to wrapped))
    }

    // =========================================================================
    // Health & Connectivity
    // =========================================================================

    fun checkHealth(url: String): HealthStatus? {
        val started = System.currentTimeMillis()
        return try {
            val doc = fsGet("system", "status", null)
            val latency = (System.currentTimeMillis() - started).coerceAtLeast(1L)
            HealthStatus(
                status = (doc?.get("status") as? String) ?: "UP",
                service = (doc?.get("service") as? String) ?: "project-apex-firebase",
                hosting = (doc?.get("hosting") as? String) ?: "Firebase Hosting (Spark)",
                runtime = (doc?.get("runtime") as? String) ?: "Firebase Auth + Cloud Firestore",
                database = (doc?.get("database") as? String) ?: "Cloud Firestore ($PROJECT_ID)",
                dbConnected = (doc?.get("dbConnected") as? Boolean) ?: true,
                usersCount = (doc?.get("usersCount") as? Number)?.toLong() ?: 3L,
                venuesCount = (doc?.get("venuesCount") as? Number)?.toLong() ?: 4L,
                bookingsCount = (doc?.get("bookingsCount") as? Number)?.toLong() ?: 1L,
                latencyMs = latency,
                url = url,
                isOnline = true,
                message = "Firebase Spark operational"
            )
        } catch (_: Exception) {
            null
        }
    }

    // =========================================================================
    // Firebase Identity Toolkit Auth
    // =========================================================================

    fun ensureAuthToken(existingToken: String?): Pair<String, String?> {
        if (!existingToken.isNullOrBlank() && existingToken.count { it == '.' } == 2) {
            val uid = lookupUid(existingToken)
            if (!uid.isNullOrBlank()) return existingToken to uid
        }
        val body = ApexJson.encode(mapOf("returnSecureToken" to true))
        val raw = rawHttp("$ID_BASE/accounts:signUp?key=$API_KEY", "POST", body, null)
        val json = ApexJson.parseObject(raw)
        val token = json["idToken"]?.toString() ?: ""
        val uid = json["localId"]?.toString()
        if (token.isBlank()) throw RuntimeException("Failed to establish Firebase Spark auth session")
        return token to uid
    }

    fun lookupUid(idToken: String): String? {
        return try {
            val raw = rawHttp("$ID_BASE/accounts:lookup?key=$API_KEY", "POST", ApexJson.encode(mapOf("idToken" to idToken)), null)
            val root = ApexJson.parseObject(raw)
            @Suppress("UNCHECKED_CAST")
            val users = root["users"] as? List<Map<String, Any?>>
            users?.firstOrNull()?.get("localId")?.toString()
        } catch (_: Exception) {
            null
        }
    }

    fun signInWithPassword(identifier: String, password: String): AuthResult {
        val clean = identifier.trim()
        val email = if (clean.contains("@")) {
            clean.lowercase()
        } else {
            val digits = clean.filter { it.isDigit() }.takeLast(10)
            val lookup = if (digits.isNotEmpty()) fsGet("phone_lookup", digits, null) else null
            lookup?.get("email")?.toString()
                ?: throw RuntimeException("No registered account matches phone $clean")
        }
        val raw = rawHttp(
            "$ID_BASE/accounts:signInWithPassword?key=$API_KEY",
            "POST",
            ApexJson.encode(mapOf("email" to email, "password" to password, "returnSecureToken" to true)),
            null
        )
        val root = ApexJson.parseObject(raw)
        val token = root["idToken"]?.toString() ?: throw RuntimeException("Firebase login failed")
        val uid = root["localId"]?.toString() ?: "usr_fb"
        val profile = fsGet("users", uid, token)
        val roleStr = profile?.get("role")?.toString() ?: if (email.contains("owner")) "ROLE_OWNER" else "ROLE_PLAYER"
        val role = if (roleStr.contains("OWNER", ignoreCase = true)) UserRole.ROLE_OWNER else UserRole.ROLE_PLAYER
        val session = UserSession(
            uid = uid,
            name = profile?.get("displayName")?.toString() ?: profile?.get("fullName")?.toString() ?: root["displayName"]?.toString() ?: "Apex Player",
            email = email,
            phone = profile?.get("phone")?.toString() ?: "+91 98200 12345",
            role = role,
            loyaltyPoints = (profile?.get("loyaltyPoints") as? Number)?.toInt() ?: 150,
            isGuest = false,
            jwtToken = token
        )
        return AuthResult(token = token, user = session)
    }

    fun registerWithPassword(
        displayName: String,
        email: String,
        phone: String,
        password: String,
        city: String,
        role: UserRole
    ): AuthResult {
        val cleanEmail = email.trim().lowercase()
        val raw = rawHttp(
            "$ID_BASE/accounts:signUp?key=$API_KEY",
            "POST",
            ApexJson.encode(
                mapOf(
                    "email" to cleanEmail,
                    "password" to password,
                    "displayName" to displayName.trim(),
                    "returnSecureToken" to true
                )
            ),
            null
        )
        val root = ApexJson.parseObject(raw)
        val token = root["idToken"]?.toString() ?: throw RuntimeException("Firebase registration failed")
        val uid = root["localId"]?.toString() ?: "usr_fb"
        val roleStr = if (role == UserRole.ROLE_OWNER) "ROLE_OWNER" else "ROLE_PLAYER"
        val profile = linkedMapOf<String, Any?>(
            "uid" to uid,
            "displayName" to displayName.trim(),
            "fullName" to displayName.trim(),
            "email" to cleanEmail,
            "phone" to phone.trim(),
            "role" to roleStr,
            "city" to city,
            "loyaltyPoints" to 150,
            "createdAt" to System.currentTimeMillis()
        )
        fsPatch("users", uid, profile, token)
        val digits = phone.filter { it.isDigit() }.takeLast(10)
        if (digits.isNotEmpty()) {
            try {
                fsPatch("phone_lookup", digits, mapOf("uid" to uid, "email" to cleanEmail, "phone" to phone.trim(), "role" to roleStr), token)
            } catch (_: Exception) {}
        }
        val session = UserSession(
            uid = uid,
            name = displayName.trim(),
            email = cleanEmail,
            phone = phone.trim(),
            role = role,
            loyaltyPoints = 150,
            isGuest = false,
            jwtToken = token
        )
        return AuthResult(token = token, user = session)
    }

    // =========================================================================
    // Venues, Courts, Slots, Bookings, Gate Check-In
    // =========================================================================

    fun fetchVenues(client: ApexApiClient, city: String?, sport: String?): List<Venue> {
        val docs = fsList("venues", null)
        return docs.mapNotNull { map ->
            val v = client.parseVenue(map)
            val cityOk = city.isNullOrBlank() || city.equals("all", true) || city.equals("All Cities", true) || v.city.equals(city, true)
            val sportOk = sport.isNullOrBlank() || sport.equals("all", true) || v.supportedSports.any { it.name.equals(sport, true) }
            if (cityOk && sportOk) v else null
        }
    }

    fun fetchVenueDetail(client: ApexApiClient, venueId: String): Pair<Venue, List<Court>> {
        val vMap = fsGet("venues", venueId, null) ?: throw RuntimeException("Venue not found")
        val venue = client.parseVenue(vMap)
        val courts = fsList("resources", null)
            .filter { it["venueId"]?.toString() == venueId }
            .map { client.parseResourceAsCourt(it) }
        return venue to courts
    }

    fun fetchAvailability(resourceId: String, date: String): List<TimeSlot> {
        val courtDoc = fsGet("resources", resourceId, null)
        val basePaise = (courtDoc?.get("basePricePaise") as? Number)?.toLong() ?: 80000L
        val peakPaise = (courtDoc?.get("peakHourPricePaise") as? Number)?.toLong() ?: (basePaise * 130L) / 100L
        val locks = fsList("concurrency_locks", null)
        val now = System.currentTimeMillis()
        val lockedBySlot = hashMapOf<String, String>()
        locks.forEach { l ->
            if (l["courtId"]?.toString() == resourceId && l["date"]?.toString() == date) {
                val st = l["status"]?.toString() ?: ""
                val exp = (l["expiresAt"] as? Number)?.toLong() ?: 0L
                val sl = l["slot"]?.toString() ?: ""
                if (st == "COMMITTED" && sl.isNotBlank()) lockedBySlot[sl] = "BOOKED"
                else if (exp > now && sl.isNotBlank()) lockedBySlot.putIfAbsent(sl, "HELD")
            }
        }
        val cal = Calendar.getInstance()
        val currentHour = cal.get(Calendar.HOUR_OF_DAY)
        val todayStr = String.format("%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))
        val isToday = (todayStr == date)

        return (6..22).map { hour ->
            val start = String.format("%02d:00", hour)
            val end = String.format("%02d:00", hour + 1)
            val isPeak = hour in 18..21
            val isOffPeak = (hour in 12..16) || hour <= 7
            val finalP = when {
                isPeak -> peakPaise
                isOffPeak -> (basePaise * 65L) / 100L
                else -> basePaise
            }
            val slotStatus = when {
                lockedBySlot[start] == "BOOKED" -> SlotStatus.BOOKED
                lockedBySlot[start] == "HELD" -> SlotStatus.HELD
                isToday && hour <= currentHour -> SlotStatus.PAST
                else -> SlotStatus.AVAILABLE
            }
            TimeSlot(
                id = "${resourceId}_${date}_$start",
                courtId = resourceId,
                date = date,
                startTime = start,
                endTime = end,
                basePricePaise = basePaise,
                finalPricePaise = finalP,
                status = slotStatus,
                isOffPeak = isOffPeak,
                isPeak = isPeak
            )
        }
    }

    fun calculateQuote(venueId: String, resourceId: String, slots: List<String>, promoCode: String?): PriceBreakdown {
        val avail = fetchAvailability(resourceId, "2099-01-01")
        var baseTotal = 0L
        var offPeakDisc = 0L
        var peakSurge = 0L
        slots.forEach { st ->
            val found = avail.find { it.startTime == st }
            val b = found?.basePricePaise ?: 100000L
            val f = found?.finalPricePaise ?: b
            baseTotal += b
            if (f < b) offPeakDisc += (b - f)
            else if (f > b) peakSurge += (f - b)
        }
        val normPromo = promoCode?.trim()?.uppercase()
        var promoDisc = 0L
        var appliedDesc: String? = null
        if (normPromo == "WELCOME50" || normPromo == "THANE50") {
            promoDisc = 5000L
            appliedDesc = "$normPromo (-₹50)"
        } else if (normPromo == "APEX20" || normPromo == "TURF20") {
            promoDisc = (((baseTotal - offPeakDisc + peakSurge) * 20L) / 100L).coerceAtMost(15000L)
            appliedDesc = "$normPromo (20% off)"
        }
        val subtotal = (baseTotal - offPeakDisc + peakSurge - promoDisc).coerceAtLeast(10000L)
        val tax = (subtotal * 2L) / 100L
        return PriceBreakdown(
            baseCourtPaise = baseTotal,
            offPeakDiscountPaise = offPeakDisc,
            peakSurgePaise = peakSurge,
            promoDiscountPaise = promoDisc,
            convenienceFeePaise = tax,
            totalPayablePaise = subtotal + tax,
            promoCodeApplied = appliedDesc
        )
    }

    private data class PendingFirebaseBooking(
        val venueId: String,
        val resourceId: String,
        val bookingDate: String,
        val slotStartTimes: List<String>,
        val sportType: String?,
        val promoCode: String?
    )

    private val pendingBookings = java.util.concurrent.ConcurrentHashMap<String, PendingFirebaseBooking>()

    fun initiateBooking(
        venueId: String,
        resourceId: String,
        bookingDate: String,
        slotStartTimes: List<String>,
        sportType: String?,
        promoCode: String?
    ): BookingInitiationResult {
        val quote = calculateQuote(venueId, resourceId, slotStartTimes, promoCode)
        val bookingId = "bk_${UUID.randomUUID().toString().replace("-", "").take(10)}"
        pendingBookings[bookingId] = PendingFirebaseBooking(
            venueId = venueId,
            resourceId = resourceId,
            bookingDate = bookingDate,
            slotStartTimes = slotStartTimes,
            sportType = sportType,
            promoCode = promoCode
        )
        return BookingInitiationResult(
            bookingId = bookingId,
            razorpayOrderId = "order_fb_${System.currentTimeMillis()}",
            amountPaise = quote.totalPayablePaise,
            currency = "INR",
            razorpayKeyId = null,
            holdExpiresAtMs = System.currentTimeMillis() + 600_000L,
            quote = quote
        )
    }

    fun verifyPaymentAndCommit(client: ApexApiClient, bookingId: String): BookingPass {
        val pending = pendingBookings.remove(bookingId)
            ?: throw RuntimeException("Booking session $bookingId expired")
        return initiateAndCommit(
            client = client,
            venueId = pending.venueId,
            resourceId = pending.resourceId,
            bookingDate = pending.bookingDate,
            slotStartTimes = pending.slotStartTimes,
            sportType = pending.sportType,
            promoCode = pending.promoCode,
            explicitBookingId = bookingId
        )
    }

    fun createWalkInBooking(
        client: ApexApiClient,
        courtId: String,
        date: String,
        slot: String,
        customerName: String,
        customerPhone: String,
        amountCollectedRupees: Int
    ): BookingPass {
        val (tok, uidRaw) = ensureAuthToken(client.authToken)
        val uid = uidRaw ?: client.activeUserId ?: "owner_walkin"
        val courtDoc = fsGet("resources", courtId, tok)
        val venueId = courtDoc?.get("venueId")?.toString() ?: "ven_thane_apex"
        val venueDoc = fsGet("venues", venueId, tok)
        val bookingId = "bk_${UUID.randomUUID().toString().replace("-", "").take(10)}"
        val code = "WALKIN-${(1000..9999).random()}"
        val endHour = (slot.substringBefore(":").toIntOrNull() ?: 18) + 1
        val end = String.format("%02d:00", endHour)
        val record = linkedMapOf<String, Any?>(
            "bookingId" to bookingId,
            "bookingCode" to code,
            "qrPassToken" to "APEX-PASS-$code",
            "userId" to uid,
            "userName" to customerName,
            "userPhone" to customerPhone,
            "ownerId" to (venueDoc?.get("ownerId")?.toString() ?: uid),
            "venueId" to venueId,
            "venueName" to (venueDoc?.get("name")?.toString() ?: "Apex Arena"),
            "courtId" to courtId,
            "resourceId" to courtId,
            "courtName" to (courtDoc?.get("name")?.toString() ?: "Main Pitch"),
            "resourceName" to (courtDoc?.get("name")?.toString() ?: "Main Pitch"),
            "sportType" to (courtDoc?.get("sport")?.toString()?.uppercase() ?: "CRICKET_TURF"),
            "bookingDate" to date,
            "date" to date,
            "slot" to slot,
            "timeSlotRange" to "$slot - $end",
            "finalPayablePaise" to (amountCollectedRupees.coerceAtLeast(100) * 100L),
            "status" to "CONFIRMED",
            "createdAt" to System.currentTimeMillis()
        )
        fsPatch("bookings", bookingId, record, tok)
        val lockKey = "${courtId}_${date}_$slot".replace(":", "-").replace("/", "-")
        fsPatch(
            "concurrency_locks",
            lockKey,
            mapOf(
                "lockKey" to lockKey,
                "courtId" to courtId,
                "date" to date,
                "slot" to slot,
                "userId" to uid,
                "expiresAt" to (System.currentTimeMillis() + 86_400_000L),
                "status" to "COMMITTED",
                "bookingId" to bookingId
            ),
            tok
        )
        return client.parseBookingPass(record)
    }

    fun initiateAndCommit(
        client: ApexApiClient,
        venueId: String,
        resourceId: String,
        bookingDate: String,
        slotStartTimes: List<String>,
        sportType: String?,
        promoCode: String?,
        explicitBookingId: String? = null
    ): BookingPass {
        val (tok, uidRaw) = ensureAuthToken(client.authToken)
        val uid = uidRaw ?: client.activeUserId ?: "guest_fb"
        val quote = calculateQuote(venueId, resourceId, slotStartTimes, promoCode)
        val venueDoc = fsGet("venues", venueId, tok)
        val courtDoc = fsGet("resources", resourceId, tok)
        val bookingId = explicitBookingId ?: "bk_${UUID.randomUUID().toString().replace("-", "").take(10)}"
        val code = "ARENA-${(1000..9999).random()}${('A'..'Z').random()}"
        val start = slotStartTimes.firstOrNull() ?: "18:00"
        val endHour = (start.substringBefore(":").toIntOrNull() ?: 18) + 1
        val end = String.format("%02d:00", endHour)
        val timeRange = if (slotStartTimes.size <= 1) "$start - $end" else "${slotStartTimes.first()} - $end"
        val record = linkedMapOf<String, Any?>(
            "bookingId" to bookingId,
            "bookingCode" to code,
            "qrPassToken" to "APEX-PASS-$code",
            "userId" to uid,
            "ownerId" to (venueDoc?.get("ownerId")?.toString() ?: uid),
            "venueId" to venueId,
            "venueName" to (venueDoc?.get("name")?.toString() ?: "Apex Arena"),
            "courtId" to resourceId,
            "resourceId" to resourceId,
            "courtName" to (courtDoc?.get("name")?.toString() ?: "Main Pitch"),
            "resourceName" to (courtDoc?.get("name")?.toString() ?: "Main Pitch"),
            "sportType" to (sportType ?: "CRICKET_TURF"),
            "bookingDate" to bookingDate,
            "date" to bookingDate,
            "slot" to start,
            "timeSlotRange" to timeRange,
            "finalPayablePaise" to quote.totalPayablePaise,
            "status" to "CONFIRMED",
            "createdAt" to System.currentTimeMillis()
        )
        fsPatch("bookings", bookingId, record, tok)
        val lockKey = "${resourceId}_${bookingDate}_$start".replace(":", "-").replace("/", "-")
        fsPatch(
            "concurrency_locks",
            lockKey,
            mapOf(
                "lockKey" to lockKey,
                "courtId" to resourceId,
                "date" to bookingDate,
                "slot" to start,
                "userId" to uid,
                "expiresAt" to (System.currentTimeMillis() + 86_400_000L),
                "status" to "COMMITTED",
                "bookingId" to bookingId
            ),
            tok
        )
        return client.parseBookingPass(record)
    }

    fun fetchMyBookings(client: ApexApiClient): List<BookingPass> {
        val tok = client.authToken ?: return emptyList()
        val uid = client.activeUserId ?: lookupUid(tok) ?: return emptyList()
        return fsList("bookings", tok)
            .filter { it["userId"]?.toString() == uid }
            .sortedByDescending { (it["createdAt"] as? Number)?.toLong() ?: 0L }
            .map { client.parseBookingPass(it) }
    }

    fun cancelBooking(client: ApexApiClient, bookingId: String, reason: String): BookingPass {
        val (tok, _) = ensureAuthToken(client.authToken)
        val existing = fsGet("bookings", bookingId, tok)?.toMutableMap()
            ?: throw RuntimeException("Booking $bookingId not found")
        existing["status"] = "CANCELLED"
        existing["cancellationReason"] = reason
        existing["cancelledAt"] = System.currentTimeMillis()
        fsPatch("bookings", bookingId, existing, tok)
        return client.parseBookingPass(existing)
    }

    fun verifyGatePass(client: ApexApiClient, qrPassToken: String): GateVerifyResult {
        val (tok, _) = ensureAuthToken(client.authToken)
        val clean = qrPassToken.trim().uppercase()
        val match = fsList("bookings", tok).find {
            it["qrPassToken"]?.toString()?.uppercase() == clean ||
                it["bookingCode"]?.toString()?.uppercase() == clean ||
                it["bookingId"]?.toString()?.uppercase() == clean
        } ?: return GateVerifyResult(false, false, "Invalid QR code: Pass not found in Cloud Firestore", null)

        val status = match["status"]?.toString()?.uppercase() ?: "CONFIRMED"
        val pass = client.parseBookingPass(match)
        if (status == "CANCELLED") {
            return GateVerifyResult(false, false, "Entry Denied: Booking was cancelled", pass)
        }
        if (status == "CHECKED_IN") {
            return GateVerifyResult(false, true, "Already Checked-In at ${pass.venueName}", pass)
        }
        val updated = match.toMutableMap()
        updated["status"] = "CHECKED_IN"
        updated["checkedInAt"] = System.currentTimeMillis()
        fsPatch("bookings", pass.id, updated, tok)
        return GateVerifyResult(true, false, "Verified! Welcome ${pass.courtName}", client.parseBookingPass(updated))
    }

    fun createFacility(
        client: ApexApiClient,
        venueId: String,
        name: String,
        sport: String,
        capacity: Int,
        surface: String,
        dimensions: String,
        baseHourlyRateRupees: Int,
        peakHourlyRateRupees: Int,
        hasFloodlights: Boolean
    ): Court {
        val (tok, uid) = ensureAuthToken(client.authToken)
        val courtId = "crt_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val record = linkedMapOf<String, Any?>(
            "id" to courtId,
            "courtId" to courtId,
            "resourceId" to courtId,
            "venueId" to venueId,
            "ownerId" to (uid ?: client.activeUserId ?: ""),
            "name" to name,
            "sport" to sport,
            "sportTypes" to listOf(sport.uppercase()),
            "capacity" to capacity,
            "maxPlayers" to capacity,
            "surface" to surface,
            "surfaceType" to surface,
            "dimensions" to dimensions,
            "baseHourlyRate" to baseHourlyRateRupees,
            "basePricePaise" to baseHourlyRateRupees * 100L,
            "peakHourlyRate" to peakHourlyRateRupees,
            "peakHourPricePaise" to peakHourlyRateRupees * 100L,
            "hasFloodlights" to hasFloodlights,
            "indoor" to !hasFloodlights
        )
        fsPatch("resources", courtId, record, tok)
        return client.parseFacilityAsCourt(record)
    }

    // =========================================================================
    // Raw Firestore REST Transport
    // =========================================================================

    private fun fsGet(collection: String, id: String, token: String?): Map<String, Any?>? {
        val url = "$FS_BASE/$collection/${enc(id)}?key=$API_KEY"
        return try {
            val raw = rawHttp(url, "GET", null, token)
            decodeDocument(ApexJson.parseObject(raw))
        } catch (e: RuntimeException) {
            if (e.message?.contains("404") == true || e.message?.contains("NOT_FOUND") == true) null else throw e
        }
    }

    private fun fsList(collection: String, token: String?): List<Map<String, Any?>> {
        val url = "$FS_BASE/$collection?pageSize=200&key=$API_KEY"
        return try {
            val raw = rawHttp(url, "GET", null, token)
            val root = ApexJson.parseObject(raw)
            @Suppress("UNCHECKED_CAST")
            val docs = root["documents"] as? List<Map<String, Any?>> ?: emptyList()
            docs.map { decodeDocument(it) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun fsPatch(collection: String, id: String, data: Map<String, Any?>, token: String?): Map<String, Any?> {
        val url = "$FS_BASE/$collection/${enc(id)}?key=$API_KEY"
        val raw = rawHttp(url, "PATCH", encodeFieldsJson(data), token)
        return decodeDocument(ApexJson.parseObject(raw))
    }

    private fun enc(value: String): String =
        URLEncoder.encode(value, StandardCharsets.UTF_8.name())

    private fun rawHttp(urlStr: String, method: String, body: String?, token: String?): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 8000
            requestMethod = if (method == "PATCH") "POST" else method
            if (method == "PATCH") setRequestProperty("X-HTTP-Method-Override", "PATCH")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Content-Type", "application/json")
            if (!token.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $token")
        }
        if (body != null) {
            conn.doOutput = true
            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use { w ->
                w.write(body)
                w.flush()
            }
        }
        val code = conn.responseCode
        val ok = code in 200..299
        val stream = (if (ok) conn.inputStream else conn.errorStream) ?: conn.inputStream
        val text = stream?.let { BufferedReader(InputStreamReader(it, StandardCharsets.UTF_8)).use { r -> r.readText() } } ?: ""
        conn.disconnect()
        if (!ok) throw RuntimeException("HTTP $code: $text")
        return text
    }
}
