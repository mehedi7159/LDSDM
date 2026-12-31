// Sagor, 31 Dec 2026: the correction ran (10 students Class 2 ->
// Class 1) but the history card showed Promoted: 0, Retained: 0
// and the previous day's date, and the promotion page still showed
// red afterwards. The card must say how many were brought back —
// including for the correction record already written with 0 —
// with the real repair date, and the red warning must go away
// once nobody is left to repair.
import * as svc from '../services/promotionService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };
const {
  planDoublePromotionRepair, executeDoublePromotionRepair,
  promotionHistoryCounts, promotionHistoryDateLabel,
  repairWarningVisible, repairBlockedVisible,
} = svc as any;

ok('card count/date/warning helpers exist',
  [promotionHistoryCounts, promotionHistoryDateLabel, repairWarningVisible, repairBlockedVisible]
    .every(f => typeof f === 'function'));

// --- Old correction record as already written on Sagor's PC ---
const oldCorrection: any = {
  id: 'prom_corr_old', timestamp: '2026-12-31T03:20:00.000Z', date: '2026-12-31',
  sourceClass: 'Class 2', targetClass: 'Class 1',
  examName: 'ভুল প্রমোশন ফেরানো (সংশোধন)',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: 10, totalPromoted: 0, totalRetained: 0, totalGraduated: 0,
  promotedBy: 'Administrator',
  students: Array.from({ length: 10 }, (_, i) => ({
    studentId: `s${i}`, studentName: `S${i}`, action: 'CORRECTION',
    oldRoll: String(i + 1), newRoll: String(i + 1), targetClass: 'Class 1',
  })),
};
const oldCounts = promotionHistoryCounts?.(oldCorrection) || {};
ok('old correction card counts 10 brought back, not 0',
  oldCounts.isCorrection === true && oldCounts.corrected === 10);
ok('correction date label is the repair day in Dhaka time (31 Dec, not 30)',
  String(promotionHistoryDateLabel?.(oldCorrection, 'en')).includes('12/31/2026') &&
  String(promotionHistoryDateLabel?.(oldCorrection, 'bn')).includes('৩১'));

const normal: any = {
  ...oldCorrection, id: 'r1', examName: 'Annual Exam',
  totalEvaluated: 10, totalPromoted: 10,
  students: oldCorrection.students.map((s: any) => ({ ...s, action: 'PROMOTE' })),
};
const normalCounts = promotionHistoryCounts?.(normal) || {};
ok('normal promotion card counts unchanged',
  normalCounts.isCorrection === false && normalCounts.promoted === 10 && normalCounts.corrected === 0);

// --- Repair fixture: one double-promoted student, nobody blocked ---
const exams: any[] = [{ id: 'annual2026', name: 'Annual Exam', category: 'Final', academicYear: '2026' }];
const subjects: any[] = [{ id: 'play-bn', name: 'Bangla', classLevel: 'Play', fullMarks: 100, passMarks: 33 }];
const student: any = {
  id: 'a', name: 'Amina', nameBn: 'আমিনা', classLevel: 'Class 2', classId: 'Class 2',
  roll: '2', rollNumber: '2', studentId: '270202', status: 'Active', academicYearId: '2027',
  idHistory: ['2600001', '270101'],
  idYearHistory: [
    { studentId: '2600001', academicYear: '2026' },
    { studentId: '270101', academicYear: '2027' },
    { studentId: '270202', academicYear: '2027' },
  ],
};
const rec = (id: string, ts: string, sourceClass: string, targetClass: string, rows: any[]): any => ({
  id, timestamp: ts, date: ts.slice(0, 10), sourceClass, targetClass,
  examName: 'Annual Exam', academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: rows.length, totalPromoted: rows.length, totalRetained: 0,
  totalGraduated: 0, promotedBy: 'Admin', students: rows,
});
const row = (targetClass: string, oldRoll: string, newRoll: string, oldStudentId: string, newStudentId: string): any => ({
  studentId: 'a', studentName: 'Amina', action: 'PROMOTE',
  oldRoll, newRoll, targetClass, oldStudentId, newStudentId,
});
const history: any[] = [
  rec('r2', '2026-12-30T16:00:00.000Z', 'Class 1', 'Class 2', [row('Class 2', '1', '2', '270101', '270202')]),
  rec('r1', '2026-12-30T15:00:00.000Z', 'Play', 'Class 1', [row('Class 1', '1', '1', '2600001', '270101')]),
];
const marks: any[] = [{ id: 'm1', studentId: 'a', subjectId: 'play-bn', examId: 'annual2026', obtained: 80, total: 100 }];
const input = { students: [student], promotionHistory: history, exams, marks, subjects };
const actor = { uid: 'admin1', email: 'admin@example.com', name: 'Admin' };

const res = executeDoublePromotionRepair({ ...input, actor });
ok('repair ran for the one student', res.repairs.length === 1 && !!res.historyRecord);
ok('new correction record writes the brought-back count',
  res.historyRecord?.totalCorrected === 1 &&
  promotionHistoryCounts?.(res.historyRecord)?.corrected === 1);
const dhakaToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
ok('new correction record date is today (Dhaka), not the promotion day',
  res.historyRecord?.date === dhakaToday);

// After the repair the plan is empty and the red warning is gone.
const afterPlan = planDoublePromotionRepair({
  students: res.updatedStudents,
  promotionHistory: [res.historyRecord, ...history],
  exams, marks, subjects,
});
ok('plan after repair is empty', afterPlan.repairs.length === 0 && afterPlan.blocked.length === 0);
ok('red warning condition false after repair', repairWarningVisible?.(afterPlan) === false);
ok('blocked-only plan: no red, separate manual list shows',
  repairWarningVisible?.({ repairs: [], blocked: [{ studentId: 'x' }] }) === false &&
  repairBlockedVisible?.({ repairs: [], blocked: [{ studentId: 'x' }] }) === true);

// Correction recorded but the student is still in the wrong class
// (students sync lost/reverted): must be listed again, not hidden.
const stillWrong = planDoublePromotionRepair({
  students: [student],
  promotionHistory: [res.historyRecord, ...history],
  exams, marks, subjects,
});
ok('correction on paper but student still wrong class -> listed again',
  stillWrong.repairs.length === 1 && repairWarningVisible?.(stillWrong) === true);

// Already back, roll written 01 vs 1, correction record not synced
// to this device: no false warning.
const backStudent = { ...res.updatedStudents[0], roll: '01', rollNumber: '01' };
const backPlan = planDoublePromotionRepair({
  students: [backStudent], promotionHistory: history, exams, marks, subjects,
});
ok('already back (roll 01 = 1) -> no repair, no red',
  backPlan.repairs.length === 0 && repairWarningVisible?.(backPlan) === false);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
