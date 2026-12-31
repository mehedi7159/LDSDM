// Sagor, 31 Dec 2026 (urgent): a student promoted Play -> Class 1
// for 2027 was appearing again in the Class 1 -> Class 2 list for
// the same target year, and "All Students" promoted them a second
// time. Students who did not sit the exam at all must not be in
// the promotion list either. One promotion per student per target
// academic year; did-not-sit (absent in >3 subjects, the existing
// absent rule) is never auto-promoted.
import {
  buildInitialPromotionItems,
  computeClassExamPerformance,
  executeClassPromotion,
  findDoublePromotedStudents,
  promotionBlockForStudent,
} from '../services/promotionService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

const subjects: any[] = [1, 2, 3, 4, 5, 6].map(i => ({
  id: `sub${i}`, name: `Subject ${i}`, nameBn: `বিষয় ${i}`,
  classLevel: 'Class 1', fullMarks: 100, passMarks: 33,
}));
const mark = (studentId: string, i: number, obtained: number, isAbsent = false): any => ({
  id: `m-${studentId}-${i}`, studentId, subjectId: `sub${i}`,
  examId: 'annual2026', obtained, isAbsent,
});

// Class 1 list as Sagor saw it on 31 Dec:
// - fresh: just promoted Play -> Class 1 for 2027 (ID 270101)
// - normal: Class 1 student of 2026, sat the exam, passed
// - absent: sat nothing, every subject marked absent
// - noentry: no mark records at all (entry may be incomplete)
const fresh: any = {
  id: 'fresh', name: 'Fresh', classLevel: 'Class 1', roll: '1',
  studentId: '270101', previousStudentId: '2600001', status: 'Active',
  academicYearId: '2027',
  idYearHistory: [
    { studentId: '2600001', academicYear: '2026' },
    { studentId: '270101', academicYear: '2027' },
  ],
};
const normal: any = {
  id: 'normal', name: 'Normal', classLevel: 'Class 1', roll: '2',
  studentId: '2026102', status: 'Active', academicYearId: '2026',
};
const absent: any = {
  id: 'absent', name: 'Absent', classLevel: 'Class 1', roll: '3',
  studentId: '2026103', status: 'Active', academicYearId: '2026',
};
const noentry: any = {
  id: 'noentry', name: 'NoEntry', classLevel: 'Class 1', roll: '4',
  studentId: '2026104', status: 'Active', academicYearId: '2026',
};
const classOne = [fresh, normal, absent, noentry];

const marks: any[] = [
  ...subjects.map((_, i) => mark('normal', i + 1, 80)),
  ...subjects.map((_, i) => mark('absent', i + 1, 0, true)),
  // fresh + noentry: no Class 1 annual marks
];

const history: any[] = [{
  id: 'prom1', timestamp: '2026-12-30T00:00:00.000Z', date: '2026-12-30',
  sourceClass: 'Play', targetClass: 'Class 1',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: 1, totalPromoted: 1, totalRetained: 0, totalGraduated: 0,
  promotedBy: 'Admin',
  students: [{
    studentId: 'fresh', studentName: 'Fresh', action: 'PROMOTE',
    oldRoll: '1', newRoll: '1', targetClass: 'Class 1',
    oldStudentId: '2600001', newStudentId: '270101',
  }],
}];

const perf = computeClassExamPerformance(classOne, 'annual2026', marks, subjects, 'Class 1');
ok('performance counts explicit absences', perf.absent.explicitAbsentCount === 6);
ok('performance counts entered records', perf.normal.enteredSubjectCount === 6 && perf.noentry.enteredSubjectCount === 0);

const config = (ruleMode: string): any => ({
  sourceClassLevel: 'Class 1', targetClassLevel: 'Class 2',
  examId: 'annual2026', targetAcademicYear: '2027',
  targetAcademicYearId: '2027', ruleMode,
  rollAssignmentMode: 'merit', promotionHistory: history,
});

for (const mode of ['all', 'passed_only']) {
  const items = buildInitialPromotionItems(classOne, config(mode), perf, false);
  const ids = items.map(i => i.studentId);
  ok(`${mode}: just-promoted Play->1 student NOT in 1->2 list`, !ids.includes('fresh'));
  ok(`${mode}: did-not-sit student NOT in list`, !ids.includes('absent'));
  ok(`${mode}: normal student in list and promoted`, items.some(i => i.studentId === 'normal' && i.action === 'PROMOTE'));
  const ne = items.find(i => i.studentId === 'noentry');
  ok(`${mode}: no-marks student listed, flagged, never auto-promoted`,
    !!ne && ne.promotionBlock === 'no_marks_entered' && ne.action !== 'PROMOTE' && !ne.selected);
}

