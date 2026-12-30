/**
 * Student ID rule — Sagor's final decision, 30 Dec 2026 (voice).
 *
 * ID is 6 digits: academic year (last 2) + class (2) + roll (2).
 * Play = 00, Class 1 = 01 … Class 10 = 10. Example: 2027, Class 1,
 * roll 5 -> 270105.
 *
 * - Promotion re-assigns existing students' IDs from the promoted
 *   class and new roll (see executeClassPromotion).
 * - The ID is then fixed for that academic year: a later roll change
 *   never changes the ID (no code path re-mints on edit).
 * - New admission continues after the last serial already used in
 *   that year+class (270110 -> 270111). Gaps are never reused and a
 *   previous/trashed ID is never re-issued, so an old ID always
 *   points at one student only.
 * - When no safe ID exists (roll > 99, unknown class, serial past
 *   99) these helpers return null — callers keep the old ID / fall
 *   back to a unique legacy ID and warn; a wrong or duplicate ID is
 *   never minted.
 */
import { canonicalClassName } from './classNames';
import type { Student } from '../types/student';

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const ascii = (v: unknown): string =>
  String(v ?? '').replace(/[০-৯]/g, d => String(BENGALI_DIGITS.indexOf(d)));

/** Class code for the ID: Play 00, Class 1 01 … Class 10 10, else null. */
export function classCodeForStudentId(classLevel?: string | null): string | null {
  const name = ascii(canonicalClassName(String(classLevel ?? ''))).toLowerCase().replace(/[\s_-]+/g, ' ').trim();
  if (name === 'play' || name === 'play group' || name === 'শিশু') return '00';
  const m = name.match(/^(?:class )?(\d{1,2})$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 10 ? String(n).padStart(2, '0') : null;
}

/** Last 2 digits of the academic year in a label/date/number, else null. */
export function academicYearCode(input?: string | number | null): string | null {
  const m = ascii(input).match(/(?:19|20)\d{2}/);
  return m ? m[0].slice(-2) : null;
}

/**
 * The ID for one student in one academic year, or null when it
 * cannot be built safely (unknown class, missing/zero roll, roll
 * over 99, unparsable year).
 */
export function buildStudentId(
  academicYear: string | number | null | undefined,
  classLevel: string | null | undefined,
  roll: string | number | null | undefined,
): string | null {
  const yy = academicYearCode(academicYear);
  const cc = classCodeForStudentId(classLevel);
  const rollText = ascii(roll).trim();
  if (!yy || !cc || !/^\d+$/.test(rollText)) return null;
  const n = Number(rollText);
  if (n < 1 || n > 99) return null;
  return `${yy}${cc}${String(n).padStart(2, '0')}`;
}

/** Every ID one student has ever carried (current first). */
export function studentIdHistoryOf(student: Partial<Student> | null | undefined): string[] {
  if (!student) return [];
  const ids = [student.studentId, student.previousStudentId, ...(student.idHistory || [])]
    .map(id => ascii(id).trim())
    .filter(Boolean);
  return [...new Set(ids)];
}

/**
 * All IDs that must never be issued again: current, previous and
 * historical IDs of live students, plus the same for trashed
 * students (a trashed student restores with its ID).
 */
export function collectTakenStudentIds(
  students: Array<Partial<Student>> = [],
  trashedStudentData: Array<Partial<Student> | null | undefined> = [],
): string[] {
  const taken = new Set<string>();
  for (const s of [...(students || []), ...(trashedStudentData || [])]) {
    for (const id of studentIdHistoryOf(s)) taken.add(id);
  }
  return [...taken];
}

/** True when the query is the student's current or any previous ID. */
export function matchesStudentId(student: Partial<Student> | null | undefined, query: string): boolean {
  const q = ascii(query).trim().toLowerCase();
  if (!q) return false;
  return studentIdHistoryOf(student).some(id => id.toLowerCase() === q);
}

/**
 * ID for a new admission: after the last serial used in this
 * year+class, and never below the roll the student was given
 * (an empty class with roll 5 starts at …05). Gaps below the last
 * serial stay empty. Null when the serial would pass 99 or the
 * class/year cannot be read.
 */
export function nextAdmissionStudentId(params: {
  academicYear: string | number | null | undefined;
  classLevel: string | null | undefined;
  roll?: string | number | null;
  takenIds?: Array<string | undefined>;
}): string | null {
  const yy = academicYearCode(params.academicYear);
  const cc = classCodeForStudentId(params.classLevel);
  if (!yy || !cc) return null;
  const prefix = `${yy}${cc}`;
  const taken = new Set((params.takenIds || []).filter(Boolean).map(id => ascii(id).trim()));
  let lastSerial = 0;
  for (const id of taken) {
    const m = id.match(new RegExp(`^${prefix}(\\d{2})$`));
    if (m) lastSerial = Math.max(lastSerial, Number(m[1]));
  }
  const rollText = ascii(params.roll).trim();
  const rollSerial = /^\d+$/.test(rollText) ? Number(rollText) : 0;
  let serial = Math.max(lastSerial + 1, rollSerial);
  while (serial <= 99 && taken.has(`${prefix}${String(serial).padStart(2, '0')}`)) serial++;
  if (serial < 1 || serial > 99) return null;
  return `${prefix}${String(serial).padStart(2, '0')}`;
}

/**
 * Record patch for changing one student's public ID: the old ID is
 * kept as previousStudentId + idHistory (searchable, never
 * re-issued), studentCode points at it when it was not a distinct
 * code (StudentProfileView already accepts studentCode as a lookup
 * key, so the old ID keeps working there without touching the
 * protected portal files), and a blank guardian PIN is pinned to
 * the old ID's last 4 so the PIN guardians know does not change.
 * A custom PIN is untouched.
 */
export function studentIdChangePatch(student: Partial<Student>, newId: string): Partial<Student> {
  const oldId = ascii(student.studentId).trim();
  if (!newId || newId === oldId) return {};
  const history = studentIdHistoryOf(student).filter(id => id !== newId);
  return {
    studentId: newId,
    previousStudentId: oldId || student.previousStudentId,
    idHistory: history.length ? history : undefined,
    studentCode: !student.studentCode || student.studentCode === oldId
      ? (oldId || student.studentCode)
      : student.studentCode,
    guardianPin: student.guardianPin || (oldId.length >= 4 ? oldId.slice(-4) : student.guardianPin),
  };
}

/**
 * Academic-year label for minting admission IDs: the current
 * academic year's name/start, else the school profile year, else
 * the calendar year. Never a hardcoded year.
 */
export function currentAcademicYearLabel(
  academicYears: Array<{ name?: string; startDate?: string; isCurrent?: boolean; status?: string }> = [],
  schoolProfile?: { academicYear?: string } | null,
): string {
  const current = (academicYears || []).find(y => y.isCurrent || y.status === 'ACTIVE');
  return current?.name || current?.startDate || schoolProfile?.academicYear || String(new Date().getFullYear());
}
