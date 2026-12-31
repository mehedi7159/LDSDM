/**
 * Class Promotion Service Layer
 * Computes exam performance, recommends class progression,
 * assigns merit-based roll numbers, and executes bulk promotions safely.
 */

import { Student, SchoolClass, Subject, MarkRecord, Exam, GradingSystem, DEFAULT_GRADING_SYSTEM } from '../types';
import {
  StudentPromotionItem,
  StudentExamPerformance,
  PromotionSessionConfig,
  PromotionAction,
  PromotionBlock,
  RollAssignmentMode,
  PromotionHistoryRecord
} from '../types/promotion';
import { academicYearLabel, buildStudentId, collectTakenStudentIds, inferIdAcademicYear, nextAdmissionStudentId, studentIdChangePatch, studentIdYearEntries } from './studentIdRule';
import { calculateStudentExamSummary } from './gradingEngine';
import { compareMeritOrder, compareMeritScore } from './meritOrder';
import { logAuditEvent } from './auditLog';

export const CANONICAL_PRIMARY_INSTITUTION_ID = 'inst_madrasah_primary';

/**
 * Promotion eligibility (Sagor, 31 Dec 2026): one promotion per
 * student per target academic year. A student promoted Play ->
 * Class 1 for 2027 is now IN Class 1, so a plain "everyone in the
 * source class" list offered them again for Class 1 -> Class 2 and
 * "All Students" moved them a second time. The list, the batch
 * buttons and executeClassPromotion all consult this one guard.
 *
 * Already placed for the target year is read from three markers,
 * any one is enough: the promotion history (a PROMOTE/RETAIN/
 * GRADUATE entry for that target year), the student's
 * academicYearId, and the year carried by their current ID /
 * idYearHistory (a 2027 ID means the 2027 placement is done, even
 * if the history record has not synced to this device).
 */
export function promotionBlockForStudent(
  student: Student,
  params: {
    targetAcademicYear?: string | null;
    promotionHistory?: PromotionHistoryRecord[];
    performance?: StudentExamPerformance;
    examSelected?: boolean;
  },
): PromotionBlock | null {
  const targetYear = academicYearLabel(params.targetAcademicYear);
  if (targetYear) {
    const inHistory = (params.promotionHistory || []).some(rec =>
      academicYearLabel(rec.targetAcademicYear) === targetYear &&
      (rec.students || []).some(s => s.studentId === student.id && s.action !== 'SKIP'));
    if (inHistory) return 'already_promoted';
    if (academicYearLabel(student.academicYearId) === targetYear) return 'already_promoted';
    const currentIdYear = inferIdAcademicYear(student.studentId);
    if (currentIdYear === targetYear) return 'already_promoted';
    const placedYears = studentIdYearEntries(student).map(e => e.academicYear);
    if (placedYears.includes(targetYear) && currentIdYear === targetYear) return 'already_promoted';
  }

  const perf = params.performance;
  if (params.examSelected && perf && (perf.totalSubjectCount ?? 0) > 0) {
    // Did not sit: absences actually recorded in more than 3
    // subjects (the existing absent rule). Missing records alone
    // never prove absence — entry may just be incomplete.
    if ((perf.explicitAbsentCount ?? 0) > 3) return 'did_not_sit';
    if ((perf.enteredSubjectCount ?? 0) === 0) return 'no_marks_entered';
  }
  return null;
}

/** Students in the list already placed for the target year. */
export function findAlreadyPromotedStudents(
  students: Student[],
  targetAcademicYear: string | null | undefined,
  promotionHistory: PromotionHistoryRecord[] = [],
): Student[] {
  return students.filter(s =>
    promotionBlockForStudent(s, { targetAcademicYear, promotionHistory }) === 'already_promoted');
}

/**
 * Students promoted more than once for the same target academic
 * year, from the promotion history — the office list for finding
 * students a double promotion already moved too far. Read-only:
 * bringing them back is the principal's decision, never automatic.
 */
export function findDoublePromotedStudents(
  promotionHistory: PromotionHistoryRecord[] = [],
): Array<{
  studentId: string;
  studentName: string;
  targetAcademicYear: string;
  entries: Array<{ recordId: string; date: string; sourceClass: string; targetClass: string; action: PromotionAction; oldStudentId?: string; newStudentId?: string }>;
}> {
  const byKey = new Map<string, ReturnType<typeof findDoublePromotedStudents>[number]>();
  for (const rec of promotionHistory || []) {
    const year = academicYearLabel(rec.targetAcademicYear) || rec.targetAcademicYear;
    for (const s of rec.students || []) {
      if (s.action === 'SKIP' || s.action === 'CORRECTION') continue;
      const key = `${s.studentId}|${year}`;
      const found = byKey.get(key) || {
        studentId: s.studentId,
        studentName: s.studentNameBn || s.studentName,
        targetAcademicYear: year,
        entries: [],
      };
      found.entries.push({
        recordId: rec.id, date: rec.date,
        sourceClass: rec.sourceClass, targetClass: s.targetClass,
        action: s.action, oldStudentId: s.oldStudentId, newStudentId: s.newStudentId,
      });
      byKey.set(key, found);
    }
  }
  return [...byKey.values()].filter(d => d.entries.length > 1);
}

export interface DoublePromotionRepair {
  studentId: string;
  studentName: string;
  targetAcademicYear: string;
  promotionCount: number;
  fromClass: string;
  toClass: string;
  fromRoll?: string;
  toRoll?: string;
  fromStudentId?: string;
  toStudentId?: string;
  isRetained?: boolean;
}

export interface DoublePromotionRepairBlocked {
  studentId: string;
  studentName: string;
  targetAcademicYear: string;
  reason: string;
}

const normClass = (v?: string | null) => String(v || '').trim().toLowerCase();
// Rolls compare as numbers: '01', '1' and '১' are the same roll.
// A format difference must not re-flag a student already back.
const normRoll = (v?: string | null) => {
  const digits = String(v || '').replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '');
  return digits ? String(parseInt(digits, 10)) : '';
};

/**
 * History-card counts. A CORRECTION record is not a promotion:
 * its card says how many were brought back, counted from the
 * CORRECTION rows so records already written with
 * totalPromoted 0 (31 Dec 2026) read correctly too. Display
 * only — stored data is never rewritten.
 */
export function promotionHistoryCounts(rec: PromotionHistoryRecord): {
  isCorrection: boolean; promoted: number; retained: number;
  graduated: number; corrected: number;
} {
  const correctedRows = (rec.students || []).filter(s => s.action === 'CORRECTION').length;
  const isCorrection = correctedRows > 0 || (rec.totalCorrected ?? 0) > 0;
  return {
    isCorrection,
    promoted: rec.totalPromoted || 0,
    retained: rec.totalRetained || 0,
    graduated: rec.totalGraduated || 0,
    corrected: correctedRows || rec.totalCorrected || 0,
  };
}

/**
 * History-card date in Asia/Dhaka, whatever timezone the device
 * is set to — a repair run on the morning of 31 Dec in Dhaka
 * must not read 30 Dec on a PC set to another timezone.
 */
export function promotionHistoryDateLabel(
  rec: Pick<PromotionHistoryRecord, 'timestamp' | 'date'>,
  language: string,
): string {
  const d = rec.timestamp ? new Date(rec.timestamp) : null;
  if (d && !Number.isNaN(d.getTime())) {
    return d.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', { timeZone: 'Asia/Dhaka' });
  }
  return rec.date || '';
}

/** Red repair warning: only while someone is left to bring back. */
export function repairWarningVisible(plan: { repairs: unknown[] }): boolean {
  return plan.repairs.length > 0;
}

/** Manual-check list: separate from the red warning. */
export function repairBlockedVisible(plan: { blocked: unknown[] }): boolean {
  return plan.blocked.length > 0;
}

/**
 * Double-promotion repair plan (Sagor, 31 Dec 2026): a student
 * moved twice for one target year goes back to the FIRST
 * promotion's placement — that decision came from the previous
 * year's annual exam result; the later moves were the mistake.
 * The annual record must agree: the student's marks in that
 * year's annual/final exam must belong to the first promotion's
 * source class, otherwise the student is NOT auto-repaired and
 * is listed separately for a manual decision. Already-correct
 * and already-corrected students are left out entirely, so
 * running the repair again changes nothing.
 */
