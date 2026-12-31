// Sagor, 31 Dec 2026: retained students kept their old roll and
// ID, so a class ended up with two students on the same roll —
// the promoted-in students took rolls 1..N by merit while the
// retained kept rolls from the old year. Rule: retained roll and
// ID come AFTER the promoted-in students, in both orders of work,
// and the already-messed-up classes get a repair button. Old IDs
// stay in history, guardian PIN never changes, no duplicate roll
// or ID in a class, running the repair twice changes nothing.
import {
  buildInitialPromotionItems,
  recalculateRollNumbers,
  executeClassPromotion,
  planRetainedRollIdRepair,
  executeRetainedRollIdRepair,
} from '../services/promotionService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };
const byId = (list: any[], id: string) => list.find(s => s.id === id);
const actor = { uid: 'admin1', email: 'admin@example.com', name: 'Admin' };

const rec = (id: string, sourceClass: string, targetClass: string, rows: any[]): any => ({
  id, timestamp: '2026-12-30T20:00:00.000Z', date: '2026-12-30',
  sourceClass, targetClass, examName: 'Annual Exam',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: rows.length, totalPromoted: 0, totalRetained: 0,
  totalGraduated: 0, promotedBy: 'Admin', students: rows,
});
const hrow = (s: any, action: string, targetClass: string, oldRoll: string, newRoll: string, oldStudentId?: string, newStudentId?: string): any => ({
  studentId: s.id, studentName: s.name, action, oldRoll, newRoll, targetClass, oldStudentId, newStudentId,
});
const stu = (id: string, name: string, classLevel: string, roll: string, studentId: string, extra: any = {}): any => ({
  id, name, classLevel, classId: classLevel, roll, rollNumber: roll,
  studentId, status: 'Active', ...extra,
});
const perf = (studentId: string, isPassed: boolean, meritRank: number): any => ({
  studentId, totalObtained: isPassed ? 400 : 100, totalFullMarks: 550,
  percentage: 0, gpa: isPassed ? 4 : 0, overallGrade: isPassed ? 'A' : 'F',
  isPassed, failedSubjectCount: isPassed ? 0 : 3, failedSubjectNames: [],
  isAbsent: false, meritRank, explicitAbsentCount: 0,
  enteredSubjectCount: 6, totalSubjectCount: 6,
});
const item = (student: any, action: string, targetClassLevel: string, newRoll: string, examSummary?: any): any => ({
  studentId: student.id, student, sourceClassLevel: student.classLevel,
  targetClassLevel, targetAcademicYearId: '2027',
  currentRoll: student.roll, newRoll, action,
  selected: action === 'PROMOTE', examSummary,
});
const dupRolls = (list: any[], classLevel: string) => {
  const rolls = list.filter(s => s.classLevel === classLevel && !s.isFormer)
    .map(s => String(parseInt(s.roll, 10)));
  return rolls.length !== new Set(rolls).size;
};

// --- 1. Future: promoted-in first, retained decided after ---
const p1 = stu('p1', 'Promoted One', 'Class 2', '1', '270201', { academicYearId: '2027' });
const p2 = stu('p2', 'Promoted Two', 'Class 2', '2', '270202', { academicYearId: '2027' });
const r1 = stu('r1', 'Retained One', 'Class 2', '1', '2602011', { guardianPin: '7777' });
const r2 = stu('r2', 'Retained Two', 'Class 2', '3', '2602013'); // blank PIN
const hist1: any[] = [rec('h1', 'Class 1', 'Class 2', [
  hrow(p1, 'PROMOTE', 'Class 2', '5', '1', '2601005', '270201'),
  hrow(p2, 'PROMOTE', 'Class 2', '6', '2', '2601006', '270202'),
])];
const classStudents1 = [p1, p2, r1, r2];
const perfMap1 = { r1: perf('r1', false, 20), r2: perf('r2', false, 22) };
const items1 = buildInitialPromotionItems(classStudents1, {
  sourceClassLevel: 'Class 2', targetClassLevel: 'Class 3',
  examId: 'annual2026', targetAcademicYear: '2027', targetAcademicYearId: '2027',
  promotionHistory: hist1, ruleMode: 'passed_only', rollAssignmentMode: 'merit',
} as any, perfMap1, false);
ok('list shows retained new rolls after promoted-in (3, 4)',
  items1.find(i => i.studentId === 'r1')?.newRoll === '3' && items1.find(i => i.studentId === 'r2')?.newRoll === '4');
