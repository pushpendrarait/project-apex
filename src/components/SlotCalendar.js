/**
 * Project Apex - Interactive Slot Calendar & Grid Component
 * BookMyShow Showtime Selection & Snabbit Turf Experience
 * Features:
 * - Time-of-day tabs (Morning, Afternoon 35% OFF, Prime Evening, Night Owl)
 * - BookMyShow showtime pills with color-coded live availability status
 * - Sticky mobile/desktop checkout summary bar with 5-minute atomic lock lease
 */

import { VenueService } from '../services/venueService.js';
import { ConcurrencyService } from '../services/concurrencyService.js';
import { UserService } from '../services/userService.js';
import { calculateSlotPrice } from '../services/pricingEngine.js';

export class SlotCalendar {
  constructor({ venue, onProceedToCheckout, onBack }) {
    this.venue = venue;
    this.courts = VenueService.getCourtsForVenue(venue.venueId);
    this.selectedCourt = this.courts[0] || null;
    this.selectedDate = this.getFormattedDate(0); // Today YYYY-MM-DD
    this.selectedSlot = null;
    this.selectedTimeBand = 'all'; // 'all', 'morning', 'afternoon', 'evening', 'night'
    this.onProceedToCheckout = onProceedToCheckout;
    this.onBack = onBack;
    this.availability = null;
  }

