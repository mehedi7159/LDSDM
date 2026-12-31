// Sagor, 31 Dec 2026 (urgent repair): students promoted Play ->
// Class 1 for 2027 were promoted again Class 1 -> Class 2 in the
// same target year before the eligibility guard landed (#177).
// Bring them back to the FIRST promotion's placement — that was
// the decision taken from the 2026 annual exam result; the second
// move was the mistake. Nobody is deleted, marks/fees/attendance
// are untouched, the wrong ID stays in history and is never
// re-issued, and running the repair twice changes nothing.
import {
  planDoublePromotionRepair,
  executeDoublePromotionRepair,
} from '../services/promotionService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

const exams: any[] = [
  { id: 'annual2026', name: 'Annual Exam', nameBn: 'বার্ষিক পরীক্ষা', category: 'Final', academicYear: '2026' },
  { id: 'second2026', name: 'Second Term', category: 'Term', academicYear: '2026' },
];
const subjects: any[] = [
  { id: 'play-bn', name: 'Bangla', classLevel: 'Play', fullMarks: 100, passMarks: 33 },
  { id: 'play-math', name: 'Math', classLevel: 'Play', fullMarks: 100, passMarks: 33 },
  { id: 'c1-bn', name: 'Bangla', classLevel: 'Class 1', fullMarks: 100, passMarks: 33 },
];
const mark = (studentId: string, subjectId: string): any => ({
  id: `m-${studentId}-${subjectId}`, studentId, subjectId,
  examId: 'annual2026', obtained: 80, total: 100,
});

// A: Play -> Class 1 (right), then Class 1 -> Class 2 (wrong).
const a: any = {
  id: 'a', name: 'Amina', nameBn: 'আমিনা', classLevel: 'Class 2', classId: 'Class 2',
  roll: '2', rollNumber: '2', studentId: '270202', previousStudentId: '270101',
  status: 'Active', academicYearId: '2027', guardianPin: '0001',
  idHistory: ['2600001', '270101'],
  idYearHistory: [
    { studentId: '2600001', academicYear: '2026' },
    { studentId: '270101', academicYear: '2027' },
    { studentId: '270202', academicYear: '2027' },
  ],
  // Untouched-by-repair fields, checked below.
  guardianPhone: '01000000000', feePayableAmount: 500,
};
// B: promoted once only — never touched.
const b: any = {
  id: 'b', name: 'Bilal', classLevel: 'Class 1', roll: '3',
  studentId: '270103', status: 'Active', academicYearId: '2027',
};
// C: twice in history, but the 2026 annual marks are Class 1
// subjects while the first promotion says source Play — mismatch,
// so no auto-repair; shown separately for a manual decision.
const c: any = {
  id: 'c', name: 'Chadni', classLevel: 'Class 2', roll: '5',
  studentId: '270205', status: 'Active', academicYearId: '2027',
};
// D: promoted three times in the same target year.
const d: any = {
  id: 'd', name: 'Dalim', classLevel: 'Class 3', roll: '1',
  studentId: '270301', status: 'Active', academicYearId: '2027',
  idYearHistory: [
    { studentId: '2600004', academicYear: '2026' },
    { studentId: '270104', academicYear: '2027' },
    { studentId: '270206', academicYear: '2027' },
    { studentId: '270301', academicYear: '2027' },
  ],
};
const students = [a, b, c, d];

