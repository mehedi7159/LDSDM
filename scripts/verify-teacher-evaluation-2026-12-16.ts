// Teacher evaluation (16 Dec 2026, Sagor — contract 2027): 100 =
// admission 20 + discipline 20 + regularity 20 (auto) + teaching 25
// + popularity 15. Bands 80+/50-79/<=49. Honest pending parts.
import { readFileSync, existsSync } from 'node:fs';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};
const read = (p: string) => existsSync(new URL(p, import.meta.url)) ? readFileSync(new URL(p, import.meta.url), 'utf8') : '';
const svc = read('../services/teacherEvaluation.ts');
const page = read('../components/TeacherEvaluation.tsx');
const mobile = read('../components/StaffMobileApp.tsx');
const app = read('../App.tsx');
const layout = read('../components/Layout.tsx');

// Pure logic, exercised for real once the service exists.
let logic: any = null;
try { logic = await import('../services/teacherEvaluation.ts'); } catch { /* RED */ }
check('service exists', !!logic);
if (logic) {
  const { evaluationBand, regularityFromAttendance, evaluationTotal, defaultIncrementPercent, newSalaryAfterIncrement, capScore } = logic;
  check('band 80+ excellent', evaluationBand(80).key === 'excellent' && evaluationBand(100).key === 'excellent');
  check('band 50-79 good', evaluationBand(50).key === 'good' && evaluationBand(79).key === 'good');
  check('band <=49 weak', evaluationBand(49).key === 'weak' && evaluationBand(0).key === 'weak');
  check('score caps', capScore(30, 20) === 20 && capScore(-5, 20) === 0 && capScore(undefined, 20) === undefined);
  const reg = regularityFromAttendance([
    { staffId: 't1', status: 'PRESENT' }, { staffId: 't1', status: 'PRESENT' },
    { staffId: 't1', status: 'LATE' }, { staffId: 't1', status: 'ABSENT' },
    { staffId: 't2', status: 'PRESENT' },
  ], 't1');
  check('regularity present+late rate /20', reg.score === 15 && reg.present === 2 && reg.late === 1 && reg.absent === 1 && reg.total === 4);
  check('regularity no records = pending', regularityFromAttendance([], 't1').score === null);
  const full = evaluationTotal({ admissionScore: 18, disciplineScore: 16, teachingScore: 20, popularityScore: 12 }, 15);
  check('total complete 81', full.total === 81 && full.complete === true && full.pending.length === 0);
  const part = evaluationTotal({ disciplineScore: 16 }, null);
  check('total partial lists pending', part.complete === false && part.pending.length === 4);
  check('increment defaults by band', defaultIncrementPercent(85) === 10 && defaultIncrementPercent(60) === 10 && defaultIncrementPercent(40) === 0);
  check('new salary calc', newSalaryAfterIncrement(20000, 10) === 22000 && newSalaryAfterIncrement(0, 10) === 0);
}

// Store: own collection, queue-first + cloud confirm + retry (seat-plan pattern).
check('own collection teacherEvaluations', svc.includes("'teacherEvaluations'") || svc.includes('"teacherEvaluations"'));
check('queue first + confirm + retry', svc.includes('queuePendingPayload') && svc.includes('confirmCloudWrite') && svc.includes('retryQueued'));
check('no deleteDoc', !svc.includes('deleteDoc'));

// Page: list, detail form, caps, bonuses, contract, increment.
check('page exists', page.length > 0);
check('five parts with caps shown', ['ভর্তি', 'নিয়ম-শৃঙ্খলা', 'নিয়মিততা', 'পাঠদানের মান', 'জনপ্রিয়তা'].every(s => page.includes(s)));
check('regularity auto + honest pending', page.includes('regularityFromAttendance') && page.includes('রেকর্ড নেই'));
check('admission count pending note (step2)', page.includes('ভর্তির সংখ্যা'));
check('teaching evidence subject avg', page.includes('বিষয়ে গড়'));
check('increment calculation', page.includes('newSalaryAfterIncrement'));
check('bonuses eid + mahfil', page.includes('ঈদুল ফিতর') && page.includes('মাহফিল'));
check('contract term + leave allowance', page.includes('চুক্তি') && page.includes('ছুটি'));
check('amber retry on cloud failure', page.includes('আবার চেষ্টা'));
check('own-only teacher view', page.includes('ownTeacherId'));

// Wiring: mobile tile + native route + cards, desktop door.
check('mobile tile শিক্ষক মূল্যায়ন', mobile.includes("label: 'শিক্ষক মূল্যায়ন'"));
check('mobile native route', mobile.includes('mobile_teacher_evaluation'));
check('teacher home own card', mobile.includes('data-card="teacher-evaluation-own"'));
check('principal summary card', mobile.includes('data-card="teacher-evaluation-summary"'));
check('desktop case', app.includes("case 'teacher_evaluation'"));
check('desktop nav item', layout.includes('teacher_evaluation'));

