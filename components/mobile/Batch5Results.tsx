import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Globe,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Exam, MarkRecord, Student, Subject } from '../../types';
import { toBengali } from '../../services/utils';
import { classNamesMatch } from '../../services/classNames';
import { scheduledExamSubjectIds } from '../../services/examService';
import { examYears, examsForYear, resolveExamSelection } from '../../services/examYearFilter';

/**
 * Batch 5 native mobile result pages (15 Dec 2026).
 *
 * Summary-only pages built from context data (exams, subjects, marks,
 * students, classes). The protected result/marksheet components and the
 * public no-login portal are never imported or re-rendered here — print
 * and deep-edit work stays behind a labelled 'ডেস্কটপে ছাপুন/সম্পাদনা'
 * door (onDesktop prop, wired by the coordinator in StaffMobileApp).
 * No invented figures: every count is derived from records in hand, and
 * an exam with no marks says so plainly.
 */

export interface Batch5ResultsPageProps {
  /** Opens the desktop module in place (labelled print/edit door). */
  onDesktop?: (tab: string) => void;
}

// ---------------------------------------------------------------------------
// Shared premium tokens (same design system as Batch4Pages / StaffMobileApp)
// ---------------------------------------------------------------------------

const premiumCardCls =
  'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const premiumIconChipCls = 'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]';
const premiumSectionLabelCls =
  'text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400';
const premiumNumberCls = 'tabular-nums tracking-tight text-[#14201d] dark:text-white';
const mutedCls = 'text-[#7a847e] dark:text-slate-400';
const ghostBtnCls =
  'w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black text-[#14201d] dark:text-[#e8ece9] cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';

const chipCls = (active: boolean) =>
  `min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] ${
    active
      ? 'bg-[var(--color-brand)] text-white border-transparent dark:border-transparent'
      : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
  }`;

const toBn = (v: number | string) => toBengali(v);
const examName = (e: Exam) => e.nameBn || e.name;
const subjectName = (s: Subject) => s.nameBn || s.name || 'বিষয়';
const isStudentActive = (s: Student) =>
  (s.status === 'Active' || (s.status as string) === 'active') && !s.isFormer;

/** Full marks for a mark record: entry-time snapshot first, subject as fallback. */
const markFull = (m: MarkRecord, subjectById: Map<string, Subject>) =>
  Number(m.total) || Number(m.fullMarks) || Number(subjectById.get(m.subjectId)?.fullMarks) || 0;

/** Average % over present marks with a known full-marks denominator, or null. */
function averagePercent(marks: MarkRecord[], subjectById: Map<string, Subject>): number | null {
  let obtained = 0;
  let full = 0;
  for (const m of marks) {
    if (m.isAbsent) continue;
    const f = markFull(m, subjectById);
    if (f <= 0) continue;
    obtained += Number(m.obtained) || 0;
    full += f;
  }
  return full > 0 ? (obtained / full) * 100 : null;
}

const pctLabel = (v: number | null) => (v === null ? '—' : `${toBn(v.toFixed(1))}%`);

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

/** Labelled print/edit door to the desktop module. */
function DesktopDoor({
  onDesktop,
  tab,
  label,
}: {
  onDesktop?: (tab: string) => void;
  tab: string;
  label: string;
}) {
  return (
    <button
      type="button"
      disabled={!onDesktop}
      onClick={() => onDesktop?.(tab)}
      className={ghostBtnCls}
    >
      <span>
        {label} · ডেস্কটপে ছাপুন/সম্পাদনা
      </span>
      <ChevronRight size={15} className="shrink-0 text-[#7a847e] dark:text-slate-400" />
    </button>
  );
}

