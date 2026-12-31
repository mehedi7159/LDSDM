// Sagor, 31 Dec 2026 afternoon: student page repeatedly showed the
// error page, "(e || '').replace is not a function". Some stored
// fields (roll, ID, phone, PIN) can be numbers in old/imported
// records. Reading them must never crash a page: convert to text,
// empty stays empty. Data itself is never rewritten here.
import { planRetainedRollIdRepair, planDoublePromotionRepair } from '../services/promotionService';
import { normalizeGuardianPin, getStudentPin } from '../services/guardianPin';
import { normalizeNameForCompare, showSecondName } from '../services/displayNames';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };
const runs = (n: string, fn: () => boolean) => { try { ok(n, fn()); } catch (e) { ok(`${n} (threw: ${(e as Error).message})`, false); } };

// Numeric roll / classLevel in a live student record: the retained
// repair plan runs inside ClassPromotionModal's useMemo even while
// the modal is closed, so it crashes the whole student page.
const stu = (id: string, extra: any = {}): any => ({
  id, name: id, classLevel: 'Class 2', roll: '1', rollNumber: '1',
  studentId: '270201', status: 'Active', ...extra,
});
runs('retained plan survives numeric roll', () => {
  const plan = planRetainedRollIdRepair({
    students: [stu('a', { roll: 1, rollNumber: 1 }), stu('b', { roll: 1, rollNumber: 1, studentId: 270202 })],
    promotionHistory: [], targetAcademicYear: '2027',
  } as any);
  return !!plan;
});
runs('double-promotion plan survives numeric roll and class', () => {
  const plan = planDoublePromotionRepair({
    students: [stu('a', { roll: 3, rollNumber: 3, classLevel: 2 })],
    promotionHistory: [], exams: [], marks: [], subjects: [],
  } as any);
  return !!plan;
});
runs('guardian PIN survives numeric PIN and ID', () =>
  normalizeGuardianPin(1234 as any) === '1234' &&
  getStudentPin({ guardianPin: 7777, studentId: 270201 } as any) === '7777' &&
  getStudentPin({ studentId: 270201 } as any) === '0201');
runs('name compare survives numeric name', () =>
  normalizeNameForCompare(123 as any) === '123' &&
  showSecondName(123 as any, 'নাম') === true);
runs('string values still work as before', () =>
  normalizeGuardianPin('12a34') === '1234' &&
  normalizeNameForCompare('  মোঃ  নাজিম ') === 'মোঃ নাজিম');

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
