import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  CreditCard,
  Phone,
  Search,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AcademicTeacher, SchoolClass, Student } from '../../types';
import { toBengali } from '../../services/utils';
import { classNamesMatch } from '../../services/classNames';
import { studentIdHistoryOf } from '../../services/studentIdRule';

/**
 * Batch 5 native mobile pages (students) — শ্রেণি উত্তরণ,
 * শিক্ষার্থী রিপোর্ট, আইডি কার্ড, স্টাফ আইডি কার্ড.
 *
 * Read-only previews from real context data. Promotion is preview
 * counts only — the bulk write stays on desktop behind the labelled
 * door; printing ID cards likewise. No invented data: a missing
 * field shows '—' or an honest empty state.
 *
 * Design: the shared premium tokens from Batch4Pages (white/dark
 * cards, hairline borders, accent var(--color-brand), dark parity).
 */

export interface Batch5PageProps {
  /** Opens the desktop module in place (labelled deep-edit/print door). */
  onDesktop?: (tab: string) => void;
}

// ---------------------------------------------------------------------------
// Shared premium tokens (copied from Batch4Pages — one design system)
// ---------------------------------------------------------------------------

const premiumCardCls =
  'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)] dark:shadow-none';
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
      ? 'bg-[var(--color-brand)] text-white border-transparent'
      : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
  }`;

const toBn = (v: number | string) => toBengali(v);
const isStudentActive = (s: Student) =>
  (s.status === 'Active' || s.status === 'active') && !s.isFormer;
const isStudentFormer = (s: Student) => !!s.isFormer || s.status === 'Former';
const studentName = (s: Student) => s.nameBn || s.name || 'নাম নেই';
const teacherName = (t: AcademicTeacher) => t.nameBn || t.name || 'নাম নেই';
const classLabel = (c: SchoolClass) => c.nameBn || c.displayName || c.name;

/** Labelled deep-edit/print door to the desktop module (Batch4 pattern). */
function DesktopDoor({
  onDesktop,
  tab,
  label,
  suffix = 'সম্পাদনা',
}: {
  onDesktop?: (tab: string) => void;
  tab: string;
  label: string;
  suffix?: string;
}) {
  return (
    <button
      type="button"
      disabled={!onDesktop}
      onClick={() => onDesktop?.(tab)}
      className={ghostBtnCls}
    >
      <span>
        {label} · ডেস্কটপে {suffix}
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

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8] dark:text-slate-500" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[48px] pl-10 pr-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-sm font-medium text-[#14201d] dark:text-[#e8ece9] placeholder:text-[#8a93a8] dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
      />
    </div>
  );
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>{children}</p>
  );
}

// ---------------------------------------------------------------------------
// Class rows shared by promotion + reports: classes in their saved order
// (order, then level — same hierarchy the desktop promotion uses), active
// counts matched by classId or either class-name spelling. Active students
// whose classLevel matches no saved class keep their own row, next class
// unknown — never dropped, never guessed.
// ---------------------------------------------------------------------------

interface ClassRow {
  key: string;
  label: string;
  count: number;
  nextLabel: string | null;
  isLast: boolean;
}

function buildClassRows(active: Student[], classes: SchoolClass[]): ClassRow[] {
  const sorted = [...classes].sort((a, b) => {
    const orderA = a.order !== undefined ? a.order : a.level !== undefined ? a.level : 999;
    const orderB = b.order !== undefined ? b.order : b.level !== undefined ? b.level : 999;
    return orderA - orderB;
  });
  const matchesClass = (s: Student, c: SchoolClass) =>
    (!!s.classId && s.classId === c.id) ||
    classNamesMatch(s.classLevel, c.name) ||
    classNamesMatch(s.classLevel, c.nameBn) ||
    classNamesMatch(s.classLevel, c.displayName);

  const rows: ClassRow[] = sorted.map((c, i) => ({
    key: c.id,
    label: classLabel(c),
    count: active.filter((s) => matchesClass(s, c)).length,
    nextLabel: i < sorted.length - 1 ? classLabel(sorted[i + 1]) : null,
    isLast: i === sorted.length - 1,
  }));

  const orphans = active.filter((s) => !sorted.some((c) => matchesClass(s, c)));
  const orphanCounts = new Map<string, number>();
  for (const s of orphans) {
    const label = String(s.classLevel || '').trim() || 'শ্রেণি নেই';
    orphanCounts.set(label, (orphanCounts.get(label) || 0) + 1);
  }
  for (const [label, count] of orphanCounts) {
    rows.push({ key: `orphan-${label}`, label, count, nextLabel: null, isLast: false });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 1. শ্রেণি উত্তরণ — preview counts only. The actual promotion (bulk
//    class change) is a desktop door; nothing is written from here.
// ---------------------------------------------------------------------------

export function PromotionPage({ onDesktop }: Batch5PageProps) {
  const { students, classes } = useApp();
  const active = useMemo(() => students.filter(isStudentActive), [students]);
  const rows = useMemo(() => buildClassRows(active, classes), [active, classes]);

  return (
    <div className="space-y-3">
      <PageTitle
        icon={TrendingUp}
        title="শ্রেণি উত্তরণ"
        sub={`সক্রিয় শিক্ষার্থী ${toBn(active.length)} জন`}
      />
      <p className={`text-[12px] font-semibold px-1 ${mutedCls}`}>
        মোবাইলে শুধু শ্রেণিভিত্তিক সংখ্যা দেখা যাবে। উত্তরণ সম্পন্ন করা ডেস্কটপ থেকে করুন।
      </p>

      {active.length === 0 && <EmptyNote>সক্রিয় শিক্ষার্থী নেই।</EmptyNote>}
      {active.length > 0 && rows.length === 0 && (
        <EmptyNote>কোনো শ্রেণি সেট করা নেই।</EmptyNote>
      )}
      {rows.map((row) => (
        <article key={row.key} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
              {row.label}
            </p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls} flex items-center gap-1`}>
              {row.nextLabel ? (
                <>
                  পরের শ্রেণি
                  <ArrowRight size={11} className="shrink-0 text-[#7a847e] dark:text-slate-400" />
                  <span className="truncate">{row.nextLabel}</span>
                </>
              ) : row.isLast ? (
                'শেষ শ্রেণি'
              ) : (
                'পরের শ্রেণি জানা নেই'
              )}
            </p>
          </div>
          <p className={`text-right shrink-0 ${premiumNumberCls}`}>
            <span className="block text-[17px] font-black">{toBn(row.count)}</span>
            <span className={`block text-[10px] font-bold ${mutedCls}`}>জন</span>
          </p>
        </article>
      ))}

      <DesktopDoor onDesktop={onDesktop} tab="promotion" label="উত্তরণ সম্পন্ন করুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. শিক্ষার্থী রিপোর্ট — totals, class-wise active counts, gender split
