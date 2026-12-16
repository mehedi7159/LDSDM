import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronRight,
  ClipboardList,
  Copy,
  FileText,
  GraduationCap,
  LogOut,
  MessageCircle,
  Moon,
  Palette,
  Phone,
  Plus,
  Receipt,
  Search,
  SlidersHorizontal,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ACCENT_THEMES, CURATED_ACCENTS, useTheme } from '../../context/ThemeContext';
import type {
  AcademicTeacher,
  ClassFeeStructure,
  FinanceTransaction,
  SchoolProfile,
  Student,
  Subject,
  SyllabusItem,
} from '../../types';
import { generateVoucherNo, toBengali } from '../../services/utils';
import { classNamesMatch } from '../../services/classNames';
import {
  ASSIGNMENTS_CLOUD_FAILURE_MESSAGE,
  FEE_STRUCTURES_CLOUD_FAILURE_MESSAGE,
  RETRY_LABEL,
  SALARY_CLOUD_FAILURE_MESSAGE,
  SCHEDULE_CLOUD_FAILURE_MESSAGE,
  SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE,
} from '../../services/cloudConfirm';
import {
  DEFAULT_FEE_TYPES,
  enabledFeeTypes,
  structureAmounts,
  toLegacyFields,
} from '../../services/feeTypes';
import { academicScheduleService } from '../../services/academicScheduleService';
import { buildSmsLink, buildWhatsAppLink } from '../../services/guardianMessageRules';
import {
  generateStudentResultSmsData,
  getSmsDispatchLogs,
  getSmsGatewayConfig,
  isSmsGatewayConfigured,
  isValidMobileNumber,
  saveSmsDispatchLogs,
} from '../../services/smsNotificationService';

/**
 * Batch 4 native mobile pages (15 Dec 2026, Sagor: "koro" — TC,
 * teacher/subject + duty distribution, payroll, fee structure, my
 * settings, branding, SMS gateway, result SMS, syllabus).
 *
 * One dedicated mobile page per module — never the resized desktop
 * page. Deep print/edit work stays behind a labelled
 * 'ডেস্কটপে সম্পাদনা' door (onDesktop prop, wired by the coordinator
 * in StaffMobileApp).
 *
 * Write rules (same as every native mobile page):
 *  - ONLY existing context/service actions — no new write paths.
 *  - Instant local save, cloud confirm in the background; green
 *    success ONLY after the confirm lands, amber failure + Retry
 *    otherwise. Never a false "saved".
 *  - No invented data: no made-up TC numbers, no fake SMS sending
 *    (no gateway provider is chosen — WhatsApp / phone SMS links
 *    only, logged honestly as 'app_opened', never 'sent').
 *
 * Design: the shared premium tokens from StaffMobileApp (warm page,
 * white/dark cards, hairline borders, accent var(--color-brand),
 * Anek Bangla inherited from the shell, dark parity on every card).
 */

export interface Batch4PageProps {
  /** Opens the desktop module in place (labelled deep-edit door). */
  onDesktop?: (tab: string) => void;
  /** Logout door (MySettingsPage only). */
  onLogout?: () => void;
}

/** Desktop tab -> Bangla label for every batch-4 module. */
export const BATCH4_TABS: Record<string, string> = {
  student_tc: 'ছাড়পত্র (TC)',
  teacher_assignment: 'শিক্ষক ও বিষয় বণ্টন',
  staff_assignments: 'দায়িত্ব ও বিষয় বণ্টন',
  staff_payroll: 'বেতন ও পে-রোল',
  fee_structure: 'ফি কাঠামো',
  user_settings: 'আমার সেটিংস',
  branding_settings: 'ব্র্যান্ডিং',
  sms_gateway: 'SMS গেটওয়ে',
  result_sms: 'ফলাফল SMS',
  syllabus_planner: 'সিলেবাস ও পাঠ পরিকল্পনা',
};

// ---------------------------------------------------------------------------
// Shared premium tokens (copied from StaffMobileApp — one design system)
// ---------------------------------------------------------------------------

const premiumCardCls =
  'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const premiumIconChipCls = 'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]';
const premiumSectionLabelCls =
  'text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400';
const premiumNumberCls = 'tabular-nums tracking-tight text-[#14201d] dark:text-white';
const mutedCls = 'text-[#7a847e] dark:text-slate-400';
const inputCls =
  'w-full min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-semibold text-[#14201d] dark:text-[#e8ece9] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]';
const labelCls = 'block text-[12px] font-bold text-[#5b6478] dark:text-slate-300 mb-1.5';
const primaryBtnCls =
  'w-full min-h-[48px] rounded-2xl bg-[var(--color-brand)] text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';
const ghostBtnCls =
  'w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';

const chipCls = (active: boolean) =>
  `min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] ${
    active
      ? 'bg-[var(--color-brand)] text-white border-transparent'
      : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
  }`;

const toBn = (v: number | string) => toBengali(v);
const money = (n: number) => `৳${toBn((Number(n) || 0).toLocaleString('en-IN'))}`;
const isStudentActive = (s: Student) =>
  (s.status === 'Active' || s.status === 'active') && !s.isFormer;
const studentName = (s: Student) => s.nameBn || s.name || 'নাম নেই';
const teacherName = (t: AcademicTeacher) => t.nameBn || t.name || 'নাম নেই';
const subjectName = (s: Subject) => s.nameBn || s.name || 'বিষয়';

/** Plain-language confirm failure (timeout says so) — same shape as desktop. */
function confirmErrorMessage(
  result: { message?: string; rawMessage?: string },
  fallback: string,
): string {
  if (result.rawMessage?.includes('timed out')) {
    return 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।';
  }
  return result.message || fallback;
}

// ---------------------------------------------------------------------------
// Honest save banner: syncing -> green ONLY on cloud confirm, amber + Retry
// ---------------------------------------------------------------------------

type SavePhase =
  | { kind: 'idle' }
  | { kind: 'syncing'; note: string }
  | { kind: 'done'; note: string }
  | { kind: 'error'; message: string; retry: () => void };

function SaveBanner({ phase }: { phase: SavePhase }) {
  if (phase.kind === 'idle') return null;
  if (phase.kind === 'syncing') {
    return (
      <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-200 text-xs font-bold">
        {phase.note}
      </div>
    );
  }
  if (phase.kind === 'done') {
    return (
      <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
        <Check size={15} className="shrink-0" /> {phase.note}
      </div>
    );
  }
  return (
    <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
      <span>{phase.message}</span>
      <button
        type="button"
        onClick={phase.retry}
        className="self-start min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer active:scale-[0.98] transition-all"
      >
        {RETRY_LABEL}
      </button>
    </div>
  );
}

