/**
 * verify-absent-over3-excluded-2026-12-22.ts — Sagor, 22 Dec 2026 follow-up:
 * "যারা ৩টার বেশি বিষয়ে অনুপস্থিত ছিল, তাদেরও তালিকায় রাখার দরকার নেই,
 * ফলাফলে count করারও দরকার নেই। তালিকা থেকে বাদ দিয়ে দাও।"
 *
 * Rule (extends the all-absent rule): absent in MORE than 3 subjects
 * (4+) -> excluded from pass-rate denominator, fail/at-risk/merit
 * lists and result counts, shown separately as
 * পরীক্ষা দেয়নি/বেশি অনুপস্থিত. Absent in 1–3 subjects: graded
 * normally. Zero appeared still excluded even in a ≤3-subject exam.
 *
 * Run: npx tsx scripts/verify-absent-over3-excluded-2026-12-22.ts
 */
import { calcExamPassRate, studentAbsentSubjectCount, studentCountedInExamResults } from '../services/examPassRate';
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
  { id: 'ex2', academicYear: '2026', name: 'Small', category: 'Term', status: 'FINALIZED' },
];
const mkSubject = (id: string, examId: string, order: number): Subject => ({
  id, name: id, classLevel: 'Class 6', examIds: [examId], fullMarks: 100, passMarks: 33, isOptional: false, order,
} as Subject);
const subjects: Subject[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkSubject(`s${n}`, 'ex1', n)),
  ...[1, 2, 3].map(n => mkSubject(`t${n}`, 'ex2', n)),
];
const mkStudent = (id: string): Student => ({ id, name: `Student ${id}`, classLevel: 'Class 6', status: 'Active' } as Student);
const students: Student[] = [
  mkStudent('pass'),      // sat all 8, passed
  mkStudent('absent3'),   // absent 3, sat 5 -> counted, graded normally (fails)
  mkStudent('absent4'),   // absent 4, sat 4 -> EXCLUDED (বেশি অনুপস্থিত)
  mkStudent('allabsent'), // absent all 8 -> excluded (previous rule)
  mkStudent('nomarks'),   // no records -> excluded, not claimed absent
  mkStudent('zero'),      // sat all, scored 0 -> counted + failed
];
const mkMark = (studentId: string, subjectId: string, obtained: number, isAbsent = false, examId = 'ex1'): MarkRecord => ({
  id: `${studentId}-${subjectId}-${examId}`, studentId, subjectId, examId, obtained, total: 100, isAbsent,
} as MarkRecord);
const marks: MarkRecord[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkMark('pass', `s${n}`, 80)),
  ...[1, 2, 3].map(n => mkMark('absent3', `s${n}`, 0, true)),
  ...[4, 5, 6, 7, 8].map(n => mkMark('absent3', `s${n}`, 80)),
  ...[1, 2, 3, 4].map(n => mkMark('absent4', `s${n}`, 0, true)),
  ...[5, 6, 7, 8].map(n => mkMark('absent4', `s${n}`, 80)),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkMark('allabsent', `s${n}`, 0, true)),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkMark('zero', `s${n}`, 0)),
  // duplicate absent record for the same subject must not double-count
  mkMark('absent3', 's1', 0, true),
];

console.log('(1) Shared pass-rate definition');
const rate = calcExamPassRate({ students, marks, subjects, exams, examId: 'ex1' });
check('evaluated = 3 (pass, absent3, zero)', rate.evaluated === 3, `got ${rate.evaluated}`);
check('passed = 1', rate.passed === 1, `got ${rate.passed}`);
check('failed = 2 (absent3, zero) — absent4/all-absent NOT failed', rate.failed === 2, `got ${rate.failed}`);
check('absent3 counted + graded normally (failed)', rate.results.some(r => r.student.id === 'absent3' && r.isFail));
check('absent4 NOT in results (fail/at-risk/merit lists)', !rate.results.some(r => r.student.id === 'absent4'));
check('all-absent NOT in results', !rate.results.some(r => r.student.id === 'allabsent'));
check('excluded count = 2 (absent4 + allabsent; no-marks not claimed)', rate.absent === 2, `got ${rate.absent}`);
check('absentStudents lists absent4 and allabsent',
  rate.absentStudents.some(s => s.id === 'absent4') && rate.absentStudents.some(s => s.id === 'allabsent'));
check('no-marks not in results, not in excluded list',
  !rate.results.some(r => r.student.id === 'nomarks') && !rate.absentStudents.some(s => s.id === 'nomarks'));

console.log('(2) Helpers');
const graded = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(n => `s${n}`));
check('absent count absent3 = 3 (duplicate record not double-counted)',
  studentAbsentSubjectCount(marks, 'absent3', 'ex1', graded) === 3,
  `got ${studentAbsentSubjectCount(marks, 'absent3', 'ex1', graded)}`);
check('absent count absent4 = 4', studentAbsentSubjectCount(marks, 'absent4', 'ex1', graded) === 4);
check('absent3 counted', studentCountedInExamResults(marks, 'absent3', 'ex1', graded) === true);
check('absent4 not counted', studentCountedInExamResults(marks, 'absent4', 'ex1', graded) === false);
check('all-absent not counted', studentCountedInExamResults(marks, 'allabsent', 'ex1', graded) === false);
check('pass counted', studentCountedInExamResults(marks, 'pass', 'ex1', graded) === true);
check('no-marks not counted', studentCountedInExamResults(marks, 'nomarks', 'ex1', graded) === false);

console.log('(3) Small exam (≤3 subjects): all-absent still excluded');
const smallStudents = [mkStudent('smallpass'), mkStudent('smallabsent')];
const smallMarks: MarkRecord[] = [
  ...[1, 2, 3].map(n => mkMark('smallpass', `t${n}`, 80, false, 'ex2')),
  ...[1, 2, 3].map(n => mkMark('smallabsent', `t${n}`, 0, true, 'ex2')),
];
const small = calcExamPassRate({ students: smallStudents, marks: smallMarks, subjects, exams, examId: 'ex2' });
check('small exam evaluated = 1, excluded = 1', small.evaluated === 1 && small.absent === 1,
  `got evaluated ${small.evaluated}, absent ${small.absent}`);

console.log('(4) Surfaces use the counted rule');
for (const [file, label] of [
  ['components/ClassResultView.tsx', 'Class result'],
  ['components/WebResultView.tsx', 'Portal merit filter'],
  ['components/StaffMobileApp.tsx', 'Mobile'],
  ['services/smsNotificationService.ts', 'SMS merit'],
] as const) {
  check(`${label} uses studentCountedInExamResults`, read(file).includes('studentCountedInExamResults'));
}
const analytics = read('components/SubjectPerformanceAnalytics.tsx');
check('Subject analytics drop absent>3 students\' marks', analytics.includes('absentSubjectKeys') || analytics.includes('studentCountedInExamResults'));
for (const [file, label] of [
  ['components/Dashboard.tsx', 'Dashboard'],
  ['components/MadrasaReports.tsx', 'Reports'],
  ['components/examination/ExamResultsManager.tsx', 'Exam results'],
  ['components/StaffMobileApp.tsx', 'Mobile'],
] as const) {
  check(`${label} shows বেশি অনুপস্থিত in excluded count`, read(file).includes('বেশি অনুপস্থিত'));
}

console.log(`\n${checks - failures}/${checks} checks passed.`);
if (failures > 0) { console.log(`${failures} check(s) FAILED.`); process.exit(1); }
console.log('All checks passed.');
