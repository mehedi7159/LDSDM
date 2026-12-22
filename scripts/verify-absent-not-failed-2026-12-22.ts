/**
 * verify-absent-not-failed-2026-12-22.ts — Sagor, 22 Dec 2026:
 * "যারা একটা পরীক্ষাও দেয়নি (সব অনুপস্থিত) তাদের ফেল দেখিয়ে পাশের হার
 * কমিয়ে দিচ্ছে। যারা পরীক্ষাই দেয়নি তারা ফেলের তালিকায় আসবে কেন?"
 *
 * Rule: a student with ZERO appeared subjects in the exam (every exam
 * subject absent, or no marks at all) is NOT evaluated — excluded from
 * the pass-rate denominator and from fail/at-risk lists, counted
 * separately as পরীক্ষা দেয়নি (absent) when absent records exist.
 * Partial absence is graded normally (absent subject = fail subject).
 * A student who sat and scored 0 everywhere is still evaluated + failed.
 *
 * Run: npx tsx scripts/verify-absent-not-failed-2026-12-22.ts
 */
import { calcExamPassRate, studentAppearedInExam } from '../services/examPassRate';
import type { Exam, MarkRecord, Student, Subject } from '../types';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (cond) console.log(`  PASS: ${name}`);
  else { failures++; console.log(`  FAIL: ${name}${detail ? ` — ${detail}` : ''}`); }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const exams: Exam[] = [
  { id: 'ex1', academicYear: '2026', name: 'Annual', category: 'Term', status: 'FINALIZED' },
];
const subjects: Subject[] = [
  { id: 'bn', name: 'Bangla', classLevel: 'Class 6', examIds: ['ex1'], fullMarks: 100, passMarks: 33, isOptional: false, order: 1 },
  { id: 'mt', name: 'Math', classLevel: 'Class 6', examIds: ['ex1'], fullMarks: 100, passMarks: 33, isOptional: false, order: 2 },
  { id: 'en', name: 'English', classLevel: 'Class 6', examIds: ['ex2'], fullMarks: 100, passMarks: 33, isOptional: false, order: 3 },
];
const mkStudent = (id: string): Student => ({ id, name: `Student ${id}`, classLevel: 'Class 6', status: 'Active' } as Student);
const students: Student[] = [
  mkStudent('pass'),      // sat both, passed
  mkStudent('fail'),      // sat both, failed Math
  mkStudent('partial'),   // absent Bangla, sat Math (passed) -> graded, fails overall
  mkStudent('allabsent'), // absent in every exam subject -> NOT failed, পরীক্ষা দেয়নি
  mkStudent('nomarks'),   // no records -> excluded, not counted absent
  mkStudent('zero'),      // sat both, scored 0 -> evaluated + failed
  mkStudent('otheronly'), // mark only in a subject not in this exam -> not evaluated
];
const mkMark = (studentId: string, subjectId: string, obtained: number, isAbsent = false): MarkRecord => ({
  id: `${studentId}-${subjectId}`, studentId, subjectId, examId: 'ex1', obtained, total: 100, isAbsent,
} as MarkRecord);
const marks: MarkRecord[] = [
  mkMark('pass', 'bn', 80), mkMark('pass', 'mt', 70),
  mkMark('fail', 'bn', 80), mkMark('fail', 'mt', 10),
  mkMark('partial', 'bn', 0, true), mkMark('partial', 'mt', 90),
  mkMark('allabsent', 'bn', 0, true), mkMark('allabsent', 'mt', 0, true),
  mkMark('zero', 'bn', 0), mkMark('zero', 'mt', 0),
  mkMark('otheronly', 'en', 90),
];

console.log('(1) Shared pass-rate definition');
const rate = calcExamPassRate({ students, marks, subjects, exams, examId: 'ex1' });
check('evaluated = 4 (pass, fail, partial, zero)', rate.evaluated === 4, `got ${rate.evaluated}`);
check('passed = 1', rate.passed === 1, `got ${rate.passed}`);
check('failed = 3 (fail, partial, zero) — all-absent NOT failed', rate.failed === 3, `got ${rate.failed}`);
check('passRate = 25.0 (denominator excludes all-absent/no-marks)', rate.passRate === 25, `got ${rate.passRate}`);
check('absent count = 1 (allabsent only; no-marks not claimed absent)', rate.absent === 1, `got ${rate.absent}`);
check('absentStudents lists allabsent', rate.absentStudents.some(s => s.id === 'allabsent'));
check('all-absent student not in results (fail/at-risk lists)', !rate.results.some(r => r.student.id === 'allabsent'));
check('no-marks student not in results, not in absent list',
  !rate.results.some(r => r.student.id === 'nomarks') && !rate.absentStudents.some(s => s.id === 'nomarks'));
check('partial-absent student graded normally (failed)', rate.results.some(r => r.student.id === 'partial' && r.isFail));
check('all-zero student still evaluated + failed', rate.results.some(r => r.student.id === 'zero' && r.isFail));
check('mark only in non-exam subject: not evaluated', !rate.results.some(r => r.student.id === 'otheronly'));

const cls = calcExamPassRate({ students, marks, subjects, exams, examId: 'ex1', classLevel: 'Class 6' });
check('class-level same rule (evaluated 4, absent 1)', cls.evaluated === 4 && cls.absent === 1);

console.log('(2) Appeared helper');
check('all-absent has not appeared', studentAppearedInExam(marks, 'allabsent', 'ex1') === false);
check('partial has appeared', studentAppearedInExam(marks, 'partial', 'ex1') === true);
check('zero scorer has appeared', studentAppearedInExam(marks, 'zero', 'ex1') === true);
check('no-marks has not appeared', studentAppearedInExam(marks, 'nomarks', 'ex1') === false);
check('subject-scoped: otheronly did not appear in exam subjects',
  studentAppearedInExam(marks, 'otheronly', 'ex1', new Set(['bn', 'mt'])) === false);

console.log('(3) Surfaces use the rule');
const dash = read('components/Dashboard.tsx');
check('Dashboard shows পরীক্ষা দেয়নি count separately', dash.includes('পরীক্ষা দেয়নি') && dash.includes('absentCount'));
const mobile = read('components/StaffMobileApp.tsx');
check('Mobile uses studentCountedInExamResults', mobile.includes('studentCountedInExamResults'));
check('Mobile class result shows পরীক্ষা দেয়নি', mobile.includes('পরীক্ষা দেয়নি'));
const classResult = read('components/ClassResultView.tsx');
check('Class result summary denominator is appeared students', classResult.includes('appearedStudents') && classResult.includes('পরীক্ষা দেয়নি'));
const web = read('components/WebResultView.tsx');
check('Portal merit filter excludes zero-appeared/absent-4+ (filter-only)', web.includes('studentCountedInExamResults'));
const reports = read('components/MadrasaReports.tsx');
check('Reports show absent count', reports.includes('পরীক্ষা দেয়নি'));
const examMgr = read('components/examination/ExamResultsManager.tsx');
check('Exam results analytics carry absent count', examMgr.includes('absent') && examMgr.includes('পরীক্ষা দেয়নি'));
const analytics = read('components/SubjectPerformanceAnalytics.tsx');
check('Subject analytics drop zero-appeared/absent-4+ students\' marks', analytics.includes('countedKeys'));

console.log(`\n${checks - failures}/${checks} checks passed.`);
if (failures > 0) { console.log(`${failures} check(s) FAILED.`); process.exit(1); }
console.log('All checks passed.');
