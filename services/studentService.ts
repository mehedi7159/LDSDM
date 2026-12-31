/**
 * Student Domain Service & Repository Layer
 * 
 * PHASE 2 — STUDENT MANAGEMENT FOUNDATION
 * Provides normalized business logic, filtering, immutable payload construction,
 * audit trail recording, and safe read-compatibility.
 * 
 * STRICT DIRECTIVES:
 * - NO production collection switch or dual-writing in this phase.
 * - Legacy source (`institution/main_store`) remains 100% active.
 * - Student ID is stable, canonical, and immutable.
 */

import type { Student, StudentFilterOptions, StudentLifecycleStatus } from '../types/student';
import { matchesStudentId, studentIdHistoryOf } from './studentIdRule';
import { validateStudent } from './studentValidation';
import { showSecondName } from './displayNames';
import { logAuditEvent } from './auditLog';

export const CANONICAL_PRIMARY_INSTITUTION_ID = 'inst_madrasah_primary';

/**
 * Future Tenant Subcollection Definition:
 * Path: institutions/{institutionId}/students/{studentId}
 * 
 * DIRECTIVE: Prepared as non-activated foundation.
 * Production reads and writes remain on existing repositories.
 */
export const TENANT_STUDENTS_SUBCOLLECTION = 'students';
export function getTenantStudentsCollectionPath(institutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID): string {
  return `institutions/${institutionId}/${TENANT_STUDENTS_SUBCOLLECTION}`;
}

/**
 * Generate a cryptographically secure, stable student ID
 */
export function generateStudentId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).substring(2, 9);
  return `std_${ts}_${rnd}`;
}

/**
 * Next free studentId for a preferred one: the preferred ID passes
 * through when free, otherwise the next free number up (2026174 ->
 * 2026175 -> ...). Only resolves the ID of the student being created —
 * never rewrites an existing student's ID.
 *
 * Fix (17–19 Nov 2026 audits): `trashedStudentIds` counts the bin too
 * (Fix #15 pattern for teacher codes). A trashed student restores with
 * its original ID, so an ID held in the bin is still taken — a new
 * enrolment that reused it (2026175 went to a real student on 19 Nov)
 * would collide on restore. Only a permanent delete frees the ID.
 */
export function resolveUniqueStudentId(
  preferred: string,
  existingStudentIds: Array<string | undefined>,
  trashedStudentIds: Array<string | undefined> = []
): string {
  // RC audit 2026-11-13: a Bengali-digit ID ('2026১০১') must never be
  // stored as-is — it renders mixed-script and never collides with its
  // ASCII twin. Normalize both sides once, here, so every mint path
  // (StudentManager auto-ID, admission, create builder) mints ASCII.
  const asciiPreferred = toAsciiDigits(preferred);
  const taken = new Set([...existingStudentIds, ...trashedStudentIds].filter(Boolean).map(id => toAsciiDigits(String(id))));
  if (!taken.has(asciiPreferred)) return asciiPreferred;
  if (/^\d+$/.test(asciiPreferred)) {
    let next = Number(asciiPreferred) + 1;
    while (taken.has(String(next))) next++;
    return String(next);
  }
  let suffix = 2;
  while (taken.has(`${asciiPreferred}-${suffix}`)) suffix++;
  return `${asciiPreferred}-${suffix}`;
}

/**
 * Normalize any student object (legacy or new) to the standard Student model.
 * Guarantees stable ID, consistent status, and backward compatibility.
 */
