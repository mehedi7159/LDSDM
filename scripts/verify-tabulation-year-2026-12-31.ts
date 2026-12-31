/**
 * verify-tabulation-year-2026-12-31.ts — Sagor 31 Dec 2026 (voice):
 * merit/tabulation for Annual Exam 2026, Class 1 showed zero/no result
 * after promotion. Root cause: ClassResultView selected students by
 * CURRENT classLevel, so 2026 Class 1 examinees now in Class 2 vanished
 * from the 2026 Class 1 sheet. Marks were never deleted.
 *
 * Fix: for an exam whose academicYear differs from the current year,
 * tabulation rows are the students who have mark records in that exam
 * for that class's subjects, wherever they sit now. Current-year
 * tabulation keeps the exact old selection.
 *
 * Run: npx tsx scripts/verify-tabulation-year-2026-12-31.ts
 */
import { selectTabulationStudents } from '../services/tabulationStudents';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}

const subjects: any[] = [
  { id: 'sub-c1-bn', classLevel: 'Class 1', examIds: ['exam-2026-annual'], order: 1 },
  { id: 'sub-c1-math', classLevel: 'Class 1', examIds: ['exam-2026-annual'], order: 2 },
  { id: 'sub-c2-bn', classLevel: 'Class 2', examIds: ['exam-2026-annual'], order: 1 },
];
const exam2026: any = { id: 'exam-2026-annual', academicYear: '2026', name: 'Annual Exam' };
const exam2027: any = { id: 'exam-2027-annual', academicYear: '2027', name: 'Annual Exam' };

// Promoted: sat Class 1 in 2026, now Class 2.
const promoted: any = { id: 'st-promoted', name: 'Promoted', classLevel: 'Class 2', status: 'Active', isFormer: false };
// Sat Class 2 in 2026, now Class 3 — must not enter Class 1 sheet.
const otherClass: any = { id: 'st-other', name: 'Other', classLevel: 'Class 3', status: 'Active', isFormer: false };
// Now in Class 1 (new Play promotion), no 2026 Class 1 marks.
const newcomer: any = { id: 'st-new', name: 'Newcomer', classLevel: 'Class 1', status: 'Active', isFormer: false };
// Sat Class 1 in 2026, since left — historical sheet still shows them.
const former: any = { id: 'st-former', name: 'Former', classLevel: 'Class 2', status: 'Inactive', isFormer: true };
const students = [promoted, otherClass, newcomer, former];

const marks: any[] = [
  { id: 'm1', studentId: 'st-promoted', subjectId: 'sub-c1-bn', examId: 'exam-2026-annual', obtained: 80 },
  { id: 'm2', studentId: 'st-promoted', subjectId: 'sub-c1-math', examId: 'exam-2026-annual', obtained: 90 },
  { id: 'm3', studentId: 'st-other', subjectId: 'sub-c2-bn', examId: 'exam-2026-annual', obtained: 70 },
  { id: 'm4', studentId: 'st-former', subjectId: 'sub-c1-bn', examId: 'exam-2026-annual', obtained: 0, isAbsent: true },
  // Same student, different exam — must not pull anyone in by itself.
  { id: 'm5', studentId: 'st-new', subjectId: 'sub-c1-bn', examId: 'exam-2027-annual', obtained: 60 },
];

const past = selectTabulationStudents(students, marks, subjects, exam2026, 'Class 1', '2027');
const pastIds = past.map((s: any) => s.id).sort();
check('promoted student appears in past-year Class 1 tabulation', pastIds.includes('st-promoted'), pastIds.join(','));
check('former examinee still on historical sheet', pastIds.includes('st-former'), pastIds.join(','));
check('other-class examinee does not enter', !pastIds.includes('st-other'), pastIds.join(','));
check('newcomer without marks in that exam does not enter', !pastIds.includes('st-new'), pastIds.join(','));
check('past-year sheet has exactly the examinees', pastIds.length === 2, pastIds.join(','));

// Sagor's exact case: 2026 Class 2 sheet must show the students who
// sat Class 2 in 2026, not the Class 1 students just promoted into
// Class 2 (the promoted student sits in Class 2 now).
const pastClass2 = selectTabulationStudents(students, marks, subjects, exam2026, 'Class 2', '2027');
const pastClass2Ids = pastClass2.map((s: any) => s.id);
check('past-year Class 2 sheet shows its own examinees', pastClass2Ids.includes('st-other'), pastClass2Ids.join(','));
check('newly promoted into Class 2 does not enter past Class 2 sheet',
  !pastClass2Ids.includes('st-promoted'), pastClass2Ids.join(','));

// Profile year may still read 2026 on 31 Dec even after promotion —
// the sheet must still show the examinees, not the new class.
const profileStill2026 = selectTabulationStudents(students, marks, subjects, exam2026, 'Class 1', '2026');
check('examinees shown even if profile year not yet switched',
  profileStill2026.map((s: any) => s.id).sort().join(',') === 'st-former,st-promoted',
  profileStill2026.map((s: any) => s.id).join(','));

// Current year: exact old behaviour — current class, Active, not former.
const current = selectTabulationStudents(students, marks, subjects, exam2027, 'Class 1', '2027');
check('current-year tabulation unchanged (current Class 1 only)',
  current.length === 1 && current[0].id === 'st-new', current.map((s: any) => s.id).join(','));

// Exam without a year recorded: examinees who moved on still decide.
const noYear = selectTabulationStudents(students, marks, subjects,
  { ...exam2026, academicYear: '' }, 'Class 1', '2027');
check('exam with no year still shows its moved-on examinees',
  noYear.map((s: any) => s.id).sort().join(',') === 'st-former,st-promoted',
  noYear.map((s: any) => s.id).join(','));

// The office tabulation page must actually use the selector and show
// the exam's own year in the header.
const here = path.dirname(fileURLToPath(import.meta.url));
const view = fs.readFileSync(path.join(here, '../components/ClassResultView.tsx'), 'utf8');
check('ClassResultView uses selectTabulationStudents', view.includes('selectTabulationStudents'));
check('header shows exam year', /exam\.academicYear/.test(view));

console.log(`\n${checks - failures}/${checks} pass`);
if (failures > 0) process.exit(1);
