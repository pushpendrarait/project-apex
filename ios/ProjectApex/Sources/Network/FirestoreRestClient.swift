import Foundation

public enum FirestoreRestClient {
    public static let projectId = "project-apex-pushp"
    public static let apiKey = "AIzaSyCGdZr3pselCeEL--R58oDCEtcD87bX1Ao"
    private static let fsBase = "https://firestore.googleapis.com/v1/projects/\(projectId)/databases/(default)/documents"
    private static let idBase = "https://identitytoolkit.googleapis.com/v1"

    private struct PendingBooking: Sendable {
        let venueId: String
        let resourceId: String
        let bookingDate: String
        let slotStartTimes: [String]
        let sportType: String?
        let promoCode: String?
    }

    private static let lock = NSLock()
    private static var pendingBookings: [String: PendingBooking] = [:]

    // MARK: - Firestore Value Codec

    public static func toFsVal(_ value: Any?) -> Any {
        guard let value else { return ["nullValue": NSNull()] }
        if let b = value as? Bool { return ["booleanValue": b] }
        if let i = value as? Int { return ["integerValue": String(i)] }
        if let i64 = value as? Int64 { return ["integerValue": String(i64)] }
        if let d = value as? Double { return ["doubleValue": d] }
        if let s = value as? String { return ["stringValue": s] }
        if let arr = value as? [Any?] {
            return ["arrayValue": ["values": arr.map { toFsVal($0) }]]
        }
        if let dict = value as? [String: Any?] {
            var fields: [String: Any] = [:]
            for (k, v) in dict where v != nil {
                fields[k] = toFsVal(v)
            }
            return ["mapValue": ["fields": fields]]
        }
        return ["stringValue": String(describing: value)]
    }

    public static func fromFsVal(_ raw: Any?) -> Any? {
        guard let map = raw as? [String: Any] else { return nil }
        if map["nullValue"] != nil { return nil }
        if let b = map["booleanValue"] as? Bool { return b }
        if let i = map["integerValue"] {
            if let s = i as? String, let val = Int64(s) { return val }
            if let num = i as? NSNumber { return num.int64Value }
        }
        if let d = map["doubleValue"] as? NSNumber { return d.doubleValue }
        if let s = map["stringValue"] as? String { return s }
        if let ts = map["timestampValue"] as? String { return ts }
        if let arr = (map["arrayValue"] as? [String: Any])?["values"] as? [Any] {
            return arr.compactMap { fromFsVal($0) }
        }
        if let fields = (map["mapValue"] as? [String: Any])?["fields"] as? [String: Any] {
            return decodeFields(fields)
        }
        return nil
    }

    public static func decodeFields(_ fields: [String: Any]) -> [String: Any] {
        var result: [String: Any] = [:]
        for (k, v) in fields {
            if let decoded = fromFsVal(v) {
                result[k] = decoded
            }
        }
        return result
    }

    public static func decodeDocument(_ doc: [String: Any]) -> [String: Any] {
        let fields = doc["fields"] as? [String: Any] ?? [:]
        var out = decodeFields(fields)
        if out["id"] == nil, let name = doc["name"] as? String, let docId = name.split(separator: "/").last {
            out["id"] = String(docId)
        }
        return out
    }

    // MARK: - Domain Parsers

    private static func str(_ dict: [String: Any], _ key: String) -> String? {
        dict[key] as? String
    }

    private static func int64Val(_ dict: [String: Any], _ key: String, _ fallback: Int64) -> Int64 {
        if let v = dict[key] as? Int64 { return v }
        if let v = dict[key] as? Int { return Int64(v) }
        if let v = dict[key] as? Double { return Int64(v) }
        if let v = dict[key] as? String, let parsed = Int64(v) { return parsed }
        return fallback
    }

    private static func doubleVal(_ dict: [String: Any], _ key: String, _ fallback: Double) -> Double {
        if let v = dict[key] as? Double { return v }
        if let v = dict[key] as? Int64 { return Double(v) }
        if let v = dict[key] as? Int { return Double(v) }
        return fallback
    }

    private static func strArray(_ dict: [String: Any], _ key: String) -> [String] {
        (dict[key] as? [Any])?.compactMap { $0 as? String } ?? []
    }

