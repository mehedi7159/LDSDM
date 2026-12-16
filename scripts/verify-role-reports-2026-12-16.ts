// Role dashboards (16 Dec 2026, Sagor): teacher/cashier/staff/guardian
// homes get their own needed data representation + reports, same
// design, present data only, guardian child-scoped, overflow-safe.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};
const home = src.slice(src.indexOf('HOME DASHBOARD'));
const once = (marker: string) =>
  (home.match(new RegExp(`data-role-report="${marker}"`, 'g')) ?? []).length === 1;

// Teacher: own classes only.
check('teacher report card once', once('teacher'));
check('teacher 7d trend + ring', src.includes('teacherTrend7') && home.includes('data-ring="teacher-attendance"'));
check('teacher seat fill vs 30 own classes', src.includes('teacherSeatRows') && home.includes('আসন পূরণ'));
check('teacher GPA bands + merit + at-risk own class', src.includes('teacherGpaBands') && src.includes('teacherMeritTop') && src.includes('teacherAtRisk'));
check('teacher pending marks entry', src.includes('teacherMarksPending'));
check('teacher chronic absentees own class', src.includes('teacherChronic'));

// Cashier.
check('cashier report card once', once('cashier'));
check('cashier collection progress vs expected', home.includes('data-bar="cashier-progress"'));
check('cashier top debtors', home.includes('cashierAging.agedRows.slice(0, 3)'));
check('cashier week collection bars', src.includes('cashierWeek') && home.includes('data-bar="cashier-week"'));
check('cashier payment method split', src.includes('cashierMethods'));
check('cashier zero-fee/waived count', src.includes('cashierZeroFee'));

// Staff.
check('staff report card once', once('staff'));
check('staff approvals/tasks counts', src.includes('staffPendingLeaves') && src.includes('staffPendingAdmissions'));
check('staff attendance summary today', src.includes('staffAttToday'));

// Guardian: child-scoped only, from guardianChildReports.
check('guardian extras in child reports', src.includes('gpaTrend') && src.includes('subjectBars') && src.includes('monthTrend') && src.includes('routineToday'));
check('guardian ring', home.includes('data-ring="guardian-attendance"'));
check('guardian no whole-school dues', !home.slice(home.indexOf('GUARDIAN: per-child'), home.indexOf('STAFF: students by class')).includes('allDuesSummary'));

// Shared rules.
check('overflow-safe amounts reused', (home.match(/premiumAmountCls/g) ?? []).length >= 10);
check('no projections', !src.includes('roleProjected') && !home.includes('(ধারণা)'));
check('honest empty states', home.includes('রেকর্ড নেই') || home.includes('No record'));


// Expansion (16 Dec, Sagor): every input data type -> present-state
// representation; best on home, rest in role report hub.
for (const marker of ['subjectAverages','classComparison','expenseCategories','incomeCategories','collectionByClass','duesByClass','leaveSummary','syllabusProgress','examReadiness','incompleteInfo','chronicAll','noticeSummary','calendarUpcoming','admissionFunnelRows','routineTodayByClass']) {
  check(`moreReports ${marker}`, src.includes(marker));
}
check('hub role-scoped sections', home.includes('data-report-hub') || src.includes('data-report-hub'));
check('hub guardian child only', src.includes('guardianSyllabus'));
check('syllabus from context', src.includes('syllabusItems'));


// Principal home expansion (16 Dec, Sagor): curated, no repeats.
check('principal deep reports once', (home.match(/data-dashboard-section="deepReports"/g) ?? []).length === 1);
check('principal subject avg + class comparison', home.includes('বিষয়ে গড়') && home.includes('শ্রেণি তুলনা'));
check('principal expense + collection by class', home.includes('ব্যয়ের খাত') && home.includes('শ্রেণি অনুযায়ী আদায়'));
check('principal syllabus + leave + incomplete', home.includes('সিলেবাস অগ্রগতি') && home.includes('ছুটির অবস্থা') && home.includes('অসম্পূর্ণ তথ্য'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