  getFormattedDate(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  render(container) {
    if (!this.selectedCourt) {
      container.innerHTML = `
        <div class="bg-white border border-[#DBE4DC] rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div class="text-3xl">🏟️</div>
          <h3 class="text-xl font-extrabold text-[#123526]">${this.venue.name}</h3>
          <p class="text-xs text-[#526759]">No courts or turfs are configured for this facility yet.</p>
          <button id="btn-back-venues" class="px-4 py-2 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] border border-[#BCD2AA] text-xs font-bold text-[#153922]">← Back to Venues</button>
        </div>`;
      container.querySelector('#btn-back-venues')?.addEventListener('click', () => this.onBack && this.onBack());
      return;
    }
    this.availability = VenueService.getDailyAvailability(this.selectedCourt.courtId, this.selectedDate);

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in pb-28 md:pb-24">
        
        <!-- 1. BACK NAVIGATION & EDITORIAL VENUE HEADER -->
        <div class="bg-white border border-[#DBE4DC] rounded-[14px] p-5 md:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
          <div class="flex items-start sm:items-center gap-4 z-10">
            <button id="btn-back-venues" class="p-2 px-3.5 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] border border-[#BCD2AA] transition active:scale-95 flex items-center gap-1.5 text-xs font-bold shrink-0">
              <span>←</span>
              <span>Back to Venues</span>
            </button>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-xl md:text-2xl font-extrabold text-[#123526] tracking-tight">${this.venue.name}</h2>
                <span class="text-xs font-bold text-[#92400E] bg-[#FEF3C7] px-2 py-0.5 rounded-md border border-[#FDE68A]">
                  ★ ${this.venue.rating}
                </span>
              </div>
              <p class="text-xs text-[#526759] mt-0.5 flex items-center gap-1">
                <span>📍</span> ${this.venue.address}
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 z-10">
            <span class="px-3 py-1 rounded-full text-xs font-bold bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full bg-[#448F48] animate-pulse"></span>
              ⚡ Live Dynamic Pricing Active
            </span>
            <span class="px-3 py-1 rounded-full text-xs font-bold bg-[#F3E8FF] text-[#6B21A8] border border-[#D8B4FE]">
              Odd-Hour 35% OFF
            </span>
          </div>
        </div>

        <!-- TWO-COLUMN EDITORIAL SPLIT (Venue Specs & Court Switcher | Date & Slot Matrix) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          <!-- LEFT PANEL: Court / Pitch Selection & Venue Booking Policy -->
          <div class="lg:col-span-4 space-y-4">
            <div class="bg-white border border-[#DBE4DC] rounded-[14px] p-4 md:p-5 shadow-sm space-y-3">
              <div class="flex items-center justify-between border-b border-[#CBD8CC]/70 pb-2.5">
                <label class="block text-xs font-extrabold uppercase tracking-wider text-[#123526]">Select Pitch / Court</label>
                <span class="text-xs text-[#526759] font-semibold">${this.courts.length} court${this.courts.length === 1 ? '' : 's'} available</span>
              </div>

              <div class="space-y-2.5">
                ${this.courts.map(court => {
                  const isSelected = this.selectedCourt.courtId === court.courtId;
                  const sportIcon = court.sport === 'cricket' ? '🏏' : court.sport === 'football' ? '⚽' : court.sport === 'badminton' ? '🏸' : court.sport === 'pickleball' ? '🏓' : '🎯';
                  return `
                    <button data-court-id="${court.courtId}" class="court-tab w-full text-left p-4 rounded-xl border transition-all duration-150 relative ${isSelected ? 'bg-[#173E2D] border-[#173E2D] text-white shadow-md' : 'bg-[#F8FAF7] border-[#DBE4DC] text-[#123526] hover:border-[#BCD2AA] hover:bg-[#E8F2DC]/50'}">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-extrabold text-sm flex items-center gap-1.5">
                          <span>${sportIcon}</span>
                          <span>${court.name}</span>
                        </span>
                        <span class="text-[10px] font-bold px-2 py-0.5 rounded uppercase ${isSelected ? 'bg-[#D7F67A] text-[#123526]' : 'bg-[#E8F2DC] text-[#173E2D] border border-[#BCD2AA]'}">${court.sport}</span>
                      </div>
                      <div class="text-xs mt-1 ${isSelected ? 'text-[#E8F2DC]' : 'text-[#526759]'}">${court.surface} • ${court.dimensions}</div>
                      <div class="flex items-center justify-between mt-2.5 pt-2 border-t ${isSelected ? 'border-white/15' : 'border-[#CBD8CC]/70'}">
                        <span class="text-xs font-bold ${isSelected ? 'text-white' : 'text-[#123526]'}">Base: ₹${court.baseHourlyRate}/hr</span>
                        <span class="text-[11px] font-bold ${isSelected ? 'text-[#D7F67A]' : 'text-[#6B21A8]'}">Odd-Hour: ₹${Math.round(court.baseHourlyRate * 0.65)}/hr</span>
                      </div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <!-- Booking Policy Box (Matching Reference Detail Card) -->
            <div class="bg-[#F8FAF7] border border-[#DBE4DC] rounded-[14px] p-4 text-xs text-[#526759] space-y-2">
              <div class="font-extrabold text-[#123526] uppercase tracking-wider text-[11px]">Fair Cancellation &amp; Hold Policy</div>
              <p>Slots held for <strong class="text-[#123526]">5 minutes</strong> upon selection for seamless UPI checkout.</p>
              <p>Full refund up to 6 hrs before kick-off; 50% refund between 2–6 hrs prior.</p>
            </div>
          </div>

          <!-- RIGHT PANEL: Date Strip, Time-of-Day Bands, Legend & Slot Pills -->
          <div class="lg:col-span-8 bg-white border border-[#DBE4DC] rounded-[14px] p-4 md:p-6 shadow-sm space-y-5">

            <!-- DATE SELECTOR STRIP -->
            <div class="space-y-2">
              <label class="block text-xs font-extrabold uppercase tracking-wider text-[#526759]">Select Date</label>
              <div class="flex gap-2.5 overflow-x-auto pb-1.5 scrollbar-none">
                ${[0, 1, 2, 3, 4, 5, 6].map(offset => {
                  const dateStr = this.getFormattedDate(offset);
                  const d = new Date();
                  d.setDate(d.getDate() + offset);
                  const dayName = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' });
                  const dayNum = d.getDate();
                  const monthName = d.toLocaleDateString('en-US', { month: 'short' });
                  const isSelected = this.selectedDate === dateStr;

                  return `
                    <button data-date="${dateStr}" class="date-chip shrink-0 min-w-[88px] px-3.5 py-2.5 rounded-xl border text-center transition-all duration-150 ${isSelected ? 'bg-[#173E2D] text-white border-[#173E2D] font-extrabold shadow-sm' : 'bg-[#F8FAF7] border-[#DBE4DC] text-[#123526] hover:border-[#BCD2AA] hover:bg-[#E8F2DC]/60'}">
                      <div class="text-[10px] uppercase font-bold tracking-wider ${isSelected ? 'text-[#D7F67A]' : 'text-[#526759]'}">${dayName}</div>
                      <div class="text-sm font-black mt-0.5 leading-tight">${dayNum} ${monthName}</div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <!-- TIME-OF-DAY TABS -->
            <div class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="block text-xs font-extrabold uppercase tracking-wider text-[#526759]">Time-of-Day Filter</label>
                <span class="text-[11px] text-[#6B21A8] font-bold">⚡ Odd-Hours automatically discounted</span>
              </div>

              <div class="flex flex-wrap gap-2 text-xs">
                <button data-band="all" class="time-band-tab px-3 py-1.5 rounded-lg border font-bold transition ${this.selectedTimeBand === 'all' ? 'bg-[#173E2D] text-white border-[#173E2D] shadow-sm' : 'bg-[#F8FAF7] border-[#DBE4DC] text-[#153922] hover:bg-[#E4EEE2]'}">
                  🕒 All Slots
                </button>
                <button data-band="morning" class="time-band-tab px-3 py-1.5 rounded-lg border font-bold transition flex items-center gap-1.5 ${this.selectedTimeBand === 'morning' ? 'bg-[#173E2D] text-white border-[#173E2D] shadow-sm' : 'bg-[#F8FAF7] border-[#DBE4DC] text-[#153922] hover:bg-[#E4EEE2]'}">
                  <span>🌅 Morning</span>
                  <span class="text-[10px] opacity-80 font-mono">(06:00 - 12:00)</span>
                </button>
                <button data-band="afternoon" class="time-band-tab px-3 py-1.5 rounded-lg border font-bold transition flex items-center gap-1.5 ${this.selectedTimeBand === 'afternoon' ? 'bg-[#6B21A8] text-white border-[#6B21A8] shadow-sm' : 'bg-[#F3E8FF]/60 border-[#D8B4FE] text-[#6B21A8] hover:bg-[#F3E8FF]'}">
                  <span>☀️ Afternoon</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/80 text-[#6B21A8] font-bold">35% OFF</span>
                </button>
                <button data-band="evening" class="time-band-tab px-3 py-1.5 rounded-lg border font-bold transition flex items-center gap-1.5 ${this.selectedTimeBand === 'evening' ? 'bg-[#991B1B] text-white border-[#991B1B] shadow-sm' : 'bg-[#FEE2E2]/60 border-[#FECACA] text-[#991B1B] hover:bg-[#FEE2E2]'}">
                  <span>🌆 Prime Evening</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/80 text-[#991B1B] font-bold">PEAK</span>
                </button>
                <button data-band="night" class="time-band-tab px-3 py-1.5 rounded-lg border font-bold transition flex items-center gap-1.5 ${this.selectedTimeBand === 'night' ? 'bg-[#6B21A8] text-white border-[#6B21A8] shadow-sm' : 'bg-[#F3E8FF]/60 border-[#D8B4FE] text-[#6B21A8] hover:bg-[#F3E8FF]'}">
                  <span>🌙 Night Owl</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/80 text-[#6B21A8] font-bold">25% OFF</span>
                </button>
              </div>
            </div>

            <!-- SLOT STATUS LEGEND -->
            <div class="flex flex-wrap items-center gap-4 text-xs text-[#526759] bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-white border border-[#173E2D]"></span>
                <span>Available</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-[#F3E8FF] border border-[#D8B4FE]"></span>
                <span>Odd-Hour (35% OFF)</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-[#FEE2E2] border border-[#FECACA]"></span>
                <span>Prime Peak</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-[#173E2D]"></span>
                <span class="text-[#173E2D] font-bold">Selected</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-[#FEF3C7] border border-[#FDE68A]"></span>
                <span>In Checkout</span>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="w-3 h-3 rounded bg-[#F3F4F6] border border-[#E5E7EB]"></span>
                <span class="line-through text-[#9CA3AF]">Booked</span>
              </div>
            </div>

            <!-- TIME SLOTS GRID -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="block text-xs font-extrabold uppercase tracking-wider text-[#526759]">Select 1-Hour Time Slot</label>
                <span class="text-xs text-[#526759]">Click any open slot to preview price</span>
              </div>

              <div id="slots-grid" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                ${this.renderSlotsGrid()}
              </div>
            </div>

          </div>
        </div>

        <!-- STICKY BOTTOM CHECKOUT SUMMARY BAR -->
        <div id="checkout-cta-bar" class="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D8E2DA] px-4 md:px-8 py-3.5 shadow-[0_-6px_24px_rgba(18,53,38,0.08)]">
          <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            
            <!-- Summary Info -->
            <div id="selected-slot-summary" class="text-xs md:text-sm text-[#526759] w-full sm:w-auto">
              ${this.selectedSlot ? this.renderSlotSummary() : `
                <div class="flex items-center gap-2.5 text-[#526759]">
                  <span class="text-xl">👆</span>
                  <div>
                    <span class="font-bold text-[#123526] text-xs md:text-sm">No slot selected yet</span>
                    <p class="text-[11px] text-[#526759]">Pick a time slot above to calculate dynamic pricing and reserve.</p>
                  </div>
                </div>
              `}
            </div>

            <!-- Proceed Button -->
            <button id="btn-lock-proceed" ${!this.selectedSlot ? 'disabled' : ''} class="w-full sm:w-auto px-7 py-3 rounded-xl bg-[#173E2D] hover:bg-[#1E4E39] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs md:text-sm shadow-sm transition active:scale-95 flex items-center justify-center gap-2 shrink-0">
              <span>🔒 Lock Slot & Proceed</span>
              <span class="text-[10px] bg-[#D7F67A] text-[#123526] px-2 py-0.5 rounded font-mono font-bold">5-min Lease</span>
            </button>

          </div>
        </div>

      </div>
    `;

    this.bindEvents(container);
  }

  renderSlotsGrid() {
    let slots = Object.values(this.availability.slots).sort((a, b) => a.slotTime.localeCompare(b.slotTime));

    // Filter by time-of-day band if selected
    if (this.selectedTimeBand !== 'all') {
      slots = slots.filter(s => {
        const hour = parseInt(s.slotTime.split(':')[0], 10);
        if (this.selectedTimeBand === 'morning') return hour >= 6 && hour < 12;
        if (this.selectedTimeBand === 'afternoon') return hour >= 12 && hour < 16;
        if (this.selectedTimeBand === 'evening') return hour >= 16 && hour < 22;
        if (this.selectedTimeBand === 'night') return hour >= 22 || hour < 6;
        return true;
      });
    }

    if (slots.length === 0) {
      return `
        <div class="col-span-full py-10 text-center bg-[#F8FAF7] rounded-xl border border-[#DBE4DC] text-[#526759] text-xs">
          No operating slots found for this time-of-day band. Try switching to "All Slots".
        </div>
      `;
    }

    return slots.map(slot => {
      const isSelected = this.selectedSlot === slot.slotTime;
      const isBooked = slot.status === 'BOOKED';
      const isReserved = slot.status === 'RESERVED';

      let slotClasses = "p-3.5 rounded-xl border text-left transition-all duration-150 relative flex flex-col justify-between h-24 ";

      if (isSelected) {
        slotClasses += "bg-[#173E2D] text-white border-[#173E2D] ring-2 ring-[#448F48]/40 shadow-md scale-[1.02]";
      } else if (isBooked) {
        slotClasses += "bg-[#F3F4F6] border-[#E5E7EB] text-[#9CA3AF] cursor-not-allowed opacity-80";
      } else if (isReserved) {
        slotClasses += "bg-[#FEF3C7] border-[#FDE68A] text-[#92400E] cursor-not-allowed";
      } else if (slot.isOddHour) {
        slotClasses += "bg-[#F3E8FF]/60 hover:border-[#6B21A8] border-[#D8B4FE] text-[#123526] shadow-sm";
      } else if (slot.isPeak) {
        slotClasses += "bg-[#FEE2E2]/50 hover:border-[#991B1B] border-[#FECACA] text-[#123526] shadow-sm";
      } else {
        slotClasses += "bg-[#F8FAF7] hover:bg-white hover:border-[#173E2D] border-[#DBE4DC] text-[#123526] shadow-sm";
      }

      return `
        <button data-slot="${slot.slotTime}" ${isBooked || isReserved ? 'disabled' : ''} class="slot-cell ${slotClasses}">
          <div class="flex items-center justify-between w-full">
            <span class="font-extrabold text-sm ${isSelected ? 'text-white' : isBooked ? 'text-[#9CA3AF]' : 'text-[#123526]'}">${slot.slotTime}</span>
            ${slot.isOddHour && !isBooked ? `
              <span class="text-[9px] font-bold px-1.5 py-0.5 rounded ${isSelected ? 'bg-[#D7F67A] text-[#123526]' : 'bg-[#F3E8FF] text-[#6B21A8] border border-[#D8B4FE]'}">
                -${slot.discountPct}%
              </span>
            ` : ''}
            ${slot.isPeak && !isBooked ? `
              <span class="text-[9px] font-bold px-1.5 py-0.5 rounded ${isSelected ? 'bg-[#D7F67A] text-[#123526]' : 'bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA]'}">
                PEAK
              </span>
            ` : ''}
          </div>

          <div class="w-full mt-auto">
            ${isBooked ? `
              <span class="text-[10px] font-bold text-[#9CA3AF] block">Sold Out</span>
            ` : isReserved ? `
              <span class="text-[10px] font-bold text-[#92400E] block flex items-center gap-1">
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span> In Checkout
              </span>
            ` : `
              <div class="flex items-baseline justify-between">
                <span class="text-xs font-extrabold ${isSelected ? 'text-[#D7F67A]' : slot.isOddHour ? 'text-[#6B21A8]' : 'text-[#173E2D]'}">₹${slot.currentPrice}</span>
                ${slot.isOddHour ? `
                  <span class="text-[10px] line-through ${isSelected ? 'text-white/70' : 'text-[#526759]'}">₹${slot.basePrice}</span>
                ` : ''}
              </div>
            `}
          </div>
        </button>
      `;
    }).join('');
  }

  renderSlotSummary() {
    const pricing = calculateSlotPrice({
      court: this.selectedCourt,
      slotTime: this.selectedSlot,
      city: this.venue.city
    });

    return `
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-extrabold text-[#123526] text-sm md:text-base">${this.selectedCourt.name}</span>
          <span class="text-xs px-2.5 py-0.5 rounded-full bg-[#E8F2DC] text-[#173E2D] font-mono font-bold border border-[#BCD2AA]">
            ${this.selectedDate} @ ${this.selectedSlot}
          </span>
        </div>
        <div class="text-xs text-[#526759] flex flex-wrap items-center gap-3">
          <span>Base Rate: ₹${pricing.baseRate}</span>
          ${pricing.isOddHour ? `<span class="text-[#6B21A8] font-bold">⚡ Odd-Hour Discount: -₹${pricing.oddHourDiscountAmount} (${pricing.bandName})</span>` : ''}
          ${pricing.isPeak ? `<span class="text-[#991B1B] font-bold">Peak Pricing Active</span>` : ''}
          <span class="text-[#123526]">Total: <strong class="text-[#173E2D] font-black text-sm">₹${pricing.total}</strong></span>
        </div>
      </div>
    `;
  }

  bindEvents(container) {
    // Back to venues
    const btnBack = container.querySelector('#btn-back-venues');
    if (btnBack) {
      btnBack.addEventListener('click', () => {
        if (this.onBack) this.onBack();
      });
    }

    // Court tabs
    container.querySelectorAll('.court-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        const courtId = e.currentTarget.getAttribute('data-court-id');
        this.selectedCourt = this.courts.find(c => c.courtId === courtId);
        this.selectedSlot = null;
        this.render(container);
      });
    });

    // Date chips
    container.querySelectorAll('.date-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        this.selectedDate = e.currentTarget.getAttribute('data-date');
        this.selectedSlot = null;
        this.render(container);
      });
    });

    // Time-of-day tabs
    container.querySelectorAll('.time-band-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        this.selectedTimeBand = e.currentTarget.getAttribute('data-band');
        this.render(container);
      });
    });

    // Slot cells
    container.querySelectorAll('.slot-cell:not([disabled])').forEach(cell => {
      cell.addEventListener('click', (e) => {
        this.selectedSlot = e.currentTarget.getAttribute('data-slot');
        this.render(container);
      });
    });

    // Lock & Proceed
    const btnLock = container.querySelector('#btn-lock-proceed');
    if (btnLock) {
      btnLock.addEventListener('click', async () => {
        if (!this.selectedSlot) return;

        btnLock.disabled = true;
        btnLock.innerHTML = `<span class="animate-spin inline-block mr-2">⏳</span> Acquiring Atomic Lock...`;

        try {
          let currentUser = UserService.getCurrentUser();
          if (!currentUser) {
            import('./UserAuthModal.js').then(({ UserAuthModal }) => {
              UserAuthModal.show({
                initialTab: 'signin',
                onUserChanged: (newUser) => {
                  if (newUser && btnLock) {
                    btnLock.click();
                  }
                }
              });
            });
            btnLock.disabled = false;
            btnLock.innerHTML = `<span>🔒 Lock Slot & Proceed (5-min Lease)</span> <span>→</span>`;
            return;
          }

          // Acquire Phase 1 5-minute atomic lock lease
          const lockResult = await ConcurrencyService.acquireLock({
            courtId: this.selectedCourt.courtId,
            date: this.selectedDate,
            slot: this.selectedSlot,
            userId: currentUser.uid
          });

          const pricing = calculateSlotPrice({
            court: this.selectedCourt,
            slotTime: this.selectedSlot,
            city: this.venue.city
          });

          if (this.onProceedToCheckout) {
            this.onProceedToCheckout({
              venue: this.venue,
              court: this.selectedCourt,
              date: this.selectedDate,
              slot: this.selectedSlot,
              pricing,
              lease: lockResult.lease
            });
          }
        } catch (err) {
          alert(`Lock Acquisition Error: ${err.message}`);
          this.render(container);
        }
      });
    }
  }
}
