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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