    public static func parseVenue(_ map: [String: Any]) -> Venue {
        let rawCity = str(map, "city") ?? "Thane"
        let titleCity = rawCity.split(separator: " ").map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: " ")
        let sportStrings = strArray(map, "sportTypes").isEmpty ? strArray(map, "sports") : strArray(map, "sportTypes")
        let sports = Array(Set(sportStrings.map { SportType.fromApiName($0) })).sorted { $0.rawValue < $1.rawValue }
        let minPrice = int64Val(map, "minSlotPricePaise", int64Val(map, "startingPrice", 800) * 100)
        let locality = str(map, "locality") ?? str(map, "area") ?? "Central"
        let hasDiscounts = (map["hasActiveDiscounts"] as? Bool) ?? false
        return Venue(
            id: str(map, "venueId") ?? str(map, "id") ?? "ven_remote",
            name: str(map, "name") ?? "Apex Arena",
            area: locality,
            city: titleCity,
            rating: doubleVal(map, "rating", 4.8),
            reviewCount: Int(int64Val(map, "reviewCount", 120)),
            distanceKm: doubleVal(map, "distanceKm", 2.4),
            startingPricePaise: minPrice,
            supportedSports: sports.isEmpty ? [.CRICKET_TURF] : sports,
            address: str(map, "addressLine") ?? str(map, "address") ?? "\(locality), \(titleCity)",
            amenities: strArray(map, "amenities"),
            badge: hasDiscounts ? "⚡ OFFERS LIVE" : str(map, "badge")
        )
    }

    public static func parseCourt(_ map: [String: Any]) -> Court {
        let sportStrings = strArray(map, "sportTypes")
        let primary = SportType.fromApiName(sportStrings.first ?? str(map, "sport"))
        let basePaise = int64Val(map, "basePricePaise", int64Val(map, "baseHourlyRate", 1000) * 100)
        let peakPaise = int64Val(map, "peakHourPricePaise", (basePaise * 130) / 100)
        let isIndoor = (map["isIndoor"] as? Bool) ?? (map["indoor"] as? Bool) ?? false
        return Court(
            id: str(map, "resourceId") ?? str(map, "courtId") ?? str(map, "id") ?? "crt_remote",
            venueId: str(map, "venueId") ?? "",
            name: str(map, "name") ?? "Main Pitch",
            sportType: primary,
            capacity: Int(int64Val(map, "maxPlayers", int64Val(map, "capacity", 10))),
            surfaceType: str(map, "surfaceType") ?? str(map, "surface") ?? "Synthetic Turf",
            isIndoor: isIndoor,
            dimensions: str(map, "dimensions") ?? "100 x 60 ft",
            baseHourlyPricePaise: basePaise,
            peakHourlyPricePaise: peakPaise
        )
    }

    public static func parseBookingPass(_ map: [String: Any]) -> BookingPass {
        let statusRaw = (str(map, "status") ?? "CONFIRMED").uppercased()
        let status: BookingStatus = statusRaw.hasPrefix("CANCEL") ? .CANCELLED : (statusRaw == "CHECKED_IN" ? .CHECKED_IN : .CONFIRMED)
        let bId = str(map, "bookingId") ?? str(map, "id") ?? "bk_fb"
        let bCode = str(map, "bookingCode") ?? bId
        return BookingPass(
            id: bId,
            bookingCode: bCode,
            venueName: str(map, "venueName") ?? "Apex Arena",
            courtName: str(map, "resourceName") ?? str(map, "courtName") ?? "Turf Court",
            sportType: SportType.fromApiName(str(map, "sportType") ?? str(map, "sport")),
            date: str(map, "bookingDate") ?? str(map, "date") ?? "",
            timeSlotRange: str(map, "timeSlotRange") ?? "\(str(map, "slot") ?? "18:00") - 19:00",
            amountPaidPaise: int64Val(map, "finalPayablePaise", 0),
            status: status,
            createdAtMs: int64Val(map, "createdAt", Int64(Date().timeIntervalSince1970 * 1000)),
            refundAmountPaise: int64Val(map, "refundAmountPaise", 0),
            cancellationTier: str(map, "cancellationReason"),
            qrPassToken: str(map, "qrPassToken") ?? "APEX-PASS-\(bCode)"
        )
    }

    // MARK: - Health & Auth

    public static func checkHealth(url: String, session: URLSession = .shared) async -> HealthStatus? {
        let start = Date()
        guard let doc = try? await fsGet(collection: "system", id: "status", token: nil, session: session) else {
            return nil
        }
        let latency = max(1, Int64(Date().timeIntervalSince(start) * 1000))
        return HealthStatus(
            status: str(doc, "status") ?? "UP",
            service: str(doc, "service") ?? "project-apex-firebase",
            hosting: str(doc, "hosting") ?? "Firebase Hosting (Spark)",
            runtime: str(doc, "runtime") ?? "Firebase Auth + Cloud Firestore",
            database: str(doc, "database") ?? "Cloud Firestore (\(projectId))",
            dbConnected: (doc["dbConnected"] as? Bool) ?? true,
            usersCount: int64Val(doc, "usersCount", 3),
            venuesCount: int64Val(doc, "venuesCount", 4),
            bookingsCount: int64Val(doc, "bookingsCount", 1),
            latencyMs: latency,
            url: url,
            isOnline: true,
            message: "Firebase Spark operational"
        )
    }

    public static func ensureAuthToken(existing: String?, session: URLSession = .shared) async throws -> (String, String?) {
        if let existing, existing.split(separator: ".").count == 3,
           let uid = await lookupUid(idToken: existing, session: session) {
            return (existing, uid)
        }
        let body = try JSONSerialization.data(withJSONObject: ["returnSecureToken": true])
        let raw = try await rawHttp(urlStr: "\(idBase)/accounts:signUp?key=\(apiKey)", method: "POST", body: body, token: nil, session: session)
        let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
        guard let tok = json["idToken"] as? String, !tok.isEmpty else {
            throw ApexApiError.httpError(401, "Failed to establish Firebase guest session")
        }
        return (tok, json["localId"] as? String)
    }

    public static func lookupUid(idToken: String, session: URLSession = .shared) async -> String? {
        guard let body = try? JSONSerialization.data(withJSONObject: ["idToken": idToken]),
              let raw = try? await rawHttp(urlStr: "\(idBase)/accounts:lookup?key=\(apiKey)", method: "POST", body: body, token: nil, session: session),
              let json = try? JSONSerialization.jsonObject(with: raw) as? [String: Any],
              let users = json["users"] as? [[String: Any]],
              let first = users.first else {
            return nil
        }
        return first["localId"] as? String
    }

    public static func signInWithPassword(identifier: String, password: String, session: URLSession = .shared) async throws -> AuthResult {
        let clean = identifier.trimmingCharacters(in: .whitespacesAndNewlines)
        let email: String
        if clean.contains("@") {
            email = clean.lowercased()
        } else {
            let digits = String(clean.filter(\.isNumber).suffix(10))
            guard !digits.isEmpty,
                  let lookup = try? await fsGet(collection: "phone_lookup", id: digits, token: nil, session: session),
                  let resolved = str(lookup, "email") else {
                throw ApexApiError.httpError(404, "No registered account matches phone \(clean)")
            }
            email = resolved
        }

        let body = try JSONSerialization.data(withJSONObject: [
            "email": email,
            "password": password,
            "returnSecureToken": true
        ])
        let raw = try await rawHttp(urlStr: "\(idBase)/accounts:signInWithPassword?key=\(apiKey)", method: "POST", body: body, token: nil, session: session)
        let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
        guard let tok = json["idToken"] as? String else {
            throw ApexApiError.httpError(401, "Invalid credentials")
        }
        let uid = (json["localId"] as? String) ?? "usr_fb"
        let profile = try? await fsGet(collection: "users", id: uid, token: tok, session: session)
        let roleRaw = profile.flatMap { str($0, "role") } ?? (email.contains("owner") ? "ROLE_OWNER" : "ROLE_PLAYER")
        let role: UserRole = roleRaw.uppercased().contains("OWNER") ? .ROLE_OWNER : .ROLE_PLAYER
        let userSession = UserSession(
            uid: uid,
            name: profile.flatMap { str($0, "displayName") ?? str($0, "fullName") } ?? (json["displayName"] as? String) ?? "Apex Player",
            email: email,
            phone: profile.flatMap { str($0, "phone") } ?? "+91 98200 12345",
            role: role,
            loyaltyPoints: profile.map { Int(int64Val($0, "loyaltyPoints", 150)) } ?? 150,
            isGuest: false,
            jwtToken: tok
        )
        return AuthResult(token: tok, user: userSession)
    }

    public static func registerWithPassword(
        displayName: String,
        email: String,
        phone: String,
        password: String,
        city: String,
        role: UserRole,
        session: URLSession = .shared
    ) async throws -> AuthResult {
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let body = try JSONSerialization.data(withJSONObject: [
            "email": cleanEmail,
            "password": password,
            "displayName": displayName.trimmingCharacters(in: .whitespacesAndNewlines),
            "returnSecureToken": true
        ])
        let raw = try await rawHttp(urlStr: "\(idBase)/accounts:signUp?key=\(apiKey)", method: "POST", body: body, token: nil, session: session)
        let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
        guard let tok = json["idToken"] as? String else {
            throw ApexApiError.httpError(400, "Firebase registration failed")
        }
        let uid = (json["localId"] as? String) ?? "usr_fb"
        let roleStr = role == .ROLE_OWNER ? "ROLE_OWNER" : "ROLE_PLAYER"
        let profile: [String: Any] = [
            "uid": uid,
            "displayName": displayName.trimmingCharacters(in: .whitespacesAndNewlines),
            "fullName": displayName.trimmingCharacters(in: .whitespacesAndNewlines),
            "email": cleanEmail,
            "phone": phone.trimmingCharacters(in: .whitespacesAndNewlines),
            "role": roleStr,
            "city": city,
            "loyaltyPoints": 150,
            "createdAt": Int64(Date().timeIntervalSince1970 * 1000)
        ]
        _ = try? await fsPatch(collection: "users", id: uid, data: profile, token: tok, session: session)
        let digits = String(phone.filter(\.isNumber).suffix(10))
        if !digits.isEmpty {
            _ = try? await fsPatch(
                collection: "phone_lookup",
                id: digits,
                data: ["uid": uid, "email": cleanEmail, "phone": phone, "role": roleStr],
                token: tok,
                session: session
            )
        }
        let userSession = UserSession(
            uid: uid,
            name: displayName.trimmingCharacters(in: .whitespacesAndNewlines),
            email: cleanEmail,
            phone: phone.trimmingCharacters(in: .whitespacesAndNewlines),
            role: role,
            loyaltyPoints: 150,
            isGuest: false,
            jwtToken: tok
        )
        return AuthResult(token: tok, user: userSession)
    }

    // MARK: - Venues, Slots, Bookings & Gate Operations

    public static func fetchVenues(city: String?, sportType: String?, session: URLSession = .shared) async throws -> [Venue] {
        let docs = try await fsList(collection: "venues", token: nil, session: session)
        return docs.compactMap { doc in
            let v = parseVenue(doc)
            let cityOk = city == nil || city!.isEmpty || city!.caseInsensitiveCompare("all") == .orderedSame || city!.caseInsensitiveCompare("All Cities") == .orderedSame || v.city.caseInsensitiveCompare(city!) == .orderedSame
            let sportOk = sportType == nil || sportType!.isEmpty || sportType!.caseInsensitiveCompare("all") == .orderedSame || v.supportedSports.contains { $0.rawValue.caseInsensitiveCompare(sportType!) == .orderedSame }
            return (cityOk && sportOk) ? v : nil
        }
    }

    public static func fetchVenueDetail(venueId: String, session: URLSession = .shared) async throws -> (Venue, [Court]) {
        guard let vDoc = try await fsGet(collection: "venues", id: venueId, token: nil, session: session) else {
            throw ApexApiError.httpError(404, "Venue not found")
        }
        let courts = try await fsList(collection: "resources", token: nil, session: session)
            .filter { str($0, "venueId") == venueId }
            .map { parseCourt($0) }
        return (parseVenue(vDoc), courts)
    }

    public static func fetchAvailability(resourceId: String, date: String, session: URLSession = .shared) async throws -> [TimeSlot] {
        let courtDoc = try? await fsGet(collection: "resources", id: resourceId, token: nil, session: session)
        let basePaise = courtDoc.map { int64Val($0, "basePricePaise", 80_000) } ?? 80_000
        let peakPaise = courtDoc.map { int64Val($0, "peakHourPricePaise", (basePaise * 130) / 100) } ?? (basePaise * 130) / 100
        let locks = (try? await fsList(collection: "concurrency_locks", token: nil, session: session)) ?? []
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        var lockedSlots: [String: SlotStatus] = [:]
        for l in locks where str(l, "courtId") == resourceId && str(l, "date") == date {
            guard let sl = str(l, "slot") else { continue }
            let st = str(l, "status") ?? ""
            let exp = int64Val(l, "expiresAt", 0)
            if st == "COMMITTED" { lockedSlots[sl] = .BOOKED }
            else if exp > nowMs && lockedSlots[sl] == nil { lockedSlots[sl] = .HELD }
        }
        let cal = Calendar.current
        let comps = cal.dateComponents([.year, .month, .day, .hour], from: Date())
        let todayStr = String(format: "%04d-%02d-%02d", comps.year ?? 2026, comps.month ?? 1, comps.day ?? 1)
        let isToday = (todayStr == date)
        let currentHour = comps.hour ?? 0

        return (6...22).map { hour in
            let start = String(format: "%02d:00", hour)
            let end = String(format: "%02d:00", hour + 1)
            let isPeak = (18...21).contains(hour)
            let isOffPeak = (12...16).contains(hour) || hour <= 7
            let finalP = isPeak ? peakPaise : (isOffPeak ? (basePaise * 65) / 100 : basePaise)
            let slotStatus: SlotStatus
            if let mapped = lockedSlots[start] { slotStatus = mapped }
            else if isToday && hour <= currentHour { slotStatus = .PAST }
            else { slotStatus = .AVAILABLE }
            return TimeSlot(
                id: "\(resourceId)_\(date)_\(start)",
                courtId: resourceId,
                date: date,
                startTime: start,
                endTime: end,
                basePricePaise: basePaise,
                finalPricePaise: finalP,
                status: slotStatus,
                isOffPeak: isOffPeak,
                isPeak: isPeak
            )
        }
    }

    public static func calculateQuote(venueId: String, resourceId: String, slots: [String], promoCode: String?, session: URLSession = .shared) async -> PriceBreakdown {
        let avail = (try? await fetchAvailability(resourceId: resourceId, date: "2099-01-01", session: session)) ?? []
        var baseTotal: Int64 = 0
        var offPeakDisc: Int64 = 0
        var peakSurge: Int64 = 0
        for s in slots {
            let match = avail.first { $0.startTime == s }
            let b = match?.basePricePaise ?? 100_000
            let f = match?.finalPricePaise ?? b
            baseTotal += b
            if f < b { offPeakDisc += (b - f) }
            else if f > b { peakSurge += (f - b) }
        }
        let normPromo = promoCode?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        var promoDisc: Int64 = 0
        var promoDesc: String? = nil
        if normPromo == "WELCOME50" || normPromo == "THANE50" {
            promoDisc = 5_000
            promoDesc = "\(normPromo!) (-₹50)"
        } else if normPromo == "APEX20" || normPromo == "TURF20" {
            promoDisc = min(15_000, ((baseTotal - offPeakDisc + peakSurge) * 20) / 100)
            promoDesc = "\(normPromo!) (20% off)"
        }
        let subtotal = max(10_000, baseTotal - offPeakDisc + peakSurge - promoDisc)
        let tax = (subtotal * 2) / 100
        return PriceBreakdown(
            baseCourtPaise: baseTotal,
            offPeakDiscountPaise: offPeakDisc,
            peakSurgePaise: peakSurge,
            promoDiscountPaise: promoDisc,
            convenienceFeePaise: tax,
            totalPayablePaise: subtotal + tax,
            promoCodeApplied: promoDesc
        )
    }

    public static func initiateBooking(
        venueId: String,
        resourceId: String,
        bookingDate: String,
        slotStartTimes: [String],
        sportType: String?,
        promoCode: String?,
        session: URLSession = .shared
    ) async -> BookingInitiationResult {
        let quote = await calculateQuote(venueId: venueId, resourceId: resourceId, slots: slotStartTimes, promoCode: promoCode, session: session)
        let bookingId = "bk_\(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(10).lowercased())"
        let item = PendingBooking(venueId: venueId, resourceId: resourceId, bookingDate: bookingDate, slotStartTimes: slotStartTimes, sportType: sportType, promoCode: promoCode)
        lock.withLock { pendingBookings[bookingId] = item }
        return BookingInitiationResult(
            bookingId: bookingId,
            razorpayOrderId: "order_fb_\(Int64(Date().timeIntervalSince1970 * 1000))",
            amountPaise: quote.totalPayablePaise,
            currency: "INR",
            holdExpiresAtMs: Int64(Date().timeIntervalSince1970 * 1000) + 600_000,
            quote: quote
        )
    }

    public static func verifyPaymentAndCommit(bookingId: String, client: ApexApiClient, session: URLSession = .shared) async throws -> BookingPass {
        guard let pending = lock.withLock({ pendingBookings.removeValue(forKey: bookingId) }) else {
            throw ApexApiError.httpError(404, "Booking session \(bookingId) expired")
        }
        let (tok, resolvedUid) = try await ensureAuthToken(existing: client.authToken, session: session)
        let uid = resolvedUid ?? client.activeUserId ?? "guest_fb"
        let quote = await calculateQuote(venueId: pending.venueId, resourceId: pending.resourceId, slots: pending.slotStartTimes, promoCode: pending.promoCode, session: session)
        let venueDoc = try? await fsGet(collection: "venues", id: pending.venueId, token: tok, session: session)
        let courtDoc = try? await fsGet(collection: "resources", id: pending.resourceId, token: tok, session: session)
        let code = "ARENA-\(Int.random(in: 1000...9999))\(String("ABCDEFGHIJKLMNOPQRSTUVWXYZ".randomElement() ?? "X"))"
        let start = pending.slotStartTimes.first ?? "18:00"
        let endHour = (Int(start.split(separator: ":").first ?? "18") ?? 18) + 1
        let timeRange = "\(start) - \(String(format: "%02d:00", endHour))"
        let record: [String: Any] = [
            "bookingId": bookingId,
            "bookingCode": code,
            "qrPassToken": "APEX-PASS-\(code)",
            "userId": uid,
            "ownerId": venueDoc.flatMap { str($0, "ownerId") } ?? uid,
            "venueId": pending.venueId,
            "venueName": venueDoc.flatMap { str($0, "name") } ?? "Apex Arena",
            "courtId": pending.resourceId,
            "resourceId": pending.resourceId,
            "courtName": courtDoc.flatMap { str($0, "name") } ?? "Main Pitch",
            "resourceName": courtDoc.flatMap { str($0, "name") } ?? "Main Pitch",
            "sportType": pending.sportType ?? "CRICKET_TURF",
            "bookingDate": pending.bookingDate,
            "date": pending.bookingDate,
            "slot": start,
            "timeSlotRange": timeRange,
            "finalPayablePaise": quote.totalPayablePaise,
            "status": "CONFIRMED",
            "createdAt": Int64(Date().timeIntervalSince1970 * 1000)
        ]
        _ = try await fsPatch(collection: "bookings", id: bookingId, data: record, token: tok, session: session)
        let lockKey = "\(pending.resourceId)_\(pending.bookingDate)_\(start)".replacingOccurrences(of: ":", with: "-").replacingOccurrences(of: "/", with: "-")
        _ = try? await fsPatch(
            collection: "concurrency_locks",
            id: lockKey,
            data: ["lockKey": lockKey, "courtId": pending.resourceId, "date": pending.bookingDate, "slot": start, "userId": uid, "expiresAt": Int64(Date().timeIntervalSince1970 * 1000) + 86_400_000, "status": "COMMITTED", "bookingId": bookingId],
            token: tok,
            session: session
        )
        return parseBookingPass(record)
    }

    public static func fetchMyBookings(client: ApexApiClient, session: URLSession = .shared) async throws -> [BookingPass] {
        guard let tok = client.authToken, !tok.isEmpty else { return [] }
        let uid: String
        if let cached = client.activeUserId, !cached.isEmpty {
            uid = cached
        } else if let fetched = await lookupUid(idToken: tok, session: session) {
            uid = fetched
        } else {
            return []
        }
        return try await fsList(collection: "bookings", token: tok, session: session)
            .filter { str($0, "userId") == uid }
            .sorted { int64Val($0, "createdAt", 0) > int64Val($1, "createdAt", 0) }
            .map { parseBookingPass($0) }
    }

    public static func cancelBooking(bookingId: String, reason: String, client: ApexApiClient, session: URLSession = .shared) async throws -> BookingPass {
        let (tok, _) = try await ensureAuthToken(existing: client.authToken, session: session)
        guard var doc = try await fsGet(collection: "bookings", id: bookingId, token: tok, session: session) else {
            throw ApexApiError.httpError(404, "Booking not found")
        }
        doc["status"] = "CANCELLED"
        doc["cancellationReason"] = reason
        doc["cancelledAt"] = Int64(Date().timeIntervalSince1970 * 1000)
        _ = try await fsPatch(collection: "bookings", id: bookingId, data: doc, token: tok, session: session)
        return parseBookingPass(doc)
    }

    public static func verifyGatePass(qrPassToken: String, client: ApexApiClient, session: URLSession = .shared) async throws -> GateVerifyResult {
        let (tok, _) = try await ensureAuthToken(existing: client.authToken, session: session)
        let clean = qrPassToken.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let all = try await fsList(collection: "bookings", token: tok, session: session)
        guard var match = all.first(where: {
            str($0, "qrPassToken")?.uppercased() == clean ||
            str($0, "bookingCode")?.uppercased() == clean ||
            str($0, "bookingId")?.uppercased() == clean
        }) else {
            return GateVerifyResult(valid: false, alreadyCheckedIn: false, message: "Pass not found in Cloud Firestore")
        }
        let pass = parseBookingPass(match)
        if pass.status == .CANCELLED {
            return GateVerifyResult(valid: false, alreadyCheckedIn: false, message: "Entry Denied: Booking was cancelled", booking: pass)
        }
        if pass.status == .CHECKED_IN {
            return GateVerifyResult(valid: false, alreadyCheckedIn: true, message: "Already Checked-In at \(pass.venueName)", booking: pass)
        }
        match["status"] = "CHECKED_IN"
        match["checkedInAt"] = Int64(Date().timeIntervalSince1970 * 1000)
        _ = try await fsPatch(collection: "bookings", id: pass.id, data: match, token: tok, session: session)
        return GateVerifyResult(valid: true, alreadyCheckedIn: false, message: "Verified! Welcome \(pass.courtName)", booking: parseBookingPass(match))
    }

    public static func createWalkInBooking(
        courtId: String,
        date: String,
        slot: String,
        customerName: String,
        customerPhone: String,
        amountCollectedRupees: Int,
        client: ApexApiClient,
        session: URLSession = .shared
    ) async throws -> BookingPass {
        let (tok, resolvedUid) = try await ensureAuthToken(existing: client.authToken, session: session)
        let uid = resolvedUid ?? client.activeUserId ?? "owner_walkin"
        let courtDoc = try? await fsGet(collection: "resources", id: courtId, token: tok, session: session)
        let venueId = courtDoc.flatMap { str($0, "venueId") } ?? "ven_thane_apex"
        let venueDoc = try? await fsGet(collection: "venues", id: venueId, token: tok, session: session)
        let bookingId = "bk_\(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(10).lowercased())"
        let code = "WALKIN-\(Int.random(in: 1000...9999))"
        let endHour = (Int(slot.split(separator: ":").first ?? "18") ?? 18) + 1
        let record: [String: Any] = [
            "bookingId": bookingId,
            "bookingCode": code,
            "qrPassToken": "APEX-PASS-\(code)",
            "userId": uid,
            "userName": customerName,
            "userPhone": customerPhone,
            "ownerId": venueDoc.flatMap { str($0, "ownerId") } ?? uid,
            "venueId": venueId,
            "venueName": venueDoc.flatMap { str($0, "name") } ?? "Apex Arena",
            "courtId": courtId,
            "resourceId": courtId,
            "courtName": courtDoc.flatMap { str($0, "name") } ?? "Main Pitch",
            "resourceName": courtDoc.flatMap { str($0, "name") } ?? "Main Pitch",
            "sportType": (courtDoc.flatMap { str($0, "sport") } ?? "CRICKET_TURF").uppercased(),
            "bookingDate": date,
            "date": date,
            "slot": slot,
            "timeSlotRange": "\(slot) - \(String(format: "%02d:00", endHour))",
            "finalPayablePaise": Int64(max(100, amountCollectedRupees) * 100),
            "status": "CONFIRMED",
            "createdAt": Int64(Date().timeIntervalSince1970 * 1000)
        ]
        _ = try await fsPatch(collection: "bookings", id: bookingId, data: record, token: tok, session: session)
        let lockKey = "\(courtId)_\(date)_\(slot)".replacingOccurrences(of: ":", with: "-").replacingOccurrences(of: "/", with: "-")
        _ = try? await fsPatch(
            collection: "concurrency_locks",
            id: lockKey,
            data: ["lockKey": lockKey, "courtId": courtId, "date": date, "slot": slot, "userId": uid, "expiresAt": Int64(Date().timeIntervalSince1970 * 1000) + 86_400_000, "status": "COMMITTED", "bookingId": bookingId],
            token: tok,
            session: session
        )
        return parseBookingPass(record)
    }

    public static func createFacility(
        venueId: String,
        name: String,
        sport: String,
        capacity: Int,
        surface: String,
        dimensions: String,
        baseHourlyRateRupees: Int,
        peakHourlyRateRupees: Int,
        hasFloodlights: Bool,
        client: ApexApiClient,
        session: URLSession = .shared
    ) async throws -> Court {
        let (tok, uid) = try await ensureAuthToken(existing: client.authToken, session: session)
        let courtId = "crt_\(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(8).lowercased())"
        let record: [String: Any] = [
            "id": courtId,
            "courtId": courtId,
            "resourceId": courtId,
            "venueId": venueId,
            "ownerId": uid ?? client.activeUserId ?? "",
            "name": name,
            "sport": sport,
            "sportTypes": [sport.uppercased()],
            "capacity": capacity,
            "maxPlayers": capacity,
            "surface": surface,
            "surfaceType": surface,
            "dimensions": dimensions,
            "baseHourlyRate": baseHourlyRateRupees,
            "basePricePaise": Int64(baseHourlyRateRupees) * 100,
            "peakHourlyRate": peakHourlyRateRupees,
            "peakHourPricePaise": Int64(peakHourlyRateRupees) * 100,
            "hasFloodlights": hasFloodlights,
            "indoor": !hasFloodlights
        ]
        _ = try await fsPatch(collection: "resources", id: courtId, data: record, token: tok, session: session)
        return parseCourt(record)
    }

    // MARK: - Raw Transport

    private static func fsGet(collection: String, id: String, token: String?, session: URLSession) async throws -> [String: Any]? {
        let esc = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        do {
            let raw = try await rawHttp(urlStr: "\(fsBase)/\(collection)/\(esc)?key=\(apiKey)", method: "GET", body: nil, token: token, session: session)
            let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
            return decodeDocument(json)
        } catch ApexApiError.httpError(404, _) {
            return nil
        }
    }

    private static func fsList(collection: String, token: String?, session: URLSession) async throws -> [[String: Any]] {
        let raw = try await rawHttp(urlStr: "\(fsBase)/\(collection)?pageSize=200&key=\(apiKey)", method: "GET", body: nil, token: token, session: session)
        let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
        let docs = json["documents"] as? [[String: Any]] ?? []
        return docs.map { decodeDocument($0) }
    }

    private static func fsPatch(collection: String, id: String, data: [String: Any], token: String?, session: URLSession) async throws -> [String: Any] {
        let esc = id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? id
        var fields: [String: Any] = [:]
        for (k, v) in data { fields[k] = toFsVal(v) }
        let body = try JSONSerialization.data(withJSONObject: ["fields": fields])
        let raw = try await rawHttp(urlStr: "\(fsBase)/\(collection)/\(esc)?key=\(apiKey)", method: "PATCH", body: body, token: token, session: session)
        let json = try JSONSerialization.jsonObject(with: raw) as? [String: Any] ?? [:]
        return decodeDocument(json)
    }

    private static func rawHttp(urlStr: String, method: String, body: Data?, token: String?, session: URLSession) async throws -> Data {
        guard let url = URL(string: urlStr) else { throw ApexApiError.invalidURL(urlStr) }
        var req = URLRequest(url: url, timeoutInterval: 8.0)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token, !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = body
        let (data, resp) = try await session.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 500
        guard (200...299).contains(code) else {
            let msg = String(data: data, encoding: .utf8) ?? "HTTP \(code)"
            throw ApexApiError.httpError(code, msg)
        }
        return data
    }
}
