/**
 * Project Apex - Admin Console & Spark Quota Telemetry
 */

import { mockDb } from '../services/firebaseConfig.js';
import { ScenarioRunnerModal } from './ScenarioRunnerModal.js';

export class AdminConsole {
  constructor({ onBack }) {
    this.onBack = onBack;
  }

  render(container) {
    // Calculate current usage telemetry
    const totalVenues = Object.keys(mockDb.data.venues).length;
    const totalCourts = Object.keys(mockDb.data.courts).length;
    const totalBookings = Object.keys(mockDb.data.bookings).length;
    const totalLocks = Object.keys(mockDb.data.concurrency_locks).length;
    const totalAuditLogs = mockDb.data.audit_logs.length;

    // Simulation metrics for Spark Free Tier read/write tracking
    const estimatedDailyReads = 14 + (totalBookings * 2); // 1 per court daily + lookup
    const estimatedDailyWrites = totalBookings * 4 + totalLocks;
    const maxReads = 50000;
    const maxWrites = 20000;

    const readUsagePct = ((estimatedDailyReads / maxReads) * 100).toFixed(2);
    const writeUsagePct = ((estimatedDailyWrites / maxWrites) * 100).toFixed(2);

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="apex-hero-stripes p-6 rounded-2xl border border-[#1E4E39] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div>
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[#D7F67A] border border-[#D7F67A]/40 text-xs font-bold uppercase tracking-wider mb-2">
              ⚙️ Governance &amp; Architecture Monitor
            </div>
            <h2 class="text-2xl font-extrabold text-white">Project Apex System Telemetry</h2>
            <p class="text-xs text-[#E8F2DC]">Firebase Spark Free Tier Audit &amp; Multi-Agent Matrix</p>
          </div>

          <div class="flex items-center gap-2">
            <button id="btn-admin-run-scenarios" class="px-4 py-2.5 rounded-lg bg-[#D7F67A] hover:bg-[#c8eb62] text-[#123526] font-extrabold text-xs shadow-sm transition flex items-center gap-1.5">
              <span>⚡ Run Live Workflow Scenarios</span>
            </button>
            <button id="btn-back-admin" class="px-4 py-2.5 rounded-lg bg-[#E4EEE2] hover:bg-[#d5e5d2] text-[#153922] font-bold text-xs transition">
              ← Switch to Player View
            </button>
          </div>
        </div>

        <!-- Spark Quota Budgets -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <!-- Document Reads -->
          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] space-y-3 shadow-sm">
            <div class="flex justify-between items-center">
              <span class="text-xs font-bold uppercase text-[#526759]">Firestore Daily Reads</span>
              <span class="text-xs font-mono font-bold text-[#173E2D]">${readUsagePct}% Used</span>
            </div>
            <div class="w-full bg-[#E4EEE2] rounded-full h-2.5 overflow-hidden">
              <div class="bg-[#173E2D] h-full rounded-full transition-all" style="width: ${Math.max(readUsagePct, 1)}%"></div>
            </div>
            <div class="flex justify-between text-xs text-[#526759] font-mono">
              <span>${estimatedDailyReads} reads</span>
              <span>50,000 max/day</span>
            </div>
            <p class="text-[11px] text-[#448F48] font-medium">✓ 1-read-per-court aggregated daily doc protocol active</p>
          </div>

          <!-- Document Writes -->
          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] space-y-3 shadow-sm">
            <div class="flex justify-between items-center">
              <span class="text-xs font-bold uppercase text-[#526759]">Firestore Daily Writes</span>
              <span class="text-xs font-mono font-bold text-[#173E2D]">${writeUsagePct}% Used</span>
            </div>
            <div class="w-full bg-[#E4EEE2] rounded-full h-2.5 overflow-hidden">
              <div class="bg-[#173E2D] h-full rounded-full transition-all" style="width: ${Math.max(writeUsagePct, 1)}%"></div>
            </div>
            <div class="flex justify-between text-xs text-[#526759] font-mono">
              <span>${estimatedDailyWrites} writes</span>
              <span>20,000 max/day</span>
            </div>
            <p class="text-[11px] text-[#448F48] font-medium">✓ Atomic multi-doc commit active</p>
          </div>

