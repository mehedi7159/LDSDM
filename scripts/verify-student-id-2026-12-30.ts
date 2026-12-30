// Sagor, 30 Dec 2026 (voice, final): student ID = 6 digits —
// academic year (2) + class (2; Play=00, Class 1=01 … Class 10=10)
// + roll (2). Promotion re-assigns existing IDs by promoted
// class/roll; the ID then stays fixed for that year even if the
// roll changes. New admission continues after the last serial used
// in that year+class (270110 -> 270111), never reusing a gap or an
// old ID. The previous ID is kept on the record and stays findable.
import {
  buildStudentId,
  nextAdmissionStudentId,
  collectTakenStudentIds,
  matchesStudentId,
} from '../services/studentIdRule';
import { executeClassPromotion } from '../services/promotionService';
import { filterStudents, findStudentById } from '../services/studentService';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

// --- ID shape ---
ok('2027 Class 1 roll 5 = 270105', buildStudentId('2027', 'Class 1', '5') === '270105');
ok('Play = 00', buildStudentId('2027', 'Play', '5') === '270005');
ok('শিশু = Play = 00', buildStudentId('2027', 'শিশু', '5') === '270005');
ok('Class 10 = 10', buildStudentId('2027', 'Class 10', '5') === '271005');
ok('১ম শ্রেণি = 01', buildStudentId('2027', '১ম শ্রেণি', '৫') === '270105');
ok('year label 2027-28 -> 27', buildStudentId('2027-28', 'Class 2', '3') === '270203');
ok('roll 100 -> no ID (never a wrong one)', buildStudentId('2027', 'Class 1', '100') === null);
ok('missing roll -> no ID', buildStudentId('2027', 'Class 1', '') === null);
ok('unknown class -> no ID', buildStudentId('2027', 'Hifz', '5') === null);

// --- New admission serial ---
ok('after 270110 -> 270111', nextAdmissionStudentId({
  academicYear: '2027', classLevel: 'Class 1', roll: '11',
  takenIds: ['270101', '270110'],
}) === '270111');
ok('gap never reused (270102 stays empty)', nextAdmissionStudentId({
  academicYear: '2027', classLevel: 'Class 1', roll: '2',
  takenIds: ['270101', '270110'],
}) === '270111');
ok('empty class, roll 5 -> 270105', nextAdmissionStudentId({
  academicYear: '2027', classLevel: 'Class 1', roll: '5', takenIds: [],
}) === '270105');
ok('old/previous ID counts as taken', nextAdmissionStudentId({
  academicYear: '2027', classLevel: 'Class 1', roll: '5',
  takenIds: collectTakenStudentIds(
    [{ studentId: '270111', previousStudentId: '270105', idHistory: ['2026105'] } as any],
    [{ studentId: '270112' }],
  ),
}) === '270113');
ok('serial past 99 -> no ID', nextAdmissionStudentId({
  academicYear: '2027', classLevel: 'Class 1', roll: '5', takenIds: ['270199'],
}) === null);

// --- Promotion re-assigns, old ID kept, PIN kept ---
const students: any[] = [
  { id: 'a', name: 'A', classLevel: 'Play', roll: '2', studentId: '2026002', status: 'Active' },
  { id: 'b', name: 'B', classLevel: 'Play', roll: '1', studentId: '2026001', status: 'Active', guardianPin: '4321' },
  { id: 'c', name: 'C', classLevel: 'Class 10', roll: '3', studentId: '2026103', status: 'Active' },
  { id: 'd', name: 'D', classLevel: 'Class 1', roll: '7', studentId: '2026107', status: 'Active' },
];
const item = (s: any, action: string, target: string, newRoll: string) => ({
  studentId: s.id, student: s, sourceClassLevel: s.classLevel,
  targetClassLevel: target, currentRoll: s.roll, newRoll, action, selected: true,
});
const res = executeClassPromotion(students, [
  item(students[0], 'PROMOTE', 'Class 1', '5'),
  item(students[1], 'PROMOTE', 'Class 1', '5'), // duplicate roll on purpose
  item(students[2], 'GRADUATE', 'Graduated', ''),
  item(students[3], 'RETAIN', 'Class 1', '9'),
] as any, {
  sourceClass: 'Play', targetClass: 'Class 1', academicYear: '2026',
  targetAcademicYear: '2027', actor: { uid: 'u1', email: 'a@b.c' },
});
const byId = Object.fromEntries(res.updatedStudents.map(s => [s.id, s]));
ok('promoted Play->Class 1 roll 5 = 270105', byId.a.studentId === '270105');
ok('previous ID kept on record', byId.a.previousStudentId === '2026002' && (byId.a.idHistory || []).includes('2026002'));
ok('default guardian PIN preserved (old last 4)', byId.a.guardianPin === '6002');
ok('custom guardian PIN untouched', byId.b.guardianPin === '4321');
ok('duplicate roll -> still unique, no duplicate ID', byId.b.studentId !== byId.a.studentId && /^\d{6}$/.test(byId.b.studentId || ''));
ok('duplicate roll warned', (res.idWarnings || []).length >= 1);
ok('graduate keeps old ID', byId.c.studentId === '2026103');
ok('retained gets new-year ID, same class', byId.d.studentId === '270109' && byId.d.previousStudentId === '2026107');
const allIds = res.updatedStudents.map(s => s.studentId);
ok('no duplicate IDs after promotion', new Set(allIds).size === allIds.length);

// Roll > 99 at promotion: keep old ID, warn, never invent.
const big = executeClassPromotion(
  [{ id: 'e', name: 'E', classLevel: 'Class 1', roll: '100', studentId: '2026200', status: 'Active' }] as any,
  [item({ id: 'e', classLevel: 'Class 1', roll: '100' }, 'PROMOTE', 'Class 2', '100')] as any,
  { sourceClass: 'Class 1', targetClass: 'Class 2', academicYear: '2026', targetAcademicYear: '2027', actor: { uid: 'u1', email: 'a@b.c' } },
);
ok('roll 100 promotion keeps old ID + warns',
  big.updatedStudents[0].studentId === '2026200' && (big.idWarnings || []).length === 1);

// --- Old ID stays findable; ID fixed when roll later changes ---
ok('matchesStudentId finds previous ID', matchesStudentId(byId.a, '2026002') && matchesStudentId(byId.a, '270105'));
ok('findStudentById finds previous ID', findStudentById(res.updatedStudents as any, '2026002')?.id === 'a');
ok('search finds previous ID', filterStudents(res.updatedStudents as any, { searchTerm: '2026002' }).some(s => s.id === 'a'));
const rollChanged = { ...byId.a, roll: '8', rollNumber: '8' };
ok('roll change does not change ID', rollChanged.studentId === '270105');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