export function normalizeStudent(
  raw: any, 
  defaultInstitutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID
): Student {
  const isFormer = raw.isFormer === true || raw.status === 'Former' || raw.status === 'archived';
  const rawStatus = raw.status || (isFormer ? 'Former' : 'Active');

  let normalizedStatus: StudentLifecycleStatus = 'Active';
  if (rawStatus === 'Former' || rawStatus === 'archived' || isFormer) {
    normalizedStatus = 'Former';
  } else if (rawStatus === 'Inactive' || rawStatus === 'inactive') {
    normalizedStatus = 'Inactive';
  } else if (rawStatus === 'transferred') {
    normalizedStatus = 'transferred';
  } else if (rawStatus === 'graduated') {
    normalizedStatus = 'graduated';
  } else if (rawStatus === 'dropped') {
    normalizedStatus = 'dropped';
  } else {
    normalizedStatus = 'Active';
  }

  // Preserve stable ID
  const stableId = raw.id || raw.studentId || generateStudentId();

  return {
    id: String(stableId),
    institutionId: raw.institutionId || defaultInstitutionId,
    studentId: raw.studentId ? String(raw.studentId) : undefined,
    previousStudentId: raw.previousStudentId ? String(raw.previousStudentId) : undefined,
    idHistory: Array.isArray(raw.idHistory) ? raw.idHistory.map(String) : undefined,
    idYearHistory: Array.isArray(raw.idYearHistory)
      ? raw.idYearHistory
          .filter((e: any) => e && e.studentId && e.academicYear)
          .map((e: any) => ({ studentId: String(e.studentId), academicYear: String(e.academicYear) }))
      : undefined,
    guardianPin: raw.guardianPin ? String(raw.guardianPin) : undefined,
    studentCode: raw.studentCode || raw.studentId || undefined,
    admissionNumber: raw.admissionNumber || undefined,
    name: String(raw.name || '').trim(),
    nameBn: raw.nameBn ? String(raw.nameBn).trim() : undefined,
    nameEn: raw.nameEn ? String(raw.nameEn).trim() : undefined,
    gender: raw.gender || undefined,
    dateOfBirth: raw.dateOfBirth || undefined,
    bloodGroup: raw.bloodGroup || undefined,
    religion: raw.religion || undefined,
    classId: raw.classId || raw.classLevel || undefined,
    classLevel: String(raw.classLevel || raw.classId || '').trim(),
    sectionId: raw.sectionId || undefined,
    roll: raw.roll ? String(raw.roll).trim() : undefined,
    rollNumber: raw.rollNumber ? String(raw.rollNumber).trim() : (raw.roll ? String(raw.roll).trim() : undefined),
    academicYearId: raw.academicYearId || undefined,
    admissionDate: raw.admissionDate || undefined,
    group: raw.group || '',
    fatherName: raw.fatherName || undefined,
    fatherNameBn: raw.fatherNameBn || undefined,
    motherName: raw.motherName || undefined,
    motherNameBn: raw.motherNameBn || undefined,
    guardianName: raw.guardianName || raw.fatherName || undefined,
    guardianPhone: raw.guardianPhone || undefined,
    guardianEmail: raw.guardianEmail || undefined,
    address: raw.address || undefined,
    photoUrl: raw.photoUrl || undefined,
    status: normalizedStatus,
    isFormer,
    leavingDate: raw.leavingDate || undefined,
    leavingReason: raw.leavingReason || undefined,
    metadata: raw.metadata || {},
    createdAt: raw.createdAt || undefined,
    createdBy: raw.createdBy || undefined,
    updatedAt: raw.updatedAt || undefined,
    updatedBy: raw.updatedBy || undefined
  };
}

/**
 * Hydration-time lifecycle default (25 Oct 2026 follow-up).
 *
 * Problem: legacy/imported cloud student records carry NO `status` field
 * at all, but the teacher home filters `status === 'Active'` — so every
 * such student was excluded and teacher homes showed "0 students" even
 * though the class had students (Class 9: 27 in cloud, 0 shown).
 *
 * This fills ONLY the missing pieces at hydration time: a missing/empty
 * status becomes 'Active', a missing isFormer becomes false. Existing
 * values are kept byte-identical — an explicit 'Former' (or isFormer
 * true) still excludes the student, and 'Inactive'/other statuses are
 * untouched. Stored records are never rewritten by this; it only shapes
 * the in-memory (and localStorage-cache) copy that views filter on.
 * Deliberately NOT normalizeStudent: that rebuilds the whole object
 * (ids, classId, metadata, ...), which hydration must not do.
 */
export function hydrateStudentLifecycle(s: any): any {
  return {
    ...s,
    status: s.status ? s.status : 'Active',
    isFormer: s.isFormer ?? false,
  };
}

/**
 * Filter and search students with multi-criteria support
 */
