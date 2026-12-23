/**
 * Production Exam & Marks Service Layer
 * Multi-tenant safe, RBAC-guarded, and DataScope-aware operations.
 * Works for BOTH School and Madrasah.
 */

import {
  Exam,
  ExamSubjectAssignment,
  MarkRecord,
  Subject,
  ClassSubjectAssignment,
  SchoolClass,
  Section,
  AcademicYear
} from '../types';
import { AuthorizationContext } from '../types/rbac';
import { checkPermission } from './authorization';
import {
  validateExam,
  validateExamSubjectAssignment,
  validateMarkRecord,
  validateExamFinalization
} from './examValidation';
import { calculateSubjectGrade, calculateSubjectGradePoint } from './gradingEngine';
import { logAuditEvent } from './auditLog';

export const CANONICAL_PRIMARY_INSTITUTION_ID = 'inst_madrasah_primary';

/**
 * ID Generators (Always prefixed and stable)
 */
export function generateExamId(): string {
  const ts = Date.now().toString(36);
  const rnd = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').substring(0, 8)
    : Math.random().toString(36).substring(2, 9);
  return `ex_${ts}_${rnd}`;
}

export function generateExamSubjectId(): string {
  const ts = Date.now().toString(36);
  const rnd = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').substring(0, 8)
    : Math.random().toString(36).substring(2, 9);
  return `exs_${ts}_${rnd}`;
}

export function generateMarkId(): string {
  const ts = Date.now().toString(36);
  const rnd = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').substring(0, 8)
    : Math.random().toString(36).substring(2, 9);
  return `mrk_${ts}_${rnd}`;
}

// -------------------------------------------------------------
// EXAM BUILDERS & ACTIONS
// -------------------------------------------------------------

export function buildCreateExamPayload(
  input: Omit<Exam, 'id'>,
  institutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID,
  actor?: { uid: string; email: string },
  existingExams: Exam[] = [],
  academicYears: AcademicYear[] = [],
  classes: SchoolClass[] = []
): { exam: Exam | null; error?: string } {
  const validation = validateExam(input, existingExams, academicYears, classes);
  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid exam data';
    return { exam: null, error: firstErr };
  }

  const now = new Date().toISOString();
  const stableId = generateExamId();

  const exam: Exam = {
    ...input,
    id: stableId,
    institutionId: input.institutionId || institutionId,
    name: input.name.trim(),
    nameBn: input.nameBn ? input.nameBn.trim() : undefined,
    academicYear: input.academicYear.trim(),
    academicYearId: input.academicYearId || input.academicYear.trim(),
    category: input.category || 'Term',
    status: input.status || 'SCHEDULED',
    createdAt: now,
    createdBy: actor?.uid || 'system',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };

  return { exam };
}

export function buildUpdateExamPayload(
  existing: Exam,
  updates: Partial<Exam>,
  actor?: { uid: string; email: string },
  existingExams: Exam[] = [],
  academicYears: AcademicYear[] = [],
  classes: SchoolClass[] = []
): { exam: Exam; error?: string } {
  const merged: Exam = {
    ...existing,
    ...updates,
    id: existing.id // ID IMMUTABILITY GUARANTEE
  };

  const validation = validateExam(merged, existingExams, academicYears, classes, existing.id);
  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid exam update';
    return { exam: existing, error: firstErr };
  }

  const now = new Date().toISOString();

  const exam: Exam = {
    ...merged,
    id: existing.id,
    name: merged.name.trim(),
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };

  return { exam };
}

export function buildArchiveExamPayload(
  existing: Exam,
  actor?: { uid: string; email: string }
): Exam {
  const now = new Date().toISOString();
  return {
    ...existing,
    status: 'ARCHIVED',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };
}

export function buildFinalizeExamPayload(
  existing: Exam,
  actor?: { uid: string; email: string }
): Exam {
  const now = new Date().toISOString();
  return {
    ...existing,
    status: 'FINALIZED',
    finalizedAt: now,
    finalizedBy: actor?.uid || actor?.email || 'admin',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };
}

// -------------------------------------------------------------
// EXAM SUBJECT ASSIGNMENT BUILDERS
// -------------------------------------------------------------