/** Labelled deep-edit/print door to the desktop module. */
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
        {label} · ডেস্কটপে সম্পাদনা
      </span>
      <ChevronRight size={15} className="shrink-0 text-[#7a847e]" />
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
      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[48px] pl-10 pr-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-sm font-medium text-[#14201d] dark:text-[#e8ece9] placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. ছাড়পত্র (TC) — search + issued-TC status list; issuing/printing is a
//    desktop door. The desktop modal mints the TC number and flips the
//    student to Former; mobile never invents a TC number and never
//    silently makes a student Former from a summary page.
// ---------------------------------------------------------------------------

export function TcPage({ onDesktop }: Batch4PageProps) {
  const { students } = useApp();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const former = useMemo(
    () =>
      students
        .filter((s) => s.isFormer || s.status === 'Former')
        .sort((a, b) => String(b.leavingDate || '').localeCompare(String(a.leavingDate || ''))),
    [students],
  );
  const withTc = former.filter((s) => (s.leavingReason || '').includes('ছাড়পত্র'));
  const q = query.trim().toLowerCase();
  const matches = q
    ? students
        .filter(
          (s) =>
            (s.nameBn || '').includes(query.trim()) ||
            (s.name || '').toLowerCase().includes(q) ||
            String(s.studentId || '').toLowerCase().includes(q) ||
            String(s.roll || s.rollNumber || '') === q,
        )
        .slice(0, 30)
    : [];
  const selected = selectedId ? students.find((s) => s.id === selectedId) || null : null;

  const tcStatus = (s: Student): { label: string; cls: string } => {
    if ((s.leavingReason || '').includes('ছাড়পত্র')) {
      return {
        label: 'ছাড়পত্র দেওয়া হয়েছে',
        cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      };
    }
    if (s.isFormer || s.status === 'Former') {
      return {
        label: 'সাবেক শিক্ষার্থী',
        cls: 'bg-[#faf8f4] text-[#7a847e] dark:bg-white/5 dark:text-slate-400',
      };
    }
    return {
      label: 'সক্রিয় — ছাড়পত্র হয়নি',
      cls: 'bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300',
    };
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={FileText}
        title="ছাড়পত্র (TC)"
        sub={`ছাড়পত্র দেওয়া হয়েছে ${toBn(withTc.length)} জন · সাবেক শিক্ষার্থী ${toBn(former.length)} জন`}
      />
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder="নাম, আইডি বা রোল দিয়ে শিক্ষার্থী খুঁজুন..."
      />
      {!q && (
        <p className={`text-center text-xs font-bold py-2 ${mutedCls}`}>
          শিক্ষার্থী খুঁজে তার ছাড়পত্রের অবস্থা দেখুন।
        </p>
      )}
      {q && matches.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>কোনো শিক্ষার্থী পাওয়া যায়নি।</p>
      )}
      {matches.map((st) => {
        const status = tcStatus(st);
        const open = selectedId === st.id;
        return (
          <article key={st.id} className={`${premiumCardCls} p-4 space-y-3`}>
            <button
              type="button"
              onClick={() => setSelectedId(open ? null : st.id)}
              className="w-full flex items-center gap-3 text-left cursor-pointer"
            >
              <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] text-white font-bold flex items-center justify-center text-sm shrink-0">
                {studentName(st).charAt(0)}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-black truncate text-[#14201d] dark:text-white">
                  {studentName(st)}
                </span>
                <span className={`block text-[11px] font-semibold truncate ${mutedCls}`}>
                  {st.classLevel} · রোল {toBn(st.roll || st.rollNumber || '—')}
                  {st.studentId ? ` · ID ${toBn(st.studentId)}` : ''}
                </span>
              </span>
              <span className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${status.cls}`}>
                {status.label}
              </span>
            </button>
            {open && selected && (
              <div className="space-y-2 text-[12px] font-semibold text-[#5b6478] dark:text-slate-300">
                {selected.leavingDate && (
                  <p>ছেড়েছেন: {toBn(selected.leavingDate)}</p>
                )}
                {selected.leavingReason && <p>কারণ: {selected.leavingReason}</p>}
                {!selected.leavingReason && isStudentActive(selected) && (
                  <p>
                    এই শিক্ষার্থীর এখনো ছাড়পত্র হয়নি। ছাড়পত্র দিলে শিক্ষার্থী সাবেক হয়ে যাবেন —
                    নম্বরসহ ছাড়পত্র তৈরি ও প্রিন্ট ডেস্কটপ থেকে করুন।
                  </p>
                )}
                <DesktopDoor onDesktop={onDesktop} tab="student_tc" label="ছাড়পত্র তৈরি ও প্রিন্ট" />
              </div>
            )}
          </article>
        );
      })}

      <p className={premiumSectionLabelCls}>দেওয়া ছাড়পত্রের তালিকা</p>
      {withTc.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>
          এখনো কারো ছাড়পত্র রেকর্ডে নেই।
        </p>
      )}
      {withTc.slice(0, 100).map((st) => (
        <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          <span className="w-11 h-11 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 font-bold flex items-center justify-center text-sm shrink-0 text-[#14201d] dark:text-white">
            {studentName(st).charAt(0)}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">{studentName(st)}</p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              {st.classLevel}
              {st.leavingDate ? ` · ${toBn(st.leavingDate)}` : ''}
              {st.leavingReason ? ` · ${st.leavingReason}` : ''}
            </p>
          </div>
        </article>
      ))}
      <DesktopDoor onDesktop={onDesktop} tab="student_tc" label="নতুন ছাড়পত্র ও প্রিন্ট" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Assignment save helper — assign/archive actions return void and the
// builder can refuse silently, so: mutate, wait one render tick for the
// context ref to catch up, VERIFY the expected active assignment really
// exists locally, then cloud-confirm. Success is claimed only after
// both. Retry re-confirms only (never a second assignment).
// ---------------------------------------------------------------------------

function useAssignmentSaver() {
  const [phase, setPhase] = useState<SavePhase>({ kind: 'idle' });
  const busyRef = useRef(false);

  const run = (
    mutate: () => void,
    verifyLocal: () => boolean,
    confirm: () => Promise<{ success: boolean; message?: string; rawMessage?: string }>,
    doneNote: string,
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    mutate();
    setPhase({ kind: 'syncing', note: 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' });
    const attempt = () => {
      if (!verifyLocal()) {
        busyRef.current = false;
        setPhase({
          kind: 'error',
          message: 'বণ্টন সংরক্ষণ হয়নি — তথ্য যাচাই করে আবার চেষ্টা করুন।',
          retry: () => run(() => {}, verifyLocal, confirm, doneNote),
        });
        return;
      }
      void confirm()
        .then((result) => {
          busyRef.current = false;
          if (result.success) {
            setPhase({ kind: 'done', note: doneNote });
          } else {
            setPhase({
              kind: 'error',
              message: confirmErrorMessage(result, ASSIGNMENTS_CLOUD_FAILURE_MESSAGE),
              retry: () => {
                busyRef.current = true;
                setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
                attempt();
              },
            });
          }
        })
        .catch(() => {
          busyRef.current = false;
          setPhase({
            kind: 'error',
            message: ASSIGNMENTS_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              busyRef.current = true;
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              attempt();
            },
          });
        });
    };
    // Let React flush the mutation into the context refs first.
    window.setTimeout(attempt, 80);
  };

  return { phase, run };
}

// ---------------------------------------------------------------------------
// 2. শিক্ষক ও বিষয় বণ্টন — by class: every subject, its teacher (or
//    highlighted unassigned), assign/change via the existing
//    assignTeacherToSubject + archiveTeacherSubjectAssignment actions
//    (same pair the desktop SubjectManager uses).
// ---------------------------------------------------------------------------

export function TeacherAssignmentPage({ onDesktop }: Batch4PageProps) {
  const {
    classes,
    subjects,
    teachers,
    academicYears,
    teacherSubjectAssignments,
    assignTeacherToSubject,
    archiveTeacherSubjectAssignment,
    confirmTeacherSubjectAssignmentsCloudSync,
  } = useApp();
  const saver = useAssignmentSaver();
  const assignmentsRef = useRef(teacherSubjectAssignments);
  useEffect(() => {
    assignmentsRef.current = teacherSubjectAssignments;
  }, [teacherSubjectAssignments]);

  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const [selectedClass, setSelectedClass] = useState('');
  const activeClass =
    selectedClass && classNames.includes(selectedClass) ? selectedClass : classNames[0] || '';
  const classObj = classes.find((c) => c.name === activeClass);
  const yearId = academicYears.find((y) => y.isCurrent)?.id || academicYears[0]?.id || 'ay_default';
  const activeTeachers = teachers.filter((t) => t.status === 'ACTIVE');
  const classSubjects = subjects.filter(
    (s) => classNamesMatch(s.classLevel, activeClass) && s.status !== 'INACTIVE',
  );

  const assignmentFor = (subjectId: string) =>
    teacherSubjectAssignments.find(
      (a) =>
        a.subjectId === subjectId &&
        (a.classId === classObj?.id || a.classId === activeClass) &&
        a.status === 'ACTIVE',
    );

  const unassignedCount = classSubjects.filter((s) => !assignmentFor(s.id)).length;
  const teachersWithoutDuty = activeTeachers.filter(
    (t) =>
      !teacherSubjectAssignments.some((a) => a.teacherId === t.id && a.status === 'ACTIVE') &&
      !(t.assignedSubjects && t.assignedSubjects.length > 0),
  );

  const handleAssign = (subject: Subject, teacherId: string) => {
    const existing = assignmentFor(subject.id);
    if ((existing?.teacherId || '') === teacherId) return;
    saver.run(
      () => {
        if (existing) archiveTeacherSubjectAssignment(existing.id);
        if (teacherId) {
          assignTeacherToSubject({
            academicYearId: yearId,
            classId: classObj?.id || activeClass,
            subjectId: subject.id,
            teacherId,
            status: 'ACTIVE',
          });
        }
      },
      () => {
        const now = assignmentsRef.current.find(
          (a) =>
            a.subjectId === subject.id &&
            (a.classId === classObj?.id || a.classId === activeClass) &&
            a.status === 'ACTIVE',
        );
        return teacherId ? now?.teacherId === teacherId : !now;
      },
      () => confirmTeacherSubjectAssignmentsCloudSync(),
      teacherId ? 'বিষয় বণ্টন cloud-এ সংরক্ষিত হয়েছে।' : 'বণ্টন তুলে নেওয়া cloud-এ সংরক্ষিত হয়েছে।',
    );
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Users}
        title="শিক্ষক ও বিষয় বণ্টন"
        sub={`${activeClass || 'শ্রেণি নেই'} · বণ্টন বাকি ${toBn(unassignedCount)}টি বিষয়`}
      />
      <SaveBanner phase={saver.phase} />
      <div className="flex flex-wrap gap-1.5">
        {classNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setSelectedClass(name)}
            className={chipCls(activeClass === name)}
          >
            {name}
          </button>
        ))}
      </div>

      {classSubjects.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>
          এই শ্রেণিতে কোনো বিষয় নেই।
        </p>
      )}
      {classSubjects.map((subject) => {
        const assignment = assignmentFor(subject.id);
        const assignedTeacher = assignment
          ? teachers.find((t) => t.id === assignment.teacherId)
          : null;
        return (
          <article
            key={subject.id}
            className={`${premiumCardCls} p-4 space-y-3 ${
              assignedTeacher ? '' : 'border-amber-300 dark:border-amber-500/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
                  {subjectName(subject)}
                </p>
                <p className={`text-[11px] font-semibold ${mutedCls}`}>
                  {subject.isOptional ? 'ঐচ্ছিক বিষয়' : 'আবশ্যিক বিষয়'} · পূর্ণমান {toBn(subject.fullMarks)}
                </p>
              </div>
              {assignedTeacher ? (
                <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  দায়িত্বপ্রাপ্ত
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300">
                  শিক্ষক দেওয়া হয়নি
                </span>
              )}
            </div>
            <select
              aria-label={`${subjectName(subject)}-এর শিক্ষক`}
              className={inputCls}
              value={assignment?.teacherId || ''}
              onChange={(e) => handleAssign(subject, e.target.value)}
            >
              <option value="">-- শিক্ষক নির্বাচন করুন --</option>
              {activeTeachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {teacherName(t)}
                  {t.designation ? ` (${t.designation})` : ''}
                </option>
              ))}
            </select>
          </article>
        );
      })}

      {teachersWithoutDuty.length > 0 && (
        <section className={`${premiumCardCls} p-5 space-y-2`}>
          <h3 className={premiumSectionLabelCls}>কোনো বিষয় পাননি</h3>
          {teachersWithoutDuty.map((t) => (
            <p key={t.id} className="text-[13px] font-bold text-[#d97706] dark:text-amber-300">
              {teacherName(t)}
              {t.designation ? ` · ${t.designation}` : ''}
            </p>
          ))}
        </section>
      )}
      <DesktopDoor onDesktop={onDesktop} tab="teacher_assignment" label="বিস্তারিত বণ্টন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. দায়িত্ব ও বিষয় বণ্টন — by teacher: workload list (subject duties +
//    class-teacher duty + recorded assigned classes/subjects), and the
//    class-teacher duty form via assignClassTeacher /
//    archiveClassTeacherAssignment (existing actions; desktop renders
//    the same SubjectManager assignment view for this tab).
// ---------------------------------------------------------------------------

export function StaffAssignmentsPage({ onDesktop }: Batch4PageProps) {
  const {
    classes,
    subjects,
    teachers,
    academicYears,
    teacherSubjectAssignments,
    classTeacherAssignments,
    assignClassTeacher,
    archiveClassTeacherAssignment,
    confirmClassTeacherAssignmentsCloudSync,
  } = useApp();
  const saver = useAssignmentSaver();
  const classTeacherRef = useRef(classTeacherAssignments);
  useEffect(() => {
    classTeacherRef.current = classTeacherAssignments;
  }, [classTeacherAssignments]);

  const [dutyClass, setDutyClass] = useState('');
  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const activeDutyClass =
    dutyClass && classNames.includes(dutyClass) ? dutyClass : classNames[0] || '';
  const dutyClassObj = classes.find((c) => c.name === activeDutyClass);
  const yearId = academicYears.find((y) => y.isCurrent)?.id || academicYears[0]?.id || 'ay_default';
  const activeTeachers = teachers.filter((t) => t.status === 'ACTIVE');

  const classTeacherFor = (classIdOrName: string, className: string) =>
    classTeacherAssignments.find(
      (a) => (a.classId === classIdOrName || a.classId === className) && a.status === 'ACTIVE',
    );
  const currentDuty = dutyClassObj
    ? classTeacherFor(dutyClassObj.id, dutyClassObj.name)
    : undefined;

  const handleDuty = (teacherId: string) => {
    if (!dutyClassObj) return;
    if ((currentDuty?.teacherId || '') === teacherId) return;
    saver.run(
      () => {
        if (currentDuty) archiveClassTeacherAssignment(currentDuty.id);
        if (teacherId) {
          assignClassTeacher({
            academicYearId: yearId,
            classId: dutyClassObj.id,
            teacherId,
            type: 'CLASS_TEACHER',
            status: 'ACTIVE',
          });
        }
      },
      () => {
        const now = classTeacherRef.current.find(
          (a) =>
            (a.classId === dutyClassObj.id || a.classId === dutyClassObj.name) &&
            a.status === 'ACTIVE',
        );
        return teacherId ? now?.teacherId === teacherId : !now;
      },
      () => confirmClassTeacherAssignmentsCloudSync(),
      teacherId
        ? 'শ্রেণি শিক্ষকের দায়িত্ব cloud-এ সংরক্ষিত হয়েছে।'
        : 'শ্রেণি শিক্ষকের দায়িত্ব তুলে নেওয়া cloud-এ সংরক্ষিত হয়েছে।',
    );
  };

  const dutiesOf = (t: AcademicTeacher) =>
    teacherSubjectAssignments.filter((a) => a.teacherId === t.id && a.status === 'ACTIVE');
  const classDutyOf = (t: AcademicTeacher) =>
    classTeacherAssignments.filter((a) => a.teacherId === t.id && a.status === 'ACTIVE');
  const classLabel = (classId: string) =>
    classes.find((c) => c.id === classId || c.name === classId)?.name || classId;

  return (
    <div className="space-y-3">
      <PageTitle
        icon={ClipboardList}
        title="দায়িত্ব ও বিষয় বণ্টন"
        sub={`শিক্ষক/কর্মী ${toBn(activeTeachers.length)} জন · শ্রেণি শিক্ষক দেওয়া ${toBn(
          classNames.filter((n) => {
            const c = classes.find((x) => x.name === n);
            return c && classTeacherFor(c.id, c.name);
          }).length,
        )}/${toBn(classNames.length)} শ্রেণিতে`}
      />
      <SaveBanner phase={saver.phase} />

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>শ্রেণি শিক্ষকের দায়িত্ব</h3>
        <div className="flex flex-wrap gap-1.5">
          {classNames.map((name) => {
            const c = classes.find((x) => x.name === name);
            const has = !!(c && classTeacherFor(c.id, c.name));
            return (
              <button
                key={name}
                type="button"
                onClick={() => setDutyClass(name)}
                className={chipCls(activeDutyClass === name)}
              >
                {name}
                {has ? '' : ' · নেই'}
              </button>
            );
          })}
        </div>
        <div>
          <label className={labelCls} htmlFor="batch4-duty-teacher">
            {activeDutyClass || 'শ্রেণি'} — শ্রেণি শিক্ষক
          </label>
          <select
            id="batch4-duty-teacher"
            className={inputCls}
            value={currentDuty?.teacherId || ''}
            onChange={(e) => handleDuty(e.target.value)}
          >
            <option value="">-- শ্রেণি শিক্ষক নির্বাচন করুন --</option>
            {activeTeachers.map((t) => (
              <option key={t.id} value={t.id}>
                {teacherName(t)}
                {t.designation ? ` (${t.designation})` : ''}
              </option>
            ))}
          </select>
        </div>
      </section>

      <p className={premiumSectionLabelCls}>শিক্ষকভিত্তিক দায়িত্ব</p>
      {activeTeachers.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>কোনো সক্রিয় শিক্ষক/কর্মী নেই।</p>
      )}
      {activeTeachers.map((t) => {
        const duties = dutiesOf(t);
        const classDuties = classDutyOf(t);
        const recordedClasses = t.assignedClasses || [];
        const recordedSubjects = t.assignedSubjects || [];
        const hasAny =
          duties.length > 0 ||
          classDuties.length > 0 ||
          recordedClasses.length > 0 ||
          recordedSubjects.length > 0;
        return (
          <article
            key={t.id}
            className={`${premiumCardCls} p-4 space-y-2 ${
              hasAny ? '' : 'border-amber-300 dark:border-amber-500/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
                  {teacherName(t)}
                </p>
                <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
                  {t.designation || 'পদবি নেই'}
                  {t.employeeCode ? ` · ${t.employeeCode}` : ''}
                </p>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${
                  hasAny
                    ? 'bg-[var(--color-brand-light)] text-[var(--color-brand)] dark:bg-white/5'
                    : 'bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300'
                }`}
              >
                {hasAny ? `দায়িত্ব ${toBn(duties.length + classDuties.length)}টি` : 'দায়িত্ব দেওয়া হয়নি'}
              </span>
            </div>
            {classDuties.map((a) => (
              <p key={a.id} className="text-[12px] font-bold text-[#14201d] dark:text-[#e8ece9]">
                শ্রেণি শিক্ষক — {classLabel(a.classId)}
              </p>
            ))}
            {duties.map((a) => {
              const sub = subjects.find((s) => s.id === a.subjectId);
              return (
                <p key={a.id} className="text-[12px] font-semibold text-[#5b6478] dark:text-slate-300">
                  {sub ? subjectName(sub) : a.subjectId} · {classLabel(a.classId)}
                </p>
              );
            })}
            {(recordedClasses.length > 0 || recordedSubjects.length > 0) && (
              <p className={`text-[11px] font-semibold ${mutedCls}`}>
                রেকর্ডে: {[...recordedClasses, ...recordedSubjects].join(', ')}
              </p>
            )}
          </article>
        );
      })}
      <DesktopDoor onDesktop={onDesktop} tab="staff_assignments" label="বিস্তারিত বণ্টন" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. বেতন ও পে-রোল — salary payment list/summary from real STAFF_SALARY
//    transactions + pay form via the existing addTransaction +
//    confirmFeeCloudSync(next, SALARY_CLOUD_FAILURE_MESSAGE) pair (the
//    exact desktop TeacherSalaryEntry write). No salary figure is
//    pre-filled or invented; double-submit fingerprint guard copied
//    from desktop so a double-tap cannot mint a second voucher.
// ---------------------------------------------------------------------------

export function PayrollPage({ onDesktop }: Batch4PageProps) {
  const { teachers, transactions, addTransaction, confirmFeeCloudSync, currentUser } = useApp();
  const [phase, setPhase] = useState<SavePhase>({ kind: 'idle' });
  const [formOpen, setFormOpen] = useState(false);
  const [staffId, setStaffId] = useState('');
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [method, setMethod] = useState<'CASH' | 'BKASH' | 'NAGAD' | 'BANK_TRANSFER'>('CASH');
  const [referenceNo, setReferenceNo] = useState('');
  const lastSubmitRef = useRef<{ fp: string; at: number } | null>(null);
  const confirmPendingRef = useRef(false);

  const salaryTxs = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'EXPENSE' && t.category === 'STAFF_SALARY')
        .sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [transactions],
  );
  const thisMonth = month;
  const monthTxs = salaryTxs.filter((t) => (t.description || '').includes(thisMonth));
  const monthTotal = monthTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const activeTeachers = teachers.filter((t) => t.status === 'ACTIVE');
  const paidNames = monthTxs.map((t) => String(t.payerOrPayee || ''));
  const unpaid = activeTeachers.filter(
    (t) => !paidNames.some((n) => n.includes(t.name) || (!!t.nameBn && n.includes(t.nameBn))),
  );

  const handlePay = () => {
    const staff = activeTeachers.find((t) => t.id === staffId);
    const net = Math.floor(Number(String(amount).replace(/[^0-9.]/g, '')));
    if (!staff) {
      setPhase({ kind: 'error', message: 'শিক্ষক/কর্মী নির্বাচন করুন।', retry: () => setPhase({ kind: 'idle' }) });
      return;
    }
    if (!Number.isFinite(net) || net <= 0) {
      setPhase({ kind: 'error', message: 'বেতনের পরিমাণ সঠিক নয় — ০-এর বেশি টাকা লিখুন।', retry: () => setPhase({ kind: 'idle' }) });
      return;
    }
    const fingerprint = [staff.id, month, payDate, net, method, referenceNo.trim()].join('|');
    const now = Date.now();
    if (
      lastSubmitRef.current?.fp === fingerprint &&
      (now - lastSubmitRef.current.at < 10000 || confirmPendingRef.current)
    ) {
      setPhase({
        kind: 'error',
        message: 'এই বেতনটি ইতিমধ্যে জমা দেওয়া হয়েছে — আবার চাপবেন না।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    lastSubmitRef.current = { fp: fingerprint, at: now };

    const voucherNo = generateVoucherNo('EXPENSE', transactions);
    const created = addTransaction({
      voucherNo,
      type: 'EXPENSE',
      category: 'STAFF_SALARY',
      categoryName: 'উস্তাদ ও স্টাফদের বেতন / হাদিয়া',
      fundType: 'GENERAL',
      amount: net,
      date: payDate,
      paymentMethod: method,
      referenceNo: referenceNo.trim(),
      payerOrPayee: `${staff.name} [${staff.designation || 'শিক্ষক/কর্মী'}]`,
      contactNo: staff.phone || '',
      description: `${month} মাসের বেতন/হাদিয়া পরিশোধ`,
      collectedBy: currentUser?.nameBn || currentUser?.name || 'অধ্যক্ষ / সুপারিনটেনডেন্ট',
    });
    confirmPendingRef.current = true;
    setPhase({
      kind: 'syncing',
      note: `ভাউচার নং ${voucherNo} এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…`,
    });
    const attempt = (next: FinanceTransaction[]) => {
      void confirmFeeCloudSync(next, SALARY_CLOUD_FAILURE_MESSAGE)
        .then((result) => {
          confirmPendingRef.current = false;
          if (result.success) {
            setPhase({ kind: 'done', note: `বেতন ভাউচার নং ${voucherNo} cloud-এ সংরক্ষিত হয়েছে।` });
            setAmount('');
            setReferenceNo('');
          } else {
            setPhase({
              kind: 'error',
              message: confirmErrorMessage(result, SALARY_CLOUD_FAILURE_MESSAGE),
              retry: () => {
                confirmPendingRef.current = true;
                setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
                attempt(next);
              },
            });
          }
        })
        .catch(() => {
          confirmPendingRef.current = false;
          setPhase({
            kind: 'error',
            message: SALARY_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              confirmPendingRef.current = true;
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              attempt(next);
            },
          });
        });
    };
    attempt([created, ...transactions]);
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Wallet}
        title="বেতন ও পে-রোল"
        sub={`${toBn(month)} মাসে পরিশোধ ${money(monthTotal)} · ${toBn(monthTxs.length)}টি ভাউচার`}
      />
      <SaveBanner phase={phase} />

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className={premiumSectionLabelCls}>বেতন পরিশোধ</h3>
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="min-h-[44px] px-4 rounded-full bg-[var(--color-brand)] text-white text-[12px] font-black cursor-pointer active:scale-[0.97] transition-all flex items-center gap-1.5"
          >
            <Plus size={14} /> {formOpen ? 'বন্ধ করুন' : 'বেতন দিন'}
          </button>
        </div>
        {formOpen && (
          <div className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="batch4-pay-staff">শিক্ষক/কর্মী</label>
              <select
                id="batch4-pay-staff"
                className={inputCls}
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
              >
                <option value="">-- নির্বাচন করুন --</option>
                {activeTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {teacherName(t)}
                    {t.designation ? ` (${t.designation})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="batch4-pay-amount">পরিমাণ (৳)</label>
                <input
                  id="batch4-pay-amount"
                  className={inputCls}
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="টাকার পরিমাণ"
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="batch4-pay-month">বেতনের মাস</label>
                <input
                  id="batch4-pay-month"
                  type="month"
                  className={inputCls}
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="batch4-pay-date">পরিশোধের তারিখ</label>
                <input
                  id="batch4-pay-date"
                  type="date"
                  className={inputCls}
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="batch4-pay-method">মাধ্যম</label>
                <select
                  id="batch4-pay-method"
                  className={inputCls}
                  value={method}
                  onChange={(e) => setMethod(e.target.value as typeof method)}
                >
                  <option value="CASH">নগদ</option>
                  <option value="BKASH">বিকাশ</option>
                  <option value="NAGAD">নগদ (Nagad)</option>
                  <option value="BANK_TRANSFER">ব্যাংক</option>
                </select>
              </div>
            </div>
            {method !== 'CASH' && (
              <div>
                <label className={labelCls} htmlFor="batch4-pay-ref">TrxID / রেফারেন্স</label>
                <input
                  id="batch4-pay-ref"
                  className={inputCls}
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="রেফারেন্স নম্বর"
                />
              </div>
            )}
            <button type="button" onClick={handlePay} className={primaryBtnCls}>
              বেতন পরিশোধ সংরক্ষণ করুন
            </button>
            <p className={`text-[11px] font-semibold ${mutedCls}`}>
              মূল বেতন/ভাতা/কর্তনের বিস্তারিত হিসাব ও রসিদ প্রিন্ট ডেস্কটপে।
            </p>
          </div>
        )}
      </section>

      {unpaid.length > 0 && (
        <section className={`${premiumCardCls} p-5 space-y-2`}>
          <h3 className={premiumSectionLabelCls}>{toBn(month)} মাসে এখনো বেতন পাননি</h3>
          {unpaid.map((t) => (
            <p key={t.id} className="text-[13px] font-bold text-[#d97706] dark:text-amber-300">
              {teacherName(t)}
              {t.designation ? ` · ${t.designation}` : ''}
            </p>
          ))}
        </section>
      )}

      <p className={premiumSectionLabelCls}>সাম্প্রতিক বেতন পরিশোধ</p>
      {salaryTxs.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>এখনো কোনো বেতন পরিশোধের রেকর্ড নেই।</p>
      )}
      {salaryTxs.slice(0, 50).map((t) => (
        <article key={t.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
          <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
            <Wallet size={16} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-black truncate text-[#14201d] dark:text-white">{t.payerOrPayee}</p>
            <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
              {toBn(t.date)} · {t.voucherNo}
              {t.description ? ` · ${t.description}` : ''}
            </p>
          </div>
          <p className={`text-sm font-black shrink-0 ${premiumNumberCls}`}>{money(t.amount)}</p>
        </article>
      ))}
      <DesktopDoor onDesktop={onDesktop} tab="staff_payroll" label="বেতনের বিস্তারিত ও রসিদ প্রিন্ট" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. ফি কাঠামো — class-wise amounts for the enabled fee types; edit one
//    class at a time via updateFeeStructure + confirmFeeStructuresCloudSync
//    (the desktop ClassFeeSettings write, amounts map + legacy dual-write
//    via toLegacyFields; disabled types keep their stored amounts).
//    Fee-type add/toggle stays a desktop door.
// ---------------------------------------------------------------------------

export function FeeStructurePage({ onDesktop }: Batch4PageProps) {
  const { classes, feeStructures, feeTypes, updateFeeStructure, confirmFeeStructuresCloudSync } =
    useApp();
  const [phase, setPhase] = useState<SavePhase>({ kind: 'idle' });
  const [selectedClass, setSelectedClass] = useState('');
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  const types = feeTypes && feeTypes.length > 0 ? feeTypes : DEFAULT_FEE_TYPES;
  const enabled = enabledFeeTypes(types);
  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const activeClass =
    selectedClass && classNames.includes(selectedClass) ? selectedClass : classNames[0] || '';
  const structure = feeStructures.find((f) => f.classLevel === activeClass);
  const storedAmounts = structure ? structureAmounts(structure) : {};
  const values: Record<string, string> =
    draft ??
    Object.fromEntries(enabled.map((t) => [t.id, String(Number(storedAmounts[t.id]) || 0)]));
  const dirty =
    draft !== null &&
    enabled.some((t) => (Number(draft[t.id]) || 0) !== (Number(storedAmounts[t.id]) || 0));

  const pickClass = (name: string) => {
    setSelectedClass(name);
    setDraft(null);
    setPhase({ kind: 'idle' });
  };

  const handleSave = () => {
    const cls = classes.find((c) => c.name === activeClass);
    if (!cls || !dirty) return;
    const amounts: Record<string, number> = { ...storedAmounts };
    enabled.forEach((t) => {
      const n = Math.floor(Number(String(values[t.id] ?? '0').replace(/[^0-9.-]/g, '')));
      amounts[t.id] = Number.isFinite(n) && n > 0 ? n : 0;
    });
    const nextStructure: ClassFeeStructure = {
      id: structure?.id || `fs-${cls.id}`,
      classLevel: activeClass,
      ...toLegacyFields(amounts),
      amounts,
    };
    const nextStructures = feeStructures.slice();
    const idx = nextStructures.findIndex((f) => f.classLevel === activeClass);
    if (idx >= 0) nextStructures[idx] = nextStructure;
    else nextStructures.push(nextStructure);

    updateFeeStructure(nextStructure);
    setPhase({ kind: 'syncing', note: 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' });
    const attempt = () => {
      void confirmFeeStructuresCloudSync(nextStructures)
        .then((result) => {
          if (result.success) {
            setDraft(null);
            setPhase({ kind: 'done', note: `${activeClass}-এর ফি কাঠামো cloud-এ সংরক্ষিত হয়েছে।` });
          } else {
            setPhase({
              kind: 'error',
              message: confirmErrorMessage(result, FEE_STRUCTURES_CLOUD_FAILURE_MESSAGE),
              retry: () => {
                setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
                attempt();
              },
            });
          }
        })
        .catch(() => {
          setPhase({
            kind: 'error',
            message: FEE_STRUCTURES_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              attempt();
            },
          });
        });
    };
    attempt();
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Receipt}
        title="ফি কাঠামো"
        sub={`${activeClass || 'শ্রেণি নেই'} · মাসিক বেতন ${money(Number(storedAmounts.tuition) || 0)}`}
      />
      <SaveBanner phase={phase} />
      <div className="flex flex-wrap gap-1.5">
        {classNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => pickClass(name)}
            className={chipCls(activeClass === name)}
          >
            {name}
          </button>
        ))}
      </div>

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>{activeClass} — ফি-র পরিমাণ</h3>
        {!structure && (
          <p className="text-[12px] font-bold text-[#d97706] dark:text-amber-300">
            এই শ্রেণির ফি কাঠামো এখনো সেট করা হয়নি — পরিমাণ লিখে সংরক্ষণ করুন।
          </p>
        )}
        {enabled.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-3">
            <label className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]" htmlFor={`batch4-fee-${t.id}`}>
              {t.labelBn}
            </label>
            <span className="flex items-center gap-1 shrink-0">
              <span className={`text-xs font-bold ${mutedCls}`}>৳</span>
              <input
                id={`batch4-fee-${t.id}`}
                inputMode="numeric"
                value={values[t.id] ?? '0'}
                onChange={(e) => setDraft({ ...values, [t.id]: e.target.value })}
                className="w-28 min-h-[48px] px-3 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black text-right tabular-nums text-[#14201d] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
              />
            </span>
          </div>
        ))}
        <button type="button" disabled={!dirty} onClick={handleSave} className={primaryBtnCls}>
          {dirty ? 'ফি কাঠামো সংরক্ষণ করুন' : 'কোনো পরিবর্তন নেই'}
        </button>
      </section>

      <section className={`${premiumCardCls} p-5 space-y-2`}>
        <h3 className={premiumSectionLabelCls}>সব শ্রেণির মাসিক বেতন</h3>
        {classNames.map((name) => {
          const s = feeStructures.find((f) => f.classLevel === name);
          const tuition = s ? Number(structureAmounts(s).tuition) || 0 : 0;
          return (
            <button
              key={name}
              type="button"
              onClick={() => pickClass(name)}
              className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">{name}</span>
              <span className={`text-[13px] font-black ${tuition > 0 ? premiumNumberCls : 'text-[#d97706] dark:text-amber-300'}`}>
                {tuition > 0 ? money(tuition) : 'সেট করা হয়নি'}
              </span>
            </button>
          );
        })}
      </section>
      <DesktopDoor onDesktop={onDesktop} tab="fee_structure" label="ফি-র ধরন যোগ/বন্ধ" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. আমার সেটিংস — profile summary + dark/accent/language (existing
//    ThemeContext + setLanguage, same controls as the batch-3 settings
//    hub) + logout door via prop. Account/password editing is desktop.
// ---------------------------------------------------------------------------

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'সুপার অ্যাডমিন',
  principal: 'অধ্যক্ষ',
  teacher: 'শিক্ষক',
  accountant: 'হিসাবরক্ষক',
  staff: 'কর্মী',
  guardian: 'অভিভাবক',
};

export function MySettingsPage({ onDesktop, onLogout }: Batch4PageProps) {
  const { currentUser, userRole, language, setLanguage, schoolProfile } = useApp();
  const { accentTheme, setAccentTheme, darkMode, setDarkMode } = useTheme();
  const [showAllAccents, setShowAllAccents] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const accentOptions = showAllAccents
    ? ACCENT_THEMES
    : ACCENT_THEMES.filter((t) => CURATED_ACCENTS.includes(t.id));

  return (
    <div className="space-y-3">
      <PageTitle icon={SlidersHorizontal} title="আমার সেটিংস" sub={schoolProfile.nameBn || schoolProfile.name} />

      <section className={`${premiumCardCls} p-5 flex items-center gap-3`}>
        <span className="w-12 h-12 rounded-full bg-[var(--color-brand)] text-white font-black flex items-center justify-center text-base shrink-0">
          {(currentUser?.nameBn || currentUser?.name || 'ব').charAt(0)}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
            {currentUser?.nameBn || currentUser?.name || 'ব্যবহারকারী'}
          </p>
          <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
            {(userRole && ROLE_LABELS[userRole]) || userRole || 'রোল নেই'}
            {currentUser?.designation ? ` · ${currentUser.designation}` : ''}
            {currentUser?.email ? ` · ${currentUser.email}` : ''}
          </p>
        </div>
      </section>

      <section className={`${premiumCardCls} p-5 space-y-4`}>
        <h3 className={premiumSectionLabelCls}>দেখার ধরন</h3>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9] flex items-center gap-2">
            {darkMode ? <Moon size={15} /> : <Sun size={15} />} Dark mode
          </span>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] ${
              darkMode
                ? 'bg-[var(--color-brand)] text-white border-transparent'
                : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
            }`}
          >
            {darkMode ? 'চালু' : 'বন্ধ'}
          </button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">ভাষা</span>
          <div className="flex gap-1.5">
            {(['bn', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLanguage(l)}
                className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] ${
                  language === l
                    ? 'bg-[var(--color-brand)] text-white border-transparent'
                    : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
                }`}
              >
                {l === 'bn' ? 'বাংলা' : 'English'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9] mb-2">রঙ (accent)</p>
          <div className="flex flex-wrap gap-2">
            {accentOptions.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-label={t.nameBn}
                onClick={() => setAccentTheme(t.id)}
                className={`w-11 h-11 rounded-full cursor-pointer border-2 transition-all active:scale-95 ${
                  accentTheme === t.id ? 'border-[#14201d] dark:border-white' : 'border-transparent'
                }`}
                style={{ background: t.primary }}
              />
            ))}
            <button
              type="button"
              onClick={() => setShowAllAccents((v) => !v)}
              className="min-h-[44px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border border-[#e7e2d9] dark:border-white/10 bg-white dark:bg-white/5 text-[#14201d] dark:text-[#e8ece9]"
            >
              {showAllAccents ? 'কম' : 'আরও'}
            </button>
          </div>
        </div>
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="settings" label="প্রতিষ্ঠান সেটিংস" />
      <DesktopDoor onDesktop={onDesktop} tab="user_settings" label="অ্যাকাউন্ট ও পাসওয়ার্ড" />

      {confirmLogout ? (
        <section className={`${premiumCardCls} p-5 space-y-3`}>
          <p className="text-[13px] font-black text-[#14201d] dark:text-white">
            লগআউট করবেন? আবার ঢুকতে লগইন করতে হবে।
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmLogout(false)}
              className={`${ghostBtnCls} flex-1`}
            >
              বাতিল
            </button>
            <button
              type="button"
              disabled={!onLogout}
              onClick={() => onLogout?.()}
              className="flex-1 min-h-[48px] rounded-2xl bg-[#dc2626] text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <LogOut size={15} /> লগআউট
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          disabled={!onLogout}
          onClick={() => setConfirmLogout(true)}
          className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#fecaca] dark:border-rose-500/30 text-[#dc2626] dark:text-rose-300 text-sm font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <LogOut size={15} /> লগআউট
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. ব্র্যান্ডিং — institution identity summary + text/toggle edit via
//    updateSchoolProfile + confirmSchoolProfileCloudSync (the desktop
//    branding form's exact write). Logo/signature/watermark image
//    upload stays a desktop door; the current logo is previewed.
// ---------------------------------------------------------------------------

export function BrandingPage({ onDesktop }: Batch4PageProps) {
  const { schoolProfile, updateSchoolProfile, confirmSchoolProfileCloudSync, isRecordUnconfirmed } =
    useApp();
  const [phase, setPhase] = useState<SavePhase>({ kind: 'idle' });
  const [draft, setDraft] = useState<SchoolProfile | null>(null);
  const values = draft ?? schoolProfile;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(schoolProfile);
  const unconfirmed = isRecordUnconfirmed('schoolProfile', '__scalar__');

  const set = (patch: Partial<SchoolProfile>) => setDraft({ ...values, ...patch });

  const handleSave = () => {
    if (!dirty) return;
    if (!values.name?.trim() || !values.nameBn?.trim()) {
      setPhase({
        kind: 'error',
        message: 'মাদ্রাসার নাম (বাংলা ও English) দুটোই দিতে হবে।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    if (values.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      setPhase({
        kind: 'error',
        message: 'সঠিক ইমেইল ঠিকানা দিন, অথবা খালি রাখুন।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    const profileData = values;
    updateSchoolProfile(profileData);
    setPhase({ kind: 'syncing', note: 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' });
    const attempt = () => {
      void confirmSchoolProfileCloudSync(profileData)
        .then((result) => {
          if (result.success) {
            setDraft(null);
            setPhase({ kind: 'done', note: 'ব্র্যান্ডিং cloud-এ সংরক্ষিত হয়েছে।' });
          } else {
            setPhase({
              kind: 'error',
              message: confirmErrorMessage(result, SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE),
              retry: () => {
                setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
                attempt();
              },
            });
          }
        })
        .catch(() => {
          setPhase({
            kind: 'error',
            message: SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              attempt();
            },
          });
        });
    };
    attempt();
  };

  const textField = (
    id: string,
    label: string,
    key: 'nameBn' | 'name' | 'addressBn' | 'phone' | 'email' | 'headMasterNameBn' | 'established',
    placeholder?: string,
  ) => (
    <div>
      <label className={labelCls} htmlFor={id}>{label}</label>
      <input
        id={id}
        className={inputCls}
        value={values[key] || ''}
        placeholder={placeholder}
        onChange={(e) => set({ [key]: e.target.value } as Partial<SchoolProfile>)}
      />
    </div>
  );

  const toggle = (
    label: string,
    key: 'showLogoOnCard' | 'showHeadmasterSignature' | 'showGuardianSignature' | 'showClassTeacherSignature' | 'showWatermark',
  ) => (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] font-bold text-[#14201d] dark:text-[#e8ece9]">{label}</span>
      <button
        type="button"
        aria-label={label}
        onClick={() => set({ [key]: !values[key] } as Partial<SchoolProfile>)}
        className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer border transition-all active:scale-[0.97] ${
          values[key]
            ? 'bg-[var(--color-brand)] text-white border-transparent'
            : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-[#e8ece9]'
        }`}
      >
        {values[key] ? 'চালু' : 'বন্ধ'}
      </button>
    </div>
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Palette}
        title="ব্র্যান্ডিং"
        sub={schoolProfile.nameBn || schoolProfile.name}
      />
      <SaveBanner phase={phase} />
      {phase.kind === 'idle' && unconfirmed && (
        <SaveBanner
          phase={{
            kind: 'error',
            message: SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              void confirmSchoolProfileCloudSync(schoolProfile).then((result) => {
                if (result.success) setPhase({ kind: 'done', note: 'ব্র্যান্ডিং cloud-এ সংরক্ষিত হয়েছে।' });
                else
                  setPhase({
                    kind: 'error',
                    message: confirmErrorMessage(result, SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE),
                    retry: () => setPhase({ kind: 'idle' }),
                  });
              });
            },
          }}
        />
      )}

      <section className={`${premiumCardCls} p-5 flex items-center gap-4`}>
        {schoolProfile.logoUrl ? (
          <img
            src={schoolProfile.logoUrl}
            alt="মাদ্রাসার লোগো"
            className="w-16 h-16 rounded-2xl object-contain bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 shrink-0"
          />
        ) : (
          <span className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
            <GraduationCap size={26} />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-black text-[#14201d] dark:text-white">
            {schoolProfile.nameBn || schoolProfile.name}
          </p>
          <p className={`text-[11px] font-semibold ${mutedCls}`}>
            {schoolProfile.logoUrl ? 'লোগো দেওয়া আছে' : 'লোগো দেওয়া হয়নি'}
            {schoolProfile.signatureUrl ? ' · স্বাক্ষর দেওয়া আছে' : ' · স্বাক্ষর দেওয়া হয়নি'}
            {schoolProfile.watermarkUrl ? ' · ওয়াটারমার্ক দেওয়া আছে' : ''}
          </p>
        </div>
      </section>

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>প্রতিষ্ঠানের পরিচিতি</h3>
        {textField('batch4-brand-namebn', 'মাদ্রাসার নাম (বাংলা)', 'nameBn')}
        {textField('batch4-brand-name', 'মাদ্রাসার নাম (English)', 'name')}
        {textField('batch4-brand-address', 'ঠিকানা (বাংলা)', 'addressBn')}
        {textField('batch4-brand-phone', 'ফোন', 'phone')}
        {textField('batch4-brand-email', 'ইমেইল', 'email')}
        {textField('batch4-brand-head', 'অধ্যক্ষের নাম (বাংলা)', 'headMasterNameBn')}
        {textField('batch4-brand-established', 'প্রতিষ্ঠাকাল', 'established')}
      </section>

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>কার্ড ও প্রিন্টে যা দেখাবে</h3>
        {toggle('কার্ডে লোগো', 'showLogoOnCard')}
        {toggle('অধ্যক্ষের স্বাক্ষর', 'showHeadmasterSignature')}
        {toggle('অভিভাবকের স্বাক্ষর', 'showGuardianSignature')}
        {toggle('শ্রেণি শিক্ষকের স্বাক্ষর', 'showClassTeacherSignature')}
        {toggle('ওয়াটারমার্ক', 'showWatermark')}
        <button type="button" disabled={!dirty} onClick={handleSave} className={primaryBtnCls}>
          {dirty ? 'ব্র্যান্ডিং সংরক্ষণ করুন' : 'কোনো পরিবর্তন নেই'}
        </button>
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="branding_settings" label="লোগো/স্বাক্ষর/ওয়াটারমার্ক আপলোড" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. SMS গেটওয়ে — honest status only. No gateway provider is chosen
//    (Sagor, 5 Dec 2026: WhatsApp + the phone's own SMS), and the
//    browser build cannot dispatch through a gateway even if settings
//    exist (smsNotificationService.dispatchSmsViaGateway never reports
//    success). This page therefore has NO send button and NO API-key
//    field — it explains the real channel and shows guardian-phone
//    coverage + the honest local log counts.
// ---------------------------------------------------------------------------

export function SmsGatewayPage({ onDesktop }: Batch4PageProps) {
  const { students } = useApp();
  const config = getSmsGatewayConfig();
  const configured = isSmsGatewayConfigured(config);
  const logs = getSmsDispatchLogs();
  const appOpened = logs.filter((l) => l.status === 'app_opened').length;
  const inbox = logs.filter((l) => l.status === 'inbox').length;
  const notSent = logs.filter((l) => l.status === 'failed').length;

  const active = students.filter(isStudentActive);
  const withValidPhone = active.filter((s) => isValidMobileNumber(s.guardianPhone)).length;
  const withoutPhone = active.length - withValidPhone;

  return (
    <div className="space-y-3">
      <PageTitle
        icon={MessageCircle}
        title="SMS গেটওয়ে"
        sub="কোনো গেটওয়ে প্রোভাইডার বাছাই করা হয়নি"
      />

      <section className="p-4 rounded-[20px] bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1.5">
        <p className="text-[13px] font-black text-amber-800 dark:text-amber-200">
          সরাসরি SMS পাঠানো এখন চালু নেই
        </p>
        <p className="text-[12px] font-semibold text-amber-800/80 dark:text-amber-200/80 leading-relaxed">
          {configured
            ? 'গেটওয়ে সেটিংস সংরক্ষিত থাকলেও এই সংস্করণে সরাসরি গেটওয়ে দিয়ে SMS পাঠানো সংযুক্ত হয়নি — কোনো SMS নিজে থেকে যাবে না।'
            : 'কোনো SMS গেটওয়ে (প্রোভাইডার + API Key) সেট করা নেই, তাই অ্যাপ নিজে থেকে কোনো SMS পাঠাতে পারে না।'}
          {' '}অভিভাবককে বার্তা পাঠানোর আসল উপায় হলো WhatsApp অথবা নিজের ফোনের SMS অ্যাপ —
          বার্তা তৈরি হয়ে খুলবে, পাঠানোর বোতাম আপনাকেই চাপতে হবে।
        </p>
      </section>

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>কীভাবে বার্তা যাবে</h3>
        <p className="text-[13px] font-semibold text-[#5b6478] dark:text-slate-300 leading-relaxed">
          ১. ফলাফল SMS বা বকেয়া/অনুপস্থিতির পেজে অভিভাবকের পাশে WhatsApp / SMS বোতাম চাপুন।
          <br />
          ২. বার্তা লেখা অবস্থায় অ্যাপ খুলবে — যাচাই করে নিজে পাঠান।
          <br />
          ৩. অ্যাপে খোলা মানেই পাঠানো নয়; রেকর্ডে সৎভাবে “অ্যাপে খোলা হয়েছে” লেখা থাকে।
        </p>
        <DesktopDoor onDesktop={onDesktop} tab="result_sms" label="ফলাফল SMS পাঠানো" />
      </section>

      <section className={`${premiumCardCls} p-5 space-y-3`}>
        <h3 className={premiumSectionLabelCls}>অভিভাবকের ফোন নম্বর</h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className={`text-[11px] font-bold ${mutedCls}`}>সঠিক নম্বর আছে</p>
            <p className={`text-[22px] font-black ${premiumNumberCls}`}>{toBn(withValidPhone)} জন</p>
          </div>
          <div>
            <p className={`text-[11px] font-bold ${mutedCls}`}>নম্বর নেই/ভুল</p>
            <p className="text-[22px] font-black tabular-nums text-[#d97706] dark:text-amber-300">
              {toBn(withoutPhone)} জন
            </p>
          </div>
        </div>
        {withoutPhone > 0 && (
          <p className={`text-[11px] font-semibold ${mutedCls}`}>
            নম্বর ছাড়া ওই অভিভাবকদের WhatsApp/SMS পাঠানো যাবে না — শিক্ষার্থীর তথ্যে নম্বর ঠিক করুন।
          </p>
        )}
      </section>

      <section className={`${premiumCardCls} p-5 space-y-2`}>
        <h3 className={premiumSectionLabelCls}>এই ডিভাইসের বার্তার রেকর্ড</h3>
        <p className="text-[13px] font-semibold text-[#5b6478] dark:text-slate-300">
          অ্যাপে খোলা হয়েছে {toBn(appOpened)}টি · পোর্টাল ইনবক্সে পৌঁছেছে {toBn(inbox)}টি ·
          পাঠানো যায়নি {toBn(notSent)}টি
        </p>
        <p className={`text-[11px] font-semibold ${mutedCls}`}>
          “পাঠানো হয়েছে” বলে কোনো ভুয়া রেকর্ড রাখা হয় না।
        </p>
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="sms_gateway" label="গেটওয়ে সেটিংস" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. ফলাফল SMS — exam + class select, per-guardian message preview and
//    WhatsApp / phone-SMS links (buildWhatsAppLink / buildSmsLink).
//    There is NO gateway send: tapping a link only opens the app, and
//    the log says 'app_opened' — never 'sent'. Students with no marks
//    in the exam are shown as such and get no link, so a wrong
//    "failed" result can never be sent by mistake.
// ---------------------------------------------------------------------------

export function ResultSmsPage({ onDesktop }: Batch4PageProps) {
  const { exams, classes, students, subjects, marks, schoolProfile, selectedExamId, language } =
    useApp();
  const [examId, setExamId] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);
  const [openedIds, setOpenedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);

  const exam =
    exams.find((e) => e.id === examId) ||
    exams.find((e) => e.id === selectedExamId) ||
    exams[0] ||
    null;
  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const activeClass =
    selectedClass && classNames.includes(selectedClass) ? selectedClass : classNames[0] || '';
  const classStudents = useMemo(
    () =>
      students
        .filter((s) => isStudentActive(s) && classNamesMatch(s.classLevel, activeClass))
        .sort(
          (a, b) =>
            (Number(String(a.roll || a.rollNumber || '').replace(/[^0-9]/g, '')) || 999) -
            (Number(String(b.roll || b.rollNumber || '').replace(/[^0-9]/g, '')) || 999),
        ),
    [students, activeClass],
  );
  const classSubjects = subjects.filter((s) => classNamesMatch(s.classLevel, activeClass));
  const hasMarks = (studentId: string) =>
    !!exam && marks.some((m) => m.studentId === studentId && m.examId === exam.id);
  const readyCount = classStudents.filter(
    (s) => hasMarks(s.id) && isValidMobileNumber(s.guardianPhone),
  ).length;

  const smsFor = (student: Student) =>
    exam
      ? generateStudentResultSmsData({
          student,
          exam,
          schoolProfile,
          subjects: classSubjects,
          marks,
          allClassStudents: classStudents,
          allClassMarks: marks,
          language: language === 'en' ? 'en' : 'bn',
        })
      : null;

  const logOpened = (student: Student, channel: 'whatsapp' | 'sms') => {
    const data = smsFor(student);
    if (!data || !exam) return;
    saveSmsDispatchLogs([
      {
        id: `sms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        sentAt: new Date().toLocaleString(),
        studentId: student.id,
        studentName: student.name,
        classLevel: activeClass,
        recipientPhone: data.phone,
        message: data.message,
        examName: exam.name,
        gpa: data.gpa,
        grade: data.grade,
        // Honest: the app opened; the sender still has to tap Send.
        status: 'app_opened',
        gateway: channel === 'whatsapp' ? 'WHATSAPP' : 'DEVICE_SMS',
        channel,
      },
    ]);
    setOpenedIds((prev) => new Set(prev).add(student.id));
  };

  const copyMessage = async (student: Student) => {
    const data = smsFor(student);
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.message);
      setCopiedId(student.id);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={MessageCircle}
        title="ফলাফল SMS"
        sub={
          exam
            ? `${exam.nameBn || exam.name} · ${activeClass} · পাঠানোর মতো ${toBn(readyCount)} জন`
            : 'কোনো পরীক্ষা নেই'
        }
      />
      <section className="p-4 rounded-[20px] bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
        <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-200 leading-relaxed">
          SMS গেটওয়ে চালু নেই — বোতাম চাপলে WhatsApp / ফোনের SMS অ্যাপে বার্তা খুলবে,
          পাঠানোর বোতাম আপনাকেই চাপতে হবে। রেকর্ডে “অ্যাপে খোলা হয়েছে” লেখা থাকবে, “পাঠানো হয়েছে” নয়।
        </p>
      </section>
      {copyError && (
        <p className="text-[12px] font-bold text-[#dc2626] dark:text-rose-300">
          বার্তা কপি হয়নি — বার্তাটি চেপে ধরে নিজে কপি করুন।
        </p>
      )}

      <div>
        <label className={labelCls} htmlFor="batch4-result-exam">পরীক্ষা</label>
        <select
          id="batch4-result-exam"
          className={inputCls}
          value={exam?.id || ''}
          onChange={(e) => {
            setExamId(e.target.value);
            setOpenStudentId(null);
          }}
        >
          {exams.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nameBn || e.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {classNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              setSelectedClass(name);
              setOpenStudentId(null);
            }}
            className={chipCls(activeClass === name)}
          >
            {name}
          </button>
        ))}
      </div>

      {!exam && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>আগে পরীক্ষা তৈরি করুন।</p>
      )}
      {exam && classStudents.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>এই শ্রেণিতে সক্রিয় শিক্ষার্থী নেই।</p>
      )}
      {exam &&
        classStudents.map((student) => {
          const data = smsFor(student);
          const marked = hasMarks(student.id);
          const validPhone = isValidMobileNumber(student.guardianPhone);
          const waLink = marked && data ? buildWhatsAppLink(student.guardianPhone, data.message) : null;
          const smsLink = marked && data ? buildSmsLink(student.guardianPhone, data.message) : null;
          const open = openStudentId === student.id;
          return (
            <article key={student.id} className={`${premiumCardCls} p-4 space-y-3`}>
              <button
                type="button"
                onClick={() => setOpenStudentId(open ? null : student.id)}
                className="w-full flex items-center gap-3 text-left cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] text-white font-bold flex items-center justify-center text-[13px] shrink-0">
                  {toBn(student.roll || student.rollNumber || '—')}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black truncate text-[#14201d] dark:text-white">
                    {studentName(student)}
                  </span>
                  <span className={`block text-[11px] font-semibold truncate ${mutedCls}`}>
                    {marked && data
                      ? `জিপিএ ${toBn(data.gpa)} (${data.grade}) · মোট ${toBn(data.totalObtained)}`
                      : 'এই পরীক্ষার নম্বর এন্ট্রি হয়নি'}
                    {validPhone ? '' : ' · অভিভাবকের সঠিক নম্বর নেই'}
                    {openedIds.has(student.id) ? ' · অ্যাপে খোলা হয়েছে' : ''}
                  </span>
                </span>
                <ChevronRight size={15} className="shrink-0 text-[#7a847e]" />
              </button>
              {open && data && (
                <div className="space-y-3">
                  <p className="p-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-semibold leading-relaxed text-[#14201d] dark:text-[#e8ece9]">
                    {data.message}
                  </p>
                  {!marked && (
                    <p className="text-[12px] font-bold text-[#d97706] dark:text-amber-300">
                      নম্বর এন্ট্রি না হলে ফলাফল পাঠানো যাবে না — ভুল ফলাফল যাওয়া ঠেকাতে লিংক বন্ধ রাখা হয়েছে।
                    </p>
                  )}
                  <div className="flex gap-2">
                    {waLink ? (
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => logOpened(student, 'whatsapp')}
                        className="flex-1 min-h-[48px] rounded-2xl bg-[#25d366] text-white text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                      >
                        <MessageCircle size={15} /> WhatsApp
                      </a>
                    ) : (
                      <span className="flex-1 min-h-[48px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center text-[#7a847e] dark:text-slate-400">
                        WhatsApp হবে না
                      </span>
                    )}
                    {smsLink ? (
                      <a
                        href={smsLink}
                        onClick={() => logOpened(student, 'sms')}
                        className="flex-1 min-h-[48px] rounded-2xl bg-[var(--color-brand)] text-white text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                      >
                        <Phone size={15} /> SMS অ্যাপ
                      </a>
                    ) : (
                      <span className="flex-1 min-h-[48px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center text-[#7a847e] dark:text-slate-400">
                        SMS হবে না
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void copyMessage(student)}
                      aria-label="বার্তা কপি করুন"
                      className="w-12 min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center cursor-pointer active:scale-[0.97] transition-all text-[#14201d] dark:text-white"
                    >
                      {copiedId === student.id ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      <DesktopDoor onDesktop={onDesktop} tab="result_sms" label="টেমপ্লেট ও বিস্তারিত" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. সিলেবাস ও পাঠ পরিকল্পনা — class/subject/term list from context
//     syllabusItems, add + lesson-progress via the existing
//     academicScheduleService actions + confirmScheduleCloudSync
//     (the desktop SyllabusPlannerView write, with its re-read verify).
//     Edit/delete/print stay desktop doors.
// ---------------------------------------------------------------------------

const SYLLABUS_TERMS = ['১ম সাময়িক', '২য় সাময়িক', 'বার্ষিক'];
const SYLLABUS_STATUS_LABEL: Record<SyllabusItem['status'], string> = {
  PLANNED: 'পরিকল্পিত',
  IN_PROGRESS: 'চলছে',
  COMPLETED: 'শেষ',
};

export function SyllabusPage({ onDesktop }: Batch4PageProps) {
  const { classes, subjects, syllabusItems, confirmScheduleCloudSync, isRecordUnconfirmed } =
    useApp();
  const [phase, setPhase] = useState<SavePhase>({ kind: 'idle' });
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('ALL');
  const [selectedTerm, setSelectedTerm] = useState('ALL');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    subjectId: '',
    termName: SYLLABUS_TERMS[0],
    chapterNo: '',
    title: '',
    topics: '',
    totalPeriods: '10',
  });

  const classNames = classes.filter((c) => c.status !== 'INACTIVE').map((c) => c.name);
  const activeClass =
    selectedClass && classNames.includes(selectedClass) ? selectedClass : classNames[0] || '';
  const classSubjects = subjects.filter(
    (s) => classNamesMatch(s.classLevel, activeClass) && s.status !== 'INACTIVE',
  );
  const terms = [...new Set([...SYLLABUS_TERMS, ...syllabusItems.map((i) => i.termName)])];

  const rows = syllabusItems.filter((item) => {
    if (!classNamesMatch(item.classLevel, activeClass)) return false;
    if (selectedSubjectId !== 'ALL' && item.subjectId !== selectedSubjectId) return false;
    if (selectedTerm !== 'ALL' && item.termName !== selectedTerm) return false;
    const q = query.trim().toLowerCase();
    if (
      q &&
      !item.title.toLowerCase().includes(q) &&
      !(item.topics || '').toLowerCase().includes(q) &&
      !(item.chapterNo || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
  const totalPeriods = rows.reduce((sum, i) => sum + (i.totalPeriods || 0), 0);
  const completedPeriods = rows.reduce((sum, i) => sum + (i.completedPeriods || 0), 0);
  const progressPct = totalPeriods > 0 ? Math.round((completedPeriods / totalPeriods) * 100) : 0;

  const confirmInBackground = (doneNote: string) => {
    const attempt = () => {
      void confirmScheduleCloudSync()
        .then((result) => {
          if (result.success) {
            setPhase({ kind: 'done', note: doneNote });
          } else {
            setPhase({
              kind: 'error',
              message: confirmErrorMessage(result, SCHEDULE_CLOUD_FAILURE_MESSAGE),
              retry: () => {
                setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
                attempt();
              },
            });
          }
        })
        .catch(() => {
          setPhase({
            kind: 'error',
            message: SCHEDULE_CLOUD_FAILURE_MESSAGE,
            retry: () => {
              setPhase({ kind: 'syncing', note: 'আবার cloud-এ পাঠানো হচ্ছে…' });
              attempt();
            },
          });
        });
    };
    attempt();
  };

  const handleAdd = () => {
    const subject = classSubjects.find((s) => s.id === form.subjectId) || classSubjects[0];
    if (!subject) {
      setPhase({
        kind: 'error',
        message: 'এই শ্রেণিতে কোনো বিষয় নেই — আগে বিষয় যোগ করুন।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    if (!form.title.trim()) {
      setPhase({
        kind: 'error',
        message: 'অধ্যায়ের নাম দিন — খালি শিরোনাম সংরক্ষণ হবে না।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    const payload: SyllabusItem = {
      id: '',
      classLevel: activeClass,
      subjectId: subject.id,
      subjectName: subject.nameBn || subject.name,
      termName: form.termName,
      chapterNo: form.chapterNo.trim() || undefined,
      title: form.title.trim(),
      topics: form.topics.trim() || undefined,
      totalPeriods: Math.max(1, Math.floor(Number(form.totalPeriods)) || 1),
      completedPeriods: 0,
      status: 'PLANNED',
    };
    try {
      const saved = academicScheduleService.saveSyllabusItem(payload);
      // The service swallows localStorage errors — verify by re-reading.
      const landed = academicScheduleService
        .getSyllabusItems()
        .some((s) => s.id === saved.id && s.title === saved.title);
      if (!landed) {
        setPhase({
          kind: 'error',
          message: 'এই ডিভাইসে সংরক্ষণ হয়নি — ব্রাউজার স্টোরেজে জায়গা নেই বা বন্ধ আছে।',
          retry: () => setPhase({ kind: 'idle' }),
        });
        return;
      }
    } catch {
      setPhase({
        kind: 'error',
        message: 'এই ডিভাইসে সংরক্ষণ হয়নি — ব্রাউজার স্টোরেজে জায়গা নেই বা বন্ধ আছে।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    setForm({ ...form, chapterNo: '', title: '', topics: '' });
    setFormOpen(false);
    setPhase({ kind: 'syncing', note: 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' });
    confirmInBackground('সিলেবাস cloud-এ সংরক্ষিত হয়েছে।');
  };

  const handleProgress = (item: SyllabusItem, delta: number) => {
    const total = item.totalPeriods || 1;
    const nextCompleted = Math.max(0, Math.min(total, (item.completedPeriods || 0) + delta));
    if (nextCompleted === (item.completedPeriods || 0)) return;
    const nextStatus: SyllabusItem['status'] =
      nextCompleted === 0 ? 'PLANNED' : nextCompleted >= total ? 'COMPLETED' : 'IN_PROGRESS';
    try {
      academicScheduleService.updateLessonProgress(item.id, nextCompleted, nextStatus);
      const landed = academicScheduleService.getSyllabusItems().find((s) => s.id === item.id);
      if (!landed || (landed.completedPeriods || 0) !== nextCompleted) {
        setPhase({
          kind: 'error',
          message: 'এই ডিভাইসে সংরক্ষণ হয়নি — ব্রাউজার স্টোরেজে জায়গা নেই বা বন্ধ আছে।',
          retry: () => setPhase({ kind: 'idle' }),
        });
        return;
      }
    } catch {
      setPhase({
        kind: 'error',
        message: 'এই ডিভাইসে সংরক্ষণ হয়নি — ব্রাউজার স্টোরেজে জায়গা নেই বা বন্ধ আছে।',
        retry: () => setPhase({ kind: 'idle' }),
      });
      return;
    }
    setPhase({ kind: 'syncing', note: 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' });
    confirmInBackground('পাঠের অগ্রগতি cloud-এ সংরক্ষিত হয়েছে।');
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={BookOpen}
        title="সিলেবাস ও পাঠ পরিকল্পনা"
        sub={`${activeClass || 'শ্রেণি নেই'} · অধ্যায় ${toBn(rows.length)}টি · অগ্রগতি ${toBn(progressPct)}%`}
      />
      <SaveBanner phase={phase} />

      <div className="flex flex-wrap gap-1.5">
        {classNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              setSelectedClass(name);
              setSelectedSubjectId('ALL');
            }}
            className={chipCls(activeClass === name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedSubjectId('ALL')}
          className={chipCls(selectedSubjectId === 'ALL')}
        >
          সব বিষয়
        </button>
        {classSubjects.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedSubjectId(s.id)}
            className={chipCls(selectedSubjectId === s.id)}
          >
            {subjectName(s)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedTerm('ALL')}
          className={chipCls(selectedTerm === 'ALL')}
        >
          সব টার্ম
        </button>
        {terms.map((term) => (
          <button
            key={term}
            type="button"
            onClick={() => setSelectedTerm(term)}
            className={chipCls(selectedTerm === term)}
          >
            {term}
          </button>
        ))}
      </div>
      <SearchBox value={query} onChange={setQuery} placeholder="অধ্যায় বা টপিক খুঁজুন..." />

      <button type="button" onClick={() => setFormOpen((v) => !v)} className={primaryBtnCls}>
        <Plus size={15} /> {formOpen ? 'বন্ধ করুন' : 'নতুন অধ্যায় যোগ করুন'}
      </button>
      {formOpen && (
        <section className={`${premiumCardCls} p-5 space-y-3`}>
          <div>
            <label className={labelCls} htmlFor="batch4-syl-subject">বিষয়</label>
            <select
              id="batch4-syl-subject"
              className={inputCls}
              value={form.subjectId || classSubjects[0]?.id || ''}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
            >
              {classSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {subjectName(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="batch4-syl-term">টার্ম</label>
              <select
                id="batch4-syl-term"
                className={inputCls}
                value={form.termName}
                onChange={(e) => setForm({ ...form, termName: e.target.value })}
              >
                {terms.map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="batch4-syl-periods">মোট পিরিয়ড</label>
              <input
                id="batch4-syl-periods"
                className={inputCls}
                inputMode="numeric"
                value={form.totalPeriods}
                onChange={(e) => setForm({ ...form, totalPeriods: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="batch4-syl-chapter">অধ্যায় নং</label>
            <input
              id="batch4-syl-chapter"
              className={inputCls}
              value={form.chapterNo}
              onChange={(e) => setForm({ ...form, chapterNo: e.target.value })}
              placeholder="যেমন: অধ্যায় ১"
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="batch4-syl-title">অধ্যায়ের নাম</label>
            <input
              id="batch4-syl-title"
              className={inputCls}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="অধ্যায়ের শিরোনাম"
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="batch4-syl-topics">টপিকসমূহ</label>
            <input
              id="batch4-syl-topics"
              className={inputCls}
              value={form.topics}
              onChange={(e) => setForm({ ...form, topics: e.target.value })}
              placeholder="কমা দিয়ে টপিক লিখুন"
            />
          </div>
          <button type="button" onClick={handleAdd} className={primaryBtnCls}>
            অধ্যায় সংরক্ষণ করুন
          </button>
        </section>
      )}

      {rows.length === 0 && (
        <p className={`text-center text-xs font-bold py-4 ${mutedCls}`}>
          এই শ্রেণি/বিষয়ে কোনো সিলেবাস অধ্যায় নেই।
        </p>
      )}
      {rows.map((item) => {
        const total = item.totalPeriods || 0;
        const done = item.completedPeriods || 0;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return (
          <article key={item.id} className={`${premiumCardCls} p-4 space-y-2.5`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-[#14201d] dark:text-white">
                  {item.chapterNo ? `${item.chapterNo} · ` : ''}
                  {item.title}
                </p>
                <p className={`text-[11px] font-semibold ${mutedCls}`}>
                  {item.subjectName || subjects.find((s) => s.id === item.subjectId)?.nameBn || 'বিষয়'} ·{' '}
                  {item.termName}
                  {item.topics ? ` · ${item.topics}` : ''}
                </p>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${
                  item.status === 'COMPLETED'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : item.status === 'IN_PROGRESS'
                      ? 'bg-[var(--color-brand-light)] text-[var(--color-brand)] dark:bg-white/5'
                      : 'bg-[#faf8f4] text-[#7a847e] dark:bg-white/5 dark:text-slate-400'
                }`}
              >
                {SYLLABUS_STATUS_LABEL[item.status]}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 overflow-hidden">
                <div
                  className="h-full bg-[var(--color-brand)] rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className={`text-[11px] font-black shrink-0 ${premiumNumberCls}`}>
                {toBn(done)}/{toBn(total)} পিরিয়ড
              </span>
            </div>
            {isRecordUnconfirmed('syllabusItems', item.id) && (
              <p className="text-[11px] font-bold text-[#d97706] dark:text-amber-300">
                cloud-এ যায়নি — উপরের ব্যানার থেকে আবার চেষ্টা করুন।
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={done <= 0}
                onClick={() => handleProgress(item, -1)}
                className="flex-1 min-h-[44px] rounded-xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-40 text-[#14201d] dark:text-white"
              >
                −১ পিরিয়ড
              </button>
              <button
                type="button"
                disabled={total > 0 && done >= total}
                onClick={() => handleProgress(item, 1)}
                className="flex-1 min-h-[44px] rounded-xl bg-[var(--color-brand)] text-white text-[12px] font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-40"
              >
                +১ পিরিয়ড শেষ
              </button>
            </div>
          </article>
        );
      })}
      <DesktopDoor onDesktop={onDesktop} tab="syllabus_planner" label="সম্পাদনা, মোছা ও প্রিন্ট" />
    </div>
  );
}
