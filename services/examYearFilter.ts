import type { Exam } from '../types';

/**
 * Academic-year filter before exam selection (Sagor, 31 Dec 2026).
 *
 * Result/tabulation pages used to list every exam of every year in one
 * dropdown, so old and new results mixed. Now the year is chosen
 * first and the exam list holds only that year's exams. An exam with
 * no year recorded stays reachable under its own '' bucket instead of
 * vanishing.
 */

const yearOf = (exam: Exam) => String(exam.academicYear ?? '').trim();

/** Years that have exams, newest first; '' (no year recorded) last. */
export function examYears(exams: Exam[]): string[] {
  const years = [...new Set(exams.map(yearOf))];
  return years.sort((a, b) => {
    if (!a) return 1;
    if (!b) return -1;
    return b.localeCompare(a, undefined, { numeric: true });
  });
}

export function examsForYear(exams: Exam[], year: string): Exam[] {
  return exams.filter(e => yearOf(e) === year);
}

/** Current year if it has exams, else the latest year that does. */
export function defaultExamYear(
  exams: Exam[],
  currentYear: string | number | undefined,
): string {
  const years = examYears(exams);
  const current = String(currentYear ?? '').trim();
  if (current && years.includes(current)) return current;
  return years.find(y => y) ?? years[0] ?? '';
}

/**
 * A valid (year, exam) pair: the chosen year when it has exams, else
 * the default year; the chosen exam when it belongs to that year,
 * else that year's first exam. Never leaves a wrong-year exam stuck
 * selected, never lands on an empty page while exams exist.
 */
export function resolveExamSelection(
  exams: Exam[],
  // null = not chosen yet (default year); '' = the no-year bucket.
  year: string | null,
  examId: string,
  currentYear: string | number | undefined,
): { year: string; examId: string } {
  const years = examYears(exams);
  const chosenYear = year !== null && years.includes(year) ? year : defaultExamYear(exams, currentYear);
  const inYear = examsForYear(exams, chosenYear);
  const exam = inYear.find(e => e.id === examId) || inYear[0];
  return { year: chosenYear, examId: exam?.id || '' };
}