export function filterStudents(
  students: Student[], 
  options: StudentFilterOptions = {}
): Student[] {
  let list = students;

  // 1. Status Filter
  if (options.status && options.status !== 'all') {
    if (options.status === 'Active' || options.status === 'active') {
      list = list.filter(s => !s.isFormer && (s.status === 'Active' || s.status === 'active'));
    } else if (options.status === 'Inactive' || options.status === 'inactive') {
      list = list.filter(s => !s.isFormer && (s.status === 'Inactive' || s.status === 'inactive'));
    } else if (options.status === 'Former' || options.status === 'archived') {
      list = list.filter(s => s.isFormer || s.status === 'Former' || s.status === 'archived');
    } else {
      list = list.filter(s => s.status === options.status);
    }
  }

  // 2. Class Filter (Matches either classLevel or classId)
  if (options.classLevel && options.classLevel !== 'All') {
    list = list.filter(s => s.classLevel === options.classLevel || s.classId === options.classLevel);
  }
  if (options.classId && options.classId !== 'All') {
    list = list.filter(s => s.classId === options.classId || s.classLevel === options.classId);
  }

  // 3. Section Filter
  if (options.sectionId && options.sectionId !== 'All') {
    list = list.filter(s => s.sectionId === options.sectionId);
  }

  // 4. Academic Year Filter
  if (options.academicYearId && options.academicYearId !== 'All') {
    list = list.filter(s => s.academicYearId === options.academicYearId);
  }

  // 5. Search Term (Student name, Bengali name, studentId, roll, admission number, guardian)
  if (options.searchTerm && options.searchTerm.trim().length > 0) {
    const q = options.searchTerm.trim().toLowerCase();
    list = list.filter(s => {
      const name = String(s.name || '').toLowerCase();
      const nameBn = (s.nameBn || '');
      const studentId = String(s.studentId || '').toLowerCase();
      // Previous IDs stay searchable after a promotion re-assigns
      // the ID (30 Dec 2026 rule) — office slips still carry them.
      const previousIds = studentIdHistoryOf(s).join(' ').toLowerCase();
      const studentCode = String(s.studentCode || '').toLowerCase();
      const admissionNumber = String(s.admissionNumber || '').toLowerCase();
      const roll = String(s.roll || s.rollNumber || '').toLowerCase();
      const father = String(s.fatherName || '').toLowerCase();
      const guardian = String(s.guardianName || '').toLowerCase();
      const phone = String(s.guardianPhone || '').toLowerCase();

      return (
        name.includes(q) ||
        nameBn.includes(q) ||
        studentId.includes(q) ||
        previousIds.includes(q) ||
        studentCode.includes(q) ||
        admissionNumber.includes(q) ||
        roll.includes(q) ||
        father.includes(q) ||
        guardian.includes(q) ||
        phone.includes(q)
      );
    });
  }

  return list;
}

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';

/**
 * Bengali digits → ASCII ('১' → '1'); every other character is kept.
 * Number('১') is NaN, so any numeric use of a roll/id must pass
 * through here first. (Same helper as fix/master-admission-roll —
 * the two branches add it independently; keep one copy at merge.)
 */
export function toAsciiDigits(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[০-৯]/g, d => String(BENGALI_DIGITS.indexOf(d)));
}

/**
 * Retrieve a student by immutable ID or external studentId
 */
export function findStudentById(students: Student[], id: string): Student | undefined {
  if (!id) return undefined;
  return students.find(s => s.id === id || matchesStudentId(s, id));
}

/**
 * Next free roll in a class: max numeric roll + 1, ASCII digits.
 * Bengali-digit rolls count at their numeric value ('১' = 1), so a
 * class whose only rolls are '১' starts the next enrolment at 2;
 * non-numeric rolls are ignored. Matches on classLevel or the legacy
 * `class` field.
 */
export function nextFreeRoll(students: Student[], classLevel: string): string {
  const rolls = (students || [])
    .filter(s => s.classLevel === classLevel || (s as any).class === classLevel)
    .map(s => Number(toAsciiDigits(s.roll ?? s.rollNumber ?? '')))
    .filter(n => Number.isFinite(n) && n > 0);
  return String((rolls.length ? Math.max(...rolls) : 0) + 1);
}

/**
 * Firestore rejects explicit `undefined` field values in setDoc
 * ('Unsupported field value: undefined') — the ENTIRE field write throws.
 * Form payloads carry explicit undefined keys (e.g. roll/rollNumber when
 * the roll input is empty, feeFundSource when no fund source is set), and
 * the builders spread them into the record, so every record that reaches
 * a writer is stripped here. ONLY `undefined` is removed — '', 0, false
 * and null are all valid Firestore values and are kept exactly as-is.
 * Shallow (top-level keys only): student records carry no nested
 * undefined-valued objects on any diagnosed save path.
 */
