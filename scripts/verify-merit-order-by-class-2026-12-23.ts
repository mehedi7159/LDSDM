/**
 * verify-merit-order-by-class-2026-12-23.ts — Sagor 23 Dec 2026 (রাত):
 * মেধাক্রম প্লে–পঞ্চম শ্রেণিতে মোট নম্বরে, ষষ্ঠ–দশমে জিপিএ তারপর
 * মোট নম্বরে। ফেল পাস করা সবার নিচে দুই নিয়মেই। মোট সমান হলে
 * জিপিএ বেশি যার সে উপরে। শ্রেণি চেনা না গেলে জিপিএ নিয়ম।
 *
 * Run: npx tsx scripts/verify-merit-order-by-class-2026-12-23.ts
 */
import { compareMeritOrder, isTotalMeritClass } from '../services/meritOrder';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (!cond) { failures++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
  else console.log(`ok   ${name}`);
}

const play = [
  { name: 'মাসুমা', totalMarks: 447, gpa: 5.0 },
  { name: 'রাবেয়া', totalMarks: 462, gpa: 4.8 },
  { name: 'নাজিম', totalMarks: 482, gpa: 5.0 },
  { name: 'আদিবা', totalMarks: 462, gpa: 5.0 },
];
const names = (rows: { name: string }[]) => rows.map(r => r.name).join(',');

check('Play: total-first order নাজিম,আদিবা,রাবেয়া,মাসুমা',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'Play'))) === 'নাজিম,আদিবা,রাবেয়া,মাসুমা',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'Play'))));
check('Class 5 Bangla name total-first',
  names([...play].sort((a, b) => compareMeritOrder(a, b, '৫ম শ্রেণি'))) === 'নাজিম,আদিবা,রাবেয়া,মাসুমা');
check('শিশু = Play total-first',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'শিশু'))) === 'নাজিম,আদিবা,রাবেয়া,মাসুমা');
check('Class 6: GPA-first unchanged নাজিম,আদিবা,মাসুমা,রাবেয়া',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'Class 6'))) === 'নাজিম,আদিবা,মাসুমা,রাবেয়া',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'Class 6'))));
check('৬ষ্ঠ শ্রেণী GPA-first',
  names([...play].sort((a, b) => compareMeritOrder(a, b, '৬ষ্ঠ শ্রেণী'))) === 'নাজিম,আদিবা,মাসুমা,রাবেয়া');
check('unknown class: GPA-first',
  names([...play].sort((a, b) => compareMeritOrder(a, b, 'কিছু'))) === 'নাজিম,আদিবা,মাসুমা,রাবেয়া');
check('no class (mixed list): GPA-first',
  names([...play].sort((a, b) => compareMeritOrder(a, b))) === 'নাজিম,আদিবা,মাসুমা,রাবেয়া');

for (const cls of ['Play', 'Class 1', 'Class 5', 'শিশু', '১ম শ্রেণী', '৫ম শ্রেণী'])
  check(`isTotalMeritClass ${cls}`, isTotalMeritClass(cls));
for (const cls of ['Class 6', 'Class 10', '৬ষ্ঠ শ্রেণি', '১০ম শ্রেণী', '', 'Class 11'])
  check(`not total-merit ${cls || '(empty)'}`, !isTotalMeritClass(cls));

const withFail = [
  { name: 'ফেল-বেশি-মোট', totalMarks: 490, gpa: 0, isFail: true, failCount: 1 },
  { name: 'পাস-কম-মোট', totalMarks: 300, gpa: 3.0 },
];
check('Play: fail below pass despite higher total',
  names([...withFail].sort((a, b) => compareMeritOrder(a, b, 'Play'))) === 'পাস-কম-মোট,ফেল-বেশি-মোট');
check('Class 8: fail below pass despite higher total',
  names([...withFail].sort((a, b) => compareMeritOrder(a, b, 'Class 8'))) === 'পাস-কম-মোট,ফেল-বেশি-মোট');
check('equal total: higher GPA first (Play)',
  compareMeritOrder({ totalMarks: 462, gpa: 5 }, { totalMarks: 462, gpa: 4.8 }, 'Play') < 0);

// Callers pass their class; public portal untouched (GPA sort stays).
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
check('tabulation passes classLevel', src('components/ClassResultView.tsx').includes('compareMeritOrder(a, b, classLevel)'));
check('marksheet rank passes student class', (src('components/ResultView.tsx').match(/compareMeritOrder\([^)]*student\.classLevel\)/g) || []).length >= 7);
check('sms rank passes student class', src('services/smsNotificationService.ts').includes('student.classLevel'));
check('promotion passes source class', src('services/promotionService.ts').includes('sourceClassIdentifier'));
check('mobile results pass active class', src('components/StaffMobileApp.tsx').includes('compareMeritOrder(a.res, b.res, active)'));
check('public portal GPA sort untouched', src('components/WebResultView.tsx').includes('if (b.gpa !== a.gpa) return b.gpa - a.gpa;'));

console.log(`\n${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
