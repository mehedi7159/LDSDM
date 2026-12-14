// Mobile batch 3 (14 Dec 2026, Sagor): পরীক্ষা, বিষয়/রুটিন, রিপোর্ট,
// সেটিংস, পোর্টাল + ভর্তি আবেদন — dedicated native pages.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

for (const [from, to] of [
  ['exam_settings', 'mobile_exams'],
  ['marks', 'teacher_marks'],
  ['subjects', 'mobile_subjects'],
  ['class_routine', 'mobile_routine'],
  ['admin_reports', 'mobile_reports'],
  ['academic_reports', 'mobile_reports'],
  ['settings', 'mobile_settings'],
  ['guardian_portal', 'mobile_portals'],
  ['admission_applications', 'mobile_admissions'],
  ['online_admissions', 'mobile_admissions'],
] as const) {
  check(`route ${from} -> ${to}`, new RegExp(`${from}:\\s*'${to}'`).test(src));
}
for (const m of ['mobile_exams', 'mobile_subjects', 'mobile_routine', 'mobile_reports', 'mobile_settings', 'mobile_portals', 'mobile_admissions']) {
  check(`${m} native`, new RegExp(`NATIVE_MODULES = \\[[^\\]]*'${m}'`).test(src));
}
check('principal-only routes (guardian portal safe)',
  src.includes('PRINCIPAL_NATIVE_ROUTES') && src.includes("userRole === 'principal' ? PRINCIPAL_NATIVE_ROUTES"));
check('desktop bypass helper labelled', src.includes('openDesktopModule') && src.includes('ডেস্কটপে সম্পাদনা'));

const page = (key: string) => {
  const start = src.indexOf(`activeSubModule === '${key}'`);
  const end = src.indexOf('PASSTHROUGH (shared desktop modules)');
  return start >= 0 && end > start ? src.slice(start, end) : '';
};
const exams = page('mobile_exams');
const subjects = page('mobile_subjects');
const routine = page('mobile_routine');
const reports = page('mobile_reports');
const settings = page('mobile_settings');
const portals = page('mobile_portals');
const admissions = page('mobile_admissions');

check('exams page premium + scheduled count', exams.length > 1200 && exams.includes('premiumCardCls') && exams.includes('scheduledExamSubjectIds'));
check('exams marks open/closed', exams.includes('isMarkEntryAllowedForExam'));
check('exam detail doors marks/seat/results',
  exams.includes("handleOpenModule('teacher_marks')") && exams.includes("openDesktopModule('exam_settings')") && exams.includes("openDesktopModule('results')"));
check('subjects by class chips + full marks', subjects.includes('premiumCardCls') && subjects.includes('fullMarks') && subjects.includes('flex flex-wrap'));
check('routine cards by class/day', routine.includes('premiumCardCls') && routine.includes('dayOfWeek') && routine.includes('startTime'));
check('reports key numbers', reports.includes('principalTodayAttendance') && reports.includes('allDuesSummary.totalDue') && reports.includes('principalMonthSummary'));
check('reports detailed doors desktop-labelled', reports.includes("['academic_reports'") && reports.includes('ডেস্কটপে'));
check('settings hub doors', settings.includes("handleOpenModule('user_settings')") && settings.includes('backup') && settings.includes('recycle_bin'));
check('settings accent/dark/language', settings.includes('setAccentTheme') && settings.includes('setDarkMode') && settings.includes('setLanguage'));
check('portals office preview label', portals.includes('অফিস প্রিভিউ — অভিভাবক এটা দেখে না'));
check('portals admissions door', portals.includes("handleOpenModule('mobile_admissions')"));
check('admissions pending first + approve/reject existing action',
  admissions.includes('getAdmissionApplications') && admissions.includes('updateAdmissionApplicationStatus') && admissions.includes("'approved'") && admissions.includes("'rejected'"));
check('dark parity in batch3 pages', [exams, subjects, routine, reports, settings, portals, admissions].every(p => p.includes('dark:')));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
