/**
 * verify-tabulation-summary-counts-2026-12-22.ts — Audit 22 Dec 2026:
 * ট্যাবুলেশন সারাংশে অনুপস্থিত ১ জন, কিন্তু তালিকায় ৫টি অনুপস্থিত সারি;
 * পাসের সংখ্যা ফাঁকা।
 *
 * Root cause: ClassResultView rows labelled EVERY not-counted student
 * পরীক্ষা দেয়নি/বেশি অনুপস্থিত, including no-marks students (no absent
 * records — marks may just not be entered yet), while the summary
 * counted only not-counted students WITH absent records. Same
 * absent>3 rule (Sagor 22 Dec); no-marks students are নম্বর ওঠেনি,
 * never claimed absent — the mobile class-result rows already do this.
 *
 * Fix: one shared per-student classification drives both the row
 * label and the summary counts, so they cannot disagree; the summary
 * also shows the নম্বর ওঠেনি count so counted + absent + no-marks =
 * all rows, and the passed count always renders (০, never blank).
 *
 * Run: npx tsx scripts/verify-tabulation-summary-counts-2026-12-22.ts
 */
import { calcExamPassRate } from '../services/examPassRate';
import { formatNumber } from '../services/utils';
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
const view = fs.readFileSync(path.join(root, 'components/ClassResultView.tsx'), 'utf8');

// Audit-shaped fixture: 1 absent-excluded, 4 no-marks, 1 passed, 1 failed.
const exams: Exam[] = [{ id: 'ex1', academicYear: '2026', name: 'Annual', category: 'Term', status: 'FINALIZED' }];
const subjects: Subject[] = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({
  id: `s${n}`, name: `s${n}`, classLevel: 'Class 6', examIds: ['ex1'],
  fullMarks: 100, passMarks: 33, isOptional: false, order: n,
} as Subject));
const mkStudent = (id: string): Student => ({ id, name: id, classLevel: 'Class 6', status: 'Active' } as Student);
const students = ['pass', 'fail', 'absent4', 'nomarks1', 'nomarks2', 'nomarks3', 'nomarks4'].map(mkStudent);
const mkMark = (studentId: string, n: number, obtained: number, isAbsent = false): MarkRecord => ({
  id: `${studentId}-s${n}`, studentId, subjectId: `s${n}`, examId: 'ex1', obtained, total: 100, isAbsent,
} as MarkRecord);
const marks: MarkRecord[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkMark('pass', n, 80)),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => mkMark('fail', n, 0)),
  ...[1, 2, 3, 4].map(n => mkMark('absent4', n, 0, true)),
  ...[5, 6, 7, 8].map(n => mkMark('absent4', n, 80)),
];

console.log('(1) Shared definition on the audit-shaped fixture');
const rate = calcExamPassRate({ students, marks, subjects, exams, examId: 'ex1' });
check('absent-excluded = 1 (absent4 only; 4 no-marks not claimed absent)', rate.absent === 1, `got ${rate.absent}`);
check('passed = 1 and renders, never blank', rate.passed === 1 && formatNumber(rate.passed, 'bn') === '১');
check('passed 0 renders ০, never blank', formatNumber(0, 'bn') === '০' && formatNumber(0, 'en') === '0');
check('counted + absent + no-marks = all 7 rows', rate.evaluated + rate.absent + 4 === students.length);

console.log('(2) Tabulation rows and summary share one classification');
check('per-student excludedKind derived once', view.includes('excludedKind'));
check('no-marks row labelled নম্বর ওঠেনি, not পরীক্ষা দেয়নি', view.includes('নম্বর ওঠেনি'));
check('absent row label gated on absent records (excludedKind absent)',
  /excludedKind === 'absent'/.test(view));
check('summary absent count uses the same excludedKind predicate as rows',
  view.includes("filter(s => s.excludedKind === 'absent')"));
check('summary shows নম্বর ওঠেনি count so totals reconcile with rows',
  view.includes("filter(s => s.excludedKind === 'noMarks')"));
check('old mismatched summary predicate gone (!counted && absentSubjects > 0)',
  !view.includes('!s.counted && s.absentSubjects > 0'));
check('old row label for every not-counted student gone',
  !view.includes('!student.counted ?'));
check('passed count in summary has a non-blank fallback',
  /formatNumber\(passedStudents, language\) \|\|/.test(view));

console.log(`\n${checks - failures}/${checks} checks passed.`);
if (failures > 0) { console.log(`${failures} check(s) FAILED.`); process.exit(1); }
console.log('All checks passed.');
