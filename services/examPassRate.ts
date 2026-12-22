import { calcPassRate } from './gradingEngine';
import { calculateTotalGPA } from './utils';
import { classNamesMatch } from './classNames';
import type { Exam, MarkRecord, Student, Subject } from '../types';

/**
 * examPassRate — the ONE pass-rate definition (D3 option (k), 21 Nov 2026).
 *
 * Before this, every page computed its own rate and they disagreed for the
 * same exam: the Dashboard pie counted only students with marks (6/82 =
 * 7.3% First Term), the portal merit list counted every enrolled student
 * (6/12 = 50% Play), Reports used the last exam instead of the selected
 * one, and Executive / analytics fed calculateTotalGPA ALL class subjects
 * while the Dashboard fed only the exam-assigned ones — a missing mark in
 * a passed-in core subject fails the student, so the same students got
 * different pass/fail verdicts (7.3% vs 7.7%).
 *
 * Definition: for the SELECTED exam, evaluated = an Active, non-former
 * student who APPEARED in at least one exam subject (a student who sat
 * the exam and scored 0 in every subject is evaluated, and failed);
 * students with no marks are excluded, not failed; orphan marks (no
 * student record) are excluded; passed = calculateTotalGPA says not a
 * fail, over the exam-assigned subjects for the student's class (all
 * class subjects when nothing is assigned to the exam — the Dashboard's
 * rule); rate is 1 decimal via calcPassRate.
 *
 * Sagor, 22 Dec 2026: a student absent in EVERY exam subject did not
 * sit the exam at all — showing them as failed dragged the pass rate
 * down and put them on the fail list. Zero-appeared students are now
 * excluded from the denominator and the results list, and counted
 * separately as পরীক্ষা দেয়নি (absent) when absent records exist.
 * Partial absence is graded normally: the absent subject fails.
 *
 * Sagor, 22 Dec 2026 follow-up: absent in MORE than 3 subjects (4+)
 * is excluded the same way — off the lists, out of the counts, shown
 * separately as পরীক্ষা দেয়নি/বেশি অনুপস্থিত. Absent in 1–3 subjects
 * is still graded normally.
 */

/**
 * Did this student sit at least one subject of the exam? A mark record
 * with isAbsent is not an appearance; a 0 obtained without isAbsent is.
 * When subjectIds is given, only those subjects count as appearing.
 */
export function studentAppearedInExam(
  marks: MarkRecord[],
  studentId: string,
  examId: string,
  subjectIds?: ReadonlySet<string>,
): boolean {
  return (marks || []).some(m =>
    m &&
    m.studentId === studentId &&
    m.examId === examId &&
    !m.isAbsent &&
    (!subjectIds || subjectIds.has(m.subjectId))
  );
}

/** Absent in more than this many subjects = off the result lists. */
export const MAX_ABSENT_SUBJECTS_COUNTED = 3;

/**
 * In how many distinct subjects of the exam was this student marked
 * absent? Duplicate records for one subject count once. When
 * subjectIds is given, only those subjects count.
 */
export function studentAbsentSubjectCount(
  marks: MarkRecord[],
  studentId: string,
  examId: string,
  subjectIds?: ReadonlySet<string>,
): number {
  const absentIds = new Set<string>();
  for (const m of marks || []) {
    if (m && m.studentId === studentId && m.examId === examId && m.isAbsent &&
      (!subjectIds || subjectIds.has(m.subjectId))) {
      absentIds.add(m.subjectId);
    }
  }
  return absentIds.size;
}

/**
 * Is this student counted in the exam's results at all (pass-rate
 * denominator, fail/at-risk/merit lists)? Counted = appeared in at
 * least one subject AND absent in at most 3 (Sagor, 22 Dec 2026).
 */
export function studentCountedInExamResults(
  marks: MarkRecord[],
  studentId: string,
  examId: string,
  subjectIds?: ReadonlySet<string>,
): boolean {
  return studentAppearedInExam(marks, studentId, examId, subjectIds) &&
    studentAbsentSubjectCount(marks, studentId, examId, subjectIds) <= MAX_ABSENT_SUBJECTS_COUNTED;
}
export interface ExamPassRateStudent {
  student: Student;
  totalMarks: number;
  gpa: number;
  grade: string;
  isFail: boolean;
  failCount: number;
}

