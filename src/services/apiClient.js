/**
 * Project Apex - Cloud Backend & Firebase Spark REST API Client
 * Defaults to 100% Firebase Spark Serverless (Auth + Cloud Firestore),
 * with optional fallback presets for Render Java Spring Boot Middleware / localhost.
 */

import { FIREBASE_SPARK_URL, FirebaseSparkAdapter } from './firebaseSpark.js';

const LOCAL_API_BASE_URL = 'http://localhost:8080/api/v1';
const RENDER_API_BASE_URL = 'https://project-apex-backend-fqe3.onrender.com/api/v1';
const CUSTOM_API_URL_KEY = 'apex_custom_api_url';
const TOKEN_KEY = 'apex_jwt_token';
const ACTIVE_USER_KEY = 'apex_active_user_id';
const HEALTH_TIMEOUT_MS = 8000;

function normalizeBaseUrl(url) {
  if (!url || typeof url !== 'string') return '';
  let cleaned = url.trim();
  if (!cleaned) return '';
  if (cleaned.toLowerCase().startsWith('firebase://')) {
    const id = cleaned.replace(/^firebase:\/\//i, '').replace(/\/+$/, '') || 'project-apex-pushp';
    return `firebase://${id}`;
  }
  cleaned = cleaned.replace(/\/+$/, '');
  if (/\/api\/v1$/i.test(cleaned)) {
    cleaned = cleaned.replace(/\/api\/v1$/i, '/api/v1');
  } else {
    cleaned = `${cleaned}/api/v1`;
  }
  return cleaned;
}

function getDefaultBaseUrl() {
  return FIREBASE_SPARK_URL;
}

function readStoredCustomUrl() {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(CUSTOM_API_URL_KEY);
  }
  if (typeof window !== 'undefined') {
    return window.localStorage?.getItem(CUSTOM_API_URL_KEY) || null;
  }
  return null;
}

function resolveInitialBaseUrl() {
  if (typeof window !== 'undefined' && typeof window.APEX_API_URL === 'string' && window.APEX_API_URL.trim()) {
    return normalizeBaseUrl(window.APEX_API_URL);
  }
  const storedCustomUrl = readStoredCustomUrl();
  if (storedCustomUrl && storedCustomUrl.trim()) {
    return normalizeBaseUrl(storedCustomUrl);
  }
  return getDefaultBaseUrl();
}

let customApiBaseUrl = resolveInitialBaseUrl();
let memoryToken = null;

export class ApiClient {
  static normalizeBaseUrl(url) {
    return normalizeBaseUrl(url);
  }

  static getDefaultBaseUrl() {
    return getDefaultBaseUrl();
  }

  static isOwnerRole(role) {
    const r = String(role || '').trim().toUpperCase();
    return r === 'VENUE_OWNER' || r === 'ROLE_OWNER' || r === 'OWNER';
  }

  static getBaseUrl() {
    return customApiBaseUrl;
  }

