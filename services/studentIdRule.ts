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
 * The other student who already owns this ID (current or any
 * previous ID), or undefined. The student being edited is
 * excluded by record id, so keeping your own ID while editing
 * is never a duplicate (Sagor, 31 Dec 2026).
 */
export function findStudentIdOwner<T extends Partial<Student>>(
  students: T[] = [],
  query: string,
  excludeRecordId?: string | null,
): T | undefined {
  return (students || []).find(s => s.id !== (excludeRecordId || '') && matchesStudentId(s, query));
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
export function studentIdChangePatch(
  student: Partial<Student>,
  newId: string,
  years?: { fromYear?: string | number | null; toYear?: string | number | null },
): Partial<Student> {
  const oldId = ascii(student.studentId).trim();
  if (!newId || newId === oldId) return {};
  const history = studentIdHistoryOf(student).filter(id => id !== newId);
  // Year-tagged history (Sagor, 30 Dec 2026 night): the old ID
  // stays tied to its academic year and the new ID to its year, so
  // year+ID result lookup can tell them apart forever.
  const entries = [...(student.idYearHistory || [])];
  const pushEntry = (id: string, year?: string | number | null) => {
    const y = academicYearLabel(year) || inferIdAcademicYear(id);
    if (id && y && !entries.some(e => e.studentId === id && e.academicYear === y)) {
      entries.push({ studentId: id, academicYear: y });
    }
  };
  if (oldId) pushEntry(oldId, years?.fromYear);
  pushEntry(newId, years?.toYear);
  return {
    studentId: newId,
    previousStudentId: oldId || student.previousStudentId,
    idHistory: history.length ? history : undefined,
    idYearHistory: entries.length ? entries : student.idYearHistory,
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

/**
 * Year-scoped result lookup (Sagor, 30 Dec 2026 night): select the
 * academic year first, then enter the ID the student carried in
 * THAT year. The match is always the (academic year, ID) pair —
 * the same ID in another year may be another student, so an old
 * ID must never surface a different year's result.
 */

/** Full 4-digit academic year from a label/date/number, else null. */
export function academicYearLabel(input?: string | number | null): string | null {
  const m = ascii(input).match(/(?:19|20)\d{2}/);
  return m ? m[0] : null;
}

/**
 * The academic year an ID shape belongs to, for records written
 * before idYearHistory existed: legacy 2026xxx -> 2026, the
 * 6-digit year+class+roll ID -> 20YY. Anything else: null (the
 * year is unknown, so a year-scoped lookup must not guess).
 */
export function inferIdAcademicYear(id?: string | null): string | null {
  const text = ascii(id).trim();
  const legacy = text.match(/^((?:19|20)\d{2})\d{3}$/);
  if (legacy) return legacy[1];
  const six = text.match(/^(\d{2})\d{4}$/);
  if (six) return `20${six[1]}`;
  return null;
}

/** Every (ID, academic year) pair one student has carried, oldest first. */
export function studentIdYearEntries(
  student: Partial<Student> | null | undefined,
): Array<{ studentId: string; academicYear: string }> {
  if (!student) return [];
  const entries: Array<{ studentId: string; academicYear: string }> = [];
  const push = (id?: string | null, year?: string | null) => {
    const studentId = ascii(id).trim();
    const academicYear = academicYearLabel(year) || inferIdAcademicYear(studentId);
    if (!studentId || !academicYear) return;
    if (!entries.some(e => e.studentId === studentId && e.academicYear === academicYear)) {
      entries.push({ studentId, academicYear });
    }
  };
  for (const e of student.idYearHistory || []) push(e?.studentId, e?.academicYear);
  for (const id of [...(student.idHistory || []), student.previousStudentId]) push(id);
  push(student.studentId);
  return entries.sort((a, b) => a.academicYear.localeCompare(b.academicYear));
}

/** The ID the student carried in one academic year, else null. */
export function studentIdForYear(
  student: Partial<Student> | null | undefined,
  academicYear: string | number | null | undefined,
): string | null {
  const year = academicYearLabel(academicYear);
  if (!year) return null;
  return studentIdYearEntries(student).find(e => e.academicYear === year)?.studentId || null;
}

/**
 * Find a student by (academic year, ID). With a year selected the
 * pair must match exactly — an ID from another year finds nobody.
 * With no year, only the current ID matches, exactly as the
 * public search behaved before year selection existed.
 */
export function findStudentByYearId<T extends Partial<Student>>(
  students: T[] = [],
  academicYear: string | number | null | undefined,
  queryId: string,
): T | null {
  const q = ascii(queryId).trim().toLowerCase();
  if (!q) return null;
  const year = academicYearLabel(academicYear);
  if (!year) {
    return (students || []).find(s => ascii(s.studentId).trim().toLowerCase() === q) || null;
  }
  return (students || []).find(s =>
    studentIdYearEntries(s).some(
      e => e.academicYear === year && e.studentId.toLowerCase() === q,
    ),
  ) || null;
}

/** Academic years offered in the result-search dropdown, newest first. */
export function collectResultSearchYears(params: {
  exams?: Array<{ academicYear?: string | number | null }>;
  students?: Array<Partial<Student>>;
  academicYears?: Array<{ name?: string; startDate?: string }>;
  schoolYear?: string | number | null;
}): string[] {
  const years = new Set<string>();
  const add = (v?: string | number | null) => {
    const y = academicYearLabel(v);
    if (y) years.add(y);
  };
  add(params.schoolYear);
  for (const y of params.academicYears || []) { add(y?.name); add(y?.startDate); }
  for (const e of params.exams || []) add(e?.academicYear);
  for (const s of params.students || []) {
    for (const e of studentIdYearEntries(s)) years.add(e.academicYear);
  }
  return [...years].sort().reverse();
}