/**
 * পরীক্ষায় বিষয় বসানোর সময় কোন উপাদানের নম্বর যাবে (12 Dec 2026)।
 * শুধু চালু (hasCQ/hasMCQ/hasPractical) উপাদানই যায়। বন্ধ উপাদানের
 * ঘরে ফরমের ডিফল্ট (CQ 70 / MCQ 30 / ব্যবহারিক 25) জমা থাকে — সেটা
 * কপি করলে ৫০ নম্বরের বিষয়ে cqFullMarks=70 হয়ে "Invalid CQ full
 * marks" আসত, আর যোগফলও মিলত না (70+30+25=125)।
 */
export function examSubjectComponentMarks(subject: Subject): {
  cqFullMarks?: number;
  cqPassMarks?: number;
  mcqFullMarks?: number;
  mcqPassMarks?: number;
  practicalFullMarks?: number;
  practicalPassMarks?: number;
} {
  return {
    ...(subject.hasCQ
      ? { cqFullMarks: subject.cqMarks, cqPassMarks: subject.cqPassMarks }
      : {}),
    ...(subject.hasMCQ
      ? { mcqFullMarks: subject.mcqMarks, mcqPassMarks: subject.mcqPassMarks }
      : {}),
    ...(subject.hasPractical
      ? {
          practicalFullMarks: subject.practicalMarks,
          practicalPassMarks: subject.practicalPassMarks,
        }
      : {}),
  };
}

/**
 * পরীক্ষায় নির্ধারিত বিষয়ের আসল তালিকা (13 Dec 2026)।
 * দুটো তালিকা চলছে: পুরোনো subject.examIds (মার্ক/রেজাল্ট এটা দিয়েই
 * হয়েছে) আর নতুন examSubjectAssignments (বিষয় সিডিউল)। সাময়িক
 * পরীক্ষাগুলো নতুন তালিকায় ওঠেনি বলে কার্ডে ০ দেখাচ্ছিল, অথচ
 * রেজাল্ট ঠিক আছে। দুটো মিলিয়ে গুনলেই আসল সংখ্যা। কোনো ডাটা
 * লেখা হয় না — add-all চাপলে আগের মতোই নতুন তালিকায় ওঠে।
 *
 * মুছে-যাওয়া বিষয় গোনা হয় না (14 Dec 2026): বিষয় trash-এ গেলে
 * তালিকা থেকে সরে যায়, কিন্তু assignment থেকে যায় — সেটা গুনলে
 * বার্ষিক পরীক্ষায় ১০৬-এর জায়গায় ১০৯ দেখাত। assignment মোছা হয়
 * না, তাই বিষয় restore করলেই সংখ্যা আবার ফিরে আসে।
 */
export function scheduledExamSubjectIds(
  examId: string,
  assignments: ExamSubjectAssignment[],
  subjects: Subject[],
): Set<string> {
  const liveIds = new Set(
    subjects.filter(sub => sub.status !== 'INACTIVE').map(sub => sub.id),
  );
  const ids = new Set<string>();
  for (const es of assignments) {
    if (es.examId === examId && es.status === 'ACTIVE' && liveIds.has(es.subjectId)) {
      ids.add(es.subjectId);
    }
  }
  for (const sub of subjects) {
    if (sub.status !== 'INACTIVE' && sub.examIds?.includes(examId)) ids.add(sub.id);
  }
  return ids;
}

export function buildCreateExamSubjectPayload(
  input: Omit<ExamSubjectAssignment, 'id'>,
  institutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID,
  actor?: { uid: string; email: string },
  existingAssignments: ExamSubjectAssignment[] = [],
  exams: Exam[] = [],
  subjects: Subject[] = [],
  classes: SchoolClass[] = [],
  sections: Section[] = [],
  academicYears: AcademicYear[] = [],
  classSubjectAssignments: ClassSubjectAssignment[] = []
): { assignment: ExamSubjectAssignment | null; error?: string } {
  const validation = validateExamSubjectAssignment(
    input,
    existingAssignments,
    exams,
    subjects,
    classes,
    sections,
    academicYears,
    classSubjectAssignments
  );

  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid exam subject assignment';
    return { assignment: null, error: firstErr };
  }

  const now = new Date().toISOString();
  const stableId = generateExamSubjectId();

  const assignment: ExamSubjectAssignment = {
    ...input,
    id: stableId,
    institutionId: input.institutionId || institutionId,
    status: input.status || 'ACTIVE',
    createdAt: now,
    createdBy: actor?.uid || 'system',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };

  return { assignment };
}