  static setBaseUrl(url) {
    const normalized = normalizeBaseUrl(url);
    if (!normalized) {
      return this.resetBaseUrl();
    }
    customApiBaseUrl = normalized;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_API_URL_KEY, customApiBaseUrl);
    }
    return customApiBaseUrl;
  }

  static resetBaseUrl() {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CUSTOM_API_URL_KEY);
    }
    customApiBaseUrl =
      typeof window !== 'undefined' && typeof window.APEX_API_URL === 'string' && window.APEX_API_URL.trim()
        ? normalizeBaseUrl(window.APEX_API_URL)
        : getDefaultBaseUrl();
    return customApiBaseUrl;
  }

  static isFirebaseMode(targetUrl = null) {
    const base = targetUrl ? normalizeBaseUrl(targetUrl) : this.getBaseUrl();
    return base.startsWith('firebase://');
  }

  static async checkHealth(targetUrl = null) {
    const base = targetUrl ? normalizeBaseUrl(targetUrl) : this.getBaseUrl();
    if (!base) {
      return { isOnline: false, error: 'Invalid backend URL', url: base };
    }
    if (base.startsWith('firebase://')) {
      return FirebaseSparkAdapter.checkHealth();
    }
    const startedAt = Date.now();
    try {
      const url = `${base}/health`;
      const signal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(HEALTH_TIMEOUT_MS)
          : undefined;
      const res = await fetch(url, { method: 'GET', signal });
      const latencyMs = Date.now() - startedAt;
      if (res.ok) {
        const data = await res.json();
        return { isOnline: true, data, url: base, latencyMs };
      }
      return { isOnline: false, error: `HTTP ${res.status}`, url: base, latencyMs };
    } catch (e) {
      return { isOnline: false, error: e.message, url: base, latencyMs: Date.now() - startedAt };
    }
  }

  static getToken() {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(TOKEN_KEY) || memoryToken;
    }
    return memoryToken;
  }

  static setToken(token) {
    memoryToken = token;
    if (typeof localStorage !== 'undefined') {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    }
  }

  static getHeaders() {
    const headers = {
      'Content-Type': 'application/json'
    };
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const storedUid = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_USER_KEY) : null;
    if (storedUid && storedUid !== 'guest') {
      headers['X-User-Id'] = storedUid;
      headers['X-Owner-Id'] = storedUid;
    }
    return headers;
  }

  static async request(endpoint, options = {}) {
    const url = `${this.getBaseUrl()}${endpoint}`;
    const config = {
      ...options,
      headers: {
        ...this.getHeaders(),
        ...(options.headers || {})
      }
    };

    try {
      const response = await fetch(url, config);
      const rawText = await response.text();
      let data = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
        }
      }
      if (!response.ok) {
        throw new Error(data?.message || `HTTP ${response.status}: Request failed`);
      }
      return data;
    } catch (err) {
      // If network error / backend offline, log warning and let caller handle
      console.warn(`[Apex ApiClient] Request to ${url} failed:`, err.message);
      throw err;
    }
  }

  // --- Auth APIs ---
  static async loginWithPassword({ identifier, password }) {
    if (this.isFirebaseMode()) {
      const res = await FirebaseSparkAdapter.loginWithPassword({ identifier, password });
      if (res.data?.token) this.setToken(res.data.token);
      return res;
    }
    const res = await this.request('/auth/login/password', {
      method: 'POST',
      body: JSON.stringify({ identifier, password })
    });
    if (res.data?.token) {
      this.setToken(res.data.token);
    }
    return res;
  }

  static async registerWithPassword(payload) {
    if (this.isFirebaseMode()) {
      const res = await FirebaseSparkAdapter.registerWithPassword(payload);
      if (res.data?.token) this.setToken(res.data.token);
      return res;
    }
    const res = await this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.data?.token) {
      this.setToken(res.data.token);
    }
    return res;
  }

  static async sendRegistrationOtp({ phone, email, displayName }) {
    if (this.isFirebaseMode()) {
      const smsOtp = String(Math.floor(100000 + Math.random() * 900000));
      const emailOtp = String(Math.floor(100000 + Math.random() * 900000));
      return {
        success: true,
        data: {
          sessionId: `fb_reg_${Date.now()}`,
          expiresInSeconds: 300,
          simulatedSmsOtp: smsOtp,
          simulatedEmailOtp: emailOtp
        }
      };
    }
    return this.request('/auth/register/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, email, displayName })
    });
  }

  static async verifyRegistrationOtp(payload) {
    if (this.isFirebaseMode()) {
      const res = await FirebaseSparkAdapter.registerWithPassword({
        ...payload,
        password: payload.password || 'ApexSpark#2026'
      });
      if (res.data?.token) this.setToken(res.data.token);
      return res;
    }
    const res = await this.request('/auth/register/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.data?.token) {
      this.setToken(res.data.token);
    }
    return res;
  }

  static async sendLoginOtp(identifier) {
    if (this.isFirebaseMode()) {
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      return {
        success: true,
        data: {
          sessionId: `fb_login_${Date.now()}`,
          expiresInSeconds: 300,
          simulatedSmsOtp: otp,
          identifier
        }
      };
    }
    return this.request('/auth/login/send-otp', {
      method: 'POST',
      body: JSON.stringify({ identifier })
    });
  }

  static async verifyLoginOtp({ sessionId, otp }) {
    if (this.isFirebaseMode()) {
      throw new Error('Use password login on Firebase Spark or complete OTP locally.');
    }
    const res = await this.request('/auth/login/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ sessionId, otp })
    });
    if (res.data?.token) {
      this.setToken(res.data.token);
    }
    return res;
  }

  static async logout() {
    const wasFirebase = this.isFirebaseMode();
    this.setToken(null);
    if (wasFirebase) return;
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } catch (ignored) {}
  }

  // --- Users Profile APIs ---
  static async getMe() {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.getMe(this.getToken());
    }
    return this.request('/users/me');
  }

  static async updateProfile(payload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.updateProfile(this.getToken(), payload);
    }
    return this.request('/users/me', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  static async deleteProfile() {
    if (this.isFirebaseMode()) {
      this.setToken(null);
      return { success: true };
    }
    return this.request('/users/me', {
      method: 'DELETE'
    });
  }

  // --- Venues & Facilities APIs ---
  static async getVenues(city, sport) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.getVenues(city, sport);
    }
    const params = new URLSearchParams();
    if (city) params.append('city', city);
    if (sport) params.append('sport', sport);
    return this.request(`/venues?${params.toString()}`);
  }

  static async getVenueById(venueId) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.getVenueById(venueId);
    }
    return this.request(`/venues/${venueId}`);
  }

  static async getCourtsForVenue(venueId) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.getCourtsForVenue(venueId);
    }
    return this.request(`/venues/${venueId}/courts`);
  }

  static async getOwnerVenues() {
    if (this.isFirebaseMode()) {
      const uid = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_USER_KEY) : null;
      return FirebaseSparkAdapter.getOwnerVenues(this.getToken(), uid);
    }
    return this.request('/owner/venues');
  }

  static async createOwnerVenue(payload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.createOwnerVenue(this.getToken(), payload);
    }
    return this.request('/owner/venues', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  static async updateOwnerVenue(venueId, payload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.updateOwnerVenue(this.getToken(), venueId, payload);
    }
    return this.request(`/owner/venues/${encodeURIComponent(venueId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  static async deleteOwnerVenue(venueId) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.deleteOwnerVenue(this.getToken(), venueId);
    }
    return this.request(`/owner/venues/${encodeURIComponent(venueId)}`, {
      method: 'DELETE'
    });
  }

  static async addFacility(facilityPayload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.addFacility(this.getToken(), facilityPayload);
    }
    return this.request('/facilities', {
      method: 'POST',
      body: JSON.stringify(facilityPayload)
    });
  }

  static async updateFacility(courtId, facilityPayload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.updateFacility(this.getToken(), courtId, facilityPayload);
    }
    return this.request(`/facilities/${encodeURIComponent(courtId)}`, {
      method: 'PUT',
      body: JSON.stringify(facilityPayload)
    });
  }

  static async deleteFacility(courtId) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.deleteFacility(this.getToken(), courtId);
    }
    return this.request(`/facilities/${encodeURIComponent(courtId)}`, {
      method: 'DELETE'
    });
  }

  static async createFacility(facilityPayload) {
    return this.addFacility(facilityPayload);
  }

  // --- Slots & Concurrency Locks ---
  static async getSlots(courtId, date) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.getSlots(courtId, date, this.getToken());
    }
    return this.request(`/slots?courtId=${encodeURIComponent(courtId)}&date=${encodeURIComponent(date)}`);
  }

  static async acquireLock({ courtId, date, slot }) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.acquireLock(this.getToken(), { courtId, date, slot });
    }
    return this.request('/slots/lock', {
      method: 'POST',
      body: JSON.stringify({ courtId, date, slot })
    });
  }

  static async releaseLock({ courtId, date, slot }) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.releaseLock(this.getToken(), { courtId, date, slot });
    }
    return this.request(`/slots/lock?courtId=${encodeURIComponent(courtId)}&date=${encodeURIComponent(date)}&slot=${encodeURIComponent(slot)}`, {
      method: 'DELETE'
    });
  }

  // --- Razorpay Payment & Booking Commit ---
  static async createRazorpayOrder({ courtId, date, slot, amountInRupees, promoCode }) {
    if (this.isFirebaseMode()) {
      return {
        success: true,
        data: {
          orderId: `order_fb_${Date.now()}`,
          amountPaise: Math.max(10000, Math.round(Number(amountInRupees || 1000) * 100)),
          currency: 'INR',
          courtId,
          date,
          slot,
          promoCode: promoCode || null
        }
      };
    }
    return this.request('/payments/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify({ courtId, date, slot, amountInRupees, promoCode })
    });
  }

  static async initiateBooking(payload) {
    if (this.isFirebaseMode()) {
      return {
        success: true,
        data: {
          bookingId: `bk_${Date.now().toString(36)}`,
          razorpayOrderId: `order_fb_${Date.now()}`,
          amountPaise: payload.finalPayablePaise || 100000,
          currency: 'INR',
          holdExpiresAt: Date.now() + 600000
        }
      };
    }
    return this.request('/bookings/initiate', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  static async verifyPayment(bookingId, payload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.commitBooking(this.getToken(), { ...payload, bookingId });
    }
    return this.request(`/bookings/${encodeURIComponent(bookingId)}/verify-payment`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  static async commitBooking(bookingPayload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.commitBooking(this.getToken(), bookingPayload);
    }
    return this.request('/bookings/commit', {
      method: 'POST',
      body: JSON.stringify(bookingPayload)
    });
  }

  static async getMyPasses() {
    if (this.isFirebaseMode()) {
      const uid = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_USER_KEY) : null;
      return FirebaseSparkAdapter.getMyPasses(this.getToken(), uid);
    }
    return this.request('/bookings/my-passes');
  }

  static async getBooking(bookingId) {
    if (this.isFirebaseMode()) {
      const all = await FirebaseSparkAdapter.getMyPasses(this.getToken());
      const found = (all.data || []).find((b) => b.bookingId === bookingId);
      return { success: true, data: found || null };
    }
    return this.request(`/bookings/${encodeURIComponent(bookingId)}`);
  }

  static async updateBooking(bookingId, payload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.commitBooking(this.getToken(), { ...payload, bookingId });
    }
    return this.request(`/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  static async cancelBooking(bookingId, reason = 'Player requested cancellation') {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.cancelBooking(this.getToken(), bookingId, reason);
    }
    return this.request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  }

  static async deleteBooking(bookingId) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.cancelBooking(this.getToken(), bookingId, 'Deleted');
    }
    return this.request(`/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'DELETE'
    });
  }

  // --- Owner Bookings & Gate ---
  static async getOwnerBookings() {
    if (this.isFirebaseMode()) {
      const uid = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_USER_KEY) : null;
      return FirebaseSparkAdapter.getOwnerBookings(this.getToken(), uid);
    }
    return this.request('/owner/bookings');
  }

  static async cancelBookingByOwner(bookingId, reason = 'Owner emergency cancellation') {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.cancelBooking(this.getToken(), bookingId, reason);
    }
    return this.request(`/owner/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  }

  static async updateOwnerBookingStatus(bookingId, status) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.commitBooking(this.getToken(), { bookingId, status });
    }
    return this.request(`/owner/bookings/${encodeURIComponent(bookingId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
  }

  static async verifyGatePass(qrPassToken) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.verifyGatePass(this.getToken(), qrPassToken);
    }
    return this.request('/gate/verify-pass', {
      method: 'POST',
      body: JSON.stringify({ qrPassToken })
    });
  }

  static async createWalkInBooking(walkInPayload) {
    if (this.isFirebaseMode()) {
      return FirebaseSparkAdapter.commitBooking(this.getToken(), { ...walkInPayload, bookingCode: `WALKIN-${Math.floor(1000 + Math.random() * 9000)}` });
    }
    return this.request('/gate/walk-in', {
      method: 'POST',
      body: JSON.stringify(walkInPayload)
    });
  }
}