// ---- Step 2 (16 Dec): admission referral, contract info, leave used ----
const studentType = read('../types/student.ts');
const admSvc = read('../services/admissionApplicationsService.ts');
const studentMgr = read('../components/StudentManager.tsx');
const admMgr = read('../components/students/AdmissionApplicationManager.tsx');
const diarySvc = read('../services/principalDiary.ts');

if (logic) {
  const { admissionCountForTeacher, admissionScoreFromCount, leaveUsedDays, contractRenewalsDue, DEFAULT_ADMISSION_TARGET, evaluationTotal } = logic;
  check('step2 helpers exist', [admissionCountForTeacher, admissionScoreFromCount, leaveUsedDays, contractRenewalsDue].every(f => typeof f === 'function'));
  if (admissionCountForTeacher) {
    const studs = [
      { referredByTeacherId: 't1', admissionDate: '2027-01-05' },
      { referredByTeacherId: 't1', admissionDate: '2027-02-01' },
      { referredByTeacherId: 't1', admissionDate: '2026-12-20' },
      { referredByTeacherId: 't2', admissionDate: '2027-01-05' },
      { admissionDate: '2027-01-05' }, // old student, no field — never counted
      { referredByTeacherId: 't1', createdAt: '2027-03-01T00:00:00Z' },
    ];
    check('admission count per teacher per year', admissionCountForTeacher(studs, 't1', '2027') === 3);
    check('admission count other year', admissionCountForTeacher(studs, 't1', '2026') === 1);
  }
  if (admissionScoreFromCount) {
    check('admission score proportional to target', admissionScoreFromCount(5, 10) === 10 && admissionScoreFromCount(10, 10) === 20);
    check('admission score capped at 20', admissionScoreFromCount(25, 10) === 20 && admissionScoreFromCount(0, 10) === 0);
    check('admission default target 10', DEFAULT_ADMISSION_TARGET === 10 && admissionScoreFromCount(5) === 10);
  }
  // Override wins over auto; auto fills when no override.
  const auto = evaluationTotal({ disciplineScore: 16, teachingScore: 20, popularityScore: 12 }, 15, 10);
  check('total uses auto admission score', auto.total === 73 && auto.complete === true);
  const over = evaluationTotal({ admissionScore: 18, disciplineScore: 16, teachingScore: 20, popularityScore: 12 }, 15, 10);
  check('principal override wins over auto', over.total === 81);
  if (leaveUsedDays) {
    const leaves = [
      { teacherId: 't1', status: 'APPROVED', startDate: '2027-02-01', endDate: '2027-02-03', daysCount: 3 },
      { teacherId: 't1', status: 'PENDING', startDate: '2027-03-01', endDate: '2027-03-02', daysCount: 2 },
      { teacherId: 't1', status: 'APPROVED', startDate: '2026-05-01', endDate: '2026-05-02', daysCount: 2 },
      { teacherId: 't2', status: 'APPROVED', startDate: '2027-02-01', endDate: '2027-02-05', daysCount: 5 },
    ];
    check('leave used = approved days this year', leaveUsedDays(leaves, 't1', '2027') === 3);
  }
  if (contractRenewalsDue) {
    const recs = [
      { teacherId: 't1', academicYear: '2027', contractEnd: '2027-01-20' },
      { teacherId: 't2', academicYear: '2027', contractEnd: '2027-12-31' },
      { teacherId: 't3', academicYear: '2027', contractEnd: '2026-12-01' },
      { teacherId: 't4', academicYear: '2027' },
    ];
    const due = contractRenewalsDue(recs, '2026-12-16');
    check('renewal due within 60 days + overdue', due.length === 2 && due.some((d: any) => d.teacherId === 't1' && d.daysLeft === 35) && due.some((d: any) => d.teacherId === 't3' && d.daysLeft < 0));
  }
}
check('student type referredByTeacherId', studentType.includes('referredByTeacherId'));
check('application types carry referral', (admSvc.match(/referredByTeacherId/g) || []).length >= 6);
check('office admission form কার মাধ্যমে এলো', studentMgr.includes('কার মাধ্যমে এলো') && studentMgr.includes('referredByTeacherId'));
check('mobile admission form কার মাধ্যমে এলো', mobile.includes('কার মাধ্যমে এলো') && mobile.includes('admReferredBy'));
check('application intake + approve carry referral', admMgr.includes('কার মাধ্যমে এলো') && (admMgr.match(/referredByTeacherId/g) || []).length >= 3);
check('evaluation page admission auto + target + override', page.includes('admissionCountForTeacher') && page.includes('admissionTarget'));
check('evaluation page contract info পদবি/বিষয়/কর্মসময়', page.includes('কর্মসময়') && page.includes('designation'));
check('evaluation page leave used vs allowance', page.includes('leaveUsedDays'));
check('diary renewal reminder', diarySvc.includes('contractRenewalsDue') || diarySvc.includes('নবায়ন'));
check('dashboard renewal line', mobile.includes('contractRenewalsDue'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
