import type { Exam, MarkRecord, Student, Subject } from '../types';

/**
 * Who sits on a tabulation sheet (Sagor, 31 Dec 2026).
 *
 * Normally the class as it stands now (Active, not former), no-marks
 * students included as নম্বর ওঠেনি — unchanged behaviour.
 *
 * But once promotion has moved the examinees up, current class finds
 * the wrong children: the 2026 Class 1 sheet read zero and the 2026
 * Class 2 sheet showed the students just promoted into Class 2. So
 * when the exam belongs to another academic year, or its examinees
 * no longer sit in this class (profile year may lag behind), the rows
 * are the students who have mark records in that exam for that
 * class's subjects (absent records included), wherever they sit now —
 * even former students, because the sheet is history. Marks are only
 * read, never changed.
 */
export function selectTabulationStudents(
  students: Student[],
  marks: MarkRecord[],
  subjects: Subject[],
  exam: Exam,
  classLevel: string,
  currentAcademicYear: string | number | undefined,
): Student[] {
  const currentClass = students.filter(
    s => s.classLevel === classLevel && s.status === 'Active' && !s.isFormer);
  const classSubjectIds = new Set(
    subjects.filter(s => s.classLevel === classLevel).map(s => s.id),
  );
  const examineeIds = new Set(
    marks
      .filter(m => m.examId === exam.id && classSubjectIds.has(m.subjectId))
      .map(m => m.studentId),
  );
  if (examineeIds.size === 0) return currentClass;

  const examYear = String(exam.academicYear ?? '').trim();
  const currentYear = String(currentAcademicYear ?? '').trim();
  const examinees = students.filter(s => examineeIds.has(s.id));
  const movedOn = examinees.some(s => s.classLevel !== classLevel || s.isFormer);
  if (movedOn || (examYear && currentYear && examYear !== currentYear)) {
    return examinees;
  }
  return currentClass;
}
