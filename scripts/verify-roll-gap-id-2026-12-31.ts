// Sagor, 31 Dec 2026: Class 2 rolls jump 12 -> 23, and fixing a
// roll by hand says "Student ID already exists". Rolls must run
// 1,2,3... with no gap (promoted-in first, retained after); the
// ID serial may keep gaps (old IDs are never re-issued) and the
// ID itself never changes when only the roll is repaired.
import {
  executeClassPromotion,
  planRetainedRollIdRepair,
  executeRetainedRollIdRepair,
  planRollSequenceRepair,
  executeRollSequenceRepair,
  retainedBaseRoll,
} from '../services/promotionService';
import { findStudentIdOwner } from '../services/studentIdRule';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };
const byId = (list: any[], id: string) => list.find(s => s.id === id);
const actor = { uid: 'admin1', email: 'admin@example.com', name: 'Admin' };
const stu = (id: string, name: string, classLevel: string, roll: string, studentId: string, extra: any = {}): any => ({
  id, name, classLevel, classId: classLevel, roll, rollNumber: roll,
  studentId, status: 'Active', ...extra,
});
const rec = (id: string, sourceClass: string, targetClass: string, rows: any[]): any => ({
  id, timestamp: '2026-12-30T20:00:00.000Z', date: '2026-12-30',
  sourceClass, targetClass, examName: 'Annual Exam',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: rows.length, totalPromoted: 0, totalRetained: 0,
  totalGraduated: 0, promotedBy: 'Admin', students: rows,
});
const hrow = (s: any, action: string, targetClass: string, oldRoll: string, newRoll: string): any => ({
  studentId: s.id, studentName: s.name, action, oldRoll, newRoll, targetClass,
});
const rollsOf = (list: any[], classLevel: string) => list
  .filter(s => s.classLevel === classLevel && !s.isFormer)
  .map(s => parseInt(s.roll, 10)).sort((a, b) => a - b);
const sequential = (list: any[], classLevel: string) => {
  const r = rollsOf(list, classLevel);
  return r.every((v, i) => v === i + 1);
};

// --- 1. The reported class: promoted rolls 1..12 and 22 (gap left
// by double-promoted students brought back), retained at 23, 24.
const promoted = Array.from({ length: 12 }, (_, i) =>
  stu(`p${i + 1}`, `Promoted ${i + 1}`, 'Class 2', String(i + 1), `2702${String(i + 1).padStart(2, '0')}`, { academicYearId: '2027' }));
const p22 = stu('p22', 'Promoted 22', 'Class 2', '22', '270222', { academicYearId: '2027' });
const mariyam = stu('m1', 'মরিয়ম', 'Class 2', '23', '270223', { academicYearId: '2027' });
const retained2 = stu('m2', 'Retained Two', 'Class 2', '24', '270224', { academicYearId: '2027' });
const class2 = [...promoted, p22, mariyam, retained2];
const hist: any[] = [
  rec('h1', 'Class 1', 'Class 2', [...promoted, p22].map(s => hrow(s, 'PROMOTE', 'Class 2', '1', s.roll))),
  rec('h2', 'Class 2', 'Class 2', [hrow(mariyam, 'RETAIN', 'Class 2', '23', '23'), hrow(retained2, 'RETAIN', 'Class 2', '24', '24')]),
];

ok('retained base is the count of placed students, not the highest roll',
  retainedBaseRoll(class2, 'Class 2', '2027', hist) === 15);

const gapPlan = planRollSequenceRepair({ students: class2, promotionHistory: hist, targetAcademicYear: '2027' });
ok('gap plan closes 12 -> 23 keeping current order (22->13, 23->14, 24->15)',
  gapPlan.repairs.length === 3
  && gapPlan.repairs.find(r => r.studentId === 'p22')?.toRoll === '13'
  && gapPlan.repairs.find(r => r.studentId === 'm1')?.toRoll === '14'
  && gapPlan.repairs.find(r => r.studentId === 'm2')?.toRoll === '15');
const gapRes = executeRollSequenceRepair({ students: class2, promotionHistory: hist, targetAcademicYear: '2027', actor });
ok('gap repair makes rolls sequential 1..15', sequential(gapRes.updatedStudents, 'Class 2'));
ok('gap repair never changes the ID', byId(gapRes.updatedStudents, 'm1').studentId === '270223'
  && byId(gapRes.updatedStudents, 'p22').studentId === '270222');
ok('gap repair writes a CORRECTION history entry',
  !!gapRes.historyRecord && gapRes.historyRecord.students.every((r: any) => r.action === 'CORRECTION'));
const gapAgain = executeRollSequenceRepair({
  students: gapRes.updatedStudents,
  promotionHistory: [gapRes.historyRecord, ...hist],
  targetAcademicYear: '2027', actor,
});
ok('gap repair run twice changes nothing', gapAgain.repairs.length === 0 && !gapAgain.historyRecord);

// Retained repair on the same class also ends sequential.
const retRes = executeRetainedRollIdRepair({ students: class2, promotionHistory: hist, targetAcademicYear: '2027', actor });
ok('retained repair ends with sequential rolls, retained after promoted',
  sequential(retRes.updatedStudents, 'Class 2')
  && byId(retRes.updatedStudents, 'm1').roll === '14');

// --- 2. Future retained placement does not jump over a gap.
const rNew = stu('r9', 'Retained New', 'Class 2', '9', '2602009');
const futureStudents = [...promoted, p22, rNew];
const futureHist: any[] = [rec('h1', 'Class 1', 'Class 2',
  [...promoted, p22].map(s => hrow(s, 'PROMOTE', 'Class 2', '1', s.roll)))];
const item: any = {
  studentId: 'r9', student: rNew, sourceClassLevel: 'Class 2',
  targetClassLevel: 'Class 3', targetAcademicYearId: '2027',
  currentRoll: '9', newRoll: '23', action: 'RETAIN', selected: false,
  examSummary: { isPassed: false, meritRank: 30, totalObtained: 100, gpa: 0, overallGrade: 'F', failedSubjectCount: 3, failedSubjectNames: [], isAbsent: false },
};
const futureRes = executeClassPromotion(futureStudents, [item], {
  sourceClass: 'Class 2', targetClass: 'Class 3', examId: 'annual2026',
  examName: 'Annual Exam', academicYear: '2026', targetAcademicYear: '2027',
  actor, promotionHistory: futureHist,
});
ok('future retained roll is sequential after promoted (14, not 23) and class rolls close up',
  byId(futureRes.updatedStudents, 'r9').roll === '14' && sequential(futureRes.updatedStudents, 'Class 2'));

// --- 3. Duplicate ID: own ID is not a duplicate, another student's is.
const owner13 = stu('o13', 'Owner Thirteen', 'Class 2', '13', '270213', {
  idHistory: ['2602013'],
});
const me = stu('me1', 'মরিয়ম', 'Class 2', '14', '270223');
ok('editing with own ID finds no duplicate owner',
  !findStudentIdOwner([owner13, me], '270223', 'me1'));
ok('taking another student\'s current ID names that student',
  findStudentIdOwner([owner13, me], '270213', 'me1')?.id === 'o13');
ok('taking another student\'s old ID also names that student',
  findStudentIdOwner([owner13, me], '2602013', 'me1')?.id === 'o13');

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
