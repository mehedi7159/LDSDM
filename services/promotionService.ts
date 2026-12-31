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
}

export interface DoublePromotionRepairBlocked {
  studentId: string;
  studentName: string;
  targetAcademicYear: string;
  reason: string;
}

const normClass = (v?: string | null) => (v || '').trim().toLowerCase();
// Rolls compare as numbers: '01', '1' and '১' are the same roll.
// A format difference must not re-flag a student already back.
const normRoll = (v?: string | null) => {
  const digits = (v || '').replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '');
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

  // Calculate initial roll numbers based on mode
  return recalculateRollNumbers(items, config.rollAssignmentMode);
}

/**
 * Re-calculate / allocate new roll numbers for promoted students
 */
export function recalculateRollNumbers(
  items: StudentPromotionItem[],
  mode: RollAssignmentMode
): StudentPromotionItem[] {
  if (mode === 'keep_existing') {
    return items.map(item => ({
      ...item,
      newRoll: item.currentRoll || ''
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
    const oldId = (student.studentId || '').trim();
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

  const updatedStudents = allStudents.map(student => {
    const promotion = itemsMap.get(student.id);
    if (!promotion) {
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
      const idPatch = reassignStudentId(student, targetClassLevel, newRoll);
      historyStudents.push({
        studentId: student.id,
        studentName: student.name,
        studentNameBn: student.nameBn,
        action: 'PROMOTE',
        oldRoll: student.roll || student.rollNumber,
        newRoll: newRoll || student.roll,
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
        roll: newRoll || student.roll,
        rollNumber: newRoll || student.rollNumber,
        academicYearId: targetAcademicYearId || student.academicYearId,
        status: 'Active' as const,
        isFormer: false,
        updatedAt: now,
        updatedBy: sessionConfig.actor.uid
      };
    }

    if (action === 'RETAIN') {
      totalRetained++;
      // Retained = same class, new academic year: the ID still
      // moves to the new year (ID is fixed per year, not forever).
      const idPatch = reassignStudentId(student, student.classLevel, newRoll);
      historyStudents.push({
        studentId: student.id,
        studentName: student.name,
        studentNameBn: student.nameBn,
        action: 'RETAIN',
        oldRoll: student.roll || student.rollNumber,
        newRoll: newRoll || student.roll,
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
        roll: newRoll || student.roll,
        rollNumber: newRoll || student.rollNumber,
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