export function planDoublePromotionRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  exams?: Exam[];
  marks?: MarkRecord[];
  subjects?: Subject[];
}): { repairs: DoublePromotionRepair[]; blocked: DoublePromotionRepairBlocked[] } {
  const repairs: DoublePromotionRepair[] = [];
  const blocked: DoublePromotionRepairBlocked[] = [];
  const studentById = new Map((params.students || []).map(s => [s.id, s]));
  const subjectClass = new Map((params.subjects || []).map(s => [s.id, s.classLevel]));

  // Chronological: history is kept newest-first, the FIRST
  // promotion is the earliest entry.
  const records = [...(params.promotionHistory || [])]
    .sort((x, y) => (x.timestamp || x.date || '').localeCompare(y.timestamp || y.date || ''));
  type Entry = { rec: PromotionHistoryRecord; row: PromotionHistoryRecord['students'][number] };
  const byKey = new Map<string, Entry[]>();
  for (const rec of records) {
    const year = academicYearLabel(rec.targetAcademicYear) || rec.targetAcademicYear;
    for (const row of rec.students || []) {
      // CORRECTION rows are not promotions. They also do not hide
      // the student: if a correction is on paper but the student
      // is still in the wrong class (student sync lost/reverted),
      // they must be listed again, not silently skipped. The
      // already-back placement check below is what clears them.
      if (row.action === 'SKIP' || row.action === 'CORRECTION') continue;
      const key = `${row.studentId}|${year}`;
      byKey.set(key, [...(byKey.get(key) || []), { rec, row }]);
    }
  }

  for (const [, entries] of byKey) {
    if (entries.length < 2) continue;
    const first = entries[0];
    const year = academicYearLabel(first.rec.targetAcademicYear) || first.rec.targetAcademicYear;
    const student = studentById.get(first.row.studentId);
    const name = student?.nameBn || student?.name || first.row.studentNameBn || first.row.studentName;
    const block = (reason: string) => blocked.push({
      studentId: first.row.studentId, studentName: name, targetAcademicYear: year, reason,
    });
    if (!student) { block('ছাত্রের রেকর্ড খুঁজে পাওয়া যায়নি'); continue; }
    if (first.row.action === 'GRADUATE') { block('প্রথম প্রমোশন সমাপনী ছিল — হাতে দেখতে হবে'); continue; }

    const toClass = first.row.targetClass;
    const toRoll = first.row.newRoll || undefined;
    const toStudentId = first.row.newStudentId
      || buildStudentId(year, toClass, toRoll) || undefined;
    // Already back at the first placement (manual fix or a repair
    // whose correction record has not synced here): nothing to do.
    if (normClass(student.classLevel) === normClass(toClass)
      && (!normRoll(toRoll) || normRoll(student.roll || student.rollNumber) === normRoll(toRoll))
      && (!toStudentId || student.studentId === toStudentId)) continue;
    if (toStudentId && ((params.students || []).some(s =>
      s.id !== student.id && collectTakenStudentIds([s]).includes(toStudentId))
      || records.some(rec => (rec.students || []).some(row =>
        row.studentId !== student.id && row.newStudentId === toStudentId)))) {
      block(`সঠিক আইডি ${toStudentId} অন্য ছাত্রের ইতিহাসে আছে`);
      continue;
    }

    // Verify against the annual exam of the year the first
    // promotion was decided from (2026 annual -> 2027 placement).
    const sourceYear = academicYearLabel(first.rec.academicYear);
    const annualExams = (params.exams || []).filter(e =>
      academicYearLabel(e.academicYear || e.academicYearId) === sourceYear &&
      (e.category === 'Final' || /annual|final|বার্ষিক|চূড়ান্ত/i.test(`${e.name || ''} ${e.nameBn || ''}`)));
    const annualIds = new Set(annualExams.map(e => e.id));
    const markClasses = new Set((params.marks || [])
      .filter(m => m.studentId === student.id && annualIds.has(m.examId))
      .map(m => normClass(subjectClass.get(m.subjectId)))
      .filter(Boolean));
    if (!annualExams.length || markClasses.size === 0) {
      block(`${sourceYear || ''} বার্ষিক পরীক্ষার নম্বরের রেকর্ড পাওয়া যায়নি`);
      continue;
    }
    if (markClasses.size !== 1 || !markClasses.has(normClass(first.rec.sourceClass))) {
      block(`বার্ষিক পরীক্ষার শ্রেণি প্রথম প্রমোশনের শ্রেণির (${first.rec.sourceClass}) সাথে মেলেনি`);
      continue;
    }

    repairs.push({
      studentId: student.id,
      studentName: name,
      targetAcademicYear: year,
      promotionCount: entries.length,
      fromClass: student.classLevel,
      toClass,
      fromRoll: student.roll || student.rollNumber || undefined,
      toRoll,
      fromStudentId: student.studentId,
      toStudentId,
    });
  }
  return { repairs, blocked };
}

/**
 * Apply the repair: class/roll/ID back to the first promotion's
 * placement, nothing else touched — marks, fees, attendance,
 * guardian PIN and phone all stay. The wrong ID stays in
 * idHistory/idYearHistory and is never re-issued. The repair is
 * written as a CORRECTION history entry; a second run finds
 * nobody to repair and writes nothing.
 */