export function buildArchiveExamSubjectPayload(
  existing: ExamSubjectAssignment,
  actor?: { uid: string; email: string }
): ExamSubjectAssignment {
  const now = new Date().toISOString();
  return {
    ...existing,
    status: 'INACTIVE',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };
}

// -------------------------------------------------------------
// MARK RECORD BUILDERS & BATCH ENTRY
// -------------------------------------------------------------

/**
 * One effective subject for marks work. The subject record is the
 * source of truth for full/pass/component marks (21 Dec 2026: Sagor
 * raised মাসয়ালা 50→100 in the subject list, but entry still read
 * the schedule-time copy in the assignment and refused marks over
 * 50). The assignment is only a copy made at schedule time and has
 * no editor of its own, so it fills gaps the subject leaves blank —
 * never overrides it. MarksEntry and buildUpsertMarkPayload must
 * both read this, or they validate against different limits.
 */
export function resolveEffectiveSubject(
  subject?: Subject,
  examSubject?: ExamSubjectAssignment
): Subject | undefined {
  if (!subject) return undefined;
  if (!examSubject) return subject;
  return {
    ...subject,
    fullMarks: subject.fullMarks ?? examSubject.fullMarks,
    passMarks: subject.passMarks ?? examSubject.passMarks,
    cqMarks: subject.cqMarks ?? examSubject.cqFullMarks,
    cqPassMarks: subject.cqPassMarks ?? examSubject.cqPassMarks,
    mcqMarks: subject.mcqMarks ?? examSubject.mcqFullMarks,
    mcqPassMarks: subject.mcqPassMarks ?? examSubject.mcqPassMarks,
    practicalMarks: subject.practicalMarks ?? examSubject.practicalFullMarks,
    practicalPassMarks: subject.practicalPassMarks ?? examSubject.practicalPassMarks
  };
}

export function buildUpsertMarkPayload(
  input: (Omit<Partial<MarkRecord>, 'id'> & { studentId: string; subjectId: string; examId: string; id?: string }) | (Omit<MarkRecord, 'id'> & { id?: string }),
  existingMark?: MarkRecord,
  subject?: Subject,
  examSubject?: ExamSubjectAssignment,
  exam?: Exam,
  actor?: { uid: string; email: string },
  institutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID
): { mark: MarkRecord | null; error?: string } {
  const validation = validateMarkRecord(input, subject, examSubject, exam);
  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid mark record';
    return { mark: null, error: firstErr };
  }

  const now = new Date().toISOString();
  const stableId = existingMark?.id || input.id || generateMarkId();
  // Subject record first (see resolveEffectiveSubject): the assignment
  // is a schedule-time copy that goes stale when the subject is edited.
  const fullMarks = subject?.fullMarks ?? examSubject?.fullMarks ?? input.total ?? input.fullMarks ?? 100;
  const passMarks = subject?.passMarks ?? examSubject?.passMarks ?? input.passMarks ?? 33;
  // Cleared (entry cut back to blank): a tombstone, not a zero — the
  // record stays for cloud delta/duplicate rewrite but counts as
  // not-entered everywhere (visibleMarks filters it out of state).
  const isCleared = input.status === 'CLEARED';
  const isAbsent = !isCleared && !!input.isAbsent;

  // Calculate total obtained accurately
  let obtained = 0;
  if (!isAbsent && !isCleared) {
    if (input.obtainedCQ !== undefined || input.obtainedMCQ !== undefined || input.obtainedPractical !== undefined) {
      obtained = (Number(input.obtainedCQ) || 0) + (Number(input.obtainedMCQ) || 0) + (Number(input.obtainedPractical) || 0);
    } else {
      obtained = Number(input.obtained) || 0;
    }
  }

  const grade = isCleared ? undefined : calculateSubjectGrade(obtained, fullMarks, undefined, isAbsent, passMarks);
  const gradePoint = isCleared ? undefined : calculateSubjectGradePoint(obtained, fullMarks, undefined, isAbsent, passMarks);

  const mark: MarkRecord = {
    ...existingMark,
    ...input,
    id: stableId,
    institutionId: input.institutionId || existingMark?.institutionId || institutionId,
    obtained,
    obtainedCQ: input.obtainedCQ !== undefined && !isAbsent && !isCleared ? Number(input.obtainedCQ) : undefined,
    obtainedMCQ: input.obtainedMCQ !== undefined && !isAbsent && !isCleared ? Number(input.obtainedMCQ) : undefined,
    obtainedPractical: input.obtainedPractical !== undefined && !isAbsent && !isCleared ? Number(input.obtainedPractical) : undefined,
    total: fullMarks,
    fullMarks,
    passMarks,
    isAbsent,
    absentReason: isAbsent ? input.absentReason : undefined,
    grade,
    gradePoint,
    // Re-entry over a cleared tombstone is a fresh submission.
    status: input.status || (existingMark?.status === 'CLEARED' ? 'SUBMITTED' : existingMark?.status) || 'SUBMITTED',
    enteredBy: existingMark?.enteredBy || actor?.uid || 'system',
    updatedBy: actor?.uid || 'system',
    createdAt: existingMark?.createdAt || now,
    updatedAt: now
  };

  return { mark };
}