// Block reasons are explicit
ok('fresh blocked as already promoted for 2027',
  promotionBlockForStudent(fresh, { targetAcademicYear: '2027', promotionHistory: history, performance: perf.fresh, examSelected: true }) === 'already_promoted');
ok('absent blocked as did-not-sit',
  promotionBlockForStudent(absent, { targetAcademicYear: '2027', promotionHistory: history, performance: perf.absent, examSelected: true }) === 'did_not_sit');
ok('normal student not blocked',
  promotionBlockForStudent(normal, { targetAcademicYear: '2027', promotionHistory: history, performance: perf.normal, examSelected: true }) === null);
ok('fresh is free again for a different target year (2028)',
  promotionBlockForStudent(fresh, { targetAcademicYear: '2028', promotionHistory: history, performance: undefined, examSelected: false }) === null);
// Even if promotion history is missing (not synced / cleared), the
// 2027 ID + year history on the record itself blocks a second run.
ok('already-promoted detected from record alone, no history needed',
  promotionBlockForStudent(fresh, { targetAcademicYear: '2027', promotionHistory: [], performance: undefined, examSelected: false }) === 'already_promoted');

// Execute guard: even if a stale screen hands executeClassPromotion
// a PROMOTE item for the fresh/absent student, nothing moves.
const item = (s: any): any => ({
  studentId: s.id, student: s, sourceClassLevel: 'Class 1',
  targetClassLevel: 'Class 2', currentRoll: s.roll, newRoll: s.roll,
  action: 'PROMOTE', selected: true, examSummary: perf[s.id],
});
const res = executeClassPromotion(classOne, [item(fresh), item(absent), item(normal)], {
  sourceClass: 'Class 1', targetClass: 'Class 2', examId: 'annual2026',
  academicYear: '2026', targetAcademicYear: '2027',
  actor: { uid: 'u1', email: 'a@b.c' }, promotionHistory: history,
} as any);
const byId = Object.fromEntries(res.updatedStudents.map(s => [s.id, s]));
ok('execute: fresh stays in Class 1 (no second promotion)', byId.fresh.classLevel === 'Class 1' && byId.fresh.studentId === '270101');
ok('execute: did-not-sit stays in Class 1', byId.absent.classLevel === 'Class 1');
ok('execute: normal promoted to Class 2 with 2027 ID', byId.normal.classLevel === 'Class 2' && /^2702\d\d$/.test(byId.normal.studentId || ''));
ok('execute: only one promoted, two skipped', res.stats.totalPromoted === 1 && res.stats.totalSkipped === 2);
ok('execute: skipped students named in warnings', (res.skippedWarnings || []).length === 2);

// Next year the same student promotes normally.
const res28 = executeClassPromotion([byId.fresh], [{
  studentId: 'fresh', student: byId.fresh, sourceClassLevel: 'Class 1',
  targetClassLevel: 'Class 2', currentRoll: '1', newRoll: '1',
  action: 'PROMOTE', selected: true,
}] as any, {
  sourceClass: 'Class 1', targetClass: 'Class 2',
  academicYear: '2027', targetAcademicYear: '2028',
  actor: { uid: 'u1', email: 'a@b.c' }, promotionHistory: history,
} as any);
ok('2028: fresh promotes Class 1 -> Class 2 normally',
  res28.updatedStudents[0].classLevel === 'Class 2' && res28.stats.totalPromoted === 1);

// Double-promotion detection for the office (already-moved students)
const doubleHistory: any[] = [
  ...history,
  {
    id: 'prom2', timestamp: '2026-12-31T00:00:00.000Z', date: '2026-12-31',
    sourceClass: 'Class 1', targetClass: 'Class 2',
    academicYear: '2026', targetAcademicYear: '2027',
    totalEvaluated: 1, totalPromoted: 1, totalRetained: 0, totalGraduated: 0,
    promotedBy: 'Admin',
    students: [{
      studentId: 'fresh', studentName: 'Fresh', action: 'PROMOTE',
      oldRoll: '1', newRoll: '1', targetClass: 'Class 2',
      oldStudentId: '270101', newStudentId: '270201',
    }],
  },
];
const doubles = findDoublePromotedStudents(doubleHistory);
ok('double-promoted student detected from history',
  doubles.length === 1 && doubles[0].studentId === 'fresh' && doubles[0].targetAcademicYear === '2027' && doubles[0].entries.length === 2);
ok('single promotion is not flagged as double', findDoublePromotedStudents(history).length === 0);

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