//    and missing guardian phones, all from the live student list.
// ---------------------------------------------------------------------------

export function StudentReportsPage({ onDesktop }: Batch5PageProps) {
  const { students, classes } = useApp();

  const active = useMemo(() => students.filter(isStudentActive), [students]);
  const formerCount = students.filter(isStudentFormer).length;
  // Partition: everyone not active and not former is inactive, so the
  // four numbers always add up to the total.
  const inactiveCount = students.length - active.length - formerCount;
  const rows = useMemo(() => buildClassRows(active, classes), [active, classes]);
  const maxCount = Math.max(1, ...rows.map((r) => r.count));

  const boys = active.filter((s) => s.gender === 'male').length;
  const girls = active.filter((s) => s.gender === 'female').length;
  const genderUnknown = active.length - boys - girls;
  const phoneMissing = active.filter((s) => !String(s.guardianPhone || '').trim()).length;

  const stats: { label: string; value: number }[] = [
    { label: 'মোট শিক্ষার্থী', value: students.length },
    { label: 'সক্রিয়', value: active.length },
    { label: 'নিষ্ক্রিয়', value: inactiveCount },
    { label: 'সাবেক', value: formerCount },
  ];

  return (
    <div className="space-y-3">
      <PageTitle
        icon={BarChart3}
        title="শিক্ষার্থী রিপোর্ট"
        sub={`মোট ${toBn(students.length)} জন · সক্রিয় ${toBn(active.length)} জন`}
      />

      <div className="grid grid-cols-2 gap-3">
        {stats.map((stat) => (
          <section key={stat.label} className={`${premiumCardCls} p-4`}>
            <p className={`text-[22px] font-black ${premiumNumberCls}`}>{toBn(stat.value)}</p>
            <p className={`text-[11px] font-bold ${mutedCls}`}>{stat.label}</p>
          </section>
        ))}
      </div>

      <p className={premiumSectionLabelCls}>শ্রেণিভিত্তিক সক্রিয় শিক্ষার্থী</p>
      {rows.length === 0 && <EmptyNote>কোনো শ্রেণি সেট করা নেই।</EmptyNote>}
      {rows.map((row) => (
        <article key={row.key} className={`${premiumCardCls} p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
              {row.label}
            </p>
            <p className={`text-[13px] font-black shrink-0 ${premiumNumberCls}`}>
              {toBn(row.count)} জন
            </p>
          </div>
          <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--color-brand)]"
              style={{ width: `${Math.round((row.count / maxCount) * 100)}%` }}
            />
          </div>
        </article>
      ))}

      <p className={premiumSectionLabelCls}>ছাত্র / ছাত্রী (সক্রিয়)</p>
      <section className={`${premiumCardCls} p-4 space-y-2`}>
        {active.length === 0 ? (
          <p className={`text-[12px] font-semibold ${mutedCls}`}>সক্রিয় শিক্ষার্থী নেই।</p>
        ) : boys + girls === 0 ? (
          <p className={`text-[12px] font-semibold ${mutedCls}`}>
            কারো লিঙ্গের তথ্য দেওয়া নেই।
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">
              <span>ছাত্র</span>
              <span className={premiumNumberCls}>{toBn(boys)} জন</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">
              <span>ছাত্রী</span>
              <span className={premiumNumberCls}>{toBn(girls)} জন</span>
            </div>
            {genderUnknown > 0 && (
              <div className="flex items-center justify-between gap-3 text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">
                <span>তথ্য নেই</span>
                <span className={premiumNumberCls}>{toBn(genderUnknown)} জন</span>
              </div>
            )}
          </>
        )}
      </section>

      <section className={`${premiumCardCls} p-4 flex items-center gap-3`}>
        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
          <Phone size={18} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-[#14201d] dark:text-white">
            অভিভাবকের মোবাইল নেই
          </p>
          <p className={`text-[11px] font-semibold ${mutedCls}`}>
            সক্রিয় শিক্ষার্থীদের মধ্যে
          </p>
        </div>
        <p className={`text-[17px] font-black shrink-0 ${premiumNumberCls}`}>
          {toBn(phoneMissing)} জন
        </p>
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="student_reports" label="বিস্তারিত রিপোর্ট" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. আইডি কার্ড — search + class chips, card previews of active
//    students; printing stays on desktop.
// ---------------------------------------------------------------------------

export function StudentIdCardsPage({ onDesktop }: Batch5PageProps) {
  const { students, classes } = useApp();
  const [query, setQuery] = useState('');
  const [selectedClass, setSelectedClass] = useState<string | null>(null);

  const active = useMemo(() => students.filter(isStudentActive), [students]);
  const rows = useMemo(
    () => buildClassRows(active, classes).filter((r) => r.count > 0),
    [active, classes],
  );

  const q = query.trim().toLowerCase();
  const matches = active
    .filter((s) => {
      if (selectedClass) {
        const row = rows.find((r) => r.key === selectedClass);
        if (!row) return false;
        const cls = classes.find((c) => c.id === selectedClass);
        const inClass = cls
          ? (!!s.classId && s.classId === cls.id) ||
            classNamesMatch(s.classLevel, cls.name) ||
            classNamesMatch(s.classLevel, cls.nameBn) ||
            classNamesMatch(s.classLevel, cls.displayName)
          : String(s.classLevel || '').trim() === row.label ||
            (row.label === 'শ্রেণি নেই' && !String(s.classLevel || '').trim());
        if (!inClass) return false;
      }
      if (!q) return true;
      return (
        String(s.nameBn || '').includes(query.trim()) ||
        String(s.name || '').toLowerCase().includes(q) ||
        studentIdHistoryOf(s).some(id => id.toLowerCase().includes(q)) ||
        String(s.studentCode || '').toLowerCase().includes(q) ||
        String(s.roll || s.rollNumber || '') === q
      );
    })
    .sort((a, b) => {
      const rollA = parseInt(String(a.roll || a.rollNumber || ''), 10);
      const rollB = parseInt(String(b.roll || b.rollNumber || ''), 10);
      if (!Number.isNaN(rollA) && !Number.isNaN(rollB) && rollA !== rollB) return rollA - rollB;
      return studentName(a).localeCompare(studentName(b));
    });

  return (
    <div className="space-y-3">
      <PageTitle
        icon={CreditCard}
        title="আইডি কার্ড"
        sub={`সক্রিয় শিক্ষার্থী ${toBn(active.length)} জন`}
      />
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder="নাম, আইডি বা রোল দিয়ে খুঁজুন..."
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedClass(null)}
          className={chipCls(selectedClass === null)}
        >
          সব শ্রেণি
        </button>
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={() => setSelectedClass(selectedClass === row.key ? null : row.key)}
            className={chipCls(selectedClass === row.key)}
          >
            {row.label} · {toBn(row.count)}
          </button>
        ))}
      </div>

      <p className={premiumSectionLabelCls}>
        কার্ডের প্রিভিউ · {toBn(matches.length)} জন
      </p>
      {active.length === 0 && <EmptyNote>সক্রিয় শিক্ষার্থী নেই।</EmptyNote>}
      {active.length > 0 && matches.length === 0 && (
        <EmptyNote>কোনো শিক্ষার্থী পাওয়া যায়নি।</EmptyNote>
      )}
      {matches.slice(0, 100).map((st) => (
        <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          {st.photoUrl ? (
            <img
              src={st.photoUrl}
              alt=""
              className="w-11 h-11 rounded-full object-cover shrink-0 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
            />
          ) : (
            <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] dark:bg-[var(--color-brand)] text-white dark:text-white font-bold flex items-center justify-center text-sm shrink-0">
              {studentName(st).charAt(0)}
            </span>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
              {studentName(st)}
            </p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              {st.classLevel || 'শ্রেণি নেই'} · রোল {toBn(st.roll || st.rollNumber || '—')}
            </p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              ID {toBn(st.studentId || st.studentCode || '—')}
            </p>
          </div>
        </article>
      ))}
      {matches.length > 100 && (
        <p className={`text-center text-[11px] font-bold ${mutedCls}`}>
          প্রথম {toBn(100)} জন দেখানো হচ্ছে — শ্রেণি বেছে বা খুঁজে নির্দিষ্ট করুন।
        </p>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="student_id_cards" label="আইডি কার্ড" suffix="ছাপুন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. স্টাফ আইডি কার্ড — active teacher/staff card previews; printing
//    stays on desktop.
// ---------------------------------------------------------------------------

export function StaffIdCardsPage({ onDesktop }: Batch5PageProps) {
  const { teachers } = useApp();
  const activeStaff = useMemo(
    () =>
      teachers
        .filter((t) => t.status === 'ACTIVE')
        .sort((a, b) => teacherName(a).localeCompare(teacherName(b))),
    [teachers],
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Users}
        title="স্টাফ আইডি কার্ড"
        sub={`সক্রিয় শিক্ষক/কর্মী ${toBn(activeStaff.length)} জন`}
      />

      <p className={premiumSectionLabelCls}>কার্ডের প্রিভিউ</p>
      {activeStaff.length === 0 && <EmptyNote>সক্রিয় শিক্ষক/কর্মী নেই।</EmptyNote>}
      {activeStaff.map((t) => (
        <article key={t.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] dark:bg-[var(--color-brand)] text-white dark:text-white font-bold flex items-center justify-center text-sm shrink-0">
            {teacherName(t).charAt(0)}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
              {teacherName(t)}
            </p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              {t.designation || 'পদবি নেই'} · কোড {toBn(t.employeeCode || '—')}
            </p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls} flex items-center gap-1`}>
              <Phone size={11} className="shrink-0 text-[#7a847e] dark:text-slate-400" />
              {t.phone ? toBn(t.phone) : 'মোবাইল নেই'}
            </p>
          </div>
        </article>
      ))}

      <DesktopDoor onDesktop={onDesktop} tab="staff_id_cards" label="স্টাফ আইডি কার্ড" suffix="ছাপুন" />
    </div>
  );
}