export function executeDoublePromotionRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  exams?: Exam[];
  marks?: MarkRecord[];
  subjects?: Subject[];
  actor: { uid: string; email: string; name?: string };
}): {
  updatedStudents: Student[];
  historyRecord: PromotionHistoryRecord | null;
  repairs: DoublePromotionRepair[];
  blocked: DoublePromotionRepairBlocked[];
} {
  const { repairs, blocked } = planDoublePromotionRepair(params);
  if (!repairs.length) {
    return { updatedStudents: params.students, historyRecord: null, repairs, blocked };
  }
  const now = new Date().toISOString();
  const repairById = new Map(repairs.map(r => [r.studentId, r]));
  const updatedStudents = params.students.map(student => {
    const repair = repairById.get(student.id);
    if (!repair) return student;
    const idPatch = repair.toStudentId && repair.toStudentId !== student.studentId
      ? studentIdChangePatch(student, repair.toStudentId, {
          fromYear: repair.targetAcademicYear,
          toYear: repair.targetAcademicYear,
        })
      : {};
    return {
      ...student,
      ...idPatch,
      // The repair never changes the guardian PIN or office code.
      guardianPin: student.guardianPin,
      studentCode: student.studentCode,
      classLevel: repair.toClass,
      classId: repair.toClass,
      roll: repair.toRoll || student.roll,
      rollNumber: repair.toRoll || student.rollNumber,
      status: 'Active' as const,
      isFormer: false,
      updatedAt: now,
      updatedBy: params.actor.uid,
    };
  });
  const years = [...new Set(repairs.map(r => r.targetAcademicYear))];
  const historyRecord: PromotionHistoryRecord = {
    id: `prom_corr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: now,
    // The repair day in Dhaka, not the UTC day.
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(now)),
    sourceClass: [...new Set(repairs.map(r => r.fromClass))].join(', '),
    targetClass: [...new Set(repairs.map(r => r.toClass))].join(', '),
    examName: 'ভুল প্রমোশন ফেরানো (সংশোধন)',
    academicYear: String(Number(years[0]) - 1 || years[0]),
    // shortcut: one correction record even if repairs ever span
    // target years; the already-correct check keeps it idempotent.
    targetAcademicYear: years[0],
    totalEvaluated: repairs.length,
    totalPromoted: 0,
    totalRetained: 0,
    totalGraduated: 0,
    totalCorrected: repairs.length,
    promotedBy: params.actor.name || params.actor.email || 'Admin',
    promotedByEmail: params.actor.email,
    students: repairs.map(r => ({
      studentId: r.studentId,
      studentName: r.studentName,
      action: 'CORRECTION' as const,
      oldRoll: r.fromRoll,
      newRoll: r.toRoll,
      targetClass: r.toClass,
      oldStudentId: r.fromStudentId,
      newStudentId: r.toStudentId,
    })),
  };
  return { updatedStudents, historyRecord, repairs, blocked };
}

/**
 * Retained roll/ID rule (Sagor, 31 Dec 2026): retained students
 * kept their old roll and ID while promoted-in students took
 * rolls 1..N by merit, so one class had two students on the same
 * roll. Retained roll and ID come AFTER the promoted-in
 * students — whichever batch is run first. If retained students
 * were placed first, the later promotion into their class shifts
 * them after the promoted-in rolls in the same execution (their
 * old IDs stay in history and are never re-issued, so ID serials
 * then run promoted-in first, retained after).
 */
const rollNum = (v?: string | null): number => {
  const n = parseInt(normRoll(v), 10);
  return Number.isFinite(n) ? n : 0;
};
const isActiveStudent = (s: Student) => !s.isFormer && s.status !== 'Former';

/** Latest PROMOTE/RETAIN history row per student for one target year. */
function placementRows(
  promotionHistory: PromotionHistoryRecord[] = [],
  targetYear: string | null,
): Map<string, { rec: PromotionHistoryRecord; row: PromotionHistoryRecord['students'][number] }> {
  const map = new Map<string, { rec: PromotionHistoryRecord; row: PromotionHistoryRecord['students'][number] }>();
  if (!targetYear) return map;
  const records = [...promotionHistory]
    .sort((x, y) => (x.timestamp || x.date || '').localeCompare(y.timestamp || y.date || ''));
  for (const rec of records) {
    if (academicYearLabel(rec.targetAcademicYear) !== targetYear) continue;
    for (const row of rec.students || []) {
      if (row.action === 'PROMOTE' || row.action === 'RETAIN') map.set(row.studentId, { rec, row });
    }
  }
  return map;
}

const placedForYear = (
  student: Student,
  targetYear: string | null,
  promotionHistory: PromotionHistoryRecord[] = [],
) => !!targetYear && promotionBlockForStudent(student, {
  targetAcademicYear: targetYear, promotionHistory,
}) === 'already_promoted';

/**
 * How many students are already placed in a class for the target
 * year (promoted-in, earlier retained, new admission). New
 * retained rolls start after this COUNT — never after the
 * highest roll, or a gap left by students brought back from a
 * wrong promotion (rolls 1..12, then 22) pushes retained rolls
 * to 23 (Sagor, 31 Dec 2026). Rolls run 1,2,3... with no gap;
 * only the ID serial may keep gaps.
 */
export function retainedBaseRoll(
  students: Student[],
  classLevel: string,
  targetAcademicYear: string | null | undefined,
  promotionHistory: PromotionHistoryRecord[] = [],
): number {
  const year = academicYearLabel(targetAcademicYear);
  let base = 0;
  for (const s of students || []) {
    if (!isActiveStudent(s) || normClass(s.classLevel) !== normClass(classLevel)) continue;
    if (placedForYear(s, year, promotionHistory)) base++;
  }
  return base;
}

/** ID serial for year+class, e.g. 270203 -> 3, else 0. */
function idSerial(studentId: string | undefined, year: string | null, classLevel: string): number {
  const prefix = buildStudentId(year, classLevel, 1)?.slice(0, 4);
  const id = String(studentId || '');
  if (!prefix || !id.startsWith(prefix)) return 0;
  const n = parseInt(id.slice(4), 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Pick a retained student's new ID: the roll's ID when free,
 * else the next free serial after every serial already used in
 * the year+class. A current ID already after the promoted
 * serials is kept, so re-running a repair changes nothing.
 */
function retainedStudentId(params: {
  student: Student;
  year: string | null;
  classLevel: string;
  toRoll: number;
  takenIds: Set<string>;
  afterSerial: number;
}): string | null {
  const { student, year, classLevel, toRoll, takenIds, afterSerial } = params;
  const currentSerial = idSerial(student.studentId, year, classLevel);
  if (currentSerial > afterSerial) return student.studentId || null;
  const desired = buildStudentId(year, classLevel, toRoll);
  if (desired && !takenIds.has(desired)) return desired;
  return nextAdmissionStudentId({
    academicYear: year, classLevel, roll: toRoll, takenIds: [...takenIds],
  });
}

export interface RetainedRollIdRepair {
  studentId: string;
  studentName: string;
  classLevel: string;
  targetAcademicYear: string;
  fromRoll?: string;
  toRoll: string;
  fromStudentId?: string;
  toStudentId?: string;
  isRetained?: boolean;
}
export interface RetainedRollIdBlocked {
  studentId: string;
  studentName: string;
  classLevel: string;
  reason: string;
}
export interface DuplicateRollGroup {
  classLevel: string;
  rolls: string[];
  students: Array<{ studentId: string; studentName: string; roll: string; studentIdPublic?: string; isRetained: boolean }>;
}

/**
 * Repair plan for classes already messed up: duplicate rolls are
 * listed per class with who is retained (from the RETAIN history
 * row for the target year). Retained students move after the
 * promoted-in rolls/serials. A duplicate nobody can be identified
 * as retained for is never auto-changed — it is listed by name
 * and reason for a manual decision.
 */
export function planRetainedRollIdRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  targetAcademicYear?: string | null;
}): { repairs: RetainedRollIdRepair[]; blocked: RetainedRollIdBlocked[]; duplicates: DuplicateRollGroup[] } {
  const history = params.promotionHistory || [];
  const year = academicYearLabel(params.targetAcademicYear)
    || history.map(r => academicYearLabel(r.targetAcademicYear)).filter(Boolean).sort().reverse()[0]
    || null;
  const repairs: RetainedRollIdRepair[] = [];
  const blocked: RetainedRollIdBlocked[] = [];
  const duplicates: DuplicateRollGroup[] = [];
  if (!year) return { repairs, blocked, duplicates };
  const placements = placementRows(history, year);
  const takenIds = new Set(collectTakenStudentIds(params.students || []));
  const active = (params.students || []).filter(isActiveStudent);
  const classes = [...new Set(active.map(s => s.classLevel).filter(Boolean))];

  for (const classLevel of classes) {
    const occupants = active.filter(s => normClass(s.classLevel) === normClass(classLevel));
    const isRetained = (s: Student) => {
      const p = placements.get(s.id);
      return p?.row.action === 'RETAIN' && normClass(p.row.targetClass) === normClass(classLevel);
    };
    const retained = occupants.filter(isRetained).sort((a, b) => {
      const pa = placements.get(a.id)?.row, pb = placements.get(b.id)?.row;
      const rankA = pa?.meritRank ?? 9999, rankB = pb?.meritRank ?? 9999;
      if (rankA !== rankB) return rankA - rankB;
      return rollNum(pa?.oldRoll || a.roll) - rollNum(pb?.oldRoll || b.roll);
    });
    const others = occupants.filter(s => !isRetained(s));
    const placedOthers = others.filter(s => placedForYear(s, year, history))
      .sort((a, b) => rollNum(a.roll || a.rollNumber) - rollNum(b.roll || b.rollNumber));
    const baseRoll = placedOthers.length;
    const afterSerial = placedOthers.reduce(
      (m, s) => Math.max(m, idSerial(s.studentId, year, classLevel)), 0);

    // Duplicate rolls in this class, as it stands now.
    const byRoll = new Map<string, Student[]>();
    for (const s of occupants) {
      const r = normRoll(s.roll || s.rollNumber);
      if (r) byRoll.set(r, [...(byRoll.get(r) || []), s]);
    }
    const dupGroups = [...byRoll.entries()].filter(([, list]) => list.length > 1);
    if (dupGroups.length) {
      duplicates.push({
        classLevel,
        rolls: dupGroups.map(([r]) => r),
        students: dupGroups.flatMap(([, list]) => list.map(s => ({
          studentId: s.id,
          studentName: s.nameBn || s.name,
          roll: normRoll(s.roll || s.rollNumber),
          studentIdPublic: s.studentId,
          isRetained: isRetained(s),
        }))),
      });
    }

    const finalRoll = new Map(occupants.map(s => [s.id, rollNum(s.roll || s.rollNumber)]));
    // Placed promoted-in students close their own gaps first
    // (current order kept, ID untouched), retained follow.
    if (retained.length) placedOthers.forEach((student, idx) => {
      const toRoll = idx + 1;
      finalRoll.set(student.id, toRoll);
      if (rollNum(student.roll || student.rollNumber) !== toRoll) {
        repairs.push({
          studentId: student.id,
          studentName: student.nameBn || student.name,
          classLevel,
          targetAcademicYear: year,
          fromRoll: student.roll || student.rollNumber || undefined,
          toRoll: String(toRoll),
          fromStudentId: student.studentId,
          toStudentId: student.studentId,
          isRetained: false,
        });
      }
    });
    retained.forEach((student, idx) => {
      const toRoll = baseRoll + idx + 1;
      const toStudentId = retainedStudentId({
        student, year, classLevel, toRoll, takenIds, afterSerial,
      }) || undefined;
      const needs = rollNum(student.roll || student.rollNumber) !== toRoll
        || (!!toStudentId && toStudentId !== student.studentId);
      if (!needs) return;
      if (toRoll > 99 || !toStudentId) {
        blocked.push({
          studentId: student.id, studentName: student.nameBn || student.name, classLevel,
          reason: 'রোল/আইডির সিরিয়াল ৯৯ ছাড়িয়ে যাচ্ছে — হাতে দেখতে হবে',
        });
        return;
      }
      takenIds.add(toStudentId);
      finalRoll.set(student.id, toRoll);
      repairs.push({
        studentId: student.id,
        studentName: student.nameBn || student.name,
        classLevel,
        targetAcademicYear: year,
        fromRoll: student.roll || student.rollNumber || undefined,
        toRoll: String(toRoll),
        fromStudentId: student.studentId,
        toStudentId,
        isRetained: true,
      });
    });

    // Whatever duplicate would remain after the retained moves
    // is not auto-changed: name it for a manual decision.
    const finalByRoll = new Map<number, Student[]>();
    for (const s of occupants) {
      const r = finalRoll.get(s.id) || 0;
      if (r) finalByRoll.set(r, [...(finalByRoll.get(r) || []), s]);
    }
    for (const [roll, list] of finalByRoll) {
      if (list.length < 2) continue;
      for (const s of list) {
        if (repairs.some(r => r.studentId === s.id)) continue;
        blocked.push({
          studentId: s.id, studentName: s.nameBn || s.name, classLevel,
          reason: `রোল ${roll} আরেকজনেরও আছে, কে বহাল তা ইতিহাস থেকে নিশ্চিত নয় — হাতে দেখতে হবে`,
        });
      }
    }
  }
  return { repairs, blocked, duplicates };
}

/**
 * Apply the retained roll/ID repair: only roll and ID change —
 * marks, fees, attendance and guardian PIN stay (a blank PIN is
 * pinned to the old ID's last 4 by the ID patch, so the PIN
 * guardians know does not change). Written as a CORRECTION
 * history entry; a second run finds nobody and writes nothing.
 */
export function executeRetainedRollIdRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  targetAcademicYear?: string | null;
  actor: { uid: string; email: string; name?: string };
}): {
  updatedStudents: Student[];
  historyRecord: PromotionHistoryRecord | null;
  repairs: RetainedRollIdRepair[];
  blocked: RetainedRollIdBlocked[];
  duplicates: DuplicateRollGroup[];
} {
  const { repairs, blocked, duplicates } = planRetainedRollIdRepair(params);
  if (!repairs.length) {
    return { updatedStudents: params.students, historyRecord: null, repairs, blocked, duplicates };
  }
  const now = new Date().toISOString();
  const repairById = new Map(repairs.map(r => [r.studentId, r]));
  const updatedStudents = params.students.map(student => {
    const repair = repairById.get(student.id);
    if (!repair) return student;
    const idPatch = repair.toStudentId && repair.toStudentId !== student.studentId
      ? studentIdChangePatch(student, repair.toStudentId, {
          fromYear: repair.targetAcademicYear,
          toYear: repair.targetAcademicYear,
        })
      : {};
    return {
      ...student,
      ...idPatch,
      roll: repair.toRoll,
      rollNumber: repair.toRoll,
      updatedAt: now,
      updatedBy: params.actor.uid,
    };
  });
  const years = [...new Set(repairs.map(r => r.targetAcademicYear))];
  const historyRecord: PromotionHistoryRecord = {
    id: `prom_corr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: now,
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(now)),
    sourceClass: [...new Set(repairs.map(r => r.classLevel))].join(', '),
    targetClass: [...new Set(repairs.map(r => r.classLevel))].join(', '),
    examName: 'বহাল ছাত্রের রোল ও আইডি ঠিক করা (সংশোধন)',
    academicYear: String(Number(years[0]) - 1 || years[0]),
    targetAcademicYear: years[0],
    totalEvaluated: repairs.length,
    totalPromoted: 0,
    totalRetained: 0,
    totalGraduated: 0,
    totalCorrected: repairs.length,
    promotedBy: params.actor.name || params.actor.email || 'Admin',
    promotedByEmail: params.actor.email,
    students: repairs.map(r => ({
      studentId: r.studentId,
      studentName: r.studentName,
      action: 'CORRECTION' as const,
      oldRoll: r.fromRoll,
      newRoll: r.toRoll,
      targetClass: r.classLevel,
      oldStudentId: r.fromStudentId,
      newStudentId: r.toStudentId,
    })),
  };
  return { updatedStudents, historyRecord, repairs, blocked, duplicates };
}