/** Entry cut back to blank: tombstone record, counts as not-entered. */
export function isClearedMark(m?: MarkRecord | null): boolean {
  return m?.status === 'CLEARED';
}

/** Marks state/results see only real entries; cleared tombstones stay
 *  in the cloud list (baseline/delta) but never in app state. */
export function visibleMarks(marks: MarkRecord[]): MarkRecord[] {
  return (marks || []).filter(m => !isClearedMark(m));
}

/**
 * The newest record for one student+subject+exam. Duplicate records
 * (same triple, different id — e.g. first entry saved from two
 * devices before either synced) can both live in the cloud; entry
 * screens must show the latest correction, not whichever copy the
 * snapshot order puts first (23 Dec 2026: Class 8 ICT/English 2nd
 * corrections kept "reverting" to the older copy).
 */
/** One pass over all marks -> latest record per student for one
 * subject+exam. Entry screens used latestMarkFor per student per
 * render: ~4,182 marks x 30 students x 3 counts per keystroke
 * made phone typing hang (24 Dec 2026). Same rules as
 * latestMarkFor: cleared skipped, latest updatedAt wins. */
export function latestMarksByStudent(
  marks: MarkRecord[],
  subjectId: string,
  examId: string
): Map<string, MarkRecord> {
  const byStudent = new Map<string, MarkRecord>();
  for (const m of marks || []) {
    if (isClearedMark(m)) continue;
    if (m.subjectId !== subjectId || m.examId !== examId) continue;
    const best = byStudent.get(m.studentId);
    if (!best || String(m.updatedAt || '') >= String(best.updatedAt || '')) byStudent.set(m.studentId, m);
  }
  return byStudent;
}

export function latestMarkFor(
  marks: MarkRecord[],
  studentId: string,
  subjectId: string,
  examId: string
): MarkRecord | undefined {
  let best: MarkRecord | undefined;
  for (const m of marks || []) {
    if (isClearedMark(m)) continue;
    if (m.studentId !== studentId || m.subjectId !== subjectId || m.examId !== examId) continue;
    if (!best || String(m.updatedAt || '') >= String(best.updatedAt || '')) best = m;
  }
  return best;
}

/**
 * Merge built marks into the existing list. Every existing record
 * with the same student+subject+exam is replaced by a copy of the
 * built mark under ITS OWN id, so the cloud delta rewrites every
 * duplicate copy — no stale copy survives in the cloud to resurrect
 * on the next snapshot. Nothing is deleted. A triple with no
 * existing record is appended.
 */
export function applyBuiltMarks(existing: MarkRecord[], built: MarkRecord[]): MarkRecord[] {
  let list = [...(existing || [])];
  for (const mark of built || []) {
    let replaced = false;
    list = list.map(m => {
      if (m.studentId === mark.studentId && m.subjectId === mark.subjectId && m.examId === mark.examId) {
        replaced = true;
        return { ...mark, id: m.id };
      }
      return m;
    });
    if (!replaced) list.push(mark);
  }
  return list;
}

// -------------------------------------------------------------
// TEACHER DATASCOPE & AUTHORIZATION VERIFICATION
// -------------------------------------------------------------