function stripUndefinedValues<T extends object>(record: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

/**
 * Construct an immutable payload for creating a new student
 */
export function buildCreateStudentPayload(
  input: Omit<Student, 'id'>,
  institutionId: string = CANONICAL_PRIMARY_INSTITUTION_ID,
  actor?: { uid: string; email: string },
  existingStudentIds: Array<string | undefined> = [],
  trashedStudentIds: Array<string | undefined> = []
): { student: Student; error?: string } {
  // Validate required fields
  const validation = validateStudent(input, { isNewRegistration: true });
  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid student data';
    return { student: null as any, error: firstErr };
  }

  const now = new Date().toISOString();
  const stableId = generateStudentId();
  const isFormer = input.status === 'Former' || input.status === 'archived' || !!input.isFormer;
  const status: StudentLifecycleStatus = isFormer ? 'Former' : (input.status || 'Active');

  // Master audit F11: rolls are stored ASCII — a Bengali-digit roll
  // breaks sorting/searching and mints mixed-script auto-IDs.
  // Every save path funnels through this builder, so admission and
  // portal adds are covered too.
  const normalizedRoll = input.roll != null && input.roll !== '' ? toAsciiDigits(input.roll) : undefined;
  const normalizedRollNumber =
    input.rollNumber != null && input.rollNumber !== '' ? toAsciiDigits(input.rollNumber) : normalizedRoll;

  // Roll 0 is not a roll (rolls start at 1): Bengali '০' typed in the form
  // normalizes to ASCII '0' — store it as missing, never as '0'.
  const cleanRoll = normalizedRoll && Number(normalizedRoll) !== 0 ? normalizedRoll : undefined;
  const cleanRollNumber = normalizedRollNumber && Number(normalizedRollNumber) !== 0 ? normalizedRollNumber : undefined;
  // Name doubling: never store a redundant nameBn — when it is the same
  // name after normalizing, views fall back to `name` anyway (stored
  // students without nameBn already render fine). A genuinely different
  // nameBn (English name + Bangla nameBn) is still stored.
  const storedNameBn = showSecondName(input.name, input.nameBn) ? String(input.nameBn || '').trim() : undefined;

  const student: Student = stripUndefinedValues({
    ...input,
    nameBn: storedNameBn,
    // Save-time guard: a requested studentId that is already taken
    // resolves to the next free one, so a duplicate can never be saved
    // even if a caller passes one in directly.
    studentId: input.studentId ? resolveUniqueStudentId(String(input.studentId), existingStudentIds, trashedStudentIds) : input.studentId,
    id: stableId,
    institutionId: input.institutionId || institutionId,
    status,
    isFormer,
    roll: cleanRoll,
    rollNumber: cleanRollNumber || cleanRoll,
    createdAt: now,
    createdBy: actor?.uid || 'system',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  });

  return { student };
}

/**
 * Construct an immutable payload for updating an existing student
 * Strictly preserves the student's stable primary ID.
 */
export function buildUpdateStudentPayload(
  existing: Student,
  updates: Partial<Student>,
  actor?: { uid: string; email: string }
): { student: Student; error?: string } {
  const merged: Student = {
    ...existing,
    ...updates,
    id: existing.id // ID IMMUTABILITY GUARANTEE
  };

  const validation = validateStudent(merged);
  if (!validation.isValid) {
    const firstErr = Object.values(validation.errors)[0] || 'Invalid update data';
    return { student: existing, error: firstErr };
  }

  const now = new Date().toISOString();
  const isFormer = merged.status === 'Former' || merged.status === 'archived' || !!merged.isFormer;

  // Master audit F11: rolls are stored ASCII (see create builder).
  if (merged.roll != null && merged.roll !== '') merged.roll = toAsciiDigits(merged.roll);
  if (merged.rollNumber != null && merged.rollNumber !== '') merged.rollNumber = toAsciiDigits(merged.rollNumber);

  // Roll 0 is not a roll (see create builder): a zero roll becomes missing.
  if (merged.roll != null && merged.roll !== '' && Number(merged.roll) === 0) merged.roll = undefined;
  if (merged.rollNumber != null && merged.rollNumber !== '' && Number(merged.rollNumber) === 0) merged.rollNumber = undefined;

  const student: Student = stripUndefinedValues({
    ...merged,
    id: existing.id,
    // Name doubling (see create builder): drop a redundant nameBn.
    nameBn: showSecondName(merged.name, merged.nameBn) ? String(merged.nameBn || '').trim() : undefined,
    isFormer,
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  });

  return { student };
}

/**
 * Construct an immutable payload for archiving a student (without permanent deletion)
 */
export function buildArchiveStudentPayload(
  existing: Student,
  reason?: string,
  actor?: { uid: string; email: string }
): Student {
  const now = new Date().toISOString();
  const today = now.split('T')[0];

  return {
    ...existing,
    status: 'Former',
    isFormer: true,
    leavingDate: existing.leavingDate || today,
    leavingReason: reason || existing.leavingReason || 'Archived from institution active registry',
    updatedAt: now,
    updatedBy: actor?.uid || 'system'
  };
}

/**
 * Record a student lifecycle action to the platform audit log
 */
export async function recordStudentAuditEvent(params: {
  action: 'STUDENT_CREATED' | 'STUDENT_UPDATED' | 'STUDENT_ARCHIVED';
  student: Student;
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
      institutionId: params.institutionId || params.student.institutionId || CANONICAL_PRIMARY_INSTITUTION_ID,
      targetType: 'student',
      targetId: params.student.id,
      targetName: params.student.name,
      before: params.before || null,
      after: {
        id: params.student.id,
        studentId: params.student.studentId,
        name: params.student.name,
        classLevel: params.student.classLevel,
        status: params.student.status
      },
      metadata: {
        roll: params.student.roll || params.student.rollNumber,
        admissionNumber: params.student.admissionNumber
      }
    });
  } catch (err) {
    console.warn('[StudentService] Audit event record warning:', err);
  }
}