export interface ExamPassRateResult {
  examId: string;
  evaluated: number;
  passed: number;
  failed: number;
  passRate: number;
  results: ExamPassRateStudent[];
  /** পরীক্ষা দেয়নি/বেশি অনুপস্থিত: zero appeared with absent records,
   *  or absent in 4+ subjects. Excluded from evaluated/failed — never
   *  a fail, never on the lists. */
  absent: number;
  absentStudents: Student[];
}

export function calcExamPassRate(input: {
  students: Student[];
  marks: MarkRecord[];
  subjects: Subject[];
  exams: Exam[];
  examId: string;
  /** When set, only this class (classNamesMatch). Otherwise all classes. */
  classLevel?: string;
}): ExamPassRateResult {
  const { students, marks, subjects, exams, examId, classLevel } = input;
  if (!examId) {
    return { examId: '', evaluated: 0, passed: 0, failed: 0, passRate: 0, results: [], absent: 0, absentStudents: [] };
  }

  const eligibleStudents = (students || []).filter(s =>
    s &&
    s.status === 'Active' &&
    !s.isFormer &&
    (!classLevel || classNamesMatch(s.classLevel, classLevel))
  );

  const results: ExamPassRateStudent[] = [];
  const absentStudents: Student[] = [];
  for (const student of eligibleStudents) {
    const classSubjects = (subjects || []).filter(s => s && classNamesMatch(s.classLevel, student.classLevel));
    const assigned = classSubjects.filter(s => s.examIds && s.examIds.includes(examId));
    const examSubjects = assigned.length > 0 ? assigned : classSubjects;
    // A class with no subjects at all has no exam to evaluate (the
    // Dashboard's old rule: skip when the subject list is empty — with no
    // subjects calculateTotalGPA would call a mark-less student "passed").
    if (examSubjects.length === 0) continue;
    // Appearance is judged on the subjects this student is graded on
    // (group-filtered, optional included — sitting the optional subject
    // is still sitting the exam).
    const gradedSubjects = examSubjects.filter(s => !s.group || s.group === 'All' || s.group === student.group);
    if (gradedSubjects.length === 0) continue;
    const gradedIds = new Set(gradedSubjects.map(s => s.id));
    if (!studentCountedInExamResults(marks, student.id, examId, gradedIds)) {
      // Zero appeared, or absent in 4+ subjects: never a fail, off the
      // lists. Counted as পরীক্ষা দেয়নি/বেশি অনুপস্থিত only when absent
      // records prove it — no records at all may just mean marks are
      // not entered yet.
      if (studentAbsentSubjectCount(marks, student.id, examId, gradedIds) > 0) absentStudents.push(student);
      continue;
    }
    const stats = calculateTotalGPA(examSubjects, marks, student.id, examId, student.group, exams);
    results.push({ student, ...stats });
  }

  const passed = results.filter(r => !r.isFail).length;
  return {
    examId,
    evaluated: results.length,
    passed,
    failed: results.length - passed,
    passRate: calcPassRate(passed, results.length),
    results,
    absent: absentStudents.length,
    absentStudents,
  };
}

/**
 * Resolve which exam the shared selector should show: a stored id wins
 * when that exam still exists; otherwise the first exam of the current
 * academic year (the Dashboard's old default — yearExams[0]); otherwise
 * the first exam; '' when there are no exams.
 */
export function resolveSelectedExamId(
  exams: Exam[],
  storedId?: string | null,
  currentYearName?: string,
): string {
  if (!exams || exams.length === 0) return '';
  if (storedId && exams.some(e => e.id === storedId)) return storedId;
  if (currentYearName) {
    const yearExam = exams.find(e => !e.academicYear || e.academicYear === currentYearName);
    if (yearExam) return yearExam.id;
  }
  return exams[0].id;
}
