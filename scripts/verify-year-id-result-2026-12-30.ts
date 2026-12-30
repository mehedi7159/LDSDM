// Sagor, 30 Dec 2026 (night, voice, emergency correction): result /
// details lookup is the standard year-scoped system — select the
// academic year first, then enter the ID the student carried in
// THAT year. A Class 9 student of 2026 views the 2026 result with
// his 2026 ID, never with the 2027 ID. Old IDs are never discarded;
// id history carries the academic year. The match is always the
// (academic year, ID) pair: the same ID in another year may belong
// to another student, so a 2026 ID must never surface a 2027
// student's result.
import {
  findStudentByYearId,
  studentIdForYear,
  studentIdYearEntries,
  collectResultSearchYears,
} from '../services/studentIdRule';
import { executeClassPromotion } from '../services/promotionService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

// Nazim: Class 9 in 2026 (legacy ID), promoted to Class 10 in 2027.
const nazim: any = {
  id: 'nazim', name: 'Nazim', classLevel: 'Class 10', roll: '3',
  studentId: '271003', previousStudentId: '2026093',
  idHistory: ['2026093'],
  idYearHistory: [
    { studentId: '2026093', academicYear: '2026' },
    { studentId: '271003', academicYear: '2027' },
  ],
  status: 'Active',
};
// Another student who carries the SAME public ID in a different
// year (the safety case: pair match, never ID alone).
const other: any = {
  id: 'other', name: 'Other', classLevel: 'Class 9', roll: '93',
  studentId: '260993', status: 'Active',
  idYearHistory: [{ studentId: '260993', academicYear: '2026' }],
};
const reused2027: any = {
  id: 'reused', name: 'Reused', classLevel: 'Class 9', roll: '93',
  studentId: '270993', status: 'Active',
  idYearHistory: [{ studentId: '2026093', academicYear: '2027' }],
};
const students = [nazim, other, reused2027];

// --- (year, ID) pair lookup ---
ok('2026 ID + 2026 year finds the 2026 student',
  findStudentByYearId(students, '2026', '2026093')?.id === 'nazim');
ok('same ID + wrong year finds nobody (never another student)',
  findStudentByYearId([nazim], '2027', '2026093') === null);
ok('same ID in two years resolves by year (2026)',
  findStudentByYearId(students, '2026', '2026093')?.id === 'nazim');
ok('same ID in two years resolves by year (2027)',
  findStudentByYearId(students, '2027', '2026093')?.id === 'reused');
ok('current ID + current year works',
  findStudentByYearId(students, '2027', '271003')?.id === 'nazim');
ok('no year selected: current ID works as before',
  findStudentByYearId(students, '', '271003')?.id === 'nazim');
ok('no year selected: old ID alone does not match (year required)',
  findStudentByYearId(students, '', '2026093') === null);
ok('Bangla digits in ID still match',
  findStudentByYearId(students, '২০২৬', '২০২৬০৯৩')?.id === 'nazim');
ok('unknown ID in a year finds nobody',
  findStudentByYearId(students, '2026', '269999') === null);

// --- Legacy records without idYearHistory: year read from the ID ---
const legacy: any = {
  id: 'legacy', name: 'Legacy', classLevel: 'Class 2', roll: '5',
  studentId: '270205', previousStudentId: '2026105', idHistory: ['2026105'],
  status: 'Active',
};
ok('legacy previous ID resolves to its year (2026)',
  findStudentByYearId([legacy], '2026', '2026105')?.id === 'legacy');
ok('legacy current 6-digit ID resolves to its year (2027)',
  findStudentByYearId([legacy], '2027', '270205')?.id === 'legacy');
ok('legacy ID under wrong year finds nobody',
  findStudentByYearId([legacy], '2027', '2026105') === null);

// --- ID shown for a year ---
ok('studentIdForYear 2026', studentIdForYear(nazim, '2026') === '2026093');
ok('studentIdForYear 2027', studentIdForYear(nazim, '2027') === '271003');
ok('studentIdForYear unknown year is null', studentIdForYear(nazim, '2025') === null);
ok('entries carry years, oldest first',
  JSON.stringify(studentIdYearEntries(nazim)) ===
  JSON.stringify([
    { studentId: '2026093', academicYear: '2026' },
    { studentId: '271003', academicYear: '2027' },
  ]));

// --- Promotion writes year-tagged history ---
const before: any[] = [
  { id: 'p1', name: 'P1', classLevel: 'Class 9', roll: '3', studentId: '2026093', status: 'Active' },
];
const { updatedStudents } = executeClassPromotion(
  before,
  [{ studentId: 'p1', action: 'PROMOTE', targetClassLevel: 'Class 10', newRoll: '3' } as any],
  {
    sourceClass: 'Class 9', targetClass: 'Class 10',
    academicYear: '2026', targetAcademicYear: '2027',
    actor: { uid: 'u1', email: 'a@b.c' },
  },
);
const promoted = updatedStudents[0] as any;
ok('promotion mints 2027 ID', promoted.studentId === '271003');
ok('promotion keeps old ID with its year',
  (promoted.idYearHistory || []).some((e: any) => e.studentId === '2026093' && e.academicYear === '2026'));
ok('promotion records new ID with its year',
  (promoted.idYearHistory || []).some((e: any) => e.studentId === '271003' && e.academicYear === '2027'));
ok('promoted student findable by 2026 pair',
  findStudentByYearId([promoted], '2026', '2026093')?.id === 'p1');
ok('promoted student not findable by old ID under 2027',
  findStudentByYearId([promoted], '2027', '2026093') === null);

// --- Year choices for the dropdown ---
const years = collectResultSearchYears({
  exams: [{ academicYear: '2026' }, { academicYear: '2027' }, { academicYear: '2026' }],
  students,
  academicYears: [{ name: '2027' }],
  schoolYear: '2027',
});
ok('dropdown years: newest first, no duplicates',
  JSON.stringify(years) === JSON.stringify(['2027', '2026']));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