const rec = (id: string, ts: string, sourceClass: string, targetClass: string, rows: any[]): any => ({
  id, timestamp: ts, date: ts.slice(0, 10), sourceClass, targetClass,
  examId: 'annual2026', examName: 'Annual Exam',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: rows.length, totalPromoted: rows.length,
  totalRetained: 0, totalGraduated: 0, promotedBy: 'Admin', students: rows,
});
const row = (s: any, targetClass: string, oldRoll: string, newRoll: string, oldStudentId: string, newStudentId: string): any => ({
  studentId: s.id, studentName: s.name, action: 'PROMOTE',
  oldRoll, newRoll, targetClass, oldStudentId, newStudentId,
});
// Newest first, the order AppContext keeps history in.
const promotionHistory: any[] = [
  rec('r5', '2026-12-31T03:00:00.000Z', 'Class 2', 'Class 3', [row(d, 'Class 3', '6', '1', '270206', '270301')]),
  rec('r4', '2026-12-31T02:00:00.000Z', 'Class 1', 'Class 2', [
    row(a, 'Class 2', '1', '2', '270101', '270202'),
    row(c, 'Class 2', '4', '5', '270109', '270205'),
    row(d, 'Class 2', '4', '6', '270104', '270206'),
  ]),
  rec('r3', '2026-12-30T20:00:00.000Z', 'Play', 'Class 1', [
    row(a, 'Class 1', '1', '1', '2600001', '270101'),
    row(b, 'Class 1', '2', '3', '2600002', '270103'),
    row(c, 'Class 1', '3', '4', '2600003', '270109'),
    row(d, 'Class 1', '4', '4', '2600004', '270104'),
  ]),
];
const marks: any[] = [
  mark('a', 'play-bn'), mark('a', 'play-math'),
  mark('b', 'play-bn'),
  mark('c', 'c1-bn'), // annual marks say Class 1, first promotion says Play
  mark('d', 'play-bn'), mark('d', 'play-math'),
];
const actor = { uid: 'admin1', email: 'admin@example.com', name: 'Admin' };
const input = { students, promotionHistory, exams, marks, subjects };

// --- Plan ---
const plan = planDoublePromotionRepair(input);
ok('plan lists A and D for repair', plan.repairs.map(r => r.studentId).sort().join() === 'a,d');
ok('plan keeps single-promotion B out', !plan.repairs.some(r => r.studentId === 'b') && !plan.blocked.some(r => r.studentId === 'b'));
ok('plan blocks annual-class mismatch C, separately', plan.blocked.some(r => r.studentId === 'c') && !plan.repairs.some(r => r.studentId === 'c'));
const planA = plan.repairs.find(r => r.studentId === 'a')!;
ok('A returns Class 2 -> Class 1, roll 1, ID 270101',
  planA.fromClass === 'Class 2' && planA.toClass === 'Class 1' && planA.toRoll === '1' && planA.toStudentId === '270101');
const planD = plan.repairs.find(r => r.studentId === 'd')!;
ok('D (three promotions) returns to the first placement',
  planD.toClass === 'Class 1' && planD.toRoll === '4' && planD.promotionCount === 3);

// --- Execute ---
const res = executeDoublePromotionRepair({ ...input, actor });
const byId = (list: any[], id: string) => list.find(s => s.id === id);
const a2 = byId(res.updatedStudents, 'a');
ok('A back in Class 1 with first roll and ID',
  a2.classLevel === 'Class 1' && a2.roll === '1' && a2.studentId === '270101');
ok('wrong ID 270202 stays in A history, never deleted',
  (a2.idHistory || []).includes('270202') &&
  (a2.idYearHistory || []).some((e: any) => e.studentId === '270202' && e.academicYear === '2027'));
ok('A guardian PIN, phone and fee untouched',
  a2.guardianPin === '0001' && a2.guardianPhone === '01000000000' && a2.feePayableAmount === 500);
const d2 = byId(res.updatedStudents, 'd');
ok('D back in Class 1 after three promotions', d2.classLevel === 'Class 1' && d2.roll === '4');
ok('B untouched', byId(res.updatedStudents, 'b') === b);
ok('C untouched (mismatch)', byId(res.updatedStudents, 'c') === c);
ok('nobody removed', res.updatedStudents.length === students.length);
ok('correction history entry written for A and D only',
  !!res.historyRecord &&
  res.historyRecord.students.map(s => s.studentId).sort().join() === 'a,d' &&
  res.historyRecord.students.every(s => s.action === 'CORRECTION'));

// --- Idempotent: run again on the repaired state ---
const again = executeDoublePromotionRepair({
  students: res.updatedStudents,
  promotionHistory: [res.historyRecord, ...promotionHistory],
  exams, marks, subjects, actor,
});
ok('second run repairs nobody, no duplicate correction',
  again.repairs.length === 0 && again.historyRecord === null &&
  byId(again.updatedStudents, 'a').classLevel === 'Class 1');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