function PageTitle({ icon: Icon, title, sub }: { icon: any; title: string; sub?: string }) {
  return (
    <section className={`${premiumCardCls} p-5 flex items-center gap-3`}>
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-black text-[#14201d] dark:text-white">{title}</h2>
        {!!sub && <p className={`text-[12px] font-semibold ${mutedCls}`}>{sub}</p>}
      </div>
    </section>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <section className={`${premiumCardCls} p-5`}>
      <p className="text-[13px] font-semibold text-[#5b6478] dark:text-slate-300">{text}</p>
    </section>
  );
}

function NoteCard({ text }: { text: string }) {
  return (
    <section className="rounded-[20px] border border-[#e7e2d9] dark:border-white/[0.07] bg-[#faf8f4] dark:bg-white/5 p-4">
      <p className="text-[12px] font-semibold leading-relaxed text-[#5b6478] dark:text-slate-300">{text}</p>
    </section>
  );
}

function StatGrid({ stats }: { stats: { label: string; value: string }[] }) {
  return (
    <section className={`${premiumCardCls} p-4 grid grid-cols-3 gap-3`}>
      {stats.map((s) => (
        <div key={s.label} className="min-w-0">
          <p className={`text-[18px] font-black ${premiumNumberCls}`}>{s.value}</p>
          <p className={`text-[11px] font-bold ${mutedCls}`}>{s.label}</p>
        </div>
      ))}
    </section>
  );
}

/** Academic year first, then that year's exams (Sagor 31 Dec).
 *  Chips wrap, never sideways-scroll. */
function ExamPicker({
  exams,
  years,
  activeYear,
  onPickYear,
  activeId,
  onPick,
}: {
  exams: Exam[];
  years: string[];
  activeYear: string;
  onPickYear: (year: string) => void;
  activeId: string;
  onPick: (id: string) => void;
}) {
  if (years.length === 0) return null;
  return (
    <section className={`${premiumCardCls} p-4 space-y-3`}>
      <p className={premiumSectionLabelCls}>শিক্ষাবর্ষ বাছুন</p>
      <div className="flex flex-wrap gap-2">
        {years.map((y) => (
          <button
            key={y || 'none'}
            type="button"
            onClick={() => onPickYear(y)}
            className={chipCls(y === activeYear)}
          >
            {y ? toBn(y) : 'বছর দেওয়া নেই'}
          </button>
        ))}
      </div>
      <p className={premiumSectionLabelCls}>পরীক্ষা বাছুন</p>
      <div className="flex flex-wrap gap-2">
        {exams.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => onPick(e.id)}
            className={chipCls(e.id === activeId)}
          >
            {examName(e)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Year first, then exam inside that year. Default year is the
 *  current academic year (else latest with exams); the app's selected
 *  exam stays when it belongs to that year. */
function useExamSelection() {
  const { exams, selectedExamId, schoolProfile } = useApp();
  const [pickedId, setPickedId] = useState('');
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const sel = resolveExamSelection(
    exams, pickedYear, pickedId || selectedExamId, schoolProfile?.academicYear);
  const activeExam = exams.find((e) => e.id === sel.examId) || null;
  const pickYear = (year: string) => {
    setPickedYear(year);
    setPickedId(examsForYear(exams, year)[0]?.id || '');
  };
  return {
    exams: examsForYear(exams, sel.year),
    years: examYears(exams),
    activeYear: sel.year,
    pickYear,
    activeExam,
    setPickedId,
  };
}

/** Per-exam mark summary shared by the web/public result pages. */
function useExamMarkSummaries() {
  const { exams, marks } = useApp();
  return useMemo(
    () =>
      exams.map((exam) => {
        const examMarks = marks.filter((m) => m.examId === exam.id);
        return {
          exam,
          markCount: examMarks.length,
          studentCount: new Set(examMarks.map((m) => m.studentId)).size,
          subjectCount: new Set(examMarks.map((m) => m.subjectId)).size,
        };
      }),
    [exams, marks],
  );
}

function ExamSummaryList({
  summaries,
  readyText,
  emptyText,
}: {
  summaries: ReturnType<typeof useExamMarkSummaries>;
  readyText: string;
  emptyText: string;
}) {
  if (summaries.length === 0) return <EmptyNote text="কোনো পরীক্ষা তৈরি করা হয়নি।" />;
  return (
    <section className={`${premiumCardCls} p-4 space-y-1`}>
      <p className={`${premiumSectionLabelCls} pb-2`}>পরীক্ষা অনুযায়ী অবস্থা</p>
      {summaries.map(({ exam, markCount, studentCount, subjectCount }) => (
        <div
          key={exam.id}
          className="flex items-center justify-between gap-3 py-2.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0"
        >
          <div className="min-w-0">
            <p className="text-[13px] font-black truncate text-[#14201d] dark:text-white">
              {examName(exam)}
            </p>
            <p className={`text-[11px] font-semibold ${mutedCls}`}>
              {markCount > 0
                ? `${toBn(markCount)}টি মার্ক · ${toBn(studentCount)} জন শিক্ষার্থী · ${toBn(subjectCount)}টি বিষয়`
                : emptyText}
            </p>
          </div>
          <span
            className={`shrink-0 min-h-[28px] px-2.5 rounded-full text-[11px] font-black flex items-center ${
              markCount > 0
                ? 'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]'
                : 'bg-[#faf8f4] dark:bg-white/5 text-[#7a847e] dark:text-slate-400'
            }`}
          >
            {markCount > 0 ? readyText : 'মার্ক নেই'}
          </span>
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 1. ব্ল্যাঙ্ক মার্কশিট — exam + class preview of what the blank sheet holds;
//    printing itself is a desktop door.
// ---------------------------------------------------------------------------

export function BlankMarksheetPage({ onDesktop }: Batch5ResultsPageProps) {
  const { subjects, students, classes, examSubjectAssignments } = useApp();
  const { exams, years, activeYear, pickYear, activeExam, setPickedId } = useExamSelection();

  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const [pickedClass, setPickedClass] = useState('');
  const activeClass =
    pickedClass && classNames.includes(pickedClass) ? pickedClass : classNames[0] || '';

  const sheetSubjects = useMemo(() => {
    if (!activeExam || !activeClass) return [];
    const scheduled = scheduledExamSubjectIds(activeExam.id, examSubjectAssignments, subjects);
    return subjects
      .filter(
        (s) =>
          scheduled.has(s.id) &&
          s.status !== 'INACTIVE' &&
          classNamesMatch(s.classLevel, activeClass),
      )
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [activeExam, activeClass, subjects, examSubjectAssignments]);

  const classStudentCount = students.filter(
    (s) => isStudentActive(s) && classNamesMatch(s.classLevel, activeClass),
  ).length;
  const totalFull = sheetSubjects.reduce((sum, s) => sum + (Number(s.fullMarks) || 0), 0);

  return (
    <div className="space-y-4">
      <PageTitle
        icon={FileText}
        title="ব্ল্যাঙ্ক মার্কশিট"
        sub="পরীক্ষা ও শ্রেণি বেছে শিটে কী কী থাকবে দেখুন"
      />
      <ExamPicker exams={exams} years={years} activeYear={activeYear} onPickYear={pickYear} activeId={activeExam?.id || ''} onPick={setPickedId} />

      {classNames.length > 0 && (
        <section className={`${premiumCardCls} p-4 space-y-3`}>
          <p className={premiumSectionLabelCls}>শ্রেণি বাছুন</p>
          <div className="flex flex-wrap gap-2">
            {classNames.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setPickedClass(name)}
                className={chipCls(name === activeClass)}
              >
                {name}
              </button>
            ))}
          </div>
        </section>
      )}

      {!activeExam ? (
        <EmptyNote text="কোনো পরীক্ষা তৈরি করা হয়নি।" />
      ) : sheetSubjects.length === 0 ? (
        <EmptyNote
          text={`${examName(activeExam)} পরীক্ষায় ${activeClass || 'এই শ্রেণির'} জন্য কোনো বিষয় নির্ধারণ করা হয়নি — ব্ল্যাঙ্ক শিটে বিষয় আসবে না।`}
        />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: 'বিষয়', value: toBn(sheetSubjects.length) },
              { label: 'মোট পূর্ণমান', value: toBn(totalFull) },
              { label: 'শিক্ষার্থী (সক্রিয়)', value: toBn(classStudentCount) },
            ]}
          />
          <section className={`${premiumCardCls} p-4 space-y-1`}>
            <p className={`${premiumSectionLabelCls} pb-2`}>
              শিটে থাকা বিষয় · {activeClass}
            </p>
            {sheetSubjects.map((s) => {
              const parts = [
                s.hasCQ && s.cqMarks ? `সৃজনশীল ${toBn(s.cqMarks)}` : '',
                s.hasMCQ && s.mcqMarks ? `নৈর্ব্যক্তিক ${toBn(s.mcqMarks)}` : '',
                s.hasPractical && s.practicalMarks ? `ব্যবহারিক ${toBn(s.practicalMarks)}` : '',
              ].filter(Boolean);
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 py-2.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-black truncate text-[#14201d] dark:text-white">
                      {subjectName(s)}
                    </p>
                    <p className={`text-[11px] font-semibold ${mutedCls}`}>
                      {parts.length > 0 ? parts.join(' · ') : `পাস নম্বর ${toBn(s.passMarks || 0)}`}
                    </p>
                  </div>
                  <p className={`shrink-0 text-[14px] font-black ${premiumNumberCls}`}>
                    {toBn(s.fullMarks || 0)}
                  </p>
                </div>
              );
            })}
          </section>
        </>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="blank_marksheet" label="ব্ল্যাঙ্ক মার্কশিট ছাপুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. ট্যাবুলেশন শিট — entered-marks summary per class and subject;
//    the sheet itself prints from desktop.
// ---------------------------------------------------------------------------

export function TabulationSheetPage({ onDesktop }: Batch5ResultsPageProps) {
  const { subjects, students, classes, marks } = useApp();
  const { exams, years, activeYear, pickYear, activeExam, setPickedId } = useExamSelection();

  const examMarks = useMemo(
    () => (activeExam ? marks.filter((m) => m.examId === activeExam.id) : []),
    [marks, activeExam],
  );
  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const classRows = useMemo(() => {
    const names = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
    return names.map((name) => {
      const classMarks = examMarks.filter((m) => {
        const st = studentById.get(m.studentId);
        return st ? classNamesMatch(st.classLevel, name) : m.classId === name;
      });
      return {
        name,
        studentCount: students.filter(
          (s) => isStudentActive(s) && classNamesMatch(s.classLevel, name),
        ).length,
        markCount: classMarks.length,
        enteredStudents: new Set(classMarks.map((m) => m.studentId)).size,
      };
    });
  }, [classes, students, examMarks, studentById]);

  const subjectRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of examMarks) counts.set(m.subjectId, (counts.get(m.subjectId) || 0) + 1);
    return [...counts.entries()]
      .map(([subjectId, count]) => ({
        subject: subjectById.get(subjectId),
        subjectId,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [examMarks, subjectById]);

  return (
    <div className="space-y-4">
      <PageTitle
        icon={FileSpreadsheet}
        title="ট্যাবুলেশন শিট"
        sub="শ্রেণি ও বিষয় অনুযায়ী মার্ক এন্ট্রির অবস্থা"
      />
      <ExamPicker exams={exams} years={years} activeYear={activeYear} onPickYear={pickYear} activeId={activeExam?.id || ''} onPick={setPickedId} />

      {!activeExam ? (
        <EmptyNote text="কোনো পরীক্ষা তৈরি করা হয়নি।" />
      ) : examMarks.length === 0 ? (
        <EmptyNote text={`${examName(activeExam)} পরীক্ষায় এখনো কোনো মার্ক এন্ট্রি হয়নি।`} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: 'মার্ক এন্ট্রি', value: toBn(examMarks.length) },
              {
                label: 'শিক্ষার্থী',
                value: toBn(new Set(examMarks.map((m) => m.studentId)).size),
              },
              { label: 'বিষয়', value: toBn(subjectRows.length) },
            ]}
          />
          <section className={`${premiumCardCls} p-4 space-y-1`}>
            <p className={`${premiumSectionLabelCls} pb-2`}>শ্রেণি অনুযায়ী</p>
            {classRows.map((row) => (
              <div
                key={row.name}
                className="flex items-center justify-between gap-3 py-2.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-black truncate text-[#14201d] dark:text-white">
                    {row.name}
                  </p>
                  <p className={`text-[11px] font-semibold ${mutedCls}`}>
                    সক্রিয় শিক্ষার্থী {toBn(row.studentCount)} জন
                  </p>
                </div>
                <p className="shrink-0 text-[12px] font-black text-[#14201d] dark:text-[#e8ece9]">
                  {row.markCount > 0
                    ? `${toBn(row.markCount)}টি মার্ক · ${toBn(row.enteredStudents)} জন`
                    : 'মার্ক নেই'}
                </p>
              </div>
            ))}
          </section>
          <section className={`${premiumCardCls} p-4 space-y-1`}>
            <p className={`${premiumSectionLabelCls} pb-2`}>বিষয় অনুযায়ী এন্ট্রি</p>
            {subjectRows.map(({ subject, subjectId, count }) => (
              <div
                key={subjectId}
                className="flex items-center justify-between gap-3 py-2.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0"
              >
                <p className="min-w-0 text-[13px] font-black truncate text-[#14201d] dark:text-white">
                  {subject ? subjectName(subject) : 'অজানা বিষয়'}
                  {subject?.classLevel ? (
                    <span className={`font-semibold ${mutedCls}`}> · {subject.classLevel}</span>
                  ) : null}
                </p>
                <p className={`shrink-0 text-[14px] font-black ${premiumNumberCls}`}>
                  {toBn(count)}
                </p>
              </div>
            ))}
          </section>
        </>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="tabulation_sheet" label="ট্যাবুলেশন শিট ছাপুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. ওয়েব ফলাফল — which exams have marks/results ready. The public
//    result search itself is not rendered here.
// ---------------------------------------------------------------------------

export function WebResultsPage({ onDesktop }: Batch5ResultsPageProps) {
  const summaries = useExamMarkSummaries();
  const readyCount = summaries.filter((s) => s.markCount > 0).length;

  return (
    <div className="space-y-4">
      <PageTitle icon={Globe} title="ওয়েব ফলাফল" sub="কোন পরীক্ষার ফলাফল তৈরি আছে" />
      <StatGrid
        stats={[
          { label: 'মোট পরীক্ষা', value: toBn(summaries.length) },
          { label: 'মার্ক আছে', value: toBn(readyCount) },
          { label: 'মার্ক নেই', value: toBn(summaries.length - readyCount) },
        ]}
      />
      <ExamSummaryList
        summaries={summaries}
        readyText="ফলাফল আছে"
        emptyText="মার্ক এন্ট্রি হয়নি — ফলাফল তৈরি হয়নি"
      />
      <NoteCard text="শিক্ষার্থী/অভিভাবক পাবলিক পোর্টালে শিক্ষার্থীর আইডি দিয়ে ফলাফল দেখেন। সেই পোর্টাল আগের মতোই আছে — এখানে শুধু কোন পরীক্ষার মার্ক তৈরি আছে তা দেখানো হচ্ছে।" />
      <DesktopDoor onDesktop={onDesktop} tab="web_results" label="ওয়েব ফলাফলের বিস্তারিত" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. ফলাফল অ্যানালিটিক্স — per-exam counts and honest average % from the
//    marks in hand (present students only, entry-time full marks).
// ---------------------------------------------------------------------------

export function ExamAnalyticsPage({ onDesktop }: Batch5ResultsPageProps) {
  const { subjects, marks } = useApp();
  const { exams, years, activeYear, pickYear, activeExam, setPickedId } = useExamSelection();
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const examMarks = useMemo(
    () => (activeExam ? marks.filter((m) => m.examId === activeExam.id) : []),
    [marks, activeExam],
  );
  const absentCount = examMarks.filter((m) => m.isAbsent).length;
  const overallAvg = averagePercent(examMarks, subjectById);

  const subjectRows = useMemo(() => {
    const bySubject = new Map<string, MarkRecord[]>();
    for (const m of examMarks) {
      const list = bySubject.get(m.subjectId) || [];
      list.push(m);
      bySubject.set(m.subjectId, list);
    }
    return [...bySubject.entries()]
      .map(([subjectId, list]) => ({
        subject: subjectById.get(subjectId),
        subjectId,
        count: list.length,
        avg: averagePercent(list, subjectById),
      }))
      .sort((a, b) => b.count - a.count);
  }, [examMarks, subjectById]);

  return (
    <div className="space-y-4">
      <PageTitle
        icon={BarChart3}
        title="ফলাফল অ্যানালিটিক্স"
        sub="এন্ট্রি করা মার্ক থেকে হিসাব করা সারাংশ"
      />
      <ExamPicker exams={exams} years={years} activeYear={activeYear} onPickYear={pickYear} activeId={activeExam?.id || ''} onPick={setPickedId} />

      {!activeExam ? (
        <EmptyNote text="কোনো পরীক্ষা তৈরি করা হয়নি।" />
      ) : examMarks.length === 0 ? (
        <EmptyNote text={`${examName(activeExam)} পরীক্ষায় এখনো কোনো মার্ক এন্ট্রি হয়নি — অ্যানালিটিক্স দেখানোর কিছু নেই।`} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: 'মার্ক এন্ট্রি', value: toBn(examMarks.length) },
              {
                label: 'শিক্ষার্থী',
                value: toBn(new Set(examMarks.map((m) => m.studentId)).size),
              },
              { label: 'গড় (উপস্থিত)', value: pctLabel(overallAvg) },
            ]}
          />
          {absentCount > 0 && (
            <NoteCard
              text={`অনুপস্থিত হিসেবে চিহ্নিত ${toBn(absentCount)}টি মার্ক গড় হিসাব থেকে বাদ দেওয়া হয়েছে।`}
            />
          )}
          <section className={`${premiumCardCls} p-4 space-y-1`}>
            <p className={`${premiumSectionLabelCls} pb-2`}>বিষয় অনুযায়ী এন্ট্রি ও গড়</p>
            {subjectRows.map(({ subject, subjectId, count, avg }) => (
              <div
                key={subjectId}
                className="flex items-center justify-between gap-3 py-2.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-black truncate text-[#14201d] dark:text-white">
                    {subject ? subjectName(subject) : 'অজানা বিষয়'}
                  </p>
                  <p className={`text-[11px] font-semibold ${mutedCls}`}>
                    {toBn(count)}টি এন্ট্রি
                    {subject?.classLevel ? ` · ${subject.classLevel}` : ''}
                  </p>
                </div>
                <p className={`shrink-0 text-[14px] font-black ${premiumNumberCls}`}>
                  {pctLabel(avg)}
                </p>
              </div>
            ))}
          </section>
        </>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="exam_analytics" label="অ্যানালিটিক্সের বিস্তারিত" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. পাবলিক ফলাফল — public portal status summary only; the portal
//    itself is unchanged and is not re-rendered here.
// ---------------------------------------------------------------------------

export function PublicWebResultsPage({ onDesktop }: Batch5ResultsPageProps) {
  const summaries = useExamMarkSummaries();
  const readyCount = summaries.filter((s) => s.markCount > 0).length;

  return (
    <div className="space-y-4">
      <PageTitle
        icon={ClipboardList}
        title="পাবলিক ফলাফল"
        sub="পাবলিক পোর্টালে কোন পরীক্ষার ফলাফল পাওয়া যাবে"
      />
      <StatGrid
        stats={[
          { label: 'মোট পরীক্ষা', value: toBn(summaries.length) },
          { label: 'মার্ক আছে', value: toBn(readyCount) },
          { label: 'মার্ক নেই', value: toBn(summaries.length - readyCount) },
        ]}
      />
      <ExamSummaryList
        summaries={summaries}
        readyText="মার্ক আছে"
        emptyText="মার্ক এন্ট্রি হয়নি"
      />
      <NoteCard text="পাবলিক পোর্টাল আগের মতোই অপরিবর্তিত আছে — লগইন ছাড়াই শিক্ষার্থীর আইডি দিয়ে ফলাফল দেখা যায়। এই পেজ থেকে পোর্টালের কিছু বদলানো হয় না।" />
      <DesktopDoor
        onDesktop={onDesktop}
        tab="public_web_results"
        label="পাবলিক ফলাফলের বিস্তারিত"
      />
    </div>
  );
}