export interface RollSequenceRepair {
  studentId: string;
  studentName: string;
  classLevel: string;
  targetAcademicYear: string;
  fromRoll?: string;
  toRoll: string;
  studentIdPublic?: string;
}

/**
 * Roll-gap repair (Sagor, 31 Dec 2026): Class 2 rolls jumped
 * 12 -> 23 because students brought back from a double
 * promotion left gaps and retained rolls were placed after the
 * highest roll. Rolls in a class run 1,2,3... with no gap.
 * Current order is kept, only the gap closes; the ID never
 * changes (it is fixed for the year, serial gaps are fine).
 * Students with no roll are named for a manual decision.
 */
export function planRollSequenceRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  targetAcademicYear?: string | null;
}): { repairs: RollSequenceRepair[]; blocked: RetainedRollIdBlocked[] } {
  const history = params.promotionHistory || [];
  const year = academicYearLabel(params.targetAcademicYear)
    || history.map(r => academicYearLabel(r.targetAcademicYear)).filter(Boolean).sort().reverse()[0]
    || String(new Date().getFullYear());
  const repairs: RollSequenceRepair[] = [];
  const blocked: RetainedRollIdBlocked[] = [];
  const active = (params.students || []).filter(isActiveStudent);
  const classes = [...new Set(active.map(s => s.classLevel).filter(Boolean))];
  for (const classLevel of classes) {
    const occupants = active.filter(s => normClass(s.classLevel) === normClass(classLevel));
    const withRoll = occupants
      .filter(s => rollNum(s.roll || s.rollNumber) > 0)
      .sort((a, b) => rollNum(a.roll || a.rollNumber) - rollNum(b.roll || b.rollNumber)
        || String(a.nameBn || a.name).localeCompare(String(b.nameBn || b.name)));
    // Only a class whose rolls actually have a gap or a duplicate
    // is touched; a sequential class is left exactly as it is.
    const hasGap = withRoll.some((s, idx) => rollNum(s.roll || s.rollNumber) !== idx + 1);
    if (!hasGap) continue;
    withRoll.forEach((student, idx) => {
      const toRoll = idx + 1;
      if (rollNum(student.roll || student.rollNumber) === toRoll) return;
      repairs.push({
        studentId: student.id,
        studentName: student.nameBn || student.name,
        classLevel,
        targetAcademicYear: year,
        fromRoll: student.roll || student.rollNumber || undefined,
        toRoll: String(toRoll),
        studentIdPublic: student.studentId,
      });
    });
    for (const student of occupants.filter(s => rollNum(s.roll || s.rollNumber) === 0)) {
      blocked.push({
        studentId: student.id, studentName: student.nameBn || student.name, classLevel,
        reason: 'রোল দেওয়া নেই — হাতে রোল বসাতে হবে',
      });
    }
  }
  return { repairs, blocked };
}