          <!-- Cloud Functions Status -->
          <div class="bg-white border border-[#DBE4DC] p-5 rounded-[14px] space-y-3 shadow-sm">
            <div class="flex justify-between items-center">
              <span class="text-xs font-bold uppercase text-[#526759]">Cloud Functions</span>
              <span class="text-xs font-bold px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA]">0 DEPLOYED</span>
            </div>
            <div class="text-2xl font-black text-[#123526] font-mono">ZERO CF</div>
            <div class="text-xs text-[#526759]">100% Client-side atomic transaction compliance</div>
            <p class="text-[11px] text-[#448F48] font-medium">✓ Firebase Spark Free Tier $0.00 guarantee</p>
          </div>
        </div>

        <!-- 8 Collections Architecture Health -->
        <div class="bg-white border border-[#DBE4DC] p-6 rounded-[14px] space-y-4 shadow-sm">
          <h3 class="text-base font-extrabold text-[#123526]">8-Collection Core Architecture Status</h3>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/users</span>
              <span class="font-bold text-[#123526]">${Object.keys(mockDb.data.users).length} docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/venues</span>
              <span class="font-bold text-[#123526]">${totalVenues} docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/courts</span>
              <span class="font-bold text-[#123526]">${totalCourts} docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/availability</span>
              <span class="font-bold text-[#123526]">${Object.keys(mockDb.data.availability).length} daily docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/concurrency_locks</span>
              <span class="font-bold text-[#123526]">${totalLocks} active</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/bookings</span>
              <span class="font-bold text-[#123526]">${totalBookings} docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/transactions</span>
              <span class="font-bold text-[#123526]">${Object.keys(mockDb.data.transactions).length} docs</span>
            </div>
            <div class="bg-[#F8FAF7] p-3 rounded-xl border border-[#DBE4DC]">
              <span class="text-[#526759] block font-mono">/audit_logs</span>
              <span class="font-bold text-[#123526]">${totalAuditLogs} entries</span>
            </div>
          </div>
        </div>

        <!-- Multi-Agent Roster Table -->
        <div class="bg-white border border-[#DBE4DC] p-6 rounded-[14px] space-y-4 shadow-sm">
          <h3 class="text-base font-extrabold text-[#123526]">Project Apex Multi-Agent Roster</h3>
          <div class="overflow-x-auto rounded-lg border border-[#DBE4DC]">
            <table class="w-full text-left text-xs text-[#526759]">
              <thead class="bg-[#F8FAF7] text-[#123526] uppercase font-mono border-b border-[#CBD8CC]">
                <tr>
                  <th class="p-3">Agent</th>
                  <th class="p-3">Role</th>
                  <th class="p-3">Spec Kitty Mission</th>
                  <th class="p-3">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[#CBD8CC]/60">
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-pm</td>
                  <td class="p-3">Project Manager &amp; Spec Kitty Controller</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP01: Governance</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-ba</td>
                  <td class="p-3">Business Analyst</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP02: PRD &amp; Use Cases</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-database</td>
                  <td class="p-3">Database Expert</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP03: 8 Collections Schema</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-backend</td>
                  <td class="p-3">Backend Engineer</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP04: Atomic Locks</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-frontend</td>
                  <td class="p-3">Frontend / UI Expert</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP05: UI &amp; Slot Grid</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-mobile</td>
                  <td class="p-3">Mobile App Expert</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP06: PWA &amp; Offline Cache</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-marketing</td>
                  <td class="p-3">Marketing Expert</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP07: Growth &amp; Odd Hours</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-legal</td>
                  <td class="p-3">Legal Compliance Expert</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP08: ToS &amp; Waivers</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
                <tr>
                  <td class="p-3 font-bold text-[#123526]">apex-deployment</td>
                  <td class="p-3">Deployment Engineer</td>
                  <td class="p-3 font-mono text-[#173E2D]">WP09: Firebase Spark Tier</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-[#EAF4D2] text-[#173E2D] border border-[#BCD2AA] font-bold">Active</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#btn-back-admin').addEventListener('click', () => {
      if (this.onBack) this.onBack();
    });

    const btnScenarios = container.querySelector('#btn-admin-run-scenarios');
    if (btnScenarios) {
      btnScenarios.addEventListener('click', () => {
        ScenarioRunnerModal.show({
          onStateUpdated: () => {
            this.render(container);
          }
        });
      });
    }
  }
}