ok('recalculate keeps retained after the given base',
  recalculateRollNumbers(items1, 'merit', 2).find(i => i.studentId === 'r1')?.newRoll === '3');

const res1 = executeClassPromotion(classStudents1, items1, {
  sourceClass: 'Class 2', targetClass: 'Class 3', examId: 'annual2026',
  examName: 'Annual Exam', academicYear: '2026', targetAcademicYear: '2027',
  actor, promotionHistory: hist1,
});
const r1a = byId(res1.updatedStudents, 'r1');
const r2a = byId(res1.updatedStudents, 'r2');
ok('retained rolls 3 and 4, after promoted-in 1 and 2', r1a.roll === '3' && r2a.roll === '4');
ok('retained IDs 270203 and 270204, after promoted serials',
  r1a.studentId === '270203' && r2a.studentId === '270204');
ok('old retained ID stays in history', (r1a.idHistory || []).includes('2602011') && r1a.previousStudentId === '2602011');
ok('custom guardian PIN unchanged', r1a.guardianPin === '7777');
ok('blank PIN pinned to old ID last 4, guardians keep their PIN', r2a.guardianPin === '2013');
ok('no duplicate roll left in Class 2', !dupRolls(res1.updatedStudents, 'Class 2'));
ok('promoted-in students untouched', byId(res1.updatedStudents, 'p1') === p1 && byId(res1.updatedStudents, 'p2') === p2);

// --- 2. Future, other order: retained placed first, promoted-in after ---
const q1 = stu('q1', 'Retained Early One', 'Class 2', '1', '270201', { academicYearId: '2027', guardianPin: '1111' });
const q2 = stu('q2', 'Retained Early Two', 'Class 2', '2', '270202', { academicYearId: '2027' });
const a1 = stu('a1', 'Merit One', 'Class 1', '5', '2601005');
const a2 = stu('a2', 'Merit Two', 'Class 1', '6', '2601006');
const hist2: any[] = [rec('h2', 'Class 2', 'Class 2', [
  hrow(q1, 'RETAIN', 'Class 2', '1', '1', '2602011', '270201'),
  hrow(q2, 'RETAIN', 'Class 2', '3', '2', '2602013', '270202'),
])];
const res2 = executeClassPromotion([q1, q2, a1, a2], [
  item(a1, 'PROMOTE', 'Class 2', '1', perf('a1', true, 1)),
  item(a2, 'PROMOTE', 'Class 2', '2', perf('a2', true, 2)),
], {
  sourceClass: 'Class 1', targetClass: 'Class 2', examId: 'annual2026',
  examName: 'Annual Exam', academicYear: '2026', targetAcademicYear: '2027',
  actor, promotionHistory: hist2,
});
ok('promoted-in keep merit rolls 1 and 2',
  byId(res2.updatedStudents, 'a1').roll === '1' && byId(res2.updatedStudents, 'a2').roll === '2');
ok('early retained shifted after promoted-in (rolls 3, 4)',
  byId(res2.updatedStudents, 'q1').roll === '3' && byId(res2.updatedStudents, 'q2').roll === '4');
ok('early retained IDs after promoted serials, old ID in history',
  byId(res2.updatedStudents, 'q1').studentId === '270205' &&
  (byId(res2.updatedStudents, 'q1').idHistory || []).includes('270201'));
ok('shifted retained PIN unchanged', byId(res2.updatedStudents, 'q1').guardianPin === '1111');
ok('no duplicate roll or ID in Class 2 after shift',
  !dupRolls(res2.updatedStudents, 'Class 2') &&
  new Set(res2.updatedStudents.map(s => s.studentId)).size === res2.updatedStudents.length);
ok('shift written as CORRECTION rows in the history record',
  res2.historyRecord.students.filter(s => s.action === 'CORRECTION').map(s => s.studentId).sort().join() === 'q1,q2');