export function executeRollSequenceRepair(params: {
  students: Student[];
  promotionHistory?: PromotionHistoryRecord[];
  targetAcademicYear?: string | null;
  actor: { uid: string; email: string; name?: string };
}): {
  updatedStudents: Student[];
  historyRecord: PromotionHistoryRecord | null;
  repairs: RollSequenceRepair[];
  blocked: RetainedRollIdBlocked[];
} {
  const { repairs, blocked } = planRollSequenceRepair(params);
  if (!repairs.length) {
    return { updatedStudents: params.students, historyRecord: null, repairs, blocked };
  }
  const now = new Date().toISOString();
  const repairById = new Map(repairs.map(r => [r.studentId, r]));
  const updatedStudents = params.students.map(student => {
    const repair = repairById.get(student.id);
    if (!repair) return student;
    return {
      ...student,
      roll: repair.toRoll,
      rollNumber: repair.toRoll,
      updatedAt: now,
      updatedBy: params.actor.uid,
    };
  });
  const years = [...new Set(repairs.map(r => r.targetAcademicYear))];
  const historyRecord: PromotionHistoryRecord = {
    id: `prom_corr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: now,
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(now)),
    sourceClass: [...new Set(repairs.map(r => r.classLevel))].join(', '),
    targetClass: [...new Set(repairs.map(r => r.classLevel))].join(', '),
    examName: 'রোলের ফাঁক বন্ধ করা (সংশোধন)',
    academicYear: String(Number(years[0]) - 1 || years[0]),
    targetAcademicYear: years[0],
    totalEvaluated: repairs.length,
    totalPromoted: 0,
    totalRetained: 0,
    totalGraduated: 0,
    totalCorrected: repairs.length,
    promotedBy: params.actor.name || params.actor.email || 'Admin',
    promotedByEmail: params.actor.email,
    students: repairs.map(r => ({
      studentId: r.studentId,
      studentName: r.studentName,
      action: 'CORRECTION' as const,
      oldRoll: r.fromRoll,
      newRoll: r.toRoll,
      targetClass: r.classLevel,
      oldStudentId: r.studentIdPublic,
      newStudentId: r.studentIdPublic,
    })),
  };
  return { updatedStudents, historyRecord, repairs, blocked };
}

/**
 * Determine the next class in the academic hierarchy based on order/level
 */
export function getNextClass(
  currentClassIdentifier: string,
  classes: SchoolClass[]
): { nextClass: SchoolClass | null; isLastClass: boolean; currentClass: SchoolClass | null } {
  if (!classes || classes.length === 0) {
    return { nextClass: null, isLastClass: false, currentClass: null };
  }

  // Sort classes by order ascending (or level if order is identical)
  const sortedClasses = [...classes].sort((a, b) => {
    const orderA = a.order !== undefined ? a.order : (a.level !== undefined ? a.level : 999);
    const orderB = b.order !== undefined ? b.order : (b.level !== undefined ? b.level : 999);
    return orderA - orderB;
  });

  const currentIndex = sortedClasses.findIndex(
    c => c.name === currentClassIdentifier || c.id === currentClassIdentifier || c.displayName === currentClassIdentifier
  );

  if (currentIndex === -1) {
    // If not found, default to first class or null
    return { nextClass: null, isLastClass: false, currentClass: null };
  }

  const currentClass = sortedClasses[currentIndex];
  const isLastClass = currentIndex >= sortedClasses.length - 1;
  const nextClass = isLastClass ? null : sortedClasses[currentIndex + 1];

  return { nextClass, isLastClass, currentClass };
}

/**
 * Compute exam performance and merit ranking for all students in a class
 */
export function computeClassExamPerformance(
  students: Student[],
  examId: string | undefined,
  marks: MarkRecord[],
  subjects: Subject[],
  sourceClassIdentifier: string,
  gradingSystem: GradingSystem[] = DEFAULT_GRADING_SYSTEM
): Record<string, StudentExamPerformance> {
  const result: Record<string, StudentExamPerformance> = {};

  if (!examId || examId === 'none') {
    // Without an exam session, students are ranked by their existing roll numbers
    const sortedByRoll = [...students].sort((a, b) => {
      const rollA = parseInt(a.roll || a.rollNumber || '9999', 10);
      const rollB = parseInt(b.roll || b.rollNumber || '9999', 10);
      return rollA - rollB;
    });

    sortedByRoll.forEach((s, idx) => {
      result[s.id] = {
        studentId: s.id,
        totalObtained: 0,
        totalFullMarks: 0,
        percentage: 0,
        gpa: 0,
        overallGrade: 'N/A',
        isPassed: true,
        failedSubjectCount: 0,
        failedSubjectNames: [],
        isAbsent: false,
        meritRank: idx + 1
      };
    });

    return result;
  }

  // Filter subjects for the source class
  const classSubjects = subjects.filter(
    sub => sub.classLevel === sourceClassIdentifier || 
           (sub as any).classId === sourceClassIdentifier ||
           !sub.classLevel // universal
  );

  // Filter marks for this exam session
  const examMarks = marks.filter(m => m.examId === examId);

  // Evaluate performance for each student
  const evaluations: (StudentExamPerformance & { currentRoll: number })[] = [];

  students.forEach(student => {
    const summary = calculateStudentExamSummary(student.id, examMarks, classSubjects, gradingSystem);

    // Identify names of failed subjects
    const failedSubjectNames: string[] = [];
    Object.entries(summary.subjectResults).forEach(([subId, subRes]) => {
      if (!subRes.isPassed && !subRes.isAbsent) {
        const foundSub = classSubjects.find(s => s.id === subId);
        failedSubjectNames.push(foundSub?.nameBn || foundSub?.name || subId);
      } else if (subRes.isAbsent) {
        const foundSub = classSubjects.find(s => s.id === subId);
        failedSubjectNames.push(`${foundSub?.nameBn || foundSub?.name || subId} (অনুপস্থিত)`);
      }
    });

    const currentRoll = parseInt(student.roll || student.rollNumber || '9999', 10);

    // Raw entry counts: the summary reads a missing record as
    // absent, so eligibility needs to know what was actually
    // recorded (explicit absence vs marks not entered yet).
    const subjectIds = new Set(classSubjects.map(s => s.id));
    const ownRecords = examMarks.filter(m => m.studentId === student.id && subjectIds.has(m.subjectId));
    const explicitAbsentCount = ownRecords.filter(m => m.isAbsent).length;
    const absentSubjectCount = Object.values(summary.subjectResults).filter(r => r.isAbsent).length;

    evaluations.push({
      studentId: student.id,
      totalObtained: summary.totalObtained,
      totalFullMarks: summary.totalFullMarks,
      percentage: summary.overallPercentage,
      gpa: summary.gpa,
      overallGrade: summary.overallGrade,
      isPassed: summary.isPassed,
      failedSubjectCount: summary.failedSubjectCount,
      failedSubjectNames,
      isAbsent: summary.isAllAbsent,
      meritRank: 0,
      absentSubjectCount,
      explicitAbsentCount,
      enteredSubjectCount: ownRecords.length,
      totalSubjectCount: classSubjects.length,
      currentRoll
    });
  });

  // Sort by merit (Sagor 23 Dec): passed first; Play–Class 5 by
  // total, Class 6–10 by GPA; then fewer failed subjects, roll.
  evaluations.sort((a, b) => {
    const merit = compareMeritOrder(
      { totalMarks: a.totalObtained, gpa: a.gpa, isFail: !a.isPassed },
      { totalMarks: b.totalObtained, gpa: b.gpa, isFail: !b.isPassed },
      sourceClassIdentifier,
    );
    if (merit !== 0) return merit;
    if (a.failedSubjectCount !== b.failedSubjectCount) {
      return a.failedSubjectCount - b.failedSubjectCount;
    }
    return a.currentRoll - b.currentRoll;
  });

  // Assign Merit Ranks
  evaluations.forEach((item, index) => {
    result[item.studentId] = {
      studentId: item.studentId,
      totalObtained: item.totalObtained,
      totalFullMarks: item.totalFullMarks,
      percentage: item.percentage,
      gpa: item.gpa,
      overallGrade: item.overallGrade,
      isPassed: item.isPassed,
      failedSubjectCount: item.failedSubjectCount,
      failedSubjectNames: item.failedSubjectNames,
      isAbsent: item.isAbsent,
      meritRank: index + 1,
      absentSubjectCount: item.absentSubjectCount,
      explicitAbsentCount: item.explicitAbsentCount,
      enteredSubjectCount: item.enteredSubjectCount,
      totalSubjectCount: item.totalSubjectCount
    };
  });

  return result;
}

/**
 * Generate initial promotion items for all students in the class
 */
export function buildInitialPromotionItems(
  students: Student[],
  config: PromotionSessionConfig,
  performanceMap: Record<string, StudentExamPerformance>,
  isLastClass: boolean
): StudentPromotionItem[] {
  // Only process active/enrolled students (not former students who already left)
  const candidateStudents = students.filter(s => !s.isFormer && s.status !== 'Former');

  const items: StudentPromotionItem[] = candidateStudents.flatMap(student => {
    const perf = performanceMap[student.id];
    // Eligibility guard (31 Dec 2026): already placed for the
    // target year, or did not sit the exam — not in the list at
    // all, so no rule mode or batch button can move them again.
    const promotionBlock = promotionBlockForStudent(student, {
      targetAcademicYear: config.targetAcademicYear || config.targetAcademicYearId,
      promotionHistory: config.promotionHistory,
      performance: perf,
      examSelected: !!config.examId && config.examId !== 'none',
    }) || undefined;
    if (promotionBlock === 'already_promoted' || promotionBlock === 'did_not_sit') {
      return [];
    }
    let action: PromotionAction = 'PROMOTE';
    let selected = true;

    if (config.ruleMode === 'passed_only') {
      if (perf && !perf.isPassed) {
        action = 'RETAIN';
        selected = false;
      } else {
        action = isLastClass ? 'GRADUATE' : 'PROMOTE';
        selected = true;
      }
    } else if (config.ruleMode === 'all') {
      action = isLastClass ? 'GRADUATE' : 'PROMOTE';
      selected = true;
    } else if (config.ruleMode === 'min_gpa') {
      const minGpa = config.minGpa ?? 1.0;
      const maxFailed = config.maxFailedSubjects ?? 0;
      const gpaPass = perf ? perf.gpa >= minGpa : true;
      const failCountOk = perf ? perf.failedSubjectCount <= maxFailed : true;

      if (gpaPass && failCountOk) {
        action = isLastClass ? 'GRADUATE' : 'PROMOTE';
        selected = true;
      } else {
        action = 'RETAIN';
        selected = false;
      }
    }

    // No marks entered at all: stay listed and flagged, but no
    // rule mode auto-promotes — the principal decides by hand.
    if (promotionBlock === 'no_marks_entered') {
      action = 'SKIP';
      selected = false;
    }

    const currentRoll = student.roll || student.rollNumber || '';

    return [{
      studentId: student.id,
      student,
      sourceClassLevel: config.sourceClassLevel,
      sourceClassId: config.sourceClassId,
      targetClassLevel: config.targetClassLevel,
      targetClassId: config.targetClassId,
      targetAcademicYearId: config.targetAcademicYearId,
      currentRoll,
      newRoll: currentRoll,
      action,
      selected,
      examSummary: perf,
      promotionBlock
    }];
  });

  // Calculate initial roll numbers based on mode. Retained rolls
  // start after the students already placed in this class for the
  // target year (promoted-in / earlier retained), never on top
  // of their rolls.
  const base = retainedBaseRoll(
    students,
    config.sourceClassLevel,
    config.targetAcademicYear || config.targetAcademicYearId,
    config.promotionHistory,
  );
  return recalculateRollNumbers(items, config.rollAssignmentMode, base);
}

/**
 * Re-calculate / allocate new roll numbers for promoted students
 */
export function recalculateRollNumbers(
  items: StudentPromotionItem[],
  mode: RollAssignmentMode,
  retainedBase: number = 0
): StudentPromotionItem[] {
  // Retained students (Sagor, 31 Dec 2026): new roll after the
  // promoted-in students, in old roll / merit order — in every
  // mode except manual, where executeClassPromotion still
  // enforces the same rule before anything is saved.
  const retainedRolls = new Map<string, string>();
  items.filter(i => i.action === 'RETAIN')
    .sort((a, b) => {
      const rankA = a.examSummary?.meritRank ?? 9999;
      const rankB = b.examSummary?.meritRank ?? 9999;
      if (rankA !== rankB) return rankA - rankB;
      return rollNum(a.currentRoll) - rollNum(b.currentRoll);
    })
    .forEach((item, idx) => retainedRolls.set(item.studentId, String(retainedBase + idx + 1)));

  if (mode === 'keep_existing') {
    return items.map(item => ({
      ...item,
      newRoll: item.action === 'RETAIN'
        ? retainedRolls.get(item.studentId) || item.currentRoll || ''
        : item.currentRoll || ''
    }));
  }

  if (mode === 'merit') {
    // Sort promoted students by exam merit rank
    const promotedItems = items.filter(i => i.action === 'PROMOTE');
    const nonPromotedItems = items.filter(i => i.action !== 'PROMOTE');

    const sortedPromoted = [...promotedItems].sort((a, b) => {
      const rankA = a.examSummary?.meritRank ?? 9999;
      const rankB = b.examSummary?.meritRank ?? 9999;
      if (rankA !== rankB) return rankA - rankB;
      const merit = compareMeritScore(
        { totalMarks: a.examSummary?.totalObtained ?? 0, gpa: a.examSummary?.gpa ?? 0 },
        { totalMarks: b.examSummary?.totalObtained ?? 0, gpa: b.examSummary?.gpa ?? 0 },
        a.sourceClassLevel,
      );
      if (merit !== 0) return merit;
      const rollA = parseInt(a.currentRoll || '9999', 10);
      const rollB = parseInt(b.currentRoll || '9999', 10);
      return rollA - rollB;
    });

    const newRollMap: Record<string, string> = {};
    sortedPromoted.forEach((item, index) => {
      newRollMap[item.studentId] = String(index + 1);
    });

    return items.map(item => {
      if (item.action === 'PROMOTE') {
        return {
          ...item,
          newRoll: newRollMap[item.studentId] || item.currentRoll || ''
        };
      }
      if (item.action === 'RETAIN') {
        return {
          ...item,
          newRoll: retainedRolls.get(item.studentId) || item.currentRoll || ''
        };
      }
      return {
        ...item,
        newRoll: item.currentRoll || ''
      };
    });
  }

  // 'manual' keeps whatever newRoll is already set
  return items;
}

/**
 * Apply bulk promotion to student collection and return updated students & history record
 */
export function executeClassPromotion(
  allStudents: Student[],
  promotionItems: StudentPromotionItem[],
  sessionConfig: {
    sourceClass: string;
    targetClass: string;
    examId?: string;
    examName?: string;
    academicYear: string;
    targetAcademicYear: string;
    actor: { uid: string; email: string; name?: string };
    promotionHistory?: PromotionHistoryRecord[];
  }
): {
  updatedStudents: Student[];
  historyRecord: PromotionHistoryRecord;
  stats: { totalPromoted: number; totalRetained: number; totalGraduated: number; totalSkipped: number };
  idWarnings: string[];
  skippedWarnings: string[];
} {
  const now = new Date().toISOString();
  const today = now.split('T')[0];
  const itemsMap = new Map<string, StudentPromotionItem>();
  promotionItems.forEach(item => itemsMap.set(item.studentId, item));

  let totalPromoted = 0;
  let totalRetained = 0;
  let totalGraduated = 0;
  let totalSkipped = 0;

  const historyStudents: PromotionHistoryRecord['students'] = [];
  const idWarnings: string[] = [];
  const skippedWarnings: string[] = [];

  // Student ID rule (Sagor, 30 Dec 2026): promotion re-assigns the
  // public ID as year+class+roll for the target academic year.
  // Every ID ever carried (live + previous + history) is taken, so
  // a re-assigned ID can never collide with or reuse an old one.
  // When no safe ID exists the old ID stays and a warning is
  // recorded — a wrong/duplicate ID is never minted.
  const takenIds = new Set(collectTakenStudentIds(allStudents));
  const reassignStudentId = (
    student: Student,
    targetClassLevel: string,
    newRoll: string | undefined,
  ): Partial<Student> => {
    const oldId = String(student.studentId || '').trim();
    const desired = buildStudentId(sessionConfig.targetAcademicYear, targetClassLevel, newRoll || student.roll || student.rollNumber);
    if (!desired) {
      idWarnings.push(`${student.nameBn || student.name}: নতুন আইডি বানানো যায়নি (শ্রেণি/রোল ঠিক নেই বা রোল ৯৯-এর বেশি) — পুরোনো আইডি ${oldId || '—'} রাখা হয়েছে।`);
      return {};
    }
    if (desired === oldId) return {};
    let newId = desired;
    if (takenIds.has(desired)) {
      // Duplicate roll (or the ID is another student's old ID):
      // next free serial in the same year+class, never a duplicate.
      newId = nextAdmissionStudentId({
        academicYear: sessionConfig.targetAcademicYear,
        classLevel: targetClassLevel,
        roll: newRoll,
        takenIds: [...takenIds],
      }) || '';
      if (!newId) {
        idWarnings.push(`${student.nameBn || student.name}: আইডি ${desired} অন্য কারো — ফাঁকা সিরিয়াল নেই, পুরোনো আইডি ${oldId || '—'} রাখা হয়েছে।`);
        return {};
      }
      idWarnings.push(`${student.nameBn || student.name}: রোল অনুযায়ী আইডি ${desired} অন্য কারো ছিল — পরের ফাঁকা সিরিয়াল ${newId} দেওয়া হয়েছে।`);
    }
    takenIds.add(newId);
    return studentIdChangePatch(student, newId, {
      fromYear: sessionConfig.academicYear,
      toYear: sessionConfig.targetAcademicYear,
    });
  };

  // Retained roll/ID rule, enforced here (Sagor, 31 Dec 2026):
  // final rolls are decided before anything is written, so no
  // class can end up with two students on one roll or one ID.
  // Promoted-in keep their merit rolls; retained students in this
  // run take rolls after the students already placed in the
  // source class; retained students already placed in the target
  // class shift after the promoted-in rolls. ID patches are
  // minted in that same order: promoted, retained, shifted.
  const targetYear = academicYearLabel(sessionConfig.targetAcademicYear);
  const placements = placementRows(sessionConfig.promotionHistory || [], targetYear);
  const studentById = new Map(allStudents.map(s => [s.id, s]));
  const effectiveItems = promotionItems.filter(item => {
    const student = studentById.get(item.studentId);
    if (!student || !['PROMOTE', 'RETAIN', 'GRADUATE'].includes(item.action)) return false;
    if (item.promotionBlock === 'no_marks_entered') return true;
    const block = promotionBlockForStudent(student, {
      targetAcademicYear: sessionConfig.targetAcademicYear,
      promotionHistory: sessionConfig.promotionHistory,
      performance: item.examSummary,
      examSelected: !!sessionConfig.examId && sessionConfig.examId !== 'none',
    });
    return block !== 'already_promoted' && block !== 'did_not_sit';
  });
  const finalRoll = new Map<string, string>();
  const idPatchById = new Map<string, Partial<Student>>();
  const byMeritThenRoll = (a: StudentPromotionItem, b: StudentPromotionItem) => {
    const rankA = a.examSummary?.meritRank ?? 9999;
    const rankB = b.examSummary?.meritRank ?? 9999;
    if (rankA !== rankB) return rankA - rankB;
    return rollNum(a.currentRoll) - rollNum(b.currentRoll);
  };
  const promotedItems = effectiveItems.filter(i => i.action === 'PROMOTE');
  const retainedItems = effectiveItems.filter(i => i.action === 'RETAIN').sort(byMeritThenRoll);
  const effectiveIds = new Set(effectiveItems.map(i => i.studentId));
  const isRetainedOccupant = (s: Student, classLevel: string) => {
    const p = placements.get(s.id);
    return p?.row.action === 'RETAIN' && normClass(p.row.targetClass) === normClass(classLevel);
  };
  const placedOccupants = (classLevel: string) => allStudents.filter(s =>
    isActiveStudent(s) && normClass(s.classLevel) === normClass(classLevel)
    && !effectiveIds.has(s.id) && placedForYear(s, targetYear, sessionConfig.promotionHistory || []));

  // Rolls run 1,2,3... with no gap (Sagor, 31 Dec 2026):
  // placed occupants close their gaps in current order (ID
  // untouched), promoted-in follow by merit, retained last.
  // Counting students, never jumping after the highest roll.
  const shifted: Student[] = [];
  const shiftedChangeId = new Set<string>();
  const assignSequential = (occupants: Student[], start: number, changeId = false): number => {
    const sorted = [...occupants].sort((a, b) =>
      rollNum(a.roll || a.rollNumber) - rollNum(b.roll || b.rollNumber));
    sorted.forEach((student, idx) => {
      const toRoll = start + idx + 1;
      finalRoll.set(student.id, String(toRoll));
      if (rollNum(student.roll || student.rollNumber) !== toRoll) {
        shifted.push(student);
        if (changeId) shiftedChangeId.add(student.id);
      }
    });
    return start + sorted.length;
  };
  const targetOthers = placedOccupants(sessionConfig.targetClass)
    .filter(s => !isRetainedOccupant(s, sessionConfig.targetClass));
  const targetRetainedAll = placedOccupants(sessionConfig.targetClass)
    .filter(s => isRetainedOccupant(s, sessionConfig.targetClass));
  let targetCursor = (targetOthers.length || targetRetainedAll.length)
    ? assignSequential(targetOthers, 0)
    : 0;
  const promotedByWanted = [...promotedItems].sort((a, b) =>
    (rollNum(a.newRoll) || rollNum(a.currentRoll)) - (rollNum(b.newRoll) || rollNum(b.currentRoll)));
  if (!targetOthers.length && !targetRetainedAll.length) {
    // Empty target class: merit rolls stand as given (a settled-
    // only batch keeps its merit rolls; gaps close when the rest
    // are decided). A duplicate wanted roll bumps to the next
    // free roll with a warning, never a duplicate.
    const taken = new Set<number>();
    for (const item of promotedByWanted) {
      let roll = rollNum(item.newRoll) || rollNum(item.currentRoll) || 1;
      const wanted = roll;
      while (taken.has(roll)) roll++;
      if (roll !== wanted) {
        const student = studentById.get(item.studentId)!;
        idWarnings.push(`${student.nameBn || student.name}: রোল ${wanted} এই শ্রেণিতে আরেকজনের ছিল — রোল ${roll} দেওয়া হয়েছে।`);
      }
      taken.add(roll);
      finalRoll.set(item.studentId, String(roll));
      targetCursor = Math.max(targetCursor, roll);
    }
  } else {
    for (const item of promotedByWanted) {
      targetCursor++;
      finalRoll.set(item.studentId, String(targetCursor));
    }
  }
  targetCursor = assignSequential(targetRetainedAll, targetCursor, true);

  // Retained in the source class: placed occupants close gaps,
  // retained follow sequentially — a manual roll never leaves
  // a gap behind it.
  const retainedClasses = [...new Set(retainedItems.map(i =>
    normClass(studentById.get(i.studentId)!.classLevel)))];
  for (const key of retainedClasses) {
    const occupants = placedOccupants(studentById.get(
      retainedItems.find(i => normClass(studentById.get(i.studentId)!.classLevel) === key)!.studentId)!.classLevel);
    const classRetained = retainedItems.filter(i =>
      normClass(studentById.get(i.studentId)!.classLevel) === key);
    if (!occupants.length) {
      for (const item of classRetained) {
        finalRoll.set(item.studentId,
          String(rollNum(item.newRoll) || rollNum(item.currentRoll) || 1));
      }
      continue;
    }
    let cursor = assignSequential(occupants, 0);
    for (const item of classRetained) {
      cursor++;
      finalRoll.set(item.studentId, String(cursor));
    }
  }

  for (const item of promotedItems) {
    const student = studentById.get(item.studentId)!;
    idPatchById.set(item.studentId,
      reassignStudentId(student, item.targetClassLevel, finalRoll.get(item.studentId)));
  }
  for (const item of retainedItems) {
    const student = studentById.get(item.studentId)!;
    idPatchById.set(item.studentId,
      reassignStudentId(student, student.classLevel, finalRoll.get(item.studentId)));
  }
  const afterSerial = Math.max(0,
    ...promotedItems.map(i => idSerial(
      idPatchById.get(i.studentId)?.studentId || studentById.get(i.studentId)?.studentId,
      targetYear, sessionConfig.targetClass)),
    ...targetOthers.map(s => idSerial(s.studentId, targetYear, sessionConfig.targetClass)));
  for (const student of shifted) {
    if (!shiftedChangeId.has(student.id)) {
      idPatchById.set(student.id, {});
      continue;
    }
    const toRoll = rollNum(finalRoll.get(student.id));
    const newId = retainedStudentId({
      student, year: targetYear, classLevel: student.classLevel,
      toRoll, takenIds, afterSerial,
    });
    if (newId && newId !== student.studentId) {
      takenIds.add(newId);
      idPatchById.set(student.id, studentIdChangePatch(student, newId, {
        fromYear: targetYear, toYear: targetYear,
      }));
    } else {
      idPatchById.set(student.id, {});
    }
  }
  const shiftedIds = new Set(shifted.map(s => s.id));

  const updatedStudents = allStudents.map(student => {
    const promotion = itemsMap.get(student.id);
    if (!promotion) {
      // Retained earlier, now shifted after the promoted-in
      // students: only roll and ID move, written as CORRECTION.
      if (shiftedIds.has(student.id)) {
        const idPatch = idPatchById.get(student.id) || {};
        historyStudents.push({
          studentId: student.id,
          studentName: student.name,
          studentNameBn: student.nameBn,
          action: 'CORRECTION',
          oldRoll: student.roll || student.rollNumber,
          newRoll: finalRoll.get(student.id),
          targetClass: student.classLevel,
          oldStudentId: student.studentId,
          newStudentId: idPatch.studentId || student.studentId,
        });
        return {
          ...student,
          ...idPatch,
          roll: finalRoll.get(student.id) || student.roll,
          rollNumber: finalRoll.get(student.id) || student.rollNumber,
          updatedAt: now,
          updatedBy: sessionConfig.actor.uid,
        };
      }
      return student;
    }

    const { action, newRoll, targetClassLevel, targetClassId, targetSectionId, targetAcademicYearId, examSummary } = promotion;

    // Eligibility guard, enforced here too so no stale screen or
    // batch button can move a student twice in one target year,
    // or promote a student who did not sit the exam. A manual
    // decision on a no-marks-entered student still goes through.
    if (action === 'PROMOTE' || action === 'RETAIN' || action === 'GRADUATE') {
      const block = promotion.promotionBlock === 'no_marks_entered'
        ? null
        : promotionBlockForStudent(student, {
            targetAcademicYear: sessionConfig.targetAcademicYear,
            promotionHistory: sessionConfig.promotionHistory,
            performance: examSummary,
            examSelected: !!sessionConfig.examId && sessionConfig.examId !== 'none',
          });
      if (block === 'already_promoted' || block === 'did_not_sit') {
        totalSkipped++;
        skippedWarnings.push(block === 'already_promoted'
          ? `${student.nameBn || student.name}: ${sessionConfig.targetAcademicYear} শিক্ষাবর্ষে ইতিমধ্যে প্রমোশন পেয়েছে — আবার প্রমোশন দেওয়া হয়নি।`
          : `${student.nameBn || student.name}: পরীক্ষা দেয়নি (৩-এর বেশি বিষয়ে অনুপস্থিত) — প্রমোশন দেওয়া হয়নি।`);
        return student;
      }
    }

    if (action === 'PROMOTE') {
      totalPromoted++;
      const roll = finalRoll.get(student.id) || newRoll;
      const idPatch = idPatchById.get(student.id) || reassignStudentId(student, targetClassLevel, roll);
      historyStudents.push({
        studentId: student.id,
        studentName: student.name,
        studentNameBn: student.nameBn,
        action: 'PROMOTE',
        oldRoll: student.roll || student.rollNumber,
        newRoll: roll || student.roll,
        gpa: examSummary?.gpa,
        grade: examSummary?.overallGrade,
        totalMarks: examSummary?.totalObtained,
        meritRank: examSummary?.meritRank,
        targetClass: targetClassLevel,
        oldStudentId: student.studentId,
        newStudentId: idPatch.studentId || student.studentId
      });

      return {
        ...student,
        ...idPatch,
        classLevel: targetClassLevel,
        classId: targetClassId || targetClassLevel,
        sectionId: targetSectionId !== undefined ? targetSectionId : student.sectionId,
        roll: roll || student.roll,
        rollNumber: roll || student.rollNumber,
        academicYearId: targetAcademicYearId || student.academicYearId,
        status: 'Active' as const,
        isFormer: false,
        updatedAt: now,
        updatedBy: sessionConfig.actor.uid
      };
    }

    if (action === 'RETAIN') {
      totalRetained++;
      // Retained = same class, new academic year: roll and ID
      // come after the promoted-in students (finalRoll above).
      const roll = finalRoll.get(student.id) || newRoll;
      const idPatch = idPatchById.get(student.id) || reassignStudentId(student, student.classLevel, roll);
      historyStudents.push({
        studentId: student.id,
        studentName: student.name,
        studentNameBn: student.nameBn,
        action: 'RETAIN',
        oldRoll: student.roll || student.rollNumber,
        newRoll: roll || student.roll,
        gpa: examSummary?.gpa,
        grade: examSummary?.overallGrade,
        totalMarks: examSummary?.totalObtained,
        meritRank: examSummary?.meritRank,
        targetClass: student.classLevel,
        oldStudentId: student.studentId,
        newStudentId: idPatch.studentId || student.studentId
      });

      return {
        ...student,
        ...idPatch,
        roll: roll || student.roll,
        rollNumber: roll || student.rollNumber,
        academicYearId: targetAcademicYearId || student.academicYearId,
        updatedAt: now,
        updatedBy: sessionConfig.actor.uid
      };
    }

    if (action === 'GRADUATE') {
      totalGraduated++;
      historyStudents.push({
        studentId: student.id,
        studentName: student.name,
        studentNameBn: student.nameBn,
        action: 'GRADUATE',
        oldRoll: student.roll || student.rollNumber,
        newRoll: undefined,
        gpa: examSummary?.gpa,
        grade: examSummary?.overallGrade,
        totalMarks: examSummary?.totalObtained,
        meritRank: examSummary?.meritRank,
        targetClass: 'Graduated / সমাপনী সম্পন্ন'
      });

      return {
        ...student,
        status: 'Former' as const,
        isFormer: true,
        leavingDate: today,
        leavingReason: 'Graduated / সমাপনী পরীক্ষা উত্তীর্ণ',
        updatedAt: now,
        updatedBy: sessionConfig.actor.uid
      };
    }

    // SKIP
    totalSkipped++;
    return student;
  });

  const historyRecord: PromotionHistoryRecord = {
    id: `prom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: now,
    date: today,
    sourceClass: sessionConfig.sourceClass,
    targetClass: sessionConfig.targetClass,
    examId: sessionConfig.examId,
    examName: sessionConfig.examName,
    academicYear: sessionConfig.academicYear,
    targetAcademicYear: sessionConfig.targetAcademicYear,
    totalEvaluated: promotionItems.length,
    totalPromoted,
    totalRetained,
    totalGraduated,
    totalCorrected: shifted.length || undefined,
    promotedBy: sessionConfig.actor.name || sessionConfig.actor.email || 'Admin',
    promotedByEmail: sessionConfig.actor.email,
    students: historyStudents,
    idWarnings: idWarnings.length ? idWarnings : undefined,
    skippedWarnings: skippedWarnings.length ? skippedWarnings : undefined
  };

  return {
    updatedStudents,
    historyRecord,
    stats: { totalPromoted, totalRetained, totalGraduated, totalSkipped },
    idWarnings,
    skippedWarnings
  };
}

/**
 * Record a class promotion audit event in the platform log
 */
export async function recordPromotionAuditEvent(params: {
  historyRecord: PromotionHistoryRecord;
  actor: { uid: string; email: string; role?: string };
  institutionId?: string;
}) {
  try {
    await logAuditEvent({
      action: 'STUDENTS_BULK_PROMOTED' as any,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      actorRole: params.actor.role || 'admin',
      institutionId: params.institutionId || CANONICAL_PRIMARY_INSTITUTION_ID,
      targetType: 'academic_promotion' as any,
      targetId: params.historyRecord.id,
      targetName: `${params.historyRecord.sourceClass} ➔ ${params.historyRecord.targetClass}`,
      metadata: {
        sourceClass: params.historyRecord.sourceClass,
        targetClass: params.historyRecord.targetClass,
        examName: params.historyRecord.examName,
        totalPromoted: params.historyRecord.totalPromoted,
        totalRetained: params.historyRecord.totalRetained,
        totalGraduated: params.historyRecord.totalGraduated,
        date: params.historyRecord.date
      }
    });
  } catch (err) {
    console.warn('[PromotionService] Audit event log error:', err);
  }
}