/**
 * Checks if a teacher or user is authorized to view or edit marks for a specific class/subject.
 * Enforces Level 2 (RBAC) and Level 3 (DataScope) boundary checks.
 */
export function verifyTeacherMarkAccess(
  authContext: AuthorizationContext | null,
  permission: 'marks.view' | 'marks.create' | 'marks.edit' | 'marks.correct' = 'marks.edit',
  scope: { classId: string; subjectId: string }
): { allowed: boolean; reason?: string } {
  if (!authContext) {
    return { allowed: false, reason: 'Authentication required' };
  }

  // Super Admin has universal platform authority
  if (authContext.isSuperAdmin || authContext.isInstitutionAdmin) {
    return { allowed: true };
  }

  // Permission check
  const hasPerm = checkPermission(authContext, permission, scope);
  if (!hasPerm) {
    return { 
      allowed: false, 
      reason: `Unauthorized: Missing permission '${permission}' or class/subject outside assigned scope.` 
    };
  }

  return { allowed: true };
}

// -------------------------------------------------------------
// AUDIT LOGGING HELPERS
// -------------------------------------------------------------

export async function recordExamAuditEvent(params: {
  action: 'EXAM_CREATED' | 'EXAM_UPDATED' | 'EXAM_ARCHIVED' | 'EXAM_FINALIZED';
  exam: Exam;
  actor: { uid: string; email: string; role?: string };
  institutionId?: string;
  before?: Record<string, any> | null;
}) {
  try {
    await logAuditEvent({
      action: params.action,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      actorRole: params.actor.role || 'admin',
      institutionId: params.institutionId || params.exam.institutionId || CANONICAL_PRIMARY_INSTITUTION_ID,
      targetType: 'exam',
      targetId: params.exam.id,
      targetName: params.exam.name,
      before: params.before || null,
      after: {
        id: params.exam.id,
        name: params.exam.name,
        academicYear: params.exam.academicYear,
        status: params.exam.status
      }
    });
  } catch (err) {
    console.warn('[ExamService] Audit record notice:', err);
  }
}

export async function recordExamSubjectAuditEvent(params: {
  action: 'EXAM_SUBJECT_ASSIGNED' | 'EXAM_SUBJECT_UPDATED' | 'EXAM_SUBJECT_ARCHIVED';
  assignment: ExamSubjectAssignment;
  actor: { uid: string; email: string; role?: string };
  institutionId?: string;
  before?: Record<string, any> | null;
}) {
  try {
    await logAuditEvent({
      action: params.action,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      actorRole: params.actor.role || 'admin',
      institutionId: params.institutionId || params.assignment.institutionId || CANONICAL_PRIMARY_INSTITUTION_ID,
      targetType: 'exam_subject',
      targetId: params.assignment.id,
      targetName: `Exam ${params.assignment.examId} -> Subject ${params.assignment.subjectId}`,
      before: params.before || null,
      after: {
        id: params.assignment.id,
        examId: params.assignment.examId,
        subjectId: params.assignment.subjectId,
        classId: params.assignment.classId,
        status: params.assignment.status
      }
    });
  } catch (err) {
    console.warn('[ExamService] Audit record notice:', err);
  }
}

export async function recordMarksAuditEvent(params: {
  action: 'MARKS_CREATED' | 'MARKS_UPDATED' | 'MARKS_SUBMITTED' | 'MARKS_LOCKED' | 'MARKS_FINALIZED' | 'MARKS_CORRECTED';
  examId: string;
  classId?: string;
  subjectId?: string;
  count: number;
  actor: { uid: string; email: string; role?: string };
  institutionId?: string;
  before?: Record<string, any> | null;
}) {
  try {
    await logAuditEvent({
      action: params.action,
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      actorRole: params.actor.role || 'teacher',
      institutionId: params.institutionId || CANONICAL_PRIMARY_INSTITUTION_ID,
      targetType: 'mark',
      targetId: `${params.examId}_${params.subjectId || 'bulk'}`,
      targetName: `Marks update: ${params.count} records (Exam: ${params.examId})`,
      before: params.before || null,
      after: {
        examId: params.examId,
        subjectId: params.subjectId,
        classId: params.classId,
        recordsUpdated: params.count
      }
    });
  } catch (err) {
    console.warn('[ExamService] Audit record notice:', err);
  }
}
