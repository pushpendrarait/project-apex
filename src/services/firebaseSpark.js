/**
 * Project Apex - Firebase Spark Serverless Backend Adapter
 * Zero Cloud Functions / Zero External Compute Architecture:
 * Direct Firebase Identity Toolkit Auth + Cloud Firestore REST v1 over HTTPS.
 */

export const FIREBASE_SPARK_URL = 'firebase://project-apex-pushp';
export const FIREBASE_PROJECT_ID = 'project-apex-pushp';
export const FIREBASE_API_KEY = 'AIzaSyCGdZr3pselCeEL--R58oDCEtcD87bX1Ao';

const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const ID_BASE = 'https://identitytoolkit.googleapis.com/v1';

const ANON_TOKEN_KEY = 'apex_firebase_anon_token';
const ANON_UID_KEY = 'apex_firebase_anon_uid';

export function toFsVal(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFsVal) } };
  const fields = {};
  for (const [k, v] of Object.entries(val)) {
    if (v !== undefined) fields[k] = toFsVal(v);
  }
  return { mapValue: { fields } };
}

export function toFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) fields[k] = toFsVal(v);
  }
  return fields;
}

export function fromFsVal(val) {
  if (!val || 'nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFsVal);
  if ('mapValue' in val) return decodeFields(val.mapValue.fields || {});
  return null;
}

export function decodeFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFsVal(v);
  }
  return out;
}

function docIdFromName(name = '') {
  return String(name).split('/').pop() || '';
}

function readStorage(key) {
  if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  return null;
}

function writeStorage(key, val) {
  if (typeof localStorage !== 'undefined') {
    if (val === null || val === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, val);
  }
}

