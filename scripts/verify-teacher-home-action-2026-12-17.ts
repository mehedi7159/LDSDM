// Teacher home changeable big button (Sagor, 17 Dec 2026): principal/admin
// picks the phase — নম্বর এন্ট্রি / পরীক্ষার ফি আদায় / ফলাফল দেখুন / বন্ধ —
// and which exam; teacher hero shows that one big button.
// Run: npx tsx scripts/verify-teacher-home-action-2026-12-17.ts
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

check('service exists', existsSync(join(root, 'services/teacherHomeAction.ts')));
const svc = await import('../services/teacherHomeAction');
const { TEACHER_HOME_PHASES, resolveTeacherHomeAction, teacherHomeActionLabel } = svc;

const exams: any[] = [
  { id: 'e1', name: 'First Term Exam', nameBn: 'প্রথম সাময়িক পরীক্ষা', status: 'PUBLISHED', startDate: '2026-04-01' },
  { id: 'e2', name: 'Annual Exam 2026', nameBn: 'বার্ষিক পরীক্ষা ২০২৬', status: 'ONGOING', startDate: '2026-12-08' },
  { id: 'e3', name: 'Annual Exam 2025', nameBn: 'বার্ষিক পরীক্ষা ২০২৫', status: 'ARCHIVED', startDate: '2025-12-08' },
];

// Phases offered to principal, in Sagor's order.
eq('phases', TEACHER_HOME_PHASES.map((p: any) => p.id), ['marks_entry', 'exam_fee', 'result', 'off']);
eq('phase labels', TEACHER_HOME_PHASES.map((p: any) => p.labelBn),
  ['নম্বর এন্ট্রি', 'পরীক্ষার ফি আদায়', 'ফলাফল দেখুন', 'বন্ধ (কিছু না)']);

// No setting saved yet → default marks entry on the annual exam (Sagor:
// এখন নম্বর এন্ট্রি হবে), archived annual never picked.
let r = resolveTeacherHomeAction(undefined, exams);
eq('default phase marks_entry', r.phase, 'marks_entry');
eq('default exam is annual 2026', r.exam?.id, 'e2');
eq('default target marks module', r.moduleKey, 'teacher_marks');
check('default flagged as default', r.isDefault === true);

// Saved setting wins, exam preselected.
r = resolveTeacherHomeAction({ phase: 'exam_fee', examId: 'e1' }, exams);
eq('fee phase', [r.phase, r.exam?.id, r.moduleKey], ['exam_fee', 'e1', 'teacher_marks']);
r = resolveTeacherHomeAction({ phase: 'result', examId: 'e2' }, exams);
eq('result phase', [r.phase, r.exam?.id, r.moduleKey], ['result', 'e2', 'teacher_report_result']);

// বন্ধ → no button at all.
r = resolveTeacherHomeAction({ phase: 'off', examId: 'e2' }, exams);
eq('off phase hides button', [r.phase, r.moduleKey], ['off', null]);

// Saved exam deleted/archived-away → fall back to annual, never a dead id.
r = resolveTeacherHomeAction({ phase: 'marks_entry', examId: 'gone' }, exams);
eq('missing exam falls back to annual', r.exam?.id, 'e2');
// No annual exam at all → latest non-archived exam.
r = resolveTeacherHomeAction(undefined, [exams[0]]);
eq('no annual → latest exam', r.exam?.id, 'e1');
// No exams → phase stays, exam null (button opens module, no crash).
r = resolveTeacherHomeAction(undefined, []);
eq('no exams', [r.phase, r.exam], ['marks_entry', null]);
// Garbage setting → default, not crash.
r = resolveTeacherHomeAction({ phase: 'bogus' } as any, exams);
eq('garbage phase → default', r.phase, 'marks_entry');

// Button label carries the exam name.
eq('label with exam', teacherHomeActionLabel('marks_entry', exams[1]), 'নম্বর এন্ট্রি — বার্ষিক পরীক্ষা ২০২৬');
eq('label fee', teacherHomeActionLabel('exam_fee', exams[1]), 'পরীক্ষার ফি আদায় — বার্ষিক পরীক্ষা ২০২৬');
eq('label result', teacherHomeActionLabel('result', exams[1]), 'ফলাফল দেখুন — বার্ষিক পরীক্ষা ২০২৬');
eq('label no exam', teacherHomeActionLabel('marks_entry', null), 'নম্বর এন্ট্রি');

// ---- Wiring (source checks, same style as other verify scripts) ----
const types = read('types.ts');
check('SchoolProfile carries teacherHomeAction', types.includes('teacherHomeAction'));

const mobile = read('components/StaffMobileApp.tsx');
check('mobile imports resolver', mobile.includes('resolveTeacherHomeAction'));
check('hero button teacher-only', /userRole === 'teacher' && teacherHomeAction\.phase !== 'off'/.test(mobile));
check('tap preselects exam', mobile.includes('setSelectedExamId(teacherHomeAction.exam.id)'));
check('mobile settings phase picker', mobile.includes('শিক্ষকের হোম বাটন'));
check('mobile settings cloud confirm', /teacherHomeAction[\s\S]{0,400}confirmSchoolProfileCloudSync/.test(mobile) || mobile.includes('saveTeacherHomeAction'));
check('mobile settings amber retry', mobile.includes('teacherHomeActionFailure') && mobile.includes('RETRY_LABEL'));

const desktop = read('components/settings/ReportsSettingsManager.tsx');
check('desktop settings phase picker', desktop.includes('শিক্ষকের হোম বাটন'));
check('desktop saves via profile form', desktop.includes('teacherHomeAction'));

console.log(`\nteacher-home-action: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
