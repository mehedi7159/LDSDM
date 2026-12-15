import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  TriangleAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { SchoolClass, Student } from '../../types';
import { toBengali } from '../../services/utils';
import { classNamesMatch } from '../../services/classNames';
import {
  getStudentMonthlySummaryFromRecords,
  isFridayDate,
  summarizeStudentRecords,
  type DailyStudentAttendanceRecord,
} from '../../services/dailyAttendanceService';

/**
 * Batch 5 attendance pages (15 Dec 2026) — dedicated mobile pages for
 * মাসিক হাজিরা শিট, পরীক্ষার মার্কশিটে সিঙ্ক and হাজিরা রিপোর্ট.
 *
 * Read-only on mobile: every figure comes from the recorded
 * dailyStudentAttendance array in context (Friday never counts, same
 * helpers as desktop). Nothing is invented — a student/class/day with
 * no records shows 'হাজিরা নেওয়া হয়নি' or '—', never ০%.
 * The exam sync WRITE stays behind the desktop door: desktop sync
 * overwrites each student's marksheet remark numbers AND remark text
 * for the chosen class+exam, so it needs the desktop review screen.
 */

export interface Batch5AttendancePageProps {
  /** Opens the desktop module in place (labelled print/edit door). */
  onDesktop?: (tab: string) => void;
}

// ---------------------------------------------------------------------------
// Shared premium tokens (same design system as Batch4Pages / StaffMobileApp)
// ---------------------------------------------------------------------------

const premiumCardCls =
  'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const premiumIconChipCls =
  'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)] dark:text-[var(--color-brand)]';
const premiumSectionLabelCls =
  'text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400';
const premiumNumberCls = 'tabular-nums tracking-tight text-[#14201d] dark:text-white';
const mutedCls = 'text-[#7a847e] dark:text-slate-400';
const titleCls = 'text-[#14201d] dark:text-white';
const subTextCls = 'text-[#5b6478] dark:text-slate-300';
const insetCls =
  'rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07]';
const ghostBtnCls =
  'w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black text-[#14201d] dark:text-[#e8ece9] cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-ring)]';

const chipCls = (active: boolean) =>
  `min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-ring)] ${
    active
      ? 'bg-[var(--color-brand)] text-white border-transparent dark:bg-[var(--color-brand)] dark:text-white dark:border-transparent'
      : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
  }`;

const toBn = (v: number | string) => toBengali(v);
const isStudentActive = (s: Student) =>
  (s.status === 'Active' || s.status === 'active') && !s.isFormer;
const studentName = (s: Student) => s.nameBn || s.name || 'নাম নেই';
const rollOf = (s: Student) => s.roll || s.rollNumber || '';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const monthLabel = (year: number, month: number) =>
  `${BN_MONTHS[month - 1] || '—'} ${toBn(year)}`;

/** Local civil date (YYYY-MM-DD) — never UTC, so Dhaka evenings stay today. */
const localDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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
        <h2 className={`text-[15px] font-black ${titleCls}`}>{title}</h2>
        {!!sub && <p className={`text-[12px] font-semibold ${mutedCls}`}>{sub}</p>}
      </div>
    </section>
  );
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>{children}</p>
  );
}

// ---------------------------------------------------------------------------
// Class options: configured classes first (in class order), then any
// classLevel still carried by active students but missing from setup.
// Matching is spelling-tolerant (classNamesMatch) like the rest of the app.
// ---------------------------------------------------------------------------

interface ClassOption {
  key: string;
  label: string;
  value: string;
  classId?: string;
  studentCount: number;
}

function buildClassOptions(classes: SchoolClass[], activeStudents: Student[]): ClassOption[] {
  const options: ClassOption[] = (classes || [])
    .filter((c) => c && c.status !== 'INACTIVE' && (c.name || c.nameBn))
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((c) => ({
      key: c.id || c.name,
      label: c.nameBn || c.name,
      value: c.name || c.nameBn || '',
      classId: c.id,
      studentCount: 0,
    }));
  const matchOf = (s: Student) =>
    options.find(
      (o) =>
        (o.classId && s.classId === o.classId) ||
        classNamesMatch(s.classLevel, o.value) ||
        classNamesMatch(s.classLevel, o.label),
    );
  activeStudents.forEach((s) => {
    const found = matchOf(s);
    if (found) {
      found.studentCount++;
    } else if (s.classLevel) {
      const extra = options.find((o) => o.value === s.classLevel);
      if (extra) extra.studentCount++;
      else
        options.push({
          key: `level-${s.classLevel}`,
          label: s.classLevel,
          value: s.classLevel,
          studentCount: 1,
        });
    }
  });
  return options;
}

