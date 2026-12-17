// Teacher home big button (Sagor, 17 Dec 2026): one changeable button on
// the teacher account home. The principal/admin decides what it is right
// now — marks entry during the exam, exam-fee collection before it,
// results after it, or nothing. The choice lives on schoolProfile
// (teacherHomeAction) so it rides the existing settings/main cloud
// confirm + amber retry; no new collection, no new rules.
import type { Exam, TeacherHomeActionSetting, TeacherHomePhase } from '../types';

export const TEACHER_HOME_PHASES: { id: TeacherHomePhase; labelBn: string; labelEn: string }[] = [
  { id: 'marks_entry', labelBn: 'নম্বর এন্ট্রি', labelEn: 'Marks entry' },
  { id: 'exam_fee', labelBn: 'পরীক্ষার ফি আদায়', labelEn: 'Collect exam fee' },
  { id: 'result', labelBn: 'ফলাফল দেখুন', labelEn: 'View results' },
  { id: 'off', labelBn: 'বন্ধ (কিছু না)', labelEn: 'Off (nothing)' },
];

export interface ResolvedTeacherHomeAction {
  phase: TeacherHomePhase;
  exam: Exam | null;
  /** Mobile module the button opens; null when phase is off. */
  moduleKey: string | null;
  /** True when nothing is saved yet and the default is in force. */
  isDefault: boolean;
}

const isAnnual = (e: Exam) =>
  /বার্ষিক|annual/i.test(`${e.nameBn || ''} ${e.name || ''}`) || e.category === 'Final';

// Default exam: the current annual exam (Sagor: এখন নম্বর এন্ট্রি হবে),
// else the latest non-archived exam. Archived exams never win.
export function defaultTeacherHomeExam(exams: Exam[]): Exam | null {
  const live = (exams || []).filter(e => e && e.status !== 'ARCHIVED');
  const byDateDesc = [...live].sort((a, b) =>
    String(b.startDate || '').localeCompare(String(a.startDate || '')));
  return byDateDesc.find(isAnnual) || byDateDesc[0] || null;
}

export function resolveTeacherHomeAction(
  setting: TeacherHomeActionSetting | undefined | null,
  exams: Exam[],
): ResolvedTeacherHomeAction {
  const valid = !!setting && TEACHER_HOME_PHASES.some(p => p.id === setting.phase);
  // No saved setting yet → marks entry on the annual exam, until the
  // principal changes it in settings.
  const phase: TeacherHomePhase = valid ? setting!.phase : 'marks_entry';
  const savedExam = valid && setting!.examId
    ? (exams || []).find(e => e.id === setting!.examId && e.status !== 'ARCHIVED')
    : undefined;
  const exam = savedExam || defaultTeacherHomeExam(exams || []);
  return {
    phase,
    exam: exam || null,
    // Exam-fee collection lives inside the marks module (its own section
    // under the selected exam), so both phases open teacher_marks with
    // the exam preselected.
    moduleKey: phase === 'off' ? null : phase === 'result' ? 'teacher_report_result' : 'teacher_marks',
    isDefault: !valid,
  };
}

export function teacherHomeActionLabel(phase: TeacherHomePhase, exam: Exam | null, isEn = false): string {
  const base = TEACHER_HOME_PHASES.find(p => p.id === phase);
  const label = isEn ? (base?.labelEn || '') : (base?.labelBn || '');
  const examName = exam ? (isEn ? (exam.name || exam.nameBn) : (exam.nameBn || exam.name)) : '';
  return examName ? `${label} — ${examName}` : label;
}
