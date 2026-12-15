#!/usr/bin/env npx tsx
/**
 * verify-mobile-dashboard-2026-12-13.ts — Batch 2 mobile Dashboard parity.
 *
 * Sagor (13 Dec): principal/admin mobile home = আজকের সিদ্ধান্ত, every
 * desktop Dashboard section present on mobile (counterpart or door),
 * minimalist, no redirect. Static checks (cloud browser is 1919px;
 * mobile <768px cannot render there).
 *
 * Run: npx tsx scripts/verify-mobile-dashboard-2026-12-13.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

const layoutSvc = read('services/dashboardLayout.ts');
const mobile = read('components/StaffMobileApp.tsx');
const desktop = read('components/Dashboard.tsx');

// 1. Every desktop Dashboard section id resolves on mobile surface.
const desktopSections = [...desktop.matchAll(/data-dashboard-section="([a-zA-Z]+)"/g)].map(m => m[1]);
const uniqueDesktop = [...new Set(desktopSections)];
check('desktop sections parsed', uniqueDesktop.length >= 10, `got ${uniqueDesktop.join(',')}`);
for (const id of uniqueDesktop) {
  const defLine = layoutSvc.split('\n').find(l => l.includes(`id: '${id}'`)) || '';
  check(`section ${id} has mobile surface`, defLine.includes("'mobile'"), defLine.trim());
}

// 2. Principal home renders each section (data-dashboard-section marker
//    in StaffMobileApp), in the agreed আজকের সিদ্ধান্ত order.
const mobileOrder = [...mobile.matchAll(/data-dashboard-section="([a-zA-Z]+)"/g)].map(m => m[1]);
for (const id of uniqueDesktop) {
  check(`mobile home renders ${id}`, mobileOrder.includes(id), mobileOrder.join(','));
}
check('mobile home renders mobileStats', mobileOrder.includes('mobileStats'));
const expectedOrder = ['hero', 'approvals', 'notices', 'mobileStats', 'tasks', 'attendance', 'finance', 'incomeExpense', 'feeCollection', 'academic', 'reports', 'doors'];
const firstIdx = expectedOrder.map(id => mobileOrder.indexOf(id));
check(
  'principal sections in agreed order',
  firstIdx.every((v, i) => v >= 0 && (i === 0 || v > firstIdx[i - 1])),
  `order=${mobileOrder.join(',')}`
);

// 3. Quick actions: নতুন ভর্তি, সব মডিউল, হাজিরা, নোটিশ for principal
//    (ফি আদায় tile replaced by সব মডিউল, Sagor 15 Dec).
for (const [id, mod] of [['admission', 'student_admission'], ['all_modules', 'all_modules'], ['attendance', 'attendance'], ['notices', 'notice_board']] as const) {
  check(`quick action ${id} -> ${mod}`, mobile.includes(`id: '${id}'`) && mobile.includes(`moduleKey: '${mod}'`));
}

// 4. সব মডিউল tile at end of principal home.
check('সব মডিউল tile on home', mobile.includes('data-home-all-modules'));

// 5. Non-principal homes unchanged: their visible sections stay
//    hero + mobileStats only (teacher/cashier dead checks stay dead).
check(
  'non-principal sections limited to hero/mobileStats',
  /userRole === 'principal' \? resolvedMobileSections : resolvedMobileSections\.filter/.test(mobile)
);

// 6. Heavy desktop Dashboard must not join the mobile chunk.
check('no Dashboard import in StaffMobileApp', !/from '\.\/Dashboard'/.test(mobile));

// 7. Needs-attention only when present (approvals/notices gated).
check('approvals gated on pending count', /pendingMembers\.length > 0/.test(mobile));
check('urgent notices gated', /urgentNotices\.length > 0/.test(mobile));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