// --- 3. Repair the mess already made ---
const m1 = stu('m1', 'Promoted In One', 'Class 2', '1', '270201', { academicYearId: '2027' });
const m2 = stu('m2', 'Promoted In Two', 'Class 2', '2', '270202', { academicYearId: '2027' });
const n1 = stu('n1', 'Retained Mess One', 'Class 2', '1', '2602011', { academicYearId: '2027', guardianPin: '5555' });
const n2 = stu('n2', 'Retained Mess Two', 'Class 2', '2', '2602013', { academicYearId: '2027' });
const hist3: any[] = [
  rec('h3b', 'Class 2', 'Class 2', [
    hrow(n1, 'RETAIN', 'Class 2', '1', '1', '2602011', '2602011'),
    hrow(n2, 'RETAIN', 'Class 2', '3', '2', '2602013', '2602013'),
  ]),
  rec('h3a', 'Class 1', 'Class 2', [
    hrow(m1, 'PROMOTE', 'Class 2', '5', '1', '2601005', '270201'),
    hrow(m2, 'PROMOTE', 'Class 2', '6', '2', '2601006', '270202'),
  ]),
];
const plan3 = planRetainedRollIdRepair({ students: [m1, m2, n1, n2], promotionHistory: hist3, targetAcademicYear: '2027' });
ok('repair plan names the duplicate-roll class', plan3.duplicates.some(d => d.classLevel === 'Class 2' && d.rolls.includes('1')));
ok('repair plan lists retained n1, n2 to rolls 3, 4',
  plan3.repairs.find(r => r.studentId === 'n1')?.toRoll === '3' && plan3.repairs.find(r => r.studentId === 'n2')?.toRoll === '4' &&
  plan3.repairs.find(r => r.studentId === 'n1')?.toStudentId === '270203');
const res3 = executeRetainedRollIdRepair({
  students: [m1, m2, n1, n2], promotionHistory: hist3, targetAcademicYear: '2027', actor,
});
const n1a = byId(res3.updatedStudents, 'n1');
ok('repaired retained roll 3, ID 270203, old ID in history, PIN kept',
  n1a.roll === '3' && n1a.studentId === '270203' &&
  (n1a.idHistory || []).includes('2602011') && n1a.guardianPin === '5555');
ok('promoted-in untouched by repair', byId(res3.updatedStudents, 'm1') === m1);
ok('no duplicate roll after repair', !dupRolls(res3.updatedStudents, 'Class 2'));
ok('repair written as CORRECTION history',
  !!res3.historyRecord && res3.historyRecord.students.every(s => s.action === 'CORRECTION') &&
  res3.historyRecord.students.length === 2);
const again3 = executeRetainedRollIdRepair({
  students: res3.updatedStudents,
  promotionHistory: [res3.historyRecord, ...hist3],
  targetAcademicYear: '2027', actor,
});
ok('repair again changes nothing, no duplicate correction',
  again3.repairs.length === 0 && again3.historyRecord === null &&
  byId(again3.updatedStudents, 'n1').roll === '3');

// --- 4. Unknown duplicate: never auto-change, list separately ---
const u1 = stu('u1', 'Unknown One', 'Class 4', '1', '270401', { academicYearId: '2027' });
const u2 = stu('u2', 'Unknown Two', 'Class 4', '1', '270402', { academicYearId: '2027' });
const plan4 = planRetainedRollIdRepair({ students: [u1, u2], promotionHistory: [], targetAcademicYear: '2027' });
ok('unknown duplicate blocked with names, not auto-repaired',
  plan4.repairs.length === 0 && plan4.blocked.length === 2);
const res4 = executeRetainedRollIdRepair({ students: [u1, u2], promotionHistory: [], targetAcademicYear: '2027', actor });
ok('blocked students untouched', byId(res4.updatedStudents, 'u1') === u1 && res4.historyRecord === null);

// --- 5. Normal promotion unchanged ---
const s1 = stu('s1', 'Normal One', 'Class 1', '2', '2601002');
const s2 = stu('s2', 'Normal Two', 'Class 1', '1', '2601001');
const res5 = executeClassPromotion([s1, s2], [
  item(s1, 'PROMOTE', 'Class 2', '1', perf('s1', true, 1)),
  item(s2, 'PROMOTE', 'Class 2', '2', perf('s2', true, 2)),
], {
  sourceClass: 'Class 1', targetClass: 'Class 2', examId: 'annual2026',
  academicYear: '2026', targetAcademicYear: '2027', actor, promotionHistory: [],
});
ok('normal promotion rolls and IDs as before',
  byId(res5.updatedStudents, 's1').roll === '1' && byId(res5.updatedStudents, 's1').studentId === '270201' &&
  byId(res5.updatedStudents, 's2').roll === '2' && byId(res5.updatedStudents, 's2').studentId === '270202');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
