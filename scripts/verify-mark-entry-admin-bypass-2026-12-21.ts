// Sagor 21 Dec 2026: mark-entry on/off gates principal + teacher (and
// cashier/staff) only. Admin (super_admin / plain admin) can ALWAYS
// enter marks, whatever the switches say.
// Run: npx tsx scripts/verify-mark-entry-admin-bypass-2026-12-21.ts
import { readFileSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

const { isMarkEntryAllowedForExam } = await import('../services/markEntryGate');
const openExam: any = { id: 'e1', markEntryAllowed: true };
const closedExam: any = { id: 'e2', markEntryAllowed: false };
const flaglessExam: any = { id: 'e3' };

// Admin bypass: every switch combination stays open for admin.
for (const role of ['admin', 'super_admin']) {
  check(`${role}: global off + exam closed → allowed`, isMarkEntryAllowedForExam(closedExam, false, role) === true);
  check(`${role}: global off + exam open → allowed`, isMarkEntryAllowedForExam(openExam, false, role) === true);
  check(`${role}: global on + exam closed → allowed`, isMarkEntryAllowedForExam(closedExam, true, role) === true);
  check(`${role}: switches open → allowed`, isMarkEntryAllowedForExam(openExam, true, role) === true);
}

// Principal / teacher / cashier / staff / guardian / unknown stay gated.
for (const role of ['principal', 'teacher', 'accountant', 'staff', 'guardian', null, undefined]) {
  const label = String(role);
  check(`${label}: global off → closed`, isMarkEntryAllowedForExam(openExam, false, role as any) === false);
  check(`${label}: exam closed → closed`, isMarkEntryAllowedForExam(closedExam, true, role as any) === false);
  check(`${label}: both open → allowed`, isMarkEntryAllowedForExam(openExam, true, role as any) === true);
  check(`${label}: missing flags → allowed (default open)`, isMarkEntryAllowedForExam(flaglessExam, undefined, role as any) === true);
}
// No role argument at all = old behaviour (gated) — raw switch state.
check('no role: global off → closed (raw switch state)', isMarkEntryAllowedForExam(openExam, false) === false);
check('no role: both open → allowed', isMarkEntryAllowedForExam(openExam, true) === true);

// Every gate call site must pass the viewer's role (or admin flag),
// otherwise the bypass exists in the service but never reaches a screen.
const marksEntry = read('components/MarksEntry.tsx');
const mobile = read('components/StaffMobileApp.tsx');
const examManager = read('components/ExamManager.tsx');
const appContext = read('context/AppContext.tsx');

check('desktop MarksEntry gate passes role', /isMarkEntryAllowedForExam\(currentExam, markEntryEnabled,/.test(marksEntry));
check('desktop MarksEntry admin badge label', marksEntry.includes('এন্ট্রি খোলা (admin)'));
check('mobile save gate passes role', /isMarkEntryAllowedForExam\(exams\.find\(e => e\.id === selectedExamId\), markEntryEnabled,/.test(mobile));
check('mobile closed-state memo passes role', /isMarkEntryAllowedForExam\(selectedExamForMarks, markEntryEnabled,/.test(mobile));
check('mobile exam badge passes role', /isMarkEntryAllowedForExam\(selected, markEntryEnabled,/.test(mobile));
check('mobile exam list badge passes role', /isMarkEntryAllowedForExam\(e, markEntryEnabled,/.test(mobile));
check('mobile admin badge label', mobile.includes('খোলা (admin)'));
check('context bulkUpdateMarks save gate passes role', /isMarkEntryAllowedForExam\(ex, markEntryEnabled,/.test(appContext));
check('desktop ExamManager admin badge label', examManager.includes('এন্ট্রি খোলা (admin)'));
// Toggle controls keep showing the raw switch state, not the admin's
// bypassed permission — otherwise admin could never open entry for
// teachers from a closed exam.
check('mobile toggle uses raw switch state', mobile.includes('const switchOpen = isMarkEntryAllowedForExam(selected, markEntryEnabled);'));
check('desktop toggle uses raw switch state', examManager.includes('const entryOpen = markEntryEnabled !== false && exam.markEntryAllowed !== false;'));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