const studentsOfClass = (activeStudents: Student[], option: ClassOption | null) =>
  !option
    ? []
    : activeStudents
        .filter(
          (s) =>
            (option.classId && s.classId === option.classId) ||
            classNamesMatch(s.classLevel, option.value) ||
            classNamesMatch(s.classLevel, option.label),
        )
        .sort((a, b) => {
          const ra = parseInt(rollOf(a), 10);
          const rb = parseInt(rollOf(b), 10);
          if (Number.isFinite(ra) && Number.isFinite(rb) && ra !== rb) return ra - rb;
          return studentName(a).localeCompare(studentName(b));
        });

function ClassChips({
  options,
  selectedKey,
  onSelect,
}: {
  options: ClassOption[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  if (options.length === 0) return <EmptyNote>কোনো শ্রেণি পাওয়া যায়নি।</EmptyNote>;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onSelect(o.key)}
          className={chipCls(o.key === selectedKey)}
        >
          {o.label} · {toBn(o.studentCount)}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. মাসিক হাজিরা শিট — month picker + class chips + per-student counts
//    from getStudentMonthlySummaryFromRecords (Friday excluded, late
//    counts toward the %). Printing the register is the desktop door.
// ---------------------------------------------------------------------------

export function MonthlyAttendanceSheetPage({ onDesktop }: Batch5AttendancePageProps) {
  const { students, classes, dailyStudentAttendance } = useApp();
  const records: DailyStudentAttendanceRecord[] = dailyStudentAttendance || [];
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const activeStudents = useMemo(
    () => (students || []).filter(isStudentActive),
    [students],
  );
  const options = useMemo(
    () => buildClassOptions(classes || [], activeStudents),
    [classes, activeStudents],
  );
  const selected =
    options.find((o) => o.key === selectedKey) ||
    options.find((o) => o.studentCount > 0) ||
    options[0] ||
    null;
  const classStudents = useMemo(
    () => studentsOfClass(activeStudents, selected),
    [activeStudents, selected],
  );

  const rows = useMemo(
    () =>
      classStudents.map((st) => ({
        student: st,
        summary: getStudentMonthlySummaryFromRecords(
          records,
          st.id,
          cursor.year,
          cursor.month,
        ),
      })),
    [classStudents, records, cursor],
  );
  const totals = rows.reduce(
    (acc, r) => ({
      working: acc.working + r.summary.workingDays,
      present: acc.present + r.summary.presentDays + r.summary.lateDays,
      recordedStudents: acc.recordedStudents + (r.summary.workingDays > 0 ? 1 : 0),
    }),
    { working: 0, present: 0, recordedStudents: 0 },
  );
  const classRate =
    totals.working > 0 ? Math.round((totals.present / totals.working) * 100) : null;

  const isCurrentMonth =
    cursor.year === now.getFullYear() && cursor.month === now.getMonth() + 1;
  const moveMonth = (delta: number) =>
    setCursor((c) => {
      const d = new Date(c.year, c.month - 1 + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });

  return (
    <div className="space-y-3">
      <PageTitle
        icon={CalendarDays}
        title="মাসিক হাজিরা শিট"
        sub={
          selected
            ? `${selected.label} · ${monthLabel(cursor.year, cursor.month)}`
            : monthLabel(cursor.year, cursor.month)
        }
      />

      <section className={`${premiumCardCls} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => moveMonth(-1)}
            aria-label="আগের মাস"
            className="w-11 h-11 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-all text-[#14201d] dark:text-[#e8ece9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-ring)]"
          >
            <ChevronLeft size={17} />
          </button>
          <p className={`text-sm font-black ${titleCls}`}>
            {monthLabel(cursor.year, cursor.month)}
            {isCurrentMonth && (
              <span className={`text-[11px] font-bold ${mutedCls}`}> (চলতি মাস)</span>
            )}
          </p>
          <button
            type="button"
            onClick={() => moveMonth(1)}
            disabled={isCurrentMonth}
            aria-label="পরের মাস"
            className="w-11 h-11 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-all text-[#14201d] dark:text-[#e8ece9] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-ring)]"
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <ClassChips options={options} selectedKey={selected?.key || null} onSelect={setSelectedKey} />
        <div className={`${insetCls} p-3.5 flex items-center justify-between gap-3`}>
          <div className="min-w-0">
            <p className={premiumSectionLabelCls}>শ্রেণির হাজিরা</p>
            <p className={`text-[12px] font-semibold mt-0.5 ${subTextCls}`}>
              {totals.working > 0
                ? `${toBn(totals.recordedStudents)}/${toBn(classStudents.length)} জনের রেকর্ড আছে · মোট ${toBn(totals.working)}টি দিনের রেকর্ড`
                : 'এই মাসে হাজিরা নেওয়া হয়নি'}
            </p>
          </div>
          <p className={`text-[22px] font-black shrink-0 ${premiumNumberCls}`}>
            {classRate === null ? '—' : `${toBn(classRate)}%`}
          </p>
        </div>
        <p className={`text-[11px] font-semibold ${mutedCls}`}>
          শুক্রবারের রেকর্ড হিসাবে ধরা হয় না। দেরি হাজিরার মধ্যেই গণনা হয়।
        </p>
      </section>

      {classStudents.length === 0 && (
        <EmptyNote>এই শ্রেণিতে সক্রিয় শিক্ষার্থী নেই।</EmptyNote>
      )}
      {rows.map(({ student: st, summary: s }) => (
        <article key={st.id} className={`${premiumCardCls} p-4`}>
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] dark:bg-[var(--color-brand)] text-white font-bold flex items-center justify-center text-sm shrink-0">
              {studentName(st).charAt(0)}
            </span>
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-black truncate ${titleCls}`}>{studentName(st)}</p>
              <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
                রোল {rollOf(st) ? toBn(rollOf(st)) : '—'}
                {st.studentId ? ` · ID ${toBn(st.studentId)}` : ''}
              </p>
            </div>
            <p className={`text-[15px] font-black shrink-0 ${premiumNumberCls}`}>
              {s.workingDays > 0 ? `${toBn(s.percentage)}%` : '—'}
            </p>
          </div>
          {s.workingDays > 0 ? (
            <div className="flex flex-wrap gap-1.5 mt-3">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                হাজির {toBn(s.presentDays)}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                দেরি {toBn(s.lateDays)}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                অনুপস্থিত {toBn(s.absentDays)}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                ছুটি {toBn(s.leaveDays)}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#faf8f4] text-[#5b6478] dark:bg-white/5 dark:text-slate-300">
                রেকর্ড {toBn(s.workingDays)} দিন
              </span>
            </div>
          ) : (
            <p className={`text-[12px] font-bold mt-3 ${mutedCls}`}>হাজিরা নেওয়া হয়নি</p>
          )}
        </article>
      ))}

      <DesktopDoor onDesktop={onDesktop} tab="monthly_attendance_sheet" label="মাসিক শিট ছাপুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. পরীক্ষার মার্কশিটে সিঙ্ক — explain + real counts only. The write
//    itself is desktop-only: it overwrites remark numbers and the
//    remark text of a whole class for the chosen exam, with no
//    date-range limit (all recorded days, Friday excluded).
// ---------------------------------------------------------------------------

const EXAM_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'খসড়া',
  SCHEDULED: 'নির্ধারিত',
  MARKS_ENTRY: 'নম্বর তোলা চলছে',
  FINALIZED: 'চূড়ান্ত',
  ARCHIVED: 'সংরক্ষিত',
};

export function SyncExamAttendancePage({ onDesktop }: Batch5AttendancePageProps) {
  const { exams, remarks, dailyStudentAttendance } = useApp();
  const records: DailyStudentAttendanceRecord[] = dailyStudentAttendance || [];

  // Records the desktop sync would actually count (Friday excluded).
  const usable = useMemo(
    () => records.filter((r) => r && r.date && r.studentId && !isFridayDate(r.date)),
    [records],
  );
  const studentsWithRecords = useMemo(
    () => new Set(usable.map((r) => r.studentId)).size,
    [usable],
  );
  const dateRange = useMemo(() => {
    if (usable.length === 0) return null;
    const dates = usable.map((r) => r.date).sort();
    return { from: dates[0], to: dates[dates.length - 1] };
  }, [usable]);

  const examRows = useMemo(
    () =>
      (exams || []).map((exam) => {
        const examRemarks = (remarks || []).filter((r) => r.examId === exam.id);
        return {
          exam,
          remarkCount: examRemarks.length,
          withAttendance: examRemarks.filter(
            (r) => r.workingDays !== undefined && r.workingDays !== null,
          ).length,
        };
      }),
    [exams, remarks],
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Copy}
        title="পরীক্ষার মার্কশিটে সিঙ্ক"
        sub={
          usable.length > 0
            ? `দৈনিক হাজিরা রেকর্ড ${toBn(usable.length)}টি · ${toBn(studentsWithRecords)} জন শিক্ষার্থীর`
            : 'দৈনিক হাজিরা রেকর্ড নেই'
        }
      />

      <section className={`${premiumCardCls} p-4 space-y-2.5`}>
        <p className={premiumSectionLabelCls}>সিঙ্ক করলে কী হয়</p>
        <p className={`text-[13px] font-semibold leading-relaxed ${subTextCls}`}>
          ডেস্কটপে শ্রেণি ও পরীক্ষা বেছে সিঙ্ক দিলে, ওই শ্রেণির প্রতিটি শিক্ষার্থীর সব
          দৈনিক হাজিরা রেকর্ড (শুক্রবার বাদ, তারিখের সীমা নেই) থেকে কর্মদিবস, উপস্থিত
          (দেরিসহ) ও অনুপস্থিত (ছুটিসহ) গুনে ওই পরীক্ষার মার্কশিটের মন্তব্য অংশে
          বসিয়ে দেওয়া হয়।
        </p>
        <p className={`text-[13px] font-semibold leading-relaxed ${subTextCls}`}>
          মন্তব্যের লেখাও হাজিরার হার অনুযায়ী বদলে যায় — ৯০% বা বেশি হলে ‘খুব ভালো ও
          নিয়মিত’, ৭৫% বা বেশি হলে ‘সন্তোষজনক’, তার কম হলে ‘উপস্থিতি বৃদ্ধি প্রয়োজন’।
        </p>
        <div className="flex gap-2.5 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
          <TriangleAlert size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
          <p className="text-[12px] font-bold leading-relaxed text-amber-800 dark:text-amber-200">
            সিঙ্কে আগের হাতে-লেখা সংখ্যা ও মন্তব্য বদলে যাবে। তাই মোবাইল থেকে সিঙ্ক
            করা হয় না — ডেস্কটপে তালিকা যাচাই করে তারপর সিঙ্ক করুন।
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className={`${insetCls} p-3.5`}>
            <p className={premiumSectionLabelCls}>হাজিরা রেকর্ড</p>
            <p className={`text-[17px] font-black mt-1 ${premiumNumberCls}`}>
              {usable.length > 0 ? `${toBn(usable.length)}টি` : '—'}
            </p>
            <p className={`text-[11px] font-semibold ${mutedCls}`}>
              {dateRange
                ? `${toBn(dateRange.from)} থেকে ${toBn(dateRange.to)}`
                : 'হাজিরা নেওয়া হয়নি'}
            </p>
          </div>
          <div className={`${insetCls} p-3.5`}>
            <p className={premiumSectionLabelCls}>পরীক্ষা</p>
            <p className={`text-[17px] font-black mt-1 ${premiumNumberCls}`}>
              {examRows.length > 0 ? `${toBn(examRows.length)}টি` : '—'}
            </p>
            <p className={`text-[11px] font-semibold ${mutedCls}`}>
              {examRows.length > 0 ? 'নিচে তালিকা দেখুন' : 'কোনো পরীক্ষা তৈরি হয়নি'}
            </p>
          </div>
        </div>
      </section>

      <p className={premiumSectionLabelCls}>পরীক্ষা অনুযায়ী মার্কশিটের অবস্থা</p>
      {examRows.length === 0 && <EmptyNote>কোনো পরীক্ষা পাওয়া যায়নি।</EmptyNote>}
      {examRows.map(({ exam, remarkCount, withAttendance }) => (
        <article key={exam.id} className={`${premiumCardCls} p-4 space-y-2`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-sm font-black truncate ${titleCls}`}>
                {exam.nameBn || exam.name || 'পরীক্ষা'}
              </p>
              <p className={`text-[11px] font-semibold ${mutedCls}`}>
                {exam.academicYear ? `শিক্ষাবর্ষ ${toBn(exam.academicYear)}` : 'শিক্ষাবর্ষ —'}
                {exam.startDate
                  ? ` · ${toBn(exam.startDate)}${exam.endDate ? ` – ${toBn(exam.endDate)}` : ''}`
                  : ' · তারিখ —'}
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-[#faf8f4] text-[#5b6478] dark:bg-white/5 dark:text-slate-300">
              {exam.status ? EXAM_STATUS_LABEL[exam.status] || exam.status : 'অবস্থা —'}
            </span>
          </div>
          <p className={`text-[12px] font-semibold ${subTextCls}`}>
            {remarkCount > 0
              ? `মার্কশিটে মন্তব্য আছে ${toBn(remarkCount)} জনের · হাজিরার সংখ্যা বসানো আছে ${toBn(withAttendance)} জনের`
              : 'এই পরীক্ষার মার্কশিটে এখনো কারো মন্তব্য/হাজিরা বসানো হয়নি'}
          </p>
        </article>
      ))}

      <DesktopDoor onDesktop={onDesktop} tab="sync_exam_attendance" label="সিঙ্ক করুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. হাজিরা রিপোর্ট — today summary, this-month class-wise %, lowest
//    attendance students this month. Recorded data only; detailed and
//    print reports stay behind the desktop door.
// ---------------------------------------------------------------------------

export function AttendanceReportsPage({ onDesktop }: Batch5AttendancePageProps) {
  const { students, classes, dailyStudentAttendance } = useApp();
  const records: DailyStudentAttendanceRecord[] = dailyStudentAttendance || [];
  const now = new Date();
  const todayStr = localDateStr(now);
  const monthPrefix = todayStr.slice(0, 7);

  const activeStudents = useMemo(
    () => (students || []).filter(isStudentActive),
    [students],
  );
  const activeIds = useMemo(
    () => new Set(activeStudents.map((s) => s.id)),
    [activeStudents],
  );
  const options = useMemo(
    () => buildClassOptions(classes || [], activeStudents),
    [classes, activeStudents],
  );
  const classKeyOf = useMemo(() => {
    const map = new Map<string, string>();
    options.forEach((o) =>
      studentsOfClass(activeStudents, o).forEach((s) => {
        if (!map.has(s.id)) map.set(s.id, o.key);
      }),
    );
    return map;
  }, [options, activeStudents]);

  // Today: same recorded-only summary helper as desktop, over active
  // students' records only.
  const today = useMemo(
    () =>
      summarizeStudentRecords(
        records.filter((r) => r && activeIds.has(r.studentId)),
        todayStr,
      ),
    [records, activeIds, todayStr],
  );
  const todayTaken = today.totalStudents > 0;

  // This month, one pass: per-class and per-student aggregates.
  const month = useMemo(() => {
    const perClass = new Map<
      string,
      { total: number; present: number; days: Set<string>; students: Set<string> }
    >();
    const perStudent = new Map<
      string,
      { working: number; present: number; absent: number; leave: number }
    >();
    records.forEach((r) => {
      if (!r || !r.date?.startsWith(monthPrefix) || isFridayDate(r.date)) return;
      if (!activeIds.has(r.studentId)) return;
      const present = r.status === 'PRESENT' || r.status === 'LATE';
      const key = classKeyOf.get(r.studentId);
      if (key) {
        const c = perClass.get(key) || {
          total: 0,
          present: 0,
          days: new Set<string>(),
          students: new Set<string>(),
        };
        c.total++;
        if (present) c.present++;
        c.days.add(r.date);
        c.students.add(r.studentId);
        perClass.set(key, c);
      }
      const s = perStudent.get(r.studentId) || {
        working: 0,
        present: 0,
        absent: 0,
        leave: 0,
      };
      s.working++;
      if (present) s.present++;
      if (r.status === 'ABSENT') s.absent++;
      if (r.status === 'LEAVE') s.leave++;
      perStudent.set(r.studentId, s);
    });
    return { perClass, perStudent };
  }, [records, activeIds, classKeyOf, monthPrefix]);

  const lowest = useMemo(
    () =>
      activeStudents
        .map((st) => ({ student: st, agg: month.perStudent.get(st.id) }))
        .filter(
          (r): r is { student: Student; agg: NonNullable<typeof r.agg> } =>
            !!r.agg && r.agg.working > 0,
        )
        .map((r) => ({
          ...r,
          rate: Math.round((r.agg.present / r.agg.working) * 100),
        }))
        .sort((a, b) => a.rate - b.rate || b.agg.working - a.agg.working)
        .slice(0, 10),
    [activeStudents, month],
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={BarChart3}
        title="হাজিরা রিপোর্ট"
        sub={`${monthLabel(now.getFullYear(), now.getMonth() + 1)} · শুধু রেকর্ড করা হাজিরা থেকে`}
      />

      <section className={`${premiumCardCls} p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <p className={premiumSectionLabelCls}>আজকের হাজিরা · {toBn(todayStr)}</p>
          <p className={`text-[22px] font-black shrink-0 ${premiumNumberCls}`}>
            {todayTaken ? `${toBn(today.attendancePercentage)}%` : '—'}
          </p>
        </div>
        {todayTaken ? (
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'হাজির', value: today.presentCount, cls: 'text-emerald-700 dark:text-emerald-300' },
              { label: 'দেরি', value: today.lateCount, cls: 'text-amber-700 dark:text-amber-300' },
              { label: 'অনুপস্থিত', value: today.absentCount, cls: 'text-rose-700 dark:text-rose-300' },
              { label: 'ছুটি', value: today.leaveCount, cls: 'text-sky-700 dark:text-sky-300' },
            ].map((cell) => (
              <div key={cell.label} className={`${insetCls} p-3 text-center`}>
                <p className={`text-[16px] font-black tabular-nums ${cell.cls}`}>
                  {toBn(cell.value)}
                </p>
                <p className={`text-[10px] font-bold mt-0.5 ${mutedCls}`}>{cell.label}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className={`text-[13px] font-bold ${subTextCls}`}>আজ হাজিরা নেওয়া হয়নি</p>
        )}
        {todayTaken && (
          <p className={`text-[11px] font-semibold ${mutedCls}`}>
            রেকর্ড আছে {toBn(today.totalStudents)} জনের · সক্রিয় শিক্ষার্থী{' '}
            {toBn(activeStudents.length)} জন
          </p>
        )}
      </section>

      <section className={`${premiumCardCls} p-4 space-y-2.5`}>
        <p className={premiumSectionLabelCls}>
          এই মাসে শ্রেণি অনুযায়ী হাজিরা
        </p>
        {options.length === 0 && <EmptyNote>কোনো শ্রেণি পাওয়া যায়নি।</EmptyNote>}
        {options.map((o) => {
          const c = month.perClass.get(o.key);
          const rate =
            c && c.total > 0 ? Math.round((c.present / c.total) * 100) : null;
          return (
            <div
              key={o.key}
              className="flex items-center gap-3 py-2 border-b border-[#f0ece3] dark:border-white/[0.05] last:border-b-0 last:pb-0"
            >
              <div className="flex-1 min-w-0">
                <p className={`text-[13px] font-black truncate ${titleCls}`}>{o.label}</p>
                <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
                  {c && c.total > 0
                    ? `${toBn(c.days.size)} দিনের রেকর্ড · ${toBn(c.students.size)}/${toBn(o.studentCount)} জনের হাজিরা আছে`
                    : 'হাজিরা নেওয়া হয়নি'}
                </p>
                {rate !== null && (
                  <div className="h-1.5 rounded-full bg-[#f0ece3] dark:bg-white/10 mt-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--color-brand)] dark:bg-[var(--color-brand)]"
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                )}
              </div>
              <p className={`text-[15px] font-black shrink-0 ${premiumNumberCls}`}>
                {rate === null ? '—' : `${toBn(rate)}%`}
              </p>
            </div>
          );
        })}
      </section>

      <p className={premiumSectionLabelCls}>এই মাসে সবচেয়ে কম হাজিরা</p>
      {lowest.length === 0 && (
        <EmptyNote>এই মাসে হাজিরা নেওয়া হয়নি — তাই তালিকা নেই।</EmptyNote>
      )}
      {lowest.map(({ student: st, agg, rate }) => (
        <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          <span className="w-11 h-11 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 font-bold flex items-center justify-center text-sm shrink-0 text-[#14201d] dark:text-white">
            {studentName(st).charAt(0)}
          </span>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-black truncate ${titleCls}`}>{studentName(st)}</p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              {st.classLevel || 'শ্রেণি —'} · রোল {rollOf(st) ? toBn(rollOf(st)) : '—'} ·
              হাজির {toBn(agg.present)}/{toBn(agg.working)} দিন · অনুপস্থিত{' '}
              {toBn(agg.absent)} · ছুটি {toBn(agg.leave)}
            </p>
          </div>
          <span className="text-[12px] font-black px-2.5 py-1 rounded-full shrink-0 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            {toBn(rate)}%
          </span>
        </article>
      ))}
      {lowest.length > 0 && (
        <p className={`text-[11px] font-semibold px-1 ${mutedCls}`}>
          শুধু যাদের এই মাসে হাজিরার রেকর্ড আছে তাদের মধ্য থেকে — রেকর্ডের দিন কম হলে
          হার বদলাতে পারে।
        </p>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="attendance_reports" label="বিস্তারিত রিপোর্ট ও ছাপুন" />
    </div>
  );
}
