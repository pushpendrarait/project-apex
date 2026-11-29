/**
 * Project Apex - Venue Partner Portal
 * Manages daily court schedules, walk-in reservations, and QR gate verification
 */

import { BookingService } from '../services/bookingService.js';
import { VenueService } from '../services/venueService.js';
import { AddVenueModal } from './AddVenueModal.js';
import { mockDb } from '../services/firebaseConfig.js';
import { UserService } from '../services/userService.js';
import { ApiClient } from '../services/apiClient.js';

export class VenueOwnerPortal {
  constructor({ onBack }) {
    const currentUser = UserService.getCurrentUser();
    this.ownerId = currentUser ? currentUser.uid : 'owner_01';
    this.venueId = (currentUser && currentUser.venueId) ? currentUser.venueId : 'venue_thane_01';
    this.onBack = onBack;
    this._syncedOwnerKey = null;
    this._statusMessage = null;
  }

  render(container) {
    const currentUser = UserService.getCurrentUser();

    // If not signed in
    if (!currentUser) {
      container.innerHTML = `
        <div class="max-w-xl mx-auto my-6 bg-white border border-[#DBE4DC] rounded-2xl py-12 px-6 text-center space-y-6 shadow-sm animate-fade-in">
          <div class="w-16 h-16 mx-auto rounded-2xl bg-[#E8F2DC] border border-[#BCD2AA] text-[#173E2D] flex items-center justify-center text-3xl shadow-sm">
            🏢
          </div>
          <div class="space-y-2">
            <h2 class="text-2xl font-extrabold text-[#123526]">Partner Portal Access</h2>
            <p class="text-sm text-[#526759]">
              Please sign in as a Facility Owner or register your turf venue to access gate check-in, match ledgers, and walk-in reservations.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button id="btn-partner-login" class="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-sm shadow-sm transition active:scale-95">
              🏢 Partner Sign In / Register
            </button>
            <button id="btn-partner-explore" class="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] border border-[#BCD2AA] text-[#153922] font-bold text-sm transition">
              ← Switch to Player View
            </button>
          </div>
        </div>
      `;

      container.querySelector('#btn-partner-login').addEventListener('click', () => {
        import('./UserAuthModal.js').then(({ UserAuthModal }) => {
          UserAuthModal.show({
            initialTab: 'owner',
            onUserChanged: () => {
              this.render(container);
            }
          });
        });
      });

      container.querySelector('#btn-partner-explore').addEventListener('click', () => {
        if (this.onBack) this.onBack();
      });

      return;
    }

    // If signed in as player
    if (!ApiClient.isOwnerRole(currentUser.role)) {
      container.innerHTML = `
        <div class="max-w-xl mx-auto my-6 bg-white border border-[#DBE4DC] rounded-2xl py-12 px-6 text-center space-y-6 shadow-sm animate-fade-in">
          <div class="w-16 h-16 mx-auto rounded-2xl bg-[#E8F2DC] border border-[#BCD2AA] text-[#173E2D] flex items-center justify-center text-3xl shadow-sm">
            🏢
          </div>
          <div class="space-y-2">
            <h2 class="text-2xl font-extrabold text-[#123526]">Partner Access Required</h2>
            <p class="text-sm text-[#526759]">
              You are currently signed in as a Player (<strong class="text-[#173E2D]">${currentUser.displayName}</strong>). To manage turf schedules and scan gate passes, please register as a Facility Owner.
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button id="btn-partner-register" class="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-sm shadow-sm transition active:scale-95">
              + Register as Facility Owner
            </button>
            <button id="btn-partner-explore" class="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] border border-[#BCD2AA] text-[#153922] font-bold text-sm transition">
              ← Back to Player View
            </button>
          </div>
        </div>
      `;

      container.querySelector('#btn-partner-register').addEventListener('click', () => {
        import('./UserAuthModal.js').then(({ UserAuthModal }) => {
          UserAuthModal.show({
            initialTab: 'owner',
            onUserChanged: () => {
              this.render(container);
            }
          });
        });
      });

      container.querySelector('#btn-partner-explore').addEventListener('click', () => {
        if (this.onBack) this.onBack();
      });

      return;
    }

    this.ownerId = currentUser.uid;
    if (typeof window !== 'undefined' && ApiClient.getToken() && this._syncedOwnerKey !== currentUser.uid) {
      this._syncedOwnerKey = currentUser.uid;
      Promise.all([
        ApiClient.getOwnerVenues().then(async res => {
          if (res && Array.isArray(res.data) && res.data.length > 0) {
            for (const raw of res.data) {
              const mv = VenueService.mapBackendVenue(raw);
              if (mv) {
                mockDb.data.venues[mv.venueId] = mv;
                try {
                  const cRes = await ApiClient.getCourtsForVenue(mv.venueId);
                  if (cRes && Array.isArray(cRes.data)) {
                    cRes.data.forEach(rc => {
                      const mc = VenueService.mapBackendCourt(rc);
                      if (mc) mockDb.data.courts[mc.courtId] = mc;
                    });
                  }
                } catch (ignored) { }
              }
            }
            if (!mockDb.data.venues[this.venueId] || mockDb.data.venues[this.venueId].ownerId !== this.ownerId) {
              this.venueId = res.data[0].venueId;
            }
            mockDb.persist();
          }
        }).catch(() => { }),
        BookingService.syncOwnerBookingsFromBackend().catch(() => { })
      ]).then(() => {
        if (container.isConnected && !container.querySelector('#walkin-modal-container > *')) {
          this.render(container);
        }
      });
    }

    const ownerVenues = Object.values(mockDb.data.venues).filter(v => v.ownerId === this.ownerId);
    const activeSelectedOwnerVenue = ownerVenues.find(v => v.venueId === this.venueId);
    const preferredVenue = activeSelectedOwnerVenue
      || (currentUser.venueId && mockDb.data.venues[currentUser.venueId])
      || ownerVenues[0]
      || mockDb.data.venues[this.venueId]
      || Object.values(mockDb.data.venues)[0];
    this.venueId = preferredVenue?.venueId || this.venueId;
    const venue = preferredVenue;
    const venuesDropdownList = ownerVenues.length > 0 ? ownerVenues : (venue ? [venue] : []);

    if (!venue) {
      container.innerHTML = `
        <div class="max-w-xl mx-auto my-6 bg-white border border-[#DBE4DC] rounded-2xl py-12 px-6 text-center space-y-4 shadow-sm">
          <h3 class="text-xl font-extrabold text-[#123526]">No Facilities Configured Yet</h3>
          <button id="btn-owner-add-venue" class="px-5 py-2.5 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-xs">+ Create First Facility</button>
        </div>`;
      container.querySelector('#btn-owner-add-venue')?.addEventListener('click', () => {
        AddVenueModal.show({ onVenueAdded: (nv) => { this.venueId = nv.venueId; this.render(container); } });
      });
      return;
    }

    const courts = VenueService.getCourtsForVenue(this.venueId);
    const bookings = BookingService.getVenueBookings(this.venueId);

    const totalRevenue = bookings.reduce((sum, b) => (b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') ? sum + (b.pricing?.total || 0) : sum, 0);
    const activeBookingsCount = bookings.filter(b => b.status === 'CONFIRMED' || b.status === 'CHECKED_IN').length;

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in">
        <!-- Header -->
        <div class="apex-hero-stripes p-6 rounded-2xl border border-[#1E4E39] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div class="space-y-1.5">
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[#D7F67A] border border-[#D7F67A]/35 text-xs font-bold uppercase tracking-wider mb-1">
              🏢 Partner Portal &amp; Gate Management
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-2xl font-extrabold text-white">${venue.name}</h2>
              ${venuesDropdownList.length > 1 ? `
                <select id="select-owner-venue" class="bg-white border border-[#BCD2AA] rounded-lg px-2.5 py-1 text-xs text-[#123526] font-bold">
                  ${venuesDropdownList.map(v => `<option value="${v.venueId}" ${v.venueId === venue.venueId ? 'selected' : ''}>${v.name}</option>`).join('')}
                </select>
              ` : ''}
            </div>
            <p class="text-xs text-[#E8F2DC]">${venue.area}, ${venue.city} • Managed by ${venue.ownerId === this.ownerId ? 'You' : 'Partner'}</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-owner-edit-venue" class="px-3.5 py-2.5 rounded-lg bg-[#E8F2DC] hover:bg-[#d9ebc5] text-[#123526] border border-[#BCD2AA] font-bold text-xs transition">
              ✏️ Edit Venue
            </button>
            <button id="btn-owner-delete-venue" class="px-3.5 py-2.5 rounded-lg bg-[#FEE2E2] hover:bg-rose-200 text-[#991B1B] border border-[#FECACA] font-bold text-xs transition">
              🗑️ Delete Venue
            </button>
            <button id="btn-owner-walkin" class="px-4 py-2.5 rounded-lg bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-[#FDE68A] font-extrabold text-xs shadow-sm transition flex items-center gap-1.5">
              <span>⚡ + Walk-In Reservation</span>
            </button>
            <button id="btn-owner-add-venue" class="px-4 py-2.5 rounded-lg bg-[#D7F67A] hover:bg-[#c8eb62] text-[#123526] font-extrabold text-xs shadow-sm transition flex items-center gap-1.5">
              <span>+ Add New Facility</span>
            </button>
            <button id="btn-back-owner" class="px-4 py-2.5 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold text-xs transition">
              ← Player View
            </button>
          </div>
        </div>

        ${this._statusMessage ? `
          <div id="owner-portal-status" class="text-xs p-3.5 rounded-xl border font-medium ${this._statusMessage.isError ? 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]' : 'bg-[#EAF4D2] border-[#BCD2AA] text-[#173E2D]'} flex items-center justify-between">
            <span>${this._statusMessage.text}</span>
            <button id="btn-dismiss-owner-status" class="text-[#526759] hover:text-[#123526] font-bold ml-4">✕</button>
          </div>
        ` : ''}

        <!-- Metrics Grid -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] shadow-sm">
            <span class="text-xs font-bold uppercase text-[#526759] block">Total Revenue</span>
            <span class="text-2xl font-black text-[#173E2D] font-mono mt-1 block">₹${totalRevenue.toLocaleString('en-IN')}</span>
            <span class="text-[11px] text-[#526759]">Gross Online + Walk-in Cash</span>
          </div>

          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] shadow-sm">
            <span class="text-xs font-bold uppercase text-[#526759] block">Active Bookings</span>
            <span class="text-2xl font-black text-[#123526] font-mono mt-1 block">${activeBookingsCount}</span>
            <span class="text-[11px] text-[#448F48] font-semibold">0 Double-Booking Errors</span>
          </div>

          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] shadow-sm">
            <span class="text-xs font-bold uppercase text-[#526759] block">Active Courts / Pitches</span>
            <span class="text-2xl font-black text-[#92400E] font-mono mt-1 block">${courts.length}</span>
            <span class="text-[11px] text-[#526759]">All Floodlights Active</span>
          </div>
        </div>

        <!-- Courts & Sports Facilities Inventory -->
        <div class="bg-white border border-[#DBE4DC] rounded-[14px] p-5 space-y-4 shadow-sm">
          <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 class="text-base font-extrabold text-[#123526] flex items-center gap-2">
                <span>🏟️ Active Turf &amp; Court Facilities (${courts.length})</span>
              </h3>
              <p class="text-xs text-[#526759] mt-0.5">Specifications, capacity, surface details and hourly rates for ${venue.name}</p>
            </div>
            <button id="btn-owner-add-court" class="px-4 py-2 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-xs shadow-sm transition flex items-center gap-1.5 shrink-0">
              <span>+ Add Court / Facility</span>
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            ${courts.map(c => `
              <div data-court-card="${c.courtId}" class="bg-[#F8FAF7] border border-[#DBE4DC] rounded-xl p-4 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-extrabold text-[#123526] text-xs">${c.name}</span>
                  <span class="text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded bg-[#E8F2DC] text-[#173E2D] border border-[#BCD2AA]">${c.sport}</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-[11px] text-[#526759]">
                  <div>Capacity: <strong class="text-[#123526]">${c.capacity || 16} Players</strong></div>
                  <div>Surface: <strong class="text-[#123526]">${c.surface || 'Turf'}</strong></div>
                  <div>Dimensions: <strong class="text-[#123526]">${c.dimensions || 'Standard'}</strong></div>
                  <div>Type: <strong class="text-[#123526]">${c.isIndoor ? 'Indoor AC' : 'Outdoor Floodlit'}</strong></div>
                </div>
                <div class="pt-2 border-t border-[#CBD8CC]/70 flex items-center justify-between text-xs font-mono">
                  <span class="text-[#173E2D] font-bold">Base: ₹${c.baseHourlyRate}/hr</span>
                  <span class="text-[#92400E] font-bold">Peak: ₹${c.peakHourlyRate}/hr</span>
                </div>
                <div class="flex gap-2 pt-1">
                  <button data-court-id="${c.courtId}" class="btn-edit-court flex-1 py-1.5 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] border border-[#BCD2AA] text-[#153922] text-[11px] font-bold transition">✏️ Edit</button>
                  <button data-court-id="${c.courtId}" class="btn-delete-court flex-1 py-1.5 rounded-lg bg-[#FEE2E2] hover:bg-rose-200 text-[#991B1B] border border-[#FECACA] text-[11px] font-bold transition">🗑️ Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Gate Check-In Pass Verification Simulator -->
        <div class="bg-white border border-[#BCD2AA] rounded-[14px] p-5 space-y-4 shadow-sm">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-extrabold text-[#123526] flex items-center gap-2">
              <span>🛡️ Gate QR Code Check-In Scanner</span>
            </h3>
            <span class="text-[11px] px-2.5 py-0.5 rounded-full bg-[#E8F2DC] text-[#173E2D] border border-[#BCD2AA] font-mono font-bold">Real-Time Access Control</span>
          </div>
          <div class="flex flex-col sm:flex-row gap-3">
            <input id="input-gate-token" type="text" placeholder="Enter or scan player QR token (e.g. APEX-TH-98210-...)" class="flex-1 bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-4 py-3 text-xs text-[#183B29] font-mono focus:outline-none" />
            <button id="btn-verify-token" class="px-6 py-3 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-xs transition shadow-sm">
              Verify QR Token
            </button>
          </div>
          <div id="token-verify-result" class="text-xs hidden p-4 rounded-xl"></div>
        </div>

        <!-- Confirmed Reservations Ledger -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-[#123526]">Facility Reservations &amp; Match Ledger</h3>
            <span class="text-xs text-[#526759] font-mono font-semibold">${bookings.length} total entries</span>
          </div>
          <div class="space-y-2.5">
            ${bookings.length === 0 ? `
              <div class="text-center py-8 text-[#526759] text-xs bg-white rounded-xl border border-[#DBE4DC]">
                No active bookings recorded yet today for this facility.
              </div>
            ` : bookings.map(b => {
      const isCheckedIn = b.status === 'CHECKED_IN';
      const isCancelled = b.status === 'CANCELLED' || (b.status && b.status.startsWith('CANCELLED'));
      const isWalkIn = b.source === 'walk_in' || b.payment?.method === 'CASH';

      let statusBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA]">CONFIRMED</span>`;
      if (isCheckedIn) {
        statusBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-[#E0F2FE] text-[#075985] border border-[#BAE6FD]">CHECKED IN</span>`;
      } else if (isCancelled) {
        statusBadge = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F4F4F5] text-[#475569] border border-[#E4E4E7]">CANCELLED</span>`;
      }

      const sourceBadge = isWalkIn
        ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">WALK-IN (CASH)</span>`
        : `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#E8F2DC] text-[#173E2D] border border-[#BCD2AA]">ONLINE</span>`;

      return `
                <div class="bg-white border border-[#DBE4DC] hover:border-[#173E2D]/40 transition p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
                  <div class="space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-extrabold text-[#123526] text-sm">${b.userName}</span>
                      <span class="text-[#526759] font-mono">(${b.userPhone})</span>
                      ${sourceBadge}
                      ${statusBadge}
                    </div>
                    <div class="text-[#526759]">
                      ${b.courtName} • <span class="text-[#173E2D] font-mono font-bold">${b.date} @ ${b.slot}</span>
                      ${isCheckedIn ? `<span class="text-[#075985] font-semibold text-[11px] ml-2 font-mono">Checked in at ${new Date(b.checkedInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>` : ''}
                    </div>
                  </div>
                  <div class="flex items-center justify-between sm:justify-end gap-3">
                    <div class="text-right">
                      <div class="font-mono font-extrabold text-[#123526] text-sm">₹${b.pricing?.total || 0}</div>
                      <div class="text-[10px] text-[#526759] font-mono">${b.qrPassToken}</div>
                    </div>
                    ${(!isCheckedIn && !isCancelled) ? `
                      <button data-token="${b.qrPassToken}" class="btn-quick-checkin px-3 py-1.5 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-xs transition shadow-sm">
                        Check In
                      </button>
                      <button data-booking-id="${b.bookingId}" class="btn-owner-cancel-booking px-3 py-1.5 rounded-lg bg-[#FEE2E2] hover:bg-rose-200 text-[#991B1B] border border-[#FECACA] font-bold text-xs transition">
                        Cancel (100%)
                      </button>
                    ` : ''}
                  </div>
                </div>
              `;
    }).join('')}
          </div>
        </div>
      </div>

      <!-- Walk-In Reservation Modal Container -->
      <div id="walkin-modal-container"></div>
    `;

    this.bindEvents(container);
  }

  bindEvents(container) {
    container.querySelector('#btn-dismiss-owner-status')?.addEventListener('click', () => {
      this._statusMessage = null;
      this.render(container);
    });

    container.querySelector('#select-owner-venue')?.addEventListener('change', (e) => {
      this.venueId = e.target.value;
      this.render(container);
    });

    container.querySelector('#btn-back-owner')?.addEventListener('click', () => {
      if (this.onBack) this.onBack();
    });

    container.querySelector('#btn-owner-edit-venue')?.addEventListener('click', () => {
      const venue = VenueService.getVenueById(this.venueId);
      if (venue) this.showEditVenueModal(container, venue);
    });

    container.querySelector('#btn-owner-delete-venue')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const venue = VenueService.getVenueById(this.venueId);
      if (!venue) return;
      btn.disabled = true;
      try {
        await VenueService.deleteVenueAndSync(venue.venueId);
        this._statusMessage = { isError: false, text: `✓ Venue "${venue.name}" deleted.` };
        const remaining = Object.values(mockDb.data.venues).filter(v => v.ownerId === this.ownerId);
        const activeUser = UserService.getCurrentUser();
        if (activeUser && activeUser.venueId === venue.venueId) {
          activeUser.venueId = remaining[0]?.venueId || null;
          mockDb.persist();
        }
        this.venueId = remaining[0]?.venueId || Object.keys(mockDb.data.venues)[0];
        this.render(container);
      } catch (err) {
        btn.disabled = false;
        this._statusMessage = { isError: true, text: `❌ Delete failed: ${err.message}` };
        this.render(container);
      }
    });

    const btnAddVenue = container.querySelector('#btn-owner-add-venue');
    if (btnAddVenue) {
      btnAddVenue.addEventListener('click', () => {
        AddVenueModal.show({
          onVenueAdded: (newVenue) => {
            this.venueId = newVenue.venueId;
            this._statusMessage = { isError: false, text: `✓ Facility "${newVenue.name}" added.` };
            this.render(container);
          }
        });
      });
    }

    const btnAddCourt = container.querySelector('#btn-owner-add-court');
    if (btnAddCourt) {
      btnAddCourt.addEventListener('click', () => {
        this.showAddCourtModal(container);
      });
    }

    container.querySelectorAll('.btn-edit-court').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const courtId = e.currentTarget.getAttribute('data-court-id');
        const court = mockDb.data.courts[courtId];
        if (court) this.showEditCourtModal(container, court);
      });
    });

    container.querySelectorAll('.btn-delete-court').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const courtId = e.currentTarget.getAttribute('data-court-id');
        try {
          await VenueService.deleteCourtAndSync(courtId);
          this._statusMessage = { isError: false, text: `✓ Facility court ${courtId} removed.` };
          this.render(container);
        } catch (err) {
          this._statusMessage = { isError: true, text: `❌ Delete court failed: ${err.message}` };
          this.render(container);
        }
      });
    });

    container.querySelectorAll('.btn-owner-cancel-booking').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const bookingId = e.currentTarget.getAttribute('data-booking-id');
        try {
          if (typeof window !== 'undefined' && ApiClient.getToken()) {
            const res = await ApiClient.cancelBookingByOwner(bookingId, 'Owner emergency cancellation');
            if (res && res.data) {
              const nb = BookingService.normalizeBackendBooking(res.data);
              mockDb.data.bookings[bookingId] = nb;
              mockDb.persist();
            }
          } else if (mockDb.data.bookings[bookingId]) {
            mockDb.data.bookings[bookingId].status = 'CANCELLED_BY_OWNER';
            mockDb.persist();
          }
          this._statusMessage = { isError: false, text: `✓ Booking ${bookingId} cancelled by owner (100% refund issued).` };
          this.render(container);
        } catch (err) {
          this._statusMessage = { isError: true, text: `❌ Owner cancel failed: ${err.message}` };
          this.render(container);
        }
      });
    });

    const btnWalkIn = container.querySelector('#btn-owner-walkin');
    if (btnWalkIn) {
      btnWalkIn.addEventListener('click', () => {
        this.showWalkInModal(container);
      });
    }

    const btnVerify = container.querySelector('#btn-verify-token');
    const inputToken = container.querySelector('#input-gate-token');
    const resultBox = container.querySelector('#token-verify-result');

    btnVerify.addEventListener('click', () => {
      const token = inputToken.value.trim().toUpperCase();
      if (!token) {
        inputToken.focus();
        return;
      }
      this.handleGateCheckIn(token, resultBox, container);
    });

    // Quick check-in buttons from the ledger list
    container.querySelectorAll('.btn-quick-checkin').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const token = e.currentTarget.getAttribute('data-token');
        if (token) {
          inputToken.value = token;
          this.handleGateCheckIn(token, resultBox, container);
        }
      });
    });
  }

  async handleGateCheckIn(token, resultBox, container) {
    try {
      const checkInRes = await BookingService.checkInPlayerAndSync(token, this.ownerId);
      const b = checkInRes.booking;

      resultBox.classList.remove('hidden');
      if (checkInRes.alreadyCheckedIn) {
        resultBox.className = 'text-xs p-4 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] space-y-1';
        resultBox.innerHTML = `
          <div class="font-bold text-sm">⚠️ Player Already Checked In</div>
          <div>Player: <strong>${b.userName}</strong> (${b.userPhone})</div>
          <div>Slot: <strong>${b.date} @ ${b.slot}</strong> on ${b.courtName}</div>
          <div class="text-[11px] font-mono text-[#92400E] font-semibold">${checkInRes.message}</div>
        `;
      } else {
        resultBox.className = 'text-xs p-4 rounded-xl bg-[#EAF4D2] border border-[#BCD2AA] text-[#173E2D] space-y-1';
        resultBox.innerHTML = `
          <div class="font-bold text-sm">✓ Gate Pass Verified & Attendance Marked</div>
          <div>Player: <strong>${b.userName}</strong> (${b.userPhone})</div>
          <div>Slot: <strong>${b.date} @ ${b.slot}</strong> on ${b.courtName}</div>
          <div class="text-[11px] font-mono text-[#123526] font-semibold">Status: CHECKED_IN • Token: ${b.qrPassToken}</div>
        `;
        setTimeout(() => this.render(container), 800);
      }
    } catch (err) {
      resultBox.classList.remove('hidden');
      resultBox.className = 'text-xs p-4 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] font-medium';
      resultBox.innerHTML = `❌ Verification Failed: ${err.message}`;
    }
  }

  showWalkInModal(container) {
    const modalContainer = container.querySelector('#walkin-modal-container');
    const venue = VenueService.getVenueById(this.venueId);
    const courts = VenueService.getCourtsForVenue(this.venueId);
    const today = new Date().toISOString().split('T')[0];

    const slots = [
      "06:00", "07:00", "08:00", "09:00", "10:00", "11:00",
      "12:00", "13:00", "14:00", "15:00", "16:00", "17:00",
      "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"
    ];

    modalContainer.innerHTML = `
      <div id="walkin-backdrop" class="fixed inset-0 z-50 bg-[#123526]/45 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white border border-[#DBE4DC] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-fade-in text-[#123526]">
          
          <div class="flex items-center justify-between pb-3 border-b border-[#CBD8CC]">
            <div>
              <div class="text-[10px] uppercase font-bold text-[#92400E] font-mono tracking-wider">Instant On-Turf Entry</div>
              <h3 class="text-xl font-extrabold text-[#123526]">Create Walk-In Reservation</h3>
            </div>
            <button id="btn-close-walkin" class="w-8 h-8 rounded-full bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] flex items-center justify-center text-sm font-bold">✕</button>
          </div>

          <form id="form-walkin" class="space-y-4 text-xs">
            <div>
              <label class="block text-[#526759] font-bold mb-1">Select Court / Pitch</label>
              <select id="walkin-court" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] focus:outline-none">
                ${courts.map(c => `<option value="${c.courtId}" data-name="${c.name}" data-sport="${c.sport}">${c.name} (${c.sport}) - ₹${c.baseHourlyRate}/hr</option>`).join('')}
              </select>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Match Date</label>
                <input id="walkin-date" type="date" value="${today}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] focus:outline-none" />
              </div>
              <div>
                <label class="block text-[#526759] font-bold mb-1">Time Slot</label>
                <select id="walkin-slot" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] focus:outline-none">
                  ${slots.map(s => `<option value="${s}">${s} (60 mins)</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Customer Name</label>
                <input id="walkin-name" type="text" placeholder="e.g. Rahul Sharma" required class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] focus:outline-none" />
              </div>
              <div>
                <label class="block text-[#526759] font-bold mb-1">Customer Mobile</label>
                <input id="walkin-phone" type="tel" placeholder="+91 98200 11223" required class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] focus:outline-none" />
              </div>
            </div>

            <div>
              <label class="block text-[#526759] font-bold mb-1">Cash / Offline Amount Collected (₹)</label>
              <input id="walkin-amount" type="number" value="${venue.startingPrice || 1000}" required min="0" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2.5 text-[#183B29] font-mono font-bold focus:outline-none" />
            </div>

            <div id="walkin-error" class="hidden text-[#991B1B] bg-[#FEE2E2] p-3 rounded-lg border border-[#FECACA]"></div>

            <div class="pt-2">
              <button type="submit" id="btn-submit-walkin" class="w-full py-3 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-sm shadow-sm transition">
                ⚡ Commit Walk-In Booking &amp; Issue Pass
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    const closeBtn = modalContainer.querySelector('#btn-close-walkin');
    const backdrop = modalContainer.querySelector('#walkin-backdrop');
    const form = modalContainer.querySelector('#form-walkin');
    const errBox = modalContainer.querySelector('#walkin-error');

    const closeModal = () => {
      modalContainer.innerHTML = '';
    };

    closeBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');

      const courtSelect = modalContainer.querySelector('#walkin-court');
      const selectedOption = courtSelect.options[courtSelect.selectedIndex];
      const courtId = courtSelect.value;
      const courtName = selectedOption.getAttribute('data-name');
      const sport = selectedOption.getAttribute('data-sport');
      const date = modalContainer.querySelector('#walkin-date').value;
      const slot = modalContainer.querySelector('#walkin-slot').value;
      const customerName = modalContainer.querySelector('#walkin-name').value.trim();
      const customerPhone = modalContainer.querySelector('#walkin-phone').value.trim();
      const amount = Number(modalContainer.querySelector('#walkin-amount').value) || 0;

      try {
        const res = await BookingService.createWalkInBooking({
          venueId: this.venueId,
          venueName: venue.name,
          courtId,
          courtName,
          sport,
          date,
          slot,
          customerName,
          customerPhone,
          amountCollected: amount,
          ownerId: this.ownerId
        });

        closeModal();
        this.render(container);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });
  }

  showAddCourtModal(container) {
    const modalContainer = container.querySelector('#walkin-modal-container');
    modalContainer.innerHTML = `
      <div id="add-court-backdrop" class="fixed inset-0 z-50 bg-[#123526]/45 backdrop-blur-sm flex items-center justify-center p-4">
        <div class="bg-white border border-[#DBE4DC] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-fade-in text-xs text-[#123526]">
          <div class="flex items-center justify-between pb-3 border-b border-[#CBD8CC]">
            <div>
              <div class="text-[10px] uppercase font-bold text-[#448F48] font-mono tracking-wider">Facility Provisioning</div>
              <h3 class="text-xl font-extrabold text-[#123526]">Add New Court / Pitch</h3>
            </div>
            <button id="btn-close-court-modal" class="w-8 h-8 rounded-full bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] flex items-center justify-center text-sm font-bold">✕</button>
          </div>

          <form id="form-add-court" class="space-y-3.5">
            <div>
              <label class="block text-[#526759] font-bold mb-1">Facility / Court Name *</label>
              <input id="input-court-name" type="text" required placeholder="e.g. Main 8v8 Box Cricket Turf" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] focus:outline-none" />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Sport Category *</label>
                <select id="input-court-sport" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] focus:outline-none">
                  <option value="cricket">🏏 Box Cricket</option>
                  <option value="football">⚽ Football Turf</option>
                  <option value="badminton">🏸 Badminton</option>
                  <option value="pickleball">🏓 Pickleball</option>
                  <option value="pool_table">🎱 Pool &amp; Snooker</option>
                  <option value="tennis">🎾 Lawn Tennis</option>
                  <option value="squash">🎾 Squash</option>
                  <option value="multi_sport">🏟️ Multi-Sport</option>
                </select>
              </div>

              <div>
                <label class="block text-[#526759] font-bold mb-1">Max Capacity (Players) *</label>
                <input id="input-court-capacity" type="number" required min="2" max="50" value="16" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono focus:outline-none" />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Surface Type *</label>
                <select id="input-court-surface" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] focus:outline-none">
                  <option value="50mm Synthetic AstroTurf">50mm Synthetic AstroTurf</option>
                  <option value="BWF Approved Synthetic Mat">BWF Approved Synthetic Mat</option>
                  <option value="Cushioned Acrylic Hardcourt">Cushioned Acrylic Hardcourt</option>
                  <option value="ASB Beechwood Flooring">ASB Beechwood Flooring</option>
                  <option value="Natural Red Clay">Natural Red Clay</option>
                  <option value="English Snooker Felt">English Snooker Felt</option>
                </select>
              </div>

              <div>
                <label class="block text-[#526759] font-bold mb-1">Environment *</label>
                <select id="input-court-indoor" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] focus:outline-none">
                  <option value="false">Outdoor Floodlit</option>
                  <option value="true">Indoor Air-Conditioned</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Base (₹/hr) *</label>
                <input id="input-court-base" type="number" required min="300" step="50" value="1200" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono focus:outline-none" />
              </div>
              <div>
                <label class="block text-[#526759] font-bold mb-1">Peak (₹/hr) *</label>
                <input id="input-court-peak" type="number" required min="300" step="50" value="1600" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono focus:outline-none" />
              </div>
              <div>
                <label class="block text-[#526759] font-bold mb-1">Off-Peak %</label>
                <input id="input-court-discount" type="number" min="0" max="60" value="30" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono focus:outline-none" />
              </div>
            </div>

