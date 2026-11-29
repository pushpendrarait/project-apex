/**
 * Project Apex - Booking Confirmation & QR Entry Pass
 */

import { OfflineStorage } from '../services/offlineStorage.js';

export class BookingConfirmation {
  constructor({ booking, onViewBookings, onHome }) {
    this.booking = booking;
    this.onViewBookings = onViewBookings;
    this.onHome = onHome;

    // Cache pass for offline gate entry resilience
    OfflineStorage.savePass(booking);
  }

  render(container) {
    container.innerHTML = `
      <div class="max-w-xl mx-auto space-y-6 animate-fade-in">
        <!-- Success Banner -->
        <div class="bg-white border border-[#DBE4DC] rounded-2xl p-6 md:p-8 text-center relative overflow-hidden shadow-sm">
          <div class="w-16 h-16 rounded-full bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] flex items-center justify-center text-3xl mx-auto mb-4 font-black">
            ✓
          </div>
          <span class="text-xs font-bold uppercase tracking-wider text-[#448F48]">Transaction Confirmed</span>
          <h2 class="text-2xl md:text-3xl font-extrabold text-[#123526] mt-1">You're Ready to Play!</h2>
          <p class="text-xs text-[#526759] mt-2">Booking ID: <span class="font-mono text-[#173E2D] font-bold">${this.booking.bookingId}</span></p>

          <!-- Gate QR Code Pass Card -->
          <div class="mt-6 bg-[#F8FAF7] border border-[#DBE4DC] p-6 rounded-xl max-w-xs mx-auto text-[#123526] shadow-sm space-y-3">
            <div class="text-[11px] font-bold tracking-widest uppercase text-[#526759]">Official Entry Pass</div>
            
            <!-- Simulated QR Pattern -->
            <div class="w-44 h-44 mx-auto bg-[#173E2D] p-2.5 rounded-xl flex items-center justify-center">
              <div class="w-full h-full border-2 border-dashed border-[#D7F67A] rounded-lg p-2 flex flex-col items-center justify-center text-[#D7F67A] text-center">
                <div class="text-2xl font-mono font-black mb-1">APEX</div>
                <div class="text-[9px] font-mono tracking-tighter text-white/90 break-all px-1">${this.booking.qrPassToken}</div>
                <div class="text-[8px] uppercase tracking-widest text-[#D7F67A] mt-2">Scan at Gate</div>
              </div>
            </div>

            <div class="font-mono text-xs font-black tracking-wider text-[#123526]">${this.booking.qrPassToken}</div>
            <div class="text-[10px] text-[#526759]">Show this pass to security / turf manager at gate</div>
          </div>

          <div class="mt-4 inline-flex items-center justify-center gap-2 px-3 py-1 rounded-full bg-[#EAF4D2] border border-[#BCD2AA] text-xs font-semibold text-[#123526]">
            <span class="w-2 h-2 rounded-full bg-[#448F48]"></span>
            Pass saved to Offline Vault (accessible without internet)
          </div>
        </div>

        <!-- Details Card -->
        <div class="bg-white border border-[#DBE4DC] rounded-2xl p-5 space-y-3 text-xs text-[#526759] shadow-sm">
          <div class="flex justify-between border-b border-[#CBD8CC]/70 pb-2">
            <span>Venue:</span>
            <span class="font-bold text-[#123526] text-right">${this.booking.venueName}</span>
          </div>
          <div class="flex justify-between border-b border-[#CBD8CC]/70 pb-2">
            <span>Court / Pitch:</span>
            <span class="font-bold text-[#123526]">${this.booking.courtName}</span>
          </div>
          <div class="flex justify-between border-b border-[#CBD8CC]/70 pb-2">
            <span>Time Slot:</span>
            <span class="font-bold text-[#173E2D] font-mono">${this.booking.date} @ ${this.booking.slot}</span>
          </div>
          <div class="flex justify-between border-b border-[#CBD8CC]/70 pb-2">
            <span>Payment Reference:</span>
            <span class="font-mono text-[#123526]">${this.booking.payment.paymentId} (${this.booking.payment.method})</span>
          </div>
          <div class="flex justify-between pt-1 text-sm font-extrabold text-[#123526]">
            <span>Total Paid:</span>
            <span class="text-[#173E2D] font-mono">₹${this.booking.pricing.total}</span>
          </div>
        </div>

        <!-- Action Buttons -->
        <div class="flex flex-col sm:flex-row gap-3">
          <button id="btn-view-my-bookings" class="flex-1 py-3.5 rounded-xl bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] border border-[#BCD2AA] font-bold text-xs transition">
            View My Bookings & Passes
          </button>
          <button id="btn-back-home" class="flex-1 py-3.5 rounded-xl bg-[#173E2D] hover:bg-[#1E4E39] text-white font-bold text-xs shadow-sm transition">
            Book Another Slot →
          </button>
        </div>
      </div>
    `;

    container.querySelector('#btn-view-my-bookings').addEventListener('click', () => {
      if (this.onViewBookings) this.onViewBookings();
    });

    container.querySelector('#btn-back-home').addEventListener('click', () => {
      if (this.onHome) this.onHome();
    });
  }
}
