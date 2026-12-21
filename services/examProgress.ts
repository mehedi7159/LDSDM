/**
 * examProgress.ts — পরীক্ষার অগ্রগতির হিসাব (16 Dec 2026)।
 * EduSine ভিডিওর ফাঁক থেকে: মোবাইলে অংশভিত্তিক নম্বর, পরীক্ষা কার্ডে
 * নম্বর বাকির %, আর তিন সাময়িক মেলানোর ওজন যাচাই। হিসাব শুধু
 * আসল রেকর্ড থেকে — কিছু বানানো নয়।
 */
import type { Exam, ExamSubjectAssignment, MarkRecord, Student, Subject } from '../types';
import { scheduledExamSubjectIds } from './examService';

export type ComponentKey = 'cq' | 'mcq' | 'practical';
export interface ComponentSpec { key: ComponentKey; label: string; full: number }

/** চালু অংশগুলোই, বিষয়ের বর্তমান পূর্ণমান আগে — assignment পুরনো কপি (21 Dec 2026)। */
export function componentSpecs(
  subject?: Subject | null,
  assignment?: Partial<ExamSubjectAssignment> | null,
): ComponentSpec[] {
  if (!subject) return [];
  const specs: ComponentSpec[] = [];
  if (subject.hasCQ) specs.push({ key: 'cq', label: 'সৃজনশীল', full: subject.cqMarks ?? assignment?.cqFullMarks ?? 0 });
  if (subject.hasMCQ) specs.push({ key: 'mcq', label: 'নৈর্ব্যক্তিক', full: subject.mcqMarks ?? assignment?.mcqFullMarks ?? 0 });
  if (subject.hasPractical) specs.push({ key: 'practical', label: 'ব্যবহারিক', full: subject.practicalMarks ?? assignment?.practicalFullMarks ?? 0 });
  return specs.filter(s => s.full > 0);
}

export interface ComponentTotal { total: number; untouched: boolean; incomplete: boolean; error?: string }

/** অংশের ঘর যাচাই: পূর্ণমানের বেশি হলে বাতিল (clamp নয়), একটা খালি
 *  থাকলে incomplete — অর্ধেক নম্বর চুপচাপ ০ ধরে সেভ হয় না। */
export function componentTotal(
  values: Partial<Record<ComponentKey, string>>,
  specs: ComponentSpec[],
): ComponentTotal {
  let total = 0;
  let filled = 0;
  for (const spec of specs) {
    const raw = (values[spec.key] ?? '').trim();
    if (raw === '') continue;
    const num = Number(raw);
    if (isNaN(num) || num < 0 || num > spec.full) {
      return { total: 0, untouched: false, incomplete: false, error: `${spec.label} নম্বর ০–${spec.full}-এর মধ্যে হতে হবে (${raw})` };
    }
    total += num;
    filled++;
  }
  return {
    total,
    untouched: filled === 0,
    incomplete: filled > 0 && filled < specs.length,
  };
}

export interface ExamSubjectProgress {
  subjectId: string;
  subjectName: string;
  classLevel: string;
  expected: number;
  entered: number;
  pending: number;
  teacherNames: string[];
}

export interface ExamMarksProgress {
  expected: number;
  entered: number;
  pending: number;
  pendingPct: number;
  statusLabel: 'চলমান' | 'তৈরি' | 'প্রকাশিত';
  rows: ExamSubjectProgress[];
}

type TeacherLike = { name?: string; nameBn?: string; assignedClasses?: string[]; assignedSubjects?: string[] };

/** নির্ধারিত বিষয় × ওই শ্রেণির সক্রিয় ছাত্র = মোট ঘর; নম্বর ওঠা ঘর বাদ
 *  দিলেই বাকি। শিক্ষকের নাম বণ্টন থেকে (বিষয়ের নাম/আইডি মিললে)। */
export function examMarksProgress(
  exam: Pick<Exam, 'id' | 'status'>,
  assignments: ExamSubjectAssignment[],
  subjects: Subject[],
  students: Student[],
  marks: MarkRecord[],
  teachers: TeacherLike[] = [],
): ExamMarksProgress {
  const ids = scheduledExamSubjectIds(exam.id, assignments, subjects);
  const enteredKeys = new Set(
    marks.filter(m => m.examId === exam.id).map(m => `${m.studentId}|${m.subjectId}`),
  );
  const rows: ExamSubjectProgress[] = [];
  for (const sub of subjects) {
    if (!ids.has(sub.id)) continue;
    const classStudents = students.filter(st =>
      (st as any).status !== 'INACTIVE' && !(st as any).isFormer &&
      ((st as any).classLevel === sub.classLevel || (st as any).classId === sub.classLevel));
    const entered = classStudents.filter(st => enteredKeys.has(`${st.id}|${sub.id}`)).length;
    const teacherNames = teachers
      .filter(t => (t.assignedSubjects || []).some(s => s === sub.id || s === sub.name || s === sub.nameBn)
        && (!(t.assignedClasses || []).length || (t.assignedClasses || []).includes(sub.classLevel)))
      .map(t => t.nameBn || t.name || '')
      .filter(Boolean);
    rows.push({
      subjectId: sub.id,
      subjectName: sub.nameBn || sub.name,
      classLevel: sub.classLevel,
      expected: classStudents.length,
      entered,
      pending: classStudents.length - entered,
      teacherNames,
    });
  }
  rows.sort((a, b) => b.pending - a.pending || a.classLevel.localeCompare(b.classLevel));
  const expected = rows.reduce((s, r) => s + r.expected, 0);
  const entered = rows.reduce((s, r) => s + r.entered, 0);
  const pending = expected - entered;
  return {
    expected,
    entered,
    pending,
    pendingPct: expected > 0 ? Math.round((pending / expected) * 100) : 0,
    statusLabel: exam.status === 'FINALIZED' ? 'প্রকাশিত' : pending === 0 && expected > 0 ? 'তৈরি' : 'চলমান',
    rows,
  };
}

/** ওজন যাচাই: অন্য পরীক্ষার ভাগের যোগ ১০০-এর বেশি নয়, নিজের ভাগ =
 *  বাকিটা। খালি তালিকা = বন্ধ, বৈধ (ডিফল্ট অপরিবর্তিত)। */
export function validateExamWeights(
  contributions: { examId: string; percentage: number }[],
): { ok: boolean; ownWeight: number; error?: string } {
  const clean = contributions.filter(c => c.examId && c.percentage > 0);
  if (clean.some(c => c.percentage > 100 || isNaN(c.percentage))) {
    return { ok: false, ownWeight: 0, error: 'প্রতিটা ওজন ০–১০০-এর মধ্যে হতে হবে' };
  }
  const sum = clean.reduce((s, c) => s + c.percentage, 0);
  if (sum > 100) return { ok: false, ownWeight: 0, error: `মোট ওজন ১০০-এর বেশি হয়েছে (${sum}%)` };
  return { ok: true, ownWeight: 100 - sum };
}