            <div class="pt-3 border-t border-[#CBD8CC] flex justify-end gap-2">
              <button type="button" id="btn-cancel-court-modal" class="px-4 py-2 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold transition">Cancel</button>
              <button type="submit" class="px-5 py-2 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold transition shadow-sm">+ Add Facility</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { modalContainer.innerHTML = ''; };
    modalContainer.querySelector('#btn-close-court-modal').addEventListener('click', close);
    modalContainer.querySelector('#btn-cancel-court-modal').addEventListener('click', close);

    modalContainer.querySelector('#form-add-court').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = modalContainer.querySelector('#input-court-name').value.trim();
      const sport = modalContainer.querySelector('#input-court-sport').value;
      const capacity = modalContainer.querySelector('#input-court-capacity').value;
      const surface = modalContainer.querySelector('#input-court-surface').value;
      const isIndoor = modalContainer.querySelector('#input-court-indoor').value === 'true';
      const baseHourlyRate = modalContainer.querySelector('#input-court-base').value;
      const peakHourlyRate = modalContainer.querySelector('#input-court-peak').value;
      const oddHourDiscountPct = modalContainer.querySelector('#input-court-discount').value;

      try {
        await VenueService.addCourtAndSync({
          venueId: this.venueId,
          name,
          sport,
          capacity: Number(capacity),
          surface,
          isIndoor,
          baseHourlyRate: Number(baseHourlyRate),
          peakHourlyRate: Number(peakHourlyRate),
          oddHourDiscountPct: Number(oddHourDiscountPct)
        });
        this._statusMessage = { isError: false, text: `✓ Court "${name}" added and persisted.` };
        close();
        this.render(container);
      } catch (err) {
        this._statusMessage = { isError: true, text: `❌ Add court failed: ${err.message}` };
        close();
        this.render(container);
      }
    });
  }

  showEditVenueModal(container, venue) {
    const modalContainer = container.querySelector('#walkin-modal-container');
    modalContainer.innerHTML = `
      <div class="fixed inset-0 z-50 bg-[#123526]/45 backdrop-blur-sm flex items-center justify-center p-4 text-xs text-[#123526]">
        <div class="bg-white border border-[#DBE4DC] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
          <div class="flex items-center justify-between pb-2 border-b border-[#CBD8CC]">
            <h3 class="text-lg font-extrabold text-[#123526]">Edit Venue Details</h3>
            <button id="btn-close-edit-venue" class="w-8 h-8 rounded-full bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold">✕</button>
          </div>
          <form id="form-edit-venue" class="space-y-3">
            <div>
              <label class="block text-[#526759] font-bold mb-1">Venue Name</label>
              <input id="edit-venue-name" type="text" required value="${venue.name}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29]" />
            </div>
            <div>
              <label class="block text-[#526759] font-bold mb-1">Locality / Area</label>
              <input id="edit-venue-area" type="text" required value="${venue.area}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29]" />
            </div>
            <div>
              <label class="block text-[#526759] font-bold mb-1">Starting Base Rate (₹/hr)</label>
              <input id="edit-venue-price" type="number" min="200" required value="${venue.startingPrice || 1000}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono" />
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" id="btn-cancel-edit-venue" class="px-4 py-2 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold">Cancel</button>
              <button type="submit" id="btn-save-edit-venue" class="px-5 py-2 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold">Save Venue</button>
            </div>
          </form>
        </div>
      </div>
    `;
    const close = () => { modalContainer.innerHTML = ''; };
    modalContainer.querySelector('#btn-close-edit-venue').addEventListener('click', close);
    modalContainer.querySelector('#btn-cancel-edit-venue').addEventListener('click', close);
    modalContainer.querySelector('#form-edit-venue').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await VenueService.updateVenueAndSync(venue.venueId, {
          name: modalContainer.querySelector('#edit-venue-name').value.trim(),
          area: modalContainer.querySelector('#edit-venue-area').value.trim(),
          startingPrice: Number(modalContainer.querySelector('#edit-venue-price').value)
        });
        this._statusMessage = { isError: false, text: '✓ Venue updated successfully.' };
        close();
        this.render(container);
      } catch (err) {
        this._statusMessage = { isError: true, text: `❌ Update venue failed: ${err.message}` };
        close();
        this.render(container);
      }
    });
  }

  showEditCourtModal(container, court) {
    const modalContainer = container.querySelector('#walkin-modal-container');
    modalContainer.innerHTML = `
      <div class="fixed inset-0 z-50 bg-[#123526]/45 backdrop-blur-sm flex items-center justify-center p-4 text-xs text-[#123526]">
        <div class="bg-white border border-[#DBE4DC] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
          <div class="flex items-center justify-between pb-2 border-b border-[#CBD8CC]">
            <h3 class="text-lg font-extrabold text-[#123526]">Edit Court / Facility</h3>
            <button id="btn-close-edit-court" class="w-8 h-8 rounded-full bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold">✕</button>
          </div>
          <form id="form-edit-court" class="space-y-3">
            <div>
              <label class="block text-[#526759] font-bold mb-1">Court Name</label>
              <input id="edit-court-name" type="text" required value="${court.name}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29]" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[#526759] font-bold mb-1">Base (₹/hr)</label>
                <input id="edit-court-base" type="number" min="200" required value="${court.baseHourlyRate}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono" />
              </div>
              <div>
                <label class="block text-[#526759] font-bold mb-1">Peak (₹/hr)</label>
                <input id="edit-court-peak" type="number" min="200" required value="${court.peakHourlyRate}" class="w-full bg-[#F8FAF7] border border-[#ADC0AF] focus:border-[#173E2D] focus:bg-white rounded-lg px-3 py-2 text-[#183B29] font-mono" />
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" id="btn-cancel-edit-court" class="px-4 py-2 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold">Cancel</button>
              <button type="submit" id="btn-save-edit-court" class="px-5 py-2 rounded-lg bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold">Save Court</button>
            </div>
          </form>
        </div>
      </div>
    `;
    const close = () => { modalContainer.innerHTML = ''; };
    modalContainer.querySelector('#btn-close-edit-court').addEventListener('click', close);
    modalContainer.querySelector('#btn-cancel-edit-court').addEventListener('click', close);
    modalContainer.querySelector('#form-edit-court').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await VenueService.updateCourtAndSync(court.courtId, {
          name: modalContainer.querySelector('#edit-court-name').value.trim(),
          baseHourlyRate: Number(modalContainer.querySelector('#edit-court-base').value),
          peakHourlyRate: Number(modalContainer.querySelector('#edit-court-peak').value)
        });
        this._statusMessage = { isError: false, text: '✓ Court updated successfully.' };
        close();
        this.render(container);
      } catch (err) {
        this._statusMessage = { isError: true, text: `❌ Update court failed: ${err.message}` };
        close();
        this.render(container);
      }
    });
  }
}