async function fsRequest(path, { method = 'GET', token = null, body = null } = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${FS_BASE}${path}${sep}key=${FIREBASE_API_KEY}`;
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch (_) {}
  }
  if (!res.ok) {
    const msg = json?.error?.message || `Firestore HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function fsGet(collection, id, token = null) {
  try {
    const json = await fsRequest(`/${collection}/${encodeURIComponent(id)}`, { token });
    return { ...decodeFields(json.fields), _docId: docIdFromName(json.name) };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

async function fsList(collection, token = null, pageSize = 200) {
  try {
    const json = await fsRequest(`/${collection}?pageSize=${pageSize}`, { token });
    return (json.documents || []).map((d) => ({
      ...decodeFields(d.fields),
      _docId: docIdFromName(d.name),
    }));
  } catch (e) {
    if (e.status === 404) return [];
    throw e;
  }
}

async function fsSet(collection, id, data, token) {
  const json = await fsRequest(`/${collection}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: { fields: toFields(data) },
  });
  return { ...decodeFields(json.fields), _docId: docIdFromName(json.name) };
}

async function fsDelete(collection, id, token) {
  try {
    await fsRequest(`/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE', token });
    return true;
  } catch (e) {
    if (e.status === 404) return false;
    throw e;
  }
}

function phoneDigits(raw = '') {
  return String(raw).replace(/[^0-9]/g, '').slice(-10);
}

function normalizeFirebaseAuthError(code = '') {
  if (code.includes('EMAIL_EXISTS')) return 'An account is already registered with this email.';
  if (code.includes('INVALID_PASSWORD') || code.includes('INVALID_LOGIN_CREDENTIALS')) {
    return 'Incorrect password. Please verify your credentials.';
  }
  if (code.includes('EMAIL_NOT_FOUND')) return 'No account registered matching this email or phone.';
  if (code.includes('WEAK_PASSWORD')) return 'Password must be at least 6 characters.';
  return code || 'Authentication failed';
}

export class FirebaseSparkAdapter {
  static async ensureGuestToken(existingToken = null) {
    if (existingToken && existingToken.split('.').length === 3) {
      return { token: existingToken, uid: null };
    }
    const cachedToken = readStorage(ANON_TOKEN_KEY);
    const cachedUid = readStorage(ANON_UID_KEY);
    if (cachedToken && cachedUid) {
      return { token: cachedToken, uid: cachedUid };
    }
    const res = await fetch(`${ID_BASE}/accounts:signUp?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true }),
    });
    const json = await res.json();
    if (!res.ok || !json.idToken) {
      throw new Error(json?.error?.message || 'Guest Firebase session initialization failed');
    }
    writeStorage(ANON_TOKEN_KEY, json.idToken);
    writeStorage(ANON_UID_KEY, json.localId);
    return { token: json.idToken, uid: json.localId };
  }

  static async lookupUidFromToken(idToken) {
    if (!idToken || idToken.split('.').length !== 3) return null;
    try {
      const res = await fetch(`${ID_BASE}/accounts:lookup?key=${FIREBASE_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const json = await res.json();
      return json?.users?.[0] || null;
    } catch (_) {
      return null;
    }
  }

  static async checkHealth() {
    const startedAt = Date.now();
    try {
      const statusDoc = await fsGet('system', 'status');
      const latencyMs = Math.max(1, Date.now() - startedAt);
      return {
        isOnline: true,
        url: FIREBASE_SPARK_URL,
        latencyMs,
        data: {
          status: statusDoc?.status || 'UP',
          service: 'project-apex-firebase',
          hosting: statusDoc?.hosting || 'Firebase Hosting (Spark)',
          runtime: statusDoc?.runtime || 'Firebase Auth + Cloud Firestore',
          database: statusDoc?.database || 'Cloud Firestore (project-apex-pushp)',
          dbConnected: true,
          usersCount: statusDoc?.usersCount ?? 3,
          venuesCount: statusDoc?.venuesCount ?? 4,
          bookingsCount: statusDoc?.bookingsCount ?? 1,
          timestamp: Date.now(),
        },
      };
    } catch (e) {
      return {
        isOnline: false,
        url: FIREBASE_SPARK_URL,
        error: e.message,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  static async loginWithPassword({ identifier, password }) {
    const raw = String(identifier || '').trim();
    let email = raw.toLowerCase();
    if (!email.includes('@')) {
      const digits = phoneDigits(raw);
      const lookup = digits ? await fsGet('phone_lookup', digits) : null;
      if (!lookup?.email) {
        throw new Error(`No account registered with phone "${raw}". Try email login or create an account.`);
      }
      email = lookup.email;
    }

    const res = await fetch(`${ID_BASE}/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const json = await res.json();
    if (!res.ok || !json.idToken) {
      throw new Error(normalizeFirebaseAuthError(json?.error?.message));
    }

    const uid = json.localId;
    const token = json.idToken;
    let userProfile = await fsGet('users', uid, token);
    if (!userProfile) {
      userProfile = {
        uid,
        displayName: json.displayName || email.split('@')[0],
        fullName: json.displayName || email.split('@')[0],
        email,
        phone: '+91 98200 12345',
        role: email.includes('owner') ? 'ROLE_OWNER' : 'ROLE_PLAYER',
        city: 'Thane',
        loyaltyPoints: 150,
        createdAt: Date.now(),
      };
      await fsSet('users', uid, userProfile, token);
    }

    return {
      success: true,
      message: 'Signed in via Firebase Authentication',
      data: { token, user: userProfile },
    };
  }

  static async registerWithPassword({
    displayName,
    phone,
    email,
    password,
    role = 'player',
    city = 'Thane',
    facilityName = null,
    area = null,
    sports = ['cricket'],
    startingPrice = 1200,
  }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const res = await fetch(`${ID_BASE}/accounts:signUp?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        password,
        displayName: String(displayName || '').trim(),
        returnSecureToken: true,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.idToken) {
      throw new Error(normalizeFirebaseAuthError(json?.error?.message));
    }

    const uid = json.localId;
    const token = json.idToken;
    const isOwner = role === 'venue_owner' || role === 'ROLE_OWNER';
    const normalizedRole = isOwner ? 'ROLE_OWNER' : 'ROLE_PLAYER';

    let createdVenue = null;
    if (isOwner) {
      const venueId = `ven_${Date.now().toString(36)}`;
      createdVenue = {
        id: venueId,
        venueId,
        ownerId: uid,
        name: (facilityName || `${displayName}'s Sports Arena`).trim(),
        area: (area || 'Central Area').trim(),
        locality: (area || 'Central Area').trim(),
        city,
        rating: 5.0,
        reviewCount: 1,
        reviewsCount: 1,
        distanceKm: 2.0,
        startingPrice: Number(startingPrice) || 1200,
        minSlotPricePaise: (Number(startingPrice) || 1200) * 100,
        sports: Array.isArray(sports) && sports.length ? sports : ['cricket'],
        sportTypes: ['CRICKET_TURF'],
        address: `${area || 'Central Area'}, ${city}, Maharashtra`,
        addressLine: `${area || 'Central Area'}, ${city}, Maharashtra`,
        amenities: ['Floodlights', 'Changing Rooms', 'Parking'],
        badge: 'NEW ARENA',
        featured: true,
        status: 'ACTIVE',
        images: ['https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1200&q=80'],
        createdAt: Date.now(),
      };
      await fsSet('venues', venueId, createdVenue, token);
    }

    const userProfile = {
      uid,
      displayName: String(displayName || '').trim(),
      fullName: String(displayName || '').trim(),
      email: cleanEmail,
      phone: String(phone || '').trim(),
      role: normalizedRole,
      city,
      venueId: createdVenue?.venueId || null,
      loyaltyPoints: 150,
      isPhoneVerified: true,
      isEmailVerified: true,
      createdAt: Date.now(),
    };

    await fsSet('users', uid, userProfile, token);
    const digits = phoneDigits(phone);
    if (digits) {
      await fsSet('phone_lookup', digits, { uid, email: cleanEmail, phone, role: normalizedRole }, token).catch(() => {});
    }

    return {
      success: true,
      message: 'Account created on Firebase Spark',
      data: { token, user: userProfile, venue: createdVenue },
    };
  }

  static async getMe(token) {
    const fbUser = await this.lookupUidFromToken(token);
    if (!fbUser?.localId) {
      throw new Error('Firebase session expired');
    }
    const profile = await fsGet('users', fbUser.localId, token);
    return { success: true, data: profile || { uid: fbUser.localId, email: fbUser.email, displayName: fbUser.displayName } };
  }

  static async updateProfile(token, payload) {
    const fbUser = await this.lookupUidFromToken(token);
    if (!fbUser?.localId) throw new Error('Authentication required');
    const existing = (await fsGet('users', fbUser.localId, token)) || { uid: fbUser.localId };
    const merged = { ...existing, ...payload, updatedAt: Date.now() };
    await fsSet('users', fbUser.localId, merged, token);
    return { success: true, data: merged };
  }

  static async getVenues(city = null, sport = null) {
    const list = await fsList('venues');
    const filtered = list.filter((v) => {
      if (v.status && v.status !== 'ACTIVE') return false;
      const cityOk = !city || city === 'all' || String(v.city || '').toLowerCase() === city.toLowerCase();
      const sportsArr = [...(v.sports || []), ...(v.sportTypes || [])].map((s) => String(s).toLowerCase());
      const sportOk = !sport || sport === 'all' || sportsArr.some((s) => s.includes(sport.toLowerCase()));
      return cityOk && sportOk;
    });
    return { success: true, data: filtered };
  }

  static async getVenueById(venueId) {
    const venue = await fsGet('venues', venueId);
    if (!venue) throw new Error('Venue not found');
    const courts = (await fsList('resources')).filter((c) => c.venueId === venueId);
    return { success: true, data: { venue, resources: courts } };
  }

  static async getCourtsForVenue(venueId) {
    const courts = (await fsList('resources')).filter((c) => c.venueId === venueId);
    return { success: true, data: courts };
  }

  static async getOwnerVenues(token, uid) {
    const fbUser = await this.lookupUidFromToken(token);
    const ownerUid = fbUser?.localId || uid;
    const all = await fsList('venues', token);
    const mine = all.filter((v) => !ownerUid || v.ownerId === ownerUid);
    return { success: true, data: mine };
  }

  static async createOwnerVenue(token, payload) {
    const fbUser = await this.lookupUidFromToken(token);
    const ownerId = fbUser?.localId || payload.ownerId || 'demo_owner';
    const venueId = payload.venueId || `ven_${Date.now().toString(36)}`;
    const price = Number(payload.startingPrice || payload.minSlotPricePaise / 100 || 1000);
    const docData = {
      ...payload,
      id: venueId,
      venueId,
      ownerId,
      locality: payload.locality || payload.area || 'Central Area',
      area: payload.area || payload.locality || 'Central Area',
      minSlotPricePaise: payload.minSlotPricePaise || price * 100,
      startingPrice: price,
      status: 'ACTIVE',
      createdAt: Date.now(),
    };
    await fsSet('venues', venueId, docData, token);
    return { success: true, data: docData };
  }

  static async updateOwnerVenue(token, venueId, payload) {
    const existing = (await fsGet('venues', venueId, token)) || { id: venueId, venueId };
    const updated = { ...existing, ...payload, updatedAt: Date.now() };
    await fsSet('venues', venueId, updated, token);
    return { success: true, data: updated };
  }

  static async deleteOwnerVenue(token, venueId) {
    await fsDelete('venues', venueId, token);
    return { success: true, message: 'Venue deleted' };
  }

  static async addFacility(token, payload) {
    const fbUser = await this.lookupUidFromToken(token);
    const courtId = payload.courtId || payload.resourceId || `crt_${Date.now().toString(36)}`;
    const baseRate = Number(payload.baseHourlyRate || 800);
    const peakRate = Number(payload.peakHourlyRate || Math.round(baseRate * 1.3));
    const docData = {
      ...payload,
      id: courtId,
      courtId,
      resourceId: courtId,
      ownerId: fbUser?.localId || payload.ownerId || '',
      baseHourlyRate: baseRate,
      basePricePaise: baseRate * 100,
      peakHourlyRate: peakRate,
      peakHourPricePaise: peakRate * 100,
      createdAt: Date.now(),
    };
    await fsSet('resources', courtId, docData, token);
    return { success: true, data: docData };
  }

  static async updateFacility(token, courtId, payload) {
    const existing = (await fsGet('resources', courtId, token)) || { id: courtId, courtId };
    const updated = { ...existing, ...payload, updatedAt: Date.now() };
    await fsSet('resources', courtId, updated, token);
    return { success: true, data: updated };
  }

  static async deleteFacility(token, courtId) {
    await fsDelete('resources', courtId, token);
    return { success: true, message: 'Facility deleted' };
  }

  static async getSlots(courtId, date, token = null) {
    const court = await fsGet('resources', courtId, token);
    const basePaise = court?.basePricePaise || (court?.baseHourlyRate ? court.baseHourlyRate * 100 : 100000);
    const peakPaise = court?.peakHourPricePaise || Math.round(basePaise * 1.3);
    const locks = await fsList('concurrency_locks', token);
    const activeLockMap = new Map();
    const now = Date.now();
    for (const l of locks) {
      if (l.courtId === courtId && l.date === date) {
        if (l.status === 'COMMITTED' || (l.expiresAt && l.expiresAt > now)) {
          activeLockMap.set(l.slot, l);
        }
      }
    }

    const slots = [];
    for (let h = 6; h <= 22; h++) {
      const startTime = `${String(h).padStart(2, '0')}:00`;
      const endTime = `${String(h + 1).padStart(2, '0')}:00`;
      const isPeak = h >= 18 && h <= 21;
      const isOffPeak = (h >= 12 && h <= 16) || h <= 7;
      const finalPricePaise = isPeak ? peakPaise : isOffPeak ? Math.round(basePaise * 0.65) : basePaise;
      const lock = activeLockMap.get(startTime);
      slots.push({
        slot: startTime,
        startTime,
        endTime,
        resourceId: courtId,
        date,
        originalPricePaise: basePaise,
        finalPricePaise,
        status: lock ? (lock.status === 'COMMITTED' ? 'BOOKED' : 'HELD') : 'AVAILABLE',
        peak: isPeak,
        isOffPeak,
      });
    }
    return { success: true, data: slots };
  }

  static async acquireLock(token, { courtId, date, slot }) {
    const sess = await this.ensureGuestToken(token);
    const fbUser = await this.lookupUidFromToken(sess.token);
    const uid = fbUser?.localId || sess.uid;
    const lockKey = `${courtId}_${date}_${slot}`.replace(/[:/]/g, '-');
    const now = Date.now();
    const existing = await fsGet('concurrency_locks', lockKey, sess.token);
    if (existing) {
      if (existing.status === 'COMMITTED') {
        throw new Error('Slot is already booked and confirmed.');
      }
      if (existing.expiresAt > now && existing.userId !== uid) {
        const rem = Math.ceil((existing.expiresAt - now) / 1000);
        throw new Error(`Slot currently reserved by another player (${rem}s remaining).`);
      }
    }
    const lease = {
      lockKey,
      courtId,
      date,
      slot,
      userId: uid,
      lockedAt: now,
      expiresAt: now + 10 * 60 * 1000,
      status: 'HELD',
    };
    await fsSet('concurrency_locks', lockKey, lease, sess.token);
    return { success: true, data: lease };
  }

  static async releaseLock(token, { courtId, date, slot }) {
    const sess = await this.ensureGuestToken(token);
    const lockKey = `${courtId}_${date}_${slot}`.replace(/[:/]/g, '-');
    await fsDelete('concurrency_locks', lockKey, sess.token);
    return { success: true };
  }

  static async commitBooking(token, payload) {
    const sess = await this.ensureGuestToken(token);
    const fbUser = await this.lookupUidFromToken(sess.token);
    const uid = fbUser?.localId || payload.userId || sess.uid;
    const bookingId = payload.bookingId || `bk_${Date.now().toString(36)}`;
    const bookingCode = payload.bookingCode || `ARENA-${Math.floor(1000 + Math.random() * 9000)}X`;
    const slot = payload.slot || payload.slots?.[0]?.startTime || '18:00';
    const date = payload.date || payload.bookingDate;
    const venue = payload.venueId ? await fsGet('venues', payload.venueId, sess.token) : null;
    const ownerId = payload.ownerId || venue?.ownerId || uid;
    const totalPaise = payload.finalPayablePaise || ((payload.pricing?.total || 1000) * 100);
    const lockKey = `${payload.courtId}_${date}_${slot}`.replace(/[:/]/g, '-');

    const record = {
      ...payload,
      bookingId,
      bookingCode,
      qrPassToken: payload.qrPassToken || `APEX-PASS-${bookingCode}`,
      userId: uid,
      ownerId,
      bookingDate: date,
      date,
      slot,
      timeSlotRange: payload.timeSlotRange || `${slot} - ${String(Number(slot.split(':')[0]) + 1).padStart(2, '0')}:00`,
      finalPayablePaise: totalPaise,
      status: 'CONFIRMED',
      createdAt: Date.now(),
    };

    await fsSet('bookings', bookingId, record, sess.token);
    await fsSet(
      'concurrency_locks',
      lockKey,
      { lockKey, courtId: payload.courtId, date, slot, userId: uid, expiresAt: Date.now() + 86400000, status: 'COMMITTED', bookingId },
      sess.token
    );
    return { success: true, data: record };
  }

  static async getMyPasses(token, uidOverride = null) {
    const fbUser = await this.lookupUidFromToken(token);
    const uid = fbUser?.localId || uidOverride;
    if (!uid) return { success: true, data: [] };
    const all = await fsList('bookings', token);
    const mine = all.filter((b) => b.userId === uid).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return { success: true, data: mine };
  }

  static async getOwnerBookings(token, uidOverride = null) {
    const fbUser = await this.lookupUidFromToken(token);
    const uid = fbUser?.localId || uidOverride;
    const all = await fsList('bookings', token);
    const mine = all.filter((b) => !uid || b.ownerId === uid).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return { success: true, data: mine };
  }

  static async cancelBooking(token, bookingId, reason = 'Player requested cancellation') {
    const sess = await this.ensureGuestToken(token);
    const existing = await fsGet('bookings', bookingId, sess.token);
    if (!existing) throw new Error('Booking not found');
    const updated = { ...existing, status: 'CANCELLED', cancellationReason: reason, cancelledAt: Date.now() };
    await fsSet('bookings', bookingId, updated, sess.token);
    const lockKey = `${existing.courtId}_${existing.date}_${existing.slot}`.replace(/[:/]/g, '-');
    await fsDelete('concurrency_locks', lockKey, sess.token).catch(() => {});
    return { success: true, data: updated };
  }

  static async verifyGatePass(token, qrPassToken) {
    const sess = await this.ensureGuestToken(token);
    const clean = String(qrPassToken || '').trim().toUpperCase();
    const all = await fsList('bookings', sess.token);
    const match = all.find(
      (b) =>
        String(b.qrPassToken || '').toUpperCase() === clean ||
        String(b.bookingCode || '').toUpperCase() === clean ||
        String(b.bookingId || '').toUpperCase() === clean
    );
    if (!match) {
      return { success: true, data: { valid: false, alreadyCheckedIn: false, message: 'Pass not found in Cloud Firestore.' } };
    }
    if (match.status === 'CANCELLED') {
      return { success: true, data: { valid: false, alreadyCheckedIn: false, message: 'Entry Denied: Booking cancelled.', booking: match } };
    }
    if (match.status === 'CHECKED_IN') {
      return { success: true, data: { valid: false, alreadyCheckedIn: true, message: 'Already checked in!', booking: match } };
    }
    const updated = { ...match, status: 'CHECKED_IN', checkedInAt: Date.now() };
    await fsSet('bookings', match.bookingId, updated, sess.token);
    return { success: true, data: { valid: true, alreadyCheckedIn: false, message: `Welcome! ${match.userName || 'Player'} verified.`, booking: updated } };
  }
}
