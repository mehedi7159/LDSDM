import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useTheme, ACCENT_THEMES, CURATED_ACCENTS } from '../context/ThemeContext';
import { calculateSubjectGrade, calcPassRate } from '../services/gradingEngine';
import { compareMeritOrder } from '../services/meritOrder';
import { studentAbsentSubjectCount, studentAppearedInExam, studentCountedInExamResults } from '../services/examPassRate';
import { calculateTotalGPA, generateVoucherNo, toBengali } from '../services/utils';
import { normalizeRoleKey, bestDesignationRole } from '../services/roleResolution';
import {
  dashboardRoleKeyFromMobileHome,
  defaultLayout,
  loadDashboardLayout,
  loadDashboardLayoutLocal,
  resolveVisibleSections,
  type DashboardLayout
} from '../services/dashboardLayout';
import { resolveGuardianChildren } from '../services/guardianScope';
import { getAdmissionApplications, updateAdmissionApplicationStatus } from '../services/admissionApplicationsService';
import { scheduledExamSubjectIds, latestMarksByStudent } from '../services/examService';
import { componentSpecs, componentTotal, examMarksProgress, type ComponentKey } from '../services/examProgress';
import { shouldAutoAdvance, matchesMarksSearch, marksDraftKey, sortStudentsByStudentId, normalizeMarkInput } from '../services/marksEntryUx';
import { PWAInstallButton } from './ui/PWAInstallButton';
import { ServerDataGate } from './ui/ServerDataGate';
import { SyncStatusDot } from './ui/SyncStatusDot';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { UnconfirmedBadge } from './ui/UnconfirmedBadge';
import { SegmentedControl } from './ui/SegmentedControl';
import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { dailyAttendanceService, filterStudentRecordsByDateAndClass, calculateStudentAttendanceForExamFromRecords, getStudentMonthlySummaryFromRecords, isFridayDate, DailyStudentAttendanceRecord, DailyStaffAttendanceRecord, AttendanceStatus } from '../services/dailyAttendanceService';
import { attCardCls, attAvatarTint, attInitials, RosterCard, RosterQuickActions, RosterSummaryChips } from './attendance/RosterCard';
import { AverageTuitionFeeCard } from './finance/AverageTuitionFeeCard';
import { averageTuitionFee } from '../services/averageTuitionFee';
import { PrincipalDiary } from './mobile/PrincipalDiary';
import { AcademicCalendarView } from './academic/AcademicCalendarView';
import { upcomingItems, holidayOnDate, bnDateLong } from '../services/academicCalendarGrid';
import { upcomingHolidayNotice, holidays2027Missing } from '../services/holidays2027';
import { TeacherEvaluationPage, useTeacherEvaluations, evaluationSummary } from './TeacherEvaluation';
import { evaluationTotal, evaluationBand, regularityFromAttendance, evaluationRecordId, admissionCountForTeacher, admissionScoreFromCount, contractRenewalsDue } from '../services/teacherEvaluation';
import { buildPrincipalDiary } from '../services/principalDiary';
import { recordedGender, suggestGenderFromName, genderCounts, classGenderCounts, matchesGenderFilter, autoGenderForForm, type GenderFilter } from '../services/studentGender';
import { studentsInSelectedClass } from '../services/selectedClassStudents';
import { readSeatPlanCache } from '../services/seatPlanStore';
import { TcPage, TeacherAssignmentPage, StaffAssignmentsPage, PayrollPage, FeeStructurePage, MySettingsPage, BrandingPage, SmsGatewayPage, ResultSmsPage, SyllabusPage } from './mobile/Batch4Pages';
import { PromotionPage, StudentReportsPage, StudentIdCardsPage, StaffIdCardsPage } from './mobile/Batch5Students';
import { MonthlyAttendanceSheetPage, SyncExamAttendancePage, AttendanceReportsPage } from './mobile/Batch5Attendance';
import { BlankMarksheetPage, TabulationSheetPage, WebResultsPage, ExamAnalyticsPage, PublicWebResultsPage } from './mobile/Batch5Results';
import { StaffAnalyticsPage, RecycleBinPageMobile, SuperadminAuditPage, DiagnosticsPage, BackupPage, BoardingMessPage, IslamicWelfarePage } from './mobile/Batch5System';
import { toAsciiDigits, resolveUniqueStudentId, nextFreeRoll } from '../services/studentService';
import { collectTakenStudentIds, currentAcademicYearLabel, nextAdmissionStudentId, studentIdHistoryOf } from '../services/studentIdRule';
import { normalizeFeeArrangement, classFeeBase, toFeeNumber } from '../services/studentFeeArrangement';
import { nextEmployeeCode } from '../services/staffCode';
import { dueMonthChipLabel, dueCardTotals, smsReminderLink, callReminderLink } from '../services/feeDueCard';
import { buildWhatsAppLink } from '../services/guardianMessageRules';
import { DESIGNATION_OPTIONS } from '../services/staffRole';
import { ATTENDANCE_CLOUD_FAILURE_MESSAGE, MARKS_CLOUD_FAILURE_MESSAGE, LEAVE_CLOUD_FAILURE_MESSAGE, STAFF_CLOUD_FAILURE_MESSAGE, STUDENTS_CLOUD_FAILURE_MESSAGE, STUDENT_DELETE_CLOUD_FAILURE_MESSAGE, EXAMS_CLOUD_FAILURE_MESSAGE, MARK_ENTRY_CLOUD_FAILURE_MESSAGE, feeCloudFailureMessage, RECEIPT_LOCAL_ONLY_NOTE, RETRY_LABEL } from '../services/cloudConfirm';
import { paidExamFeeKeys, examFeePaidKey } from '../services/examFeeService';
import { isMarkEntryAllowedForExam } from '../services/markEntryGate';
import { TEACHER_HOME_PHASES, resolveTeacherHomeAction, teacherHomeActionLabel } from '../services/teacherHomeAction';
import { STAFF_LEAVE_TYPE_OPTIONS, computeLeaveDays, buildStaffLeaveRequest, decideStaffLeave, sanitizeProfileEdit } from '../services/staffSelfService';
import { DAYS_OF_WEEK } from '../services/academicScheduleService';
import { DayOfWeek } from '../types/academic';
import { calculateClassDuesSummary, calculateTotalDues, calculateSingleStudentDue, getDueReminderMessage, calculateFeeAging, academicYearFallbackStartMonth, StudentDueProfile, FeeAging } from '../services/studentDuesService';
import { Student, MarkRecord, Exam, Subject, FinanceTransaction, PaymentMethod, StaffLeaveRecord, TrashItem, TeacherHomePhase } from '../types';
import {
  Home,
  LayoutGrid,
  CheckSquare,
  PenTool,
  Users,
  Wallet,
  Receipt,
  FileSpreadsheet,
  Bell,
  BookOpen,
  Briefcase,
  ChevronRight,
  Calendar,
  CalendarDays,
  Clock,
  MapPin,
  Award,
  CreditCard,
  LogOut,
  CheckCircle2,
  FileText,
  GraduationCap,
  ArrowLeft,
  X,
  Phone,
  PieChart,
  Palette,
  Printer,
  Search,
  MessageCircle,
  Copy,
  Check,
  Send,
  Save,
  DollarSign,
  User,
  TrendingUp,
  ClipboardList,
  Sparkles,
  Sun,
  Moon,
  Lock,
  BarChart3,
  Globe,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  ListChecks,
  MoreVertical,
  Info
} from 'lucide-react';

/**
 * StaffMobileApp — Tutor App-style premium mobile experience for staff roles
 * (teacher / accountant-cashier / office staff / guardian).
 *
 * Design tokens copied from the Tutor App:
 *  page #faf8f4 · card #ffffff · ink #14201d · line #e7e2d9
 *  accent teal #0d9488 (var(--color-brand)) · soft brand var(--color-brand-light)
 *  success #10b981 · warning #f59e0b · danger #ef4444 · info #3b82f6
 *  dark: page #0d1210 · card #161d1a
 *
 * Data logic (role detection, class-teacher scoping, dues, attendance,
 * marks) is ported from the previous MobileRoleAppView so behaviour and
 * saved data stay identical — only the presentation is new.
 */

interface StaffMobileAppProps {
  onLogout?: () => void;
  renderModuleContent?: (moduleKey: string) => React.ReactNode;
  // Desktop backup shortcut parity: opens Settings > Backup sub-tab
  // (the standalone backup_recovery tab denies a pure principal).
  onOpenSettingsSubTab?: (subTab: string) => void;
  onOpenStudentProfile?: (studentId: string) => void;
}

// Premium palette for EVERY mobile role (14 Dec 2026, Sagor: design
// is the same for everyone): warm off-white page, deep ink, accent
// used sparingly, hairline borders, unified icon chips.
const premiumPageCls = 'bg-[#f7f5f0] dark:bg-[#0d1210] text-[#14201d] dark:text-[#e8ece9]';
const premiumCardCls = 'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const premiumIconChipCls = 'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]';
const premiumSectionLabelCls = 'text-[11px] font-bold uppercase tracking-[0.08em] whitespace-nowrap overflow-hidden text-ellipsis text-[#7a847e] dark:text-slate-400';
const premiumNumberCls = 'tabular-nums tracking-tight text-[#14201d] dark:text-white';
// 3-col card amounts (16 Dec screenshot: ৳১,৭৬৮,০০০ broke out of its
// card at fixed 15px): clamp to viewport, never wrap, tabular.
const premiumAmountCls = 'font-black tabular-nums tracking-tight whitespace-nowrap text-[clamp(11px,3.4vw,15px)] leading-tight mt-1';
// One-row filter chips (Sagor, 18 Dec): class filters used to wrap into
// three rows and push the list down. Single horizontal scroll row, each
// chip carries its count so the size of a class is visible before tapping.
const FilterChipRow: React.FC<{
  ariaLabel: string;
  options: { id: string; label: string; count?: string }[];
  value: string;
  onChange: (id: string) => void;
}> = ({ ariaLabel, options, value, onChange }) => (
  <div
    role="group"
    aria-label={ariaLabel}
    className="flex items-center gap-1.5 overflow-x-auto pb-1 -mb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
  >
    {options.map(opt => {
      const active = value === opt.id;
      return (
        <button
          key={opt.id}
          type="button"
          aria-pressed={active}
          onClick={() => onChange(opt.id)}
          className={`snap-start shrink-0 min-h-[40px] pl-3.5 ${opt.count !== undefined ? 'pr-1.5' : 'pr-3.5'} rounded-full text-[12px] font-black flex items-center gap-1.5 whitespace-nowrap cursor-pointer border active:scale-95 transition-[transform,background-color,color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] ${
            active
              ? 'brand-flat text-white border-transparent shadow-[0_6px_16px_rgba(20,32,29,0.16)]'
              : 'bg-white dark:bg-[#161d1a] text-[#5b6478] dark:text-slate-300 border-[#e7e2d9] dark:border-white/10'
          }`}
        >
          {opt.label}
          {opt.count !== undefined && (
            <span data-chip-count className={`chip-count text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full ${active ? 'bg-white/25 text-white' : 'brand-soft'}`}>
              {opt.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
// Small present-data visualisations, shared by dashboard cards.
function Ring({ pct, size = 64, stroke = 'var(--color-brand)', children }: { pct: number | null; size?: number; stroke?: string; children?: React.ReactNode }) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r;
  const filled = pct === null ? 0 : Math.max(0, Math.min(100, pct)) / 100;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="7" className="stroke-[#f0ece3] dark:stroke-white/10" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="7" strokeLinecap="round" stroke={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - filled)} />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</span>
    </span>
  );
}
function StackedBar({ segments }: { segments: { value: number; color: string }[] }) {
  const total = segments.reduce((sum, x) => sum + Math.max(0, x.value), 0);
  if (total <= 0) return null;
  return (
    <span className="flex h-2.5 w-full rounded-full overflow-hidden bg-[#faf8f4] dark:bg-white/5">
      {segments.filter(x => x.value > 0).map((x, i) => (
        <span key={i} className="h-full" style={{ width: `${(x.value / total) * 100}%`, background: x.color }} />
      ))}
    </span>
  );
}
// Dues aging share: চলতি / ১ মাস / ২+ মাস as one stacked bar + % legend.
function DuesAgingBar({ current, one, twoPlus, isEn, toBn }: { current: number; one: number; twoPlus: number; isEn: boolean; toBn: (n: number | string) => string }) {
  const total = current + one + twoPlus;
  if (total <= 0) return null;
  const pct = (v: number) => Math.round((v / total) * 100);
  const parts = [
    { v: current, color: '#dc2626', label: isEn ? 'This month' : 'চলতি' },
    { v: one, color: '#d97706', label: isEn ? '1 month' : '১ মাস' },
    { v: twoPlus, color: '#be123c', label: isEn ? '2+ months' : '২+ মাস' },
  ];
  return (
    <div className="space-y-1.5">
      <StackedBar segments={parts.map(x => ({ value: x.v, color: x.color }))} />
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-[#8a93a8]">
        {parts.map(x => (
          <span key={x.label} className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: x.color }} />
            {x.label} {toBn(pct(x.v))}%
          </span>
        ))}
      </p>
    </div>
  );
}

// Generic present-data bar rows for report hub sections.
function ReportBars({ title, rows, max, toBn }: { title: string; rows: { key?: string; label: string; value: number; display: string }[]; max?: number; toBn: (n: number | string) => string }) {
  if (!rows.length) return null;
  const cap = max ?? Math.max(...rows.map(r => r.value), 1);
  return (
    <section className={`${premiumCardCls} p-5 space-y-2.5`}>
      <h3 className={premiumSectionLabelCls}>{title}</h3>
      {rows.slice(0, 8).map((row, idx) => (
        <div key={row.key || `${row.label}-${idx}`} className="flex items-center gap-2 text-[12px] font-semibold">
          <span className="w-28 shrink-0 truncate">{row.label}</span>
          <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
            <span className="block h-full rounded-full brand-flat" style={{ width: `${Math.min(100, Math.round((row.value / cap) * 100))}%` }} />
          </span>
          <span className="shrink-0 font-black tabular-nums whitespace-nowrap">{toBn(row.display)}</span>
        </div>
      ))}
    </section>
  );
}
const premiumHeaderCls = 'bg-[#f7f5f0]/95 dark:bg-[#0d1210]/95 backdrop-blur-md border-b border-[#e7e2d9] dark:border-white/[0.07]';
const cardCls = premiumCardCls;
const softBg = 'bg-[#faf8f4] dark:bg-white/5';
// Attendance card helpers now live in ./attendance/RosterCard (shared with every roll-call view).
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Tutor late-picker drum wheels: hours 0-3 x minutes 0-59 (total 0-239).
const WHEEL_ITEM_H = 46;
const WHEEL_ROWS = 4;
const WHEEL_VIEW_H = WHEEL_ITEM_H * WHEEL_ROWS;
const WHEEL_PAD = (WHEEL_VIEW_H - WHEEL_ITEM_H) / 2;
const LATE_HOURS: number[] = [0, 1, 2, 3];
const LATE_MINUTE_VALUES: number[] = Array.from({ length: 60 }, (_, i) => i);
const LATE_MAX_TOTAL = 239;
const WHEEL_FADE = 'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)';
/** One scrollable drum column with scroll-snap (ported from Tutor's Attendance page). */
function WheelColumn(props: {
  values: number[];
  value: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
  ariaLabel: string;
}) {
  const { values, value, onChange, format, ariaLabel } = props;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const settleRef = useRef<number | null>(null);
  const mountedRef = useRef(false);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const idx = values.indexOf(value);
    if (idx < 0) return;
    const target = idx * WHEEL_ITEM_H;
    if (!mountedRef.current) {
      mountedRef.current = true;
      el.scrollTop = target;
      return;
    }
    if (Math.abs(el.scrollTop - target) > 1) {
      el.scrollTo({ top: target, behavior: 'smooth' });
    }
  }, [value, values]);
  useEffect(() => () => {
    if (settleRef.current) window.clearTimeout(settleRef.current);
  }, []);
  const handleScroll = () => {
    if (settleRef.current) window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      const el = scrollRef.current;
      if (!el) return;
      const idx = Math.min(values.length - 1, Math.max(0, Math.round(el.scrollTop / WHEEL_ITEM_H)));
      const v = values[idx];
      if (v !== value) onChange(v);
    }, 90);
  };
  return (
    <div
      ref={scrollRef}
      role="listbox"
      aria-label={ariaLabel}
      onScroll={handleScroll}
      className="late-wheel-scroll flex-1 overflow-y-auto"
      style={{
        height: WHEEL_VIEW_H,
        scrollSnapType: 'y mandatory',
        paddingTop: WHEEL_PAD,
        paddingBottom: WHEEL_PAD,
        scrollbarWidth: 'none',
      }}
    >
      {values.map(v => {
        const selected = v === value;
        return (
          <button
            key={v}
            type="button"
            role="option"
            aria-selected={selected}
            onClick={() => onChange(v)}
            className="w-full flex items-center justify-center"
            style={{
              height: WHEEL_ITEM_H,
              scrollSnapAlign: 'center',
              background: 'transparent',
              fontSize: selected ? 24 : 18,
              fontWeight: selected ? 800 : 500,
              color: selected ? '#d97706' : '#8a93a8',
              transition: 'font-size 120ms ease, color 120ms ease',
            }}
          >
            {format(v)}
          </button>
        );
      })}
    </div>
  );
}

// Late drum picker — one modal for both roll-calls (U3: extracted from
// the student roll-call so the staff roll-call reuses it instead of a
// copy). Presentational: hours/minutes + confirm/cancel come from the
// caller. Digits use the shared toBengali (same mapping as the old
// component-local toBn).
function LatePickerModal(props: {
  personName: string;
  personId: string;
  hours: number;
  minutes: number;
  isEn: boolean;
  onHours: (v: number) => void;
  onMinutes: (v: number) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { personName, personId, hours, minutes, isEn, onHours, onMinutes, onCancel, onConfirm } = props;
  const total = hours * 60 + minutes;
  const mm = String(minutes).padStart(2, '0');
  const tint = attAvatarTint(personId);
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'rgba(15, 20, 35, 0.45)' }}
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-[440px] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-xl bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="shrink-0 flex items-center justify-between px-5 sm:px-6 pt-5 sm:pt-6 pb-3">
          <h2 className="text-[17px] font-bold">{personName}</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label={isEn ? 'Cancel' : 'বাতিল'}
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-[#faf8f4] dark:bg-white/5 text-[#5b6478] dark:text-slate-400 cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6 pb-4">
          <style>{'.late-wheel-scroll::-webkit-scrollbar{display:none}'}</style>
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-[14px] shrink-0"
                style={{ background: tint.bg, color: tint.color }}
              >
                {attInitials(personName)}
              </div>
              <p className="text-[15px] font-bold">
                {personName} {isEn ? 'was late by how much?' : 'কতক্ষণ দেরি করেছে?'}
              </p>
            </div>
            <div className="rounded-2xl py-3 px-4 text-center bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10">
              <p className="text-[38px] leading-none font-extrabold tabular-nums text-[#d97706] dark:text-amber-300" aria-live="polite">
                {toBengali(hours)}:{toBengali(mm)}
              </p>
              <p className="mt-1.5 text-[13px] font-semibold text-[#5b6478] dark:text-slate-400">
                {toBengali(hours)} {isEn ? 'hr' : 'ঘণ্টা'} {toBengali(minutes)} {isEn ? 'min' : 'মিনিট'}
              </p>
            </div>
            <div>
              <div className="flex gap-2 mb-1">
                <p className="flex-1 text-center text-[12px] font-bold text-[#5b6478] dark:text-slate-400">
                  {isEn ? 'Hours' : 'ঘণ্টা'}
                </p>
                <p className="flex-1 text-center text-[12px] font-bold text-[#5b6478] dark:text-slate-400">
                  {isEn ? 'Minutes' : 'মিনিট'}
                </p>
              </div>
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 pointer-events-none rounded-xl bg-[#fef3c7] dark:bg-amber-500/15 border-y border-[#e7e2d9] dark:border-white/10"
                  style={{ height: 46 }}
                />
                <div
                  className="relative flex gap-2"
                  style={{ maskImage: WHEEL_FADE, WebkitMaskImage: WHEEL_FADE }}
                >
                  <WheelColumn
                    values={LATE_HOURS}
                    value={hours}
                    onChange={onHours}
                    format={v => toBengali(v)}
                    ariaLabel={isEn ? 'Hours' : 'ঘণ্টা'}
                  />
                  <WheelColumn
                    values={LATE_MINUTE_VALUES}
                    value={minutes}
                    onChange={onMinutes}
                    format={v => toBengali(String(v).padStart(2, '0'))}
                    ariaLabel={isEn ? 'Minutes' : 'মিনিট'}
                  />
                </div>
              </div>
            </div>
            {total === 0 && (
              <p className="text-center text-[12px] font-bold text-[#dc2626] dark:text-rose-300">
                {isEn ? 'Pick at least 1 minute' : 'কমপক্ষে ১ মিনিট বেছে নিন'}
              </p>
            )}
          </div>
        </div>
        <div
          className="shrink-0 px-5 sm:px-6 pt-3 rounded-b-3xl bg-white dark:bg-[#161d1a] border-t border-[#e7e2d9] dark:border-white/10"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}
        >
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 h-12 rounded-xl text-[14px] font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="button"
              disabled={total === 0}
              onClick={onConfirm}
              className="flex-1 h-12 rounded-xl text-[14px] font-bold text-white disabled:opacity-50 bg-[#f59e0b] cursor-pointer"
            >
              {isEn ? 'Save' : 'সংরক্ষণ করুন'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


// Short Bengali month names for report bars ("2026-09" -> "সেপ ২০২৬" via bnMonth below).
const BN_MONTH_SHORT = ['জান', 'ফেব', 'মার', 'এপ্র', 'মে', 'জুন', 'জুল', 'আগ', 'সেপ', 'অক্ট', 'নভে', 'ডিস'];
const bnMonthLabel = (yyyyMm: string): string => {
  const y = yyyyMm.slice(0, 4);
  const m = Number(yyyyMm.slice(5, 7));
  if (!y || !m || m < 1 || m > 12) return yyyyMm;
  return `${BN_MONTH_SHORT[m - 1]} ${y}`;
};

// Local wall-clock month (YYYY-MM). toISOString() is UTC, so it reads a
// day ahead after midnight local at a month boundary — never use it for
// the fee month.
const localMonthStr = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const StaffMobileApp: React.FC<StaffMobileAppProps> = ({ onLogout, renderModuleContent, onOpenSettingsSubTab, onOpenStudentProfile }) => {
  const {
    authUser,
    currentMember,
    currentRole,
    currentUser,
    effectiveRoles,
    schoolProfile,
    students = [],
    classes = [],
    subjects = [],
    marks = [],
    exams = [],
    examSubjectAssignments = [],
    transactions = [],
    feeStructures = [],
    feeTypes = [],
    academicYears = [],
    notices = [],
    classRoutines = [],
    calendarEvents = [],
    syllabusItems = [],
    teachers = [],
    dailyStudentAttendance = [],
    dailyStaffAttendance = [],
    addTransaction,
    confirmAttendanceCloudSync,
    confirmStaffAttendanceCloudSync,
    confirmFeeCloudSync,
    confirmMarksCloudSync,
    confirmLeavesCloudSync,
    confirmStaffCloudSync,
    confirmStudentsCloudSync,
    updateTeacher,
    staffLeaves = [],
    setStaffLeaves,
    updateStudent,
    bulkUpdateStudents,
    deleteStudent,
    deleteTeacher,
    addStudent,
    addTeacher,
    addSubject,
    addClass,
    confirmSubjectsCloudSync,
    confirmClassesCloudSync,
    trashBin = [],
    bulkUpdateMarks,
    isRecordUnconfirmed,
    markEntryEnabled,
    setMarkEntryEnabled,
    confirmMarkEntryEnabledCloudSync,
    updateSchoolProfile,
    confirmSchoolProfileCloudSync,
    updateExam,
    confirmExamsCloudSync,
    language,
    setLanguage,
    hasPermission,
    pinGuardianStudentId,
    logoutAdmin,
    setActiveTab,
    isAdmin,
    isSuperAdmin,
    pendingMembers = [],
    classTeacherAssignments = [],
    addNotice,
    confirmNoticesCloudSync,
    approveMember,
    rejectMember,
    refreshPendingMembers,
    users = [],
    setTeachers,
    setUsers,
  } = useApp();

  const { accentTheme, setAccentTheme, darkMode, setDarkMode } = useTheme();
  const teacherEvaluations = useTeacherEvaluations();
  const isEn = language === 'en';

  // 1. Determine the mobile home for this person.
  //
  // PRECEDENCE (the accountant→teacher fix; see services/roleResolution.ts):
  //   (a) the logged-in ACCOUNT's own stored role is authoritative —
  //       the old code read `currentMember?.roleId || currentUser?.role`,
  //       so a stale 'role_teacher' member document (or a CustomRole
  //       document resolved from it) shadowed the account and routed
  //       an accountant to the teacher home;
  //   (b) then the member document's roleId;
  //   (c) then the CustomRole name/displayName signals (custom roles
  //       with generated ids);
  //   (d) then the role derived from the LINKED staff record's
  //       designation — across ALL matching records, so a leftover
  //       plain-teacher duplicate cannot beat the record whose
  //       designation says "Accountant";
  //   (e) then the permission fallback (finance-entry without
  //       marks-entry means accounts work);
  //   (f) default 'teacher'.
  // 'teacher' is the weakest stamp at every step (it was the historical
  // default written by older code), so a non-teacher signal found at a
  // later step still beats a teacher stamp found earlier.
  type MobileHome = 'teacher' | 'cashier' | 'parent' | 'staff' | 'principal';
  const homeForRoleKey = (raw?: string | null): MobileHome | null => {
    const key = normalizeRoleKey(raw);
    if (key === 'accountant') return 'cashier';
    if (key === 'teacher') return 'teacher';
    if (key === 'guardian') return 'parent';
    if (key === 'staff') return 'staff';
    // Principal / super_admin / plain admin share the admin-tier home.
    if (key === 'principal' || key === 'super_admin') return 'principal';
    if (String(raw || '').trim().toLowerCase().replace(/^role_/, '') === 'admin') return 'principal';
    return null;
  };

  const primaryHome = useMemo<MobileHome>(() => {
    // Guardian PIN session (L7): no account, no role — the parent
    // home is the only home that makes sense (the PIN student is the
    // guardian's only child).
    if (pinGuardianStudentId) return 'parent';
    // Plain admin (isAdmin flag, no principal role): same admin-tier
    // home as principal — desktop parity, no new access (tab gates
    // in App.tsx still decide what opens).
    if (isAdmin) return 'principal';
    // (a) account role, then (b) member roleId — non-teacher wins.
    const accountHome = homeForRoleKey(currentUser?.role);
    if (accountHome && accountHome !== 'teacher') return accountHome;
    const memberHome = homeForRoleKey(currentMember?.roleId);
    if (memberHome && memberHome !== 'teacher') return memberHome;

    // (c) CustomRole name/displayName signals (English + Bangla).
    const hay = `${String(currentRole?.name || '').toLowerCase()} ${String(currentRole?.displayName || '').toLowerCase()}`;
    if (hay.includes('account') || hay.includes('cashier') || hay.includes('হিসাব') || hay.includes('ক্যাশ')) return 'cashier';
    if (hay.includes('guardian') || hay.includes('parent') || hay.includes('অভিভাবক')) return 'parent';
    if (hay.includes('librarian') || hay.includes('গ্রন্থাগার')) return 'staff';

    // (d) linked staff records' designations — best (non-teacher) wins.
    const email = String(currentUser?.email || authUser?.email || '').toLowerCase();
    const phone = currentUser?.phone || currentMember?.phone || '';
    const linked = teachers.filter(t =>
      (currentUser?.id && (t.id === currentUser.id || t.userId === currentUser.id)) ||
      (email !== '' && t.email && t.email.toLowerCase() === email) ||
      (phone !== '' && t.phone && t.phone === phone)
    );
    if (linked.length > 0) {
      const derivedHome = homeForRoleKey(bestDesignationRole(linked));
      if (derivedHome && derivedHome !== 'teacher') return derivedHome;
    }

    // Remaining teacher signals from the old combined check.
    if (hay.includes('teacher') || hay.includes('শিক্ষক') || hay.includes('মৌলভী') || hay.includes('মাওলানা')) return 'teacher';
    if (hay.includes('staff') || hay.includes('office') || hay.includes('অফিস')) return 'staff';
    if (accountHome) return accountHome; // the account's teacher stamp
    if (memberHome) return memberHome;

    // (e) permission fallback.
    try {
      if (typeof hasPermission === 'function') {
        const canFee = !!(hasPermission('fees.create' as any) || hasPermission('finance.create' as any) || hasPermission('payments.create' as any));
        const canMarks = !!hasPermission('marks.create' as any);
        const canAttend = !!hasPermission('attendance.create' as any);
        if (canFee && !canMarks && !canAttend) return 'cashier';
      }
    } catch { /* keep default below */ }
    return 'teacher'; // (f) Default role for standard instructors
  }, [currentMember, currentUser, currentRole, hasPermission, teachers, authUser, pinGuardianStudentId, isAdmin]);

  // Multi-role: every effective role that has a mobile home is offered
  // in the switcher; the primary role's home comes first and is the
  // default. Single-role users get exactly one home → no switcher,
  // UI unchanged for them.
  const availableHomes = useMemo<MobileHome[]>(() => {
    const homes: MobileHome[] = [];
    const add = (h: MobileHome | null) => {
      if (h && !homes.includes(h)) homes.push(h);
    };
    add(primaryHome);
    (effectiveRoles || []).forEach(k => add(homeForRoleKey(k)));
    return homes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryHome, effectiveRoles]);

  const [homeOverride, setHomeOverride] = useState<MobileHome | null>(null);

  // Dashboard layout (22 Nov 2026): the SAME per-user layout as the
  // desktop Dashboard. On the mobile home only the hero and the stat
  // cards map to layout sections; the other home cards are role-work
  // cards (routine, class reports, collections, staff cards, parent
  // children, next-task nudge), not report sections.
  const mobileLayoutUserId = currentUser?.id || 'anonymous';
  const [mobileLayout, setMobileLayout] = useState<DashboardLayout>(() =>
    loadDashboardLayoutLocal(mobileLayoutUserId) ?? defaultLayout()
  );
  useEffect(() => {
    let cancelled = false;
    loadDashboardLayout(mobileLayoutUserId).then(({ layout }) => { if (!cancelled) setMobileLayout(layout); });
    const onChanged = () => {
      const local = loadDashboardLayoutLocal(mobileLayoutUserId);
      if (local) setMobileLayout(local);
    };
    window.addEventListener('dashboard-layout-changed', onChanged);
    return () => { cancelled = true; window.removeEventListener('dashboard-layout-changed', onChanged); };
  }, [mobileLayoutUserId]);
  const userRole: MobileHome =
    homeOverride && availableHomes.includes(homeOverride) ? homeOverride : primaryHome;
  // Sagor 21 Dec: mark-entry on/off gates principal/teacher only; the
  // admin (owner/super_admin) always enters. The mobile home maps
  // principal and super_admin to the same 'principal' home, so the
  // bypass signal must come from the account, never from userRole.
  const isMarkEntryAdmin = isSuperAdmin || (effectiveRoles || []).includes('super_admin') || currentUser?.role === 'super_admin';
  const markEntryRole = isMarkEntryAdmin ? 'admin' : (currentUser?.role || userRole);
  const resolvedMobileSections = resolveVisibleSections(mobileLayout, dashboardRoleKeyFromMobileHome(userRole), 'mobile');
  // Batch 2 (13 Dec): principal/admin home renders every dashboard
  // section; other homes keep exactly hero + mobileStats as before
  // (their role-work cards below are not layout sections).
  const mobileVisibleSections = userRole === 'principal' ? resolvedMobileSections : resolvedMobileSections.filter(id => id === 'hero' || id === 'mobileStats');

  const [activeBottomNav, setActiveBottomNav] = useState<string>('home');
  const keyboardOpen = useKeyboardOpen();
  const [moreOpen, setMoreOpen] = useState(false);
  const [activeSubModule, setActiveSubModule] = useState<string | null>(null);
  // Job 3 G4: the guardian portal reads its tab from sessionStorage
  // ONCE, at mount (useState initializer). Tapping another bottom-nav
  // tab while the portal is already open would leave the same
  // 'guardian_portal' module mounted, so the new hint would never be
  // read. Bumping this key remounts the portal passthrough, so the
  // portal opens on the tapped tab. It changes nothing else: every
  // other module keeps its key, and the portal's data/route is
  // untouched.
  const [guardianPortalKey, setGuardianPortalKey] = useState(0);
  const [showProfile, setShowProfile] = useState(false);

  // Job 4: "সব মডিউল" directory screen (principal-only hub). Opens from
  // the More sheet; lists every admin module grouped like the desktop
  // rail. Each tile opens the module through the existing passthrough.
  const [showAllModules, setShowAllModules] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');

  // Step 4 (25 Oct 2026): staff leave request screen (NOT self-attendance —
  // staff attendance stays admin-only). Staff-submitted requests are
  // always PENDING; approval happens on desktop.
  const [showLeave, setShowLeave] = useState(false);
  const [leaveType, setLeaveType] = useState<StaffLeaveRecord['leaveType']>('CASUAL');
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveFailure, setLeaveFailure] = useState<string | null>(null);
  const [leaveSuccess, setLeaveSuccess] = useState<string | null>(null);
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // Step 4: own profile edit — display fields only (name, nameBn,
  // employeeCode). Credential/designation/class fields stay admin-only.
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editNameBn, setEditNameBn] = useState('');
  const [editEmployeeCode, setEditEmployeeCode] = useState('');
  const [profileFailure, setProfileFailure] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  // Tutor-style accent + mode picker in the shell top bar (all roles).
  // Popup stays open on selection (like Tutor) — only an outside tap closes it.
  const [showThemePicker, setShowThemePicker] = useState(false);
  // S7: pickers show 5 curated accents first; the rest behind "আরও".
  const [showAllAccents, setShowAllAccents] = useState(false);
  const visibleAccents = showAllAccents
    ? ACCENT_THEMES
    : ACCENT_THEMES.filter(t => CURATED_ACCENTS.includes(t.id));
  const themePickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onOutsideTap = (e: MouseEvent) => {
      if (themePickerRef.current && !themePickerRef.current.contains(e.target as Node)) setShowThemePicker(false);
    };
    document.addEventListener('mousedown', onOutsideTap);
    return () => document.removeEventListener('mousedown', onOutsideTap);
  }, []);
  const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);
  // Truthful-save failure notices (25 Oct 2026): set only when the
  // awaited cloud confirmation fails. Local data is never dropped — the
  // banner stays until a retry confirms the write.
  const [attendanceCloudFailure, setAttendanceCloudFailure] = useState<string | null>(null);
  const [feeCloudFailure, setFeeCloudFailure] = useState<string | null>(null);
  const [marksCloudFailure, setMarksCloudFailure] = useState<string | null>(null);
  // 7 Nov 2026 Job 7 (instant/optimistic saves): in-flight flags for the
  // three mobile saves below — the submit button shows its working label
  // and stays disabled while the background cloud confirm runs, so a
  // double-tap cannot file the same marks/leave/attendance twice.
  const [attendanceSaving, setAttendanceSaving] = useState(false);
  const [attendanceRetrying, setAttendanceRetrying] = useState(false);
  const [marksSaving, setMarksSaving] = useState(false);
  const [marksRetrying, setMarksRetrying] = useState(false);
  const [marksClosedNotice, setMarksClosedNotice] = useState<string | null>(null);
  const [marksRejectedNotice, setMarksRejectedNotice] = useState<string | null>(null);
  const [leaveRetrying, setLeaveRetrying] = useState(false);

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message — a generic message
  // after a long silent wait is what made the Save button look dead.
  // Same helper shape as Job 0 (StudentManager); the fallback differs
  // per field, so it is a parameter here.
  const confirmErrorMessage = (result: { message?: string; rawMessage?: string }, fallback: string) =>
    (result.rawMessage?.includes('timed out')
      ? (isEn ? 'Timed out — slow internet, the save did not finish. Try again on a better connection.' : 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।')
      : (result.message || fallback));

  // Helper for Bengali number formatting
  const toBn = (num: number | string | undefined | null) => {
    if (num === undefined || num === null || num === '') return '';
    const str = String(num);
    const banglaNums: Record<string, string> = {
      '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
      '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
      '.': '.'
    };
    return str.split('').map(c => banglaNums[c] || c).join('');
  };

  // 2. Class Scope Isolation for Teacher — only the classes they are assigned to
  // 24 Oct 2026 visibility fix: NO silent fallback to the first class.
  // A teacher whose record carries no assignedClasses used to be handed
  // classes[0] (and the switcher only renders for >1 class, so they
  // could not even switch away) — their saves then landed under a class
  // no class view queries for them. No assigned class now means an
  // honest empty state in the attendance module (see below), never a
  // wrong class's roster.
  const teacherClasses = useMemo(() => {
    // Principal/admin take attendance for every class on the native
    // screen; teachers stay scoped to their assigned classes.
    if (userRole === 'principal') {
      return classes.filter(c => c.status !== 'INACTIVE').map(c => c.name);
    }
    const assigned = currentMember?.assignedClasses || currentUser?.assignedClasses || [];
    return assigned.length > 0 ? assigned : [];
  }, [currentMember, currentUser, userRole, classes]);

  const [selectedClass, setSelectedClass] = useState<string>(() => {
    return teacherClasses[0] || '';
  });

  useEffect(() => {
    if (teacherClasses.length > 0 && !teacherClasses.includes(selectedClass)) {
      setSelectedClass(teacherClasses[0]);
    } else if (teacherClasses.length === 0 && selectedClass !== '') {
      setSelectedClass('');
    }
  }, [teacherClasses, selectedClass]);

  // Students isolated to the selected assigned class (teacher) / all active (others)
  const classStudents = useMemo(() => {
    if (userRole === 'teacher') {
      return students.filter(s => s.status === 'Active' && !s.isFormer && s.classLevel === selectedClass);
    }
    return students.filter(s => s.status === 'Active' && !s.isFormer);
  }, [students, selectedClass, userRole]);

  // হাজিরা/নম্বর এন্ট্রি: বেছে নেওয়া ক্লাসের ছাত্রই, অধ্যক্ষের জন্যও।
  // (classStudents অধ্যক্ষের ক্ষেত্রে পুরো মাদরাসা — ড্যাশবোর্ড/বকেয়ার জন্য।)
  const selectedClassStudents = useMemo(() => studentsInSelectedClass(students, selectedClass), [students, selectedClass]);

  // Dateless students accrue from the current academic year's January
  // (approved 2 Nov 2026); a real admission/created/paid start always wins.
  // Defined here (above the dues summaries) so the shared totals below
  // can use it — same fallback the desktop callers pass.
  const agingFallbackStart = useMemo(
    () => academicYearFallbackStartMonth(academicYears, localMonthStr()),
    [academicYears]
  );

  // Dues Summary for the teacher's class — the ONE shared dues total
  // (calculateTotalDues): finished months' unpaid dues ONLY. A month's
  // fee becomes due only after that month ends, so the current month's
  // unpaid fee is never inside totalDue; it stays available as
  // currentMonthDue for the collection views. The per-month ledger
  // (viewDuesSummary) keeps its own current-month summary below.
  const classDuesSummary = useMemo(() => {
    return calculateTotalDues(classStudents, feeStructures, transactions, localMonthStr(), feeTypes, agingFallbackStart);
  }, [classStudents, feeStructures, transactions, feeTypes, agingFallbackStart]);

  // All-students dues (accountant) — the same shared total.
  const allDuesSummary = useMemo(() => {
    if (userRole === 'teacher') return classDuesSummary;
    const active = students.filter(s => s.status === 'Active' && !s.isFormer);
    return calculateTotalDues(active, feeStructures, transactions, localMonthStr(), feeTypes, agingFallbackStart);
  }, [userRole, classDuesSummary, students, feeStructures, transactions, feeTypes, agingFallbackStart]);

  // Guardian scope: the signed-in guardian's OWN child(ren), resolved
  // by the single linkage in services/guardianScope.ts. Null for
  // sessions without the guardian role (unscoped — staff aggregates
  // above stay exactly as they are for those homes). An unlinked
  // guardian resolves to an EMPTY list, never a fallback student.
  const guardianChildren = useMemo(() => {
    // Guardian PIN session (L7): the PIN student is the only child.
    if (pinGuardianStudentId) return students.filter(s => s.id === pinGuardianStudentId);
    if (!(effectiveRoles || []).includes('guardian')) return null;
    return resolveGuardianChildren(currentUser, students, {
      phones: [currentMember?.phone],
      emails: [currentMember?.email, authUser?.email]
    });
  }, [pinGuardianStudentId, effectiveRoles, currentUser, currentMember, authUser, students]);

  // Recorded-only attendance aggregate over the guardian's children
  // (present / recorded days — no records anywhere means rate 0 with
  // recorded 0, which the stats render as "no records", not a rate).
  const guardianAttendance = useMemo(() => {
    let recorded = 0;
    let present = 0;
    (guardianChildren || []).forEach(child => {
      const s = calculateStudentAttendanceForExamFromRecords(dailyStudentAttendance, child.id);
      recorded += s.workingDays;
      present += s.totalPresent;
    });
    return { recorded, present, rate: recorded > 0 ? Math.round((present / recorded) * 100) : 0 };
  }, [guardianChildren, dailyStudentAttendance]);

  // This month's dues summed over the guardian's children only (the
  // parent home previously showed the WHOLE institution's dues here).
  // Finished months only — the same shared figure the guardian portal
  // shows (a month's fee becomes due only after that month ends).
  const guardianDuesTotal = useMemo(() => {
    if (!guardianChildren) return 0;
    return guardianChildren.reduce(
      (sum, child) => sum + calculateFeeAging(child, feeStructures, transactions, localMonthStr(), feeTypes, agingFallbackStart).totalAged,
      0
    );
  }, [guardianChildren, feeStructures, transactions, feeTypes, agingFallbackStart]);

  // Portal tab hint for the guardian self-service portal (consumed by
  // GuardianPortal's initial tab — see its sessionStorage bridge).
  const setPortalTabHint = (tab: 'results' | 'attendance' | 'fees') => {
    try { sessionStorage.setItem('ldsdm_guardian_portal_tab', tab); } catch { /* ignore */ }
  };

  // 3. Daily Attendance state
  const [attendanceDate, setAttendanceDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [studentAttendanceMap, setStudentAttendanceMap] = useState<Record<string, AttendanceStatus>>({});
  // Phase 3: late minutes per student (Tutor late-minutes picker).
  // Persisted on the record as the additive optional lateMinutes field;
  // old records simply lack it.
  const [lateMinutesMap, setLateMinutesMap] = useState<Record<string, number>>({});
  const [latePicker, setLatePicker] = useState<{ studentId: string; hours: number; minutes: number } | null>(null);
  // U3: staff roll-call state (native mobile module). The map holds
  // { status?, inTime?, outTime? } per staff member — an unmarked member
  // has NO entry (hub F1 rule: never default to PRESENT). Late minutes
  // live in staffLateMinutesMap (picker) and persist on the record as
  // the additive optional lateMinutes field (U6 — student-এর মতো);
  // old records simply lack it, so a reload shows just "দেরি".
  const [staffAttendanceMap, setStaffAttendanceMap] = useState<Record<string, { status?: AttendanceStatus; inTime?: string; outTime?: string }>>({});
  const [staffLateMinutesMap, setStaffLateMinutesMap] = useState<Record<string, number>>({});
  const [staffLatePicker, setStaffLatePicker] = useState<{ staffId: string; hours: number; minutes: number } | null>(null);
  const [staffSaving, setStaffSaving] = useState(false);
  // Phase 3: roll-call / monthly-sheet tabs + sheet month.
  const [attTab, setAttTab] = useState<'rollcall' | 'sheet'>('rollcall');
  const [sheetMonth, setSheetMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));

  // Step 3: the form map reads the SHARED context array (same data as the
  // singleton at init time). Deps deliberately stay [attendanceDate,
  // selectedClass]: this is editor state — a cloud arrival mid-edit must
  // not clobber the teacher's unsaved taps. The display memos below
  // carry the reactivity instead.
  useEffect(() => {
    const savedRecords = filterStudentRecordsByDateAndClass(dailyStudentAttendance, attendanceDate, selectedClass);
    const map: Record<string, AttendanceStatus> = {};
    const mins: Record<string, number> = {};
    savedRecords.forEach(r => {
      map[r.studentId] = r.status;
      if (r.status === 'LATE' && r.lateMinutes && r.lateMinutes > 0) mins[r.studentId] = r.lateMinutes;
    });
    setStudentAttendanceMap(map);
    setLateMinutesMap(mins);
  }, [attendanceDate, selectedClass]);

  // Phase 3 — HOLIDAY-OFF (user's rule): a calendar HOLIDAY/VACATION
  // event covering the selected date (for this class, when the event
  // names classes) means no roll-call that day. If records already
  // exist for the date+class (holiday declared after taking), the
  // roll-call still shows so saved data is never orphaned.
  const holidayForDate = (dateStr: string, classLevel: string) => {
    const fromNotice = holidayOnDate([], notices || [], dateStr);
    if (fromNotice) return { titleBn: fromNotice.title, title: fromNotice.title } as any;
    return (calendarEvents || []).find(ev => {
      const isHol = ev.isHoliday || ev.type === 'HOLIDAY' || ev.type === 'VACATION';
      if (!isHol) return false;
      if (dateStr < ev.startDate || dateStr > ev.endDate) return false;
      if (ev.applicableClasses && ev.applicableClasses.length > 0 && !ev.applicableClasses.includes(classLevel)) return false;
      return true;
    });
  };
  const attendanceHoliday = holidayForDate(attendanceDate, selectedClass);
  const attendanceSavedCount = filterStudentRecordsByDateAndClass(dailyStudentAttendance, attendanceDate, selectedClass).length;
  const attendanceDayOff = !!attendanceHoliday && attendanceSavedCount === 0;

  // Phase 3: monthly-sheet records for the selected class + month.
  // Step 3: reads the shared context array (reactive to cloud arrivals);
  // sheetByStudent derives from this memo, so it inherits reactivity.
  const sheetRecords = useMemo(() => {
    return dailyStudentAttendance.filter(
      r => r.classLevel === selectedClass && r.date.startsWith(sheetMonth)
    );
  }, [sheetMonth, selectedClass, studentAttendanceMap, dailyStudentAttendance]);

  // Phase 3: sheet calendar — one entry per day of the month with its
  // marks. Friday = weekly holiday (academicScheduleService labels
  // Friday 'সাপ্তাহিক ছুটি'); calendar HOLIDAY/VACATION days are
  // marked separately. No schoolProfile weekly-holiday setting exists,
  // so Fridays are display-marked only — roll-call is NOT blocked on
  // Fridays (only calendar events block entry).
  const [sheetView, setSheetView] = useState<'cards' | 'grid'>('cards');
  const sheetDays = useMemo(() => {
    const [y, m] = sheetMonth.split('-').map(Number);
    if (!y || !m) return [] as { day: number; dateStr: string; isFriday: boolean; holiday: string | null }[];
    const daysInMonth = new Date(y, m, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      const dateStr = `${sheetMonth}-${String(day).padStart(2, '0')}`;
      const isFriday = new Date(y, m - 1, day).getDay() === 5;
      const hol = holidayForDate(dateStr, selectedClass);
      return { day, dateStr, isFriday, holiday: hol ? (hol.titleBn || hol.title) : null };
    });
  }, [sheetMonth, selectedClass, calendarEvents]);
  const sheetByStudent = useMemo(() => {
    const map = new Map<string, Map<string, DailyStudentAttendanceRecord>>();
    sheetRecords.forEach(r => {
      if (!map.has(r.studentId)) map.set(r.studentId, new Map());
      map.get(r.studentId)!.set(r.date, r);
    });
    return map;
  }, [sheetRecords]);

  const attendanceStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    const total = selectedClassStudents.length;

    selectedClassStudents.forEach(st => {
      const status = studentAttendanceMap[st.id] || studentAttendanceMap[st.studentId || ''];
      if (status === 'PRESENT') present++;
      else if (status === 'ABSENT') absent++;
      else if (status === 'LATE') late++;
      else if (status === 'LEAVE') leave++;
    });

    const attended = present + late;
    const rate = total > 0 ? Math.round((attended / total) * 100) : 0;
    const takenCount = present + absent + late + leave;

    return { total, present, absent, late, leave, attended, rate, takenCount, unmarked: total - takenCount };
  }, [selectedClassStudents, studentAttendanceMap]);

  // U1: roll-call search (name / roll / phone / student ID) — filters the
  // displayed cards only; mark-all / reset / save still work on the whole class.
  const [rosterSearch, setRosterSearch] = useState('');
  const visibleRosterStudents = useMemo(() => {
    const term = toAsciiDigits(rosterSearch.trim()).toLowerCase();
    if (!term) return selectedClassStudents;
    return selectedClassStudents.filter(st => {
      const nameEn = String(st.name || '').toLowerCase();
      const nameBn = String(st.nameBn || '').toLowerCase();
      const roll = toAsciiDigits(String(st.roll || st.rollNumber || '')).toLowerCase();
      const phone = toAsciiDigits(String(st.guardianPhone || '')).toLowerCase();
      const sid = toAsciiDigits(String(st.studentId || st.id || '')).toLowerCase();
      return nameEn.includes(term) || nameBn.includes(term) || roll.includes(term) || phone.includes(term) || sid.includes(term);
    });
  }, [rosterSearch, selectedClassStudents]);

  const handleMarkAllPresent = () => {
    const nextMap: Record<string, AttendanceStatus> = { ...studentAttendanceMap };
    selectedClassStudents.forEach(st => {
      nextMap[st.id] = 'PRESENT';
    });
    setStudentAttendanceMap(nextMap);
    setLateMinutesMap({});
  };

  // Phase 3: Tutor ALL ABSENT + Reset (clears the working selection
  // back to unmarked; the existing save still defaults unmarked to
  // PRESENT, exactly as before — Reset alone writes nothing).
  const handleMarkAllAbsent = () => {
    const nextMap: Record<string, AttendanceStatus> = { ...studentAttendanceMap };
    selectedClassStudents.forEach(st => {
      nextMap[st.id] = 'ABSENT';
    });
    setStudentAttendanceMap(nextMap);
    setLateMinutesMap({});
  };

  const handleResetAttendance = () => {
    setStudentAttendanceMap({});
    setLateMinutesMap({});
  };

  const handleSetStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setStudentAttendanceMap(prev => ({
      ...prev,
      [studentId]: status
    }));
    if (status !== 'LATE') {
      setLateMinutesMap(prev => {
        if (!(studentId in prev)) return prev;
        const next = { ...prev };
        delete next[studentId];
        return next;
      });
    }
  };

  // Phase 3: tapping LATE opens the hour/minute picker instead of
  // stamping LATE immediately; confirming stamps LATE + minutes.
  const handleLatePress = (studentId: string) => {
    // Tutor default: 10 minutes when no value saved yet; legacy values
    // above the wheel range clamp to 239 (3h59m), like Tutor's picker.
    const saved = Math.min(LATE_MAX_TOTAL, Math.max(0, lateMinutesMap[studentId] || 0));
    const total = saved > 0 ? saved : 10;
    setLatePicker({ studentId, hours: Math.floor(total / 60), minutes: total % 60 });
  };

  const handleLateConfirm = () => {
    if (!latePicker) return;
    const total = latePicker.hours * 60 + latePicker.minutes;
    setStudentAttendanceMap(prev => ({ ...prev, [latePicker.studentId]: 'LATE' }));
    setLateMinutesMap(prev => {
      if (total <= 0) {
        if (!(latePicker.studentId in prev)) return prev;
        const next = { ...prev };
        delete next[latePicker.studentId];
        return next;
      }
      return { ...prev, [latePicker.studentId]: total };
    });
    setLatePicker(null);
  };

  // Late picker open -> lock body scroll (Tutor ModalShell behavior).
  // U3: the staff picker locks scroll the same way.
  useEffect(() => {
    if (!latePicker && !staffLatePicker) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [latePicker, staffLatePicker]);

  // 7 Nov 2026 Job 7 (instant save): the local batch save applies at
  // once and the UI answers immediately — the cloud confirm runs in the
  // BACKGROUND and never blocks the button. On failure the records stay
  // in the local service store (never dropped), the banner shows the
  // specific reason with a retry, and each unconfirmed row gets the amber
  // 'cloud-এ যায়নি' badge. The button shows 'সংরক্ষণ হচ্ছে…' while the
  // confirm is in flight so a double-tap cannot save twice. The instant
  // response means 'saved on this device, syncing' — never a false
  // 'saved to cloud'.
  const handleSaveAttendance = () => {
    if (attendanceSaving) return;
    const records: DailyStudentAttendanceRecord[] = selectedClassStudents.map(st => {
      const status = studentAttendanceMap[st.id] || 'PRESENT';
      const mins = status === 'LATE' ? (lateMinutesMap[st.id] || 0) : 0;
      return {
        id: `${attendanceDate}_${st.id}`,
        date: attendanceDate,
        studentId: st.id,
        studentName: st.nameBn || st.name,
        roll: st.roll || st.rollNumber || '',
        classLevel: st.classLevel,
        status,
        ...(mins > 0 ? { lateMinutes: mins } : {}),
        updatedAt: new Date().toISOString()
      };
    });

    dailyAttendanceService.batchSaveStudentAttendance(records);
    setAttendanceCloudFailure(null);
    setSaveSuccessNotice(isEn ? 'Attendance saved on this device — syncing to cloud…' : 'হাজিরা এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…');
    void confirmAttendanceCloudSync().then((result) => {
      setAttendanceSaving(false);
      if (result.success) {
        setAttendanceCloudFailure(null);
        setSaveSuccessNotice('✓ হাজিরা সফলভাবে সংরক্ষিত হয়েছে!');
        setTimeout(() => setSaveSuccessNotice(null), 3000);
      } else {
        setSaveSuccessNotice(null);
        setAttendanceCloudFailure(confirmErrorMessage(result, ATTENDANCE_CLOUD_FAILURE_MESSAGE));
      }
    }).catch((err) => {
      console.error('Background attendance cloud confirm failed:', err);
      setAttendanceSaving(false);
      setSaveSuccessNotice(null);
      setAttendanceCloudFailure(ATTENDANCE_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-confirms the still-local records (no re-save needed).
  const retryAttendanceCloudSync = async () => {
    if (attendanceRetrying || attendanceSaving) return;
    setAttendanceRetrying(true);
    try {
      const result = await confirmAttendanceCloudSync();
      if (result.success) {
        setAttendanceCloudFailure(null);
        setSaveSuccessNotice('✓ হাজিরা সফলভাবে সংরক্ষিত হয়েছে!');
        setTimeout(() => setSaveSuccessNotice(null), 3000);
      } else {
        setAttendanceCloudFailure(confirmErrorMessage(result, ATTENDANCE_CLOUD_FAILURE_MESSAGE));
      }
    } finally {
      setAttendanceRetrying(false);
    }
  };

  // U3: staff roll-call — load, stats, handlers, save. Mirrors the
  // student roll-call above and the hub's staff mode (same rules:
  // only touched members save; Friday never saves; the save itself
  // re-checks the admin-only gate).
  useEffect(() => {
    const map: Record<string, { status?: AttendanceStatus; inTime?: string; outTime?: string }> = {};
    const mins: Record<string, number> = {};
    (dailyStaffAttendance || []).forEach(r => {
      if (r.date !== attendanceDate) return;
      map[r.staffId] = { status: r.status, inTime: r.inTime, outTime: r.outTime };
      // U6: saved late minutes come back into the picker map (student
      // load effect-এর মতো) — reload-এর পর badge-এ "দেরি · X মিনিট" থাকে।
      if (r.status === 'LATE' && r.lateMinutes && r.lateMinutes > 0) mins[r.staffId] = r.lateMinutes;
    });
    setStaffAttendanceMap(map);
    setStaffLateMinutesMap(mins);
  }, [attendanceDate]);

  // Institution-wide holiday for the staff date (class-specific
  // holidays do not block staff attendance — hence the empty class).
  const staffHoliday = holidayForDate(attendanceDate, '');
  const staffSavedCount = (dailyStaffAttendance || []).filter(r => r.date === attendanceDate).length;
  const staffDayOff = !!staffHoliday && staffSavedCount === 0;

  const staffAttendanceStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    const total = teachers.length;
    teachers.forEach(t => {
      const status = staffAttendanceMap[t.id]?.status;
      if (status === 'PRESENT') present++;
      else if (status === 'ABSENT') absent++;
      else if (status === 'LATE') late++;
      else if (status === 'LEAVE') leave++;
    });
    const takenCount = present + absent + late + leave;
    return { total, present, absent, late, leave, takenCount, unmarked: total - takenCount };
  }, [teachers, staffAttendanceMap]);

  const handleSetStaffStatus = (staffId: string, status: AttendanceStatus) => {
    setStaffAttendanceMap(prev => ({
      ...prev,
      [staffId]: { ...prev[staffId], status }
    }));
    if (status !== 'LATE') {
      setStaffLateMinutesMap(prev => {
        if (!(staffId in prev)) return prev;
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const handleStaffLatePress = (staffId: string) => {
    const saved = Math.min(LATE_MAX_TOTAL, Math.max(0, staffLateMinutesMap[staffId] || 0));
    const total = saved > 0 ? saved : 10;
    setStaffLatePicker({ staffId, hours: Math.floor(total / 60), minutes: total % 60 });
  };

  const handleStaffLateConfirm = () => {
    if (!staffLatePicker) return;
    const total = staffLatePicker.hours * 60 + staffLatePicker.minutes;
    setStaffAttendanceMap(prev => ({ ...prev, [staffLatePicker.staffId]: { ...prev[staffLatePicker.staffId], status: 'LATE' } }));
    setStaffLateMinutesMap(prev => {
      if (total <= 0) {
        if (!(staffLatePicker.staffId in prev)) return prev;
        const next = { ...prev };
        delete next[staffLatePicker.staffId];
        return next;
      }
      return { ...prev, [staffLatePicker.staffId]: total };
    });
    setStaffLatePicker(null);
  };

  const handleMarkAllStaffPresent = () => {
    const nextMap: Record<string, { status?: AttendanceStatus; inTime?: string; outTime?: string }> = { ...staffAttendanceMap };
    teachers.forEach(t => {
      nextMap[t.id] = { ...nextMap[t.id], status: 'PRESENT' };
    });
    setStaffAttendanceMap(nextMap);
    setStaffLateMinutesMap({});
  };

  const handleMarkAllStaffAbsent = () => {
    const nextMap: Record<string, { status?: AttendanceStatus; inTime?: string; outTime?: string }> = { ...staffAttendanceMap };
    teachers.forEach(t => {
      nextMap[t.id] = { ...nextMap[t.id], status: 'ABSENT' };
    });
    setStaffAttendanceMap(nextMap);
    setStaffLateMinutesMap({});
  };

  const handleResetStaffAttendance = () => {
    setStaffAttendanceMap({});
    setStaffLateMinutesMap({});
  };

  // U3: staff save — same instant/optimistic shape as the student
  // save, but the hub's staff rules: only touched members save (an
  // entry with no status — e.g. only a time was typed — counts as
  // present), Friday never saves, and the admin-only gate is
  // re-checked here, not just at the route.
  const handleSaveStaffAttendance = () => {
    if (staffSaving) return;
    if (!hasPermission('staff.attendance.manage')) {
      setAttendanceCloudFailure(isEn ? 'Only an admin can save staff attendance.' : 'স্টাফ হাজিরা শুধু অ্যাডমিন সংরক্ষণ করতে পারেন।');
      return;
    }
    if (isFridayDate(attendanceDate)) {
      setAttendanceCloudFailure(isEn ? 'Friday is the weekly holiday — no attendance is taken.' : 'শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।');
      return;
    }
    const markedTeachers = teachers.filter(t => staffAttendanceMap[t.id]);
    if (markedTeachers.length === 0) {
      setAttendanceCloudFailure(isEn ? 'Nobody is marked — mark at least one staff member before saving.' : 'কাউকে চিহ্নিত করা হয়নি — সংরক্ষণের আগে অন্তত একজন শিক্ষক/কর্মীর হাজিরা চিহ্নিত করুন।');
      return;
    }
    const records: DailyStaffAttendanceRecord[] = markedTeachers.map(t => {
      const current = staffAttendanceMap[t.id];
      const status = current.status || 'PRESENT';
      // U6: LATE-র মিনিট রেকর্ডে লেখা হয় (student save-এর মতো) —
      // শুধু LATE-তেই; অন্য স্ট্যাটাসে মিনিট থাকে না।
      const mins = status === 'LATE' ? (staffLateMinutesMap[t.id] || 0) : 0;
      return {
        id: `${attendanceDate}_${t.id}`,
        date: attendanceDate,
        staffId: t.id,
        staffName: t.nameBn || t.name,
        designation: t.designation || 'শিক্ষক',
        status,
        ...(mins > 0 ? { lateMinutes: mins } : {}),
        inTime: current.inTime,
        outTime: current.outTime
      };
    });

    dailyAttendanceService.batchSaveStaffAttendance(records);
    setAttendanceCloudFailure(null);
    setSaveSuccessNotice(isEn ? 'Staff attendance saved on this device — syncing to cloud…' : 'স্টাফ হাজিরা এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…');
    void confirmStaffAttendanceCloudSync().then((result) => {
      setStaffSaving(false);
      if (result.success) {
        setAttendanceCloudFailure(null);
        setSaveSuccessNotice('✓ স্টাফ হাজিরা সফলভাবে সংরক্ষিত হয়েছে!');
        setTimeout(() => setSaveSuccessNotice(null), 3000);
      } else {
        setSaveSuccessNotice(null);
        setAttendanceCloudFailure(confirmErrorMessage(result, ATTENDANCE_CLOUD_FAILURE_MESSAGE));
      }
    }).catch((err) => {
      console.error('Background staff attendance cloud confirm failed:', err);
      setStaffSaving(false);
      setSaveSuccessNotice(null);
      setAttendanceCloudFailure(ATTENDANCE_CLOUD_FAILURE_MESSAGE);
    });
  };

  // 4. Marks Entry state (teacher)
  const [selectedExamId, setSelectedExamId] = useState<string>(() => exams[0]?.id || '');
  // Batch 3 native pages state.
  const [mobileExamId, setMobileExamId] = useState<string>('');
  const [mobileSubjectsClass, setMobileSubjectsClass] = useState<string>('');
  const [mobileRoutineClass, setMobileRoutineClass] = useState<string>('');
  const [admissionsVersion, setAdmissionsVersion] = useState(0);
  // নিজের বণ্টিত বিষয় আগে (16 Dec 2026): শিক্ষক ফোন খুললেই নিজের
  // বিষয়টা সবার উপরে, বাকিগুলো পরে — তালিকা থেকে কিছু বাদ যায় না।
  const myAssignedSubjectKeys = useMemo(() => {
    const uid = authUser?.uid;
    const email = String(authUser?.email || currentUser?.email || '').toLowerCase();
    const me = teachers.find(t => uid && t.userId && t.userId === uid)
      || teachers.find(t => currentUser?.id && t.id === currentUser.id)
      || teachers.find(t => email && t.email && t.email.toLowerCase() === email);
    return new Set(me?.assignedSubjects || []);
  }, [teachers, authUser, currentUser]);
  const isMySubject = (sub: Subject) =>
    myAssignedSubjectKeys.has(sub.id) || myAssignedSubjectKeys.has(sub.name) || (!!sub.nameBn && myAssignedSubjectKeys.has(sub.nameBn));
  const classSubjects = useMemo(() => {
    return subjects
      .filter(sub => sub.classLevel === selectedClass || sub.classId === selectedClass)
      .sort((a, b) => Number(isMySubject(b)) - Number(isMySubject(a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, selectedClass, myAssignedSubjectKeys]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => classSubjects[0]?.id || '');

  // The selected subject's own scale — the subject record first (the
  // assignment is a schedule-time copy, stale after subject edits,
  // 21 Dec 2026), else the assignment. Never 100 by default.
  const selectedSubject = useMemo(
    () => subjects.find(s => s.id === selectedSubjectId),
    [subjects, selectedSubjectId],
  );
  const selectedSubjectAssignment = useMemo(
    () => examSubjectAssignments.find(es => es.examId === selectedExamId && es.subjectId === selectedSubjectId),
    [examSubjectAssignments, selectedExamId, selectedSubjectId],
  );
  const selectedFullMarks = selectedSubject?.fullMarks ?? selectedSubjectAssignment?.fullMarks ?? 100;
  const selectedPassMarks = selectedSubject?.passMarks ?? selectedSubjectAssignment?.passMarks ?? 33;
  // অংশভিত্তিক নম্বর (16 Dec 2026): CQ/MCQ/ব্যবহারিক আলাদা ঘর, ডেস্কটপের
  // একই পূর্ণমান। অংশ না থাকলে আগের মোট নম্বরের এক ঘরই।
  const selectedComponentSpecs = useMemo(
    () => componentSpecs(selectedSubject, selectedSubjectAssignment),
    [selectedSubject, selectedSubjectAssignment],
  );
  const [componentInputMap, setComponentInputMap] = useState<Record<string, Partial<Record<ComponentKey, string>>>>({});
  const [marksAbsentMap, setMarksAbsentMap] = useState<Record<string, boolean>>({});
  const [marksSearch, setMarksSearch] = useState('');
  const [marksDraftRestored, setMarksDraftRestored] = useState(false);

  useEffect(() => {
    if (classSubjects.length > 0 && !classSubjects.some(s => s.id === selectedSubjectId)) {
      setSelectedSubjectId(classSubjects[0].id);
    }
  }, [classSubjects, selectedSubjectId]);

  // A closed-exam notice belongs to the exam it was refused for — clear
  // it when the teacher moves to another exam/subject.
  useEffect(() => {
    setMarksClosedNotice(null);
    setMarksRejectedNotice(null);
  }, [selectedExamId, selectedSubjectId]);

  const [marksInputMap, setMarksInputMap] = useState<Record<string, string>>({});
  // One index pass per marks change; render counts/rows read the map
  // instead of scanning all ~4k marks per student per keystroke.
  const marksIndex = useMemo(() => latestMarksByStudent(marks, selectedSubjectId, selectedExamId), [marks, selectedSubjectId, selectedExamId]);
  // Unsaved edits must survive cloud snapshots: this init effect also
  // runs when `marks` changes, and resetting the inputs then wipes a
  // correction typed seconds earlier (23 Dec 2026). Only a real
  // exam/subject/class change re-initialises over dirty inputs.
  const marksDirtyRef = useRef(false);
  const marksInitKeyRef = useRef('');

  useEffect(() => {
    if (!selectedExamId || !selectedSubjectId) return;
    const initKey = `${selectedExamId}|${selectedSubjectId}|${selectedClass}`;
    if (marksInitKeyRef.current === initKey && marksDirtyRef.current) return;
    marksInitKeyRef.current = initKey;
    marksDirtyRef.current = false;
    const existingByStudent = latestMarksByStudent(marks, selectedSubjectId, selectedExamId);
    const initialMap: Record<string, string> = {};
    selectedClassStudents.forEach(st => {
      const existing = existingByStudent.get(st.id);
      if (existing) {
        // Absent records carry obtained 0 — the box must stay blank,
        // never show 0/F for a student who did not sit (23 Dec photo).
        initialMap[st.id] = existing.isAbsent ? '' : String(existing.obtained ?? (existing as any).marksObtained ?? '');
      }
    });
    setMarksInputMap(initialMap);
    const initialComponents: Record<string, Partial<Record<ComponentKey, string>>> = {};
    selectedClassStudents.forEach(st => {
      const existing = existingByStudent.get(st.id);
      if (existing && (existing.obtainedCQ !== undefined || existing.obtainedMCQ !== undefined || existing.obtainedPractical !== undefined)) {
        initialComponents[st.id] = {
          cq: existing.obtainedCQ !== undefined ? String(existing.obtainedCQ) : '',
          mcq: existing.obtainedMCQ !== undefined ? String(existing.obtainedMCQ) : '',
          practical: existing.obtainedPractical !== undefined ? String(existing.obtainedPractical) : '',
        };
      }
    });
    setComponentInputMap(initialComponents);
    const initialAbsent: Record<string, boolean> = {};
    selectedClassStudents.forEach(st => {
      const existing = existingByStudent.get(st.id);
      if (existing?.isAbsent) initialAbsent[st.id] = true;
    });
    setMarksAbsentMap(initialAbsent);
    // খসড়া: reload-এ সংরক্ষণ-না-করা এন্ট্রি হারাবে না (16 Dec 2026)।
    try {
      const raw = localStorage.getItem(marksDraftKey(selectedExamId, selectedSubjectId));
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && (Object.keys(draft.marks || {}).length || Object.keys(draft.components || {}).length || Object.keys(draft.absent || {}).length)) {
          setMarksInputMap(prev => ({ ...prev, ...(draft.marks || {}) }));
          setComponentInputMap(prev => ({ ...prev, ...(draft.components || {}) }));
          setMarksAbsentMap(prev => ({ ...prev, ...(draft.absent || {}) }));
          setMarksDraftRestored(true);
        }
      }
    } catch { /* খসড়া পড়া না গেলে আসল রেকর্ডই থাকবে */ }
  }, [selectedExamId, selectedSubjectId, selectedClassStudents, marks]);

  useEffect(() => {
    if (!selectedExamId || !selectedSubjectId) return;
    const t = setTimeout(() => {
      try {
        const has = Object.values(marksInputMap).some(v => v !== '')
          || Object.values(componentInputMap).some(v => Object.values(v || {}).some(x => x !== '' && x !== undefined))
          || Object.values(marksAbsentMap).some(Boolean);
        if (has) localStorage.setItem(marksDraftKey(selectedExamId, selectedSubjectId),
          JSON.stringify({ marks: marksInputMap, components: componentInputMap, absent: marksAbsentMap }));
      } catch { /* storage পূর্ণ হলে খসড়া ছাড়াই চলবে */ }
    }, 400);
    return () => clearTimeout(t);
  }, [marksInputMap, componentInputMap, marksAbsentMap, selectedExamId, selectedSubjectId]);

  // 7 Nov 2026 Job 7 (instant save): the local marks apply at once and
  // the UI answers immediately — the cloud confirm runs in the BACKGROUND
  // and never blocks the button. On failure the marks stay local, the
  // banner shows the specific reason with a retry, and each unconfirmed
  // row gets the amber 'cloud-এ যায়নি' badge. A CLOSED exam must SAY
  // so — never a silent return (audit row 20). The instant response
  // means 'saved on this device, syncing' — never a false 'saved to
  // cloud'.
  const handleSaveMarks = () => {
    if (!canEnterMarks) {
      setMarksClosedNotice(isEn ? 'Marks entry is closed — nothing was saved.' : 'নম্বর এন্ট্রি বন্ধ আছে — কিছুই সংরক্ষণ হয়নি।');
      return;
    }
    // Admin switch gate: a closed exam cannot be saved, even from a
    // form opened before admin closed it. The closed notice is on
    // screen; this is defense in depth — but it must SAY so, never
    // return silently.
    if (!isMarkEntryAllowedForExam(exams.find(e => e.id === selectedExamId), markEntryEnabled, markEntryRole)) {
      setMarksClosedNotice(isEn ? 'Marks entry for this exam is closed by the admin — nothing was saved. Ask the admin to open entry again.' : 'এডমিন এই পরীক্ষার মার্ক এন্ট্রি বন্ধ রেখেছেন — কিছুই সংরক্ষণ হয়নি। আবার এন্ট্রি করতে এডমিনকে খুলে দিতে বলুন।');
      return;
    }
    if (!selectedExamId || !selectedSubjectId) return;
    if (marksSaving) return;
    // The subject's own scale (see selectedFullMarks above) — never
    // 100: a 50-mark subject must refuse 80, a 150-mark subject must
    // keep 90 as 90.
    const fullMarks = selectedFullMarks;
    const passMarks = selectedPassMarks;
    const markRecordsToUpdate: (Omit<MarkRecord, 'id'> & { id?: string })[] = [];
    const rejected: string[] = [];

    const existingByStudent = latestMarksByStudent(marks, selectedSubjectId, selectedExamId);
    selectedClassStudents.forEach(st => {
      const existing0 = existingByStudent.get(st.id);
      if (marksAbsentMap[st.id]) {
        if (!existing0?.isAbsent) markRecordsToUpdate.push({
          id: existing0?.id, studentId: st.id, subjectId: selectedSubjectId, examId: selectedExamId,
          obtained: 0, isAbsent: true, total: fullMarks, fullMarks, passMarks,
          ...(selectedComponentSpecs.some(x => x.key === 'cq') ? { obtainedCQ: 0 } : {}),
          ...(selectedComponentSpecs.some(x => x.key === 'mcq') ? { obtainedMCQ: 0 } : {}),
          ...(selectedComponentSpecs.some(x => x.key === 'practical') ? { obtainedPractical: 0 } : {}),
        });
        return;
      }
      // অংশ থাকলে অংশ দিয়েই সেভ: অর্ধেক ভরা সারি বাতিল (নামসহ),
      // পূর্ণমানের বেশি অংশও বাতিল — clamp কখনো নয়।
      if (selectedComponentSpecs.length > 0) {
        const comp = componentTotal(componentInputMap[st.id] || {}, selectedComponentSpecs);
        if (comp.untouched) {
          // All parts cut blank over an existing entry = clear it
          // (tombstone), never leave the old mark to resurface.
          if (existing0) markRecordsToUpdate.push({
            id: existing0.id, studentId: st.id, subjectId: selectedSubjectId, examId: selectedExamId,
            obtained: 0, isAbsent: false, status: 'CLEARED', total: fullMarks, fullMarks, passMarks,
          });
          return;
        }
        if (comp.error || comp.incomplete) {
          rejected.push(`${st.name} (${comp.error || 'সব অংশের নম্বর দিন'})`);
          return;
        }
        const existing = existingByStudent.get(st.id);
        const vals = componentInputMap[st.id] || {};
        markRecordsToUpdate.push({
          id: existing?.id,
          studentId: st.id,
          subjectId: selectedSubjectId,
          examId: selectedExamId,
          obtained: comp.total,
          ...(selectedComponentSpecs.some(x => x.key === 'cq') ? { obtainedCQ: Number(vals.cq) } : {}),
          ...(selectedComponentSpecs.some(x => x.key === 'mcq') ? { obtainedMCQ: Number(vals.mcq) } : {}),
          ...(selectedComponentSpecs.some(x => x.key === 'practical') ? { obtainedPractical: Number(vals.practical) } : {}),
          total: fullMarks,
          fullMarks,
          passMarks,
        });
        return;
      }
      const val = marksInputMap[st.id];
      if (val === '' && existing0) {
        // Cut back to blank over an existing entry = clear it.
        markRecordsToUpdate.push({
          id: existing0.id, studentId: st.id, subjectId: selectedSubjectId, examId: selectedExamId,
          obtained: 0, isAbsent: false, status: 'CLEARED', total: fullMarks, fullMarks, passMarks,
        });
      } else if (val !== undefined && val !== '') {
        const numVal = Number(val);
        // Never clamp: a value outside 0..fullMarks is refused and
        // named, not silently squeezed into range.
        if (isNaN(numVal) || numVal < 0 || numVal > fullMarks) {
          rejected.push(`${st.name} (${val})`);
          return;
        }
        const existing = existingByStudent.get(st.id);
        markRecordsToUpdate.push({
          id: existing?.id,
          studentId: st.id,
          subjectId: selectedSubjectId,
          examId: selectedExamId,
          obtained: numVal,
          total: fullMarks,
          fullMarks,
          passMarks
          // No grade/gradePoint here: buildUpsertMarkPayload computes
          // them from fullMarks, so the 100-scale bands cannot leak in.
        });
      }
    });

    if (rejected.length > 0) {
      setMarksRejectedNotice(isEn
        ? `${rejected.length} mark(s) not saved — full marks ${fullMarks}: ${rejected.join(', ')}`
        : `${rejected.length}টি নম্বর সংরক্ষণ হয়নি — পূর্ণমান ${fullMarks}: ${rejected.join(', ')}`);
    } else {
      setMarksRejectedNotice(null);
    }

    if (markRecordsToUpdate.length === 0) {
      // Never a silent dead button: say why nothing saved.
      if (rejected.length === 0) {
        setMarksRejectedNotice(isEn
          ? 'Nothing was saved — no mark in any box. Type a mark (or mark absent), then save.'
          : 'সংরক্ষণ হয়নি — কোনো ঘরে নম্বর নেই। নম্বর বসিয়ে (বা অনুপস্থিত দিয়ে) আবার সংরক্ষণ চাপুন।');
      }
      return;
    }
    if (markRecordsToUpdate.length > 0) {
      // bulkUpdateMarks returns marks null when the exam is closed by
      // admin — then nothing is confirmed and no success is shown; say
      // so. Rejected rows (over-full, finalized/locked) are skipped, not
      // saved raw — their errors are shown, the valid rows still save.
      let result: ReturnType<typeof bulkUpdateMarks>;
      try {
        result = bulkUpdateMarks(markRecordsToUpdate);
      } catch (err) {
        console.error('Marks save failed:', err);
        setMarksSaving(false);
        setMarksCloudFailure(MARKS_CLOUD_FAILURE_MESSAGE);
        return;
      }
      const nextMarks = result.marks;
      if (!nextMarks) {
        setMarksSaving(false);
        setMarksClosedNotice(isEn ? 'Marks entry for this exam is closed by the admin — nothing was saved. Ask the admin to open entry again.' : 'এডমিন এই পরীক্ষার মার্ক এন্ট্রি বন্ধ রেখেছেন — কিছুই সংরক্ষণ হয়নি। আবার এন্ট্রি করতে এডমিনকে খুলে দিতে বলুন।');
        return;
      }
      if (result.errors.length > 0) {
        setMarksRejectedNotice(isEn ? `${result.errors.length} mark(s) were not saved — ${result.errors[0]}` : `${result.errors.length}টি নম্বর সংরক্ষণ হয়নি — ${result.errors[0]}`);
      } else {
        setMarksRejectedNotice(null);
      }
      setMarksCloudFailure(null);
      setMarksClosedNotice(null);
      marksDirtyRef.current = false;
      try { localStorage.removeItem(marksDraftKey(selectedExamId, selectedSubjectId)); } catch { /* ignore */ }
      setMarksDraftRestored(false);
      setSaveSuccessNotice(isEn ? 'Marks saved on this device — syncing to cloud…' : 'নম্বর এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…');
      void confirmMarksCloudSync(nextMarks).then((result) => {
        setMarksSaving(false);
        if (result.queued) {
          // Saved on device, not yet in cloud: honest note, no ✓,
          // badge stays until the queue lands.
          setMarksCloudFailure(null);
          setSaveSuccessNotice(result.message || 'নম্বর এই ডিভাইসে সংরক্ষিত আছে — cloud-এ গেলে ব্যাজ সরে যাবে।');
        } else if (result.success) {
          setMarksCloudFailure(null);
          setSaveSuccessNotice('✓ নম্বর সফলভাবে সংরক্ষিত হয়েছে!');
          setTimeout(() => setSaveSuccessNotice(null), 3000);
        } else {
          setSaveSuccessNotice(null);
          setMarksCloudFailure(confirmErrorMessage(result, MARKS_CLOUD_FAILURE_MESSAGE));
        }
      }).catch((err) => {
        console.error('Background marks cloud confirm failed:', err);
        setMarksSaving(false);
        setSaveSuccessNotice(null);
        setMarksCloudFailure(MARKS_CLOUD_FAILURE_MESSAGE);
      });
    }
  };

  // Retry re-confirms the still-local marks (no re-save needed).
  const retryMarksCloudSync = async () => {
    if (marksRetrying || marksSaving) return;
    setMarksRetrying(true);
    try {
      const result = await confirmMarksCloudSync();
      if (result.queued) {
        setMarksCloudFailure(result.message || 'নম্বর এখনো এই ডিভাইসে আছে — cloud সংযোগ হলে যাবে।');
      } else if (result.success) {
        setMarksCloudFailure(null);
        setSaveSuccessNotice('✓ নম্বর সফলভাবে সংরক্ষিত হয়েছে!');
        setTimeout(() => setSaveSuccessNotice(null), 3000);
      } else {
        setMarksCloudFailure(confirmErrorMessage(result, MARKS_CLOUD_FAILURE_MESSAGE));
      }
    } finally {
      setMarksRetrying(false);
    }
  };

  // ---------------------------------------------------------------
  // 4b. Exam-fee collection (teacher mobile) — 2 Nov 2026
  // Pending is DERIVED: a scheduled exam with a fee, minus recorded
  // exam-fee payments (services/examFeeService). The transaction
  // carrying examId is the single source of truth — once it exists,
  // the row shows paid everywhere and cannot be collected again.
  // Exam fee is separate from monthly dues and never enters dues math.
  // Scope: rows are the SELECTED CLASS's active students only, so a
  // teacher collects only their assigned class (selectedClass is
  // already forced into teacherClasses); an empty class shows an
  // honest empty state, never another class's roster. Collection is
  // NOT gated on marks-entry permission — fee collection is its own
  // job; the teacher's class scope is the control.
  // ---------------------------------------------------------------
  const [examFeeCollecting, setExamFeeCollecting] = useState<Record<string, boolean>>({});
  const [examFeeFailure, setExamFeeFailure] = useState<string | null>(null);
  const selectedExamForFee = useMemo(
    () => exams.find(e => e.id === selectedExamId),
    [exams, selectedExamId]
  );
  const examFeeAmount = Number(selectedExamForFee?.examFee) || 0;
  const examFeeVisible = !!selectedExamForFee && examFeeAmount > 0 && selectedExamForFee.status !== 'ARCHIVED' && !!selectedClass;
  const examFeeRows = useMemo(() => {
    if (!examFeeVisible) return [];
    return students.filter(s => s.status === 'Active' && !s.isFormer && s.classLevel === selectedClass);
  }, [examFeeVisible, students, selectedClass]);
  const examFeePaidKeys = useMemo(() => paidExamFeeKeys(transactions, exams), [transactions, exams]);
  const examFeePaidCount = useMemo(
    () => (selectedExamForFee ? examFeeRows.filter(st => examFeePaidKeys.has(examFeePaidKey(selectedExamForFee.id, st.id))).length : 0),
    [examFeeRows, examFeePaidKeys, selectedExamForFee]
  );

  const handleCollectExamFee = async (st: (typeof students)[number]) => {
    if (!selectedExamForFee || examFeeAmount <= 0) return;
    if (examFeePaidKeys.has(examFeePaidKey(selectedExamForFee.id, st.id))) return;
    if (examFeeCollecting[st.id]) return;
    setExamFeeCollecting(prev => ({ ...prev, [st.id]: true }));
    setExamFeeFailure(null);
    const todayStr = new Date().toISOString().split('T')[0];
    const collector = authUser?.displayName || currentMember?.displayName || currentUser?.name || '';
    const newTx: Omit<FinanceTransaction, 'id' | 'createdAt'> = {
      voucherNo: generateVoucherNo('INCOME', transactions),
      type: 'INCOME',
      category: 'EXAM_FEE',
      categoryName: 'পরীক্ষার ফি',
      fundType: 'GENERAL',
      amount: examFeeAmount,
      date: todayStr,
      paymentMethod: 'CASH',
      studentId: st.id,
      studentCode: st.studentId,
      studentName: st.name,
      studentNameBn: st.nameBn,
      classLevel: st.classLevel,
      feeBreakdown: [{ name: 'Exam Fee', nameBn: 'পরীক্ষার ফি', amount: examFeeAmount }],
      payerOrPayee: st.guardianName ? `${st.guardianName} (অভিভাবক)` : (st.nameBn || st.name || ''),
      contactNo: st.guardianPhone || '',
      description: `পরীক্ষার ফি — ${selectedExamForFee.nameBn || selectedExamForFee.name} (${st.classLevel})`,
      collectedBy: collector,
      collectedByUid: authUser?.uid || currentUser?.id || '',
      examId: selectedExamForFee.id,
    };
    const created = addTransaction(newTx);
    // Truthful receipt: success is shown ONLY after the awaited cloud
    // confirmation. On failure the row already shows paid from the
    // local transaction, but the banner says plainly it is not yet in
    // the cloud, with a retry action — never presented as deposited.
    const result = await confirmFeeCloudSync([created, ...transactions], feeCloudFailureMessage(created.voucherNo));
    setExamFeeCollecting(prev => ({ ...prev, [st.id]: false }));
    if (result.success) {
      setSaveSuccessNotice(`✓ পরীক্ষার ফি আদায় হয়েছে! রসিদ নং ${created.voucherNo}`);
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setExamFeeFailure(result.message || feeCloudFailureMessage(created.voucherNo));
    }
  };

  // Retry re-confirms the still-local exam-fee payments (no re-collection).
  const retryExamFeeCloudSync = async () => {
    const result = await confirmFeeCloudSync();
    if (result.success) {
      setExamFeeFailure(null);
      setSaveSuccessNotice('✓ পরীক্ষার ফি ক্লাউডে সংরক্ষিত হয়েছে!');
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setExamFeeFailure(result.message || '');
    }
  };

  // 5. Greeting helper
  const todayGreeting = useMemo(() => {
    const now = new Date();
    const hour = now.getHours();
    let greet = 'শুভ দিন';
    if (hour < 12) greet = 'শুভ সকাল';
    else if (hour < 16) greet = 'শুভ দুপুর';
    else if (hour < 19) greet = 'শুভ বিকেল';
    else greet = 'শুভ রাত্রি';

    const dayNames = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
    const monthNames = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

    const day = dayNames[now.getDay()];
    const dateNum = toBn(now.getDate());
    const month = monthNames[now.getMonth()];
    const year = toBn(now.getFullYear());

    return { greeting: greet, fullDateText: `${day}, ${dateNum} ${month} ${year}` };
  }, [language]);

  // Cashier figures
  const cashierFigures = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const todays = transactions.filter(t => t.type === 'INCOME' && (t.date?.startsWith(todayStr)));
    const todayIncome = todays.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const recent = [...transactions]
      .filter(t => t.type === 'INCOME')
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 5);
    return { todayIncome, todayReceipts: todays.length, recent };
  }, [transactions]);

  // 6. Role KPI stats
  const roleStats = useMemo(() => {
    if (userRole === 'teacher') {
      return {
        stat1Value: toBn(teacherClasses.length) + 'টি', stat1Label: 'আমার ক্লাস',
        stat2Value: toBn(classStudents.length) + ' জন', stat2Label: 'শ্রেণির শিক্ষার্থী',
        stat3Value: '৳' + toBn(classDuesSummary.totalDue.toLocaleString('en-IN')), stat3Label: 'শ্রেণির বকেয়া',
        nextTaskTime: 'আজকের কাজ',
      };
    } else if (userRole === 'cashier') {
      return {
        stat1Value: '৳' + toBn(cashierFigures.todayIncome.toLocaleString('en-IN')), stat1Label: 'আজকের আদায়',
        stat2Value: toBn(cashierFigures.todayReceipts) + 'টি', stat2Label: 'আজকের রসিদ',
        stat3Value: '৳' + toBn(allDuesSummary.totalDue.toLocaleString('en-IN')), stat3Label: 'মোট বকেয়া',
        nextTaskTime: 'ক্যাশিয়ার ডেস্ক',
      };
    } else if (userRole === 'parent') {
      // Guardian-scoped figures ONLY: attendance recorded for their
      // own child(ren) and their own children's dues. (This branch
      // previously read the first class's attendance stats and the
      // whole institution's dues total.)
      const hasChildren = !!guardianChildren && guardianChildren.length > 0;
      return {
        stat1Value: !hasChildren ? '—' : (guardianAttendance.recorded > 0 ? `${toBn(guardianAttendance.rate)}%` : 'রেকর্ড নেই'), stat1Label: 'সন্তানের হাজিরা',
        stat2Value: exams.length > 0 ? (exams[0].name || 'পরীক্ষা') : 'সাময়িক', stat2Label: 'চলমান পরীক্ষা',
        stat3Value: '৳' + toBn(guardianDuesTotal.toLocaleString('en-IN')), stat3Label: 'বকেয়া ফি',
        nextTaskTime: 'অভিভাবক ডায়েরি',
      };
    }
    return {
      stat1Value: toBn(students.filter(s => s.status === 'Active').length) + ' জন', stat1Label: 'মোট শিক্ষার্থী',
      stat2Value: toBn(classes.length) + 'টি', stat2Label: 'মোট শ্রেণি',
      stat3Value: toBn(notices.length) + 'টি', stat3Label: 'সক্রিয় নোটিশ',
      nextTaskTime: 'অফিস প্রশাসন',
    };
  }, [userRole, teacherClasses, classStudents, classDuesSummary, allDuesSummary, cashierFigures, students, exams, notices, selectedClass, attendanceStats, guardianChildren, guardianAttendance, guardianDuesTotal]);

  const roleBadges = useMemo(() => {
    if (userRole === 'teacher') {
      return ['শ্রেণি শিক্ষক', selectedClass, `${toBn(classStudents.length)} জন শিক্ষার্থী`];
    }
    if (userRole === 'cashier') return ['হিসাবরক্ষক / ক্যাশিয়ার', 'ফি ও ক্যাশ শাখা', 'রসিদ ইনচার্জ'];
    if (userRole === 'parent') return ['অভিভাবক পোর্টাল', 'সন্তানের তথ্য'];
    if (userRole === 'principal') return ['অধ্যক্ষ', schoolProfile?.nameBn || schoolProfile?.name || 'মাদরাসা', `${toBn(classStudents.length)} জন শিক্ষার্থী`];
    return ['অফিস স্টাফ', 'ভর্তি ও প্রশাসন', 'সার্টিফিকেট শাখা'];
  }, [userRole, selectedClass, classStudents, schoolProfile]);
  const visibleRoleBadges = roleBadges.filter(b => b && b.trim());

  const roleTitleBengali: Record<string, string> = {
    teacher: 'শিক্ষক পোর্টাল',
    cashier: 'হিসাবরক্ষক পোর্টাল',
    parent: 'অভিভাবক পোর্টাল',
    staff: 'অফিস স্টাফ পোর্টাল',
    principal: 'অধ্যক্ষ পোর্টাল'
  };

  // Quick Actions per Role
  const roleActions = useMemo(() => {
    if (userRole === 'teacher') {
      return [
        { id: 'attendance', title: 'দৈনিক হাজিরা গ্রহণ', subtitle: `${selectedClass}`, icon: CheckSquare, moduleKey: 'teacher_attendance', chip: 'bg-[#d1fae5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300' },
        { id: 'students_dues', title: 'আমার ক্লাসের ছাত্র ও বকেয়া', icon: Users, moduleKey: 'teacher_students_dues', chip: 'bg-[#fee2e2] text-[#dc2626] dark:bg-rose-500/15 dark:text-rose-300' },
        { id: 'marks', title: 'পরীক্ষার নম্বর এন্ট্রি', subtitle: `${selectedClass}`, icon: PenTool, moduleKey: 'teacher_marks', chip: 'brand-soft' },
        { id: 'routine', title: 'আমার রুটিন', icon: CalendarDays, moduleKey: 'teacher_routine', chip: 'bg-[#dbeafe] text-[#2563eb] dark:bg-blue-500/15 dark:text-blue-300' }
      ];
    } else if (userRole === 'cashier') {
      return [
        { id: 'finance_collect', title: 'ফি আদায় ও রসিদ', icon: Wallet, moduleKey: 'cashier_collect', chip: 'bg-[#d1fae5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300' },
        { id: 'finance_expense', title: 'দৈনিক খরচ এন্ট্রি', icon: Receipt, moduleKey: 'finance', chip: 'brand-soft' },
        { id: 'students', title: 'ছাত্র তালিকা ও বকেয়া খতিয়ান', subtitle: 'সকল ক্লাস', icon: Users, moduleKey: 'mobile_students', chip: 'bg-[#fee2e2] text-[#dc2626] dark:bg-rose-500/15 dark:text-rose-300' },
        { id: 'finance_reports', title: 'আর্থিক রিপোর্ট', icon: FileSpreadsheet, moduleKey: 'finance_reports', chip: 'bg-[#dbeafe] text-[#2563eb] dark:bg-blue-500/15 dark:text-blue-300' }
      ];
    } else if (userRole === 'parent') {
      // All three data actions open the guardian SELF-SERVICE portal
      // (own children only) on the matching tab — NOT the shared
      // all-student desktop modules ('results' / 'attendance' /
      // 'finance'), which exposed every student's data to guardians.
      // The tile renderer maps the action id to the portal tab hint.
      return [
        { id: 'results', title: 'পরীক্ষার ফলাফল ও মার্কশিট', icon: Award, moduleKey: 'guardian_portal', chip: 'brand-soft' },
        { id: 'attendance', title: 'দৈনিক উপস্থিতি ট্র্যাকার', icon: CheckSquare, moduleKey: 'guardian_portal', chip: 'bg-[#d1fae5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300' },
        { id: 'finance', title: 'বেতন ও ফি বিবরণী', icon: Wallet, moduleKey: 'guardian_portal', chip: 'bg-[#fee2e2] text-[#dc2626] dark:bg-rose-500/15 dark:text-rose-300' },
        // Job 3 G10: guardian-scoped profile tile — opens the profile
        // tab on the guardian's OWN child (App.tsx passes the linked
        // child id; DOB / address / guardian email stay hidden for
        // guardians inside StudentProfileView).
        { id: 'child_profile', title: 'সন্তানের তথ্য', icon: User, moduleKey: 'student_profile', chip: 'brand-soft' }
      ];
    }
    if (userRole === 'principal') {
      // Quick actions: the four daily doors. ফি আদায় tile replaced
      // by সব মডিউল (Sagor, 15 Dec) — fee collect stays on the
      // bottom-nav ফি tab and the finance/dues pages.
      return [
        { id: 'admission', title: 'নতুন ভর্তি', icon: UserPlus, moduleKey: 'student_admission', chip: 'brand-soft' },
        { id: 'all_modules', title: 'সব মডিউল', icon: LayoutGrid, moduleKey: 'all_modules', chip: 'brand-soft' },
        { id: 'attendance', title: 'হাজিরা শিট ও রেজিস্টার', icon: CheckSquare, moduleKey: 'attendance', chip: 'brand-soft' },
        { id: 'notices', title: 'নোটিশ', icon: Bell, moduleKey: 'notice_board', chip: 'brand-soft' }
      ];
    }
    return [
      { id: 'students', title: 'নতুন শিক্ষার্থী ভর্তি ও তালিকা', icon: Users, moduleKey: 'mobile_students', chip: 'bg-[#dbeafe] text-[#2563eb] dark:bg-blue-500/15 dark:text-blue-300' },
      { id: 'id_cards', title: 'আইডি কার্ড ও সনদপত্র', icon: CreditCard, moduleKey: 'student_id_cards', chip: 'brand-soft' },
      { id: 'attendance', title: 'হাজিরা শিট ও রেজিস্টার', icon: CheckSquare, moduleKey: 'attendance', chip: 'bg-[#d1fae5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300' }
    ];
  }, [userRole, selectedClass]);

  // Bottom Nav items per Role — Tutor App pattern: the first 4 tabs are
  // this role's own targets (unchanged), the 5th is "More", which opens
  // a bottom sheet with the role's remaining modules. The profile
  // screen moved into the More sheet (it is still the same screen).
  const bottomNavItems = useMemo(() => {
    const more = { id: 'more', label: 'আরও', icon: LayoutGrid, targetModule: null as string | null };
    if (userRole === 'teacher') {
      return [
        { id: 'home', label: 'হোম', icon: Home, targetModule: null as string | null },
        { id: 'action1', label: 'হাজিরা', icon: CheckSquare, targetModule: 'teacher_attendance' as string | null },
        { id: 'action2', label: 'বকেয়া', icon: DollarSign, targetModule: 'teacher_students_dues' as string | null },
        { id: 'action3', label: 'নম্বর', icon: PenTool, targetModule: 'teacher_marks' as string | null },
        more
      ];
    } else if (userRole === 'cashier') {
      return [
        { id: 'home', label: 'হোম', icon: Home, targetModule: null as string | null },
        { id: 'action1', label: 'ফি আদায়', icon: Wallet, targetModule: 'cashier_collect' as string | null },
        { id: 'action2', label: 'রিপোর্ট', icon: FileSpreadsheet, targetModule: 'finance_reports' as string | null },
        { id: 'action3', label: 'ছাত্র', icon: Users, targetModule: 'mobile_students' as string | null },
        more
      ];
    } else if (userRole === 'parent') {
      // Bottom nav opens the guardian portal (own children only) on
      // the matching tab — see handleBottomNavClick for the tab hint.
      return [
        { id: 'home', label: 'হোম', icon: Home, targetModule: null as string | null },
        { id: 'action1', label: 'ফলাফল', icon: Award, targetModule: 'guardian_portal' as string | null },
        { id: 'action2', label: 'হাজিরা', icon: CheckSquare, targetModule: 'guardian_portal' as string | null },
        { id: 'action3', label: 'ফি', icon: Wallet, targetModule: 'guardian_portal' as string | null },
        more
      ];
    }
    if (userRole === 'principal') {
      // Admin-tier nav: হোম | ছাত্র | ফি | হাজিরা | সব মডিউল (directory
      // opens directly — one tap, no More sheet in between).
      // Fees → cashier_collect (the only native mobile fees module: fee
      // search + collect + receipt). The principal passes canCollectFees
      // (hasPermission always passes for owner/admin/principal), so the
      // collect flow is open to them; 'finance' would open the desktop
      // hub via passthrough instead of a mobile-shaped page, and
      // 'finance_reports' (reports) stays in More. No badge: like the
      // cashier's collect tab, this is a collect action, not a dues
      // list — the Due report section below carries the numbers.
      return [
        { id: 'home', label: 'হোম', icon: Home, targetModule: null as string | null },
        { id: 'action1', label: 'ছাত্র', icon: Users, targetModule: 'mobile_students' as string | null },
        { id: 'action2', label: 'ফি', icon: Wallet, targetModule: 'cashier_collect' as string | null },
        { id: 'action3', label: 'হাজিরা', icon: CheckSquare, targetModule: 'attendance' as string | null },
        { id: 'all_modules', label: 'সব মডিউল', icon: LayoutGrid, targetModule: null as string | null }
      ];
    }
    return [
      { id: 'home', label: 'হোম', icon: Home, targetModule: null as string | null },
      { id: 'action1', label: 'ছাত্র', icon: Users, targetModule: 'mobile_students' as string | null },
      { id: 'action2', label: 'আইডি কার্ড', icon: CreditCard, targetModule: 'student_id_cards' as string | null },
      { id: 'action3', label: 'নোটিশ', icon: Bell, targetModule: 'notice_board' as string | null },
      more
    ];
  }, [userRole]);

  // "More" sheet items per role — ONLY modules this app already routes
  // to for this role (the roleActions leftovers + the home report
  // destinations) plus the profile screen. No invented entries. A badge
  // appears only where a real count already exists (unread notices).
  const moreItems = useMemo(() => {
    type MoreItem = { id: string; label: string; icon: any; moduleKey: string | null; badge?: number };
    const profileItem: MoreItem = { id: 'profile', label: 'প্রোফাইল', icon: User, moduleKey: null };
    // Step 4: staff leave request (mobile). NOT self-attendance — staff
    // attendance stays admin-only. Principal/guardian do not file leaves.
    const leaveItem: MoreItem = { id: 'leave', label: 'ছুটির আবেদন', icon: Clock, moduleKey: null };
    const settingsItem: MoreItem = { id: 'user_settings', label: language === 'bn' ? 'সেটিংস' : language === 'ar' ? 'الإعدادات' : 'Settings', icon: Settings, moduleKey: 'user_settings' };
    const noticeBadge = notices.length > 0 ? notices.length : undefined;
    if (userRole === 'teacher') {
      return [
        { id: 'routine', label: 'রুটিন', icon: CalendarDays, moduleKey: 'teacher_routine' },
        { id: 'notices', label: 'নোটিশ', icon: Bell, moduleKey: 'teacher_notices', badge: noticeBadge },
        { id: 'report_attendance', label: 'হাজিরা রিপোর্ট', icon: BarChart3, moduleKey: 'teacher_report_attendance' },
        { id: 'report_result', label: 'ফলাফল রিপোর্ট', icon: Award, moduleKey: 'teacher_report_result' },
        leaveItem,
        settingsItem,
        profileItem
      ] as MoreItem[];
    }
    if (userRole === 'cashier') {
      return [
        { id: 'finance_expense', label: 'খরচ এন্ট্রি', icon: Receipt, moduleKey: 'finance' },
        leaveItem,
        settingsItem,
        profileItem
      ] as MoreItem[];
    }
    if (userRole === 'parent') {
      return [
        { id: 'notices', label: 'নোটিশ', icon: Bell, moduleKey: 'notice_board', badge: noticeBadge },
        settingsItem,
        profileItem
      ] as MoreItem[];
    }
    if (userRole === 'principal') {
      // Job 4: every admin module gets a door on mobile. Direct tiles
      // for the daily admin destinations; the 'সব মডিউল' tile opens
      // the grouped directory (ALL_MODULE_GROUPS) for the rest. Each
      // tile opens through the existing passthrough (handleOpenModule)
      // — no new mobile pages; the modules render as before.
      // Not here: superadmin_audit (the principal's gate blocks it),
      // staff_roles (same destination as the staff directory).
      return [
        { id: 'finance_reports', label: 'আর্থিক রিপোর্ট', icon: FileSpreadsheet, moduleKey: 'finance_reports' },
        { id: 'notices', label: 'নোটিশ', icon: Bell, moduleKey: 'notice_board', badge: noticeBadge },
        { id: 'id_cards', label: 'আইডি কার্ড', icon: CreditCard, moduleKey: 'student_id_cards' },
        { id: 'staff', label: 'শিক্ষক ও কর্মী', icon: Briefcase, moduleKey: 'staff' },
        { id: 'routine', label: 'ক্লাস রুটিন', icon: CalendarDays, moduleKey: 'class_routine' },
        { id: 'exam_settings', label: 'পরীক্ষা ব্যবস্থাপনা', icon: ClipboardList, moduleKey: 'exam_settings' },
        { id: 'results', label: 'ফলাফল ও মার্কশিট', icon: Award, moduleKey: 'results' },
        { id: 'promotion', label: 'শ্রেণি উত্তরণ', icon: TrendingUp, moduleKey: 'promotion' },
        { id: 'student_tc', label: 'ছাড়পত্র (TC)', icon: FileText, moduleKey: 'student_tc' },
        { id: 'academic_reports', label: 'একাডেমিক রিপোর্ট', icon: BarChart3, moduleKey: 'academic_reports' },
        { id: 'admin_reports', label: 'প্রশাসনিক রিপোর্ট', icon: PieChart, moduleKey: 'admin_reports' },
        { id: 'settings', label: 'প্রতিষ্ঠান সেটিংস', icon: SlidersHorizontal, moduleKey: 'settings' },
        { id: 'backup_recovery', label: 'ব্যাকআপ কেন্দ্র', icon: ShieldCheck, moduleKey: 'backup_recovery' },
        { id: 'all_modules', label: 'সব মডিউল', icon: LayoutGrid, moduleKey: null },
        settingsItem,
        profileItem
      ] as MoreItem[];
    }
    return [
      { id: 'attendance', label: 'হাজিরা', icon: CheckSquare, moduleKey: 'attendance' },
      leaveItem,
      settingsItem,
      profileItem
    ] as MoreItem[];
  }, [userRole, notices.length, language]);

  // The More button counts as active when the open screen is one of the
  // More-sheet destinations (or the profile screen reached from it).
  const moreActive = showProfile || showLeave || showAllModules ||
    (activeSubModule !== null && moreItems.some(m => m.moduleKey !== null && m.moduleKey === activeSubModule));

  // Lock body scroll while the More sheet is open (Tutor pattern).
  useEffect(() => {
    if (!moreOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [moreOpen]);

  // Directory doors with a true native mobile equivalent route there
  // instead of the resized desktop page (Sagor video, 14 Dec).
  // Teacher screens (marks/notices/routine) are class-scoped or
  // read-only, so principal keeps desktop for those — no hidden options.
  const DIRECTORY_NATIVE_ROUTES: Record<string, string> = {
    students: 'mobile_students',
    staff_leaves: 'mobile_leaves',
    attendance: 'teacher_attendance',
    finance: 'mobile_finance',
    notice_board: 'mobile_notices',
    staff: 'mobile_staff',
    user_roles: 'mobile_staff',
    // 15 Dec (Sagor): every named option opens its own mobile page —
    // নতুন ভর্তি is a form, not the full desktop student page.
    student_admission: 'mobile_admission_form',
    absent_students: 'mobile_absent',
    guardian_info: 'mobile_guardians',
    former_students: 'mobile_former',
    class_wise_students: 'mobile_class_students',
    finance_reports: 'mobile_finance_reports',
    user_settings: 'mobile_my_settings',
    // Batch 5 (15 Dec): remaining named tiles — zero passthrough.
    promotion: 'mobile_promotion',
    student_reports: 'mobile_student_reports',
    student_id_cards: 'mobile_student_id_cards',
    staff_id_cards: 'mobile_staff_id_cards',
    monthly_attendance_sheet: 'mobile_monthly_attendance',
    sync_exam_attendance: 'mobile_sync_exam_attendance',
    attendance_reports: 'mobile_attendance_reports',
    blank_marksheet: 'mobile_blank_marksheet',
    tabulation_sheet: 'mobile_tabulation',
    web_results: 'mobile_web_results',
    exam_analytics: 'mobile_exam_analytics',
    public_web_results: 'mobile_public_results',
    staff_analytics: 'mobile_staff_analytics',
    recycle_bin: 'mobile_recycle_bin',
    superadmin_audit: 'mobile_superadmin_audit',
    system_diagnostics: 'mobile_diagnostics',
    backup_recovery: 'mobile_backup',
    boarding_mess: 'mobile_boarding',
    islamic_welfare: 'mobile_welfare',
  };
  // Batch 3: principal/admin-only native routes. Guardian sessions
  // keep guardian_portal as their own portal — never remapped.
  const PRINCIPAL_NATIVE_ROUTES: Record<string, string> = {
    exam_settings: 'mobile_exams',
    marks: 'teacher_marks',
    subjects: 'mobile_subjects',
    class_routine: 'mobile_routine',
    admin_reports: 'mobile_reports',
    academic_reports: 'mobile_reports',
    settings: 'mobile_settings',
    guardian_portal: 'mobile_portals',
    admission_applications: 'mobile_admissions',
    online_admissions: 'mobile_admissions',
    // Named-option pages (15 Dec): principal-only so the guardian
    // child-profile door (student_profile) is never remapped.
    student_profile: 'mobile_profile_search',
    class_section_setup: 'mobile_classes',
    results: 'mobile_results',
    academic_calendar: 'mobile_calendar',
    principal_diary: 'mobile_diary',
    student_tc: 'mobile_tc',
    teacher_assignment: 'mobile_teacher_assignment',
    staff_assignments: 'mobile_staff_assignments',
    staff_payroll: 'mobile_payroll',
    fee_structure: 'mobile_fee_structure',
    branding_settings: 'mobile_branding',
    sms_gateway: 'mobile_sms_gateway',
    result_sms: 'mobile_result_sms',
    syllabus_planner: 'mobile_syllabus',
    teacher_evaluation: 'mobile_teacher_evaluation',
  };
  const NATIVE_MODULES = ['teacher_attendance', 'staff_attendance', 'teacher_students_dues', 'teacher_marks', 'teacher_notices', 'teacher_report_attendance', 'teacher_report_result', 'teacher_routine', 'cashier_collect', 'mobile_students', 'mobile_leaves', 'mobile_finance', 'mobile_dues', 'mobile_notices', 'mobile_staff', 'mobile_exams', 'mobile_subjects', 'mobile_routine', 'mobile_reports', 'mobile_settings', 'mobile_portals', 'mobile_admissions', 'mobile_admission_form', 'mobile_teacher_form', 'mobile_absent', 'mobile_guardians', 'mobile_former', 'mobile_class_students', 'mobile_profile_search', 'mobile_classes', 'mobile_finance_reports', 'mobile_results', 'mobile_calendar', 'mobile_diary', 'mobile_tc', 'mobile_teacher_assignment', 'mobile_staff_assignments', 'mobile_payroll', 'mobile_fee_structure', 'mobile_my_settings', 'mobile_branding', 'mobile_sms_gateway', 'mobile_result_sms', 'mobile_syllabus', 'mobile_promotion', 'mobile_student_reports', 'mobile_student_id_cards', 'mobile_staff_id_cards', 'mobile_monthly_attendance', 'mobile_sync_exam_attendance', 'mobile_attendance_reports', 'mobile_blank_marksheet', 'mobile_tabulation', 'mobile_web_results', 'mobile_exam_analytics', 'mobile_public_results', 'mobile_staff_analytics', 'mobile_recycle_bin', 'mobile_superadmin_audit', 'mobile_diagnostics', 'mobile_backup', 'mobile_boarding', 'mobile_welfare', 'mobile_teacher_evaluation'];

  const handleOpenModule = (rawModuleKey: string) => {
    // The admission tile always means a NEW student — a backed-out
    // edit form must never reopen as if it were the admission form.
    // (Edit opens 'mobile_admission_form' directly, a different key.)
    if (rawModuleKey === 'student_admission') setEditingStudentId(null);
    const routes = userRole === 'principal' ? PRINCIPAL_NATIVE_ROUTES : {};
    const moduleKey = routes[rawModuleKey] || DIRECTORY_NATIVE_ROUTES[rawModuleKey] || rawModuleKey;
    // Every screen opens at its top: without this, the browser keeps
    // the previous screen's scroll position and the new screen's first
    // card renders half-hidden under the sticky header.
    window.scrollTo(0, 0);
    setShowAllModules(false);
    // Backup opens Settings > Backup like the desktop shortcut: the
    // standalone backup_recovery tab denies a pure principal and
    // would bounce home. Same screen, no new access.
    if (moduleKey === 'backup_recovery' && onOpenSettingsSubTab) {
      onOpenSettingsSubTab('backup');
      setShowProfile(false);
      setShowLeave(false);
      setActiveSubModule('settings');
      return;
    }
    // For shared desktop modules, switch the app tab first so the
    // passthrough renders the right module (the old view missed this).
    if (!NATIVE_MODULES.includes(moduleKey) && setActiveTab) {
      setActiveTab(moduleKey as any);
    }
    setShowProfile(false);
    setShowLeave(false);
    setActiveSubModule(moduleKey);
  };

  // Deep editing stays on the shared desktop module, clearly labelled
  // 'ডেস্কটপে সম্পাদনা' at the door — bypasses native remapping.
  const openDesktopModule = (moduleKey: string) => {
    window.scrollTo(0, 0);
    setShowAllModules(false);
    if (moduleKey === 'backup_recovery' && onOpenSettingsSubTab) {
      onOpenSettingsSubTab('backup');
      setActiveSubModule('settings');
      return;
    }
    if (setActiveTab) setActiveTab(moduleKey as any);
    setShowProfile(false);
    setShowLeave(false);
    setActiveSubModule(moduleKey);
  };

  // ---- 15 Dec forms batch: student card menu + native forms ----
  const mobileInputCls = 'w-full min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]';
  const mobileLabelCls = 'text-[11px] font-black uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400 block mb-1.5';
  const [studentMenuId, setStudentMenuId] = useState<string | null>(null);
  // Teacher card ⋮ menu (17 Dec audit): same design as the student
  // card — তথ্য/যোগাযোগ on the front, সম্পাদনা/ডিলিট in the menu,
  // principal/admin home only (plain admin + super admin share it).
  const canManageTeachers = userRole === 'principal';
  // Mobile marks-entry toggle (17 Dec 2026): principal/admin home only,
  // same two switches desktop uses — global markEntryEnabled AND the
  // exam's own markEntryAllowed. Opening an exam turns both on (other
  // exams with their own toggle off stay closed); closing turns only
  // this exam off. Confirm first; success only after cloud confirms;
  // failure stays amber with Retry of the SAME payload (never a
  // second toggle).
  const canToggleMarkEntry = userRole === 'principal';
  // Teacher home big button (Sagor, 17 Dec): principal/admin picks the
  // phase + exam in settings; the teacher hero shows that one button.
  // Stored on schoolProfile → existing cloud confirm, amber + retry.
  const teacherHomeAction = resolveTeacherHomeAction(schoolProfile.teacherHomeAction, exams);
  const [teacherHomePhaseDraft, setTeacherHomePhaseDraft] = useState<TeacherHomePhase | null>(null);
  const [teacherHomeExamDraft, setTeacherHomeExamDraft] = useState<string | null>(null);
  const [teacherHomeActionBusy, setTeacherHomeActionBusy] = useState(false);
  const [teacherHomeActionFailure, setTeacherHomeActionFailure] = useState<string | null>(null);
  const [teacherHomeActionSuccess, setTeacherHomeActionSuccess] = useState<string | null>(null);
  const saveTeacherHomeAction = async () => {
    if (teacherHomeActionBusy) return;
    const nextProfile = {
      ...schoolProfile,
      teacherHomeAction: {
        phase: teacherHomePhaseDraft ?? teacherHomeAction.phase,
        examId: teacherHomeExamDraft ?? teacherHomeAction.exam?.id,
      },
    };
    setTeacherHomeActionBusy(true);
    setTeacherHomeActionFailure(null);
    setTeacherHomeActionSuccess(null);
    updateSchoolProfile(nextProfile);
    const result = await confirmSchoolProfileCloudSync(nextProfile);
    setTeacherHomeActionBusy(false);
    if (result.success) {
      setTeacherHomePhaseDraft(null);
      setTeacherHomeExamDraft(null);
      setTeacherHomeActionSuccess(isEn ? 'Teacher home button saved — confirmed in the cloud.' : 'শিক্ষকের হোম বাটন সংরক্ষিত হয়েছে — cloud-এ নিশ্চিত হয়েছে।');
    } else {
      // Amber, never false success; Retry re-sends the same profile.
      setTeacherHomeActionFailure(result.message || (isEn ? 'Could not confirm in the cloud.' : 'Cloud-এ নিশ্চিত করা যায়নি।'));
    }
  };
  const [pendingMarkEntryToggle, setPendingMarkEntryToggle] = useState<{ exam: Exam; nextOpen: boolean } | null>(null);
  const [markEntryToggleBusy, setMarkEntryToggleBusy] = useState(false);
  const [markEntryToggleFailure, setMarkEntryToggleFailure] = useState<string | null>(null);
  const [markEntryToggleSuccess, setMarkEntryToggleSuccess] = useState<string | null>(null);
  const [markEntryToggleRetry, setMarkEntryToggleRetry] = useState<{ examId: string; nextOpen: boolean; exams: Exam[]; globalNext: boolean | null } | null>(null);
  const confirmMarkEntryToggle = async (payload: { examId: string; nextOpen: boolean; exams?: Exam[]; globalNext?: boolean | null }) => {
    if (markEntryToggleBusy) return;
    setMarkEntryToggleBusy(true);
    setMarkEntryToggleFailure(null);
    setMarkEntryToggleSuccess(null);
    let examsPayload = payload.exams || null;
    let globalNext = payload.globalNext ?? null;
    if (!examsPayload) {
      const exam = exams.find(e => e.id === payload.examId);
      if (!exam) {
        setMarkEntryToggleBusy(false);
        setMarkEntryToggleFailure(isEn ? 'Exam not found — nothing was changed.' : 'পরীক্ষাটি পাওয়া যায়নি — কিছু বদলায়নি।');
        return;
      }
      const saved = updateExam(payload.nextOpen ? { ...exam, markEntryAllowed: true } : { ...exam, markEntryAllowed: false });
      if (saved.error || !saved.exam) {
        setMarkEntryToggleBusy(false);
        setMarkEntryToggleFailure(saved.error || EXAMS_CLOUD_FAILURE_MESSAGE);
        return;
      }
      examsPayload = saved.exams;
      if (payload.nextOpen && markEntryEnabled === false) {
        globalNext = true;
        setMarkEntryEnabled(true);
      }
    }
    let failure: string | null = null;
    if (globalNext !== null) {
      try {
        const r = await confirmMarkEntryEnabledCloudSync(globalNext);
        if (!r.success) failure = r.message || MARK_ENTRY_CLOUD_FAILURE_MESSAGE;
      } catch { failure = MARK_ENTRY_CLOUD_FAILURE_MESSAGE; }
    }
    try {
      const r = await confirmExamsCloudSync(examsPayload);
      if (!r.success) failure = failure || r.message || EXAMS_CLOUD_FAILURE_MESSAGE;
    } catch { failure = failure || EXAMS_CLOUD_FAILURE_MESSAGE; }
    setMarkEntryToggleBusy(false);
    setPendingMarkEntryToggle(null);
    if (!failure) {
      setMarkEntryToggleRetry(null);
      setMarkEntryToggleSuccess(payload.nextOpen
        ? (isEn ? 'Marks entry opened — confirmed in the cloud.' : 'নম্বর এন্ট্রি খোলা হয়েছে — cloud-এ নিশ্চিত হয়েছে।')
        : (isEn ? 'Marks entry closed — confirmed in the cloud.' : 'নম্বর এন্ট্রি বন্ধ করা হয়েছে — cloud-এ নিশ্চিত হয়েছে।'));
    } else {
      setMarkEntryToggleRetry({ examId: payload.examId, nextOpen: payload.nextOpen, exams: examsPayload, globalNext });
      setMarkEntryToggleFailure(failure);
    }
  };
  const retryMarkEntryToggle = () => {
    if (markEntryToggleRetry) void confirmMarkEntryToggle(markEntryToggleRetry);
  };
  const [teacherMenuId, setTeacherMenuId] = useState<string | null>(null);
  const [selectedMobileTeacher, setSelectedMobileTeacher] = useState<typeof teachers[number] | null>(null);
  const [teacherToDelete, setTeacherToDelete] = useState<typeof teachers[number] | null>(null);
  const [teacherDeleteFailure, setTeacherDeleteFailure] = useState<string | null>(null);
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  // বকেয়া আদায় page (15 Dec): search + class filter + sort.
  const [duesPageSearch, setDuesPageSearch] = useState('');
  const [duesPageClass, setDuesPageClass] = useState('ALL');
  const [duesPageSort, setDuesPageSort] = useState<'amount' | 'oldest'>('amount');
  // Reject decisions (leave/member/admission) confirm first — a
  // destructive tap on a card front never fires unconfirmed.
  const [pendingReject, setPendingReject] = useState<{ kind: 'leave' | 'member' | 'admission'; id: string; label: string; member?: any } | null>(null);

  const [admNameBn, setAdmNameBn] = useState('');
  const [admNameEn, setAdmNameEn] = useState('');
  const [admClass, setAdmClass] = useState('');
  const [admRoll, setAdmRoll] = useState('');
  const [admGender, setAdmGender] = useState<'male' | 'female' | 'other' | ''>('');
  const [admGenderTouched, setAdmGenderTouched] = useState(false);
  const [admDob, setAdmDob] = useState('');
  const [admGuardian, setAdmGuardian] = useState('');
  const [admPhone, setAdmPhone] = useState('');
  const [admFee, setAdmFee] = useState('');
  const [admReferredBy, setAdmReferredBy] = useState('');
  // Student edit (Sagor, 1 Jan 2027): ⋮ menu সম্পাদনা reuses this
  // same mobile form prefilled, teacher-edit pattern. ID never changes.
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [admSaving, setAdmSaving] = useState(false);
  const [admError, setAdmError] = useState<string | null>(null);
  const [admissionCloudFailure, setAdmissionCloudFailure] = useState<string | null>(null);
  const [pendingAdmissionSave, setPendingAdmissionSave] = useState<Student[] | null>(null);

  const handleMobileAdmissionSubmit = async () => {
    if (admSaving || pendingAdmissionSave) return;
    const nameBn = admNameBn.trim();
    const nameEn = admNameEn.trim();
    if (!nameBn && !nameEn) { setAdmError(isEn ? 'Student name is required.' : 'শিক্ষার্থীর নাম দিন।'); return; }
    if (!admClass) { setAdmError(isEn ? 'Choose a class.' : 'শ্রেণি বাছুন।'); return; }
    if (!admGender) { setAdmError(isEn ? 'Choose boy or girl.' : 'ছেলে না মেয়ে, বাছুন।'); return; }
    if (editingStudentId) {
      const existing = students.find(s => s.id === editingStudentId);
      if (!existing) { setAdmError(isEn ? 'Student record not found.' : 'শিক্ষার্থীর রেকর্ড পাওয়া যায়নি।'); return; }
      const roll = toAsciiDigits(admRoll.trim()) || String(existing.roll || existing.rollNumber || '') || nextFreeRoll(students, admClass);
      // A changed roll/class must not land on another student's roll;
      // an untouched pre-existing duplicate never blocks a name fix.
      const rollOrClassChanged = roll !== toAsciiDigits(String(existing.roll || existing.rollNumber || '')) || admClass !== existing.classLevel;
      if (rollOrClassChanged && students.some(s => s.id !== existing.id && !s.isFormer && s.classLevel === admClass && toAsciiDigits(String(s.roll || s.rollNumber || '')) === roll)) {
        setAdmError(isEn ? 'Another student in this class already has this roll.' : 'এই শ্রেণিতে এই রোল অন্য শিক্ষার্থীর আছে।');
        return;
      }
      setAdmSaving(true);
      setAdmError(null);
      // Fee: blank keeps the existing arrangement untouched; a typed
      // fee becomes the new base, waiver/fund/discount preserved.
      const feeFields = admFee.trim() && toFeeNumber(admFee) !== existing.feeBaseAmount
        ? (() => {
            const arrangement = normalizeFeeArrangement({
              discountType: existing.feeDiscountType || 'none',
              baseAmount: toFeeNumber(admFee),
              waiverAmount: existing.feeWaiverAmount || 0,
              fundAmount: existing.feeFundAmount || 0,
              fundSource: existing.feeFundSource || '',
            });
            return {
              feeDiscountType: arrangement.discountType,
              feeBaseAmount: arrangement.baseAmount,
              feeWaiverAmount: arrangement.waiverAmount,
              feeFundAmount: arrangement.fundAmount,
              feePayableAmount: arrangement.payableAmount,
            };
          })()
        : {};
      const res = updateStudent({ ...existing,
        name: nameEn || nameBn,
        nameBn: nameBn || undefined,
        classLevel: admClass,
        roll,
        rollNumber: roll,
        gender: admGender,
        dateOfBirth: admDob || undefined,
        guardianName: admGuardian.trim() || undefined,
        guardianPhone: admPhone.trim() || undefined,
        referredByTeacherId: admReferredBy || undefined,
        ...feeFields,
      } as any);
      if (res.error) {
        setAdmSaving(false);
        setAdmError(res.error);
        return;
      }
      const confirmResult = await confirmStudentsCloudSync(res.students);
      setAdmSaving(false);
      if (confirmResult.success) {
        setAdmissionCloudFailure(null);
        setPendingAdmissionSave(null);
        setEditingStudentId(null);
        setAdmNameBn(''); setAdmNameEn(''); setAdmRoll(''); setAdmDob(''); setAdmGender(''); setAdmGenderTouched(false);
        setAdmGuardian(''); setAdmPhone(''); setAdmFee(''); setAdmReferredBy('');
        setSaveSuccessNotice(isEn ? 'Student updated.' : 'শিক্ষার্থীর তথ্য আপডেট হয়েছে।');
        setTimeout(() => setSaveSuccessNotice(null), 4000);
        handleOpenModule('students');
      } else {
        // Saved on device + queued — amber, never a false success.
        setAdmissionCloudFailure(confirmResult.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
        setPendingAdmissionSave(res.students);
      }
      return;
    }
    setAdmSaving(true);
    setAdmError(null);
    // Same rules as the desktop office form: roll defaults to the
    // next free roll in the class; ID is 6 digits year+class+roll
    // (Sagor, 30 Dec 2026), continuing after the last serial used
    // in that year+class — gaps/previous/trashed IDs never reused.
    const roll = toAsciiDigits(admRoll.trim()) || nextFreeRoll(students, admClass);
    const takenStudentIds = collectTakenStudentIds(
      students,
      (trashBin || []).filter(t => t.type === 'student').map(t => t.data)
    );
    const autoStudentId = nextAdmissionStudentId({
      academicYear: currentAcademicYearLabel(academicYears, schoolProfile),
      classLevel: admClass,
      roll,
      takenIds: takenStudentIds,
    }) || resolveUniqueStudentId(
      `${new Date().getFullYear()}${roll.padStart(3, '0')}`,
      takenStudentIds
    );
    const feeStruct = feeStructures.find(f => f.classLevel === admClass);
    const base = admFee.trim() ? toFeeNumber(admFee) : classFeeBase(feeStruct, feeTypes);
    const arrangement = normalizeFeeArrangement({ discountType: 'none', baseAmount: base, waiverAmount: 0, fundAmount: 0, fundSource: '' });
    const res = addStudent({
      name: nameEn || nameBn,
      nameBn: nameBn || undefined,
      classLevel: admClass,
      roll,
      rollNumber: roll,
      gender: admGender,
      dateOfBirth: admDob || undefined,
      guardianName: admGuardian.trim() || undefined,
      guardianPhone: admPhone.trim() || undefined,
      admissionDate: new Date().toISOString().split('T')[0],
      referredByTeacherId: admReferredBy || undefined,
      status: 'Active',
      isFormer: false,
      studentId: autoStudentId,
      feeDiscountType: arrangement.discountType,
      feeBaseAmount: arrangement.baseAmount,
      feeWaiverAmount: arrangement.waiverAmount,
      feeFundAmount: arrangement.fundAmount,
      feeFundSource: undefined,
      feePayableAmount: arrangement.payableAmount,
    } as any);
    if (res.error || !res.student) {
      setAdmSaving(false);
      setAdmError(res.error || (isEn ? 'Invalid student data — not saved.' : 'শিক্ষার্থীর তথ্য সঠিক নয় — সংরক্ষণ হয়নি।'));
      return;
    }
    const confirmResult = await confirmStudentsCloudSync(res.students);
    setAdmSaving(false);
    if (confirmResult.success) {
      setAdmissionCloudFailure(null);
      setPendingAdmissionSave(null);
      setAdmNameBn(''); setAdmNameEn(''); setAdmRoll(''); setAdmDob(''); setAdmGender(''); setAdmGenderTouched(false);
      setAdmGuardian(''); setAdmPhone(''); setAdmFee(''); setAdmReferredBy('');
      setSaveSuccessNotice(isEn ? `Admission done. ID ${res.student.studentId}` : `ভর্তি সম্পন্ন হয়েছে। আইডি ${toBn(res.student.studentId || '')}`);
      setTimeout(() => setSaveSuccessNotice(null), 4000);
      handleOpenModule('students');
    } else {
      // Saved on device + queued — amber, never a false success.
      setAdmissionCloudFailure(confirmResult.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
      setPendingAdmissionSave(res.students);
    }
  };
  const retryMobileAdmissionSync = async () => {
    if (!pendingAdmissionSave) return;
    const result = await confirmStudentsCloudSync(pendingAdmissionSave);
    if (result.success) {
      setAdmissionCloudFailure(null);
      setPendingAdmissionSave(null);
      setSaveSuccessNotice(editingStudentId
        ? (isEn ? 'Student update synced to cloud.' : 'শিক্ষার্থীর তথ্য cloud-এ পৌঁছেছে।')
        : (isEn ? 'Admission synced to cloud.' : 'ভর্তি cloud-এ পৌঁছেছে।'));
      setEditingStudentId(null);
      setAdmNameBn(''); setAdmNameEn(''); setAdmRoll(''); setAdmDob(''); setAdmGender(''); setAdmGenderTouched(false);
      setAdmGuardian(''); setAdmPhone(''); setAdmFee(''); setAdmReferredBy('');
      setTimeout(() => setSaveSuccessNotice(null), 4000);
      handleOpenModule('students');
    } else {
      setAdmissionCloudFailure(result.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
    }
  };

  // Edit reuses the admission form prefilled (ID/status/admission
  // date/father-mother stay untouched — deep edit is desktop).
  const startMobileStudentEdit = (st: Student) => {
    setEditingStudentId(st.id);
    setAdmNameBn(st.nameBn || '');
    setAdmNameEn(st.name && st.name !== st.nameBn ? st.name : '');
    setAdmClass(st.classLevel || '');
    setAdmRoll(String(st.roll || st.rollNumber || ''));
    const recorded = recordedGender(st);
    setAdmGender(recorded || '');
    setAdmGenderTouched(!!recorded);
    setAdmDob(st.dateOfBirth ? String(st.dateOfBirth).slice(0, 10) : '');
    setAdmGuardian(st.guardianName || '');
    setAdmPhone(st.guardianPhone ? String(st.guardianPhone) : '');
    setAdmFee(st.feeBaseAmount != null ? String(st.feeBaseAmount) : '');
    setAdmReferredBy(st.referredByTeacherId || '');
    setAdmError(null);
    setAdmissionCloudFailure(null);
    handleOpenModule('mobile_admission_form');
  };

  // New admission always starts blank — never a stale edit form.
  const startMobileAdmission = () => {
    setEditingStudentId(null);
    setAdmNameBn(''); setAdmNameEn(''); setAdmClass(''); setAdmRoll(''); setAdmDob('');
    setAdmGender(''); setAdmGenderTouched(false);
    setAdmGuardian(''); setAdmPhone(''); setAdmFee(''); setAdmReferredBy('');
    setAdmError(null);
    handleOpenModule('student_admission');
  };

  const [tchNameBn, setTchNameBn] = useState('');
  const [tchNameEn, setTchNameEn] = useState('');
  const [tchDesignation, setTchDesignation] = useState(DESIGNATION_OPTIONS[0].value);
  const [tchPhone, setTchPhone] = useState('');
  const [tchEmail, setTchEmail] = useState('');
  const [tchPassword, setTchPassword] = useState('');
  const [tchClasses, setTchClasses] = useState<string[]>([]);
  const [tchSaving, setTchSaving] = useState(false);
  const [tchError, setTchError] = useState<string | null>(null);
  const [teacherCloudFailure, setTeacherCloudFailure] = useState<string | null>(null);

  const handleMobileTeacherSubmit = async () => {
    if (tchSaving) return;
    const nameBn = tchNameBn.trim();
    const nameEn = tchNameEn.trim();
    if (!nameBn && !nameEn) { setTchError(isEn ? 'Name is required.' : 'নাম দিন।'); return; }
    // D-L2 (Sagor): real email is mandatory for login.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tchEmail.trim())) {
      setTchError(isEn ? 'A real email is required for login.' : 'লগইনের জন্য আসল ইমেইল আবশ্যক।');
      return;
    }
    if (!editingTeacherId && tchPassword && tchPassword.length < 6) {
      setTchError(isEn ? 'Password must be at least 6 characters (or leave blank).' : 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে (অথবা খালি রাখুন)।');
      return;
    }
    setTchSaving(true);
    setTchError(null);
    setTeacherCloudFailure(null);
    const role = DESIGNATION_OPTIONS.find(o => o.value === tchDesignation)?.role as any;
    if (editingTeacherId) {
      const existing = teachers.find(t => t.id === editingTeacherId);
      if (!existing) {
        setTchSaving(false);
        setTchError(isEn ? 'Teacher record not found.' : 'শিক্ষকের রেকর্ড পাওয়া যায়নি।');
        return;
      }
      const res = await updateTeacher({ ...existing,
        name: nameEn || nameBn,
        nameBn: nameBn || nameEn,
        designation: tchDesignation,
        phone: tchPhone.trim(),
        email: tchEmail.trim().toLowerCase(),
        assignedClasses: tchClasses,
      } as any, role);
      if (res.error) {
        setTchSaving(false);
        setTchError(res.error);
        return;
      }
      const confirmResult = await confirmStaffCloudSync(res.nextTeachers, res.nextUsers);
      setTchSaving(false);
      if (!confirmResult.success) {
        // Saved on device + queued — amber, never a false success.
        setTeacherCloudFailure(confirmResult.message || STAFF_CLOUD_FAILURE_MESSAGE);
        return;
      }
      setEditingTeacherId(null);
      setTchNameBn(''); setTchNameEn(''); setTchPhone(''); setTchEmail(''); setTchPassword(''); setTchClasses([]);
      setSaveSuccessNotice(isEn ? 'Teacher updated.' : 'শিক্ষকের তথ্য আপডেট হয়েছে।');
      setTimeout(() => setSaveSuccessNotice(null), 4000);
      handleOpenModule('staff');
      return;
    }
    const res = await addTeacher({
      name: nameEn || nameBn,
      nameBn: nameBn || nameEn,
      employeeCode: nextEmployeeCode(teachers, trashBin as any),
      designation: tchDesignation,
      phone: tchPhone.trim(),
      email: tchEmail.trim().toLowerCase(),
      password: tchPassword || undefined,
      status: 'ACTIVE',
      assignedClasses: tchClasses,
      assignedSubjects: [],
    } as any, role);
    if (!res.success) {
      setTchSaving(false);
      setTchError(res.message || (isEn ? 'Could not add — check the information.' : 'যুক্ত করা যায়নি — তথ্য যাচাই করুন।'));
      return;
    }
    const confirmResult = await confirmStaffCloudSync(res.nextTeachers, res.nextUsers);
    const provisioning = res.provisioningPromise ? await res.provisioningPromise : 'skipped';
    setTchSaving(false);
    if (!confirmResult.success) {
      setTeacherCloudFailure(confirmResult.message || STAFF_CLOUD_FAILURE_MESSAGE);
      return;
    }
    setTchNameBn(''); setTchNameEn(''); setTchPhone(''); setTchEmail(''); setTchPassword(''); setTchClasses([]);
    setSaveSuccessNotice(provisioning === 'synced'
      ? (isEn ? 'Teacher added. Login account activated.' : 'শিক্ষক যুক্ত হয়েছে। লগইন অ্যাকাউন্ট সক্রিয় হয়েছে।')
      : provisioning === 'failed'
        ? (isEn ? 'Teacher added. Login will retry on first login.' : 'শিক্ষক যুক্ত হয়েছে। লগইন অ্যাকাউন্ট প্রথম লগইনে আবার চেষ্টা হবে।')
        : (isEn ? 'Teacher added.' : 'শিক্ষক যুক্ত হয়েছে।'));
    setTimeout(() => setSaveSuccessNotice(null), 4000);
    handleOpenModule('staff');
  };

  // Edit reuses the add-teacher form prefilled (password/code stay
  // untouched — code is shown in তথ্য, password reset is desktop).
  const startMobileTeacherEdit = (t: typeof teachers[number]) => {
    setEditingTeacherId(t.id);
    setTchNameBn(t.nameBn || '');
    setTchNameEn(t.name || '');
    setTchDesignation(DESIGNATION_OPTIONS.some(o => o.value === t.designation) ? String(t.designation) : DESIGNATION_OPTIONS[0].value);
    setTchPhone(t.phone || '');
    setTchEmail(t.email || '');
    setTchPassword('');
    setTchClasses(t.assignedClasses || []);
    setTchError(null);
    setTeacherCloudFailure(null);
    handleOpenModule('mobile_teacher_form');
  };

  // Teacher delete confirm: deleteTeacher trashes first and confirms
  // the cloud delete before success; on failure the record is
  // restored visibly and the dialog stays open — confirm retries.
  const handleConfirmTeacherDelete = async () => {
    if (!teacherToDelete || !deleteTeacher) return;
    const target = teacherToDelete;
    const res = await deleteTeacher(target.id);
    if (res.success) {
      setTeacherDeleteFailure(null);
      setTeacherToDelete(null);
      setSaveSuccessNotice(res.message || (isEn ? '✓ Teacher deleted!' : '✓ শিক্ষক ডিলিট হয়েছে!'));
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setTeacherDeleteFailure(res.message || STAFF_CLOUD_FAILURE_MESSAGE);
    }
  };

  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [subNameBn, setSubNameBn] = useState('');
  const [subNameEn, setSubNameEn] = useState('');
  const [subMarks, setSubMarks] = useState('100');
  const [subHasCQ, setSubHasCQ] = useState(false);
  const [subHasMCQ, setSubHasMCQ] = useState(false);
  const [subHasPractical, setSubHasPractical] = useState(false);
  const [subSaving, setSubSaving] = useState(false);
  const [subjectCloudFailure, setSubjectCloudFailure] = useState<string | null>(null);

  const handleMobileSubjectSubmit = async (classLevel: string) => {
    if (subSaving) return;
    const nameBn = subNameBn.trim();
    const nameEn = subNameEn.trim();
    const fullMarks = Number(toAsciiDigits(subMarks)) || 0;
    if ((!nameBn && !nameEn) || !classLevel || fullMarks <= 0) {
      setSubjectCloudFailure(isEn ? 'Subject name, class and full marks are required.' : 'বিষয়ের নাম, শ্রেণি ও পূর্ণ নম্বর আবশ্যক।');
      return;
    }
    setSubSaving(true);
    setSubjectCloudFailure(null);
    const res = addSubject({
      name: nameEn || nameBn,
      nameBn: nameBn || undefined,
      classLevel,
      fullMarks,
      passMarks: Math.round(fullMarks * 0.33),
      isOptional: false,
      order: subjects.filter(s => s.classLevel === classLevel).length + 1,
      hasCQ: subHasCQ,
      hasMCQ: subHasMCQ,
      hasPractical: subHasPractical,
      status: 'ACTIVE',
    } as any);
    if (res.error || !res.subject) {
      setSubSaving(false);
      setSubjectCloudFailure(res.error || (isEn ? 'Could not add subject.' : 'বিষয় যোগ করা যায়নি।'));
      return;
    }
    const confirmResult = await confirmSubjectsCloudSync(res.subjects);
    setSubSaving(false);
    if (confirmResult.success) {
      setSubNameBn(''); setSubNameEn(''); setSubMarks('100');
      setSubHasCQ(false); setSubHasMCQ(false); setSubHasPractical(false);
      setShowSubjectForm(false);
      setSaveSuccessNotice(isEn ? 'Subject added.' : 'বিষয় যোগ হয়েছে।');
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setSubjectCloudFailure(confirmResult.message || (isEn ? 'Subject saved on this device only — not yet in the cloud.' : 'বিষয় এই ডিভাইসে সংরক্ষিত — cloud-এ যায়নি।'));
    }
  };

  const [showClassForm, setShowClassForm] = useState(false);
  const [clsName, setClsName] = useState('');
  const [clsNameBn, setClsNameBn] = useState('');
  const [clsSaving, setClsSaving] = useState(false);
  const [classCloudFailure, setClassCloudFailure] = useState<string | null>(null);

  const handleMobileClassSubmit = async () => {
    if (clsSaving) return;
    if (!clsName.trim()) {
      setClassCloudFailure(isEn ? 'Class name is required (e.g. Class 6).' : 'শ্রেণির নাম দিন (যেমন Class 6)।');
      return;
    }
    setClsSaving(true);
    setClassCloudFailure(null);
    const res = addClass(clsName.trim(), clsNameBn.trim() || undefined);
    if (res.error || !res.schoolClass) {
      setClsSaving(false);
      setClassCloudFailure(res.error || (isEn ? 'Could not add class.' : 'শ্রেণি যোগ করা যায়নি।'));
      return;
    }
    const confirmResult = await confirmClassesCloudSync(res.classes);
    setClsSaving(false);
    if (confirmResult.success) {
      setClsName(''); setClsNameBn(''); setShowClassForm(false);
      setSaveSuccessNotice(isEn ? 'Class added.' : 'শ্রেণি যোগ হয়েছে।');
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setClassCloudFailure(confirmResult.message || (isEn ? 'Class saved on this device only — not yet in the cloud.' : 'শ্রেণি এই ডিভাইসে সংরক্ষিত — cloud-এ যায়নি।'));
    }
  };

  const [mobileSearch, setMobileSearch] = useState('');
  const [mobileListClass, setMobileListClass] = useState('');
  const [mobileResultsExam, setMobileResultsExam] = useState('');
  const [mobileResultsClass, setMobileResultsClass] = useState('');

  const handleBottomNavClick = (nav: typeof bottomNavItems[0]) => {
    setActiveBottomNav(nav.id);
    if (nav.id === 'more') {
      setMoreOpen(true);
      return;
    }
    if (nav.id === 'all_modules') {
      window.scrollTo(0, 0);
      setActiveSubModule(null);
      setShowProfile(false);
      setShowLeave(false);
      setShowAllModules(true);
      return;
    }
    if (nav.id === 'profile') {
      window.scrollTo(0, 0);
      setActiveSubModule(null);
      setShowAllModules(false);
      setShowProfile(true);
      return;
    }
    setShowProfile(false);
    setShowLeave(false);
    setShowAllModules(false);
    if (nav.targetModule) {
      // Guardian bottom nav: open the portal on the tapped tab.
      if (nav.targetModule === 'guardian_portal') {
        setPortalTabHint(nav.id === 'action2' ? 'attendance' : nav.id === 'action3' ? 'fees' : 'results');
        // Job 3 G4: remount the portal so the fresh hint is read —
        // without this the tab would not switch while the portal is
        // already open (same module, no re-mount).
        setGuardianPortalKey(k => k + 1);
      }
      handleOpenModule(nav.targetModule);
    } else {
      setActiveSubModule(null);
    }
  };

  const goHome = () => {
    window.scrollTo(0, 0);
    setActiveSubModule(null);
    setShowProfile(false);
    setShowLeave(false);
    setShowAllModules(false);
    setMoreOpen(false);
    setActiveBottomNav('home');
  };

  // Home/profile name — the staff/teacher record first, never the email.
  // (authUser.displayName is unreliable: for accounts created from an
  // email it can be the email prefix, e.g. "shornaaktermukta7..." —
  // the greeting must show the person's name, not that.)
  // Linked through the staff record — by uid link, record id, email,
  // or phone — never by requiring role === 'teacher'. (Multi-role:
  // routine follows the staff record, not the primary role.)
  const myTeacherRecord = useMemo(() => {
    const uid = authUser?.uid;
    const email = String(authUser?.email || currentUser?.email || '').toLowerCase();
    const phone = currentUser?.phone || currentMember?.phone || '';
    return (
      teachers.find(t => uid && t.userId && t.userId === uid) ||
      teachers.find(t => currentUser?.id && t.id === currentUser.id) ||
      teachers.find(t => email && t.email && t.email.toLowerCase() === email) ||
      teachers.find(t => phone && t.phone && t.phone === phone) ||
      null
    );
  }, [teachers, authUser, currentUser, currentMember]);

  const displayName = myTeacherRecord?.nameBn || myTeacherRecord?.name || currentUser?.nameBn || currentUser?.name || currentMember?.displayName || myTeacherRecord?.designation || currentUser?.designation || (userRole === 'teacher' ? 'শিক্ষক' : userRole === 'principal' ? 'অধ্যক্ষ' : userRole === 'cashier' ? 'হিসাবরক্ষক' : userRole === 'staff' ? 'স্টাফ' : userRole === 'parent' ? 'অভিভাবক' : 'সম্মানিত ব্যবহারকারী');
  const initialLetter = (displayName || 'উ')[0].toUpperCase();

  // Search & Filter state for Students & Dues module
  const [duesSearchQuery, setDuesSearchQuery] = useState('');
  const [duesFilterMode, setDuesFilterMode] = useState<'ALL' | 'DUE_ONLY' | 'PAID_ONLY'>('ALL');

  // Phase 3: fee-month view — the dues list can be viewed for a past
  // month (calculateSingleStudentDue's existing targetMonth param).
  // Past months use the CURRENT class fee structure (same stated
  // limitation as fee aging). This view is the SELECTED month's ledger
  // only (labelled by the month picker); the TOTAL DUE banner always
  // shows the live overall position (finished months' dues only).
  const currentMonthStr = localMonthStr();
  const [duesViewMonth, setDuesViewMonth] = useState<string>(currentMonthStr);
  const feeMonthOptions = useMemo(() => {
    const out: string[] = [];
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return out;
  }, []);
  const viewDuesSummary = useMemo(() => {
    // Always the selected month's own ledger (calculateClassDuesSummary):
    // the class summary above is the shared TOTAL now, so it must not
    // stand in for a single month's view. Its paid count is month-scoped
    // BY DESIGN (dueThisMonth === 0 for the selected month) — a student
    // who paid this month but still owes old months counts as paid HERE,
    // while the fee page's "পরিশোধ করেছে" counts only students with
    // nothing due at all (totalDue 0 AND dueThisMonth 0). Different
    // question, different figure — the two counts are not meant to match
    // (Batch J review, 4 Dec 2026).
    return calculateClassDuesSummary(classStudents, feeStructures, transactions, duesViewMonth, feeTypes);
  }, [duesViewMonth, classStudents, feeStructures, transactions, feeTypes]);

  const filteredDuesProfiles = useMemo(() => {
    return viewDuesSummary.profiles.filter(p => {
      if (duesFilterMode === 'DUE_ONLY' && p.dueThisMonth <= 0) return false;
      if (duesFilterMode === 'PAID_ONLY' && p.dueThisMonth > 0) return false;

      if (!duesSearchQuery.trim()) return true;
      const q = duesSearchQuery.toLowerCase().trim();
      const st = p.student;
      return (
        (st.name && st.name.toLowerCase().includes(q)) ||
        (st.nameBn && st.nameBn.includes(q)) ||
        (st.roll && String(st.roll).includes(q)) ||
        (st.rollNumber && String(st.rollNumber).includes(q)) ||
        (st.guardianPhone && String(st.guardianPhone).includes(q))
      );
    });
  }, [viewDuesSummary, duesSearchQuery, duesFilterMode]);

  // Phase 3: native mobile Students list (Tutor pattern). Scope:
  // cashier/staff/principal see all students (the desktop
  // StudentManager's list scope); teacher has no students tab (their
  // view is teacher_students_dues) and guardians stay in the portal.
  // Active convention mirrors the existing filters: status 'Active'
  // (or 'active') and not former; everything else counts as inactive
  // for the filter. Mutations reuse the context handlers; the status
  // toggle writes the capitalized 'Active'/'Inactive' values the
  // existing filters already match on.
  const [studentsSearch, setStudentsSearch] = useState('');
  const [studentsClass, setStudentsClass] = useState<string>('all');
  const [studentsStatus, setStudentsStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [studentsGender, setStudentsGender] = useState<GenderFilter>('all');
  const [genderBulkArmed, setGenderBulkArmed] = useState(false);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [selectedMobileStudent, setSelectedMobileStudent] = useState<Student | null>(null);
  // Truthful-save Step 2-বাকি: student toggle/delete failure state.
  // The local change always stays; retry re-confirms only.
  const [studentCloudFailure, setStudentCloudFailure] = useState<string | null>(null);
  const [pendingStudentToggle, setPendingStudentToggle] = useState<Student[] | null>(null);

  // Student status toggle with truthful-save: success notice only
  // after the cloud write lands; failure shows the amber banner.
  const handleToggleStudentStatus = async (st: Student, active: boolean) => {
    if (!updateStudent) return;
    const result = updateStudent({ ...st, status: active ? 'Inactive' : 'Active' });
    // Master audit F2: a builder-refused toggle saves nothing — show
    // the failure instead of confirming a status that never changed.
    if (result.error) {
      setStudentCloudFailure(result.error);
      return;
    }
    const confirmResult = await confirmStudentsCloudSync(result.students);
    if (confirmResult.success) {
      setStudentCloudFailure(null);
      setPendingStudentToggle(null);
      setSaveSuccessNotice(isEn ? '✓ Student status updated!' : '✓ শিক্ষার্থীর স্ট্যাটাস আপডেট হয়েছে!');
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } else {
      setStudentCloudFailure(confirmResult.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
      setPendingStudentToggle(result.students);
    }
  };

  // ছেলে/মেয়ে নিশ্চিত করা (16 Dec 2026): নামের ধারণা শুধু suggestion —
  // রেকর্ড বদলায় কেবল এই বোতামে, updateStudent + cloud confirm দিয়ে।
  const confirmStudentGender = async (st: Student, g: 'male' | 'female') => {
    if (!updateStudent) return;
    const result = updateStudent({ ...st, gender: g });
    if (result.error) { setStudentCloudFailure(result.error); return; }
    const confirmResult = await confirmStudentsCloudSync(result.students);
    if (confirmResult.success) {
      setStudentCloudFailure(null);
      setSaveSuccessNotice(isEn ? '✓ Saved!' : '✓ সংরক্ষিত হয়েছে!');
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } else {
      setStudentCloudFailure(confirmResult.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
      setPendingStudentToggle(result.students);
    }
  };

  // নিশ্চিত ধারণা এক চাপে (16 Dec 2026): শুধু strong নামগুলো, অধ্যক্ষের
  // নিশ্চিতকরণেই save — bulk তালিকা + cloud confirm (delta queue হয়)।
  const confirmStrongGenderSuggestions = async () => {
    if (!genderBulkArmed) { setGenderBulkArmed(true); return; }
    setGenderBulkArmed(false);
    let changed = 0;
    const next = students.map(st => {
      if (recordedGender(st)) return st;
      const sug = suggestGenderFromName(st.nameBn, st.name);
      if (sug?.confidence !== 'strong') return st;
      changed++;
      return { ...st, gender: sug.gender };
    });
    if (!changed) return;
    bulkUpdateStudents?.(next);
    const confirmResult = await confirmStudentsCloudSync(next);
    if (confirmResult.success) {
      setStudentCloudFailure(null);
      setSaveSuccessNotice(isEn ? `✓ ${changed} saved!` : `✓ ${toBn(changed)} জন সংরক্ষিত হয়েছে!`);
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } else {
      setStudentCloudFailure(confirmResult.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
      setPendingStudentToggle(next);
    }
  };

  // Retry re-confirms the last failed toggle list (never re-applies).
  const handleRetryStudentCloudSync = async () => {
    if (!pendingStudentToggle) return;
    const result = await confirmStudentsCloudSync(pendingStudentToggle);
    if (result.success) {
      setStudentCloudFailure(null);
      setPendingStudentToggle(null);
      setSaveSuccessNotice(isEn ? '✓ Student status updated!' : '✓ শিক্ষার্থীর স্ট্যাটাস আপডেট হয়েছে!');
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } else {
      setStudentCloudFailure(result.message || STUDENTS_CLOUD_FAILURE_MESSAGE);
    }
  };

  // Student delete confirm (24 Nov 2026): deleteStudent confirms the
  // cloud delete before reporting success. On failure the record is
  // restored visibly and the dialog stays open with the error — its
  // confirm button retries the delete.
  const handleConfirmStudentDelete = async () => {
    if (!studentToDelete || !deleteStudent) return;
    const result = await deleteStudent(studentToDelete.id);
    if (result.success) {
      setStudentCloudFailure(null);
      setStudentToDelete(null);
      setSaveSuccessNotice(isEn ? '✓ Student deleted!' : '✓ শিক্ষার্থী ডিলিট হয়েছে!');
      setTimeout(() => setSaveSuccessNotice(null), 3000);
    } else {
      setStudentCloudFailure(result.message || STUDENT_DELETE_CLOUD_FAILURE_MESSAGE);
    }
  };
  const canManageStudents = useMemo(() => {
    try {
      if (typeof hasPermission !== 'function') return false;
      return !!((hasPermission as any)('students.create') || (hasPermission as any)('students.edit'));
    } catch {
      return false;
    }
  }, [hasPermission]);
  const isStudentActive = (s: Student) => (s.status === 'Active' || s.status === 'active') && !s.isFormer;
  const studentStatusLabel = (s: Student) => {
    if (s.isFormer || s.status === 'Former') return isEn ? 'Former' : 'সাবেক';
    if (isStudentActive(s)) return isEn ? 'Active' : 'সক্রিয়';
    return isEn ? 'Inactive' : 'নিষ্ক্রিয়';
  };
  const studentClassNames = useMemo(() => {
    const names: string[] = [];
    classes.forEach(c => { if (c.name && !names.includes(c.name)) names.push(c.name); });
    students.forEach(s => { if (s.classLevel && !names.includes(s.classLevel)) names.push(s.classLevel); });
    return names;
  }, [classes, students]);
  const filteredMobileStudents = useMemo(() => {
    const q = studentsSearch.toLowerCase().trim();
    return students.filter(s => {
      if (studentsClass !== 'all' && s.classLevel !== studentsClass) return false;
      if (studentsStatus === 'active' && !isStudentActive(s)) return false;
      if (studentsStatus === 'inactive' && isStudentActive(s)) return false;
      if (!matchesGenderFilter(s, studentsGender)) return false;
      if (!q) return true;
      return (
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.nameBn && s.nameBn.includes(q)) ||
        (s.roll && String(s.roll).includes(q)) ||
        (s.rollNumber && String(s.rollNumber).includes(q)) ||
        (studentIdHistoryOf(s).some(id => id.toLowerCase().includes(q))) ||
        (s.guardianPhone && String(s.guardianPhone).includes(q)) ||
        (s.classLevel && s.classLevel.toLowerCase().includes(q))
      );
    });
  }, [students, studentsSearch, studentsClass, studentsStatus, studentsGender]);

  const mobileGenderCounts = useMemo(() => genderCounts(students.filter(isStudentActive)), [students]);
  const mobileAmbiguousGender = useMemo(
    () => students.filter(st => isStudentActive(st) && !recordedGender(st) && !suggestGenderFromName(st.nameBn, st.name)),
    [students],
  );
  const mobileClassGender = useMemo(
    () => classGenderCounts(students.filter(isStudentActive), studentClassNames),
    [students, studentClassNames],
  );
  const studentClassCounts = useMemo(() => {
    const counts = new Map<string, number>();
    students.forEach(s => { if (s.classLevel) counts.set(s.classLevel, (counts.get(s.classLevel) || 0) + 1); });
    return counts;
  }, [students]);
  const studentStatusCounts = useMemo(() => {
    const active = students.filter(isStudentActive).length;
    return { all: students.length, active, inactive: students.length - active };
  }, [students]);

  // Phase 3: Copy All Numbers — clipboard copy of the guardian phones
  // of the currently listed DUE students (same clipboard approach as
  // the per-student copy; no SMS is sent from here).
  const [copiedAllNumbers, setCopiedAllNumbers] = useState(false);
  const handleCopyAllNumbers = (profiles: StudentDueProfile[]) => {
    const phones = Array.from(new Set(
      profiles.filter(p => p.dueThisMonth > 0 && p.student.guardianPhone).map(p => String(p.student.guardianPhone))
    ));
    if (phones.length === 0) return;
    navigator.clipboard.writeText(phones.join(', '));
    setCopiedAllNumbers(true);
    setTimeout(() => setCopiedAllNumbers(false), 2500);
  };

  // Copy SMS text handler
  const handleCopySms = (profile: StudentDueProfile) => {
    const text = getDueReminderMessage(
      profile.student.nameBn || profile.student.name,
      profile.classLevel,
      profile.dueThisMonth,
      schoolProfile.nameBn || schoolProfile.name
    );
    navigator.clipboard.writeText(text);
    setCopiedStudentId(profile.student.id);
    setTimeout(() => setCopiedStudentId(null), 2500);
  };

  const whatsappLink = (profile: StudentDueProfile) => {
    const phone = String(profile.student.guardianPhone || '').replace(/[^0-9]/g, '');
    if (!phone) return null;
    const intl = phone.startsWith('880') ? phone : '880' + phone.replace(/^0/, '');
    const text = getDueReminderMessage(
      profile.student.nameBn || profile.student.name,
      profile.classLevel,
      profile.dueThisMonth,
      schoolProfile.nameBn || schoolProfile.name
    );
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  };

  // Phase 2: WhatsApp reminder for AGED dues (old months included).
  // Unlike getDueReminderMessage (which says "চলতি মাসের ফি বাবদ"),
  // this text honestly says the total covers old months too. Used
  // only by the new mobile Due report rows.
  const agedWhatsappLink = (student: Student, totalAged: number) => {
    const phone = String(student.guardianPhone || '').replace(/[^0-9]/g, '');
    if (!phone) return null;
    const intl = phone.startsWith('880') ? phone : '880' + phone.replace(/^0/, '');
    const text = `আসসালামু আলাইকুম। ${schoolProfile.nameBn || schoolProfile.name}-এর শিক্ষার্থী ${student.nameBn || student.name} (${student.classLevel})-এর পুরনো মাসসহ মোট ৳${totalAged.toLocaleString('en-IN')} বকেয়া রয়েছে। অনুগ্রহপূর্বক দ্রুত বকেয়া পরিশোধ করার অনুরোধ করা হলো। জাযাকাল্লাহু খাইরান।`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  };

  // -------------------------------------------------------------
  // Phase 2 additions: marks-entry permission gate + class reports
  // -------------------------------------------------------------
  // Marks entry is allowed only when the admin has granted the
  // marks.create / marks.edit permission to this user's role
  // (managed from User & Role Management). Otherwise marks are view-only.
  const canEnterMarks = useMemo(() => {
    try {
      if (typeof hasPermission !== 'function') return true;
      return !!(hasPermission('marks.create' as any) || hasPermission('marks.edit' as any));
    } catch {
      return true;
    }
  }, [hasPermission, currentMember, currentUser]);

  // Admin mark-entry switches (Nov 2026; Sagor 21 Dec): effective
  // permission = role permission AND global switch AND per-exam
  // toggle, except the admin who always enters. Missing flags =
  // allowed — existing exams stay open until admin closes them. When
  // closed by admin, the entry form is replaced by the notice + the
  // view-only marks below (and the result-report shortcut), and the
  // save path refuses — the exam-fee card below is untouched (fee
  // collection is its own job, never gated on marks entry).
  const selectedExamForMarks = useMemo(
    () => exams.find(e => e.id === selectedExamId),
    [exams, selectedExamId]
  );
  const isMarkEntryClosedByAdmin = useMemo(
    () => !isMarkEntryAllowedForExam(selectedExamForMarks, markEntryEnabled, markEntryRole),
    [selectedExamForMarks, markEntryEnabled, markEntryRole]
  );
  const canEnterMarksForExam = canEnterMarks && !isMarkEntryClosedByAdmin;

  // This month's attendance report for the teacher's selected class
  const monthlyAttendance = useMemo(() => {
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const perStudent = new Map<string, { present: number; absent: number; late: number; leave: number; total: number }>();
    let totalRecords = 0;
    let presentRecords = 0;
    const days = new Set<string>();
    for (let d = 1; d <= 31; d++) {
      const dateStr = `${prefix}-${String(d).padStart(2, '0')}`;
      const recs = filterStudentRecordsByDateAndClass(dailyStudentAttendance, dateStr, selectedClass);
      if (recs.length > 0) days.add(dateStr);
      recs.forEach(r => {
        totalRecords++;
        if (r.status === 'PRESENT' || r.status === 'LATE') presentRecords++;
        const cur = perStudent.get(r.studentId) || { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
        cur.total++;
        if (r.status === 'PRESENT') cur.present++;
        else if (r.status === 'ABSENT') cur.absent++;
        else if (r.status === 'LATE') cur.late++;
        else if (r.status === 'LEAVE') cur.leave++;
        perStudent.set(r.studentId, cur);
      });
    }
    const rate = totalRecords > 0 ? Math.round((presentRecords / totalRecords) * 100) : 0;
    return { schoolDays: days.size, totalRecords, rate, perStudent };
  }, [selectedClass, attendanceDate, dailyStudentAttendance]);

  // Latest exam result summary for the teacher's class
  const classResultReport = useMemo(() => {
    const exam = exams.length > 0 ? exams[exams.length - 1] : null;
    if (!exam) return null;
    // Sagor 22 Dec: counted = sat >= 1 subject and absent in at most
    // 3. পরীক্ষা দেয়নি/বেশি অনুপস্থিত students are out of the
    // pass-rate denominator and the fail count, shown separately;
    // absent in 1–3 subjects graded normally.
    const rows = classStudents.map(st => {
      const subjectIds = new Set<string>(classSubjects.map(sub => sub.id));
      const has = studentCountedInExamResults(marks, st.id, exam.id, subjectIds);
      const sat = studentAppearedInExam(marks, st.id, exam.id, subjectIds);
      const absent = !has && studentAbsentSubjectCount(marks, st.id, exam.id, subjectIds) > 0;
      const res = calculateTotalGPA(classSubjects, marks, st.id, exam.id, st.group, exams);
      return { student: st, has, sat, absent, ...res };
    });
    const appeared = rows.filter(r => r.has);
    const passed = appeared.filter(r => !r.isFail);
    const avgGpa = appeared.length > 0 ? appeared.reduce((s, r) => s + r.gpa, 0) / appeared.length : 0;
    const passRate = calcPassRate(passed.length, appeared.length);
    const sorted = [...rows].sort((a, b) => Number(b.has) - Number(a.has) || compareMeritOrder(a, b, selectedClass));
    return { exam, rows: sorted, appeared: appeared.length, absent: rows.filter(r => r.absent).length, passed: passed.length, failed: appeared.length - passed.length, avgGpa, passRate };
  }, [exams, marks, classStudents, classSubjects]);


  // Accountant: today's expense + top dues list
  const todayExpense = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return transactions
      .filter(t => t.type === 'EXPENSE' && (t.date?.startsWith(todayStr)))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  }, [transactions]);

  // -------------------------------------------------------------
  // Phase 2 additions: Tutor-style report sections for the homes.
  // Every number below comes from an existing memo/service — no new
  // metrics, no desktop-screen behaviour change. Fee aging is the
  // additive calculateFeeAging only (see services/studentDuesService).
  // -------------------------------------------------------------
  // Fee aging per student (transactions pre-grouped once, so this is
  // not O(students x transactions) through the service filter).
  const agingByStudent = useMemo(() => {
    const byId = new Map<string, FinanceTransaction[]>();
    transactions.forEach(tx => {
      if (tx.type === 'INCOME' && tx.studentId) {
        const arr = byId.get(tx.studentId) || [];
        arr.push(tx);
        byId.set(tx.studentId, arr);
      }
    });
    const out = new Map<string, FeeAging>();
    students.forEach(st => {
      const mine = [...(byId.get(st.id) || [])];
      if (st.studentId && st.studentId !== st.id) mine.push(...(byId.get(st.studentId) || []));
      out.set(st.id, calculateFeeAging(st, feeStructures, mine, localMonthStr(), feeTypes, agingFallbackStart));
    });
    return out;
  }, [students, feeStructures, transactions, feeTypes, agingFallbackStart]);

  const summarizeAging = (list: Student[]) => {
    const rows = list.map(st => ({
      student: st,
      profile: allDuesSummary.profiles.find(p => p.student.id === st.id) || null,
      aging: agingByStudent.get(st.id)
    })).filter(r => !!r.aging) as { student: Student; profile: StudentDueProfile | null; aging: FeeAging }[];
    const oneMonthOld = rows.reduce((s, r) => s + r.aging.oneMonthOld, 0);
    const twoPlus = rows.reduce((s, r) => s + r.aging.twoPlusMonthsOld, 0);
    const agedRows = rows
      .filter(r => r.aging.totalAged > 0)
      .sort((a, b) => b.aging.totalAged - a.aging.totalAged);
    return { oneMonthOld, twoPlus, totalAged: oneMonthOld + twoPlus, agedRows };
  };

  // Teacher: aging over the selected assigned class only.
  const teacherAging = useMemo(
    () => summarizeAging(classStudents),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [classStudents, agingByStudent, allDuesSummary]
  );

  // Cashier: aging over all active students.
  const cashierAging = useMemo(() => {
    const active = students.filter(s => s.status === 'Active' && !s.isFormer);
    return summarizeAging(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, agingByStudent, allDuesSummary]);

  // Cashier: fee collection per month for the last 6 months (by the
  // date the money was received — real INCOME rows only) + this
  // month's expected vs collected from the existing dues summary.
  const monthlyCollectionTrend = useMemo(() => {
    const keys: string[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const sums = new Map<string, number>(keys.map(k => [k, 0]));
    transactions.forEach(t => {
      if (t.type !== 'INCOME') return;
      const k = String(t.date || '').slice(0, 7);
      if (sums.has(k)) sums.set(k, sums.get(k)! + (Number(t.amount) || 0));
    });
    const months = keys.map(k => ({ month: k, collected: sums.get(k) || 0 }));
    return {
      months,
      max: Math.max(...months.map(m => m.collected), 1),
      thisMonthExpected: allDuesSummary.totalExpected,
      thisMonthPaid: allDuesSummary.totalPaid
    };
  }, [transactions, allDuesSummary]);

  // -------------------------------------------------------------
  // Phase 1b additions: principal whole-madrasa summaries. Same
  // honesty patterns as components/MadrasaReports.tsx (recorded-only
  // attendance with not-taken states, real ledger money, no invented
  // figures) — but computed here with small memos from context data
  // instead of importing MadrasaReports, which is a desktop Dashboard
  // component and must not join the mobile chunk. Non-principal homes
  // skip the loops entirely (early return).
  // -------------------------------------------------------------
  // Today's recorded-only attendance across ALL classes.
  const principalTodayAttendance = useMemo(() => {
    if (userRole !== 'principal') return { total: 0, present: 0, rate: 0 };
    const todayStr = new Date().toISOString().split('T')[0];
    let total = 0;
    let present = 0;
    classes.forEach(c => {
      const recs = filterStudentRecordsByDateAndClass(dailyStudentAttendance, todayStr, c.name || '');
      recs.forEach(r => {
        total++;
        if (r.status === 'PRESENT' || r.status === 'LATE') present++;
      });
    });
    return { total, present, rate: total > 0 ? Math.round((present / total) * 100) : 0 };
  }, [userRole, classes, attendanceDate, dailyStudentAttendance]);

  // This month: ledger income/expense/net + recorded-days-only
  // attendance (days with at least one record in any class).
  const principalMonthSummary = useMemo(() => {
    // Batch 2: cashier finance page reads the same month figures.
    if (userRole !== 'principal' && userRole !== 'cashier') {
      return { income: 0, expense: 0, net: 0, attTotal: 0, attRate: 0, recordedDays: 0 };
    }
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const income = transactions
      .filter(t => t.type === 'INCOME' && String(t.date || '').startsWith(prefix))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const expense = transactions
      .filter(t => t.type === 'EXPENSE' && String(t.date || '').startsWith(prefix))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    let attTotal = 0;
    let attPresent = 0;
    const days = new Set<string>();
    for (let d = 1; d <= 31; d++) {
      const dateStr = `${prefix}-${String(d).padStart(2, '0')}`;
      let dayHas = false;
      classes.forEach(c => {
        const recs = filterStudentRecordsByDateAndClass(dailyStudentAttendance, dateStr, c.name || '');
        if (recs.length > 0) dayHas = true;
        recs.forEach(r => {
          attTotal++;
          if (r.status === 'PRESENT' || r.status === 'LATE') attPresent++;
        });
      });
      if (dayHas) days.add(dateStr);
    }
    return {
      income,
      expense,
      net: income - expense,
      attTotal,
      attRate: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0,
      recordedDays: days.size
    };
  }, [userRole, transactions, classes, dailyStudentAttendance]);

  // Principal stat cards: whole-madrasa figures. Total dues = the ONE
  // shared dues total (calculateTotalDues, finished months only) — the
  // aged total is already inside it, never added on top.
  const principalStatCards = useMemo(() => {
    const activeCount = students.filter(s => s.status === 'Active' && !s.isFormer).length;
    const totalDue = allDuesSummary.totalDue;
    return [
      { value: toBn(activeCount) + ' জন', label: 'মোট শিক্ষার্থী' },
      {
        value: principalTodayAttendance.total > 0 ? toBn(principalTodayAttendance.rate) + '%' : '—',
        label: principalTodayAttendance.total > 0 ? 'আজকের হাজিরা' : 'আজ হাজিরা নেওয়া হয়নি'
      },
      { value: '৳' + toBn(totalDue.toLocaleString('en-IN')), label: 'মোট বকেয়া' }
    ];
  }, [students, allDuesSummary, principalTodayAttendance]);

  // Batch 2 principal dashboard data — same predicates as desktop
  // Dashboard.tsx (urgent notices, today's tasks), computed from
  // context data already here; no desktop Dashboard import.
  const principalDashboard = useMemo(() => {
    if (userRole !== 'principal') {
      return { urgentNotices: [] as typeof notices, attendancePendingClasses: [] as typeof classes, pendingLeaves: [] as typeof staffLeaves, pendingAdmissions: 0, classCounts: [] as { name: string; count: number }[], latestExam: null as (typeof exams)[number] | null, latestExamMarks: 0 };
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const urgentNotices = (notices || [])
      .filter(n => n && n.isActive !== false && n.showAlertBanner !== false
        && !(n.expiresAt && String(n.expiresAt).slice(0, 10) < todayStr)
        && (n.priority === 'urgent' || n.category === 'urgent' || n.category === 'cancellation'))
      .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))
      .slice(0, 3);
    const recordedClasses = new Set(
      (dailyStudentAttendance || []).filter(r => r && r.date === todayStr).map(r => r.classLevel)
    );
    const attendancePendingClasses = (classes || []).filter(c =>
      c && c.status !== 'INACTIVE'
      && students.some(st => st && st.classLevel === c.name && st.status === 'Active' && !st.isFormer)
      && !recordedClasses.has(c.name));
    const pendingLeaves = (staffLeaves || []).filter(l => l && l.status === 'PENDING');
    let pendingAdmissions = 0;
    try {
      pendingAdmissions = getAdmissionApplications().filter(a => a.status === 'pending' || a.status === 'interview_called').length;
    } catch { pendingAdmissions = 0; }
    const active = students.filter(st => st.status === 'Active' && !st.isFormer);
    const classCounts = (classes || [])
      .map(c => ({ name: c.nameBn || c.name, count: active.filter(st => st.classLevel === c.name).length }))
      .filter(c => c.count > 0);
    const latestExam = exams.length > 0 ? exams[exams.length - 1] : null;
    const latestExamMarks = latestExam ? marks.filter(m => m.examId === latestExam.id).length : 0;
    return { urgentNotices, attendancePendingClasses, pendingLeaves, pendingAdmissions, classCounts, latestExam, latestExamMarks };
  }, [userRole, notices, classes, students, dailyStudentAttendance, staffLeaves, exams, marks]);

  // Principal report extras (16 Dec, Sagor): dashboard was mostly
  // finance. Varied real-data reports from every collection —
  // attendance trend, people today, routine, admissions, merit/at-risk.
  // Recorded-only, honest empty states, nothing invented.
  const principalReportExtras = useMemo(() => {
    const empty = {
      trend7: [] as { date: string; label: string; rate: number | null; present: number; total: number }[],
      staffPresentToday: 0, staffLeaveToday: 0, staffRecordedToday: 0, staffTotal: 0,
      routineTodayCount: 0, routineClassesToday: 0,
      admissionsThisMonth: 0, admissionsPending: 0, admissionsTotal: 0, admissionsAdmitted: 0, admissionsRejected: 0,
      meritTop: [] as { name: string; classLevel: string; gpa: number }[],
      atRiskCount: 0, marksStudents: 0, absentExamCount: 0,
      absentToday: 0, leaveStudentsToday: 0,
      noticesThisMonth: 0, latestNoticeTitle: '',
      genderSplit: { male: 0, female: 0 },
      phoneMissing: 0,
      chronicAbsentees: 0, chronicTopName: '',
      gpaDelta: null as number | null, gpaCompared: 0,
      seatRows: [] as { name: string; count: number; aim: number }[],
      seatTotal: 0, seatFilled: 0, seatEmpty: 0, seatOver: 0, seatBelowAim: 0,
      examReadiness: null as number | null,
      teacherLoadMax: 0, teacherLoadMin: 0, teacherLoadName: '',
      teacherLoadRows: [] as { name: string; periods: number }[],
      gpaBands: [] as { label: string; count: number }[],
      dataHealth: null as number | null,
    };
    if (userRole !== 'principal') return empty;
    const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    const todayStr = dayStr(today);
    const bnDays = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
    const trend7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(today.getDate() - (6 - i));
      const ds = dayStr(d);
      const recs = (dailyStudentAttendance || []).filter(r => r && r.date === ds);
      const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
      return { date: ds, label: bnDays[d.getDay()], rate: recs.length ? Math.round((present / recs.length) * 100) : null, present, total: recs.length };
    });
    const todayRecs = (dailyStudentAttendance || []).filter(r => r && r.date === todayStr);
    const staffToday = (dailyStaffAttendance || []).filter(r => r && r.date === todayStr);
    const dayNames: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const routineToday = (classRoutines || []).filter(r => r && (!r.status || r.status === 'ACTIVE') && r.dayOfWeek === dayNames[today.getDay()]);
    let admissionsThisMonth = 0, admissionsPending = 0, admissionsTotal = 0, admissionsAdmitted = 0, admissionsRejected = 0;
    try {
      const apps = getAdmissionApplications().filter(a => (a as any).status !== 'deleted');
      const prefix = todayStr.slice(0, 7);
      admissionsThisMonth = apps.filter(a => String(a.appliedDate || '').startsWith(prefix)).length;
      admissionsPending = apps.filter(a => a.status === 'pending' || a.status === 'interview_called').length;
      admissionsTotal = apps.length;
      admissionsAdmitted = apps.filter(a => a.status === 'admitted' || a.status === 'approved').length;
      admissionsRejected = apps.filter(a => a.status === 'rejected').length;
    } catch { /* honest zero */ }
    const active = students.filter(st => st.status === 'Active' && !st.isFormer);
    const exam = exams.length > 0 ? exams[exams.length - 1] : null;
    const meritTop: typeof empty.meritTop = [];
    const gpaBands: typeof empty.gpaBands = [];
    let atRiskCount = 0, marksStudents = 0, absentExamCount = 0;
    if (exam) {
      const scored: { name: string; classLevel: string; gpa: number; totalMarks: number; isFail: boolean }[] = [];
      for (const st of active) {
        // Sagor 22 Dec: পরীক্ষা দেয়নি/বেশি অনুপস্থিত (zero appeared, or
        // absent in 4+ subjects) = not at-risk/fail, off the lists.
        const classSubs = subjects.filter(s => s.classLevel === st.classLevel || (s as any).classId === st.classLevel);
        const subjectIds = new Set<string>(classSubs.map(sub => sub.id));
        if (!studentCountedInExamResults(marks, st.id, exam.id, subjectIds)) {
          if (studentAbsentSubjectCount(marks, st.id, exam.id, subjectIds) > 0) absentExamCount++;
          continue;
        }
        const res = calculateTotalGPA(
          classSubs,
          marks, st.id, exam.id, st.group, exams
        );
        scored.push({ name: st.nameBn || st.name, classLevel: st.classLevel, gpa: res.gpa, totalMarks: res.totalMarks, isFail: res.isFail });
      }
      marksStudents = scored.length;
      gpaBands.push(
        { label: 'GPA ৫.০০', count: scored.filter(x => !x.isFail && x.gpa >= 5).length },
        { label: 'GPA ৪–৪.৯৯', count: scored.filter(x => !x.isFail && x.gpa >= 4 && x.gpa < 5).length },
        { label: 'GPA ৩–৩.৯৯', count: scored.filter(x => !x.isFail && x.gpa >= 3 && x.gpa < 4).length },
        { label: 'GPA ২–২.৯৯', count: scored.filter(x => !x.isFail && x.gpa >= 2 && x.gpa < 3).length },
        { label: 'নজর দরকার', count: scored.filter(x => x.isFail || x.gpa < 2).length },
      );
      atRiskCount = scored.filter(s => s.isFail || s.gpa < 2).length;
      meritTop.push(...[...scored].sort((a, b) => compareMeritOrder(a, b)).slice(0, 3).map(({ name, classLevel, gpa }) => ({ name, classLevel, gpa })));
    }
    const monthPrefix = todayStr.slice(0, 7);
    const monthNotices = (notices || []).filter(n => n && n.isActive !== false && String(n.date || n.createdAt || '').startsWith(monthPrefix));
    const latestNotice = [...(notices || [])].filter(n => n && n.isActive !== false)
      .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))[0];
    return {
      trend7,
      staffPresentToday: staffToday.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length,
      staffLeaveToday: staffToday.filter(r => r.status === 'LEAVE').length,
      staffRecordedToday: staffToday.length,
      staffTotal: (teachers || []).filter(t => t && (t as any).status !== 'Inactive').length,
      routineTodayCount: routineToday.length,
      routineClassesToday: new Set(routineToday.map(r => r.classLevel)).size,
      admissionsThisMonth, admissionsPending, admissionsTotal, admissionsAdmitted, admissionsRejected,
      meritTop, atRiskCount, marksStudents, absentExamCount,
      absentToday: todayRecs.filter(r => r.status === 'ABSENT').length,
      leaveStudentsToday: todayRecs.filter(r => r.status === 'LEAVE').length,
      noticesThisMonth: monthNotices.length,
      latestNoticeTitle: latestNotice?.titleBn || latestNotice?.title || '',
      genderSplit: {
        male: active.filter(st => String((st as any).gender || '').toLowerCase().startsWith('m')).length,
        female: active.filter(st => String((st as any).gender || '').toLowerCase().startsWith('f')).length,
      },
      phoneMissing: active.filter(st => !String(st.guardianPhone || (st as any).phone || '').trim()).length,
      // Present-day reports (16 Dec, Sagor correction): current
      // records only — no future projections or estimates.
      ...(() => {
        const monthRecs = (dailyStudentAttendance || []).filter(r => r && String(r.date).startsWith(monthPrefix));
        const absentBy = new Map<string, number>();
        monthRecs.filter(r => r.status === 'ABSENT').forEach(r => absentBy.set(r.studentId, (absentBy.get(r.studentId) || 0) + 1));
        const chronic = [...absentBy.entries()].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]);
        const chronicTop = chronic[0] ? active.find(st => st.id === chronic[0][0]) : null;
        let gpaDelta: number | null = null, gpaCompared = 0;
        if (exams.length >= 2) {
          const prev = exams[exams.length - 2], last = exams[exams.length - 1];
          let sumPrev = 0, sumLast = 0;
          for (const st of active) {
            const subs = subjects.filter(s => s.classLevel === st.classLevel || (s as any).classId === st.classLevel);
            const subjectIds = new Set<string>(subs.map(sub => sub.id));
            if (!studentCountedInExamResults(marks, st.id, prev.id, subjectIds)) continue;
            if (!studentCountedInExamResults(marks, st.id, last.id, subjectIds)) continue;
            sumPrev += calculateTotalGPA(subs, marks, st.id, prev.id, st.group, exams).gpa;
            sumLast += calculateTotalGPA(subs, marks, st.id, last.id, st.group, exams).gpa;
            gpaCompared++;
          }
          if (gpaCompared > 0) gpaDelta = Math.round(((sumLast - sumPrev) / gpaCompared) * 100) / 100;
        }
        // Class aim (16 Dec, Sagor): 30 seats per class as the aim;
        // more is fine, fewer shows empty seats honestly.
        const seatRows = (classes || [])
          .filter(c => c && c.status !== 'INACTIVE')
          .map(c => ({ name: c.nameBn || c.name, count: active.filter(st => st.classLevel === c.name).length, aim: 30 }));
        const loadBy = new Map<string, number>();
        (classRoutines || []).filter(r => r && (!r.status || r.status === 'ACTIVE') && r.teacherName)
          .forEach(r => loadBy.set(r.teacherName, (loadBy.get(r.teacherName) || 0) + 1));
        const loads = [...loadBy.entries()].sort((a, b) => b[1] - a[1]);
        const complete = active.filter(st =>
          String(st.guardianPhone || (st as any).phone || '').trim()
          && String((st as any).guardianName || st.fatherName || '').trim()
          && Number(st.roll) > 0
          && String((st as any).dateOfBirth || (st as any).dob || '').trim()
        ).length;
        return {
          chronicAbsentees: chronic.length,
          chronicTopName: chronicTop ? `${chronicTop.nameBn || chronicTop.name} · ${chronicTop.classLevel} · ${chronic[0][1]} দিন` : '',
          gpaDelta, gpaCompared,
          seatRows,
          seatTotal: seatRows.length * 30,
          seatFilled: seatRows.reduce((sum, r) => sum + r.count, 0),
          seatEmpty: seatRows.reduce((sum, r) => sum + Math.max(0, r.aim - r.count), 0),
          seatOver: seatRows.reduce((sum, r) => sum + Math.max(0, r.count - r.aim), 0),
          seatBelowAim: seatRows.filter(r => r.count < r.aim).length,
          examReadiness: exam && marksStudents > 0 && active.length > 0 ? Math.round((marksStudents / active.length) * 100) : null,
          teacherLoadMax: loads[0]?.[1] || 0,
          teacherLoadMin: loads.length ? loads[loads.length - 1][1] : 0,
          teacherLoadName: loads[0]?.[0] || '',
          dataHealth: active.length ? Math.round((complete / active.length) * 100) : null,
          teacherLoadRows: loads.slice(0, 5).map(([name, periods]) => ({ name, periods })),
          gpaBands,
        };
      })(),
    };
  }, [userRole, dailyStudentAttendance, dailyStaffAttendance, classRoutines, students, exams, marks, subjects, notices, teachers, classes]);

  // Teacher: this month's attendance rate per assigned class (same
  // recorded-only counting as monthlyAttendance, per class).
  const teacherClassAttendance = useMemo(() => {
    if (userRole !== 'teacher') return [];
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return teacherClasses.map(cls => {
      let total = 0;
      let present = 0;
      const days = new Set<string>();
      for (let d = 1; d <= 31; d++) {
        const dateStr = `${prefix}-${String(d).padStart(2, '0')}`;
        const recs = filterStudentRecordsByDateAndClass(dailyStudentAttendance, dateStr, cls);
        if (recs.length > 0) days.add(dateStr);
        recs.forEach(r => {
          total++;
          if (r.status === 'PRESENT' || r.status === 'LATE') present++;
        });
      }
      return { className: cls, rate: total > 0 ? Math.round((present / total) * 100) : 0, days: days.size };
    });
  }, [userRole, teacherClasses, attendanceDate, dailyStudentAttendance]);

  // Staff: active students grouped by class, in class order.
  const staffByClass = useMemo(() => {
    const active = students.filter(s => s.status === 'Active' && !s.isFormer);
    const counts = new Map<string, number>();
    active.forEach(s => counts.set(s.classLevel, (counts.get(s.classLevel) || 0) + 1));
    const ordered = classes.map(c => c.name).filter(n => counts.has(n));
    const rest = [...counts.keys()].filter(n => !ordered.includes(n)).sort();
    return [...ordered, ...rest].map(n => ({ className: n, count: counts.get(n) || 0 }));
  }, [students, classes]);

  // Guardian: per-child report rows — own children ONLY (same resolver
  // and recorded-only attendance as the existing guardian memos).
  const guardianChildReports = useMemo(() => {
    if (!guardianChildren) return null;
    const exam = exams.length > 0 ? exams[exams.length - 1] : null;
    return guardianChildren.map(child => {
      const att = calculateStudentAttendanceForExamFromRecords(dailyStudentAttendance, child.id);
      const due = calculateSingleStudentDue(child, feeStructures, transactions, undefined, feeTypes);
      const aging = agingByStudent.get(child.id) || null;
      let examRes: { gpa: number; isFail: boolean; has: boolean; absent: boolean } | null = null;
      if (exam) {
        const childSubs = subjects.filter(s => s.classLevel === child.classLevel || (s as any).classId === child.classLevel);
        const subjectIds = new Set<string>(childSubs.map(sub => sub.id));
        const has = studentCountedInExamResults(marks, child.id, exam.id, subjectIds);
        const absent = !has && studentAbsentSubjectCount(marks, child.id, exam.id, subjectIds) > 0;
        const res = calculateTotalGPA(
          childSubs,
          marks, child.id, exam.id, child.group, exams
        );
        examRes = { gpa: res.gpa, isFail: res.isFail, has, absent };
      }
      // Child-scoped extras (16 Dec, Sagor): month trend, GPA across
      // past terms, subject strength, today's routine — own child only.
      const monthTrend = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(); d.setMonth(d.getMonth() - (5 - i));
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const recs = (dailyStudentAttendance || []).filter(r => r && r.studentId === child.id && String(r.date).startsWith(prefix));
        const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
        return { month: prefix, rate: recs.length ? Math.round((present / recs.length) * 100) : null };
      });
      const childSubjects = subjects.filter(s2 => s2.classLevel === child.classLevel || (s2 as any).classId === child.classLevel);
      const gpaTrend = exams
        .filter(ex => studentCountedInExamResults(marks, child.id, ex.id, new Set(childSubjects.map(sub => sub.id))))
        .map(ex => {
          const res = calculateTotalGPA(childSubjects, marks, child.id, ex.id, child.group, exams);
          return { label: ex.nameBn || ex.name || '', gpa: res.gpa, isFail: res.isFail };
        });
      const subjectBars = exam ? marks
        .filter(m => m.studentId === child.id && m.examId === exam.id && !m.isAbsent && (m.total || m.fullMarks))
        .map(m => {
          const sub = subjects.find(s2 => s2.id === m.subjectId);
          const full = m.total || m.fullMarks || 0;
          return { key: m.id || m.subjectId, name: sub?.nameBn || sub?.name || '', pct: full > 0 ? Math.round(((m.obtained || 0) / full) * 100) : 0 };
        }).filter(x => x.name).sort((a, b) => b.pct - a.pct) : [];
      const dayNames: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const routineToday = (classRoutines || [])
        .filter(r => r && (!r.status || r.status === 'ACTIVE') && r.classLevel === child.classLevel && r.dayOfWeek === dayNames[new Date().getDay()])
        .sort((a, b) => a.periodNumber - b.periodNumber)
        .map(r => ({ time: r.startTime, subject: r.subjectName || subjects.find(s2 => s2.id === r.subjectId)?.nameBn || subjects.find(s2 => s2.id === r.subjectId)?.name || '' }));
      return {
        child,
        attendanceRate: att.workingDays > 0 ? Math.round((att.totalPresent / att.workingDays) * 100) : 0,
        recordedDays: att.workingDays,
        due,
        aging,
        exam,
        examRes,
        monthTrend,
        gpaTrend,
        subjectBars,
        routineToday
      };
    });
  }, [guardianChildren, exams, marks, subjects, feeStructures, transactions, agingByStudent, dailyStudentAttendance, feeTypes, classRoutines]);

  // Role report extras (16 Dec, Sagor): every role's home shows the
  // reports that role needs to understand students and develop the
  // madrasa — teacher own classes, cashier money picture, staff
  // today's office picture. Present records only, honest empty.
  const roleReportExtras = useMemo(() => {
    const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    const todayStr = dayStr(today);
    const monthPrefix = todayStr.slice(0, 7);
    const bnDays = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
    const active = students.filter(st => st.status === 'Active' && !st.isFormer);

    // TEACHER — own assigned classes; merit/at-risk on selected class.
    const myClassSet = new Set(teacherClasses);
    const teacherTrend7 = userRole !== 'teacher' ? [] : Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(today.getDate() - (6 - i));
      const ds = dayStr(d);
      const recs = (dailyStudentAttendance || []).filter(r => r && r.date === ds && myClassSet.has(r.classLevel));
      const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
      return { label: bnDays[d.getDay()], rate: recs.length ? Math.round((present / recs.length) * 100) : null };
    });
    const teacherTodayRecs = userRole !== 'teacher' ? [] : (dailyStudentAttendance || []).filter(r => r && r.date === todayStr && myClassSet.has(r.classLevel));
    const teacherTodayRate = teacherTodayRecs.length
      ? Math.round((teacherTodayRecs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length / teacherTodayRecs.length) * 100)
      : null;
    const teacherSeatRows = userRole !== 'teacher' ? [] : teacherClasses.map(name => ({
      name, count: active.filter(st => st.classLevel === name).length, aim: 30,
    }));
    const latestExam = exams.length > 0 ? exams[exams.length - 1] : null;
    const teacherScored = userRole !== 'teacher' || !latestExam ? [] : classStudents
      .filter(st => studentCountedInExamResults(marks, st.id, latestExam.id, new Set(classSubjects.map(sub => sub.id))))
      .map(st => {
        const res = calculateTotalGPA(classSubjects, marks, st.id, latestExam.id, st.group, exams);
        return { name: st.nameBn || st.name, gpa: res.gpa, totalMarks: res.totalMarks, isFail: res.isFail };
      });
    const teacherGpaBands = [
      { label: 'GPA ৫.০০', count: teacherScored.filter(x => !x.isFail && x.gpa >= 5).length },
      { label: 'GPA ৪–৪.৯৯', count: teacherScored.filter(x => !x.isFail && x.gpa >= 4 && x.gpa < 5).length },
      { label: 'GPA ৩–৩.৯৯', count: teacherScored.filter(x => !x.isFail && x.gpa >= 3 && x.gpa < 4).length },
      { label: 'GPA ২–২.৯৯', count: teacherScored.filter(x => !x.isFail && x.gpa >= 2 && x.gpa < 3).length },
      { label: 'নজর দরকার', count: teacherScored.filter(x => x.isFail || x.gpa < 2).length },
    ];
    const teacherMeritTop = [...teacherScored].sort((a, b) => compareMeritOrder(a, b, selectedClass)).slice(0, 3);
    const teacherAtRisk = teacherScored.filter(x => x.isFail || x.gpa < 2);
    const teacherChronic = (() => {
      if (userRole !== 'teacher') return [] as { name: string; days: number }[];
      const ids = new Set(classStudents.map(st => st.id));
      const by = new Map<string, number>();
      (dailyStudentAttendance || [])
        .filter(r => r && ids.has(r.studentId) && r.status === 'ABSENT' && String(r.date).startsWith(monthPrefix))
        .forEach(r => by.set(r.studentId, (by.get(r.studentId) || 0) + 1));
      return [...by.entries()].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([id, days]) => ({ name: classStudents.find(st => st.id === id)?.nameBn || classStudents.find(st => st.id === id)?.name || '', days }));
    })();
    const teacherMarksPending = (() => {
      if (userRole !== 'teacher' || !latestExam || classStudents.length === 0) return [] as string[];
      const scheduled = scheduledExamSubjectIds(latestExam.id, examSubjectAssignments, subjects);
      return classSubjects
        .filter(sub => scheduled.has(sub.id))
        .filter(sub => marks.filter(m => m.examId === latestExam.id && m.subjectId === sub.id && classStudents.some(st => st.id === m.studentId)).length < classStudents.length)
        .map(sub => sub.nameBn || sub.name);
    })();

    // CASHIER — collection picture from real INCOME rows.
    const cashierWeek = userRole !== 'cashier' ? [] : Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(today.getDate() - (6 - i));
      const ds = dayStr(d);
      const amount = transactions.filter(t => t.type === 'INCOME' && String(t.date || '').slice(0, 10) === ds)
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      return { label: bnDays[d.getDay()], amount };
    });
    const cashierMethods = (() => {
      if (userRole !== 'cashier') return [] as { label: string; amount: number }[];
      const by = new Map<string, number>();
      transactions.filter(t => t.type === 'INCOME' && String(t.date || '').startsWith(monthPrefix))
        .forEach(t => by.set(String(t.paymentMethod || 'CASH'), (by.get(String(t.paymentMethod || 'CASH')) || 0) + (Number(t.amount) || 0)));
      const labels: Record<string, string> = { CASH: 'নগদ', BKASH: 'বিকাশ', NAGAD: 'নগদ (Nagad)', BANK: 'ব্যাংক', CHEQUE: 'চেক' };
      return [...by.entries()].map(([k, amount]) => ({ label: labels[k] || k, amount })).sort((a, b) => b.amount - a.amount);
    })();
    const cashierZeroFee = userRole !== 'cashier' ? null : averageTuitionFee(students, feeStructures, feeTypes, classes);

    // STAFF — today's office picture: approvals waiting + attendance.
    const staffPendingLeaves = (staffLeaves || []).filter(l => l && l.status === 'PENDING').length;
    let staffPendingAdmissions = 0;
    try {
      staffPendingAdmissions = getAdmissionApplications().filter(a => a.status === 'pending' || a.status === 'interview_called').length;
    } catch { staffPendingAdmissions = 0; }
    const staffAttToday = (() => {
      const recs = (dailyStudentAttendance || []).filter(r => r && r.date === todayStr);
      const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
      return {
        recordedClasses: new Set(recs.map(r => r.classLevel)).size,
        totalClasses: (classes || []).filter(c => c && c.status !== 'INACTIVE').length,
        rate: recs.length ? Math.round((present / recs.length) * 100) : null,
        absent: recs.filter(r => r.status === 'ABSENT').length,
      };
    })();

    return {
      teacherTrend7, teacherTodayRate, teacherSeatRows, teacherGpaBands,
      teacherMeritTop, teacherAtRisk, teacherChronic, teacherMarksPending,
      teacherScoredCount: teacherScored.length,
      cashierWeek, cashierMethods, cashierZeroFee,
      staffPendingLeaves, staffPendingAdmissions, staffAttToday,
      staffPendingMembers: (pendingMembers || []).length,
    };
  }, [userRole, teacherClasses, classStudents, classSubjects, students, classes, subjects, exams, marks, examSubjectAssignments, transactions, feeStructures, feeTypes, dailyStudentAttendance, staffLeaves, pendingMembers]);

  // Every-data reports (16 Dec, Sagor): inventory of all input types —
  // attendance, marks, fees, routine, admission, notices, leave,
  // syllabus, calendar — as present-state representations. Home keeps
  // the best; the report hub carries the rest, role-scoped.
  const moreReports = useMemo(() => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const monthPrefix = todayStr.slice(0, 7);
    const active = students.filter(st => st.status === 'Active' && !st.isFormer);
    const latestExam = exams.length > 0 ? exams[exams.length - 1] : null;
    const scopeStudents = userRole === 'teacher' ? classStudents : active;
    const scopeClassNames = userRole === 'teacher' ? teacherClasses
      : (classes || []).filter(c => c && c.status !== 'INACTIVE').map(c => c.name);

    // Marks: subject-wise average % in latest exam (scoped subjects).
    const scopeSubjects = userRole === 'teacher' ? classSubjects : subjects;
    const subjectAverages = !latestExam ? [] : scopeSubjects
      .map(sub => {
        const rows = marks.filter(m => m.examId === latestExam.id && m.subjectId === sub.id && (m.total || m.fullMarks)
          && (userRole !== 'teacher' || classStudents.some(st => st.id === m.studentId)));
        if (!rows.length) return null;
        const pct = Math.round(rows.reduce((sum, m) => sum + ((m.obtained || 0) / (m.total || m.fullMarks || 1)) * 100, 0) / rows.length);
        return { key: sub.id, label: sub.nameBn || sub.name, value: pct, display: `${pct}% · ${rows.length} জন` };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.value - a.value) as { key: string; label: string; value: number; display: string }[];

    // Class comparison: this-month attendance + seat fill per class.
    const classComparison = scopeClassNames.map(name => {
      const recs = (dailyStudentAttendance || []).filter(r => r && r.classLevel === name && String(r.date).startsWith(monthPrefix));
      const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
      const count = active.filter(st => st.classLevel === name).length;
      return {
        label: name,
        value: recs.length ? Math.round((present / recs.length) * 100) : 0,
        display: recs.length ? `${Math.round((present / recs.length) * 100)}% হাজিরা · ${count}/৩০ আসন` : `রেকর্ড নেই · ${count}/৩০ আসন`,
      };
    });

    // Money: income/expense categories + collection/dues by class.
    const byCategory = (type: string) => {
      const by = new Map<string, number>();
      transactions.filter(t => t.type === type && String(t.date || '').startsWith(monthPrefix))
        .forEach(t => by.set(t.categoryName || String(t.category || 'অন্যান্য'), (by.get(t.categoryName || String(t.category || 'অন্যান্য')) || 0) + (Number(t.amount) || 0)));
      return [...by.entries()].map(([label, value]) => ({ label, value, display: `৳${value.toLocaleString('en-IN')}` })).sort((a, b) => b.value - a.value);
    };
    const expenseCategories = byCategory('EXPENSE');
    const incomeCategories = byCategory('INCOME');
    const collectionByClass = (() => {
      const by = new Map<string, number>();
      transactions.filter(t => t.type === 'INCOME' && String(t.date || '').startsWith(monthPrefix) && t.classLevel)
        .forEach(t => by.set(t.classLevel!, (by.get(t.classLevel!) || 0) + (Number(t.amount) || 0)));
      return [...by.entries()].map(([label, value]) => ({ label, value, display: `৳${value.toLocaleString('en-IN')}` })).sort((a, b) => b.value - a.value);
    })();
    const duesByClass = (() => {
      const by = new Map<string, { paid: number; due: number }>();
      (allDuesSummary.profiles || []).forEach(pr => {
        const cur = by.get(pr.classLevel) || { paid: 0, due: 0 };
        cur.paid += pr.paidThisMonth; cur.due += pr.dueThisMonth;
        by.set(pr.classLevel, cur);
      });
      return [...by.entries()]
        .map(([label, v]) => ({ label, value: v.paid + v.due > 0 ? Math.round((v.paid / (v.paid + v.due)) * 100) : 0, display: `আদায় ${v.paid + v.due > 0 ? Math.round((v.paid / (v.paid + v.due)) * 100) : 0}% · বাকি ৳${v.due.toLocaleString('en-IN')}` }))
        .sort((a, b) => a.value - b.value);
    })();

    // Leave: this month by status + type (own leaves for teacher).
    const leaveScope = userRole === 'teacher'
      ? (staffLeaves || []).filter(l => l && l.teacherId === (myTeacherRecord?.id || currentUser?.id || ''))
      : (staffLeaves || []);
    const leaveSummary = {
      pending: leaveScope.filter(l => l.status === 'PENDING').length,
      approved: leaveScope.filter(l => l.status === 'APPROVED' && String((l as any).startDate || '').startsWith(monthPrefix)).length,
      rejected: leaveScope.filter(l => l.status === 'REJECTED' && String((l as any).startDate || '').startsWith(monthPrefix)).length,
    };

    // Syllabus: completed periods / total, scoped classes.
    const syllabusScope = (syllabusItems || []).filter(it => it && (userRole !== 'teacher' || teacherClasses.includes(it.classLevel)));
    const syllabusProgress = (() => {
      const by = new Map<string, { done: number; total: number; items: number; completed: number }>();
      syllabusScope.forEach(it => {
        const key = `${it.classLevel} · ${it.subjectName || subjects.find(s2 => s2.id === it.subjectId)?.nameBn || ''}`;
        const cur = by.get(key) || { done: 0, total: 0, items: 0, completed: 0 };
        cur.done += Number(it.completedPeriods) || 0;
        cur.total += Number(it.totalPeriods) || 0;
        cur.items++;
        if (it.status === 'COMPLETED') cur.completed++;
        by.set(key, cur);
      });
      return [...by.entries()].map(([label, v]) => ({
        label,
        value: v.total > 0 ? Math.round((v.done / v.total) * 100) : (v.items ? Math.round((v.completed / v.items) * 100) : 0),
        display: v.total > 0 ? `${Math.round((v.done / v.total) * 100)}% · ${v.done}/${v.total} ঘণ্টা` : `${v.completed}/${v.items} সম্পন্ন`,
      })).sort((a, b) => a.value - b.value);
    })();
    const guardianSyllabus = (guardianChildren || []).map(child => {
      const items = (syllabusItems || []).filter(it => it && it.classLevel === child.classLevel);
      const done = items.reduce((sum, it) => sum + (Number(it.completedPeriods) || 0), 0);
      const total = items.reduce((sum, it) => sum + (Number(it.totalPeriods) || 0), 0);
      return { childId: child.id, pct: total > 0 ? Math.round((done / total) * 100) : null, done, total };
    });

    // Exam readiness: marks-entry coverage of latest exam (scoped).
    const examReadiness = (() => {
      if (!latestExam || scopeStudents.length === 0) return null;
      const withMarks = scopeStudents.filter(st => marks.some(m => m.studentId === st.id && m.examId === latestExam.id)).length;
      const scheduled = scheduledExamSubjectIds(latestExam.id, examSubjectAssignments, subjects);
      const enteredSubjects = [...scheduled].filter(id => marks.some(m => m.examId === latestExam.id && m.subjectId === id)).length;
      return {
        examName: latestExam.nameBn || latestExam.name || '',
        studentsPct: Math.round((withMarks / scopeStudents.length) * 100),
        withMarks, totalStudents: scopeStudents.length,
        enteredSubjects, scheduledSubjects: scheduled.size,
      };
    })();

    // Incomplete info in scope.
    const incompleteInfo = {
      phone: scopeStudents.filter(st => !String(st.guardianPhone || (st as any).phone || '').trim()).length,
      guardian: scopeStudents.filter(st => !String((st as any).guardianName || st.fatherName || '').trim()).length,
      roll: scopeStudents.filter(st => !(Number(st.roll) > 0)).length,
      dob: scopeStudents.filter(st => !String((st as any).dateOfBirth || (st as any).dob || '').trim()).length,
      total: scopeStudents.length,
    };

    // Chronic absentees this month (whole school for principal/staff).
    const chronicAll = (() => {
      const by = new Map<string, number>();
      (dailyStudentAttendance || []).filter(r => r && r.status === 'ABSENT' && String(r.date).startsWith(monthPrefix))
        .forEach(r => by.set(r.studentId, (by.get(r.studentId) || 0) + 1));
      return [...by.entries()].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([id, days]) => {
          const st = active.find(x => x.id === id);
          return { label: st ? `${st.nameBn || st.name} · ${st.classLevel}` : id, value: days, display: `${days} দিন` };
        });
    })();

    const noticeSummary = {
      thisMonth: (notices || []).filter(n => n && n.isActive !== false && String(n.date || n.createdAt || '').startsWith(monthPrefix)).length,
      urgent: (notices || []).filter(n => n && n.isActive !== false && (n.priority === 'urgent' || n.category === 'urgent')).length,
      latest: [...(notices || [])].filter(n => n && n.isActive !== false)
        .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))[0]?.titleBn
        || [...(notices || [])].filter(n => n && n.isActive !== false)
          .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))[0]?.title || '',
    };

    const calendarUpcoming = (calendarEvents || [])
      .filter(ev => ev && String(ev.endDate || ev.startDate || '') >= todayStr)
      .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
      .slice(0, 3)
      .map(ev => ({ label: ev.titleBn || ev.title, display: `${String(ev.startDate).slice(0, 10)}${ev.isHoliday ? ' · ছুটি' : ''}` }));

    const admissionFunnelRows = (() => {
      try {
        const apps = getAdmissionApplications().filter(a => (a as any).status !== 'deleted');
        return [
          { label: 'মোট আবেদন', value: apps.length, display: `${apps.length}টি` },
          { label: 'ভর্তি/অনুমোদিত', value: apps.filter(a => a.status === 'admitted' || a.status === 'approved').length, display: `${apps.filter(a => a.status === 'admitted' || a.status === 'approved').length}টি` },
          { label: 'অপেক্ষায়', value: apps.filter(a => a.status === 'pending' || a.status === 'interview_called').length, display: `${apps.filter(a => a.status === 'pending' || a.status === 'interview_called').length}টি` },
          { label: 'বাতিল', value: apps.filter(a => a.status === 'rejected').length, display: `${apps.filter(a => a.status === 'rejected').length}টি` },
        ];
      } catch { return [] as { label: string; value: number; display: string }[]; }
    })();

    const dayNames: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const routineTodayByClass = (() => {
      const by = new Map<string, number>();
      (classRoutines || []).filter(r => r && (!r.status || r.status === 'ACTIVE') && r.dayOfWeek === dayNames[today.getDay()])
        .forEach(r => by.set(r.classLevel, (by.get(r.classLevel) || 0) + 1));
      return [...by.entries()].map(([label, value]) => ({ label, value, display: `${value} ঘণ্টা` })).sort((a, b) => b.value - a.value);
    })();

    return {
      subjectAverages, classComparison, expenseCategories, incomeCategories,
      collectionByClass, duesByClass, leaveSummary, syllabusProgress, guardianSyllabus,
      examReadiness, incompleteInfo, chronicAll, noticeSummary, calendarUpcoming,
      admissionFunnelRows, routineTodayByClass,
    };
  }, [userRole, teacherClasses, classStudents, classSubjects, students, classes, subjects, exams, marks, examSubjectAssignments, transactions, allDuesSummary, staffLeaves, syllabusItems, guardianChildren, dailyStudentAttendance, notices, calendarEvents, classRoutines, myTeacherRecord, currentUser]);

  // -------------------------------------------------------------
  // Phase 4 additions: teacher class routine + native cashier fee entry
  // -------------------------------------------------------------
  // Routine data comes from the cloud-synced classRoutines in context
  // (services/academicScheduleService bridge → main_store). Each routine
  // item carries teacherId + teacherName per period, so the teacher's own
  // periods are matched by linked teacher record id first, then by name.
  const normalizeName = (s?: string | null) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

  // The linkage is deliberately ROLE-AGNOSTIC: any linked staff record
  // counts, whatever the person's login role is. A principal (or an
  // (myTeacherRecord now lives next to displayName, above — moved up
  // so the greeting/profile name can use the staff record first.)

  const myNameSet = useMemo(() => {
    return new Set(
      [myTeacherRecord?.name, myTeacherRecord?.nameBn, currentUser?.name, currentUser?.nameBn, authUser?.displayName]
        .map(n => normalizeName(n))
        .filter(Boolean)
    );
  }, [myTeacherRecord, currentUser, authUser]);

  // ---------------------------------------------------------------
  // Step 4 handlers: staff leave request + own profile edit.
  // Leave requests are ALWAYS PENDING (buildStaffLeaveRequest hard-codes
  // it) and follow the truthful-save pattern: success only after the
  // awaited cloud confirmation, otherwise an honest failure banner with
  // a retry that re-confirms the still-local records (no re-filing).
  // Staff self-attendance is deliberately NOT here (admin-only).
  // ---------------------------------------------------------------
  const myLeaveIdentity = myTeacherRecord?.id || currentUser?.id || '';
  const myLeaves = useMemo(
    () => (staffLeaves || []).filter((l) => l.teacherId === myLeaveIdentity),
    [staffLeaves, myLeaveIdentity]
  );

  // 7 Nov 2026 Job 7 (instant save): the request is filed locally at
  // once and the UI answers immediately — the cloud confirm runs in the
  // BACKGROUND and never blocks the button. The submit button shows
  // 'জমা হচ্ছে…' and stays disabled while the confirm is in flight, so
  // a double-tap cannot file the same request twice. On failure the
  // request stays local (never dropped), the banner shows the specific
  // reason with a retry, and the row gets the amber 'cloud-এ যায়নি'
  // badge. The instant response means 'saved on this device, syncing'
  // — never a false 'saved to cloud'.
  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (leaveSubmitting) return;
    const days = computeLeaveDays(leaveStart, leaveEnd);
    if (!days) {
      setLeaveFailure(isEn ? 'End date must not be before start date.' : 'শেষ তারিখ শুরুর তারিখের আগে হতে পারবে না।');
      return;
    }
    if (!myLeaveIdentity) {
      setLeaveFailure(isEn ? 'No staff record is linked to this account — please contact the office.' : 'এই অ্যাকাউন্টের সাথে কোনো স্টাফ রেকর্ড যুক্ত নেই — অফিসে যোগাযোগ করুন।');
      return;
    }
    setLeaveSubmitting(true);
    const record = buildStaffLeaveRequest(
      {
        teacherId: myLeaveIdentity,
        teacherName: myTeacherRecord?.nameBn || myTeacherRecord?.name || displayName,
        designation: myTeacherRecord?.designation || currentUser?.designation || '',
        leaveType,
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim(),
      },
      `leave_${Date.now()}`
    );
    const next = [record, ...staffLeaves];
    setStaffLeaves(next);
    setLeaveFailure(null);
    setLeaveSuccess(isEn ? 'Leave request saved on this device — syncing to cloud…' : 'ছুটির আবেদন এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…');
    void confirmLeavesCloudSync(next).then((result) => {
      setLeaveSubmitting(false);
      if (result.success) {
        setLeaveFailure(null);
        setLeaveSuccess(isEn ? 'Leave request submitted — pending approval.' : 'ছুটির আবেদন জমা হয়েছে — অনুমোদনের অপেক্ষায় আছে।');
        setLeaveReason('');
        setTimeout(() => setLeaveSuccess(null), 3500);
      } else {
        setLeaveSuccess(null);
        setLeaveFailure(confirmErrorMessage(result, LEAVE_CLOUD_FAILURE_MESSAGE));
      }
    }).catch((err) => {
      console.error('Background leave cloud confirm failed:', err);
      setLeaveSubmitting(false);
      setLeaveSuccess(null);
      setLeaveFailure(LEAVE_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-confirms the still-local request (no re-filing — never a
  // duplicate request).
  const retryLeaveCloudSync = async () => {
    if (leaveRetrying || leaveSubmitting) return;
    setLeaveRetrying(true);
    try {
      const result = await confirmLeavesCloudSync();
      if (result.success) {
        setLeaveFailure(null);
        setLeaveSuccess(isEn ? 'Leave request synced to cloud.' : 'ছুটির আবেদন cloud-এ পৌঁছেছে।');
        setTimeout(() => setLeaveSuccess(null), 3500);
      } else {
        setLeaveFailure(confirmErrorMessage(result, LEAVE_CLOUD_FAILURE_MESSAGE));
      }
    } finally {
      setLeaveRetrying(false);
    }
  };

  // Native leave page (principal/admin): decide pending requests here,
  // same decideStaffLeave + confirmLeavesCloudSync as desktop HR.
  const [decidingLeaveMobileId, setDecidingLeaveMobileId] = useState<string | null>(null);
  const [leaveDecisionFailure, setLeaveDecisionFailure] = useState<string | null>(null);
  const handleLeaveDecisionMobile = (id: string, decision: 'APPROVED' | 'REJECTED') => {
    const target = (staffLeaves || []).find(l => l.id === id);
    if (!target || target.status !== 'PENDING' || decidingLeaveMobileId === id) return;
    const next = decideStaffLeave(staffLeaves, id, decision, isEn ? 'Principal / Admin' : 'অধ্যক্ষ / প্রশাসন');
    setDecidingLeaveMobileId(id);
    setLeaveDecisionFailure(null);
    setStaffLeaves(next);
    void confirmLeavesCloudSync(next).then((result) => {
      setDecidingLeaveMobileId(cur => (cur === id ? null : cur));
      if (!result.success) {
        // Row stays decided locally with its amber badge; retry
        // re-confirms the same list, never a silent revert.
        setLeaveDecisionFailure(confirmErrorMessage(result, LEAVE_CLOUD_FAILURE_MESSAGE));
      }
    }).catch(() => {
      setDecidingLeaveMobileId(cur => (cur === id ? null : cur));
      setLeaveDecisionFailure(LEAVE_CLOUD_FAILURE_MESSAGE);
    });
  };


  // ---- Batch 2 native pages: finance / notices / staff ----
  const [selectedMobileNotice, setSelectedMobileNotice] = useState<any | null>(null);
  const [noticeFormOpen, setNoticeFormOpen] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticeUrgent, setNoticeUrgent] = useState(false);
  const [noticeSaving, setNoticeSaving] = useState(false);
  const [mobileNoticeFailure, setMobileNoticeFailure] = useState<string | null>(null);
  const sortedMobileNotices = useMemo(() => {
    const urgentRank = (n: any) => (n.priority === 'urgent' || n.category === 'urgent' || n.category === 'cancellation') ? 0 : n.isPinned ? 1 : 2;
    return [...(notices || [])]
      .filter(n => n && n.isActive !== false)
      .sort((a, b) => urgentRank(a) - urgentRank(b)
        || String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')));
  }, [notices]);
  const handleMobileNoticeSubmit = async () => {
    if (!noticeTitle.trim() || !noticeContent.trim() || noticeSaving) return;
    setNoticeSaving(true);
    setMobileNoticeFailure(null);
    const created = addNotice({
      title: noticeTitle.trim(),
      content: noticeContent.trim(),
      category: noticeUrgent ? 'urgent' : 'general',
      priority: noticeUrgent ? 'urgent' : 'normal',
      target: 'all',
      date: new Date().toISOString().split('T')[0],
      isPinned: noticeUrgent,
      isActive: true,
      showMarquee: true,
      showAlertBanner: noticeUrgent,
      authorName: authUser?.displayName || (isEn ? 'Principal Office' : 'অধ্যক্ষ কার্যালয়'),
      authorRole: isEn ? 'Principal / Admin' : 'অধ্যক্ষ / প্রশাসন',
    } as any);
    const nextNotices = [created, ...notices];
    const result = await confirmNoticesCloudSync(nextNotices);
    setNoticeSaving(false);
    if (result.success) {
      setNoticeTitle(''); setNoticeContent(''); setNoticeUrgent(false); setNoticeFormOpen(false);
      setSaveSuccessNotice(isEn ? 'Notice published.' : 'নোটিশ প্রকাশ হয়েছে।');
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      // Saved on device, queued — never a false published claim.
      setMobileNoticeFailure(confirmErrorMessage(result, isEn ? 'Notice saved on this device only — not yet in the cloud.' : 'নোটিশ এই ডিভাইসে সংরক্ষিত — cloud-এ যায়নি।'));
    }
  };
  const retryMobileNoticeSync = async () => {
    const result = await confirmNoticesCloudSync();
    if (result.success) {
      setMobileNoticeFailure(null);
      setNoticeTitle(''); setNoticeContent(''); setNoticeFormOpen(false);
    } else {
      setMobileNoticeFailure(confirmErrorMessage(result, isEn ? 'Notice still not in the cloud.' : 'নোটিশ এখনো cloud-এ যায়নি।'));
    }
  };

  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [expensePayee, setExpensePayee] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('MISC_EXPENSE');
  const [expenseSaving, setExpenseSaving] = useState(false);
  const [mobileExpenseFailure, setMobileExpenseFailure] = useState<string | null>(null);
  const MOBILE_EXPENSE_CATEGORIES = [
    { value: 'BOARDING_MESS', label: 'ছাত্রাবাস ও মেস খরচ' },
    { value: 'UTILITY_BILL', label: 'বিদ্যুৎ, গ্যাস ও পানির বিল' },
    { value: 'BOOKS_LIBRARY', label: 'কিতাব ও পাঠাগার' },
    { value: 'EXAM_EXPENSE', label: 'পরীক্ষার খরচ' },
    { value: 'OFFICE_STATIONERY', label: 'স্টেশনারি ও অফিস সরঞ্জাম' },
    { value: 'CONVEYANCE', label: 'যাতায়াত' },
    { value: 'INTERNET_COMM', label: 'ইন্টারনেট ও মোবাইল' },
    { value: 'MISC_EXPENSE', label: 'বিবিধ খরচ' },
    { value: 'OTHER_EXPENSE', label: 'অন্যান্য খরচ' },
  ];
  const handleMobileExpenseSubmit = async () => {
    const amount = Number(expenseAmount);
    if (!expensePayee.trim() || !amount || amount <= 0 || expenseSaving) return;
    setExpenseSaving(true);
    setMobileExpenseFailure(null);
    const cat = MOBILE_EXPENSE_CATEGORIES.find(c => c.value === expenseCategory);
    const newTx: Omit<FinanceTransaction, 'id' | 'createdAt'> = {
      voucherNo: generateVoucherNo('EXPENSE', transactions),
      type: 'EXPENSE',
      category: expenseCategory,
      categoryName: cat?.label || expenseCategory,
      fundType: 'GENERAL',
      amount,
      date: new Date().toISOString().split('T')[0],
      paymentMethod: 'CASH',
      payerOrPayee: expensePayee.trim(),
      description: `${cat?.label || expenseCategory} বাবদ লেনদেন`,
      collectedBy: authUser?.displayName || currentMember?.displayName || currentUser?.name || '',
      collectedByUid: authUser?.uid || currentUser?.id || '',
    } as any;
    const created = addTransaction(newTx);
    const result = await confirmFeeCloudSync([created, ...transactions], feeCloudFailureMessage(created.voucherNo));
    setExpenseSaving(false);
    if (result.success) {
      setExpensePayee(''); setExpenseAmount(''); setExpenseFormOpen(false);
      setSaveSuccessNotice(isEn ? `Expense saved. Voucher ${created.voucherNo}` : `খরচ সংরক্ষিত হয়েছে। ভাউচার ${created.voucherNo}`);
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } else {
      setMobileExpenseFailure(confirmErrorMessage(result, feeCloudFailureMessage(created.voucherNo)));
    }
  };
  const retryMobileExpenseSync = async () => {
    const result = await confirmFeeCloudSync();
    if (result.success) {
      setMobileExpenseFailure(null);
      setExpensePayee(''); setExpenseAmount(''); setExpenseFormOpen(false);
    } else {
      setMobileExpenseFailure(confirmErrorMessage(result, isEn ? 'Expense still not in the cloud.' : 'খরচ এখনো cloud-এ যায়নি।'));
    }
  };

  const [decidingMemberId, setDecidingMemberId] = useState<string | null>(null);
  const [memberDecisionFailure, setMemberDecisionFailure] = useState<string | null>(null);
  const handleMemberDecisionMobile = async (member: any, decision: 'APPROVED' | 'REJECTED') => {
    if (!member?.uid || decidingMemberId === member.uid) return;
    setDecidingMemberId(member.uid);
    setMemberDecisionFailure(null);
    try {
      if (decision === 'REJECTED') {
        const res = await rejectMember(member.uid);
        if (!res.success) { setMemberDecisionFailure(res.message || (isEn ? 'Could not reject.' : 'বাতিল করা যায়নি।')); return; }
        await refreshPendingMembers();
        setSaveSuccessNotice(isEn ? 'Application rejected.' : 'আবেদনটি বাতিল করা হয়েছে।');
        setTimeout(() => setSaveSuccessNotice(null), 3500);
        return;
      }
      const res = await approveMember(member.uid, member.roleId || 'role_teacher');
      if (!res.success) { setMemberDecisionFailure(res.message || (isEn ? 'Approval could not be saved.' : 'অনুমোদন সংরক্ষণ করা যায়নি।')); return; }
      // Same confirmed lists as desktop approval: append approved
      // records when absent, success only after cloud confirm.
      const nextTeachers = res.approvedTeacher && !teachers.some(t => t.id === res.approvedTeacher!.id)
        ? [...teachers, res.approvedTeacher] : teachers;
      const nextUsers = res.approvedUser && !users.some(u => u.id === res.approvedUser!.id)
        ? [...users, res.approvedUser] : users;
      if (nextTeachers !== teachers) setTeachers(nextTeachers);
      if (nextUsers !== users) setUsers(nextUsers);
      await refreshPendingMembers();
      const confirmResult = await confirmStaffCloudSync(nextTeachers, nextUsers);
      if (!confirmResult.success) {
        setMemberDecisionFailure(confirmErrorMessage(confirmResult, STAFF_CLOUD_FAILURE_MESSAGE));
        return;
      }
      setSaveSuccessNotice(isEn ? 'Approved and activated.' : 'অনুমোদন ও সক্রিয় করা হয়েছে।');
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    } catch {
      setMemberDecisionFailure(isEn ? 'Approval failed — please retry.' : 'অনুমোদনে সমস্যা হয়েছে — আবার চেষ্টা করুন।');
    } finally {
      setDecidingMemberId(cur => (cur === member.uid ? null : cur));
    }
  };

  const startProfileEdit = () => {
    if (!myTeacherRecord) return;
    setEditName(myTeacherRecord.name || '');
    setEditNameBn(myTeacherRecord.nameBn || '');
    setEditEmployeeCode(myTeacherRecord.employeeCode || '');
    setProfileFailure(null);
    setEditingProfile(true);
  };

  const handleSaveProfileEdit = async () => {
    if (!myTeacherRecord) return;
    const updated = sanitizeProfileEdit(myTeacherRecord, {
      name: editName,
      nameBn: editNameBn,
      employeeCode: editEmployeeCode,
    });
    const res = await updateTeacher(updated);
    // Phase 2: a validation error must not become a success message.
    if (res.error) {
      setProfileFailure(res.error);
      return;
    }
    const result = await confirmStaffCloudSync(res.nextTeachers, res.nextUsers);
    if (result.success) {
      setProfileFailure(null);
      setProfileSuccess(isEn ? 'Profile updated.' : 'প্রোফাইল আপডেট হয়েছে।');
      setEditingProfile(false);
      setTimeout(() => setProfileSuccess(null), 3500);
    } else {
      setProfileFailure(result.message || STAFF_CLOUD_FAILURE_MESSAGE);
    }
  };

  const retryProfileCloudSync = async () => {
    const result = await confirmStaffCloudSync();
    if (result.success) {
      setProfileFailure(null);
      setProfileSuccess(isEn ? 'Profile synced to cloud.' : 'প্রোফাইল cloud-এ পৌঁছেছে।');
      setTimeout(() => setProfileSuccess(null), 3500);
    } else {
      setProfileFailure(result.message || STAFF_CLOUD_FAILURE_MESSAGE);
    }
  };

  const activeRoutineItems = useMemo(() => {
    return (classRoutines || []).filter(r => !r.status || r.status === 'ACTIVE');
  }, [classRoutines]);

  const myRoutineItems = useMemo(() => {
    return activeRoutineItems.filter(r =>
      (myTeacherRecord?.id && r.teacherId === myTeacherRecord.id) ||
      (r.teacherName && myNameSet.has(normalizeName(r.teacherName)))
    );
  }, [activeRoutineItems, myTeacherRecord, myNameSet]);

  // Fallback: if no period in the whole week is linked to this teacher
  // (e.g. routines were entered by class only), show the routine of the
  // teacher's own assigned class(es) — still strictly their class data.
  const routineIsClassFallback = myRoutineItems.length === 0;

  const routineItems = useMemo(() => {
    if (!routineIsClassFallback) return myRoutineItems;
    const classNames = new Set<string>();
    teacherClasses.forEach(c => classNames.add(normalizeName(c)));
    classes.forEach(c => {
      if (teacherClasses.includes(c.name)) {
        if (c.nameBn) classNames.add(normalizeName(c.nameBn));
        if (c.displayName) classNames.add(normalizeName(c.displayName));
      }
    });
    return activeRoutineItems.filter(r => classNames.has(normalizeName(r.classLevel)));
  }, [routineIsClassFallback, myRoutineItems, activeRoutineItems, teacherClasses, classes]);

  const todayDayEn = useMemo<DayOfWeek>(() => {
    const names: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[new Date().getDay()];
  }, []);

  const [routineDay, setRoutineDay] = useState<DayOfWeek>(todayDayEn);

  const routineDayItems = useMemo(() => {
    return routineItems
      .filter(r => r.dayOfWeek === routineDay)
      .sort((a, b) => a.periodNumber - b.periodNumber);
  }, [routineItems, routineDay]);

  const todaysRoutineItems = useMemo(() => {
    return routineItems
      .filter(r => r.dayOfWeek === todayDayEn)
      .sort((a, b) => a.periodNumber - b.periodNumber);
  }, [routineItems, todayDayEn]);

  const routineSubjectName = (item: (typeof routineItems)[number]) => {
    if (item.subjectName) return item.subjectName;
    const sub = subjects.find(s => s.id === item.subjectId);
    return sub ? (sub.nameBn || sub.name) : item.subjectId;
  };

  // Fee entry is gated by the same permission helpers as the rest of the
  // app (accountant role gets finance./fees./payments. in hasPermission;
  // owner/admin/principal always pass inside hasPermission itself).
  const canCollectFees = useMemo(() => {
    try {
      if (typeof hasPermission !== 'function') return userRole === 'cashier';
      return !!(
        hasPermission('fees.create' as any) ||
        hasPermission('finance.create' as any) ||
        hasPermission('payments.create' as any)
      );
    } catch {
      return userRole === 'cashier';
    }
  }, [hasPermission, currentMember, currentUser, userRole]);

  const FEE_METHODS: { id: PaymentMethod; bn: string; en: string }[] = [
    { id: 'CASH', bn: 'নগদ টাকা', en: 'Cash' },
    { id: 'BKASH', bn: 'বিকাশ', en: 'bKash' },
    { id: 'NAGAD', bn: 'নগদ', en: 'Nagad' },
    { id: 'ROCKET', bn: 'রকেট', en: 'Rocket' },
    { id: 'BANK_TRANSFER', bn: 'ব্যাংক', en: 'Bank' }
  ];

  const [feeSearchQuery, setFeeSearchQuery] = useState('');
  const [feeStudentId, setFeeStudentId] = useState<string | null>(null);
  const [feeAmount, setFeeAmount] = useState('');
  // Double-submit guard (mirrors examFeeCollecting below): set before
  // addTransaction, cleared only after the cloud confirm settles.
  const [feeCollecting, setFeeCollecting] = useState(false);
  // Fee month for this collection: picked by the collector, defaulting
  // to the current LOCAL month (not UTC). Reset on each student pick.
  const [feeCollectMonth, setFeeCollectMonth] = useState<string>(() => localMonthStr());
  // Inline form error (e.g. amount <= 0) — shown above the collect button.
  const [feeFormError, setFeeFormError] = useState<string | null>(null);
  const [feeMethod, setFeeMethod] = useState<PaymentMethod>('CASH');
  const [feeRefNo, setFeeRefNo] = useState('');
  const [feeNote, setFeeNote] = useState('');
  const [lastReceipt, setLastReceipt] = useState<{ tx: FinanceTransaction; remainingDue: number; cloudConfirmed: boolean } | null>(null);

  // Phase 3: cashier fee-month view (same targetMonth mechanism as
  // the teacher dues page; the collect form itself still records the
  // current month's feeMonth, as before).
  const [cashierViewMonth, setCashierViewMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const viewFeeProfiles = useMemo(() => {
    const current = new Date().toISOString().slice(0, 7);
    if (cashierViewMonth === current) return allDuesSummary.profiles;
    const active = students.filter(s => s.status === 'Active' && !s.isFormer);
    return calculateClassDuesSummary(active, feeStructures, transactions, cashierViewMonth).profiles;
  }, [cashierViewMonth, allDuesSummary, students, feeStructures, transactions, feeTypes]);

  const feeSearchProfiles = useMemo(() => {
    const q = feeSearchQuery.toLowerCase().trim();
    const all = viewFeeProfiles;
    if (!q) return all;
    return all.filter(p => {
      const st = p.student;
      return (
        (st.name && st.name.toLowerCase().includes(q)) ||
        (st.nameBn && st.nameBn.includes(q)) ||
        (st.roll && String(st.roll).includes(q)) ||
        (st.rollNumber && String(st.rollNumber).includes(q)) ||
        (studentIdHistoryOf(st).some(id => id.toLowerCase().includes(q))) ||
        (st.guardianPhone && String(st.guardianPhone).includes(q)) ||
        (st.classLevel && st.classLevel.toLowerCase().includes(q))
      );
    });
  }, [viewFeeProfiles, feeSearchQuery]);

  const selectedFeeProfile = useMemo(() => {
    if (!feeStudentId) return null;
    return allDuesSummary.profiles.find(p => p.student.id === feeStudentId) || null;
  }, [allDuesSummary, feeStudentId]);
  const selectedFeeAging = selectedFeeProfile ? agingByStudent.get(selectedFeeProfile.student.id) : undefined;

  const handleSelectFeeStudent = (profile: StudentDueProfile) => {
    setFeeStudentId(profile.student.id);
    setFeeAmount(profile.dueThisMonth > 0 ? String(profile.dueThisMonth) : '');
    setFeeCollectMonth(localMonthStr());
    setFeeFormError(null);
    setFeeRefNo('');
    setFeeNote('');
    setLastReceipt(null);
  };

  const handleCollectFee = async () => {
    if (!canCollectFees || !selectedFeeProfile || typeof addTransaction !== 'function') return;
    if (feeCollecting) return;
    // Never collect a month that is already paid: dueThisMonth is the
    // current month's remaining due (this form only ever collects the
    // current month). A student with no monthly fee set (expected 0)
    // has no "already paid" state, so the guard does not block them.
    if (selectedFeeProfile.monthlyExpected > 0 && selectedFeeProfile.dueThisMonth <= 0) return;
    const st = selectedFeeProfile.student;
    const amount = Number(feeAmount) || 0;
    if (amount <= 0) {
      setFeeFormError(isEn ? 'Amount must be greater than 0.' : 'টাকার পরিমাণ ০-এর বেশি হতে হবে।');
      return;
    }
    setFeeCollecting(true);

    const feeMonth = feeCollectMonth; // YYYY-MM — same key the dues service uses
    const todayStr = new Date().toISOString().split('T')[0];
    const collector = authUser?.displayName || currentMember?.displayName || currentUser?.name || '';

    // Same transaction shape + same AppContext addTransaction path as the
    // desktop StudentFeeCollection — no separate data path.
    const newTx: Omit<FinanceTransaction, 'id' | 'createdAt'> = {
      voucherNo: generateVoucherNo('INCOME', transactions),
      type: 'INCOME',
      category: 'STUDENT_TUITION',
      categoryName: isEn ? 'Student Fees' : 'ছাত্র ফি ও বেতন',
      fundType: 'GENERAL',
      amount,
      date: todayStr,
      paymentMethod: feeMethod,
      referenceNo: feeRefNo.trim() || undefined,
      studentId: st.id,
      studentCode: st.studentId,
      studentName: st.name,
      studentNameBn: st.nameBn,
      classLevel: st.classLevel,
      feeMonth,
      feeBreakdown: [{ name: 'Monthly Tuition', nameBn: 'মাসিক বেতন', amount }],
      payerOrPayee: st.guardianName ? `${st.guardianName} (অভিভাবক)` : (st.nameBn || st.name || ''),
      contactNo: st.guardianPhone || '',
      description: feeNote.trim() || `${feeMonth} মাসের ফি পরিশোধ`,
      collectedBy: collector
    };

    const created = addTransaction(newTx);
    const remaining = calculateSingleStudentDue(st, feeStructures, [...transactions, created], undefined, feeTypes).dueThisMonth;
    // Truthful receipt (25 Oct 2026): the receipt is shown as fully saved
    // ONLY after the awaited cloud confirmation. On failure the receipt
    // still opens (the guardian needs the paper) but is marked local-only
    // with a retry action — never presented as deposited.
    try {
      const feeResult = await confirmFeeCloudSync([created, ...transactions], feeCloudFailureMessage(created.voucherNo));
      setLastReceipt({ tx: created, remainingDue: remaining, cloudConfirmed: feeResult.success });
      if (feeResult.success) {
        setFeeCloudFailure(null);
        setSaveSuccessNotice(isEn ? `✓ Receipt ${created.voucherNo} saved!` : `✓ রসিদ নং ${created.voucherNo} সংরক্ষিত হয়েছে!`);
        setTimeout(() => setSaveSuccessNotice(null), 3500);
      } else {
        setFeeCloudFailure(feeResult.message || feeCloudFailureMessage(created.voucherNo));
      }
    } finally {
      setFeeCollecting(false);
    }
  };

  // Retry re-confirms the still-local transactions (no re-collection).
  const retryFeeCloudSync = async () => {
    const result = await confirmFeeCloudSync();
    if (result.success && lastReceipt) {
      setLastReceipt({ ...lastReceipt, cloudConfirmed: true });
      setFeeCloudFailure(null);
      setSaveSuccessNotice(isEn ? `✓ Receipt ${lastReceipt.tx.voucherNo} saved!` : `✓ রসিদ নং ${lastReceipt.tx.voucherNo} সংরক্ষিত হয়েছে!`);
      setTimeout(() => setSaveSuccessNotice(null), 3500);
    }
  };

  // -------------------------------------------------------------
  // Shared chrome
  // -------------------------------------------------------------
  const brandCss = (
    <style>{`
      .brand-flat { background-color: var(--color-brand) !important; }
      .brand-soft { background-color: var(--color-brand-light) !important; color: var(--color-brand) !important; }
      .brand-text { color: var(--color-brand) !important; }
      .brand-bg { background-color: var(--color-brand) !important; }
      /* Scroll smoothness (16 Dec, Sagor video): the old staggered
         translateY entrance re-ran on every late-mounting section
         while scrolling — cards overlapped, text ghosted. Entrance
         is now one gentle opacity fade on the container only; no
         transform on cards, nothing animates during scroll. */
      @keyframes smFadeIn { from { opacity: 0; } to { opacity: 1; } }
      .anim-fade { animation: smFadeIn .25s ease-out; }
      @media (prefers-reduced-motion: reduce) { .anim-fade { animation: none; } }
      html { scroll-behavior: auto; -webkit-tap-highlight-color: transparent; }
    `}</style>
  );

  // Bottom nav — Tutor App pattern: white/95 blur bar, top border,
  // icon + label, active item in accent colour with a small dot below,
  // safe-area padding. The 5th tab is "More" (bottom sheet), not profile.
  const BottomNav = (
    <nav
      className={`${keyboardOpen ? 'hidden' : ''} fixed bottom-0 left-0 right-0 z-50 bg-[#fdfcfa]/95 dark:bg-[#111714]/95 backdrop-blur-md border-t border-[#e7e2d9] dark:border-white/[0.07]`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {brandCss}
      <div className="grid grid-cols-5 h-[68px]">
        {bottomNavItems.map(item => {
          const Icon = item.icon;
          const isActive =
            (item.id === 'home' && !activeSubModule && !showProfile && !showAllModules) ||
            (item.id === 'all_modules' && showAllModules) ||
            (item.id === 'more' && moreActive) ||
            (item.targetModule !== null && item.targetModule === activeSubModule);
          return (
            <button
              key={item.id}
              onClick={() => handleBottomNavClick(item)}
              aria-label={item.label}
              className="relative flex flex-col items-center justify-center gap-1 min-h-[56px] cursor-pointer"
            >
              {isActive && <span className="premium-nav-pill absolute top-1.5 h-8 w-14 rounded-full bg-[var(--color-brand-light)] dark:bg-white/10" />}
              <Icon
                size={22}
                strokeWidth={isActive ? 2.4 : 2}
                className={`relative ${isActive ? 'brand-text' : 'text-[#8a948e] dark:text-slate-500'}`}
              />
              <span className={`relative text-[11px] font-semibold leading-none ${isActive ? 'brand-text' : 'text-[#8a948e] dark:text-slate-500'}`}>
                {item.label}
              </span>
              
              {/* Teacher dues tab: real count of students with dues in
                  the teacher's class (Tutor's Fees badge equivalent). */}
              {item.id === 'action2' && userRole === 'teacher' && classDuesSummary.dueStudentsCount > 0 && (
                <span className="absolute top-1 right-1/2 translate-x-5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#dc2626] text-white text-[10px] font-bold flex items-center justify-center">
                  {classDuesSummary.dueStudentsCount > 99 ? '99+' : toBn(classDuesSummary.dueStudentsCount)}
                </span>
              )}
              {/* More dot: shown only when a More-sheet tile carries a
                  real badge (unread notices) and More is not active. */}
              {item.id === 'more' && !moreActive && notices.length > 0 && (
                <span className="absolute top-2 right-1/2 translate-x-6 w-2.5 h-2.5 rounded-full bg-[#dc2626]" />
              )}
              {/* Guardian dues dot: parent's ফি tab (action3) gets a red dot
                  when any of the child's fees are due — same dot as More. */}
              {item.id === 'action3' && userRole === 'parent' && guardianDuesTotal > 0 && (
                <span className="absolute top-2 right-1/2 translate-x-6 w-2.5 h-2.5 rounded-full bg-[#dc2626]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );

  // "More" bottom sheet — Tutor App pattern: translucent backdrop,
  // sheet slides up from the bottom, 2-column tile grid. Tiles only
  // open modules this role already uses (see moreItems).
  const MoreSheet = moreOpen && (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45"
      onClick={() => setMoreOpen(false)}
    >
      <div
        className="w-full max-h-[78vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#161d1a] border-t border-[#e7e2d9] dark:border-white/10 p-5"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="আরও"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-black">আরও</h2>
          <button
            onClick={() => setMoreOpen(false)}
            aria-label="বন্ধ করুন"
            className="w-11 h-11 rounded-xl bg-[#faf8f4] dark:bg-white/5 text-[#5b6478] dark:text-slate-300 flex items-center justify-center cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
          >
            <X size={18} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {moreItems.map(item => {
            const ItemIcon = item.icon;
            const isActive = item.id === 'leave' ? showLeave : item.id === 'all_modules' ? showAllModules : (item.moduleKey !== null ? item.moduleKey === activeSubModule : showProfile);
            return (
              <button
                key={item.id}
                onClick={() => {
                  setMoreOpen(false);
                  if (item.id === 'all_modules') {
                    window.scrollTo(0, 0);
                    setActiveSubModule(null);
                    setShowProfile(false);
                    setShowLeave(false);
                    setShowAllModules(true);
                  } else if (item.id === 'leave') {
                    window.scrollTo(0, 0);
                    setActiveSubModule(null);
                    setShowLeave(true);
                  } else if (item.moduleKey === null) {
                    window.scrollTo(0, 0);
                    setActiveSubModule(null);
                    setShowProfile(true);
                  } else {
                    handleOpenModule(item.moduleKey);
                  }
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex items-center gap-3 p-3.5 rounded-2xl min-h-[60px] text-left cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 ${
                  isActive
                    ? 'brand-soft'
                    : 'bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10'
                }`}
              >
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'brand-flat text-white'
                    : 'bg-white dark:bg-[#161d1a] brand-text border border-[#e7e2d9] dark:border-white/10'
                }`}>
                  <ItemIcon size={19} />
                </span>
                <span className={`text-[13.5px] font-semibold flex-1 ${isActive ? 'brand-text' : ''}`}>
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#dc2626] text-white text-[11px] font-bold flex items-center justify-center">
                    {item.badge > 99 ? '99+' : toBn(item.badge)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const successToast = saveSuccessNotice && (
    <div className="mx-4 mt-3 p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#065f46] dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
      <CheckCircle2 size={16} className="text-[#059669] shrink-0" />
      <span>{saveSuccessNotice}</span>
    </div>
  );

  // Truthful-save failure banner (25 Oct 2026): shown instead of the
  // success toast when the cloud confirmation fails. Local data is safe;
  // the retry button re-confirms it.
  const attendanceCloudFailureToast = attendanceCloudFailure && (
    <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
      <span>{attendanceCloudFailure}</span>
      <button type="button" onClick={retryAttendanceCloudSync} disabled={attendanceRetrying || attendanceSaving} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50">{attendanceRetrying ? (isEn ? 'Retrying…' : 'আবার চেষ্টা করা হচ্ছে…') : RETRY_LABEL}</button>
    </div>
  );

  const classSwitcher = teacherClasses.length > 1 && (
    <div className="flex flex-wrap gap-1.5">
      {teacherClasses.map(clsName => (
        <button
          key={clsName}
          onClick={() => setSelectedClass(clsName)}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer ${
            selectedClass === clsName
              ? 'brand-flat text-white'
              : 'bg-[#faf8f4] dark:bg-white/5 text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10'
          }`}
        >
          {clsName}
        </button>
      ))}
    </div>
  );

  // "সব মডিউল" directory (admin-tier: principal/super_admin/admin).
  // Every desktop module grouped like the desktop rail. Tapping a
  // tile calls handleOpenModule(tab) — passthrough renders it in
  // place, no redirect. staff_roles shares the staff directory tile.
  const ALL_MODULE_GROUPS: { title: string; icon: any; items: { tab: string; label: string; icon: any }[] }[] = [
    { title: 'ড্যাশবোর্ড', icon: Home, items: [
      { tab: 'dashboard', label: 'ড্যাশবোর্ড', icon: Home },
      { tab: 'principal_diary', label: 'অধ্যক্ষ ডায়েরি', icon: ClipboardList },
    ] },
    { title: 'শিক্ষার্থী ব্যবস্থাপনা', icon: Users, items: [
      { tab: 'students', label: 'ছাত্র তালিকা', icon: Users },
      { tab: 'student_profile', label: 'ছাত্র প্রোফাইল খুঁজুন', icon: Search },
      { tab: 'student_admission', label: 'নতুন ভর্তি', icon: GraduationCap },
      { tab: 'admission_applications', label: 'ভর্তি আবেদন', icon: FileText },
      { tab: 'class_wise_students', label: 'শ্রেণি ও শাখা', icon: LayoutGrid },
      { tab: 'guardian_info', label: 'অভিভাবকের তথ্য', icon: Phone },
      { tab: 'promotion', label: 'শ্রেণি উত্তরণ', icon: TrendingUp },
      { tab: 'student_tc', label: 'ছাড়পত্র (TC)', icon: FileText },
      { tab: 'former_students', label: 'সাবেক শিক্ষার্থী', icon: Users },
      { tab: 'student_reports', label: 'শিক্ষার্থী রিপোর্ট', icon: BarChart3 },
      { tab: 'student_id_cards', label: 'আইডি কার্ড', icon: CreditCard },
    ] },
    { title: 'একাডেমিক ব্যবস্থাপনা', icon: BookOpen, items: [
      { tab: 'subjects', label: 'বিষয়সমূহ', icon: BookOpen },
      { tab: 'class_section_setup', label: 'শ্রেণি ও শাখা সমন্বয়', icon: LayoutGrid },
      { tab: 'teacher_assignment', label: 'শিক্ষক ও বিষয় বণ্টন', icon: Users },
      { tab: 'class_routine', label: 'ক্লাস রুটিন', icon: CalendarDays },
      { tab: 'syllabus_planner', label: 'সিলেবাস ও পাঠ পরিকল্পনা', icon: ClipboardList },
      { tab: 'academic_calendar', label: 'একাডেমিক ক্যালেন্ডার', icon: Calendar },
      { tab: 'academic_reports', label: 'একাডেমিক রিপোর্ট', icon: BarChart3 },
    ] },
    { title: 'উপস্থিতি ব্যবস্থাপনা', icon: UserCheck, items: [
      { tab: 'attendance', label: 'উপস্থিতি', icon: CheckSquare },
      { tab: 'staff_attendance', label: 'স্টাফ হাজিরা', icon: UserCheck },
      { tab: 'absent_students', label: 'অনুপস্থিত তালিকা', icon: X },
      { tab: 'monthly_attendance_sheet', label: 'মাসিক হাজিরা শিট', icon: CalendarDays },
      { tab: 'sync_exam_attendance', label: 'পরীক্ষার মার্কশিটে সিঙ্ক', icon: Copy },
      { tab: 'attendance_reports', label: 'হাজিরা রিপোর্ট', icon: BarChart3 },
    ] },
    { title: 'হিসাব ও ফি ব্যবস্থাপনা', icon: Wallet, items: [
      { tab: 'finance', label: 'হিসাব ও ফি', icon: Wallet },
      { tab: 'fee_structure', label: 'ফি কাঠামো', icon: Receipt },
      { tab: 'finance_reports', label: 'আর্থিক রিপোর্ট', icon: FileSpreadsheet },
    ] },
    { title: 'পরীক্ষা ও ফলাফল', icon: Award, items: [
      { tab: 'results', label: 'ফলাফল ও মার্কশিট', icon: Award },
      { tab: 'exam_settings', label: 'পরীক্ষা ব্যবস্থাপনা', icon: Settings },
      { tab: 'marks', label: 'নম্বর এন্ট্রি', icon: PenTool },
      { tab: 'blank_marksheet', label: 'ব্ল্যাঙ্ক মার্কশিট', icon: FileText },
      { tab: 'tabulation_sheet', label: 'ট্যাবুলেশন শিট', icon: FileSpreadsheet },
      { tab: 'web_results', label: 'ওয়েব ফলাফল', icon: Globe },
      { tab: 'result_sms', label: 'ফলাফল SMS', icon: MessageCircle },
      { tab: 'exam_analytics', label: 'ফলাফল অ্যানালিটিক্স', icon: BarChart3 },
    ] },
    { title: 'শিক্ষক ও কর্মচারী', icon: Briefcase, items: [
      { tab: 'staff', label: 'শিক্ষক ও কর্মী ডিরেক্টরি', icon: Briefcase },
      { tab: 'staff_assignments', label: 'দায়িত্ব ও বিষয় বণ্টন', icon: ClipboardList },
      { tab: 'staff_payroll', label: 'বেতন ও পে-রোল', icon: DollarSign },
      { tab: 'staff_leaves', label: 'ছুটির রেকর্ড', icon: Clock },
      { tab: 'staff_id_cards', label: 'স্টাফ আইডি কার্ড', icon: CreditCard },
      { tab: 'staff_analytics', label: 'জনবল অ্যানালিটিক্স', icon: BarChart3 },
      { tab: 'teacher_evaluation', label: 'শিক্ষক মূল্যায়ন', icon: Award },
    ] },
    { title: 'নোটিশ ও রিপোর্ট', icon: Bell, items: [
      { tab: 'notice_board', label: 'নোটিশ বোর্ড', icon: Bell },
      { tab: 'admin_reports', label: 'প্রশাসনিক রিপোর্ট', icon: PieChart },
    ] },
    { title: 'সেটিংস ও সিস্টেম', icon: Settings, items: [
      { tab: 'settings', label: 'প্রতিষ্ঠান সেটিংস', icon: Settings },
      { tab: 'branding_settings', label: 'ব্র্যান্ডিং', icon: Palette },
      // Recycle bin / superadmin audit: App.tsx gate denies a pure
      // principal — hide instead of a trap tile that bounces home.
      ...(isAdmin || isSuperAdmin ? [{ tab: 'recycle_bin', label: 'রিসাইকেল বিন', icon: X }] : []),
      ...(isSuperAdmin ? [{ tab: 'superadmin_audit', label: 'সুপার অ্যাডমিন অডিট', icon: ShieldCheck }] : []),
      { tab: 'system_diagnostics', label: 'সিস্টেম ডায়াগনস্টিকস', icon: Search },
      { tab: 'user_settings', label: 'আমার সেটিংস', icon: SlidersHorizontal },
    ] },
    { title: 'ডাটা সুরক্ষা ও ব্যাকআপ', icon: ShieldCheck, items: [
      { tab: 'backup_recovery', label: 'ব্যাকআপ কেন্দ্র', icon: ShieldCheck },
    ] },
    { title: 'পোর্টাল ও সেবা', icon: Globe, items: [
      { tab: 'guardian_portal', label: 'পোর্টাল ও সেবা', icon: Globe },
      { tab: 'online_admissions', label: 'অনলাইন ভর্তি', icon: GraduationCap },
      { tab: 'public_web_results', label: 'পাবলিক ফলাফল', icon: Search },
      { tab: 'sms_gateway', label: 'SMS গেটওয়ে', icon: MessageCircle },
      { tab: 'boarding_mess', label: 'হোস্টেল/মেস', icon: MapPin },
      { tab: 'islamic_welfare', label: 'ইসলামিক কল্যাণ', icon: Sparkles },
    ] },
  ];

  // Header title for the open module: its own Bangla name (directory
  // label, else native-screen name), never the role title.
  const NATIVE_MODULE_LABELS: Record<string, string> = {
    mobile_students: 'ছাত্র তালিকা', cashier_collect: 'ফি আদায়', mobile_leaves: 'ছুটির আবেদন',
    mobile_finance: 'হিসাব ও ফি', mobile_dues: 'বকেয়া আদায়', mobile_notices: 'নোটিশ বোর্ড', mobile_staff: 'শিক্ষক ও কর্মী',
    teacher_attendance: 'হাজিরা', staff_attendance: 'স্টাফ হাজিরা',
    teacher_students_dues: 'বকেয়া', teacher_marks: 'নম্বর এন্ট্রি',
    teacher_notices: 'নোটিশ', teacher_report_attendance: 'হাজিরা রিপোর্ট',
    mobile_exams: 'পরীক্ষা ব্যবস্থাপনা', mobile_subjects: 'বিষয়সমূহ', mobile_routine: 'ক্লাস রুটিন',
    mobile_reports: 'রিপোর্ট', mobile_settings: 'প্রতিষ্ঠান সেটিংস', mobile_portals: 'পোর্টাল ও সেবা',
    mobile_admissions: 'ভর্তি আবেদন',
    mobile_admission_form: 'নতুন ভর্তি', mobile_teacher_form: 'নতুন শিক্ষক',
    mobile_absent: 'অনুপস্থিত তালিকা', mobile_guardians: 'অভিভাবকের তথ্য',
    mobile_former: 'সাবেক শিক্ষার্থী', mobile_class_students: 'শ্রেণি ও শাখা',
    mobile_profile_search: 'ছাত্র প্রোফাইল খুঁজুন', mobile_classes: 'শ্রেণি ও শাখা সমন্বয়',
    mobile_finance_reports: 'আর্থিক রিপোর্ট', mobile_results: 'ফলাফল ও মার্কশিট',
    mobile_calendar: 'একাডেমিক ক্যালেন্ডার',
    mobile_diary: 'অধ্যক্ষ ডায়েরি', mobile_tc: 'ছাড়পত্র (TC)',
    mobile_teacher_assignment: 'শিক্ষক ও বিষয় বণ্টন', mobile_staff_assignments: 'দায়িত্ব ও বিষয় বণ্টন',
    mobile_payroll: 'বেতন ও পে-রোল', mobile_fee_structure: 'ফি কাঠামো',
    mobile_my_settings: 'আমার সেটিংস', mobile_branding: 'ব্র্যান্ডিং',
    mobile_sms_gateway: 'SMS গেটওয়ে', mobile_result_sms: 'ফলাফল SMS',
    mobile_syllabus: 'সিলেবাস ও পাঠ পরিকল্পনা',
    mobile_promotion: 'শ্রেণি উত্তরণ', mobile_student_reports: 'শিক্ষার্থী রিপোর্ট',
    mobile_student_id_cards: 'আইডি কার্ড', mobile_staff_id_cards: 'স্টাফ আইডি কার্ড',
    mobile_monthly_attendance: 'মাসিক হাজিরা শিট', mobile_sync_exam_attendance: 'পরীক্ষার মার্কশিটে সিঙ্ক',
    mobile_attendance_reports: 'হাজিরা রিপোর্ট', mobile_blank_marksheet: 'ব্ল্যাঙ্ক মার্কশিট',
    mobile_tabulation: 'ট্যাবুলেশন শিট', mobile_web_results: 'ওয়েব ফলাফল',
    mobile_exam_analytics: 'ফলাফল অ্যানালিটিক্স', mobile_public_results: 'পাবলিক ফলাফল',
    mobile_staff_analytics: 'জনবল অ্যানালিটিক্স', mobile_recycle_bin: 'রিসাইকেল বিন',
    mobile_superadmin_audit: 'সুপার অ্যাডমিন অডিট', mobile_diagnostics: 'সিস্টেম ডায়াগনস্টিকস',
    mobile_backup: 'ব্যাকআপ কেন্দ্র', mobile_boarding: 'হোস্টেল/মেস', mobile_welfare: 'ইসলামিক কল্যাণ',
    mobile_teacher_evaluation: 'শিক্ষক মূল্যায়ন',
    teacher_report_result: 'ফলাফল রিপোর্ট', teacher_routine: 'রুটিন',
  };
  const activeModuleLabel = activeSubModule
    ? (ALL_MODULE_GROUPS.flatMap(g => g.items).find(i => i.tab === activeSubModule)?.label
      || NATIVE_MODULE_LABELS[activeSubModule]
      || moreItems.find(m => m.moduleKey === activeSubModule)?.label
      || roleTitleBengali[userRole])
    : roleTitleBengali[userRole];

  // -------------------------------------------------------------
  // SUB-MODULE SCREENS
  // -------------------------------------------------------------
  if (activeSubModule) {
    return (
      <div className={`min-h-screen ${premiumPageCls} flex flex-col pb-24`}>
        {/* Sticky header */}
        <header className={`sticky top-0 z-40 ${premiumHeaderCls} px-4 py-3 flex items-center justify-between`}>
          <button
            onClick={goHome}
            className="flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-slate-200 text-xs font-bold cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
          >
            <ArrowLeft size={15} />
            <span>হোম</span>
          </button>
          <div className="flex-1 min-w-0 flex flex-col items-center px-2">
            <span className="text-sm font-black text-[#14201d] dark:text-white truncate max-w-full">
              {activeModuleLabel}
            </span>
            <span className="text-[10px] text-[#8a93a8]">{schoolProfile.nameBn || schoolProfile.name}</span>
          </div>
          <SyncStatusDot />
          {/* Profile avatar — a real button: opens the profile screen
              (name, email, role + logout live there already). */}
          <button
            type="button"
            onClick={() => { setActiveSubModule(null); setShowAllModules(false); window.scrollTo(0, 0); setShowProfile(true); }}
            aria-label={isEn ? 'My profile' : 'আমার প্রোফাইল'}
            title={isEn ? 'My profile' : 'আমার প্রোফাইল'}
            className="w-11 h-11 rounded-2xl brand-flat text-white font-bold flex items-center justify-center text-sm cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 shrink-0"
          >
            {initialLetter}
          </button>
        </header>

        {successToast}
        {attendanceCloudFailureToast}
        <ConfirmDialog
          isOpen={!!pendingReject}
          onClose={() => setPendingReject(null)}
          onConfirm={() => {
            if (!pendingReject) return;
            const r = pendingReject;
            setPendingReject(null);
            if (r.kind === 'leave') handleLeaveDecisionMobile(r.id, 'REJECTED');
            else if (r.kind === 'member') void handleMemberDecisionMobile(r.member, 'REJECTED');
            else { updateAdmissionApplicationStatus(r.id, 'rejected'); setAdmissionsVersion(v => v + 1); }
          }}
          title={isEn ? 'Confirm rejection' : 'বাতিল নিশ্চিতকরণ'}
          message={isEn ? 'Are you sure you want to reject this?' : 'আপনি কি নিশ্চিত যে এটি বাতিল করতে চান?'}
          highlightText={pendingReject?.label}
          variant="danger"
          confirmLabel={isEn ? 'Reject' : 'বাতিল করুন'}
        />

        <main key={activeSubModule} className="flex-1 p-4 space-y-4">
          <ServerDataGate dataNameBn="মডিউল তথ্য" dataNameEn="Module data">

          {/* ============ TEACHER: DAILY ATTENDANCE ============ */}
          {activeSubModule === 'teacher_attendance' && (
            <div className="space-y-4">
              {/* Title + class switcher (LDSDM's own — teacher scoping) */}
              <div className={`${attCardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                      <CheckSquare size={17} />
                    </span>
                    <h2 className="text-sm font-bold">{isEn ? 'Daily attendance' : 'দৈনিক হাজিরা গ্রহণ'}</h2>
                  </div>
                  {selectedClass ? (
                    <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">
                      {selectedClass}
                    </span>
                  ) : null}
                </div>

                {classSwitcher}

                {/* No assigned class: honest empty state (never a wrong class's roster). */}
                {teacherClasses.length === 0 && (
                  <p className="text-[13px] font-semibold leading-relaxed text-[#dc2626] dark:text-rose-300">
                    {isEn
                      ? 'No class has been assigned to you yet — please contact the office.'
                      : 'আপনার জন্য এখনো কোনো ক্লাস নির্ধারণ করা হয়নি — অফিসে যোগাযোগ করুন।'}
                  </p>
                )}
              </div>

              {/* Tabs — Tutor pattern: page-bg bar, active tab = card + shadow + accent text */}
              <div className="flex gap-1 p-1 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setAttTab('rollcall')}
                  className={`flex-1 h-10 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer ${attTab === 'rollcall' ? 'bg-white dark:bg-[#161d1a] brand-text' : 'text-[#5b6478] dark:text-slate-400'}`}
                >
                  <Users size={15} /> {isEn ? 'Roll call' : 'রোল কল'}
                </button>
                <button
                  type="button"
                  onClick={() => setAttTab('sheet')}
                  className={`flex-1 h-10 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer ${attTab === 'sheet' ? 'bg-white dark:bg-[#161d1a] brand-text' : 'text-[#5b6478] dark:text-slate-400'}`}
                >
                  <CalendarDays size={15} /> {isEn ? 'Monthly sheet' : 'মাসিক শিট'}
                </button>
              </div>

              {attTab === 'rollcall' ? (
                <>
                  {/* Date card — Tutor pattern: nav row, hint, 5 counter chips */}
                  <div className={`${attCardCls} p-4 space-y-3`}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { const d = new Date(attendanceDate + 'T12:00:00'); d.setDate(d.getDate() - 1); setAttendanceDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }}
                        className="h-10 w-10 shrink-0 rounded-xl text-[14px] font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                      >
                        ‹
                      </button>
                      <input
                        type="date"
                        value={attendanceDate}
                        onChange={e => e.target.value && setAttendanceDate(e.target.value)}
                        className="h-10 px-3 rounded-xl text-[14px] font-semibold outline-none flex-1 min-w-0 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 dark:[color-scheme:dark]"
                      />
                      <button
                        type="button"
                        onClick={() => { const d = new Date(attendanceDate + 'T12:00:00'); d.setDate(d.getDate() + 1); setAttendanceDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }}
                        className="h-10 w-10 shrink-0 rounded-xl text-[14px] font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                      >
                        ›
                      </button>
                    </div>

                    {!attendanceDayOff && (
                      <>
                        <p className="text-[12px] text-[#8a93a8] dark:text-slate-500">
                          {isEn ? 'Tap a status button to mark attendance' : 'স্ট্যাটাস বাটনে চাপ দিয়ে হাজিরা চিহ্নিত করুন'}
                        </p>
                        <RosterSummaryChips stats={attendanceStats} isEn={isEn} />
                      </>
                    )}
                  </div>

                  {attendanceDayOff ? (
                    <div className="rounded-2xl p-5 space-y-3 bg-[#dbeafe] dark:bg-blue-500/10 border border-[#e7e2d9] dark:border-white/5">
                      <div className="flex items-center gap-2.5">
                        <CalendarDays size={18} className="shrink-0 text-[#3b82f6] dark:text-blue-300" />
                        <p className="font-bold text-[15px]">
                          {isEn ? 'Holiday' : 'আজ ছুটি'}{attendanceHoliday ? ` — ${attendanceHoliday.titleBn || attendanceHoliday.title}` : ''}
                        </p>
                      </div>
                      <p className="text-[13px] text-[#5b6478] dark:text-slate-400">
                        {isEn
                          ? `No attendance for ${selectedClass} today — the calendar marks it as a holiday.`
                          : `ক্যালেন্ডার অনুযায়ী আজ ${selectedClass}-এর ছুটির দিন, তাই হাজিরা নেওয়া যাবে না।`}
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Roster header — Tutor pattern: count chip + tint buttons */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-3 h-10 rounded-xl text-[13px] font-bold flex items-center gap-1.5 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10">
                          <Users size={15} className="brand-text" />
                          {toBn(selectedClassStudents.length)} {isEn ? 'students' : 'জন শিক্ষার্থী'}
                        </span>
                        <RosterQuickActions
                          disabled={selectedClassStudents.length === 0}
                          resetDisabled={attendanceStats.takenCount === 0}
                          isEn={isEn}
                          onMarkAllPresent={handleMarkAllPresent}
                          onMarkAllAbsent={handleMarkAllAbsent}
                          onReset={handleResetAttendance}
                        />
                      </div>

                      {/* Roll-call search — filters the displayed cards only (U1). */}
                      <div className="relative">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                        <input
                          type="text"
                          value={rosterSearch}
                          onChange={e => setRosterSearch(e.target.value)}
                          placeholder={isEn ? 'Search by name, roll or phone…' : 'নাম, রোল বা মোবাইল দিয়ে খুঁজুন...'}
                          className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                        />
                      </div>

                      {/* Roster cards — Tutor pattern: big Present button + 3 below */}
                      {visibleRosterStudents.length === 0 ? (
                        <div className={`${attCardCls} p-8 text-center space-y-2`}>
                          <Users size={32} className="mx-auto text-[#c3c9d9]" />
                          <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{rosterSearch.trim() ? (isEn ? 'No student matches your search.' : 'খুঁজে কোনো শিক্ষার্থী মেলেনি।') : `${selectedClass}-${isEn ? ' no students found.' : 'এ কোনো শিক্ষার্থী পাওয়া যায়নি।'}`}</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {visibleRosterStudents.map(st => {
                            const currentStatus: AttendanceStatus | undefined = studentAttendanceMap[st.id] as AttendanceStatus | undefined;
                            const displayName = st.nameBn || st.name || '';
                            const phone = String(st.guardianPhone || '').trim();
                            const roll = st.roll || st.rollNumber || '';
                            return (
                              <RosterCard
                                key={st.id}
                                id={st.id}
                                name={displayName}
                                subLine={<>{phone ? toBn(phone) : '—'}{roll ? ` • ${isEn ? 'Roll' : 'রোল'}: ${toBn(roll)}` : ''}</>}
                                status={currentStatus}
                                lateMinutes={lateMinutesMap[st.id]}
                                isEn={isEn}
                                unconfirmed={isRecordUnconfirmed('dailyStudentAttendance', `${attendanceDate}_${st.id}`)}
                                onSelect={status => handleSetStudentStatus(st.id, status)}
                                onLatePress={() => handleLatePress(st.id)}
                              />
                            );
                          })}
                        </div>
                      )}

                      {/* Save bar — KEPT (LDSDM's own flow: save defaults unmarked to PRESENT) */}
                      {selectedClassStudents.length > 0 && (
                        <div className="pt-1">
                          <button
                            onClick={handleSaveAttendance}
                            disabled={attendanceSaving}
                            className="flex-1 py-3.5 px-4 rounded-[20px] brand-flat text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer disabled:opacity-50"
                          >
                            <Save size={17} />
                            <span>{attendanceSaving ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Save attendance' : 'হাজিরা সংরক্ষণ করুন')}</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  {/* Print + month stepper — Tutor placement: print row, stepper centered */}
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        disabled={selectedClassStudents.length === 0}
                        className="flex-1 h-11 px-3 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 text-white whitespace-nowrap disabled:opacity-50 brand-flat cursor-pointer"
                      >
                        <Printer size={16} /> {isEn ? 'Print' : 'প্রিন্ট'}
                      </button>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => { const y = Number(sheetMonth.slice(0, 4)); const mi = Number(sheetMonth.slice(5, 7)) - 2; const d = new Date(y, mi, 1); setSheetMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }}
                        className="h-11 w-11 shrink-0 rounded-xl text-[14px] font-bold bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                      >
                        ‹
                      </button>
                      <input
                        type="month"
                        value={sheetMonth}
                        onChange={e => e.target.value && setSheetMonth(e.target.value)}
                        className="h-11 px-3 rounded-xl text-[14px] font-semibold outline-none min-w-0 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 dark:[color-scheme:dark]"
                      />
                      <button
                        type="button"
                        onClick={() => { const y = Number(sheetMonth.slice(0, 4)); const mi = Number(sheetMonth.slice(5, 7)); const d = new Date(y, mi, 1); setSheetMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }}
                        className="h-11 w-11 shrink-0 rounded-xl text-[14px] font-bold bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                      >
                        ›
                      </button>
                    </div>
                  </div>

                  {/* View toggle — Tutor pill */}
                  <div className="flex rounded-full p-1 gap-1 brand-soft">
                    {([
                      { key: 'cards' as const, label: isEn ? 'Cards' : 'কার্ড' },
                      { key: 'grid' as const, label: isEn ? 'Grid' : 'গ্রিড' },
                    ]).map(opt => {
                      const active = sheetView === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setSheetView(opt.key)}
                          className={`flex-1 text-[12px] px-2.5 py-1.5 rounded-full transition-colors cursor-pointer ${active ? 'bg-white dark:bg-[#161d1a] text-[#14201d] dark:text-white font-semibold' : 'bg-transparent text-[#8a93a8] dark:text-slate-500 font-medium'}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Sheet card — Tutor header + views */}
                  <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/5">
                    <div className="p-5 text-center border-b border-[#e7e2d9] dark:border-white/5">
                      <p className="text-[12px] font-semibold uppercase tracking-wide brand-text">
                        {isEn ? 'Monthly attendance sheet' : 'মাসিক হাজিরা শিট'}
                      </p>
                      <h2 className="text-[18px] font-bold mt-1">{selectedClass}</h2>
                      <p className="text-[12px] mt-0.5 text-[#5b6478] dark:text-slate-400">
                        {isEn
                          ? `${EN_MONTHS[Number(sheetMonth.slice(5, 7)) - 1] || ''} ${sheetMonth.slice(0, 4)}`
                          : bnMonthLabel(sheetMonth)}
                      </p>
                    </div>

                    {selectedClassStudents.length === 0 ? (
                      <p className="p-8 text-center text-[13px] text-[#5b6478] dark:text-slate-400">
                        {selectedClass}-{isEn ? ' no students found.' : 'এ কোনো শিক্ষার্থী পাওয়া যায়নি।'}
                      </p>
                    ) : sheetView === 'grid' ? (
                      <div className="mobile-responsive-table space-y-2">
                        <div className="flex items-center justify-between px-3 pt-2 print:hidden">
                          <span className="text-[11px] font-semibold text-[#5b6478] dark:text-slate-400">
                            {isEn ? 'Monthly attendance grid' : 'মাসিক হাজিরা গ্রিড টেবিল'}
                          </span>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-3 py-1.5 rounded-xl brand-flat text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
                            title={isEn ? 'Print table' : 'টেবিল প্রিন্ট করুন'}
                          >
                            <Printer size={13} />
                            <span>{isEn ? 'Print' : 'প্রিন্ট'}</span>
                          </button>
                        </div>
                        <div className="overflow-auto border-t border-[#e7e2d9] dark:border-white/5" style={{ maxHeight: 'min(70vh, 560px)', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
                          <table className="w-full text-[12px] border-collapse">
                          <thead>
                            <tr>
                              <th className="px-3 py-2.5 text-left font-bold sticky left-0 top-0 z-30 min-w-[140px] bg-[#faf8f4] dark:bg-[#161d1a]">
                                {isEn ? 'Name' : 'নাম'}
                              </th>
                              {sheetDays.map(d => {
                                const wd = new Date(Number(sheetMonth.slice(0, 4)), Number(sheetMonth.slice(5, 7)) - 1, d.day).getDay();
                                const isToday = d.dateStr === new Date().toISOString().split('T')[0];
                                return (
                                  <th
                                    key={d.dateStr}
                                    title={d.holiday || (d.isFriday ? (isEn ? 'Weekly holiday (Friday)' : 'সাপ্তাহিক ছুটি (শুক্রবার)') : d.dateStr)}
                                    className={`px-1 py-2 text-center font-bold sticky top-0 z-20 min-w-[36px] ${isToday ? 'brand-soft' : 'bg-[#faf8f4] dark:bg-[#161d1a] text-[#5b6478] dark:text-slate-400'}`}
                                  >
                                    <span className="block text-[12px]">{toBn(d.day)}</span>
                                    <span className="block text-[10px] font-semibold opacity-70">
                                      {(isEn ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['র', 'সো', 'ম', 'বু', 'বৃ', 'শু', 'শ'])[wd]}
                                    </span>
                                  </th>
                                );
                              })}
                              <th className="px-2 py-2.5 text-center font-bold sticky right-0 top-0 z-30 min-w-[76px] bg-[#faf8f4] dark:bg-[#161d1a] text-[#5b6478] dark:text-slate-400">
                                {isEn ? 'Present/Total' : 'উপস্থিত/মোট'}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedClassStudents.map(st => {
                              const recs = sheetByStudent.get(st.id);
                              const s = getStudentMonthlySummaryFromRecords(dailyStudentAttendance, st.id, Number(sheetMonth.slice(0, 4)), Number(sheetMonth.slice(5, 7)));
                              return (
                                <tr key={st.id} className="border-t border-[#e7e2d9] dark:border-white/5">
                                  <td className="px-3 py-2 font-semibold sticky left-0 z-10 max-w-[140px] truncate bg-white dark:bg-[#161d1a]">
                                    {st.nameBn || st.name}
                                  </td>
                                  {sheetDays.map(d => {
                                    const rec = recs?.get(d.dateStr);
                                    const sym = rec
                                      ? (rec.status === 'PRESENT' ? '✓' : rec.status === 'LATE' ? (isEn ? 'L' : 'দে') : rec.status === 'ABSENT' ? '✗' : (isEn ? 'LV' : 'ছ'))
                                      : (d.holiday ? (isEn ? 'H' : 'ছু') : d.isFriday ? (isEn ? 'F' : 'শু') : '–');
                                    const chipCls = rec
                                      ? (rec.status === 'PRESENT' ? 'bg-[#d1fae5] dark:bg-emerald-500/15 text-[#10b981] dark:text-emerald-300'
                                        : rec.status === 'LATE' ? 'bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300'
                                        : rec.status === 'ABSENT' ? 'bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300'
                                        : 'bg-[#dbeafe] dark:bg-blue-500/15 text-[#3b82f6] dark:text-blue-300')
                                      : (d.holiday ? 'bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300'
                                        : d.isFriday ? 'bg-[#faf8f4] dark:bg-white/5 text-[#8a93a8] dark:text-slate-500'
                                        : 'text-[#c3c9d9] dark:text-slate-600');
                                    return (
                                      <td key={d.dateStr} className="px-1 py-2 text-center">
                                        <span
                                          className={`inline-flex w-8 h-8 items-center justify-center rounded-lg text-[12px] font-bold ${chipCls}`}
                                          title={rec && rec.status === 'LATE' && rec.lateMinutes ? `${isEn ? 'Late' : 'দেরি'} ${toBn(rec.lateMinutes)} ${isEn ? 'min' : 'মিনিট'}` : (d.holiday || undefined)}
                                        >
                                          {sym}
                                        </span>
                                      </td>
                                    );
                                  })}
                                  <td className="px-2 py-2 text-center sticky right-0 z-10 bg-white dark:bg-[#161d1a]">
                                    <span className="block text-[12px] font-bold">{toBn(s.presentDays)}/{toBn(s.workingDays)}</span>
                                    <span className="block text-[10px] text-[#5b6478] dark:text-slate-400">{toBn(s.percentage)}%</span>
                                    {s.leaveDays > 0 && (
                                      <span className="block text-[10px] font-semibold text-[#3b82f6] dark:text-blue-300">
                                        {isEn ? 'Leave' : 'ছুটি'} {toBn(s.leaveDays)}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                      <div className="space-y-3 pb-3">
                        <div className="grid grid-cols-7 gap-1 px-3.5 pt-3">
                          {[6, 0, 1, 2, 3, 4, 5].map(i => (
                            <span key={i} className="text-center text-[11px] font-bold text-[#8a93a8] dark:text-slate-500">
                              {(isEn ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['র', 'সো', 'ম', 'বু', 'বৃ', 'শু', 'শ'])[i]}
                            </span>
                          ))}
                        </div>
                        {selectedClassStudents.map(st => {
                          const s = getStudentMonthlySummaryFromRecords(dailyStudentAttendance, st.id, Number(sheetMonth.slice(0, 4)), Number(sheetMonth.slice(5, 7)));
                          const recs = sheetByStudent.get(st.id);
                          const studentMonthRecs: DailyStudentAttendanceRecord[] = recs ? Array.from(recs.values()) : [];
                          const lateTotal = studentMonthRecs.reduce((sum, r) => sum + (r.status === 'LATE' ? (r.lateMinutes || 0) : 0), 0);
                          const displayName = st.nameBn || st.name || '';
                          const leadingBlanks = (new Date(Number(sheetMonth.slice(0, 4)), Number(sheetMonth.slice(5, 7)) - 1, 1).getDay() + 1) % 7;
                          return (
                            <div key={st.id} className="rounded-2xl p-3.5 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/5 mx-3">
                              <div className="flex items-center gap-3">
                                <span className="w-10 h-10 rounded-xl flex items-center justify-center text-[15px] font-bold shrink-0 brand-soft">
                                  {displayName.trim().charAt(0).toUpperCase()}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <p className="font-bold text-[14px] truncate">{displayName}</p>
                                  <p className="text-[12px] text-[#5b6478] dark:text-slate-400">
                                    {toBn(s.presentDays)}/{toBn(s.workingDays)} • {toBn(s.percentage)}%
                                    {s.leaveDays > 0 ? ` • ${isEn ? 'Leave' : 'ছুটি'} ${toBn(s.leaveDays)}` : ''}
                                    {lateTotal > 0 ? ` • ${isEn ? 'Total late' : 'মোট দেরি'} ${toBn(lateTotal)} ${isEn ? 'min' : 'মিনিট'}` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-1.5 mt-3 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-[#d1fae5] dark:bg-emerald-500/15 text-[#10b981] dark:text-emerald-300">
                                  ✓ {toBn(s.presentDays)}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300">
                                  {isEn ? 'L' : 'দে'} {toBn(s.lateDays)}
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300">
                                  ✗ {toBn(s.absentDays)}
                                </span>
                                {s.leaveDays > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-[#dbeafe] dark:bg-blue-500/15 text-[#3b82f6] dark:text-blue-300">
                                    {isEn ? 'Leave' : 'ছুটি'} {toBn(s.leaveDays)}
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-7 gap-1 mt-3">
                                {Array.from({ length: leadingBlanks }).map((_, i) => (
                                  <span key={`b${i}`} />
                                ))}
                                {sheetDays.map(d => {
                                  const rec = recs?.get(d.dateStr);
                                  const isToday = d.dateStr === new Date().toISOString().split('T')[0];
                                  const cellBg = rec
                                    ? (rec.status === 'PRESENT' ? 'bg-[#d1fae5] dark:bg-emerald-500/15'
                                      : rec.status === 'LATE' ? 'bg-[#fef3c7] dark:bg-amber-500/15'
                                      : rec.status === 'ABSENT' ? 'bg-[#fee2e2] dark:bg-rose-500/15'
                                      : 'bg-[#dbeafe] dark:bg-blue-500/15')
                                    : (d.holiday ? 'bg-[#fef3c7] dark:bg-amber-500/15' : '');
                                  const cellText = rec
                                    ? (rec.status === 'PRESENT' ? 'text-[#10b981] dark:text-emerald-300'
                                      : rec.status === 'LATE' ? 'text-[#d97706] dark:text-amber-300'
                                      : rec.status === 'ABSENT' ? 'text-[#dc2626] dark:text-rose-300'
                                      : 'text-[#3b82f6] dark:text-blue-300')
                                    : (d.holiday ? 'text-[#d97706] dark:text-amber-300' : d.isFriday ? 'text-[#8a93a8] dark:text-slate-500' : 'text-[#8a93a8] dark:text-slate-500');
                                  const sym = rec
                                    ? (rec.status === 'PRESENT' ? '✓' : rec.status === 'LATE' ? (isEn ? 'L' : 'দে') : rec.status === 'ABSENT' ? '✗' : (isEn ? 'LV' : 'ছ'))
                                    : (d.holiday ? (isEn ? 'H' : 'ছু') : d.isFriday ? (isEn ? 'F' : 'শু') : '');
                                  return (
                                    <div
                                      key={d.dateStr}
                                      className={`h-[38px] rounded-lg flex flex-col items-center justify-center ${cellBg} ${cellText} ${isToday ? 'border-[1.5px] border-[color:var(--color-brand)]' : 'border-[1.5px] border-transparent'}`}
                                      title={rec && rec.status === 'LATE' && rec.lateMinutes ? `${isEn ? 'Late' : 'দেরি'} ${toBn(rec.lateMinutes)} ${isEn ? 'min' : 'মিনিট'}` : (d.holiday || undefined)}
                                    >
                                      <span className="text-[12px] font-bold leading-none">{toBn(d.day)}</span>
                                      <span className="text-[10px] font-bold leading-none mt-0.5">{sym}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Legend — Tutor chip row, symbols matched to this sheet's cells */}
                  <div className="flex items-center gap-4 flex-wrap text-[12px] text-[#5b6478] dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#d1fae5] dark:bg-emerald-500/15 text-[#10b981] dark:text-emerald-300">✓</span>
                      {isEn ? 'Present' : 'উপস্থিত'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300">{isEn ? 'L' : 'দে'}</span>
                      {isEn ? 'Late' : 'দেরি'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300">✗</span>
                      {isEn ? 'Absent' : 'অনুপস্থিত'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#dbeafe] dark:bg-blue-500/15 text-[#3b82f6] dark:text-blue-300">{isEn ? 'LV' : 'ছ'}</span>
                      {isEn ? 'Leave' : 'ছুটি'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300">{isEn ? 'H' : 'ছু'}</span>
                      {isEn ? 'Calendar holiday' : 'ক্যালেন্ডার ছুটি'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md inline-flex items-center justify-center text-[11px] font-bold bg-[#faf8f4] dark:bg-white/5 text-[#8a93a8] dark:text-slate-500">{isEn ? 'F' : 'শু'}</span>
                      {isEn ? 'Weekly holiday' : 'সাপ্তাহিক ছুটি'}
                    </span>
                  </div>
                </div>
              )}

              {/* Late picker — Tutor's drum-wheel sheet (ModalShell pattern) */}
              {latePicker && (() => {
                const pickerStudent = selectedClassStudents.find(s => s.id === latePicker.studentId);
                return (
                  <LatePickerModal
                    personName={pickerStudent?.nameBn || pickerStudent?.name || ''}
                    personId={latePicker.studentId}
                    hours={latePicker.hours}
                    minutes={latePicker.minutes}
                    isEn={isEn}
                    onHours={v => setLatePicker(p => p ? { ...p, hours: v } : p)}
                    onMinutes={v => setLatePicker(p => p ? { ...p, minutes: v } : p)}
                    onCancel={() => setLatePicker(null)}
                    onConfirm={handleLateConfirm}
                  />
                );
              })()}
            </div>
          )}

          {/* ============ STAFF ATTENDANCE (U3, native) ============ */}
          {/* The mobile staff roll-call — same RosterCard as the student
              roll-call. Reached only from the principal-only "সব মডিউল"
              directory; the save re-checks the admin-only gate. */}
          {activeSubModule === 'staff_attendance' && (
            <div className="space-y-4">
              {/* Title */}
              <div className={`${attCardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-2xl bg-[#dbeafe] dark:bg-blue-500/15 text-[#3b82f6] dark:text-blue-300 flex items-center justify-center">
                      <UserCheck size={17} />
                    </span>
                    <h2 className="text-sm font-bold">{isEn ? 'Staff attendance' : 'স্টাফ হাজিরা'}</h2>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">
                    {toBn(teachers.length)} {isEn ? 'staff' : 'জন'}
                  </span>
                </div>
              </div>

              {/* Date card — same as the student roll-call */}
              <div className={`${attCardCls} p-4 space-y-3`}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { const d = new Date(attendanceDate + 'T12:00:00'); d.setDate(d.getDate() - 1); setAttendanceDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }}
                    className="h-10 w-10 shrink-0 rounded-xl text-[14px] font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                  >
                    ‹
                  </button>
                  <input
                    type="date"
                    value={attendanceDate}
                    onChange={e => e.target.value && setAttendanceDate(e.target.value)}
                    className="h-10 px-3 rounded-xl text-[14px] font-semibold outline-none flex-1 min-w-0 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={() => { const d = new Date(attendanceDate + 'T12:00:00'); d.setDate(d.getDate() + 1); setAttendanceDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }}
                    className="h-10 w-10 shrink-0 rounded-xl text-[14px] font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 cursor-pointer"
                  >
                    ›
                  </button>
                </div>

                {!staffDayOff && (
                  <>
                    <p className="text-[12px] text-[#8a93a8] dark:text-slate-500">
                      {isEn ? 'Tap a status button to mark attendance' : 'স্ট্যাটাস বাটনে চাপ দিয়ে হাজিরা চিহ্নিত করুন'}
                    </p>
                    <RosterSummaryChips stats={staffAttendanceStats} isEn={isEn} />
                  </>
                )}
              </div>

              {staffDayOff ? (
                <div className="rounded-2xl p-5 space-y-3 bg-[#dbeafe] dark:bg-blue-500/10 border border-[#e7e2d9] dark:border-white/5">
                  <div className="flex items-center gap-2.5">
                    <CalendarDays size={18} className="shrink-0 text-[#3b82f6] dark:text-blue-300" />
                    <p className="font-bold text-[15px]">
                      {isEn ? 'Holiday' : 'আজ ছুটি'}{staffHoliday ? ` — ${staffHoliday.titleBn || staffHoliday.title}` : ''}
                    </p>
                  </div>
                  <p className="text-[13px] text-[#5b6478] dark:text-slate-400">
                    {isEn
                      ? 'No attendance today — the calendar marks it as a holiday.'
                      : 'ক্যালেন্ডার অনুযায়ী আজ ছুটির দিন, তাই হাজিরা নেওয়া যাবে না।'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Roster header — count chip + quick actions */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 h-10 rounded-xl text-[13px] font-bold flex items-center gap-1.5 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10">
                      <Users size={15} className="brand-text" />
                      {toBn(teachers.length)} {isEn ? 'staff' : 'জন শিক্ষক ও কর্মী'}
                    </span>
                    <RosterQuickActions
                      disabled={teachers.length === 0}
                      resetDisabled={staffAttendanceStats.takenCount === 0}
                      isEn={isEn}
                      onMarkAllPresent={handleMarkAllStaffPresent}
                      onMarkAllAbsent={handleMarkAllStaffAbsent}
                      onReset={handleResetStaffAttendance}
                    />
                  </div>

                  {/* Roster cards */}
                  {teachers.length === 0 ? (
                    <div className={`${attCardCls} p-8 text-center space-y-2`}>
                      <Users size={32} className="mx-auto text-[#c3c9d9]" />
                      <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{isEn ? 'No staff members found.' : 'কোনো শিক্ষক/কর্মী পাওয়া যায়নি।'}</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {teachers.map(t => {
                        const current = staffAttendanceMap[t.id] || {};
                        return (
                          <div key={t.id} className="space-y-2">
                            <RosterCard
                              id={t.id}
                              name={t.nameBn || t.name}
                              subLine={<>{t.designation || 'শিক্ষক'}{t.phone ? ` • ${toBn(t.phone)}` : ''}</>}
                              status={current.status}
                              lateMinutes={staffLateMinutesMap[t.id]}
                              isEn={isEn}
                              unconfirmed={isRecordUnconfirmed('dailyStaffAttendance', `${attendanceDate}_${t.id}`)}
                              onSelect={status => handleSetStaffStatus(t.id, status)}
                              onLatePress={() => handleStaffLatePress(t.id)}
                            />
                            {/* In/Out — hub staff mode-এর মতো, কার্ডের নিচে ছোট করে */}
                            <div className="flex items-center gap-2 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/5 rounded-2xl px-3 py-2">
                              <label className="flex-1 min-w-0">
                                <span className="block text-[10px] font-bold text-[#8a93a8] dark:text-slate-500">{isEn ? 'In' : 'প্রবেশ'}</span>
                                <input
                                  type="text"
                                  value={current.inTime || '08:15 AM'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setStaffAttendanceMap(prev => ({
                                      ...prev,
                                      [t.id]: { ...prev[t.id], inTime: val }
                                    }));
                                  }}
                                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200"
                                />
                              </label>
                              <label className="flex-1 min-w-0">
                                <span className="block text-[10px] font-bold text-[#8a93a8] dark:text-slate-500">{isEn ? 'Out' : 'প্রস্থান'}</span>
                                <input
                                  type="text"
                                  value={current.outTime || '04:00 PM'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setStaffAttendanceMap(prev => ({
                                      ...prev,
                                      [t.id]: { ...prev[t.id], outTime: val }
                                    }));
                                  }}
                                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200"
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Save bar */}
                  {teachers.length > 0 && (
                    <div className="pt-1">
                      <button
                        onClick={handleSaveStaffAttendance}
                        disabled={staffSaving}
                        className="w-full py-3.5 px-4 rounded-[20px] brand-flat text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer disabled:opacity-50"
                      >
                        <Save size={17} />
                        <span>{staffSaving ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Save staff attendance' : 'স্টাফ হাজিরা সংরক্ষণ করুন')}</span>
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Staff late picker — the same drum modal as the student roll-call */}
              {staffLatePicker && (() => {
                const pickerStaff = teachers.find(x => x.id === staffLatePicker.staffId);
                return (
                  <LatePickerModal
                    personName={pickerStaff?.nameBn || pickerStaff?.name || ''}
                    personId={staffLatePicker.staffId}
                    hours={staffLatePicker.hours}
                    minutes={staffLatePicker.minutes}
                    isEn={isEn}
                    onHours={v => setStaffLatePicker(p => p ? { ...p, hours: v } : p)}
                    onMinutes={v => setStaffLatePicker(p => p ? { ...p, minutes: v } : p)}
                    onCancel={() => setStaffLatePicker(null)}
                    onConfirm={handleStaffLateConfirm}
                  />
                );
              })()}
            </div>
          )}
          {/* ============ TEACHER: STUDENTS & DUES ============ */}
          {activeSubModule === 'teacher_students_dues' && (
            <div className="space-y-4">
              <div className={`${cardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-2xl bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300 flex items-center justify-center">
                      <DollarSign size={17} />
                    </span>
                    <h2 className="text-sm font-bold">শ্রেণির বকেয়া খতিয়ান</h2>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">{selectedClass}</span>
                </div>

                {classSwitcher}

                <div className="grid grid-cols-2 gap-2">
                  <div className={`${softBg} p-3 rounded-2xl`}>
                    <span className="text-[11px] text-[#5b6478] dark:text-slate-400 font-medium block">মোট শিক্ষার্থী</span>
                    <span className="text-lg font-black">{toBn(viewDuesSummary.totalStudents)} জন</span>
                  </div>
                  <div className="bg-[#fee2e2] dark:bg-rose-500/10 p-3 rounded-2xl">
                    <span className="text-[11px] text-[#dc2626] font-medium block">মোট বকেয়া ফি</span>
                    <span className="text-lg font-black text-[#dc2626] dark:text-rose-300">৳{toBn(viewDuesSummary.totalDue.toLocaleString('en-IN'))}</span>
                  </div>
                  <div className={`${softBg} p-3 rounded-2xl`}>
                    <span className="text-[11px] text-[#5b6478] dark:text-slate-400 font-medium block">বকেয়া রয়েছে</span>
                    <span className="text-sm font-bold text-[#dc2626] dark:text-rose-300">{toBn(viewDuesSummary.dueStudentsCount)} জন</span>
                  </div>
                  <div className={`${softBg} p-3 rounded-2xl`}>
                    <span className="text-[11px] text-[#5b6478] dark:text-slate-400 font-medium block">পরিশোধিত</span>
                    <span className="text-sm font-bold text-[#059669] dark:text-emerald-300">{toBn(viewDuesSummary.paidStudentsCount)} জন</span>
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-1 rounded-[24px] bg-[#fee2e2] dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
                <span className="text-[11px] font-bold text-[#dc2626] dark:text-rose-300 block">মোট বকেয়া (সব মাস মিলিয়ে)</span>
                <span className="text-2xl font-black text-[#991b1b] dark:text-rose-200">৳{toBn(classDuesSummary.totalDue.toLocaleString('en-IN'))}</span>
                <p className="text-[11px] text-[#dc2626]/80 dark:text-rose-300/80 font-medium">
                  চলতি মাসের ফি ৳{toBn(classDuesSummary.currentMonthDue.toLocaleString('en-IN'))} • পুরনো বকেয়া ৳{toBn(teacherAging.totalAged.toLocaleString('en-IN'))} (১ মাস আগের ৳{toBn(teacherAging.oneMonthOld.toLocaleString('en-IN'))} • ২+ মাস আগের ৳{toBn(teacherAging.twoPlus.toLocaleString('en-IN'))})
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-[#5b6478] dark:text-slate-400 shrink-0">ফি মাস:</span>
                  <select
                    value={duesViewMonth}
                    onChange={e => setDuesViewMonth(e.target.value)}
                    className="flex-1 py-3 px-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] cursor-pointer"
                  >
                    {feeMonthOptions.map(m => (
                      <option key={m} value={m}>{bnMonthLabel(m)}{m === currentMonthStr ? ' (চলতি)' : ''}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleCopyAllNumbers(filteredDuesProfiles)}
                    className="px-3.5 py-3 rounded-2xl bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 text-xs font-bold cursor-pointer active:scale-95 shrink-0"
                  >
                    {copiedAllNumbers ? 'কপি হয়েছে ✓' : 'সব নম্বর কপি'}
                  </button>
                </div>
                {duesViewMonth !== currentMonthStr && (
                  <p className="text-[11px] text-[#8a93a8] font-medium px-1">
                    দেখছেন: {bnMonthLabel(duesViewMonth)} মাসের হিসাব — পুরনো মাসের ধার্য বর্তমান ক্লাস-ফি দিয়ে হিসাব করা হয়েছে।
                  </p>
                )}
                <div className="relative">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                  <input
                    type="text"
                    value={duesSearchQuery}
                    onChange={e => setDuesSearchQuery(e.target.value)}
                    placeholder="রোল, নাম বা মোবাইল দিয়ে খুঁজুন..."
                    className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>
                <SegmentedControl
                  ariaLabel={isEn ? 'Dues filter' : 'বকেয়া ফিল্টার'}
                  value={duesFilterMode}
                  onChange={id => setDuesFilterMode(id as 'ALL' | 'DUE_ONLY' | 'PAID_ONLY')}
                  options={[
                    { id: 'ALL', label: 'সবাই', badge: toBn(viewDuesSummary.totalStudents) },
                    { id: 'DUE_ONLY', label: 'শুধু বকেয়া', badge: toBn(viewDuesSummary.dueStudentsCount) },
                    { id: 'PAID_ONLY', label: 'পরিশোধিত', badge: toBn(viewDuesSummary.paidStudentsCount) },
                  ]}
                />
              </div>

              <div className="space-y-2.5">
                {filteredDuesProfiles.length === 0 ? (
                  <div className={`${cardCls} p-8 text-center space-y-2`}>
                    <CheckCircle2 size={32} className="mx-auto text-[#10b981]" />
                    {duesFilterMode === 'DUE_ONLY' ? (
                      <>
                        <p className="text-sm font-black text-[#059669] dark:text-emerald-300">সব ফি আদায় হয়েছে!</p>
                        <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">এই তালিকায় কারো বকেয়া নেই।</p>
                      </>
                    ) : (
                      <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি।</p>
                    )}
                  </div>
                ) : (
                  filteredDuesProfiles.map(p => {
                    const st = p.student;
                    const hasDue = p.dueThisMonth > 0;
                    const phone = st.guardianPhone;
                    const wa = hasDue ? whatsappLink(p) : null;
                    const aging = agingByStudent.get(st.id);
                    const agedTotal = aging?.totalAged || 0;
                    const agedWa = agedTotal > 0 ? agedWhatsappLink(st, agedTotal) : null;
                    return (
                      <div key={st.id} className={`${cardCls} p-4 flex flex-col gap-3`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                              {(st.nameBn || st.name || 'শ').charAt(0)}
                            </span>
                            <div>
                              <h3 className="text-[13px] font-bold leading-tight">{st.nameBn || st.name}</h3>
                              <p className="text-[11px] text-[#8a93a8]">রোল: {toBn(st.roll || st.rollNumber || '—')} • পিতা: {st.fatherNameBn || st.fatherName || '—'}</p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[10px] font-black text-[#8a93a8]">মোট বকেয়া</p>
                            <p className={`text-[20px] font-black tabular-nums leading-tight ${agedTotal > 0 ? 'text-[#dc2626] dark:text-rose-300' : 'text-[#059669] dark:text-emerald-300'}`}>৳{toBn(agedTotal.toLocaleString('en-IN'))}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-2xl brand-soft px-3 py-2.5">
                            <span className="block text-[10px] font-black opacity-75">মাসিক ফি</span>
                            <span className="text-[16px] font-black tabular-nums">৳{toBn(p.monthlyExpected.toLocaleString('en-IN'))}</span>
                          </div>
                          <div className={`rounded-2xl ${softBg} px-3 py-2.5 text-right text-[11px] font-semibold text-[#8a93a8]`}>
                            <p>পরিশোধিত: <span className="font-black tabular-nums text-[#059669] dark:text-emerald-300">৳{toBn(p.paidThisMonth.toLocaleString('en-IN'))}</span></p>
                            <p className="mt-0.5">চলতি মাসের বকেয়া: <span className="font-bold tabular-nums">৳{toBn(p.dueThisMonth.toLocaleString('en-IN'))}</span></p>
                          </div>
                        </div>
                        {agedTotal > 0 && aging && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1.5" aria-label="বকেয়া মাস">
                              {aging.byMonth.map(m => (
                                <span key={m.month} className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-black">{dueMonthChipLabel(m.month)}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-0.5">
                          <div className="flex items-center gap-1.5 text-xs text-[#5b6478] dark:text-slate-300 min-w-0">
                            <Phone size={13} className="brand-text shrink-0" />
                            <span className="font-semibold text-[11px] truncate">{phone ? toBn(phone) : 'ফোন নম্বর নেই'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {phone && (
                              <a href={`tel:${phone}`} className="px-2.5 py-1.5 rounded-xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[11px] font-bold flex items-center gap-1">
                                <Phone size={11} /> কল
                              </a>
                            )}
                            {hasDue && wa && (
                              <a href={wa} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-xl bg-[#10b981] text-white text-[11px] font-bold flex items-center gap-1">
                                <MessageCircle size={11} /> WhatsApp
                              </a>
                            )}
                            {agedWa && (
                              <a href={agedWa} target="_blank" rel="noreferrer" className="px-2.5 py-1.5 rounded-xl bg-[#f59e0b] text-white text-[11px] font-bold flex items-center gap-1">
                                <MessageCircle size={11} /> পুরনো WhatsApp
                              </a>
                            )}
                            {hasDue && (
                              <button
                                type="button"
                                onClick={() => handleCopySms(p)}
                                className="px-2.5 py-1.5 rounded-xl brand-soft text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                {copiedStudentId === st.id ? (<><Check size={11} /> কপি হয়েছে</>) : (<><Copy size={11} /> তাগাদা</>)}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ============ TEACHER: MARKS ENTRY ============ */}
          {activeSubModule === 'teacher_marks' && (
            <div className="space-y-4">
              {(!canEnterMarks || isMarkEntryClosedByAdmin) && (
                <div className="p-4 rounded-[24px] bg-[#fef3c7] dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 flex items-start gap-3">
                  <span className="w-9 h-9 rounded-2xl bg-[#f59e0b] text-white flex items-center justify-center shrink-0">
                    <Lock size={16} />
                  </span>
                  <div className="flex-1">
                    <h3 className="text-[13px] font-bold text-[#92400e] dark:text-amber-200">{!canEnterMarks ? (isEn ? 'Marks entry is closed' : 'নম্বর এন্ট্রি বর্তমানে বন্ধ আছে') : (isEn ? 'Marks entry is closed' : 'মার্ক এন্ট্রি এখন বন্ধ আছে')}</h3>
                    <p className="text-[11px] text-[#92400e]/80 dark:text-amber-200/70 mt-0.5 leading-relaxed">
                      {!canEnterMarks
                        ? (isEn
                          ? 'The admin has not enabled marks entry for your role right now. You can only view the entered marks below.'
                          : 'এডমিন এখন আপনার রোলের জন্য নম্বর এন্ট্রির অনুমতি চালু রাখেননি। নিচে শুধু আগের দেওয়া নম্বর দেখতে পারবেন। এন্ট্রি চালু করতে প্রিন্সিপাল/এডমিনের সাথে যোগাযোগ করুন।')
                        : (isEn
                          ? 'The admin has closed marks entry for this exam. You can only view the entered marks and result below — entry will work again when the admin opens it.'
                          : 'এডমিন এই পরীক্ষার জন্য মার্ক এন্ট্রি বন্ধ রেখেছেন। নিচে শুধু আগের দেওয়া নম্বর ও ফলাফল দেখতে পারবেন — এডমিন খুলে দিলে আবার এন্ট্রি করা যাবে।')}
                    </p>
                    {canEnterMarks && isMarkEntryClosedByAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenModule('teacher_report_result')}
                        className="mt-2 px-3 py-1.5 rounded-xl bg-[#f59e0b] text-white text-[11px] font-bold active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                      >
                        {isEn ? 'View result report' : 'ফলাফল রিপোর্ট দেখুন'}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {isMarkEntryAdmin && !isMarkEntryAllowedForExam(selectedExamForMarks, markEntryEnabled) && (
                <p className="p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 text-xs font-bold">
                  {isEn ? 'Entry open (admin) — closed for principal/teachers.' : 'এন্ট্রি খোলা (admin) · অধ্যক্ষ/শিক্ষকদের জন্য বন্ধ।'}
                </p>
              )}
              <div className={`${cardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-2xl brand-soft flex items-center justify-center">
                      <PenTool size={17} />
                    </span>
                    <h2 className="text-sm font-bold">{canEnterMarksForExam ? (isEn ? 'Marks Entry' : 'নম্বর এন্ট্রি') : (isEn ? 'View Marks' : 'নম্বর দেখুন')}</h2>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">{selectedClass}</span>
                </div>

                {classSwitcher}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1">পরীক্ষা</label>
                    <select
                      value={selectedExamId}
                      onChange={e => setSelectedExamId(e.target.value)}
                      className={`w-full ${softBg} border border-[#e7e2d9] dark:border-white/10 rounded-2xl px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] dark:[color-scheme:dark]`}
                    >
                      {exams.map(e => (
                        <option key={e.id} value={e.id}>{e.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1">বিষয়</label>
                    <select
                      value={selectedSubjectId}
                      onChange={e => setSelectedSubjectId(e.target.value)}
                      className={`w-full ${softBg} border border-[#e7e2d9] dark:border-white/10 rounded-2xl px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] dark:[color-scheme:dark]`}
                    >
                      {classSubjects.map(s => (
                        <option key={s.id} value={s.id}>{s.nameBn || s.name}{isMySubject(s) ? ' (নিজের বিষয়)' : ''}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* ============ TEACHER: EXAM-FEE COLLECTION ============ */}
              {/* Pending exam fee for the selected exam, collected here in
                  the number-entry/exam area (not in More). One source of
                  truth: a transaction carrying examId marks the fee paid. */}
              {examFeeVisible && selectedExamForFee && (
                <div className={`${cardCls} p-4 space-y-3`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-9 h-9 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Wallet size={17} />
                      </span>
                      <div>
                        <h2 className="text-sm font-bold">পরীক্ষার ফি আদায়</h2>
                        <p className="text-[11px] text-[#8a93a8]">{selectedExamForFee.nameBn || selectedExamForFee.name} • {selectedClass} • জনপ্রতি ৳{toBn(examFeeAmount.toLocaleString('en-IN'))}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[13px] font-black">আদায় ৳{toBn((examFeePaidCount * examFeeAmount).toLocaleString('en-IN'))} / মোট ৳{toBn((examFeeAmount * examFeeRows.length).toLocaleString('en-IN'))}</p>
                      <p className="text-[11px] font-bold text-[#92400e] dark:text-amber-200">বাকি {toBn(examFeeRows.length - examFeePaidCount)} জন</p>
                    </div>
                  </div>

                  {examFeeFailure && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                      <span>{examFeeFailure}</span>
                      <button type="button" onClick={retryExamFeeCloudSync} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">{RETRY_LABEL}</button>
                    </div>
                  )}

                  {examFeeRows.length === 0 ? (
                    <p className="text-xs text-[#8a93a8] px-1">এই শ্রেণিতে সক্রিয় শিক্ষার্থী নেই।</p>
                  ) : (
                    <div className="space-y-2">
                      {examFeeRows.map(st => {
                        const paid = examFeePaidKeys.has(examFeePaidKey(selectedExamForFee.id, st.id));
                        const collecting = !!examFeeCollecting[st.id];
                        return (
                          <div key={st.id} className="p-3 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 overflow-hidden">
                              <span className="w-9 h-9 rounded-full brand-flat text-white font-bold flex items-center justify-center text-xs shrink-0">
                                {(st.nameBn || st.name || 'শ').charAt(0)}
                              </span>
                              <div className="overflow-hidden">
                                <h3 className="text-[13px] font-bold truncate">{st.nameBn || st.name}</h3>
                                <span className="text-[11px] text-[#8a93a8]">রোল {toBn(st.roll || st.rollNumber || '—')}</span>
                              </div>
                            </div>
                            {paid ? (
                              <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-full bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300">
                                <CheckCircle2 size={13} /> আদায় হয়েছে
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={collecting}
                                onClick={() => handleCollectExamFee(st)}
                                className="shrink-0 px-3.5 py-2 rounded-xl bg-[#059669] text-white text-xs font-bold disabled:opacity-50 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                              >
                                {collecting ? 'আদায় হচ্ছে…' : `আদায় ৳${toBn(examFeeAmount.toLocaleString('en-IN'))}`}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-[#8a93a8] px-1">নগদে আদায় হবে; রসিদ নম্বর স্বয়ংক্রিয়ভাবে তৈরি হবে। আদায় হওয়া ফি এখানে ও হিসাবের খাতায় একই রেকর্ড থেকে দেখাবে।</p>
                </div>
              )}

              {!examFeeVisible && selectedExamForFee && selectedClass && selectedExamForFee.status !== 'ARCHIVED' && examFeeAmount === 0 && (
                <p className="text-xs text-[#8a93a8] px-1">এই পরীক্ষায় ফি ধার্য নেই</p>
              )}
              <div className="space-y-2.5">
                {marksDraftRestored && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
                    আগের অসমাপ্ত এন্ট্রির খসড়া ফিরিয়ে আনা হয়েছে — যাচাই করে সংরক্ষণ করুন।
                  </div>
                )}
                <input
                  type="search"
                  value={marksSearch}
                  onChange={e => setMarksSearch(e.target.value)}
                  placeholder="রোল বা নাম দিয়ে খুঁজুন"
                  className="w-full h-11 px-4 bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                />
                {(() => {
                  const entered = selectedClassStudents.filter(st => marksAbsentMap[st.id]
                    || marksIndex.has(st.id)).length;
                  const total = selectedClassStudents.length;
                  return total > 0 ? (
                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-[#8a93a8] px-1 mb-1">
                        <span>নম্বর ওঠা {toBn(entered)}/{toBn(total)} জন</span>
                        <span>{toBn(Math.round((entered / total) * 100))}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#eee9df] dark:bg-white/10 overflow-hidden">
                        <div className="h-full brand-flat rounded-full transition-[width] duration-300" style={{ width: `${Math.round((entered / total) * 100)}%` }} />
                      </div>
                    </div>
                  ) : null;
                })()}
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-[#5b6478] dark:text-slate-400">শিক্ষার্থী ({toBn(selectedClassStudents.length)} জন)</span>
                  <span className="text-[11px] text-[#8a93a8]">
                    পূর্ণমান: {toBn(selectedFullMarks)}
                    {selectedComponentSpecs.length > 0 && ` (${selectedComponentSpecs.map(x => `${x.label} ${toBn(x.full)}`).join(' + ')})`}
                    {' · '}সংরক্ষণ বাকি: {toBn(selectedClassStudents.filter(st => {
                      const existing = marksIndex.get(st.id);
                      if (selectedComponentSpecs.length > 0) {
                        const vals = componentInputMap[st.id] || {};
                        const comp = componentTotal(vals, selectedComponentSpecs);
                        if (comp.untouched) return false;
                        return !existing || existing.obtained !== comp.total
                          || String(existing.obtainedCQ ?? '') !== (vals.cq ?? '')
                          || String(existing.obtainedMCQ ?? '') !== (vals.mcq ?? '')
                          || String(existing.obtainedPractical ?? '') !== (vals.practical ?? '');
                      }
                      const val = marksInputMap[st.id];
                      return val !== undefined && val !== '' && (!existing || existing.obtained !== Number(val));
                    }).length)} জন
                  </span>
                </div>

                {sortStudentsByStudentId(selectedClassStudents) /* Sagor 21 Dec: ID order; search + next/auto-advance follow render order */
                  .filter(st => matchesMarksSearch(st, marksSearch))
                  .map(st => {
                  const currentVal = marksInputMap[st.id] ?? '';
                  const numVal = Number(currentVal);
                  const existingMark = marksIndex.get(st.id);
                  const compVals = componentInputMap[st.id] || {};
                  const comp = selectedComponentSpecs.length > 0 ? componentTotal(compVals, selectedComponentSpecs) : null;
                  const grade = marksAbsentMap[st.id] ? '—' : comp
                    ? (comp.untouched ? '—' : calculateSubjectGrade(comp.total, selectedFullMarks, undefined, false, selectedPassMarks))
                    : currentVal !== ''
                      ? calculateSubjectGrade(numVal, selectedFullMarks, undefined, false, selectedPassMarks)
                      : '—';
                  return (
                    <div key={st.id} className={`${cardCls} p-3.5 flex items-center justify-between gap-3 ${marksAbsentMap[st.id] ? 'opacity-70' : ''}`}>
                      <div className="flex items-center gap-3 overflow-hidden">
                        <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                          {(st.nameBn || st.name || 'শ').charAt(0)}
                        </span>
                        <div className="overflow-hidden">
                          <h3 className="text-[13px] font-bold truncate">{st.nameBn || st.name}</h3>
                          <span className="text-[11px] text-[#8a93a8]">
                            রোল {toBn(st.roll || st.rollNumber || '—')} • গ্রেড: <strong className={grade === 'F' ? 'text-[#dc2626]' : 'text-[#059669]'}>{grade}</strong>
                          </span>
                          {canEnterMarksForExam && (
                            <button type="button" onClick={() => {
                              marksDirtyRef.current = true;
                              const next = !marksAbsentMap[st.id];
                              setMarksAbsentMap(prev => ({ ...prev, [st.id]: next }));
                              if (next) {
                                setMarksInputMap(prev => ({ ...prev, [st.id]: '' }));
                                setComponentInputMap(prev => ({ ...prev, [st.id]: {} }));
                              }
                            }} className={`ml-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${marksAbsentMap[st.id] ? 'bg-[#fee2e2] text-[#dc2626]' : 'bg-[#f1ede4] dark:bg-white/10 text-[#8a93a8]'}`}>
                              {marksAbsentMap[st.id] ? 'অনুপস্থিত ✓' : 'অনুপস্থিত করুন'}
                            </button>
                          )}
                          {existingMark && isRecordUnconfirmed('marks', existingMark.id) && <UnconfirmedBadge isBn={!isEn} />}
                        </div>
                      </div>
                      {canEnterMarksForExam && selectedComponentSpecs.length > 0 ? (
                        <div className="flex items-end gap-1.5 shrink-0">
                          {selectedComponentSpecs.map(spec => (
                            <label key={spec.key} className="block">
                              <span className="block text-[10px] font-bold text-[#8a93a8] text-center mb-0.5">{spec.label} {toBn(spec.full)}</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                data-marks-input="1"
                                value={compVals[spec.key] ?? ''}
                                disabled={!!marksAbsentMap[st.id]}
                                onChange={e => {
                                  marksDirtyRef.current = true;
                                  const v = normalizeMarkInput(e.target.value);
                                  setComponentInputMap(prev => ({ ...prev, [st.id]: { ...(prev[st.id] || {}), [spec.key]: v } }));
                                  if (shouldAutoAdvance(v, spec.full)) {
                                    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-marks-input="1"]:not(:disabled)'));
                                    const idx = inputs.indexOf(e.target);
                                    inputs[idx + 1]?.focus();
                                  }
                                }}
                                placeholder="০"
                                className="w-16 h-11 px-1 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-center text-sm font-black focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                              />
                            </label>
                          ))}
                          <span className="w-12 h-11 rounded-2xl brand-soft flex items-center justify-center text-sm font-black" title="মোট">
                            {comp && !comp.untouched ? toBn(comp.total) : '—'}
                          </span>
                        </div>
                      ) : canEnterMarksForExam ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          data-marks-input="1"
                          value={currentVal}
                          disabled={!!marksAbsentMap[st.id]}
                          onChange={e => {
                            marksDirtyRef.current = true;
                            const v = normalizeMarkInput(e.target.value);
                            setMarksInputMap(prev => ({ ...prev, [st.id]: v }));
                            if (shouldAutoAdvance(v, selectedFullMarks)) {
                              const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-marks-input="1"]:not(:disabled)'));
                              const idx = inputs.indexOf(e.target);
                              inputs[idx + 1]?.focus();
                            }
                          }}
                          placeholder="০"
                          className="w-20 h-11 px-2 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-center text-sm font-black focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-11 px-2 bg-[#faf8f4] dark:bg-white/5 border border-dashed border-[#e7e2d9] dark:border-white/10 rounded-2xl text-center text-sm font-black text-[#5b6478] dark:text-slate-300 shrink-0 flex items-center justify-center">
                          {comp && !comp.untouched ? toBn(comp.total) : currentVal !== '' ? toBn(currentVal) : '—'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Truthful-save failure banner (Step 2): marks stay local until a retry confirms the cloud write. */}
              {marksCloudFailure && (
                <div className="mx-1 mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                  <span>{marksCloudFailure}</span>
                  <button type="button" onClick={retryMarksCloudSync} disabled={marksRetrying || marksSaving} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50">{marksRetrying ? (isEn ? 'Retrying…' : 'আবার চেষ্টা করা হচ্ছে…') : RETRY_LABEL}</button>
                </div>
              )}

              {/* Closed-exam save attempt (Job 7): the save was refused, not
                  silently dropped — no retry here, retry cannot reopen an
                  exam the admin closed. */}
              {marksClosedNotice && (
                <div className="mx-1 mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
                  <span>{marksClosedNotice}</span>
                </div>
              )}

              {/* Rejected rows (out-of-range, over-full, finalized/locked):
                  skipped, not saved — the valid rows still saved. */}
              {marksRejectedNotice && (
                <div className="mx-1 mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
                  <span>{marksRejectedNotice}</span>
                </div>
              )}

              {saveSuccessNotice && (
                <div data-marks-save-result="1" className="mx-1 mt-3 p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#065f46] dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#059669] shrink-0" />
                  <span>{saveSuccessNotice}</span>
                </div>
              )}

              {canEnterMarksForExam && selectedClassStudents.length > 0 && (
                <div data-marks-save-row="1" className="pt-1 pb-14 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-marks-input="1"]'));
                      const idx = inputs.indexOf(document.activeElement as HTMLInputElement);
                      const next = inputs[idx + 1] || inputs.find(i => i.value === '') || inputs[0];
                      next?.focus();
                      next?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }}
                    className="px-5 py-3.5 rounded-[20px] bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 font-bold text-sm active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer shrink-0"
                  >
                    পরের
                  </button>
                  <button
                    onClick={handleSaveMarks}
                    disabled={marksSaving}
                    className="w-full py-3.5 px-4 rounded-[20px] brand-flat text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer disabled:opacity-50"
                  >
                    <Save size={17} />
                    <span>{marksSaving ? 'সংরক্ষণ হচ্ছে…' : 'নম্বর সংরক্ষণ করুন'}</span>
                  </button>
                </div>
              )}

            </div>
          )}

          {/* ============ TEACHER: MONTHLY ATTENDANCE REPORT ============ */}
          {activeSubModule === 'teacher_report_attendance' && (
            <div className="space-y-4">
              <div className={`${cardCls} p-5 space-y-3`}>
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                    <BarChart3 size={18} />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold">{isEn ? 'Attendance Report — This Month' : 'হাজিরা রিপোর্ট — এই মাস'}</h2>
                    <p className="text-[11px] text-[#8a93a8]">{selectedClass}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className={`${softBg} p-3 rounded-2xl`}>
                    <span className="text-[11px] font-semibold text-[#5b6478] dark:text-slate-400 block">{isEn ? 'School days' : 'কর্মদিবস'}</span>
                    <span className="text-lg font-black">{toBn(monthlyAttendance.schoolDays)}</span>
                  </div>
                  <div className="bg-[#d1fae5] dark:bg-emerald-500/10 p-3 rounded-2xl">
                    <span className="text-[11px] font-semibold text-[#059669] block">{isEn ? 'Avg. attendance' : 'গড় উপস্থিতি'}</span>
                    <span className="text-lg font-black text-[#059669] dark:text-emerald-300">{toBn(monthlyAttendance.rate)}%</span>
                  </div>
                  <div className={`${softBg} p-3 rounded-2xl`}>
                    <span className="text-[11px] font-semibold text-[#5b6478] dark:text-slate-400 block">{isEn ? 'Records' : 'মোট রেকর্ড'}</span>
                    <span className="text-lg font-black">{toBn(monthlyAttendance.totalRecords)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {selectedClassStudents.map(st => {
                  const rec = monthlyAttendance.perStudent.get(st.id);
                  const pct = rec && rec.total > 0 ? Math.round(((rec.present + rec.late) / rec.total) * 100) : null;
                  return (
                    <div key={st.id} className={`${cardCls} p-4 flex items-center justify-between gap-3`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-[15px] shrink-0">
                          {(st.nameBn || st.name || 'শ').charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-[13px] font-bold truncate">{st.nameBn || st.name}</h3>
                          <p className="text-[11px] text-[#8a93a8]">
                            {rec
                              ? `${isEn ? 'Present' : 'উপস্থিত'} ${toBn(rec.present + rec.late)} • ${isEn ? 'Absent' : 'অনুপস্থিত'} ${toBn(rec.absent)} • ${isEn ? 'Leave' : 'ছুটি'} ${toBn(rec.leave)}`
                              : (isEn ? 'No record this month' : 'এই মাসে রেকর্ড নেই')}
                          </p>
                        </div>
                      </div>
                      {pct !== null && (
                        <span className={`text-xs font-black px-2.5 py-1.5 rounded-xl shrink-0 ${pct >= 85 ? 'bg-[#d1fae5] text-[#065f46] dark:bg-emerald-500/15 dark:text-emerald-300' : pct >= 60 ? 'bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300' : 'bg-[#fee2e2] text-[#991b1b] dark:bg-rose-500/15 dark:text-rose-300'}`}>
                          {toBn(pct)}%
                        </span>
                      )}
                    </div>
                  );
                })}
                {selectedClassStudents.length === 0 && (
                  <div className={`${cardCls} p-8 text-center`}>
                    <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{selectedClass}-এ কোনো শিক্ষার্থী পাওয়া যায়নি।</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============ TEACHER: CLASS RESULT REPORT ============ */}
          {activeSubModule === 'teacher_report_result' && (
            <div className="space-y-4">
              {classResultReport ? (
                <>
                  <div className={`${cardCls} p-5 space-y-3`}>
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 h-10 rounded-2xl brand-soft flex items-center justify-center">
                        <Award size={18} />
                      </span>
                      <div>
                        <h2 className="text-sm font-bold">{classResultReport.exam.name}</h2>
                        <p className="text-[11px] text-[#8a93a8]">{selectedClass}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className={`${softBg} p-2.5 rounded-2xl`}>
                        <span className="text-[10px] font-semibold text-[#5b6478] dark:text-slate-400 block">{isEn ? 'Appeared' : 'অংশগ্রহণ'}</span>
                        <span className="text-base font-black">{toBn(classResultReport.appeared)}</span>
                      </div>
                      <div className="bg-[#d1fae5] dark:bg-emerald-500/10 p-2.5 rounded-2xl">
                        <span className="text-[10px] font-semibold text-[#059669] block">{isEn ? 'Passed' : 'পাস'}</span>
                        <span className="text-base font-black text-[#059669] dark:text-emerald-300">{toBn(classResultReport.passed)}</span>
                      </div>
                      <div className="bg-[#fee2e2] dark:bg-rose-500/10 p-2.5 rounded-2xl">
                        <span className="text-[10px] font-semibold text-[#dc2626] block">{isEn ? 'Failed' : 'ফেল'}</span>
                        <span className="text-base font-black text-[#dc2626] dark:text-rose-300">{toBn(classResultReport.failed)}</span>
                      </div>
                      <div className="bg-[#fef3c7] dark:bg-amber-500/10 p-2.5 rounded-2xl">
                        <span className="text-[10px] font-semibold text-[#d97706] block">{isEn ? 'Avg GPA' : 'গড় GPA'}</span>
                        <span className="text-base font-black text-[#d97706] dark:text-amber-300">{toBn(classResultReport.avgGpa.toFixed(2))}</span>
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
                        <span className="text-[#5b6478] dark:text-slate-400">{isEn ? 'Pass rate' : 'পাসের হার'}</span>
                        <span>{toBn(classResultReport.passRate)}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${classResultReport.passRate}%` }} />
                      </div>
                      {classResultReport.absent > 0 && (
                        <p className="text-[11px] font-bold text-[#8a93a8] mt-1.5">{isEn ? `${classResultReport.absent} did not sit/absent 4+ — excluded from pass rate` : `পরীক্ষা দেয়নি/বেশি অনুপস্থিত ${toBn(classResultReport.absent)} জন — পাসের হারে ধরা হয়নি`}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {classResultReport.rows.map((r, idx) => (
                      <div key={r.student.id} className={`${cardCls} p-4 flex items-center justify-between gap-3`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 text-center text-sm font-black text-[#8a93a8] shrink-0">{toBn(idx + 1)}</span>
                          <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-[15px] shrink-0">
                            {(r.student.nameBn || r.student.name || 'শ').charAt(0)}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-[13px] font-bold truncate">{r.student.nameBn || r.student.name}</h3>
                            <p className="text-[11px] text-[#8a93a8]">
                              {r.has ? `${isEn ? 'Total' : 'মোট নম্বর'}: ${toBn(r.totalMarks)}` : r.absent ? (isEn ? (r.sat ? 'Absent 4+' : 'Did not sit') : (r.sat ? 'বেশি অনুপস্থিত' : 'পরীক্ষা দেয়নি')) : (isEn ? 'No marks yet' : 'নম্বর ওঠেনি')}
                            </p>
                          </div>
                        </div>
                        {r.has && (
                          <div className="text-right shrink-0">
                            <span className={`text-xs font-black px-2.5 py-1.5 rounded-xl ${r.isFail ? 'bg-[#fee2e2] text-[#991b1b] dark:bg-rose-500/15 dark:text-rose-300' : 'bg-[#d1fae5] text-[#065f46] dark:bg-emerald-500/15 dark:text-emerald-300'}`}>
                              GPA {toBn(r.gpa.toFixed(2))}
                            </span>
                            <p className="text-[10px] text-[#8a93a8] mt-1 font-semibold">{isEn ? 'Grade' : 'গ্রেড'}: {r.grade}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className={`${cardCls} p-8 text-center space-y-2`}>
                  <Award size={32} className="mx-auto text-[#c3c9d9]" />
                  <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{isEn ? 'No exam found yet.' : 'এখনো কোনো পরীক্ষা তৈরি হয়নি।'}</p>
                </div>
              )}
            </div>
          )}

          {/* ============ NOTICES ============ */}
          {activeSubModule === 'teacher_notices' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Bell size={17} className="brand-text" />
                <h2 className="text-sm font-bold">মাদরাসা নোটিশ ও সার্কুলার</h2>
              </div>
              {notices.length === 0 ? (
                <div className={`${cardCls} p-8 text-center space-y-2`}>
                  <Bell size={32} className="mx-auto text-[#c3c9d9]" />
                  <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">কোনো সক্রিয় নোটিশ নেই।</p>
                </div>
              ) : (
                notices.map(notice => (
                  <div key={notice.id} className={`${cardCls} p-4 space-y-2`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] px-2 py-1 rounded-full bg-[#fef3c7] dark:bg-amber-500/15 text-[#92400e] dark:text-amber-300 font-bold">
                        {notice.category || 'সাধারণ নোটিশ'}
                      </span>
                      <span className="text-[11px] text-[#8a93a8]">{toBn(notice.publishDate || (notice as any).date || '')}</span>
                    </div>
                    <h3 className="text-[13px] font-bold">{notice.title}</h3>
                    <p className="text-xs text-[#5b6478] dark:text-slate-300 leading-relaxed whitespace-pre-wrap">{notice.content}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ============ TEACHER: MY CLASS ROUTINE ============ */}
          {activeSubModule === 'teacher_routine' && (
            <div className="space-y-4">
              <div className={`${cardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-2xl brand-soft flex items-center justify-center">
                      <CalendarDays size={17} />
                    </span>
                    <h2 className="text-sm font-bold">{isEn ? 'My Routine' : 'আমার রুটিন'}</h2>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">
                    {isEn ? 'Weekly' : 'সাপ্তাহিক'}
                  </span>
                </div>
                {routineIsClassFallback && (
                  <p className="text-[11px] text-[#5b6478] dark:text-slate-400 leading-relaxed">
                    {isEn
                      ? 'No period is assigned to you by name yet — showing the routine of your class(es).'
                      : 'আপনার নামে এখনো সরাসরি কোনো ঘণ্টা বরাদ্দ নেই — আপনার ক্লাসের রুটিন দেখানো হচ্ছে।'}
                  </p>
                )}

                {/* Weekday selector — today highlighted */}
                <div className="grid grid-cols-7 gap-1.5">
                  {DAYS_OF_WEEK.map(d => {
                    const isToday = d.en === todayDayEn;
                    const isSelected = d.en === routineDay;
                    return (
                      <button
                        key={d.en}
                        onClick={() => setRoutineDay(d.en)}
                        className={`px-3 py-2 rounded-full text-xs font-bold transition-[transform,background-color,border-color,color,opacity] duration-150 w-full cursor-pointer ${
                          isSelected
                            ? 'brand-flat text-white'
                            : 'bg-[#faf8f4] dark:bg-white/5 text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10'
                        }`}
                      >
                        {isEn ? d.en.slice(0, 3) : d.shortBn}
                        {isToday && <span className={`ml-1 ${isSelected ? 'text-white' : 'brand-text'}`}>• {isEn ? 'Today' : 'আজ'}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-[#5b6478] dark:text-slate-400">
                    {(() => { const d = DAYS_OF_WEEK.find(x => x.en === routineDay); return isEn ? routineDay : (d ? d.bn : routineDay); })()}
                    {routineDay === todayDayEn && <span className="brand-text"> • {isEn ? 'Today' : 'আজ'}</span>}
                  </span>
                  <span className="text-[11px] text-[#8a93a8]">{toBn(routineDayItems.length)} {isEn ? 'periods' : 'টি ঘণ্টা'}</span>
                </div>

                {routineItems.length === 0 ? (
                  <div className={`${cardCls} p-8 text-center space-y-2`}>
                    <CalendarDays size={32} className="mx-auto text-[#c3c9d9]" />
                    <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">
                      {isEn ? 'No class routine has been created yet. Ask the office to publish the routine.' : 'এখনো কোনো ক্লাস রুটিন তৈরি হয়নি। রুটিন প্রকাশ করতে অফিসে জানান।'}
                    </p>
                  </div>
                ) : routineDayItems.length === 0 ? (
                  <div className={`${cardCls} p-8 text-center space-y-2`}>
                    <CalendarDays size={32} className="mx-auto text-[#c3c9d9]" />
                    <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">
                      {isEn ? 'No class for you on this day.' : 'এই দিনে আপনার কোনো ক্লাস নেই।'}
                    </p>
                  </div>
                ) : (
                  routineDayItems.map(item => (
                    <div key={item.id} className={`${cardCls} p-4 flex gap-3.5`}>
                      <div className="flex flex-col items-center shrink-0 w-[74px]">
                        <span className="text-[11px] font-black brand-soft px-2 py-1 rounded-lg text-center leading-tight">
                          {item.periodName || `${toBn(item.periodNumber)}`}
                        </span>
                        <span className="text-[10px] font-semibold text-[#8a93a8] mt-1.5 text-center leading-tight flex items-center gap-0.5">
                          <Clock size={10} className="shrink-0" />
                          {toBn(item.startTime)}
                        </span>
                        <span className="text-[10px] text-[#8a93a8] text-center leading-tight">{toBn(item.endTime)}</span>
                      </div>
                      <div className="w-px bg-[#e7e2d9] dark:bg-white/5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[13px] font-bold leading-snug">{routineSubjectName(item)}</h3>
                        <p className="text-[11px] text-[#5b6478] dark:text-slate-400 mt-0.5">
                          {item.classLevel}{item.sectionName ? ` • ${isEn ? 'Section' : 'শাখা'}: ${item.sectionName}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {item.roomNumber && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#5b6478] dark:text-slate-300 flex items-center gap-1">
                              <MapPin size={9} /> {isEn ? 'Room' : 'কক্ষ'} {toBn(item.roomNumber)}
                            </span>
                          )}
                          {routineIsClassFallback && item.teacherName && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#5b6478] dark:text-slate-300">
                              {item.teacherName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ============ CASHIER: NATIVE FEE COLLECTION ============ */}
          {activeSubModule === 'cashier_collect' && (
            <div className="space-y-4">
              {!canCollectFees && (
                <div className="p-4 rounded-[24px] bg-[#fef3c7] dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 flex items-start gap-3">
                  <span className="w-9 h-9 rounded-2xl bg-[#f59e0b] text-white flex items-center justify-center shrink-0">
                    <Lock size={16} />
                  </span>
                  <div>
                    <h3 className="text-[13px] font-bold text-[#92400e] dark:text-amber-200">{isEn ? 'Fee collection is not enabled for your role' : 'আপনার রোলের জন্য ফি আদায় চালু নেই'}</h3>
                    <p className="text-[11px] text-[#92400e]/80 dark:text-amber-200/70 mt-0.5 leading-relaxed">
                      {isEn
                        ? 'You can view dues below, but collecting fees needs the fees/finance create permission. Contact the principal/admin.'
                        : 'নিচে বকেয়া তালিকা দেখতে পারবেন, তবে ফি আদায়ের জন্য ফি/ফাইন্যান্স তৈরির অনুমতি লাগবে। প্রিন্সিপাল/এডমিনের সাথে যোগাযোগ করুন।'}
                    </p>
                  </div>
                </div>
              )}

              {lastReceipt ? (
                /* ---- Receipt summary (in-app) ---- */
                <div className="space-y-4">
                  <div className={`${cardCls} p-5 space-y-3`}>
                    <div className="flex flex-col items-center text-center space-y-2 pb-1">
                      <span className="w-14 h-14 rounded-full bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                        <CheckCircle2 size={28} />
                      </span>
                      <h2 className="text-base font-black">{isEn ? 'Fee received!' : 'ফি গৃহীত হয়েছে!'}</h2>
                      <p className="text-[11px] text-[#8a93a8]">{schoolProfile.nameBn || schoolProfile.name}</p>
                    </div>
                    {/* Truthful receipt (25 Oct 2026): when the cloud
                        confirmation failed, the receipt is paper-valid but
                        NOT yet in the principal's ledger — say so plainly
                        with a retry action. */}
                    {!lastReceipt.cloudConfirmed && (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold space-y-2">
                        <p>{isEn ? 'This receipt is only on this device for now — not yet in the cloud.' : RECEIPT_LOCAL_ONLY_NOTE}</p>
                        {feeCloudFailure && <p>{feeCloudFailure}</p>}
                        <button type="button" onClick={retryFeeCloudSync} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">{isEn ? 'Retry' : RETRY_LABEL}</button>
                      </div>
                    )}
                    <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
                    {([
                      [isEn ? 'Receipt No' : 'রসিদ নং', lastReceipt.tx.voucherNo],
                      [isEn ? 'Student' : 'শিক্ষার্থী', lastReceipt.tx.studentNameBn || lastReceipt.tx.studentName || ''],
                      [isEn ? 'Class' : 'শ্রেণি', lastReceipt.tx.classLevel || ''],
                      [isEn ? 'Amount' : 'পরিমাণ', `৳${toBn(lastReceipt.tx.amount.toLocaleString('en-IN'))}`],
                      [isEn ? 'Method' : 'মাধ্যম', (FEE_METHODS.find(m => m.id === lastReceipt.tx.paymentMethod) || FEE_METHODS[0])[isEn ? 'en' : 'bn']],
                      [isEn ? 'Date' : 'তারিখ', toBn(lastReceipt.tx.date)],
                      [isEn ? 'Remaining due (this month)' : 'অবশিষ্ট বকেয়া (এই মাস)', `৳${toBn(lastReceipt.remainingDue.toLocaleString('en-IN'))}`]
                    ] as [string, string][]).map(([label, value], i) => (
                      <div key={i} className="flex items-center justify-between text-xs gap-3">
                        <span className="text-[#8a93a8] font-semibold shrink-0">{label}</span>
                        <span className="font-bold text-right">{value}</span>
                      </div>
                    ))}
                    {lastReceipt.tx.referenceNo && (
                      <div className="flex items-center justify-between text-xs gap-3">
                        <span className="text-[#8a93a8] font-semibold shrink-0">{isEn ? 'Reference' : 'রেফারেন্স'}</span>
                        <span className="font-bold text-right">{lastReceipt.tx.referenceNo}</span>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => { setLastReceipt(null); setFeeStudentId(null); setFeeAmount(''); setFeeSearchQuery(''); }}
                    className="w-full py-3.5 px-4 rounded-[20px] brand-flat text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                  >
                    <Wallet size={17} />
                    <span>{isEn ? 'Collect another fee' : 'আরেকটি ফি আদায় করুন'}</span>
                  </button>
                </div>
              ) : selectedFeeProfile ? (
                /* ---- Fee entry form for the selected student ---- */
                <div className="space-y-4">
                  <div className={`${cardCls} p-4 space-y-3`}>
                    <button
                      onClick={() => setFeeStudentId(null)}
                      className="flex items-center gap-1.5 text-xs font-bold brand-text cursor-pointer"
                    >
                      <ArrowLeft size={14} /> {isEn ? 'Back to student list' : 'তালিকায় ফিরুন'}
                    </button>
                    <div className="flex items-center gap-3">
                      <span className="w-12 h-12 rounded-full brand-flat text-white font-bold flex items-center justify-center text-base shrink-0">
                        {(selectedFeeProfile.student.nameBn || selectedFeeProfile.student.name || 'শ').charAt(0)}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-black leading-tight truncate">{selectedFeeProfile.student.nameBn || selectedFeeProfile.student.name}</h2>
                        <p className="text-[11px] text-[#8a93a8]">
                          {selectedFeeProfile.student.classLevel} • {isEn ? 'Roll' : 'রোল'}: {toBn(selectedFeeProfile.student.roll || selectedFeeProfile.student.rollNumber || '—')}
                          {selectedFeeProfile.student.guardianPhone ? ` • ${toBn(selectedFeeProfile.student.guardianPhone)}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-[#fee2e2] dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 p-3 rounded-2xl">
                        <span className="text-[10px] font-black text-[#dc2626] dark:text-rose-300 block">{isEn ? 'Total due' : 'মোট বকেয়া'}</span>
                        <span className="text-[24px] font-black tabular-nums leading-tight text-[#dc2626] dark:text-rose-300">৳{toBn((selectedFeeAging?.totalAged || 0).toLocaleString('en-IN'))}</span>
                        <span className="block text-[10px] font-semibold text-[#8a93a8]">{selectedFeeAging?.byMonth.length ? `${toBn(selectedFeeAging.byMonth.length)} ${isEn ? 'finished months' : 'শেষ হওয়া মাসের বকেয়া'}` : (isEn ? 'Finished months' : 'শেষ হওয়া মাসের বকেয়া')}</span>
                      </div>
                      <div className="brand-soft p-3 rounded-2xl">
                        <span className="text-[10px] font-black opacity-75 block">{isEn ? 'Monthly fee' : 'মাসিক ফি'}</span>
                        <span className="text-[18px] font-black tabular-nums leading-tight">৳{toBn(selectedFeeProfile.monthlyExpected.toLocaleString('en-IN'))}</span>
                        <span className="block text-[10px] font-semibold opacity-75">{isEn ? 'Every month' : 'প্রতি মাসে'}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-[11px] font-semibold text-[#8a93a8]">
                      <span>{isEn ? 'Due this month' : 'চলতি মাসের বকেয়া'}: <span className="font-bold tabular-nums">৳{toBn(selectedFeeProfile.dueThisMonth.toLocaleString('en-IN'))}</span></span>
                      <span>{isEn ? 'Paid this month' : 'চলতি মাসে পরিশোধিত'}: <span className="font-bold tabular-nums text-[#059669] dark:text-emerald-300">৳{toBn(selectedFeeProfile.paidThisMonth.toLocaleString('en-IN'))}</span></span>
                    </div>
                  </div>

                  <div className={`${cardCls} p-4 space-y-3.5`}>
                    <div>
                      <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1.5">{isEn ? 'Fee month' : 'ফি মাস'}</label>
                      <select
                        value={feeCollectMonth}
                        onChange={e => setFeeCollectMonth(e.target.value)}
                        className="w-full py-3 px-3.5 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] cursor-pointer"
                      >
                        {feeMonthOptions.map(m => (
                          <option key={m} value={m}>{bnMonthLabel(m)}{m === localMonthStr() ? (isEn ? ' (current)' : ' (চলতি)') : ''}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1.5">{isEn ? 'Amount (৳)' : 'টাকার পরিমাণ (৳)'}</label>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={feeAmount}
                        onChange={e => { setFeeAmount(e.target.value); setFeeFormError(null); }}
                        placeholder="০"
                        className="w-full py-3 px-3.5 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-base font-black focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                      />
                      {selectedFeeProfile.dueThisMonth > 0 && (
                        <button
                          type="button"
                          onClick={() => setFeeAmount(String(selectedFeeProfile.dueThisMonth))}
                          className="mt-1.5 text-[11px] font-bold brand-text cursor-pointer"
                        >
                          {isEn ? 'Use this month’s full amount' : 'চলতি মাসের পুরো টাকা বসান'}
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1.5">{isEn ? 'Payment method' : 'পরিশোধের মাধ্যম'}</label>
                      <div className="flex flex-wrap gap-1.5">
                        {FEE_METHODS.map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setFeeMethod(m.id)}
                            className={`px-3.5 py-2.5 rounded-full text-xs font-bold transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer ${
                              feeMethod === m.id
                                ? 'brand-flat text-white'
                                : 'bg-[#faf8f4] dark:bg-white/5 text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10'
                            }`}
                          >
                            {isEn ? m.en : m.bn}
                          </button>
                        ))}
                      </div>
                    </div>

                    {feeMethod !== 'CASH' && (
                      <div>
                        <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1.5">{isEn ? 'Transaction / reference no (optional)' : 'ট্রানজেকশন / রেফারেন্স নং (ঐচ্ছিক)'}</label>
                        <input
                          type="text"
                          value={feeRefNo}
                          onChange={e => setFeeRefNo(e.target.value)}
                          placeholder={isEn ? 'e.g. TrxID' : 'যেমন: TrxID'}
                          className="w-full py-2.5 px-3.5 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-[11px] text-[#8a93a8] font-semibold block mb-1.5">{isEn ? 'Note (optional)' : 'মন্তব্য (ঐচ্ছিক)'}</label>
                      <input
                        type="text"
                        value={feeNote}
                        onChange={e => setFeeNote(e.target.value)}
                        className="w-full py-2.5 px-3.5 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                      />
                    </div>
                  </div>

                  {feeFormError && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
                      {feeFormError}
                    </div>
                  )}

                  {canCollectFees && (
                    <div className="pt-1">
                      <button
                        onClick={handleCollectFee}
                        disabled={!feeAmount || Number(feeAmount) <= 0 || feeCollecting}
                        className="w-full py-3.5 px-4 rounded-[20px] brand-flat text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Receipt size={17} />
                        <span>{feeCollecting ? (isEn ? 'Collecting…' : 'আদায় হচ্ছে…') : (isEn ? 'Collect fee & save receipt' : 'ফি গ্রহণ করে রসিদ সংরক্ষণ করুন')}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* ---- Student picker (search + dues list) ---- */
                <div className="space-y-4">
                  <div className={`${cardCls} p-4 space-y-1.5`}>
                    <div className="flex items-center gap-2">
                      <span className="w-9 h-9 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                        <Wallet size={17} />
                      </span>
                      <h2 className="text-sm font-bold">{isEn ? 'Collect Fee' : 'ফি আদায়'}</h2>
                    </div>
                  </div>

                  <div className="p-4 space-y-1 rounded-[24px] bg-[#fee2e2] dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
                    <span className="text-[11px] font-bold text-[#dc2626] dark:text-rose-300 block">{isEn ? 'TOTAL DUE (all months)' : 'মোট বকেয়া (সব মাস মিলিয়ে)'}</span>
                    <span className="text-2xl font-black text-[#991b1b] dark:text-rose-200">৳{toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}</span>
                    <p className="text-[11px] text-[#dc2626]/80 dark:text-rose-300/80 font-medium">
                      {isEn ? 'This month\'s fee' : 'চলতি মাসের ফি'} ৳{toBn(allDuesSummary.currentMonthDue.toLocaleString('en-IN'))} • {isEn ? 'old due' : 'পুরনো বকেয়া'} ৳{toBn(cashierAging.totalAged.toLocaleString('en-IN'))}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#5b6478] dark:text-slate-400 shrink-0">{isEn ? 'Fee month:' : 'ফি মাস:'}</span>
                    <select
                      value={cashierViewMonth}
                      onChange={e => setCashierViewMonth(e.target.value)}
                      className="flex-1 py-3 px-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] cursor-pointer"
                    >
                      {feeMonthOptions.map(m => (
                        <option key={m} value={m}>{bnMonthLabel(m)}{m === currentMonthStr ? (isEn ? ' (current)' : ' (চলতি)') : ''}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCopyAllNumbers(feeSearchProfiles)}
                      className="px-3.5 py-3 rounded-2xl bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 text-xs font-bold cursor-pointer active:scale-95 shrink-0"
                    >
                      {copiedAllNumbers ? (isEn ? 'Copied ✓' : 'কপি হয়েছে ✓') : (isEn ? 'Copy All Numbers' : 'সব নম্বর কপি')}
                    </button>
                  </div>

                  <div className="relative">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                    <input
                      type="text"
                      value={feeSearchQuery}
                      onChange={e => setFeeSearchQuery(e.target.value)}
                      placeholder={isEn ? 'Search by name, roll, class or phone…' : 'নাম, রোল, শ্রেণি বা মোবাইল দিয়ে খুঁজুন...'}
                      className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {feeSearchProfiles.length === 0 ? (
                      <div className={`${cardCls} p-8 text-center space-y-2`}>
                        <Users size={32} className="mx-auto text-[#c3c9d9]" />
                        <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{isEn ? 'No student found.' : 'কোনো শিক্ষার্থী পাওয়া যায়নি।'}</p>
                      </div>
                    ) : (
                      feeSearchProfiles.slice(0, 60).map(p => {
                        const st = p.student;
                        const hasDue = p.dueThisMonth > 0;
                        const agedTotal = agingByStudent.get(st.id)?.totalAged || 0;
                        return (
                          <button
                            key={st.id}
                            onClick={() => handleSelectFeeStudent(p)}
                            className={`w-full text-left ${cardCls} p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}
                          >
                            <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                              {(st.nameBn || st.name || 'শ').charAt(0)}
                            </span>
                            <div className="flex-1 min-w-0">
                              <h3 className="text-[13px] font-bold leading-tight truncate">{st.nameBn || st.name}</h3>
                              <p className="text-[11px] text-[#8a93a8] truncate">
                                {st.classLevel} • {isEn ? 'Roll' : 'রোল'}: {toBn(st.roll || st.rollNumber || '—')}
                              </p>
                              <p className="text-[12px] font-black brand-text truncate">
                                {isEn ? 'Monthly fee' : 'মাসিক ফি'}: ৳{toBn(p.monthlyExpected.toLocaleString('en-IN'))}
                              </p>
                              <p className="text-[11px] font-semibold text-[#8a93a8] truncate">
                                {hasDue
                                  ? `${cashierViewMonth === localMonthStr() ? (isEn ? 'This month' : 'চলতি মাস') : (isEn ? 'Selected month' : 'বাছাই করা মাস')}: ৳${toBn(p.dueThisMonth.toLocaleString('en-IN'))}`
                                  : (isEn ? 'This month paid ✓' : 'চলতি মাস পরিশোধিত ✓')}
                              </p>
                              {agedTotal > 0 && (
                                <span className="flex flex-wrap gap-1 mt-1">
                                  {(agingByStudent.get(st.id)?.byMonth || []).map(m => (
                                    <span key={m.month} className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300 text-[10px] font-black">{dueMonthChipLabel(m.month)}</span>
                                  ))}
                                </span>
                              )}
                            </div>
                            <span className="text-right shrink-0">
                              <span className="block text-[10px] font-black text-[#8a93a8]">{isEn ? 'Total due' : 'মোট বকেয়া'}</span>
                              <span className={`block text-[18px] font-black tabular-nums leading-tight ${agedTotal > 0 ? 'text-[#dc2626] dark:text-rose-300' : 'text-[#059669] dark:text-emerald-300'}`}>৳{toBn(agedTotal.toLocaleString('en-IN'))}</span>
                            </span>
                            <ChevronRight size={15} className="text-[#c3c9d9] shrink-0" />
                          </button>
                        );
                      })
                    )}
                    {feeSearchProfiles.length > 60 && (
                      <p className="text-center text-[11px] text-[#8a93a8] font-medium pt-1">
                        {isEn ? 'Showing first 60 — search to narrow down.' : 'প্রথম ৬০ জন দেখানো হচ্ছে — খুঁজে তালিকা ছোট করুন।'}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============ MOBILE: STUDENTS (Tutor pattern, native) ============ */}
          {activeSubModule === 'mobile_students' && (
            <div className="space-y-4">
              {/* Truthful-save Step 2-বাকি: toggle/delete cloud-failure banner */}
              {studentCloudFailure && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                  <span>{studentCloudFailure}</span>
                  <button type="button" onClick={handleRetryStudentCloudSync} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">{RETRY_LABEL}</button>
                </div>
              )}
              <div className={`${premiumCardCls} p-4 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-11 h-11 rounded-2xl flex items-center justify-center ${premiumIconChipCls}">
                      <Users size={17} />
                    </span>
                    <h2 className="text-sm font-bold">{isEn ? 'Students' : 'শিক্ষার্থী'}</h2>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">
                    {toBn(filteredMobileStudents.length)} {isEn ? 'students' : 'জন'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {canManageStudents && (
                    <button
                      type="button"
                      onClick={startMobileAdmission}
                      className="w-full min-h-[44px] py-3 rounded-2xl brand-flat text-white text-xs font-bold active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                    >
                      + {isEn ? 'New student' : 'নতুন শিক্ষার্থী'}
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="relative">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                  <input
                    type="text"
                    value={studentsSearch}
                    onChange={e => setStudentsSearch(e.target.value)}
                    placeholder={isEn ? 'Search by name, roll, class or phone…' : 'নাম, রোল, শ্রেণি বা মোবাইল দিয়ে খুঁজুন...'}
                    className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>
                <FilterChipRow
                  ariaLabel={isEn ? 'Class filter' : 'শ্রেণি ফিল্টার'}
                  value={studentsClass}
                  onChange={setStudentsClass}
                  options={[
                    { id: 'all', label: isEn ? 'All classes' : 'সব শ্রেণি', count: toBn(students.length) },
                    ...studentClassNames.map(cn => ({ id: cn, label: cn, count: toBn(studentClassCounts.get(cn) || 0) })),
                  ]}
                />
                <SegmentedControl
                  stretch
                  ariaLabel={isEn ? 'Boys girls filter' : 'ছেলে মেয়ে ফিল্টার'}
                  value={studentsGender}
                  onChange={id => setStudentsGender(id as GenderFilter)}
                  options={[
                    { id: 'all', label: isEn ? 'All' : 'সবাই', badge: toBn(mobileGenderCounts.male + mobileGenderCounts.female + mobileGenderCounts.unknown) },
                    { id: 'male', label: isEn ? 'Boys' : 'ছেলে', badge: toBn(mobileGenderCounts.male) },
                    { id: 'female', label: isEn ? 'Girls' : 'মেয়ে', badge: toBn(mobileGenderCounts.female) },
                    { id: 'unknown', label: isEn ? 'No info' : 'তথ্য নেই', badge: toBn(mobileGenderCounts.unknown) },
                  ]}
                />
                {mobileClassGender.length > 0 && (
                  <div className={`${premiumCardCls} px-3 py-1 space-y-1.5`}>
                    <details className="group">
                      <summary className="min-h-[44px] flex items-center gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] rounded-xl">
                        <span className={`${premiumSectionLabelCls} flex-1`}>{'শ্রেণি অনুযায়ী ছাত্র / ছাত্রী'}</span>
                        <span className="text-[11px] font-black tabular-nums brand-soft px-2 py-0.5 rounded-full">
                          {isEn ? 'Boys' : 'ছাত্র'} {toBn(mobileGenderCounts.male)} · {isEn ? 'Girls' : 'ছাত্রী'} {toBn(mobileGenderCounts.female)}
                        </span>
                        <ChevronRight size={15} className="text-[#8a93a8] shrink-0 transition-transform duration-150 group-open:rotate-90" />
                      </summary>
                      <div className="flex gap-2 overflow-x-auto pb-2 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {mobileClassGender.map(r => {
                          const total = r.male + r.female + r.unknown;
                          return (
                            <button
                              key={r.classLevel}
                              type="button"
                              onClick={() => setStudentsClass(r.classLevel)}
                              className={`snap-start shrink-0 w-[118px] text-left rounded-2xl border p-2.5 cursor-pointer active:scale-[0.98] transition-[transform,border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] ${studentsClass === r.classLevel ? 'border-[var(--color-brand)] bg-[var(--color-brand-light)] dark:bg-white/[0.07]' : 'bg-[#faf8f4] dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}
                            >
                              <span className="flex items-baseline justify-between gap-1">
                                <span className="text-[12px] font-black truncate">{r.classLevel}</span>
                                <span className="text-[11px] font-black tabular-nums text-[#7a847e] dark:text-slate-400">{toBn(total)}</span>
                              </span>
                              <span data-gender-bar className="gender-bar flex h-1.5 rounded-full overflow-hidden bg-[#e7e2d9] dark:bg-white/10 mt-2" aria-hidden="true">
                                {r.male > 0 && <span className="brand-flat" style={{ width: `${(r.male / Math.max(1, total)) * 100}%` }} />}
                                {r.female > 0 && <span className="bg-rose-300 dark:bg-rose-400/70" style={{ width: `${(r.female / Math.max(1, total)) * 100}%` }} />}
                              </span>
                              <span className="block text-[10px] font-bold text-[#7a847e] dark:text-slate-400 mt-1.5 tabular-nums">
                                {isEn ? 'Boys' : 'ছাত্র'} {toBn(r.male)} · {isEn ? 'Girls' : 'ছাত্রী'} {toBn(r.female)}{r.unknown > 0 ? ` · ${isEn ? 'No info' : 'তথ্য নেই'} ${toBn(r.unknown)}` : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </details>
                    {canManageStudents && (mobileGenderCounts.strongMale + mobileGenderCounts.strongFemale) > 0 && (
                      <button
                        type="button"
                        onClick={confirmStrongGenderSuggestions}
                        className={`w-full min-h-[44px] mb-2 rounded-2xl text-xs font-black cursor-pointer active:scale-[0.98] ${genderBulkArmed ? 'bg-amber-600 text-white' : 'brand-flat text-white'}`}
                      >
                        {genderBulkArmed
                          ? (isEn ? 'Tap again to confirm' : 'নিশ্চিত করতে আবার চাপুন')
                          : `${isEn ? 'Save confident name guesses in one tap' : 'নিশ্চিত ধারণা এক চাপে সংরক্ষণ করুন'} (${toBn(mobileGenderCounts.strongMale + mobileGenderCounts.strongFemale)} ${isEn ? 'students' : 'জন'})`}
                      </button>
                    )}
                    {mobileAmbiguousGender.length > 0 && (
                      <div className="space-y-1.5 pt-1 pb-2">
                        <p className={premiumSectionLabelCls}>
                          {isEn ? 'Decision needed' : 'সিদ্ধান্ত দরকার'} · {toBn(mobileAmbiguousGender.length)} {isEn ? 'names are unclear' : 'টি নামে দ্বিধা আছে'}
                        </p>
                        {mobileAmbiguousGender.slice(0, 30).map(st => (
                          <div key={st.id} className="flex items-center gap-1.5">
                            <span className="flex-1 min-w-0 truncate text-[12px] font-bold">{st.nameBn || st.name} <span className="text-[#8a93a8] font-medium">· {st.classLevel}</span></span>
                            {canManageStudents && (['male', 'female'] as const).map(g => (
                              <button key={g} type="button" onClick={() => confirmStudentGender(st, g)} className="min-h-[36px] px-3 rounded-full text-[11px] font-black cursor-pointer bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 active:scale-95">
                                {g === 'male' ? (isEn ? 'Boy' : 'ছেলে') : (isEn ? 'Girl' : 'মেয়ে')}
                              </button>
                            ))}
                          </div>
                        ))}
                        {mobileAmbiguousGender.length > 30 && (
                          <p className="text-[11px] text-[#8a93a8]">{isEn ? 'Showing first 30.' : 'প্রথম ৩০ জন দেখানো হচ্ছে।'}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <SegmentedControl
                  stretch
                  ariaLabel={isEn ? 'Student status filter' : 'শিক্ষার্থীর অবস্থা ফিল্টার'}
                  value={studentsStatus}
                  onChange={id => setStudentsStatus(id as 'all' | 'active' | 'inactive')}
                  options={[
                    { id: 'all', label: isEn ? 'All' : 'সবাই', badge: toBn(studentStatusCounts.all) },
                    { id: 'active', label: isEn ? 'Active' : 'সক্রিয়', badge: toBn(studentStatusCounts.active) },
                    { id: 'inactive', label: isEn ? 'Inactive' : 'নিষ্ক্রিয়', badge: toBn(studentStatusCounts.inactive) },
                  ]}
                />
              </div>

              <div className="space-y-2.5">
                {filteredMobileStudents.length === 0 ? (
                  <div className={`${premiumCardCls} p-8 text-center space-y-2`}>
                    <Users size={32} className="mx-auto text-[#c3c9d9]" />
                    <p className="text-xs text-[#5b6478] dark:text-slate-400 font-medium">{isEn ? 'No student found.' : 'কোনো শিক্ষার্থী পাওয়া যায়নি।'}</p>
                  </div>
                ) : (
                  filteredMobileStudents.slice(0, 100).map(st => {
                    const active = isStudentActive(st);
                    const dueProfile = calculateSingleStudentDue(st, feeStructures, transactions, undefined, feeTypes);
                    const fee = dueProfile.monthlyExpected;
                    const phone = st.guardianPhone;
                    return (
                      <div key={st.id} onClick={() => setSelectedMobileStudent(st)} className={`${premiumCardCls} p-4 flex flex-col gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                              {(st.nameBn || st.name || 'শ').charAt(0)}
                            </span>
                            <div className="min-w-0">
                              <h3 className="text-[13px] font-bold leading-tight truncate">{st.nameBn || st.name}</h3>
                              <p className="text-[11px] text-[#8a93a8] truncate">
                                {st.classLevel} • {isEn ? 'Roll' : 'রোল'}: {toBn(st.roll || st.rollNumber || '—')}{st.studentId ? ` • ID: ${toBn(st.studentId)}` : ''}
                              </p>
                              <p className="text-[11px] text-[#8a93a8] truncate">
                                {phone ? `${isEn ? 'Phone' : 'ফোন'}: ${toBn(phone)}` : (isEn ? 'No phone' : 'ফোন নম্বর নেই')} • {isEn ? 'Fee/mo' : 'মাসিক ফি'}: ৳{toBn(fee.toLocaleString('en-IN'))}
                              </p>
                            </div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-1 rounded-full shrink-0 ${
                            active ? 'bg-[#d1fae5] text-[#065f46] dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-[#faf8f4] dark:bg-white/5 text-[#8a93a8] dark:text-slate-400'
                          }`}>
                            {studentStatusLabel(st)}
                          </span>
                          {dueProfile.dueThisMonth > 0 && (
                            <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-[#fef3c7] text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300">
                              {isEn ? 'Due' : 'বকেয়া'} ৳{toBn(dueProfile.dueThisMonth.toLocaleString('en-IN'))}
                            </span>
                          )}
                        </div>
                        {!recordedGender(st) && (() => {
                          const sug = suggestGenderFromName(st.nameBn, st.name);
                          return (
                            <div className="flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
                              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                {sug
                                  ? `${isEn ? 'Name suggests' : 'নাম থেকে ধারণা'}: ${sug.gender === 'male' ? (isEn ? 'boy' : 'ছেলে') : (isEn ? 'girl' : 'মেয়ে')} (${sug.reasonBn})`
                                  : (isEn ? 'Boy/girl info missing' : 'ছেলে/মেয়ে তথ্য নেই')}
                              </span>
                              {canManageStudents && (['male', 'female'] as const).map(g => (
                                <button
                                  key={g}
                                  type="button"
                                  onClick={() => confirmStudentGender(st, g)}
                                  className={`min-h-[36px] px-3 rounded-full text-[11px] font-black cursor-pointer active:scale-95 ${sug?.gender === g ? 'brand-flat text-white' : 'bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10'}`}
                                >
                                  {g === 'male' ? (isEn ? 'Boy ✓' : 'ছেলে ✓') : (isEn ? 'Girl ✓' : 'মেয়ে ✓')}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                        {/* Card front (Sagor, 15 Dec): তথ্য + যোগাযোগ only.
                            সম্পাদনা/নিষ্ক্রিয়/ডিলিট live in the 3-dot menu,
                            away from daily taps (সম্পাদনা added 1 Jan 2027). */}
                        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedMobileStudent(st)}
                            className="flex-1 min-h-[44px] rounded-2xl brand-flat text-white text-[12px] font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150"
                          >
                            <Info size={14} /> {isEn ? 'Details' : 'তথ্য'}
                          </button>
                          {phone ? (
                            <a href={`tel:${phone}`} className="flex-1 min-h-[44px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                              <Phone size={14} /> {isEn ? 'Contact' : 'যোগাযোগ'}
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={!phone}
                              title={isEn ? 'No phone number' : 'ফোন নম্বর নেই'}
                              className="flex-1 min-h-[44px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center gap-1.5 opacity-45 cursor-not-allowed"
                            >
                              <Phone size={14} /> {isEn ? 'Contact' : 'যোগাযোগ'}
                            </button>
                          )}
                          {canManageStudents && (
                            <button
                              type="button"
                              aria-label={isEn ? 'More actions' : 'আরও অপশন'}
                              aria-expanded={studentMenuId === st.id}
                              onClick={() => setStudentMenuId(cur => cur === st.id ? null : st.id)}
                              className="w-11 h-11 rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
                            >
                              <MoreVertical size={17} />
                            </button>
                          )}
                        </div>
                        {canManageStudents && studentMenuId === st.id && (
                          <div className="rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 p-2 space-y-1" onClick={e => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => { setStudentMenuId(null); startMobileStudentEdit(st); }}
                              className="w-full min-h-[44px] px-3 rounded-xl text-left text-[12px] font-bold cursor-pointer active:bg-white dark:active:bg-white/10"
                            >
                              {isEn ? 'Edit' : 'সম্পাদনা'}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setStudentMenuId(null); handleToggleStudentStatus(st, active); }}
                              className="w-full min-h-[44px] px-3 rounded-xl text-left text-[12px] font-bold cursor-pointer active:bg-white dark:active:bg-white/10"
                            >
                              {active ? (isEn ? 'Deactivate' : 'নিষ্ক্রিয় করুন') : (isEn ? 'Activate' : 'সক্রিয় করুন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setStudentMenuId(null); setStudentToDelete(st); }}
                              className="w-full min-h-[44px] px-3 rounded-xl text-left text-[12px] font-bold text-[#dc2626] dark:text-rose-300 cursor-pointer active:bg-[#fee2e2] dark:active:bg-rose-500/10"
                            >
                              {isEn ? 'Delete' : 'ডিলিট'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                {filteredMobileStudents.length > 100 && (
                  <p className="text-center text-[11px] text-[#8a93a8] font-medium pt-1">
                    {isEn ? 'Showing first 100 — search to narrow down.' : 'প্রথম ১০০ জন দেখানো হচ্ছে — খুঁজে তালিকা ছোট করুন।'}
                  </p>
                )}
              </div>


              {selectedMobileStudent && (() => {
                const st = selectedMobileStudent;
                const due = calculateSingleStudentDue(st, feeStructures, transactions, undefined, feeTypes);
                const phone = st.guardianPhone ? String(st.guardianPhone).replace(/[^0-9+]/g, '') : '';
                const wa = phone.replace(/^\+?880/, '880').replace(/^0/, '880');
                return (
                  <div className="fixed inset-0 z-50 bg-black/40 flex items-end" onClick={() => setSelectedMobileStudent(null)}>
                    <div className={`${premiumCardCls} w-full rounded-b-none p-5 space-y-4 max-h-[85vh] overflow-y-auto`} onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-3">
                        <span className="w-12 h-12 rounded-full brand-flat text-white font-bold flex items-center justify-center text-base shrink-0">{(st.nameBn || st.name || 'শ').charAt(0)}</span>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-black truncate">{st.nameBn || st.name}</h3>
                          <p className="text-xs text-[#7a847e]">{st.classLevel} • {isEn ? 'Roll' : 'রোল'} {toBn(st.roll || st.rollNumber || '—')}{st.studentId ? ` • ID ${toBn(st.studentId)}` : ''}</p>
                        </div>
                        <button type="button" onClick={() => setSelectedMobileStudent(null)} className="w-11 h-11 rounded-full bg-[#f7f5f0] dark:bg-white/5 font-bold cursor-pointer" aria-label="বন্ধ করুন">✕</button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-2xl bg-[#fee2e2] dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 p-3">
                          <p className="text-[10px] font-black text-[#dc2626] dark:text-rose-300">{isEn ? 'Total due' : 'মোট বকেয়া'}</p>
                          <p className="text-[24px] font-black tabular-nums leading-tight text-[#dc2626] dark:text-rose-300">৳{toBn((agingByStudent.get(st.id)?.totalAged || 0).toLocaleString('en-IN'))}</p>
                          <p className="text-[10px] font-semibold text-[#8a93a8]">{isEn ? 'Finished months' : 'শেষ হওয়া মাসের বকেয়া'}</p>
                        </div>
                        <div className="rounded-2xl brand-soft p-3">
                          <p className="text-[10px] font-black opacity-75">{isEn ? 'Monthly fee' : 'মাসিক ফি'}</p>
                          <p className="text-[18px] font-black tabular-nums leading-tight">৳{toBn(due.monthlyExpected.toLocaleString('en-IN'))}</p>
                          <p className="text-[10px] font-semibold opacity-75">{isEn ? 'Every month' : 'প্রতি মাসে'}</p>
                        </div>
                      </div>
                      <p className="text-[11px] font-semibold text-[#8a93a8]">
                        {isEn ? 'Due this month' : 'চলতি মাসের বকেয়া'}: <span className="font-bold tabular-nums">৳{toBn(due.dueThisMonth.toLocaleString('en-IN'))}</span>
                      </p>
                      {(st.guardianName || phone) && (
                        <p className="text-sm"><span className="text-[#7a847e]">{isEn ? 'Guardian' : 'অভিভাবক'}: </span><b>{st.guardianName || '—'}</b>{phone ? ` • ${toBn(phone)}` : ''}</p>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        {phone && <a href={`tel:${phone}`} className="min-h-[44px] rounded-2xl brand-flat text-white text-sm font-bold flex items-center justify-center gap-2"><Phone size={15} /> {isEn ? 'Call' : 'কল করুন'}</a>}
                        {phone && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="min-h-[44px] rounded-2xl bg-[#25d366] text-white text-sm font-bold flex items-center justify-center gap-2"><MessageCircle size={15} /> WhatsApp</a>}
                        <button type="button" onClick={() => { const id = st.studentId || st.id; setSelectedMobileStudent(null); if (onOpenStudentProfile && id) { onOpenStudentProfile(String(id)); setActiveSubModule('student_profile'); } else handleOpenModule('student_profile'); }} className="min-h-[44px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-bold cursor-pointer">{isEn ? 'Full profile' : 'পূর্ণ প্রোফাইল'}</button>
                        <button type="button" onClick={() => { const prof = allDuesSummary.profiles.find(x => x.student.id === st.id); if (prof) handleSelectFeeStudent(prof); setSelectedMobileStudent(null); handleOpenModule('cashier_collect'); }} className="min-h-[44px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-bold cursor-pointer">{isEn ? 'Collect fee' : 'ফি আদায়'}</button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <ConfirmDialog
                isOpen={!!studentToDelete}
                onClose={() => { setStudentToDelete(null); setStudentCloudFailure(null); }}
                onConfirm={handleConfirmStudentDelete}
                title={isEn ? 'Confirm student deletion' : 'শিক্ষার্থী ডিলিট নিশ্চিতকরণ'}
                message={studentCloudFailure
                  ? (STUDENT_DELETE_CLOUD_FAILURE_MESSAGE)
                  : (isEn
                    ? 'Are you sure you want to delete this student record? (It will be moved to the Trash Bin)'
                    : 'আপনি কি নিশ্চিত যে এই শিক্ষার্থীর সকল তথ্য ও রেকর্ড ডিলিট করতে চান? (এটি ট্র্যাশ বিনে জমা হবে এবং পরে প্রয়োজনে রিস্টোর করা যাবে)')}
                highlightText={studentToDelete ? `${studentToDelete.nameBn || studentToDelete.name} • ${studentToDelete.classLevel}` : undefined}
                variant="danger"
                confirmLabel={studentCloudFailure ? RETRY_LABEL : undefined}
              />
            </div>
          )}


          {/* ============ PRINCIPAL: LEAVE APPLICATIONS (native) ============ */}
          {activeSubModule === 'mobile_leaves' && (() => {
            const sorted = [...(staffLeaves || [])].sort((a, b) =>
              String(b.appliedAt || b.startDate).localeCompare(String(a.appliedAt || a.startDate)));
            const pending = sorted.filter(l => l.status === 'PENDING');
            const decided = sorted.filter(l => l.status !== 'PENDING');
            const typeLabel = (t: string) =>
              STAFF_LEAVE_TYPE_OPTIONS.find(o => o.value === t)?.[isEn ? 'labelEn' : 'labelBn'] || t;
            const leaveCard = (l: typeof sorted[number]) => (
              <article key={l.id} className={`${premiumCardCls} p-4 space-y-2`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-black truncate">{l.teacherName}</p>
                    <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">{l.designation} · {typeLabel(l.leaveType)}</p>
                  </div>
                  <span className={`shrink-0 text-[11px] font-black px-2.5 py-1 rounded-full ${l.status === 'PENDING'
                    ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                    : l.status === 'APPROVED'
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'}`}>
                    {l.status === 'PENDING' ? (isEn ? 'Pending' : 'অপেক্ষমাণ') : l.status === 'APPROVED' ? (isEn ? 'Approved' : 'অনুমোদিত') : (isEn ? 'Rejected' : 'বাতিল')}
                  </span>
                </div>
                <p className="text-[12px] font-bold">
                  {toBn(l.startDate)} — {toBn(l.endDate)} · {toBn(l.daysCount)} {isEn ? 'day(s)' : 'দিন'}
                  {isRecordUnconfirmed('staffLeaves', l.id) && <UnconfirmedBadge isBn={!isEn} />}
                </p>
                {l.reason && <p className="text-[12px] text-[#5b6478] dark:text-slate-300 leading-relaxed">{l.reason}</p>}
                {l.status !== 'PENDING' && l.approvedBy && (
                  <p className="text-[11px] text-[#7a847e] dark:text-slate-400">{isEn ? 'Decided by' : 'সিদ্ধান্ত'}: {l.approvedBy}</p>
                )}
                {l.status === 'PENDING' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={decidingLeaveMobileId === l.id}
                      onClick={() => handleLeaveDecisionMobile(l.id, 'APPROVED')}
                      className="min-h-[44px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50"
                    >
                      {decidingLeaveMobileId === l.id ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Approve' : 'অনুমোদন করুন')}
                    </button>
                    <button
                      type="button"
                      disabled={decidingLeaveMobileId === l.id}
                      onClick={() => setPendingReject({ kind: 'leave', id: l.id, label: l.teacherName })}
                      className="min-h-[44px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50"
                    >
                      {isEn ? 'Reject' : 'বাতিল করুন'}
                    </button>
                  </div>
                )}
              </article>
            );
            return (
              <div className="space-y-4">
                {leaveDecisionFailure && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                    <span>{leaveDecisionFailure}</span>
                    <button type="button" onClick={retryLeaveCloudSync} className="self-start min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer">{RETRY_LABEL}</button>
                  </div>
                )}
                <section className="space-y-2.5">
                  <h3 className={premiumSectionLabelCls}>
                    {isEn ? `Awaiting approval (${pending.length})` : `অনুমোদনের অপেক্ষায় (${toBn(pending.length)})`}
                  </h3>
                  {pending.length === 0
                    ? <div className={`${premiumCardCls} p-4 text-xs font-bold text-[#7a847e] dark:text-slate-400`}>{isEn ? 'No pending leave applications.' : 'অপেক্ষমাণ কোনো ছুটির আবেদন নেই।'}</div>
                    : pending.map(leaveCard)}
                </section>
                {decided.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className={premiumSectionLabelCls}>{isEn ? 'Previous decisions' : 'আগের সিদ্ধান্ত'}</h3>
                    {decided.map(leaveCard)}
                  </section>
                )}
              </div>
            );
          })()}

          {/* ============ BATCH 2: FINANCE HOME (principal/admin/cashier) ============ */}
          {activeSubModule === 'mobile_finance' && (() => {
            const debtorCount = cashierAging.agedRows.length;
            return (
              <div className="space-y-4">
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>{isEn ? 'Today' : 'আজ'}</h3>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{isEn ? "Today's collection" : 'আজকের আদায়'}</p>
                      <p className={`text-[26px] font-black ${premiumNumberCls}`}>৳{toBn(cashierFigures.todayIncome.toLocaleString('en-IN'))}</p>
                    </div>
                    <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{toBn(cashierFigures.todayReceipts)} {isEn ? 'receipts' : 'টি রসিদ'}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => handleOpenModule('cashier_collect')} className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                      {isEn ? 'Collect fee' : 'ফি আদায় করুন'}
                    </button>
                    <button type="button" onClick={() => setExpenseFormOpen(v => !v)} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                      {isEn ? 'Add expense' : 'খরচ এন্ট্রি'}
                    </button>
                  </div>
                  {mobileExpenseFailure && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                      <span>{mobileExpenseFailure}</span>
                      <button type="button" onClick={retryMobileExpenseSync} className="self-start min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer">{RETRY_LABEL}</button>
                    </div>
                  )}
                  {expenseFormOpen && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {MOBILE_EXPENSE_CATEGORIES.map(c => (
                          <button key={c.value} type="button" onClick={() => setExpenseCategory(c.value)}
                            className={`min-h-[40px] px-3 rounded-full text-[11px] font-black cursor-pointer border ${expenseCategory === c.value ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                            {c.label}
                          </button>
                        ))}
                      </div>
                      <input value={expensePayee} onChange={e => setExpensePayee(e.target.value)}
                        placeholder={isEn ? 'Payee / shop name' : 'প্রাপক / দোকানের নাম'}
                        className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 px-4 text-sm font-bold outline-none focus:border-[var(--color-brand)]" />
                      <input value={expenseAmount} onChange={e => setExpenseAmount(e.target.value.replace(/[^0-9]/g, ''))}
                        inputMode="numeric" placeholder={isEn ? 'Amount (৳)' : 'টাকার পরিমাণ (৳)'}
                        className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 px-4 text-sm font-bold outline-none focus:border-[var(--color-brand)]" />
                      <button type="button" disabled={expenseSaving || !expensePayee.trim() || !Number(expenseAmount)}
                        onClick={handleMobileExpenseSubmit}
                        className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                        {expenseSaving ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Save expense' : 'খরচ সংরক্ষণ করুন')}
                      </button>
                    </div>
                  )}
                </section>

                <section className={`${premiumCardCls} p-5 space-y-2.5`}>
                  <div className="flex items-center justify-between">
                    <h3 className={premiumSectionLabelCls}>{isEn ? 'This month' : 'এই মাস'}</h3>
                    <button type="button" onClick={() => handleOpenModule('finance_reports')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                      {isEn ? 'Reports' : 'আর্থিক রিপোর্ট'} <ChevronRight size={12} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[13px] font-semibold">
                    <span>{isEn ? 'Income' : 'আয়'}</span>
                    <span className="text-[#059669] dark:text-emerald-300 font-black tabular-nums">৳{toBn(principalMonthSummary.income.toLocaleString('en-IN'))}</span>
                  </div>
                  <div className="flex items-center justify-between text-[13px] font-semibold">
                    <span>{isEn ? 'Expense' : 'ব্যয়'}</span>
                    <span className="text-[#dc2626] dark:text-rose-300 font-black tabular-nums">৳{toBn(principalMonthSummary.expense.toLocaleString('en-IN'))}</span>
                  </div>
                  <div className="flex items-center justify-between text-[13px] font-black pt-2 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
                    <span>{isEn ? 'Net' : 'নিট'}</span>
                    <span className={`${premiumNumberCls} shrink-0 whitespace-nowrap`}>৳{toBn(principalMonthSummary.net.toLocaleString('en-IN'))}</span>
                  </div>
                </section>

                <AverageTuitionFeeCard
                  students={students}
                  feeStructures={feeStructures}
                  feeTypes={feeTypes}
                  classes={classes}
                  language={isEn ? 'en' : 'bn'}
                  shellClassName={premiumCardCls}
                />

                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className={premiumSectionLabelCls}>{isEn ? 'Total dues' : 'মোট বকেয়া'}</p>
                      <p className="text-[22px] font-black tabular-nums text-[#dc2626] dark:text-rose-300">৳{toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}</p>
                    </div>
                    <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{toBn(debtorCount)} {isEn ? 'debtors' : 'জন বকেয়াদার'}</p>
                  </div>
                  {cashierAging.agedRows.length === 0 ? (
                    <p className="text-xs font-semibold text-[#059669] dark:text-emerald-300">{isEn ? 'No dues from finished months ✓' : 'শেষ হওয়া মাসের কোনো বকেয়া নেই ✓'}</p>
                  ) : (
                    <button type="button" onClick={() => handleOpenModule('mobile_dues')}
                      className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 flex items-center justify-center gap-1.5">
                      {isEn ? 'See all dues — collect' : 'সব বকেয়া দেখুন — আদায় করুন'} <ChevronRight size={15} />
                    </button>
                  )}
                </section>
              </div>
            );
          })()}

          {/* ============ বকেয়া আদায় (dedicated dues page, 15 Dec) ============ */}
          {activeSubModule === 'mobile_dues' && (() => {
            const q = duesPageSearch.trim().toLowerCase();
            const debtorClasses = classes
              .map(c => c.name)
              .filter(name => cashierAging.agedRows.some(r => r.student.classLevel === name));
            const debtorClassCounts = new Map<string, number>();
            cashierAging.agedRows.forEach(r => debtorClassCounts.set(r.student.classLevel, (debtorClassCounts.get(r.student.classLevel) || 0) + 1));
            const rows = cashierAging.agedRows
              .filter(r => duesPageClass === 'ALL' || r.student.classLevel === duesPageClass)
              .filter(r => !q || [r.student.nameBn, r.student.name, r.student.studentId, r.student.classLevel, r.student.guardianPhone]
                .some(v => String(v || '').toLowerCase().includes(q)))
              .sort((a, b) => duesPageSort === 'oldest'
                ? String(a.aging.byMonth[0]?.month || '9999').localeCompare(String(b.aging.byMonth[0]?.month || '9999')) || b.aging.totalAged - a.aging.totalAged
                : b.aging.totalAged - a.aging.totalAged);
            const lastPaidByStudent = new Map<string, string>();
            transactions.forEach(tx => {
              if (tx.type !== 'INCOME' || !tx.studentId || !tx.date) return;
              const prev = lastPaidByStudent.get(tx.studentId);
              if (!prev || tx.date > prev) lastPaidByStudent.set(tx.studentId, tx.date);
            });
            return (
              <div className="space-y-4">
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <div className="text-center">
                    <p className={premiumSectionLabelCls}>{isEn ? 'Total dues' : 'মোট বকেয়া'}</p>
                    <p className="text-[28px] font-black tabular-nums text-[#dc2626] dark:text-rose-300 leading-tight">৳{toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}</p>
                    <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{toBn(cashierAging.agedRows.length)} {isEn ? 'debtors' : 'জন বকেয়াদার'}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-center">
                      <p className={premiumSectionLabelCls}>{isEn ? 'This month' : 'চলতি মাস'}</p>
                      <p className="text-[14px] font-black tabular-nums text-[#dc2626] dark:text-rose-300 mt-1">৳{toBn(allDuesSummary.currentMonthDue.toLocaleString('en-IN'))}</p>
                    </div>
                    <div className="rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-center">
                      <p className={premiumSectionLabelCls}>{isEn ? '1 month old' : '১ মাস আগের'}</p>
                      <p className="text-[14px] font-black tabular-nums text-[#d97706] dark:text-amber-300 mt-1">৳{toBn(cashierAging.oneMonthOld.toLocaleString('en-IN'))}</p>
                    </div>
                    <div className="rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-center">
                      <p className={premiumSectionLabelCls}>{isEn ? '2+ months old' : '২+ মাস আগের'}</p>
                      <p className="text-[14px] font-black tabular-nums text-[#be123c] dark:text-rose-300 mt-1">৳{toBn(cashierAging.twoPlus.toLocaleString('en-IN'))}</p>
                    </div>
                  </div>
                </section>

                <div className="relative">
                  <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                  <input
                    value={duesPageSearch}
                    onChange={e => setDuesPageSearch(e.target.value)}
                    placeholder={isEn ? 'Search name, ID, class or phone' : 'নাম, আইডি, শ্রেণি বা ফোন খুঁজুন'}
                    className="w-full min-h-[50px] rounded-2xl bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] pl-11 pr-4 text-sm font-bold outline-none focus:border-[var(--color-brand)]"
                  />
                </div>

                <FilterChipRow
                  ariaLabel={isEn ? 'Class filter' : 'শ্রেণি ফিল্টার'}
                  value={duesPageClass}
                  onChange={setDuesPageClass}
                  options={[
                    { id: 'ALL', label: isEn ? 'All classes' : 'সব শ্রেণি', count: toBn(cashierAging.agedRows.length) },
                    ...debtorClasses.map(name => ({ id: name, label: name, count: toBn(debtorClassCounts.get(name) || 0) })),
                  ]}
                />

                <SegmentedControl
                  stretch
                  ariaLabel={isEn ? 'Sort dues' : 'বকেয়া সাজান'}
                  value={duesPageSort}
                  onChange={id => setDuesPageSort(id as 'amount' | 'oldest')}
                  options={[
                    { id: 'amount', label: isEn ? 'Highest amount first' : 'বেশি টাকা আগে' },
                    { id: 'oldest', label: isEn ? 'Oldest first' : 'সবচেয়ে পুরনো আগে' },
                  ]}
                />

                {rows.length === 0 ? (
                  <section className={`${premiumCardCls} p-6 text-center`}>
                    <p className="text-sm font-bold text-[#059669] dark:text-emerald-300">
                      {cashierAging.agedRows.length === 0
                        ? (isEn ? 'No dues from finished months ✓' : 'শেষ হওয়া মাসের কোনো বকেয়া নেই ✓')
                        : (isEn ? 'No debtor matches this search.' : 'এই খোঁজে কোনো বকেয়াদার পাওয়া যায়নি।')}
                    </p>
                  </section>
                ) : rows.map(r => {
                  const reminderText = `আসসালামু আলাইকুম। ${schoolProfile.nameBn || schoolProfile.name}-এর শিক্ষার্থী ${r.student.nameBn || r.student.name} (${r.student.classLevel})-এর পুরনো মাসসহ মোট ৳${r.aging.totalAged.toLocaleString('en-IN')} বকেয়া রয়েছে। অনুগ্রহপূর্বক দ্রুত বকেয়া পরিশোধ করার অনুরোধ করা হলো। জাযাকাল্লাহু খাইরান।`;
                  const call = callReminderLink(r.student.guardianPhone);
                  const sms = smsReminderLink(r.student.guardianPhone, reminderText);
                  const wa = buildWhatsAppLink(r.student.guardianPhone, reminderText);
                  const totals = dueCardTotals(r.profile?.monthlyExpected || 0, r.aging.byMonth, r.aging.totalAged);
                  const feeActionBtnCls = 'flex-1 min-w-0 min-h-[56px] rounded-[18px] px-2 text-[14px] font-black flex items-center justify-center gap-1.5 shadow-[0_8px_18px_rgba(20,32,29,0.14)] active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] focus-visible:ring-offset-2';
                  const feeActionDisabledCls = `${feeActionBtnCls} bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#8a93a8] opacity-70 shadow-none`;
                  const feePaymentLinkCls = 'min-h-[44px] -my-2 px-2 rounded-full text-[12px] font-black text-[var(--color-brand)] underline underline-offset-4 flex items-center gap-1 shrink-0 cursor-pointer active:scale-95 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]';
                  return (
                    <section key={r.student.id} className={`${premiumCardCls} p-4 space-y-3`}>
                      <div className="flex items-start gap-3">
                        <span className="w-12 h-12 rounded-2xl brand-flat text-white font-black flex items-center justify-center text-[17px] shrink-0">
                          {(r.student.nameBn || r.student.name || 'শ').charAt(0)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-black truncate">{r.student.nameBn || r.student.name}</p>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            <span className="px-2.5 py-1 rounded-full brand-soft text-[11px] font-black">{r.student.classLevel}</span>
                            <span className="px-2.5 py-1 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{isEn ? 'Roll' : 'রোল'} {toBn(r.student.roll || r.student.rollNumber || '—')}{r.student.studentId ? ` · ID ${toBn(r.student.studentId)}` : ''}</span>
                            <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-black">{toBn(r.aging.byMonth.length)} {isEn ? 'months due' : 'মাস বকেয়া'}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] font-black text-[#7a847e] dark:text-slate-400">{isEn ? 'Total due' : 'মোট বকেয়া'}</p>
                          <p className="text-[24px] font-black tabular-nums text-[#dc2626] dark:text-rose-300 leading-tight">৳{toBn(r.aging.totalAged.toLocaleString('en-IN'))}</p>
                        </div>
                      </div>
                      {r.aging.byMonth.length > 0 && (
                        <div className="flex flex-wrap gap-1.5" aria-label={isEn ? 'Due months' : 'বকেয়া মাস'}>
                          {r.aging.byMonth.map(m => (
                            <span key={m.month} className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-black">
                              {isEn ? bnMonthLabel(m.month) : dueMonthChipLabel(m.month)}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2 border-t border-dashed border-[#e7e2d9] dark:border-white/10 pt-3">
                        <div className="rounded-2xl brand-soft px-3 py-2.5">
                          <span className="block text-[10px] font-black opacity-75">{isEn ? 'Monthly fee' : 'মাসিক ফি'}</span>
                          <span className="text-[17px] font-black tabular-nums">৳{toBn((r.profile?.monthlyExpected || 0).toLocaleString('en-IN'))}</span>
                        </div>
                        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2.5 text-right">
                          <span className="block text-[10px] font-black text-[#059669] dark:text-emerald-300">{isEn ? 'Paid' : 'পরিশোধিত'}</span>
                          <span className="text-[15px] font-black tabular-nums text-[#059669] dark:text-emerald-300">৳{toBn(totals.paid.toLocaleString('en-IN'))}</span>
                          <span className="block text-[10px] font-semibold text-[#8a93a8]">{isEn ? 'Total fee (due months)' : 'বকেয়া মাসের মোট ফি'}: ৳{toBn(totals.totalFee.toLocaleString('en-IN'))}</span>
                        </div>
                      </div>
                      {(r.profile?.dueThisMonth || 0) > 0 && (
                        <p className="text-[11px] font-semibold text-[#8a93a8]">
                          {isEn ? 'Due this month (outside total due)' : 'চলতি মাসের বকেয়া (মোট বকেয়ার বাইরে)'}: <span className="font-bold tabular-nums">৳{toBn((r.profile?.dueThisMonth || 0).toLocaleString('en-IN'))}</span>
                        </p>
                      )}
                      <div className="flex items-center gap-2.5">
                        {call ? (
                          <a href={call} className={`${feeActionBtnCls} brand-flat text-white`} aria-label={isEn ? 'Call guardian' : 'অভিভাবককে কল করুন'}><Phone size={16} /><span>{isEn ? 'Call' : 'কল'}</span></a>
                        ) : (
                          <span className={feeActionDisabledCls} aria-disabled="true"><Phone size={16} /><span>{isEn ? 'Call' : 'কল'}</span></span>
                        )}
                        {sms ? (
                          <a href={sms} className={`${feeActionBtnCls} brand-soft`} aria-label={isEn ? 'Send SMS from this phone' : 'এই ফোনের SMS অ্যাপে তাগাদা পাঠান'}><Send size={15} /><span>SMS</span></a>
                        ) : (
                          <span className={feeActionDisabledCls} aria-disabled="true"><Send size={15} /><span>SMS</span></span>
                        )}
                        {wa ? (
                          <a href={wa} target="_blank" rel="noreferrer" className={`${feeActionBtnCls} bg-[#25D366] text-white`} aria-label={isEn ? 'Send WhatsApp reminder' : 'WhatsApp-এ তাগাদা পাঠান'}><MessageCircle size={16} /><span>WhatsApp</span></a>
                        ) : (
                          <span className={feeActionDisabledCls} aria-disabled="true"><MessageCircle size={16} /><span>WhatsApp</span></span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        {(() => {
                          const lastPaid = lastPaidByStudent.get(r.student.id) || (r.student.studentId ? lastPaidByStudent.get(r.student.studentId) : undefined);
                          return (
                            <p className="text-[11px] font-semibold text-[#8a93a8] min-w-0">
                              {lastPaid
                                ? `${isEn ? 'Last payment' : 'শেষ পেমেন্ট'}: ${toBn(lastPaid)}`
                                : (isEn ? 'No payment recorded yet' : 'শেষ পেমেন্ট: এখনো কোনো পেমেন্ট নেই')}
                            </p>
                          );
                        })()}
                        {canCollectFees && r.profile ? (
                          <button type="button" onClick={() => { handleSelectFeeStudent(r.profile!); handleOpenModule('cashier_collect'); }} className={feePaymentLinkCls}>
                            {isEn ? 'Take payment' : 'পেমেন্ট নাও'} <ChevronRight size={13} />
                          </button>
                        ) : (
                          <span className="text-[11px] font-bold text-[#8a93a8] shrink-0">{isEn ? 'No fee permission' : 'আদায়ের অনুমতি নেই'}</span>
                        )}
                      </div>
                      {!call && (
                        <p className="text-[11px] font-bold text-[#8a93a8]">{isEn ? 'No valid guardian phone — call/SMS/WhatsApp unavailable' : 'সঠিক ফোন নম্বর নেই — কল/SMS/WhatsApp করা যাবে না'}</p>
                      )}
                    </section>
                  );
                })}
              </div>
            );
          })()}

          {/* ============ BATCH 2: NOTICES (list + detail + create) ============ */}
          {activeSubModule === 'mobile_notices' && (
            <div className="space-y-4">
              {userRole === 'principal' && (
                <section className={`${premiumCardCls} p-4 space-y-3`}>
                  <button type="button" onClick={() => setNoticeFormOpen(v => !v)}
                    className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    {isEn ? 'New notice' : 'নতুন নোটিশ দিন'}
                  </button>
                  {mobileNoticeFailure && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                      <span>{mobileNoticeFailure}</span>
                      <button type="button" onClick={retryMobileNoticeSync} className="self-start min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer">{RETRY_LABEL}</button>
                    </div>
                  )}
                  {noticeFormOpen && (
                    <div className="space-y-2.5">
                      <input value={noticeTitle} onChange={e => setNoticeTitle(e.target.value)}
                        placeholder={isEn ? 'Notice title' : 'নোটিশের শিরোনাম'}
                        className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 px-4 text-sm font-bold outline-none focus:border-[var(--color-brand)]" />
                      <textarea value={noticeContent} onChange={e => setNoticeContent(e.target.value)} rows={4}
                        placeholder={isEn ? 'Notice details' : 'নোটিশের বিবরণ'}
                        className="w-full rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 px-4 py-3 text-sm font-semibold outline-none focus:border-[var(--color-brand)]" />
                      <button type="button" onClick={() => setNoticeUrgent(v => !v)}
                        className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer border ${noticeUrgent ? 'bg-rose-600 text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                        {isEn ? 'Urgent notice' : 'জরুরি নোটিশ'}
                      </button>
                      <button type="button" disabled={noticeSaving || !noticeTitle.trim() || !noticeContent.trim()}
                        onClick={handleMobileNoticeSubmit}
                        className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                        {noticeSaving ? (isEn ? 'Publishing…' : 'প্রকাশ হচ্ছে…') : (isEn ? 'Publish notice' : 'নোটিশ প্রকাশ করুন')}
                      </button>
                    </div>
                  )}
                </section>
              )}
              {selectedMobileNotice && (
                <section className={`${premiumCardCls} p-5 space-y-2`}>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-[15px] font-black leading-snug">{selectedMobileNotice.title}</h3>
                    <button type="button" onClick={() => setSelectedMobileNotice(null)} aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
                      className="w-11 h-11 rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer">
                      <X size={16} />
                    </button>
                  </div>
                  <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">
                    {toBn(selectedMobileNotice.date || String(selectedMobileNotice.createdAt || '').slice(0, 10))}
                    {selectedMobileNotice.authorName ? ` · ${selectedMobileNotice.authorName}` : ''}
                  </p>
                  <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{selectedMobileNotice.content}</p>
                </section>
              )}
              <section className="space-y-2.5">
                <h3 className={premiumSectionLabelCls}>{isEn ? `Notices (${sortedMobileNotices.length})` : `নোটিশ (${toBn(sortedMobileNotices.length)})`}</h3>
                {sortedMobileNotices.length === 0 ? (
                  <div className={`${premiumCardCls} p-6 text-center text-xs font-bold text-[#7a847e] dark:text-slate-400`}>
                    {isEn ? 'No active notices.' : 'কোনো সক্রিয় নোটিশ নেই।'}
                  </div>
                ) : sortedMobileNotices.map(n => {
                  const urgent = n.priority === 'urgent' || n.category === 'urgent' || n.category === 'cancellation';
                  return (
                    <button key={n.id} type="button" onClick={() => { setSelectedMobileNotice(n); window.scrollTo(0, 0); }}
                      className={`${premiumCardCls} w-full p-4 text-left space-y-1.5 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
                      <span className="flex items-center gap-2">
                        {urgent && <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">{isEn ? 'Urgent' : 'জরুরি'}</span>}
                        <span className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{toBn(n.date || String(n.createdAt || '').slice(0, 10))}</span>
                        {isRecordUnconfirmed('notices', n.id) && <UnconfirmedBadge isBn={!isEn} />}
                      </span>
                      <span className="block text-[14px] font-black leading-snug">{n.title}</span>
                      <span className="block text-[12px] text-[#5b6478] dark:text-slate-300 leading-relaxed line-clamp-2">{n.content}</span>
                    </button>
                  );
                })}
              </section>
            </div>
          )}

          {/* ============ BATCH 2: STAFF LIST + APPROVALS ============ */}
          {activeSubModule === 'mobile_staff' && (() => {
            const activeTeachers = [...(teachers || [])]
              .filter(t => t && String(t.status || 'ACTIVE').toUpperCase() !== 'INACTIVE')
              .sort((a, b) => String(a.nameBn || a.name).localeCompare(String(b.nameBn || b.name), 'bn'));
            return (
              <div className="space-y-4">
                {memberDecisionFailure && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
                    {memberDecisionFailure}
                  </div>
                )}
                {pendingMembers.length > 0 && (
                  <section className="space-y-2.5">
                    <h3 className={premiumSectionLabelCls}>
                      {isEn ? `Awaiting approval (${pendingMembers.length})` : `অনুমোদনের অপেক্ষায় (${toBn(pendingMembers.length)})`}
                    </h3>
                    {pendingMembers.map(m => (
                      <article key={m.uid} className={`${premiumCardCls} p-4 space-y-2.5`}>
                        <div className="flex items-center gap-3">
                          <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                            {(m.displayName || m.email || '?').charAt(0)}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-black truncate">{m.displayName || m.email}</p>
                            <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">
                              {String(m.roleId || '').replace(/^role_/, '')}{m.phone ? ` · ${toBn(m.phone)}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" disabled={decidingMemberId === m.uid}
                            onClick={() => handleMemberDecisionMobile(m, 'APPROVED')}
                            className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                            {decidingMemberId === m.uid ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Approve' : 'অনুমোদন করুন')}
                          </button>
                          <button type="button" disabled={decidingMemberId === m.uid}
                            onClick={() => setPendingReject({ kind: 'member', id: m.uid, label: m.displayName || m.email, member: m })}
                            className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                            {isEn ? 'Reject' : 'বাতিল করুন'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </section>
                )}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className={premiumSectionLabelCls}>
                      {isEn ? `Teachers & staff (${activeTeachers.length})` : `শিক্ষক ও কর্মী (${toBn(activeTeachers.length)})`}
                    </h3>
                    <button type="button"
                      onClick={() => { setEditingTeacherId(null); setTchNameBn(''); setTchNameEn(''); setTchPhone(''); setTchEmail(''); setTchPassword(''); setTchClasses([]); setTchError(null); handleOpenModule('mobile_teacher_form'); }}
                      className={`px-3.5 min-h-[44px] rounded-full text-[11px] font-black shrink-0 active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer ${premiumIconChipCls}`}>
                      {isEn ? 'Add teacher' : 'নতুন শিক্ষক যোগ করুন'}
                    </button>
                  </div>
                  {activeTeachers.length === 0 ? (
                    <div className={`${premiumCardCls} p-6 text-center text-xs font-bold text-[#7a847e] dark:text-slate-400`}>
                      {isEn ? 'No staff records.' : 'কোনো শিক্ষক/কর্মীর রেকর্ড নেই।'}
                    </div>
                  ) : activeTeachers.map(t => (
                    <article key={t.id} className={`${premiumCardCls} p-4 space-y-3`}>
                      <div className="flex items-center gap-3">
                        <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">
                          {(t.nameBn || t.name || '?').charAt(0)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-black truncate">{t.nameBn || t.name}</p>
                          <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">
                            {[t.designation, (t.assignedClasses || []).join(', '), (t.assignedSubjects || []).join(', ')].filter(Boolean).join(' · ') || '—'}
                          </p>
                          {t.employeeCode && <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">{t.employeeCode}</p>}
                        </div>
                      </div>
                      {/* Card front (same design as student card):
                          তথ্য + যোগাযোগ only. সম্পাদনা/ডিলিট live in
                          the 3-dot menu, principal/admin only. */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedMobileTeacher(t)}
                          className="flex-1 min-h-[44px] rounded-2xl brand-flat text-white text-[12px] font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150"
                        >
                          <Info size={14} /> {isEn ? 'Details' : 'তথ্য'}
                        </button>
                        {t.phone ? (
                          <a href={`tel:${t.phone}`} className="flex-1 min-h-[44px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                            <Phone size={14} /> {isEn ? 'Contact' : 'যোগাযোগ'}
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={!t.phone}
                            title={isEn ? 'No phone number' : 'ফোন নম্বর নেই'}
                            className="flex-1 min-h-[44px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black flex items-center justify-center gap-1.5 opacity-45 cursor-not-allowed"
                          >
                            <Phone size={14} /> {isEn ? 'Contact' : 'যোগাযোগ'}
                          </button>
                        )}
                        {canManageTeachers && (
                          <button
                            type="button"
                            aria-label={isEn ? 'More actions' : 'আরও অপশন'}
                            aria-expanded={teacherMenuId === t.id}
                            onClick={() => setTeacherMenuId(cur => cur === t.id ? null : t.id)}
                            className="w-11 h-11 rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
                          >
                            <MoreVertical size={17} />
                          </button>
                        )}
                      </div>
                      {canManageTeachers && teacherMenuId === t.id && (
                        <div className="rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 p-2 space-y-1">
                          <button
                            type="button"
                            onClick={() => { setTeacherMenuId(null); startMobileTeacherEdit(t); }}
                            className="w-full min-h-[44px] px-3 rounded-xl text-left text-[12px] font-bold cursor-pointer active:bg-white dark:active:bg-white/10"
                          >
                            {isEn ? 'Edit' : 'সম্পাদনা'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setTeacherMenuId(null); setTeacherDeleteFailure(null); setTeacherToDelete(t); }}
                            className="w-full min-h-[44px] px-3 rounded-xl text-left text-[12px] font-bold text-[#dc2626] dark:text-rose-300 cursor-pointer active:bg-[#fee2e2] dark:active:bg-rose-500/10"
                          >
                            {isEn ? 'Delete' : 'ডিলিট'}
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </section>

                {selectedMobileTeacher && (() => {
                  const t = selectedMobileTeacher;
                  const phone = t.phone ? String(t.phone).replace(/[^0-9+]/g, '') : '';
                  const wa = phone.replace(/^\+?880/, '880').replace(/^0/, '880');
                  return (
                    <div className="fixed inset-0 z-50 bg-black/40 flex items-end" onClick={() => setSelectedMobileTeacher(null)}>
                      <div className={`${premiumCardCls} w-full rounded-b-none p-5 space-y-4 max-h-[85vh] overflow-y-auto`} onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-3">
                          <span className="w-12 h-12 rounded-full brand-flat text-white font-bold flex items-center justify-center text-base shrink-0">{(t.nameBn || t.name || '?').charAt(0)}</span>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-black truncate">{t.nameBn || t.name}</h3>
                            <p className="text-xs text-[#7a847e] dark:text-slate-400 truncate">{[t.designation, t.employeeCode].filter(Boolean).join(' · ') || '—'}</p>
                          </div>
                          <button type="button" onClick={() => setSelectedMobileTeacher(null)} className="w-11 h-11 rounded-full bg-[#f7f5f0] dark:bg-white/5 font-bold cursor-pointer" aria-label="বন্ধ করুন">✕</button>
                        </div>
                        <div className="space-y-1.5 text-sm">
                          <p><span className="text-[#7a847e] dark:text-slate-400">{isEn ? 'Phone' : 'মোবাইল'}: </span><b>{phone ? toBn(phone) : (isEn ? 'No phone number' : 'ফোন নম্বর নেই')}</b></p>
                          {t.email && <p className="truncate"><span className="text-[#7a847e] dark:text-slate-400">{isEn ? 'Email' : 'ইমেইল'}: </span><b>{t.email}</b></p>}
                          <p><span className="text-[#7a847e] dark:text-slate-400">{isEn ? 'Classes' : 'দায়িত্বপ্রাপ্ত শ্রেণি'}: </span><b>{(t.assignedClasses || []).join(', ') || '—'}</b></p>
                          <p><span className="text-[#7a847e] dark:text-slate-400">{isEn ? 'Subjects' : 'বিষয়'}: </span><b>{(t.assignedSubjects || []).join(', ') || '—'}</b></p>
                        </div>
                        {phone && (
                          <div className="grid grid-cols-2 gap-2">
                            <a href={`tel:${phone}`} className="min-h-[44px] rounded-2xl brand-flat text-white text-sm font-bold flex items-center justify-center gap-2"><Phone size={15} /> {isEn ? 'Call' : 'কল করুন'}</a>
                            <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="min-h-[44px] rounded-2xl bg-[#25d366] text-white text-sm font-bold flex items-center justify-center gap-2"><MessageCircle size={15} /> WhatsApp</a>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <ConfirmDialog
                  isOpen={!!teacherToDelete}
                  onClose={() => { setTeacherToDelete(null); setTeacherDeleteFailure(null); }}
                  onConfirm={handleConfirmTeacherDelete}
                  title={isEn ? 'Confirm teacher deletion' : 'শিক্ষক ডিলিট নিশ্চিতকরণ'}
                  message={teacherDeleteFailure
                    ? teacherDeleteFailure
                    : (isEn
                      ? 'Are you sure you want to delete this teacher record? (It will be moved to the Trash Bin and can be restored later)'
                      : 'আপনি কি নিশ্চিত যে এই শিক্ষকের রেকর্ড ডিলিট করতে চান? (এটি ট্র্যাশ বিনে জমা হবে এবং পরে প্রয়োজনে রিস্টোর করা যাবে)')}
                  highlightText={teacherToDelete ? `${teacherToDelete.nameBn || teacherToDelete.name}${teacherToDelete.employeeCode ? ` • ${teacherToDelete.employeeCode}` : ''}` : undefined}
                  variant="danger"
                  confirmLabel={teacherDeleteFailure ? RETRY_LABEL : undefined}
                />
              </div>
            );
          })()}


          {/* ============ BATCH 3: EXAMS ============ */}
          {activeSubModule === 'mobile_exams' && (() => {
            const selected = exams.find(e => e.id === mobileExamId) || null;
            if (selected) {
              const ids = scheduledExamSubjectIds(selected.id, examSubjectAssignments, subjects);
              const byClass = classes.filter(c => c.status !== 'INACTIVE').map(c => ({
                name: c.name,
                list: subjects.filter(sub => ids.has(sub.id) && (sub.classLevel === c.name || (sub as any).classId === c.name)),
              })).filter(g => g.list.length > 0);
              const switchOpen = isMarkEntryAllowedForExam(selected, markEntryEnabled);
              const open = isMarkEntryAllowedForExam(selected, markEntryEnabled, markEntryRole);
              return (
                <div className="space-y-4">
                  <button type="button" onClick={() => setMobileExamId('')} className="flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-xs font-bold cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150">
                    <ArrowLeft size={15} /> সব পরীক্ষা
                  </button>
                  <section className={`${premiumCardCls} p-5 space-y-2`}>
                    <h3 className="text-[17px] font-black">{selected.nameBn || selected.name}</h3>
                    <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
                      {selected.startDate || '—'} — {selected.endDate || '—'} · {toBn(ids.size)}টি বিষয় নির্ধারিত
                    </p>
                    <span className={`inline-block px-3 py-1.5 rounded-full text-[11px] font-black ${open ? 'bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300' : 'bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300'}`}>
                      নম্বর এন্ট্রি {open ? (switchOpen ? 'খোলা' : 'খোলা (admin) · অধ্যক্ষ/শিক্ষকদের জন্য বন্ধ') : 'বন্ধ'}
                    </span>
                    {canToggleMarkEntry && (
                      <div className="pt-1 space-y-2">
                        <button
                          type="button"
                          data-mobile-mark-entry-toggle
                          aria-pressed={switchOpen}
                          disabled={markEntryToggleBusy}
                          onClick={() => { setMarkEntryToggleFailure(null); setMarkEntryToggleSuccess(null); setPendingMarkEntryToggle({ exam: selected, nextOpen: !switchOpen }); }}
                          className={`w-full min-h-[48px] rounded-2xl text-sm font-black cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 ${switchOpen ? 'bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300' : 'brand-flat text-white'}`}
                        >
                          {markEntryToggleBusy ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : switchOpen ? (isEn ? 'Close marks entry' : 'নম্বর এন্ট্রি বন্ধ করুন') : (isEn ? 'Open marks entry' : 'নম্বর এন্ট্রি খুলুন')}
                        </button>
                        {markEntryEnabled === false && (
                          <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">{isEn ? 'The master switch for all exams is off. Opening this exam turns it on too; exams closed individually stay closed.' : 'সব পরীক্ষার সার্বিক সুইচ বন্ধ আছে। এই পরীক্ষা খুললে সেটাও খুলে যাবে; যেসব পরীক্ষা আলাদাভাবে বন্ধ, সেগুলো বন্ধই থাকবে।'}</p>
                        )}
                        {markEntryToggleFailure && (
                          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-start gap-2">
                            <span className="flex-1">{markEntryToggleFailure}</span>
                            <button type="button" onClick={retryMarkEntryToggle} disabled={markEntryToggleBusy} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">{RETRY_LABEL}</button>
                          </div>
                        )}
                        {markEntryToggleSuccess && (
                          <p className="p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 text-xs font-bold">{markEntryToggleSuccess}</p>
                        )}
                      </div>
                    )}
                    <ConfirmDialog
                      isOpen={!!pendingMarkEntryToggle}
                      onClose={() => { if (!markEntryToggleBusy) setPendingMarkEntryToggle(null); }}
                      onConfirm={() => { if (pendingMarkEntryToggle) void confirmMarkEntryToggle({ examId: pendingMarkEntryToggle.exam.id, nextOpen: pendingMarkEntryToggle.nextOpen }); }}
                      title={pendingMarkEntryToggle?.nextOpen ? (isEn ? 'Open marks entry?' : 'নম্বর এন্ট্রি খুলবেন?') : (isEn ? 'Close marks entry?' : 'নম্বর এন্ট্রি বন্ধ করবেন?')}
                      message={pendingMarkEntryToggle?.nextOpen
                        ? (isEn ? 'Teachers will be able to enter marks for this exam. If the master switch is off, it will be turned on too; exams closed individually stay closed.' : 'শিক্ষকরা এই পরীক্ষায় নম্বর তুলতে পারবেন। সার্বিক সুইচ বন্ধ থাকলে সেটাও খুলে যাবে; যেসব পরীক্ষা আলাদাভাবে বন্ধ, সেগুলো বন্ধই থাকবে।')
                        : (isEn ? 'Principal and teachers will not be able to enter marks for this exam. Admin always can. Other exams stay as they are.' : 'অধ্যক্ষ ও শিক্ষকরা এই পরীক্ষায় নম্বর তুলতে পারবেন না। Admin সবসময় পারবেন। অন্য পরীক্ষাগুলো আগের মতোই থাকবে।')}
                      highlightText={pendingMarkEntryToggle ? (pendingMarkEntryToggle.exam.nameBn || pendingMarkEntryToggle.exam.name) : undefined}
                      variant={pendingMarkEntryToggle?.nextOpen ? 'primary' : 'warning'}
                      confirmLabel={pendingMarkEntryToggle?.nextOpen ? (isEn ? 'Open' : 'খুলুন') : (isEn ? 'Close' : 'বন্ধ করুন')}
                      isLoading={markEntryToggleBusy}
                    />
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <button type="button" onClick={() => { setSelectedExamId(selected.id); handleOpenModule('teacher_marks'); }} className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">নম্বর এন্ট্রি</button>
                      <button type="button" onClick={() => openDesktopModule('results')} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">ফলাফল ও মার্কশিট</button>
                      <button type="button" onClick={() => openDesktopModule('exam_settings')} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">আসন পরিকল্পনা ও বিষয় সাজানো · ডেস্কটপে সম্পাদনা</button>
                      <button type="button" onClick={() => openDesktopModule('tabulation_sheet')} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">ট্যাবুলেশন শিট · ডেস্কটপে</button>
                    </div>
                  </section>
                  {(() => {
                    const prog = examMarksProgress(selected, examSubjectAssignments, subjects, students, marks, teachers);
                    const pendingRows = prog.rows.filter(r => r.pending > 0);
                    return (
                      <section className={`${premiumCardCls} p-5 space-y-2`}>
                        <h3 className={premiumSectionLabelCls}>নম্বর বাকি {toBn(prog.pendingPct)}% · {prog.statusLabel}{switchOpen ? '' : open ? ' · এন্ট্রি খোলা (admin)' : ' · এন্ট্রি বন্ধ'}</h3>
                        {pendingRows.length === 0
                          ? <p className="text-[13px] font-bold text-[#059669] dark:text-emerald-300">সব বিষয়ে নম্বর উঠেছে।</p>
                          : pendingRows.slice(0, 30).map(r => (
                            <div key={r.subjectId} className="flex items-center justify-between gap-3 text-[13px]">
                              <span className="font-bold truncate">{r.classLevel} · {r.subjectName}{r.teacherNames.length ? ` · ${r.teacherNames.join(', ')}` : ''}</span>
                              <span className="font-black shrink-0 text-[#d97706] dark:text-amber-300">বাকি {toBn(r.pending)}/{toBn(r.expected)}</span>
                            </div>
                          ))}
                      </section>
                    );
                  })()}
                  {byClass.map(g => (
                    <section key={g.name} className={`${premiumCardCls} p-5 space-y-2`}>
                      <h3 className={premiumSectionLabelCls}>{g.name} · {toBn(g.list.length)}টি</h3>
                      {g.list.map(sub => (
                        <div key={sub.id} className="flex items-center justify-between gap-3 text-[13px]">
                          <span className="font-bold truncate">{sub.nameBn || sub.name}</span>
                          <span className={`font-black shrink-0 ${premiumNumberCls}`}>{toBn(sub.fullMarks)}</span>
                        </div>
                      ))}
                    </section>
                  ))}
                  {byClass.length === 0 && <p className="text-xs font-semibold text-[#7a847e] dark:text-slate-400">কোনো বিষয় নির্ধারিত নেই।</p>}
                </div>
              );
            }
            return (
              <div className="space-y-3">
                {exams.length === 0 && <p className="text-xs font-semibold text-[#7a847e] dark:text-slate-400">কোনো পরীক্ষা নেই।</p>}
                {exams.map(e => {
                  const count = scheduledExamSubjectIds(e.id, examSubjectAssignments, subjects).size;
                  const switchOpen = isMarkEntryAllowedForExam(e, markEntryEnabled);
                  const open = isMarkEntryAllowedForExam(e, markEntryEnabled, markEntryRole);
                  const prog = examMarksProgress(e, examSubjectAssignments, subjects, students, marks, teachers);
                  return (
                    <button key={e.id} type="button" onClick={() => { setMobileExamId(e.id); window.scrollTo(0, 0); }}
                      className={`${premiumCardCls} w-full p-5 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[15px] font-black truncate">{e.nameBn || e.name}</p>
                        <ChevronRight size={16} className="shrink-0 text-[#7a847e]" />
                      </div>
                      <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1">
                        {e.startDate || '—'} — {e.endDate || '—'} · {toBn(count)}টি বিষয় · নম্বর এন্ট্রি {open ? (switchOpen ? 'খোলা' : 'খোলা (admin)') : 'বন্ধ'}
                      </p>
                      <p className="text-[12px] font-black mt-1.5">
                        <span className={prog.pending > 0 ? 'text-[#d97706] dark:text-amber-300' : 'text-[#059669] dark:text-emerald-300'}>
                          নম্বর বাকি {toBn(prog.pendingPct)}% ({toBn(prog.pending)}/{toBn(prog.expected)})
                        </span>
                        <span className="ml-2 px-2 py-0.5 rounded-full brand-soft text-[11px]">{prog.statusLabel}{switchOpen ? '' : open ? ' · এন্ট্রি খোলা (admin)' : ' · এন্ট্রি বন্ধ'}</span>
                      </p>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* ============ BATCH 3: SUBJECTS ============ */}
          {activeSubModule === 'mobile_subjects' && (() => {
            const classNames = classes.filter(c => c.status !== 'INACTIVE').map(c => c.name);
            const active = mobileSubjectsClass && classNames.includes(mobileSubjectsClass) ? mobileSubjectsClass : (classNames[0] || '');
            const list = subjects.filter(sub => sub.status !== 'INACTIVE' && (sub.classLevel === active || (sub as any).classId === active))
              .sort((a, b) => (a.order || 0) - (b.order || 0));
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {classNames.map(name => (
                    <button key={name} type="button" onClick={() => setMobileSubjectsClass(name)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${active === name ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {name}
                    </button>
                  ))}
                </div>
                <section className={`${premiumCardCls} p-5 space-y-2.5`}>
                  <h3 className={premiumSectionLabelCls}>{active} · {toBn(list.length)}টি বিষয়</h3>
                  {list.length === 0 && <p className="text-xs font-semibold text-[#7a847e] dark:text-slate-400">এই শ্রেণিতে বিষয় নেই।</p>}
                  {list.map(sub => (
                    <div key={sub.id} className="flex items-center gap-3">
                      <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}><BookOpen size={16} /></span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-bold truncate">{sub.nameBn || sub.name}</p>
                        <p className="text-[11px] text-[#7a847e] dark:text-slate-400">{sub.hasCQ ? 'CQ ' : ''}{sub.hasMCQ ? 'MCQ ' : ''}{sub.hasPractical ? 'ব্যবহারিক' : ''}</p>
                      </div>
                      <span className={`text-[13px] font-black shrink-0 ${premiumNumberCls}`}>{toBn(sub.fullMarks)} নম্বর</span>
                    </div>
                  ))}
                </section>
                {subjectCloudFailure && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">{subjectCloudFailure}</div>
                )}
                {!showSubjectForm ? (
                  <button type="button" onClick={() => setShowSubjectForm(true)} className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    + {active} শ্রেণিতে নতুন বিষয় যোগ করুন
                  </button>
                ) : (
                  <section className={`${premiumCardCls} p-5 space-y-3`}>
                    <h3 className={premiumSectionLabelCls}>{active} · নতুন বিষয়</h3>
                    <div>
                      <label className={mobileLabelCls}>বিষয়ের নাম (বাংলা)</label>
                      <input value={subNameBn} onChange={e => setSubNameBn(e.target.value)} className={mobileInputCls} placeholder="যেমন: গণিত" />
                    </div>
                    <div>
                      <label className={mobileLabelCls}>বিষয়ের নাম (English)</label>
                      <input value={subNameEn} onChange={e => setSubNameEn(e.target.value)} className={mobileInputCls} placeholder="e.g. Mathematics" />
                    </div>
                    <div>
                      <label className={mobileLabelCls}>পূর্ণ নম্বর</label>
                      <input value={subMarks} onChange={e => setSubMarks(e.target.value)} inputMode="numeric" className={mobileInputCls} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {([['CQ', subHasCQ, setSubHasCQ], ['MCQ', subHasMCQ, setSubHasMCQ], ['ব্যবহারিক', subHasPractical, setSubHasPractical]] as const).map(([label, val, setter]) => (
                        <button key={label} type="button" onClick={() => setter(!val)}
                          className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${val ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" disabled={subSaving} onClick={() => void handleMobileSubjectSubmit(active)} className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                        {subSaving ? 'সংরক্ষণ হচ্ছে…' : 'বিষয় যোগ করুন'}
                      </button>
                      <button type="button" onClick={() => setShowSubjectForm(false)} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">বন্ধ করুন</button>
                    </div>
                  </section>
                )}
                <button type="button" onClick={() => openDesktopModule('subjects')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  বিষয় সম্পাদনা · ডেস্কটপে সম্পাদনা
                </button>
              </div>
            );
          })()}

          {/* ============ BATCH 3: ROUTINE ============ */}
          {activeSubModule === 'mobile_routine' && (() => {
            const classNames = classes.filter(c => c.status !== 'INACTIVE').map(c => c.name);
            const active = mobileRoutineClass && classNames.includes(mobileRoutineClass) ? mobileRoutineClass : (classNames[0] || '');
            const items = (classRoutines || [])
              .filter(r => (!r.status || r.status === 'ACTIVE') && r.classLevel === active && r.dayOfWeek === routineDay)
              .sort((a, b) => (a.periodNumber || 0) - (b.periodNumber || 0));
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {classNames.map(name => (
                    <button key={name} type="button" onClick={() => setMobileRoutineClass(name)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${active === name ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS_OF_WEEK.map(d => (
                    <button key={d.en} type="button" onClick={() => setRoutineDay(d.en)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${routineDay === d.en ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {d.shortBn}
                    </button>
                  ))}
                </div>
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>{active} · {DAYS_OF_WEEK.find(d => d.en === routineDay)?.bn}</h3>
                  {items.length === 0 && <p className="text-xs font-semibold text-[#7a847e] dark:text-slate-400">এই দিনে রুটিন নেই।</p>}
                  {items.map(r => (
                    <div key={r.id} className="flex items-center gap-3">
                      <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 text-[13px] font-black ${premiumIconChipCls}`}>{toBn(r.periodNumber)}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-bold truncate">{r.subjectName || subjects.find(su => su.id === r.subjectId)?.nameBn || subjects.find(su => su.id === r.subjectId)?.name || '—'}</p>
                        <p className="text-[11px] text-[#7a847e] dark:text-slate-400">{r.startTime} — {r.endTime}{r.teacherName ? ` · ${r.teacherName}` : ''}{r.roomNumber ? ` · কক্ষ ${r.roomNumber}` : ''}</p>
                      </div>
                    </div>
                  ))}
                </section>
                <button type="button" onClick={() => openDesktopModule('class_routine')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  রুটিন সম্পাদনা · ডেস্কটপে সম্পাদনা
                </button>
              </div>
            );
          })()}

          {/* ============ BATCH 3: REPORTS HUB ============ */}
          {activeSubModule === 'mobile_reports' && (
            <div className="space-y-4">
              {userRole === 'principal' && (
              <section className={`${premiumCardCls} p-5 space-y-3`}>
                <h3 className={premiumSectionLabelCls}>প্রধান সংখ্যা</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">মোট শিক্ষার্থী</p>
                    <p className={`text-[22px] font-black ${premiumNumberCls}`}>{toBn(students.filter(st => st.status === 'Active' && !st.isFormer).length)}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">আজকের হাজিরা</p>
                    <p className={`text-[22px] font-black ${premiumNumberCls}`}>{principalTodayAttendance.total > 0 ? `${toBn(principalTodayAttendance.rate)}%` : '—'}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">মোট বকেয়া</p>
                    <p className="text-[22px] font-black tabular-nums text-[#dc2626] dark:text-rose-300">৳{toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">এই মাসের আয়</p>
                    <p className="text-[22px] font-black tabular-nums text-[#059669] dark:text-emerald-300">৳{toBn(principalMonthSummary.income.toLocaleString('en-IN'))}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">এই মাসের হাজিরা</p>
                    <p className={`text-[22px] font-black ${premiumNumberCls}`}>{principalMonthSummary.attTotal > 0 ? `${toBn(principalMonthSummary.attRate)}%` : '—'}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">পরীক্ষা</p>
                    <p className={`text-[22px] font-black ${premiumNumberCls}`}>{toBn(exams.length)}টি</p></div>
                </div>
              </section>
              )}
              {/* Role report hub (16 Dec, Sagor): every representation
                  the data can make, scoped to what this role may see.
                  Guardian sees own child only — no school aggregates. */}
              <div data-report-hub={userRole} className="space-y-4">
                {userRole !== 'parent' && userRole !== 'cashier' && (
                  <ReportBars title="বিষয় অনুযায়ী গড় নম্বর — সর্বশেষ পরীক্ষা" rows={moreReports.subjectAverages} max={100} toBn={toBn} />
                )}
                {userRole !== 'parent' && userRole !== 'cashier' && (
                  <ReportBars title="শ্রেণি তুলনা — এই মাসের হাজিরা ও আসন" rows={moreReports.classComparison} max={100} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'cashier') && (
                  <ReportBars title="শ্রেণি অনুযায়ী আদায় — এই মাস" rows={moreReports.collectionByClass} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'cashier') && (
                  <ReportBars title="শ্রেণি অনুযায়ী আদায়ের হার — এই মাস" rows={moreReports.duesByClass} max={100} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'cashier') && (
                  <ReportBars title="আয়ের খাত — এই মাস" rows={moreReports.incomeCategories} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'cashier') && (
                  <ReportBars title="ব্যয়ের খাত — এই মাস" rows={moreReports.expenseCategories} toBn={toBn} />
                )}
                {userRole !== 'parent' && userRole !== 'cashier' && (
                  <ReportBars title="সিলেবাস অগ্রগতি" rows={moreReports.syllabusProgress} max={100} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'staff') && (
                  <ReportBars title="ভর্তির ধাপ" rows={moreReports.admissionFunnelRows} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'staff') && (
                  <ReportBars title="আজকের রুটিন — শ্রেণি অনুযায়ী ঘণ্টা" rows={moreReports.routineTodayByClass} toBn={toBn} />
                )}
                {(userRole === 'principal' || userRole === 'staff') && moreReports.chronicAll.length > 0 && (
                  <ReportBars title="এই মাসে ৫+ দিন অনুপস্থিত" rows={moreReports.chronicAll} toBn={toBn} />
                )}
                {userRole !== 'parent' && (
                  <section className={`${premiumCardCls} p-5 space-y-2`}>
                    <h3 className={premiumSectionLabelCls}>অবস্থা এক নজরে</h3>
                    {moreReports.examReadiness && userRole !== 'cashier' && (
                      <p className="text-[12px] font-semibold">পরীক্ষা প্রস্তুতি ({moreReports.examReadiness.examName}): নম্বর উঠেছে {toBn(moreReports.examReadiness.withMarks)}/{toBn(moreReports.examReadiness.totalStudents)} জন ({toBn(moreReports.examReadiness.studentsPct)}%) · বিষয় {toBn(moreReports.examReadiness.enteredSubjects)}/{toBn(moreReports.examReadiness.scheduledSubjects)}</p>
                    )}
                    <p className="text-[12px] font-semibold">ছুটি: অপেক্ষায় {toBn(moreReports.leaveSummary.pending)}টি · এই মাসে অনুমোদিত {toBn(moreReports.leaveSummary.approved)}টি · বাতিল {toBn(moreReports.leaveSummary.rejected)}টি</p>
                    <p className="text-[12px] font-semibold">নোটিশ: এই মাসে {toBn(moreReports.noticeSummary.thisMonth)}টি{moreReports.noticeSummary.urgent > 0 ? ` · জরুরি ${toBn(moreReports.noticeSummary.urgent)}টি` : ''}{moreReports.noticeSummary.latest ? ` · সর্বশেষ: ${moreReports.noticeSummary.latest}` : ''}</p>
                    {userRole !== 'cashier' && (
                      <p className="text-[12px] font-semibold">অসম্পূর্ণ তথ্য ({toBn(moreReports.incompleteInfo.total)} জনের মধ্যে): ফোন নেই {toBn(moreReports.incompleteInfo.phone)} · অভিভাবক নেই {toBn(moreReports.incompleteInfo.guardian)} · রোল নেই {toBn(moreReports.incompleteInfo.roll)} · জন্ম তারিখ নেই {toBn(moreReports.incompleteInfo.dob)}</p>
                    )}
                    {moreReports.calendarUpcoming.length > 0 && (
                      <p className="text-[12px] font-semibold">সামনের দিন: {moreReports.calendarUpcoming.map(ev => `${ev.label} (${toBn(ev.display)})`).join(' · ')}</p>
                    )}
                  </section>
                )}
                {userRole === 'parent' && (
                  <section className={`${premiumCardCls} p-5 space-y-2`}>
                    <h3 className={premiumSectionLabelCls}>সন্তানের অবস্থা</h3>
                    {moreReports.guardianSyllabus.map(g => (
                      <p key={g.childId} className="text-[12px] font-semibold">
                        সিলেবাস অগ্রগতি: {g.pct === null ? 'রেকর্ড নেই' : `${toBn(g.pct)}% (${toBn(g.done)}/${toBn(g.total)} ঘণ্টা)`}
                      </p>
                    ))}
                    <p className="text-[12px] font-semibold">নোটিশ: এই মাসে {toBn(moreReports.noticeSummary.thisMonth)}টি{moreReports.noticeSummary.latest ? ` · সর্বশেষ: ${moreReports.noticeSummary.latest}` : ''}</p>
                    {moreReports.calendarUpcoming.length > 0 && (
                      <p className="text-[12px] font-semibold">সামনের দিন: {moreReports.calendarUpcoming.map(ev => `${ev.label} (${toBn(ev.display)})`).join(' · ')}</p>
                    )}
                  </section>
                )}
              </div>
              {/* Every report the data can make (16 Dec, Sagor) — native
                  pages, grouped by side of the madrasa, not only money. */}
              {([
                ['হাজিরা ও উপস্থিতি', [
                  ['mobile_attendance_reports', 'হাজিরা রিপোর্ট'],
                  ['mobile_monthly_attendance', 'মাসিক হাজিরা শিট'],
                  ['mobile_absent', 'আজকের অনুপস্থিত তালিকা'],
                  ['staff_attendance', 'স্টাফ হাজিরা'],
                ]],
                ['একাডেমিক ও পরীক্ষা', [
                  ['mobile_results', 'ফলাফল ও মেধা তালিকা'],
                  ['mobile_exam_analytics', 'ফলাফল অ্যানালিটিক্স'],
                  ['mobile_tabulation', 'ট্যাবুলেশন শিট'],
                  ['mobile_exams', 'পরীক্ষা ও নম্বর এন্ট্রি'],
                  ['mobile_routine', 'ক্লাস রুটিন'],
                  ['mobile_syllabus', 'সিলেবাস ও পাঠ পরিকল্পনা'],
                ]],
                ['শিক্ষার্থী ও মানুষ', [
                  ['mobile_student_reports', 'শিক্ষার্থী রিপোর্ট'],
                  ['mobile_staff_analytics', 'জনবল অ্যানালিটিক্স'],
                  ['mobile_admissions', 'ভর্তির আবেদন'],
                  ['mobile_guardians', 'অভিভাবকের তথ্য'],
                  ['mobile_former', 'সাবেক শিক্ষার্থী'],
                  ['mobile_leaves', 'ছুটির রেকর্ড'],
                ]],
                ['অর্থ', [
                  ['mobile_finance_reports', 'আর্থিক রিপোর্ট'],
                  ['mobile_dues', 'বকেয়া আদায়'],
                  ['mobile_finance', 'হিসাব ও ফি'],
                  ['mobile_payroll', 'বেতন ও পে-রোল'],
                  ['mobile_welfare', 'ইসলামিক কল্যাণ'],
                ]],
              ] as const).map(([group, rows]) => (
              <section key={group} className={`${premiumCardCls} p-5 space-y-2`}>
                <h3 className={premiumSectionLabelCls}>{group}</h3>
                {rows.map(([tab, label]) => (
                  <button key={tab} type="button" onClick={() => handleOpenModule(tab)}
                    className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    <span className="text-[13px] font-bold">{label}</span>
                    <ChevronRight size={15} className="text-[#7a847e] shrink-0" />
                  </button>
                ))}
              </section>
              ))}
            </div>
          )}

          {/* ============ BATCH 3: SETTINGS HUB ============ */}
          {activeSubModule === 'mobile_settings' && (
            <div className="space-y-4">
              <section className={`${premiumCardCls} p-5 space-y-1.5`}>
                <h3 className={premiumSectionLabelCls}>প্রতিষ্ঠান</h3>
                <p className="text-[15px] font-black">{schoolProfile.nameBn || schoolProfile.name}</p>
                {!!schoolProfile.address && <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">{schoolProfile.address}</p>}
                {!!schoolProfile.phone && <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">{schoolProfile.phone}</p>}
                {!!schoolProfile.email && <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">{schoolProfile.email}</p>}
              </section>
              {/* Teacher home big button (Sagor, 17 Dec): principal/admin
                  picks what the teacher home button is right now. */}
              <section className={`${premiumCardCls} p-5 space-y-3`}>
                <h3 className={premiumSectionLabelCls}>শিক্ষকের হোম বাটন</h3>
                <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
                  শিক্ষকের হোমে এখন কোন বড় বাটন থাকবে, তা এখান থেকে ঠিক করুন।
                  {teacherHomeAction.isDefault ? ' এখনো কিছু বাছাই হয়নি — আপাতত নম্বর এন্ট্রি (বার্ষিক পরীক্ষা) চলছে।' : ''}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {TEACHER_HOME_PHASES.map(p => {
                    const active = (teacherHomePhaseDraft ?? teacherHomeAction.phase) === p.id;
                    return (
                      <button key={p.id} type="button" onClick={() => setTeacherHomePhaseDraft(p.id)}
                        className={`min-h-[48px] px-3 rounded-2xl text-[13px] font-black cursor-pointer border active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 ${active ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                        {isEn ? p.labelEn : p.labelBn}
                      </button>
                    );
                  })}
                </div>
                {(teacherHomePhaseDraft ?? teacherHomeAction.phase) !== 'off' && (
                  <div>
                    <label className={mobileLabelCls} htmlFor="teacher-home-exam">{isEn ? 'For which exam' : 'কোন পরীক্ষার জন্য'}</label>
                    <select id="teacher-home-exam" className={mobileInputCls}
                      value={teacherHomeExamDraft ?? teacherHomeAction.exam?.id ?? ''}
                      onChange={e => setTeacherHomeExamDraft(e.target.value)}>
                      {exams.filter(e => e.status !== 'ARCHIVED').map(e => (
                        <option key={e.id} value={e.id}>{e.nameBn || e.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {teacherHomeActionFailure && (
                  <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
                    <p className="text-[12px] font-bold text-[#92400e] dark:text-amber-200">{teacherHomeActionFailure}</p>
                    <button type="button" onClick={() => void saveTeacherHomeAction()} disabled={teacherHomeActionBusy}
                      className="min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-black cursor-pointer disabled:opacity-50">
                      {teacherHomeActionBusy ? (isEn ? 'Retrying…' : 'আবার চেষ্টা করা হচ্ছে…') : RETRY_LABEL}
                    </button>
                  </div>
                )}
                {teacherHomeActionSuccess && (
                  <p className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300">{teacherHomeActionSuccess}</p>
                )}
                <button type="button" onClick={() => void saveTeacherHomeAction()} disabled={teacherHomeActionBusy}
                  className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer disabled:opacity-50 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  {teacherHomeActionBusy ? (isEn ? 'Saving…' : 'সংরক্ষণ হচ্ছে…') : (isEn ? 'Save teacher home button' : 'শিক্ষকের হোম বাটন সংরক্ষণ করুন')}
                </button>
              </section>
              <section className={`${premiumCardCls} p-5 space-y-3`}>
                <h3 className={premiumSectionLabelCls}>আমার সেটিংস</h3>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] font-bold">Dark mode</span>
                  <button type="button" onClick={() => setDarkMode(!darkMode)} className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer ${darkMode ? 'brand-flat text-white' : 'bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10'}`}>
                    {darkMode ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] font-bold">ভাষা</span>
                  <div className="flex gap-1.5">
                    {(['bn', 'en'] as const).map(l => (
                      <button key={l} type="button" onClick={() => setLanguage(l)}
                        className={`min-h-[44px] px-4 rounded-full text-[12px] font-black cursor-pointer border ${language === l ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                        {l === 'bn' ? 'বাংলা' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[13px] font-bold mb-2">রঙ (accent)</p>
                  <div className="flex flex-wrap gap-2">
                    {ACCENT_THEMES.filter(t => CURATED_ACCENTS.includes(t.id)).map(t => (
                      <button key={t.id} type="button" aria-label={t.id} onClick={() => setAccentTheme(t.id)}
                        className={`w-11 h-11 rounded-full cursor-pointer border-2 ${accentTheme === t.id ? 'border-[#14201d] dark:border-white' : 'border-transparent'}`}
                        style={{ background: (t as any).primary || (t as any).color || '#0d9488' }} />
                    ))}
                  </div>
                </div>
                <button type="button" onClick={() => handleOpenModule('user_settings')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  আরও সেটিংস
                </button>
              </section>
              <section className={`${premiumCardCls} p-5 space-y-2`}>
                <h3 className={premiumSectionLabelCls}>সিস্টেম · ডেস্কটপে সম্পাদনা</h3>
                {([
                  ['settings', 'প্রতিষ্ঠান সেটিংস সম্পাদনা'],
                  ['branding_settings', 'ব্র্যান্ডিং'],
                  ['system_diagnostics', 'সিস্টেম ডায়াগনস্টিকস'],
                ] as const).map(([tab, label]) => (
                  <button key={tab} type="button" onClick={() => openDesktopModule(tab)}
                    className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    <span className="text-[13px] font-bold">{label}</span>
                    <ChevronRight size={15} className="text-[#7a847e] shrink-0" />
                  </button>
                ))}
                <button type="button" onClick={() => openDesktopModule('backup_recovery')}
                  className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  <span className="text-[13px] font-bold">ব্যাকআপ কেন্দ্র</span>
                  <ChevronRight size={15} className="text-[#7a847e] shrink-0" />
                </button>
                {(isAdmin || isSuperAdmin) && (
                  <button type="button" onClick={() => openDesktopModule('recycle_bin')}
                    className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    <span className="text-[13px] font-bold">রিসাইকেল বিন</span>
                    <ChevronRight size={15} className="text-[#7a847e] shrink-0" />
                  </button>
                )}
              </section>
            </div>
          )}

          {/* ============ BATCH 3: PORTALS HUB ============ */}
          {activeSubModule === 'mobile_portals' && (() => {
            const pendingApps = getAdmissionApplications().filter(a => a.status === 'pending' || a.status === 'interview_called').length;
            return (
              <div className="space-y-4">
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>অভিভাবক পোর্টাল</h3>
                  <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">অভিভাবক ছাত্রের আইডি ও PIN দিয়ে ঢুকে ফলাফল, হাজিরা ও ফি দেখেন।</p>
                  <button type="button" onClick={() => openDesktopModule('guardian_portal')} className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    অফিস প্রিভিউ — অভিভাবক এটা দেখে না
                  </button>
                </section>
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>অনলাইন ভর্তি</h3>
                  <p className="text-[13px] font-bold">অপেক্ষমাণ আবেদন: <span className={premiumNumberCls}>{toBn(pendingApps)}টি</span></p>
                  <button type="button" onClick={() => handleOpenModule('mobile_admissions')} className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                    ভর্তি আবেদন দেখুন
                  </button>
                </section>
                <section className={`${premiumCardCls} p-5 space-y-2`}>
                  <h3 className={premiumSectionLabelCls}>আরও সেবা · ডেস্কটপে</h3>
                  {([
                    ['public_web_results', 'পাবলিক ফলাফল'],
                    ['sms_gateway', 'SMS গেটওয়ে'],
                    ['boarding_mess', 'হোস্টেল/মেস'],
                    ['islamic_welfare', 'ইসলামিক কল্যাণ'],
                  ] as const).map(([tab, label]) => (
                    <button key={tab} type="button" onClick={() => openDesktopModule(tab)}
                      className="w-full min-h-[48px] flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150">
                      <span className="text-[13px] font-bold">{label}</span>
                      <ChevronRight size={15} className="text-[#7a847e] shrink-0" />
                    </button>
                  ))}
                </section>
              </div>
            );
          })()}

          {/* ============ BATCH 3: ADMISSION APPLICATIONS ============ */}
          {activeSubModule === 'mobile_admissions' && (() => {
            void admissionsVersion;
            const rank = (st: string) => st === 'pending' ? 0 : st === 'interview_called' ? 1 : st === 'approved' ? 2 : 3;
            const apps = getAdmissionApplications()
              .filter(a => a.status !== 'deleted')
              .sort((a, b) => rank(a.status) - rank(b.status) || String(b.appliedDate).localeCompare(String(a.appliedDate)));
            const statusLabel: Record<string, string> = {
              pending: 'অপেক্ষমাণ', interview_called: 'সাক্ষাৎকারে ডাকা হয়েছে',
              approved: 'অনুমোদিত', rejected: 'বাতিল', admitted: 'ভর্তি হয়েছে',
            };
            const decide = (id: string, status: 'approved' | 'rejected') => {
              updateAdmissionApplicationStatus(id, status);
              setAdmissionsVersion(v => v + 1);
            };
            return (
              <div className="space-y-3">
                {apps.length === 0 && <p className="text-xs font-semibold text-[#7a847e] dark:text-slate-400">কোনো আবেদন নেই।</p>}
                {apps.map(a => (
                  <section key={a.id} className={`${premiumCardCls} p-5 space-y-2`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-black truncate">{a.applicantNameBn || a.applicantName}</p>
                        <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
                          {a.applicationNo || ''} · {a.desiredClass} · {a.appliedDate}
                        </p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${premiumIconChipCls}`}>{statusLabel[a.status] || a.status}</span>
                    </div>
                    <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
                      অভিভাবক: {a.fatherNameBn || a.fatherName} · {a.guardianPhone}
                    </p>
                    {(a.status === 'pending' || a.status === 'interview_called') && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button type="button" onClick={() => decide(a.id, 'approved')} className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">অনুমোদন</button>
                        <button type="button" onClick={() => setPendingReject({ kind: 'admission', id: a.id, label: a.applicantNameBn || a.applicantName })} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">বাতিল</button>
                      </div>
                    )}
                    {a.status === 'approved' && (
                      <button type="button" onClick={() => openDesktopModule('admission_applications')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                        ভর্তি সম্পন্ন করুন · ডেস্কটপে সম্পাদনা
                      </button>
                    )}
                  </section>
                ))}
              </div>
            );
          })()}

          {/* ============ 15 DEC: NAMED-OPTION PAGES ============ */}
          {activeSubModule === 'mobile_admission_form' && (
            <div className="space-y-4">
              {!canManageStudents ? (
                <section className={`${premiumCardCls} p-6 text-center text-sm font-bold text-[#7a847e] dark:text-slate-400`}>
                  {isEn ? 'You do not have permission to admit students.' : 'শিক্ষার্থী ভর্তির অনুমতি আপনার নেই।'}
                </section>
              ) : (
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>{editingStudentId ? (isEn ? 'Edit student' : 'শিক্ষার্থী সম্পাদনা') : (isEn ? 'New admission' : 'নতুন ভর্তি')}</h3>
                  {editingStudentId && (() => {
                    const editing = students.find(s => s.id === editingStudentId);
                    return editing?.studentId ? (
                      <p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">ID: {toBn(editing.studentId)} · {isEn ? 'ID will not change' : 'আইডি বদলাবে না'}</p>
                    ) : null;
                  })()}
                  {admError && (
                    <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">{admError}</div>
                  )}
                  {admissionCloudFailure && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                      <span>{admissionCloudFailure}</span>
                      <button type="button" onClick={() => void retryMobileAdmissionSync()} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">{RETRY_LABEL}</button>
                    </div>
                  )}
                  <div>
                    <label className={mobileLabelCls}>শিক্ষার্থীর নাম (বাংলা) *</label>
                    <input value={admNameBn} onChange={e => { setAdmNameBn(e.target.value); setAdmGender(autoGenderForForm(e.target.value, admNameEn, admGender, admGenderTouched)); }} className={mobileInputCls} placeholder="যেমন: মোঃ রাফি" />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>শিক্ষার্থীর নাম (English)</label>
                    <input value={admNameEn} onChange={e => { setAdmNameEn(e.target.value); setAdmGender(autoGenderForForm(admNameBn, e.target.value, admGender, admGenderTouched)); }} className={mobileInputCls} placeholder="e.g. Md. Rafi" />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>শ্রেণি *</label>
                    <div className="flex flex-wrap gap-1.5">
                      {classes.filter(c => c.status !== 'INACTIVE').map(c => (
                        <button key={c.id || c.name} type="button" onClick={() => setAdmClass(c.name)}
                          className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${admClass === c.name ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={mobileLabelCls}>{editingStudentId ? 'রোল' : 'রোল (খালি = পরের ফাঁকা)'}</label>
                      <input value={admRoll} onChange={e => setAdmRoll(e.target.value)} inputMode="numeric" className={mobileInputCls} placeholder={admClass ? toBn(nextFreeRoll(students, admClass)) : '—'} />
                    </div>
                    <div>
                      <label className={mobileLabelCls}>জন্ম তারিখ</label>
                      <input type="date" value={admDob} onChange={e => setAdmDob(e.target.value)} className={mobileInputCls} />
                    </div>
                  </div>
                  <div>
                    <label className={mobileLabelCls}>লিঙ্গ{!admGender ? ' — নামে দ্বিধা, নিজে বাছুন' : ' (নাম থেকে বসেছে, বদলাতে পারবেন)'}</label>
                    <div className="flex flex-wrap gap-1.5">
                      {([['male', 'ছেলে'], ['female', 'মেয়ে'], ['other', 'অন্যান্য']] as const).map(([v, label]) => (
                        <button key={v} type="button" onClick={() => { setAdmGender(v); setAdmGenderTouched(true); }}
                          className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${admGender === v ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className={mobileLabelCls}>অভিভাবকের নাম</label>
                    <input value={admGuardian} onChange={e => setAdmGuardian(e.target.value)} className={mobileInputCls} />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>অভিভাবকের মোবাইল</label>
                    <input value={admPhone} onChange={e => setAdmPhone(e.target.value)} inputMode="tel" className={mobileInputCls} placeholder="01XXXXXXXXX" />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>{editingStudentId ? 'মাসিক ফি (খালি = আগের ফি থাকবে)' : 'মাসিক ফি (খালি = শ্রেণির ফি)'}</label>
                    <input value={admFee} onChange={e => setAdmFee(e.target.value)} inputMode="numeric" className={mobileInputCls}
                      placeholder={admClass ? `৳${toBn(classFeeBase(feeStructures.find(f => f.classLevel === admClass), feeTypes).toLocaleString('en-IN'))}` : '—'} />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>কার মাধ্যমে এলো (শিক্ষক)</label>
                    <select value={admReferredBy} onChange={e => setAdmReferredBy(e.target.value)} className={mobileInputCls}>
                      <option value="">— কেউ নয় / জানা নেই —</option>
                      {teachers.filter((t: any) => t.status !== 'INACTIVE').map((t: any) => (
                        <option key={t.id} value={t.id}>{t.nameBn || t.name}{t.designation ? ` · ${t.designation}` : ''}</option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
                    {editingStudentId
                      ? 'বাবা-মায়ের নাম, ছাড়/ফান্ডসহ বিস্তারিত তথ্য ডেস্কটপে সম্পাদনা করা যাবে।'
                      : `আইডি স্বয়ংক্রিয় হবে (${toBn(new Date().getFullYear())} + রোল)। ছাড়/ফান্ডসহ বিস্তারিত তথ্য পরে ডেস্কটপে সম্পাদনা করা যাবে।`}
                  </p>
                  <button type="button" disabled={admSaving || !!pendingAdmissionSave} onClick={() => void handleMobileAdmissionSubmit()}
                    className="w-full min-h-[52px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                    {admSaving ? 'সংরক্ষণ হচ্ছে…' : editingStudentId ? 'পরিবর্তন সংরক্ষণ করুন' : 'ভর্তি সম্পন্ন করুন'}
                  </button>
                </section>
              )}
            </div>
          )}

          {activeSubModule === 'mobile_teacher_form' && (
            <div className="space-y-4">
              <section className={`${premiumCardCls} p-5 space-y-3`}>
                <h3 className={premiumSectionLabelCls}>{editingTeacherId ? 'শিক্ষক সম্পাদনা' : 'নতুন শিক্ষক / কর্মী'}</h3>
                {tchError && (
                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold">{tchError}</div>
                )}
                {teacherCloudFailure && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">{teacherCloudFailure}</div>
                )}
                <div>
                  <label className={mobileLabelCls}>নাম (বাংলা) *</label>
                  <input value={tchNameBn} onChange={e => setTchNameBn(e.target.value)} className={mobileInputCls} />
                </div>
                <div>
                  <label className={mobileLabelCls}>নাম (English)</label>
                  <input value={tchNameEn} onChange={e => setTchNameEn(e.target.value)} className={mobileInputCls} />
                </div>
                <div>
                  <label className={mobileLabelCls}>পদবি</label>
                  <select value={tchDesignation} onChange={e => setTchDesignation(e.target.value)} className={mobileInputCls}>
                    {DESIGNATION_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.labelBn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={mobileLabelCls}>মোবাইল</label>
                  <input value={tchPhone} onChange={e => setTchPhone(e.target.value)} inputMode="tel" className={mobileInputCls} placeholder="01XXXXXXXXX" />
                </div>
                <div>
                  <label className={mobileLabelCls}>আসল ইমেইল (লগইনের জন্য) *</label>
                  <input value={tchEmail} onChange={e => setTchEmail(e.target.value)} inputMode="email" className={mobileInputCls} placeholder="name@gmail.com" />
                </div>
                {!editingTeacherId && (
                  <div>
                    <label className={mobileLabelCls}>পাসওয়ার্ড (খালি রাখা যাবে)</label>
                    <input type="password" value={tchPassword} onChange={e => setTchPassword(e.target.value)} className={mobileInputCls} autoComplete="new-password" />
                  </div>
                )}
                <div>
                  <label className={mobileLabelCls}>দায়িত্বপ্রাপ্ত শ্রেণি</label>
                  <div className="flex flex-wrap gap-1.5">
                    {classes.filter(c => c.status !== 'INACTIVE').map(c => {
                      const on = tchClasses.includes(c.name);
                      return (
                        <button key={c.id || c.name} type="button"
                          onClick={() => setTchClasses(cur => on ? cur.filter(x => x !== c.name) : [...cur, c.name])}
                          className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${on ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
                  {editingTeacherId
                    ? 'কর্মী কোড আগেরটাই থাকবে। বিষয় বণ্টন ডেস্কটপে করা যাবে।'
                    : `কর্মী কোড স্বয়ংক্রিয় হবে (${nextEmployeeCode(teachers, trashBin as any)})। বিষয় বণ্টন পরে ডেস্কটপে করা যাবে।`}
                </p>
                <button type="button" disabled={tchSaving} onClick={() => void handleMobileTeacherSubmit()}
                  className="w-full min-h-[52px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                  {tchSaving ? 'সংরক্ষণ হচ্ছে…' : editingTeacherId ? 'পরিবর্তন সংরক্ষণ করুন' : 'শিক্ষক যোগ করুন'}
                </button>
              </section>
            </div>
          )}

          {activeSubModule === 'mobile_absent' && (() => {
            const now = new Date();
            const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const absentRecs = (dailyStudentAttendance || []).filter(r => r.date === todayStr && r.status === 'ABSENT');
            const rows = absentRecs
              .map(r => students.find(s => s.id === r.studentId || s.studentId === r.studentId))
              .filter(Boolean) as Student[];
            const takenToday = (dailyStudentAttendance || []).some(r => r.date === todayStr);
            return (
              <div className="space-y-3">
                <section className={`${premiumCardCls} p-5 text-center space-y-1`}>
                  <p className={premiumSectionLabelCls}>আজ অনুপস্থিত</p>
                  <p className={`text-[28px] font-black ${premiumNumberCls}`}>{takenToday ? `${toBn(rows.length)} জন` : '—'}</p>
                  {!takenToday && <p className="text-xs font-bold text-[#7a847e] dark:text-slate-400">আজ হাজিরা নেওয়া হয়নি</p>}
                </section>
                {rows.map(st => (
                  <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
                    <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">{(st.nameBn || st.name || 'শ').charAt(0)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{st.nameBn || st.name}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">{st.classLevel} · রোল {toBn(st.roll || st.rollNumber || '—')}{st.guardianName ? ` · ${st.guardianName}` : ''}</p>
                    </div>
                    {st.guardianPhone ? (
                      <a href={`tel:${st.guardianPhone}`} aria-label="কল করুন" className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 ${premiumIconChipCls}`}><Phone size={15} /></a>
                    ) : (
                      <span className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400 shrink-0">ফোন নেই</span>
                    )}
                  </article>
                ))}
                {takenToday && rows.length === 0 && (
                  <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">আজ কেউ অনুপস্থিত নেই।</p>
                )}
              </div>
            );
          })()}

          {activeSubModule === 'mobile_guardians' && (() => {
            const q = mobileSearch.trim().toLowerCase();
            const byKey = new Map<string, { name: string; phone: string; children: Student[] }>();
            students.filter(s => isStudentActive(s)).forEach(s => {
              const phone = String(s.guardianPhone || '').trim();
              const name = s.guardianName || '';
              if (!phone && !name) return;
              const key = phone || name;
              const cur = byKey.get(key) || { name, phone, children: [] };
              cur.children.push(s);
              byKey.set(key, cur);
            });
            const rows = [...byKey.values()]
              .filter(g => !q || g.name.toLowerCase().includes(q) || g.phone.includes(q)
                || g.children.some(c => String(c.nameBn || c.name || '').toLowerCase().includes(q)))
              .sort((a, b) => a.name.localeCompare(b.name, 'bn'));
            return (
              <div className="space-y-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                  <input value={mobileSearch} onChange={e => setMobileSearch(e.target.value)}
                    placeholder="অভিভাবক, শিক্ষার্থী বা মোবাইল দিয়ে খুঁজুন..."
                    className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]" />
                </div>
                <p className={premiumSectionLabelCls}>অভিভাবক {toBn(rows.length)} জন</p>
                {rows.slice(0, 100).map(g => (
                  <article key={g.phone || g.name} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
                    <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">{(g.name || 'অ').charAt(0)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{g.name || 'নাম নেই'}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">
                        {g.phone ? toBn(g.phone) : 'ফোন নম্বর নেই'} · {g.children.map(c => `${c.nameBn || c.name} (${c.classLevel})`).join(', ')}
                      </p>
                    </div>
                    {g.phone && (
                      <a href={`tel:${g.phone}`} aria-label="কল করুন" className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 ${premiumIconChipCls}`}><Phone size={15} /></a>
                    )}
                  </article>
                ))}
                {rows.length === 0 && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">কোনো অভিভাবক পাওয়া যায়নি।</p>}
              </div>
            );
          })()}

          {activeSubModule === 'mobile_former' && (() => {
            const rows = students.filter(s => s.isFormer || s.status === 'Former');
            return (
              <div className="space-y-3">
                <p className={premiumSectionLabelCls}>সাবেক শিক্ষার্থী {toBn(rows.length)} জন</p>
                {rows.slice(0, 100).map(st => (
                  <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
                    <span className="w-11 h-11 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 font-bold flex items-center justify-center text-sm shrink-0">{(st.nameBn || st.name || 'শ').charAt(0)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{st.nameBn || st.name}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">
                        {st.classLevel} · রোল {toBn(st.roll || st.rollNumber || '—')}{st.studentId ? ` · ID ${toBn(st.studentId)}` : ''}{st.leavingDate ? ` · ছেড়েছেন ${toBn(st.leavingDate)}` : ''}
                      </p>
                    </div>
                  </article>
                ))}
                {rows.length === 0 && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">কোনো সাবেক শিক্ষার্থী নেই।</p>}
                <button type="button" onClick={() => openDesktopModule('former_students')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  ফিরিয়ে আনা/সম্পাদনা · ডেস্কটপে সম্পাদনা
                </button>
              </div>
            );
          })()}

          {activeSubModule === 'mobile_class_students' && (() => {
            const classNames = classes.filter(c => c.status !== 'INACTIVE').map(c => c.name);
            const active = mobileListClass && classNames.includes(mobileListClass) ? mobileListClass : (classNames[0] || '');
            const rows = students.filter(s => isStudentActive(s) && s.classLevel === active)
              .sort((a, b) => (Number(toAsciiDigits(a.roll || a.rollNumber || '')) || 999) - (Number(toAsciiDigits(b.roll || b.rollNumber || '')) || 999));
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {classNames.map(name => (
                    <button key={name} type="button" onClick={() => setMobileListClass(name)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${active === name ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {name} · {toBn(students.filter(s => isStudentActive(s) && s.classLevel === name).length)}
                    </button>
                  ))}
                </div>
                <p className={premiumSectionLabelCls}>{active} · {toBn(rows.length)} জন</p>
                {rows.map(st => (
                  <button key={st.id} type="button" onClick={() => { setSelectedMobileStudent(st); handleOpenModule('students'); }}
                    className={`${premiumCardCls} w-full p-4 flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
                    <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-[13px] shrink-0">{toBn(st.roll || st.rollNumber || '—')}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{st.nameBn || st.name}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">{st.studentId ? `ID ${toBn(st.studentId)}` : ''}{st.guardianPhone ? ` · ${toBn(st.guardianPhone)}` : ' · ফোন নম্বর নেই'}</p>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-[#7a847e]" />
                  </button>
                ))}
                {rows.length === 0 && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">এই শ্রেণিতে শিক্ষার্থী নেই।</p>}
              </div>
            );
          })()}

          {activeSubModule === 'mobile_profile_search' && (() => {
            const q = mobileSearch.trim().toLowerCase();
            const rows = q ? students.filter(s =>
              String(s.nameBn || '').includes(mobileSearch.trim())
              || String(s.name || '').toLowerCase().includes(q)
              || String(s.studentId || '').toLowerCase().includes(q)
              || String(s.roll || s.rollNumber || '') === q
            ).slice(0, 30) : [];
            return (
              <div className="space-y-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
                  <input value={mobileSearch} onChange={e => setMobileSearch(e.target.value)}
                    placeholder="নাম, আইডি বা রোল দিয়ে খুঁজুন..."
                    className="w-full pl-10 pr-3 py-3 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 rounded-2xl text-xs font-medium placeholder:text-[#8a93a8] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]" />
                </div>
                {!q && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">শিক্ষার্থীর নাম বা আইডি লিখুন।</p>}
                {rows.map(st => (
                  <button key={st.id} type="button"
                    onClick={() => { const id = st.studentId || st.id; if (onOpenStudentProfile && id) { onOpenStudentProfile(String(id)); setActiveSubModule('student_profile'); } }}
                    className={`${premiumCardCls} w-full p-4 flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
                    <span className="w-11 h-11 rounded-full brand-flat text-white font-bold flex items-center justify-center text-sm shrink-0">{(st.nameBn || st.name || 'শ').charAt(0)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{st.nameBn || st.name}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">{st.classLevel} · রোল {toBn(st.roll || st.rollNumber || '—')}{st.studentId ? ` · ID ${toBn(st.studentId)}` : ''}</p>
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-[#7a847e]" />
                  </button>
                ))}
                {q && rows.length === 0 && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">কোনো শিক্ষার্থী পাওয়া যায়নি।</p>}
              </div>
            );
          })()}

          {activeSubModule === 'mobile_classes' && (
            <div className="space-y-3">
              {classCloudFailure && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">{classCloudFailure}</div>
              )}
              <p className={premiumSectionLabelCls}>শ্রেণি {toBn(classes.filter(c => c.status !== 'INACTIVE').length)}টি</p>
              {classes.filter(c => c.status !== 'INACTIVE')
                .sort((a, b) => (a.order || 0) - (b.order || 0))
                .map(c => (
                  <article key={c.id || c.name} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}><LayoutGrid size={17} /></span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{c.name}{c.nameBn ? ` · ${c.nameBn}` : ''}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400">
                        {toBn(students.filter(s => isStudentActive(s) && s.classLevel === c.name).length)} জন শিক্ষার্থী · {toBn(subjects.filter(su => su.status !== 'INACTIVE' && su.classLevel === c.name).length)}টি বিষয়
                      </p>
                    </div>
                  </article>
                ))}
              {!showClassForm ? (
                <button type="button" onClick={() => setShowClassForm(true)} className="w-full min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  + নতুন শ্রেণি যোগ করুন
                </button>
              ) : (
                <section className={`${premiumCardCls} p-5 space-y-3`}>
                  <h3 className={premiumSectionLabelCls}>নতুন শ্রেণি</h3>
                  <div>
                    <label className={mobileLabelCls}>শ্রেণির নাম (English) *</label>
                    <input value={clsName} onChange={e => setClsName(e.target.value)} className={mobileInputCls} placeholder="e.g. Class 6" />
                  </div>
                  <div>
                    <label className={mobileLabelCls}>শ্রেণির নাম (বাংলা)</label>
                    <input value={clsNameBn} onChange={e => setClsNameBn(e.target.value)} className={mobileInputCls} placeholder="যেমন: ষষ্ঠ শ্রেণি" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={clsSaving} onClick={() => void handleMobileClassSubmit()} className="min-h-[48px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 disabled:opacity-50">
                      {clsSaving ? 'সংরক্ষণ হচ্ছে…' : 'শ্রেণি যোগ করুন'}
                    </button>
                    <button type="button" onClick={() => setShowClassForm(false)} className="min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">বন্ধ করুন</button>
                  </div>
                </section>
              )}
              <button type="button" onClick={() => openDesktopModule('class_section_setup')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                শাখা সমন্বয় · ডেস্কটপে সম্পাদনা
              </button>
            </div>
          )}

          {activeSubModule === 'mobile_finance_reports' && (
            <div className="space-y-4">
              <section className={`${premiumCardCls} p-5 space-y-3`}>
                <h3 className={premiumSectionLabelCls}>এই মাসের হিসাব</h3>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">আয়</p>
                    <p className="text-[17px] font-black tabular-nums text-[#059669] dark:text-emerald-300">৳{toBn(principalMonthSummary.income.toLocaleString('en-IN'))}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">ব্যয়</p>
                    <p className="text-[17px] font-black tabular-nums text-[#dc2626] dark:text-rose-300">৳{toBn(principalMonthSummary.expense.toLocaleString('en-IN'))}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">নিট</p>
                    <p className={`text-[17px] font-black ${premiumNumberCls}`}>৳{toBn(principalMonthSummary.net.toLocaleString('en-IN'))}</p></div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-center pt-1">
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">মোট বকেয়া</p>
                    <p className="text-[17px] font-black tabular-nums text-[#dc2626] dark:text-rose-300">৳{toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}</p></div>
                  <div><p className="text-[11px] font-bold text-[#7a847e] dark:text-slate-400">বকেয়াদার</p>
                    <p className={`text-[17px] font-black ${premiumNumberCls}`}>{toBn(allDuesSummary.profiles.filter(p => p.dueThisMonth > 0).length)} জন</p></div>
                </div>
              </section>
              <AverageTuitionFeeCard students={students} feeStructures={feeStructures} feeTypes={feeTypes} />
              <button type="button" onClick={() => openDesktopModule('finance_reports')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                বিস্তারিত আর্থিক রিপোর্ট · ডেস্কটপে
              </button>
            </div>
          )}

          {activeSubModule === 'mobile_results' && (() => {
            const exam = exams.find(e => e.id === mobileResultsExam) || exams[exams.length - 1] || null;
            const classNames = classes.filter(c => c.status !== 'INACTIVE').map(c => c.name);
            const active = mobileResultsClass && classNames.includes(mobileResultsClass) ? mobileResultsClass : (classNames[0] || '');
            const classSubs = subjects.filter(su => su.status !== 'INACTIVE' && su.classLevel === active);
            const rows = exam ? students.filter(s => isStudentActive(s) && s.classLevel === active)
              .map(st => {
                const subjectIds = new Set<string>(classSubs.map(su => su.id));
                const has = studentCountedInExamResults(marks, st.id, exam.id, subjectIds);
                const sat = studentAppearedInExam(marks, st.id, exam.id, subjectIds);
                const absent = !has && studentAbsentSubjectCount(marks, st.id, exam.id, subjectIds) > 0;
                return { st, has, sat, absent, res: calculateTotalGPA(classSubs, marks, st.id, exam.id, st.group, exams) };
              })
              .sort((a, b) => Number(b.has) - Number(a.has) || compareMeritOrder(a.res, b.res, active)) : [];
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {exams.map(e => (
                    <button key={e.id} type="button" onClick={() => setMobileResultsExam(e.id)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${exam?.id === e.id ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {e.nameBn || e.name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {classNames.map(name => (
                    <button key={name} type="button" onClick={() => setMobileResultsClass(name)}
                      className={`min-h-[40px] px-3.5 rounded-full text-[12px] font-black cursor-pointer border ${active === name ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                      {name}
                    </button>
                  ))}
                </div>
                {!exam && <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">কোনো পরীক্ষা নেই।</p>}
                {exam && rows.map(({ st, has, sat, absent, res }, i) => (
                  <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
                    <span className="w-10 h-10 rounded-full brand-flat text-white font-bold flex items-center justify-center text-[13px] shrink-0">{has ? toBn(i + 1) : '—'}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate">{st.nameBn || st.name}</p>
                      <p className="text-[11px] text-[#7a847e] dark:text-slate-400 truncate">রোল {toBn(st.roll || st.rollNumber || '—')}{has ? ` · মোট ${toBn(res.totalMarks)}` : absent ? (sat ? ' · বেশি অনুপস্থিত' : ' · পরীক্ষা দেয়নি') : ' · নম্বর নেই'}</p>
                    </div>
                    {has ? (
                      <span className={`text-[12px] font-black px-2.5 py-1 rounded-full shrink-0 ${res.isFail ? 'bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300' : 'bg-[#d1fae5] dark:bg-emerald-500/15 text-[#065f46] dark:text-emerald-300'}`}>
                        GPA {toBn(res.gpa.toFixed(2))}
                      </span>
                    ) : absent ? (
                      <span className="text-[12px] font-black px-2.5 py-1 rounded-full shrink-0 bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300">{sat ? 'বেশি অনুপস্থিত' : 'পরীক্ষা দেয়নি'}</span>
                    ) : null}
                  </article>
                ))}
                <button type="button" onClick={() => openDesktopModule('results')} className="w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  মার্কশিট ছাপানো · ডেস্কটপে
                </button>
              </div>
            );
          })()}

          {activeSubModule === 'mobile_calendar' && (
            <AcademicCalendarView variant="mobile" />
          )}

          {activeSubModule === 'mobile_diary' && (() => {
            const now = new Date();
            const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            let admissions: { status?: string }[] | undefined;
            try { admissions = getAdmissionApplications(); } catch { admissions = undefined; }
            const seatPlans = exams.map(e => { try { return readSeatPlanCache(e.id); } catch { return null; } }).filter(Boolean) as any[];
            const diary = buildPrincipalDiary({
              today, students, teachers, classes,
              attendanceRecords: dailyStudentAttendance,
              staffLeaves, admissionApplications: admissions,
              pendingMembers, exams, subjects, marks, examSubjectAssignments,
              classTeacherAssignments, seatPlans: seatPlans.length ? seatPlans : undefined, notices,
              teacherEvaluations,
              calendarEvents,
              duesSummary: allDuesSummary as any,
            });
            const doorMap: Record<string, string> = {
              attendance: 'attendance', leaves: 'staff_leaves', admissions: 'admission_applications',
              staff: 'staff', exams: 'exam_settings', marks: 'marks', dues: 'mobile_dues',
              finance: 'finance', students: 'students', teachers: 'staff',
              seatplan: 'exam_settings', notices: 'notice_board', routine: 'class_routine',
              evaluation: 'teacher_evaluation', calendar: 'academic_calendar',
            };
            return (
              <PrincipalDiary
                diary={diary}
                onDoor={(door) => handleOpenModule(doorMap[door] || 'dashboard')}
                summary={[
                  { labelBn: 'শিক্ষার্থী', valueBn: toBn(students.filter((x: any) => x.status === 'Active' || x.status === 'active').length) },
                  { labelBn: 'মোট বকেয়া', valueBn: `৳${toBn(allDuesSummary.totalDue.toLocaleString('en-IN'))}` },
                  { labelBn: 'করণীয়', valueBn: toBn(diary.todos.length) },
                ]}
              />
            );
          })()}

          {activeSubModule === 'mobile_tc' && <TcPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_teacher_assignment' && <TeacherAssignmentPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_staff_assignments' && <StaffAssignmentsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_payroll' && <PayrollPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_fee_structure' && <FeeStructurePage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_my_settings' && <MySettingsPage onDesktop={openDesktopModule} onLogout={onLogout} />}
          {activeSubModule === 'mobile_branding' && <BrandingPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_sms_gateway' && <SmsGatewayPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_result_sms' && <ResultSmsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_syllabus' && <SyllabusPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_promotion' && <PromotionPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_student_reports' && <StudentReportsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_student_id_cards' && <StudentIdCardsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_staff_id_cards' && <StaffIdCardsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_monthly_attendance' && <MonthlyAttendanceSheetPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_sync_exam_attendance' && <SyncExamAttendancePage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_attendance_reports' && <AttendanceReportsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_blank_marksheet' && <BlankMarksheetPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_tabulation' && <TabulationSheetPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_web_results' && <WebResultsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_exam_analytics' && <ExamAnalyticsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_public_results' && <PublicWebResultsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_staff_analytics' && <StaffAnalyticsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_recycle_bin' && <RecycleBinPageMobile onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_superadmin_audit' && <SuperadminAuditPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_diagnostics' && <DiagnosticsPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_backup' && <BackupPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_boarding' && <BoardingMessPage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_welfare' && <IslamicWelfarePage onDesktop={openDesktopModule} />}
          {activeSubModule === 'mobile_teacher_evaluation' && <TeacherEvaluationPage />}

          {/* ============ PASSTHROUGH (shared desktop modules) ============ */}
          {!NATIVE_MODULES.includes(activeSubModule) && (
            <div
              key={activeSubModule === 'guardian_portal' ? `guardian-portal-${guardianPortalKey}` : 'module-passthrough'}
              className="w-full max-w-full overflow-x-hidden space-y-3"
            >
              {renderModuleContent ? renderModuleContent(activeSubModule) : null}
            </div>
          )}
          </ServerDataGate>
        </main>

        {BottomNav}
        {MoreSheet}
      </div>
    );
  }

  // -------------------------------------------------------------
  // ALL MODULES DIRECTORY (Job 4) — principal-only hub
  // -------------------------------------------------------------
  if (showAllModules) {
    return (
      <div className={`min-h-screen ${premiumPageCls} flex flex-col pb-24`}>
        <header className={`sticky top-0 z-40 ${premiumHeaderCls} px-4 py-3 flex items-center justify-between`}>
          <button
            onClick={goHome}
            className="flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#14201d] dark:text-slate-200 text-xs font-bold cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150"
          >
            <ArrowLeft size={15} />
            <span>হোম</span>
          </button>
          <div className="flex-1 min-w-0 flex flex-col items-center px-2">
            <span className="text-sm font-black text-[#14201d] dark:text-white truncate max-w-[180px]">সব মডিউল</span>
            <span className="text-[10px] text-[#8a93a8]">{schoolProfile.nameBn || schoolProfile.name}</span>
          </div>
          <SyncStatusDot />
          <button
            type="button"
            onClick={() => { setShowAllModules(false); window.scrollTo(0, 0); setShowProfile(true); }}
            aria-label={isEn ? 'My profile' : 'আমার প্রোফাইল'}
            title={isEn ? 'My profile' : 'আমার প্রোফাইল'}
            className="w-11 h-11 rounded-2xl brand-flat text-white font-bold flex items-center justify-center text-sm cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 shrink-0"
          >
            {initialLetter}
          </button>
        </header>

        <main className="flex-1 px-5 py-6 space-y-8 anim-fade">
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a93a8]" />
            <input
              type="search"
              value={moduleSearch}
              onChange={e => setModuleSearch(e.target.value)}
              placeholder="মডিউল খুঁজুন…"
              aria-label="মডিউল খুঁজুন"
              className="w-full min-h-[52px] rounded-[20px] bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 pl-11 pr-4 text-sm font-semibold outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand-ring)]/30 placeholder:text-[#9aa39d]"
            />
          </div>
          <ServerDataGate dataNameBn="মডিউল তথ্য" dataNameEn="Module data">
          {ALL_MODULE_GROUPS.map(group => {
            const q = moduleSearch.trim().toLowerCase();
            const items = group.items.filter(item =>
              !q || item.label.toLowerCase().includes(q) || item.tab.replace(/_/g, ' ').includes(q) || group.title.toLowerCase().includes(q));
            if (items.length === 0) return null;
            const oddCount = items.length % 2 === 1;
            return (
              <section key={group.title} className="space-y-3">
                <h2 className={`${premiumSectionLabelCls} px-1`}>{group.title}</h2>
                <div className="grid grid-cols-2 gap-2.5">
                  {items.map((item, idx) => {
                    const ItemIcon = item.icon;
                    const isLastOdd = oddCount && idx === group.items.length - 1;
                    return (
                      <button
                        key={item.tab}
                        type="button"
                        onClick={() => item.tab === 'dashboard' ? goHome() : handleOpenModule(item.tab)}
                        className={`relative flex items-center gap-3 p-4 ${premiumCardCls} min-h-[68px] text-left cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 ${isLastOdd ? 'col-span-2' : ''}`}
                      >
                        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
                          <ItemIcon size={19} />
                        </span>
                        <span className="text-[13.5px] font-semibold flex-1">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {moduleSearch.trim() && ALL_MODULE_GROUPS.every(g => g.items.filter(item =>
            item.label.toLowerCase().includes(moduleSearch.trim().toLowerCase()) ||
            item.tab.replace(/_/g, ' ').includes(moduleSearch.trim().toLowerCase())).length === 0) && (
            <p className="text-center text-sm text-[#8a93a8] py-8">কিছু পাওয়া যায়নি</p>
          )}
          </ServerDataGate>
        </main>

        {BottomNav}
        {MoreSheet}
      </div>
    );
  }

  // -------------------------------------------------------------
  // PROFILE SCREEN
  // -------------------------------------------------------------
  if (showProfile) {
    return (
      <div className={`min-h-screen ${premiumPageCls} flex flex-col pb-24`}>
        <header className={`sticky top-0 z-40 ${premiumHeaderCls} px-4 py-3.5 flex items-center justify-between`}>
          <h1 className="text-base font-black">আমার প্রোফাইল</h1>
          <SyncStatusDot />
        </header>

        <main className="p-4 space-y-4">
          <ServerDataGate dataNameBn="প্রোফাইল তথ্য" dataNameEn="Profile data">
          <div className={`${cardCls} p-5 flex flex-col items-center text-center space-y-3`}>
            <div className="w-20 h-20 rounded-[26px] brand-flat text-white font-black flex items-center justify-center text-3xl">
              {initialLetter}
            </div>
            <div>
              <h2 className="text-lg font-black leading-tight">{displayName}</h2>
              <p className="text-xs text-[#8a93a8] mt-0.5">{authUser?.email || currentMember?.email || currentUser?.email || ''}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {visibleRoleBadges.map((badge, idx) => (
                <span key={idx} className="px-3 py-1 rounded-full brand-soft text-[11px] font-bold">
                  {badge}
                </span>
              ))}
            </div>
          </div>

          <div className={`${cardCls} p-4 space-y-3`}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8a93a8] font-semibold">প্রতিষ্ঠান</span>
              <span className="font-bold text-right">{schoolProfile.nameBn || schoolProfile.name}</span>
            </div>
            <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8a93a8] font-semibold">দায়িত্ব</span>
              <span className="font-bold">{roleTitleBengali[userRole]}</span>
            </div>
            {userRole === 'teacher' && (
              <>
                <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
                <div className="flex items-start justify-between text-xs gap-3">
                  <span className="text-[#8a93a8] font-semibold shrink-0">আমার ক্লাস</span>
                  <span className="font-bold text-right">{teacherClasses.join(', ')}</span>
                </div>
              </>
            )}
            <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8a93a8] font-semibold">শিক্ষাবর্ষ</span>
              <span className="font-bold">{toBn(schoolProfile.academicYear || String(new Date().getFullYear()))}</span>
            </div>
          </div>

          {/* Step 4: own profile edit — display fields only (name, Bangla
              name, employee code). Email, phone, password, designation and
              class assignments stay admin-only: they feed login identity,
              provisioning, role derivation and access scoping. */}
          <div className={`${cardCls} p-5 space-y-3`}>
            <p className="text-xs font-bold">{isEn ? 'Edit my information' : 'আমার তথ্য সম্পাদনা'}</p>
            {profileSuccess && (
              <div className="p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#065f46] dark:text-emerald-300 text-xs font-bold">
                {profileSuccess}
              </div>
            )}
            {profileFailure && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
                <span>{profileFailure}</span>
                <button type="button" onClick={retryProfileCloudSync} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold">{RETRY_LABEL}</button>
              </div>
            )}
            {!myTeacherRecord ? (
              <p className="text-xs font-semibold text-[#8a93a8]">
                {isEn ? 'No staff record is linked to this account — please contact the office to update your information.' : 'এই অ্যাকাউন্টের সাথে কোনো স্টাফ রেকর্ড যুক্ত নেই — তথ্য বদলাতে অফিসে যোগাযোগ করুন।'}
              </p>
            ) : !editingProfile ? (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8a93a8] font-semibold">{isEn ? 'Name' : 'নাম'}</span>
                  <span className="font-bold">{myTeacherRecord.name}</span>
                </div>
                <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8a93a8] font-semibold">{isEn ? 'Bangla name' : 'বাংলা নাম'}</span>
                  <span className="font-bold">{myTeacherRecord.nameBn || '—'}</span>
                </div>
                <div className="h-px bg-[#e7e2d9] dark:bg-white/5" />
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8a93a8] font-semibold">{isEn ? 'Employee code' : 'কর্মী কোড'}</span>
                  <span className="font-bold">{myTeacherRecord.employeeCode || '—'}</span>
                </div>
                <button
                  type="button"
                  onClick={startProfileEdit}
                  className="w-full py-3 rounded-2xl text-xs font-bold brand-flat text-white active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                >
                  {isEn ? 'Edit' : 'সম্পাদনা করুন'}
                </button>
                <p className="text-[11px] font-semibold text-[#8a93a8]">
                  {isEn ? 'Email, phone, password, designation and class assignments can only be changed by the office.' : 'ইমেইল, ফোন নম্বর, পাসওয়ার্ড, পদবি ও ক্লাস বণ্টন বদলাতে অফিসে যোগাযোগ করুন।'}
                </p>
              </>
            ) : (
              <>
                <div>
                  <label className="text-xs font-bold block mb-1.5">{isEn ? 'Name' : 'নাম'}</label>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1.5">{isEn ? 'Bangla name' : 'বাংলা নাম'}</label>
                  <input
                    value={editNameBn}
                    onChange={(e) => setEditNameBn(e.target.value)}
                    className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1.5">{isEn ? 'Employee code' : 'কর্মী কোড'}</label>
                  <input
                    value={editEmployeeCode}
                    onChange={(e) => setEditEmployeeCode(e.target.value)}
                    className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSaveProfileEdit}
                    className="py-3 rounded-2xl text-xs font-bold brand-flat text-white active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                  >
                    {isEn ? 'Save' : 'সংরক্ষণ করুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="py-3 rounded-2xl text-xs font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#5b6478] dark:text-slate-300 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Appearance: display mode, accent colour, language */}
          <div className={`${cardCls} p-5 space-y-5`}>
            <div>
              <p className="text-xs font-bold mb-2.5 flex items-center gap-1.5">
                {darkMode ? <Moon size={13} /> : <Sun size={13} />}
                {isEn ? 'Display Mode' : 'ডিসপ্লে মোড'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setDarkMode(false)}
                  className={`py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-[transform,background-color,border-color,color,opacity] duration-150 active:scale-[0.98] ${!darkMode ? 'brand-flat text-white' : `${softBg} text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10`}`}
                >
                  <Sun size={15} /> {isEn ? 'Light' : 'লাইট'}
                </button>
                <button
                  onClick={() => setDarkMode(true)}
                  className={`py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-[transform,background-color,border-color,color,opacity] duration-150 active:scale-[0.98] ${darkMode ? 'brand-flat text-white' : `${softBg} text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10`}`}
                >
                  <Moon size={15} /> {isEn ? 'Dark' : 'ডার্ক'}
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs font-bold mb-2.5">{isEn ? 'Accent Colour' : 'অ্যাকসেন্ট রঙ'}</p>
              <div className="flex flex-wrap items-start gap-3">
                {visibleAccents.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setAccentTheme(t.id)}
                    className="flex flex-col items-center gap-1.5 cursor-pointer"
                    aria-label={t.nameEn}
                  >
                    <span
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-white transition-[transform,background-color,border-color,color,opacity] duration-150 ${accentTheme === t.id ? 'ring-4 ring-offset-2 ring-offset-white dark:ring-offset-[#161d1a] scale-105' : ''}`}
                      style={{ backgroundColor: t.primary, ['--tw-ring-color' as any]: t.ring }}
                    >
                      {accentTheme === t.id && <Check size={16} />}
                    </span>
                    <span className={`text-[9px] font-semibold leading-tight text-center ${accentTheme === t.id ? '' : 'text-[#8a93a8]'}`}>{isEn ? t.nameEn : t.nameBn}</span>
                  </button>
                ))}
              </div>
              {!showAllAccents && (
                <button
                  type="button"
                  onClick={() => setShowAllAccents(true)}
                  className="mt-2 text-[11px] font-bold underline underline-offset-2 cursor-pointer"
                  style={{ color: 'var(--color-brand)' }}
                >
                  {isEn ? 'More colours' : 'আরও রঙ'}
                </button>
              )}
            </div>

            <div>
              <p className="text-xs font-bold mb-2.5 flex items-center gap-1.5">
                <Globe size={13} /> {isEn ? 'Language' : 'ভাষা / Language'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setLanguage('bn')}
                  className={`py-3 rounded-2xl text-xs font-bold cursor-pointer transition-[transform,background-color,border-color,color,opacity] duration-150 active:scale-[0.98] ${!isEn ? 'brand-flat text-white' : `${softBg} text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10`}`}
                >
                  বাংলা
                </button>
                <button
                  onClick={() => setLanguage('en')}
                  className={`py-3 rounded-2xl text-xs font-bold cursor-pointer transition-[transform,background-color,border-color,color,opacity] duration-150 active:scale-[0.98] ${isEn ? 'brand-flat text-white' : `${softBg} text-[#5b6478] dark:text-slate-300 border border-[#e7e2d9] dark:border-white/10`}`}
                >
                  English
                </button>
              </div>
            </div>
          </div>

          <div className={`${cardCls} p-4 flex items-center justify-between`}>
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl brand-soft flex items-center justify-center">
                <Sparkles size={18} />
              </span>
              <div>
                <p className="text-xs font-bold">{isEn ? 'Install App' : 'অ্যাপ ইনস্টল করুন'}</p>
              </div>
            </div>
            <PWAInstallButton />
          </div>

          {/* Latest notices — moved here when the topbar bell became
              the profile button (Sagor, 15 Dec); same notices page. */}
          <div className={`${cardCls} p-4 space-y-1`}>
            <div className="flex items-center justify-between pb-1">
              <p className="text-xs font-black">{isEn ? 'Latest notices' : 'সর্বশেষ নোটিশ'}</p>
              <button
                type="button"
                onClick={() => { setShowProfile(false); handleOpenModule(userRole === 'teacher' ? 'teacher_notices' : 'mobile_notices'); }}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            {notices.length === 0 && (
              <p className="text-[11px] text-[#8a93a8] py-1">{isEn ? 'No notices yet.' : 'এখনো কোনো নোটিশ নেই।'}</p>
            )}
            {notices.slice(0, 3).map(n => (
              <button
                key={n.id}
                type="button"
                onClick={() => { setShowProfile(false); handleOpenModule(userRole === 'teacher' ? 'teacher_notices' : 'mobile_notices'); }}
                className="w-full text-left px-2 py-2 rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer min-h-[44px]"
              >
                <p className="text-xs font-bold truncate">{n.title}</p>
                <p className="text-[10px] text-[#8a93a8]">{toBn(n.publishDate || (n as any).date || '')}</p>
              </button>
            ))}
          </div>

          <button
            onClick={() => (onLogout ? onLogout() : logoutAdmin())}
            className="w-full py-3.5 rounded-[20px] bg-[#fee2e2] dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-[#dc2626] dark:text-rose-300 text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
          >
            <LogOut size={16} />
            <span>লগআউট / একাউন্ট পরিবর্তন</span>
          </button>
        </ServerDataGate>
        </main>

        {BottomNav}
        {MoreSheet}
      </div>
    );
  }

  // -------------------------------------------------------------
  // STAFF LEAVE REQUEST (Step 4) — staff-submitted requests are ALWAYS
  // PENDING here; approval happens on desktop. Staff self-attendance is
  // deliberately not offered (admin-only, user's decision).
  // -------------------------------------------------------------
  if (showLeave) {
    const leaveDaysPreview = computeLeaveDays(leaveStart, leaveEnd);
    return (
      <div className={`min-h-screen ${premiumPageCls} flex flex-col pb-24`}>
        <header className={`sticky top-0 z-40 ${premiumHeaderCls} px-4 py-3.5 flex items-center justify-between`}>
          <h1 className="text-base font-black">{isEn ? 'Leave Request' : 'ছুটির আবেদন'}</h1>
          <SyncStatusDot />
        </header>

        <main className="p-4 space-y-4">
          <ServerDataGate dataNameBn="ছুটির তথ্য" dataNameEn="Leave data">
          {leaveSuccess && (
            <div className="p-3 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[#065f46] dark:text-emerald-300 text-xs font-bold">
              {leaveSuccess}
            </div>
          )}
          {leaveFailure && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-col gap-2">
              <span>{leaveFailure}</span>
              <button type="button" onClick={retryLeaveCloudSync} disabled={leaveRetrying || leaveSubmitting} className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50">{leaveRetrying ? (isEn ? 'Retrying…' : 'আবার চেষ্টা করা হচ্ছে…') : RETRY_LABEL}</button>
            </div>
          )}

          {!myLeaveIdentity ? (
            <div className={`${cardCls} p-5 text-xs font-bold text-[#5b6478] dark:text-slate-300`}>
              {isEn ? 'No staff record is linked to this account — please contact the office to file leave.' : 'এই অ্যাকাউন্টের সাথে কোনো স্টাফ রেকর্ড যুক্ত নেই — ছুটির আবেদন করতে অফিসে যোগাযোগ করুন।'}
            </div>
          ) : (
            <form onSubmit={handleSubmitLeave} className={`${cardCls} p-5 space-y-4`}>
              <div>
                <label className="text-xs font-bold block mb-1.5">{isEn ? 'Leave type' : 'ছুটির ধরন'}</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as StaffLeaveRecord['leaveType'])}
                  className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                >
                  {STAFF_LEAVE_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{isEn ? o.labelEn : o.labelBn}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold block mb-1.5">{isEn ? 'From' : 'শুরু'}</label>
                  <input
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1.5">{isEn ? 'To' : 'শেষ'}</label>
                  <input
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                  />
                </div>
              </div>
              {leaveDaysPreview > 0 && (
                <p className="text-xs font-bold text-[#5b6478] dark:text-slate-300">
                  {isEn ? `Total: ${leaveDaysPreview} day(s)` : `মোট: ${toBn(leaveDaysPreview)} দিন`}
                </p>
              )}
              <div>
                <label className="text-xs font-bold block mb-1.5">{isEn ? 'Reason' : 'কারণ'}</label>
                <textarea
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  rows={3}
                  className="w-full py-3 px-3 rounded-2xl text-sm font-bold bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10"
                />
              </div>
              <button
                type="submit"
                disabled={leaveSubmitting}
                className="w-full py-3.5 rounded-[20px] brand-flat text-white text-sm font-bold active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer disabled:opacity-50"
              >
                {leaveSubmitting ? (isEn ? 'Submitting…' : 'জমা হচ্ছে…') : (isEn ? 'Submit leave request' : 'ছুটির আবেদন জমা দিন')}
              </button>
              <p className="text-[11px] font-semibold text-[#8a93a8]">
                {isEn ? 'Your request goes to the principal/admin as pending — it counts only after approval.' : 'আবেদনটি অধ্যক্ষ/প্রশাসনের কাছে অপেক্ষমাণ হিসেবে যাবে — অনুমোদন হলেই শুধু গণনায় আসবে।'}
              </p>
            </form>
          )}

          <div className={`${cardCls} p-5 space-y-3`}>
            <p className="text-xs font-bold">{isEn ? 'My leave requests' : 'আমার ছুটির আবেদন'}</p>
            {myLeaves.length === 0 ? (
              <p className="text-xs font-semibold text-[#8a93a8]">{isEn ? 'No leave requests yet.' : 'এখনো কোনো ছুটির আবেদন নেই।'}</p>
            ) : (
              myLeaves.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 py-2 border-b border-[#e7e2d9] dark:border-white/5 last:border-0">
                  <div className="text-xs">
                    <p className="font-bold">{l.startDate}{l.startDate !== l.endDate ? ` → ${l.endDate}` : ''}</p>
                    <p className="text-[#8a93a8] font-semibold">{l.reason || (isEn ? 'No reason given' : 'কারণ দেওয়া হয়নি')}</p>
                    {isRecordUnconfirmed('staffLeaves', l.id) && <UnconfirmedBadge isBn={!isEn} />}
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${l.status === 'APPROVED' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' : l.status === 'PENDING' ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'}`}>
                    {l.status === 'APPROVED' ? (isEn ? 'Approved' : 'অনুমোদিত') : l.status === 'PENDING' ? (isEn ? 'Pending' : 'অপেক্ষমাণ') : (isEn ? 'Rejected' : 'বাতিল')}
                  </span>
                </div>
              ))
            )}
          </div>
        </ServerDataGate>
        </main>

        {BottomNav}
        {MoreSheet}
      </div>
    );
  }

  // -------------------------------------------------------------
  // HOME DASHBOARD — Tutor App style
  // (flat-light hero with quick-action tiles inside, airy stat cards,
  //  progress cards, soft nudges — logic unchanged, presentation new)
  // -------------------------------------------------------------
  const tileLabels: Record<string, string> = {
    attendance: 'হাজিরা',
    students_dues: 'বকেয়া',
    marks: 'নম্বর',
    routine: 'রুটিন',
    notices: 'নোটিশ',
    finance_collect: 'ফি আদায়',
    finance_expense: 'খরচ',
    students: 'ছাত্র',
    finance_reports: 'রিপোর্ট',
    results: 'ফলাফল',
    finance: 'ফি',
    child_profile: 'সন্তানের তথ্য',
    id_cards: 'আইডি কার্ড',
    admission: 'নতুন ভর্তি',
    all_modules: 'সব মডিউল'
  };

  // Principal uses the whole-madrasa cards above (roleStats cannot see
  // cashierAging — it is defined after roleStats in this file).
  const statsRow = userRole === 'principal' ? principalStatCards : [
    { value: roleStats.stat1Value, label: roleStats.stat1Label },
    { value: roleStats.stat2Value, label: roleStats.stat2Label },
    { value: roleStats.stat3Value, label: roleStats.stat3Label }
  ];

  // One hero summary line per role — same banner for everyone, only
  // the figures differ. Guardian figures stay child-scoped.
  const heroSummaryLine = userRole === 'principal'
    ? `${toBn(students.filter(s => s.status === 'Active' && !s.isFormer).length)} জন শিক্ষার্থী · ${principalTodayAttendance.total > 0 ? `আজকের হাজিরা ${toBn(principalTodayAttendance.rate)}%` : 'আজ হাজিরা নেওয়া হয়নি'}`
    : userRole === 'teacher'
      ? (selectedClass
          ? `${selectedClass} · ${toBn(classStudents.length)} জন শিক্ষার্থী`
          : 'শ্রেণি বণ্টন হয়নি')
      : userRole === 'cashier'
        ? `আজকের আদায় ৳${toBn(cashierFigures.todayIncome.toLocaleString('en-IN'))} · ${toBn(cashierFigures.todayReceipts)}টি রসিদ`
        : userRole === 'parent'
          ? (guardianChildren && guardianChildren.length === 1
              ? `${guardianChildren[0].nameBn || guardianChildren[0].name} · ${guardianChildren[0].classLevel || ''}`.replace(/ · $/, '')
              : guardianChildren && guardianChildren.length > 1
                ? `${toBn(guardianChildren.length)} জন সন্তান`
                : 'সন্তানের তথ্য যুক্ত হয়নি')
          : `ভর্তি ও প্রশাসন · ${toBn(students.filter(s => s.status === 'Active' && !s.isFormer).length)} জন শিক্ষার্থী`;

  const attendanceTakenPct = attendanceStats.total > 0 ? Math.round((attendanceStats.takenCount / attendanceStats.total) * 100) : 0;
  const cashierNet = cashierFigures.todayIncome - todayExpense;
  const cashierBarMax = Math.max(cashierFigures.todayIncome, todayExpense, 1);

  return (
    <div className={`min-h-screen ${premiumPageCls} flex flex-col pb-24`}>
      {/* Top bar — sticky with soft blur */}
      <header className={`sticky top-0 z-40 ${premiumHeaderCls} px-5 py-3 flex items-center gap-2.5`}>
        {/* Topbar for every role: madrasa name only (Sagor, 14 Dec).
            Palette + profile button right (bell replaced, 15 Dec). */}
        <button
          type="button"
          onClick={() => { window.scrollTo(0, 0); setActiveSubModule(null); setShowProfile(true); }}
          aria-label={isEn ? 'My profile' : 'আমার প্রোফাইল'}
          title={isEn ? 'My profile' : 'আমার প্রোফাইল'}
          className="flex-1 min-w-0 min-h-[44px] text-left cursor-pointer active:opacity-70 transition-opacity"
        >
          <h1 className="text-[16px] font-black leading-snug tracking-tight truncate">{schoolProfile.nameBn || schoolProfile.name}</h1>
        </button>
        {/* Tutor-style accent + mode picker — one tap applies app-wide
            via ThemeContext (accent + dark mode persist to localStorage). */}
        <SyncStatusDot />
        <div className="relative shrink-0" ref={themePickerRef}>
          <button
            onClick={() => setShowThemePicker(o => !o)}
            aria-label={isEn ? 'Accent color and mode' : 'অ্যাকসেন্ট কালার ও মোড'}
            title={isEn ? 'Accent color and mode' : 'অ্যাকসেন্ট কালার ও মোড'}
            className="w-11 h-11 rounded-full bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] flex items-center justify-center text-[#5b6478] dark:text-slate-300 cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 shrink-0"
          >
            <Palette size={19} />
          </button>

          {showThemePicker && (
            <div className="absolute right-0 mt-2 w-64 rounded-[20px] p-4 shadow-xl z-50 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07]">
              <p className="text-[13px] font-semibold mb-2.5 text-[#14201d] dark:text-slate-100">
                {isEn ? 'Accent color' : 'অ্যাকসেন্ট কালার'}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 mb-4">
                {visibleAccents.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setAccentTheme(t.id)}
                    className="w-9 h-9 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer shrink-0"
                    style={{
                      background: t.primary,
                      outline: accentTheme === t.id ? `2px solid ${t.primary}` : 'none',
                      outlineOffset: '3px',
                    }}
                    title={isEn ? t.nameEn : t.nameBn}
                    aria-label={isEn ? t.nameEn : t.nameBn}
                  >
                    {accentTheme === t.id && <Check size={16} className="text-white" />}
                  </button>
                ))}
              </div>
              {!showAllAccents && (
                <button
                  type="button"
                  onClick={() => setShowAllAccents(true)}
                  className="mb-4 text-[13px] font-bold underline underline-offset-2 cursor-pointer"
                  style={{ color: 'var(--color-brand)' }}
                >
                  {isEn ? 'More colours' : 'আরও রঙ'}
                </button>
              )}

              <p className="text-[13px] font-semibold mb-2.5 text-[#14201d] dark:text-slate-100">
                {isEn ? 'Mode' : 'মোড'}
              </p>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#faf8f4] dark:bg-white/5">
                <button
                  onClick={() => setDarkMode(false)}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${!darkMode ? 'bg-white dark:bg-[#161d1a] text-[#14201d] dark:text-slate-100' : 'text-[#5b6478] dark:text-slate-400'}`}
                >
                  <Sun size={16} />
                  {isEn ? 'Light' : 'লাইট'}
                </button>
                <button
                  onClick={() => setDarkMode(true)}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${darkMode ? 'bg-white dark:bg-[#161d1a] text-[#14201d] dark:text-slate-100' : 'text-[#5b6478] dark:text-slate-400'}`}
                >
                  <Moon size={16} />
                  {isEn ? 'Dark' : 'ডার্ক'}
                </button>
              </div>
            </div>
          )}
        </div>
        {/* Profile button (Sagor, 15 Dec) — replaces the bell;
            latest notices live inside the profile page now. */}
        <button
          type="button"
          onClick={() => { window.scrollTo(0, 0); setActiveSubModule(null); setShowProfile(true); }}
          aria-label={isEn ? 'My profile' : 'আমার প্রোফাইল'}
          title={isEn ? 'My profile' : 'আমার প্রোফাইল'}
          className="w-11 h-11 rounded-full brand-flat text-white font-black flex items-center justify-center text-[15px] cursor-pointer active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 shrink-0"
        >
          {initialLetter}
        </button>
      </header>

      {successToast}
      {attendanceCloudFailureToast}

      <main className="flex-1 px-5 py-4 space-y-5 anim-fade">
        <ServerDataGate dataNameBn="ড্যাশবোর্ড তথ্য" dataNameEn="Dashboard data">
        {mobileVisibleSections.includes('hero') && (
        <div data-dashboard-section="hero" style={{ order: mobileVisibleSections.indexOf('hero') }}>
        {/* HERO — light greeting + quick actions inside (Tutor App pattern:
            greeting, badges, QUICK ACTIONS row) */}
        {/* Hero for every role: accent banner, greeting headline, one
            role summary line — madrasa name lives in the topbar only. */}
        <section className="relative overflow-hidden brand-flat text-white rounded-[24px] px-6 py-6 shadow-[0_8px_24px_rgba(20,32,29,0.12)]">
          <span aria-hidden className="absolute -right-12 -top-16 w-48 h-48 rounded-full bg-white/10" />
          <span aria-hidden className="absolute -right-2 top-20 w-24 h-24 rounded-full border border-white/15" />
          <div className="relative">
            <p className="text-[12px] font-semibold tracking-wide text-white/75">{todayGreeting.fullDateText}</p>
            <h2 className="text-[28px] font-black mt-1.5 leading-tight tracking-tight">{todayGreeting.greeting}</h2>
            <p className="text-[13px] font-medium mt-1 text-white/85">{heroSummaryLine}</p>
            {/* Teacher home big button (Sagor, 17 Dec): principal/admin
                decides the phase in settings — marks entry / exam fee /
                results / off. Teacher home only; other roles unchanged. */}
            {userRole === 'teacher' && teacherHomeAction.phase !== 'off' && teacherHomeAction.moduleKey && (
              <button
                type="button"
                onClick={() => {
                  if (teacherHomeAction.exam) setSelectedExamId(teacherHomeAction.exam.id);
                  handleOpenModule(teacherHomeAction.moduleKey!);
                }}
                className="mt-5 w-full min-h-[56px] rounded-full bg-white text-[var(--color-brand)] text-[15px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 shadow-[0_6px_18px_rgba(20,32,29,0.18)]"
              >
                {teacherHomeActionLabel(teacherHomeAction.phase, teacherHomeAction.exam, isEn)}
              </button>
            )}
            {availableHomes.length > 1 && (
              <div className="flex gap-1 mt-5 p-1 rounded-full bg-white/15">
                {availableHomes.map(h => {
                  const label =
                    h === 'teacher' ? (isEn ? 'Teacher' : 'শিক্ষক') :
                    h === 'cashier' ? (isEn ? 'Cashier' : 'হিসাবরক্ষক') :
                    h === 'parent' ? (isEn ? 'Guardian' : 'অভিভাবক') :
                    h === 'principal' ? (isEn ? 'Principal' : 'অধ্যক্ষ') :
                    (isEn ? 'Office' : 'অফিস');
                  const isActive = userRole === h;
                  return (
                    <button
                      key={h}
                      onClick={() => { setHomeOverride(h); goHome(); }}
                      className={`flex-1 px-3 py-2 min-h-[40px] rounded-full text-xs font-bold transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer ${
                        isActive ? 'bg-white text-[var(--color-brand)]' : 'text-white/85 active:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Quick-action tiles — their OWN container below the hero,
            fully separate from the role switcher above (clear gap,
            never overlapping it). */}
        <div className="mt-4">
          <div className={`grid ${roleActions.length === 3 ? 'grid-cols-3' : 'grid-cols-4'} gap-2`}>
              {roleActions.map(a => {
                const TileIcon = a.icon;
                return (
                  <button
                    key={a.id}
                    onClick={() => {
                      // সব মডিউল tile opens the directory, like the
                      // bottom-nav tab of the same name.
                      if (a.id === 'all_modules') {
                        window.scrollTo(0, 0);
                        setActiveSubModule(null);
                        setShowProfile(false);
                        setShowLeave(false);
                        setShowAllModules(true);
                        return;
                      }
                      // Guardian tiles open the portal on their tab
                      // (action ids mirror the portal tabs; the fee
                      // tile's id is 'finance', the tab is 'fees').
                      if (a.moduleKey === 'guardian_portal') {
                        setPortalTabHint(a.id === 'attendance' ? 'attendance' : a.id === 'finance' ? 'fees' : 'results');
                        // Job 3 G4: remount so the fresh hint is read.
                        setGuardianPortalKey(k => k + 1);
                      }
                      handleOpenModule(a.moduleKey);
                    }}
                    className={`flex flex-col items-center justify-center gap-2 py-3.5 px-1 min-h-[76px] ${premiumCardCls} active:scale-95 transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer`}
                  >
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}><TileIcon size={22} className="text-[var(--color-brand)]" /></span>
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 leading-tight text-center">
                      {tileLabels[a.id] || a.title}
                    </span>
                  </button>
                );
              })}
            </div>
        </div>
        </div>
      )}
      {/* PRINCIPAL needs-attention: approvals + urgent notices, only
          when present (desktop Dashboard counterparts). */}
      {userRole === 'principal' && mobileVisibleSections.includes('approvals') && pendingMembers.length > 0 && (
        <div data-dashboard-section="approvals">
          <button
            type="button"
            onClick={() => handleOpenModule('user_roles')}
            className="w-full text-left rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 min-h-[56px] flex items-center gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150"
          >
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black">{isEn ? `${pendingMembers.length} awaiting approval` : `অনুমোদনের অপেক্ষায় ${toBn(pendingMembers.length)} জন`}</span>
              <span className="block text-xs text-[#5b6478] dark:text-slate-400 truncate">
                {pendingMembers.slice(0, 3).map(m => m.displayName || m.email || 'User').join(', ')}
              </span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-[#8a93a8]" />
          </button>
        </div>
      )}
      {userRole === 'principal' && mobileVisibleSections.includes('notices') && principalDashboard.urgentNotices.length > 0 && (
        <div data-dashboard-section="notices">
          <section className={`${premiumCardCls} p-4 space-y-1`}>
            <h3 className="text-sm font-black px-1 pb-1">{isEn ? 'Urgent notices' : 'জরুরি নোটিশ'}</h3>
            {principalDashboard.urgentNotices.map(n => (
              <button
                key={n.id}
                type="button"
                onClick={() => { setSelectedMobileNotice(n); handleOpenModule('notice_board'); }}
                className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-bold truncate">{n.title}</span>
                  <span className="block text-[11px] text-[#8a93a8]">{toBn(n.publishDate || (n as any).date || '')}</span>
                </span>
                <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
              </button>
            ))}
          </section>
        </div>
      )}
      {mobileVisibleSections.includes('mobileStats') && (
        <div data-dashboard-section="mobileStats" style={{ order: mobileVisibleSections.indexOf('mobileStats') }}>
        {/* STAT CARDS — icon chip on top, big value, soft label (Tutor App pattern) */}
        <section className="grid grid-cols-2 gap-3">
          {statsRow.map((s, i) => (
            <div key={i} className={`${premiumCardCls} p-5${statsRow.length % 2 === 1 && i === statsRow.length - 1 ? ' col-span-2 text-center' : ''}`}>
              {/* Last card spans both columns when the count is odd —
                  a 3-card grid never leaves an empty 4th cell. */}
              <p className={`text-[26px] font-black leading-tight break-words ${premiumNumberCls}`}>{s.value}</p>
              <p className={`${premiumSectionLabelCls} mt-1.5 leading-snug`}>{s.label}</p>
            </div>
          ))}
        </section>
        </div>
      )}


        {/* PRINCIPAL today's tasks — pending work only; empty = all clear. */}
        {userRole === 'principal' && mobileVisibleSections.includes('tasks') && (
          <div data-dashboard-section="tasks">
            <section className={`${premiumCardCls} p-4 space-y-1`}>
              <div className="flex items-center justify-between px-1 pb-1">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <ListChecks size={16} className="text-[var(--color-brand)]" />
                  {'আজকের করণীয়'}
                </h3>
                <button type="button" onClick={() => handleOpenModule('principal_diary')} className="min-h-[36px] px-3 rounded-full brand-soft text-[11px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 flex items-center gap-1">
                  <ClipboardList size={13} /> অধ্যক্ষ ডায়েরি
                </button>
              </div>
              {principalDashboard.attendancePendingClasses.length === 0
                && principalDashboard.pendingAdmissions === 0
                && principalDashboard.pendingLeaves.length === 0
                && !(principalDashboard.latestExam && isMarkEntryAllowedForExam(principalDashboard.latestExam, markEntryEnabled, markEntryRole)) ? (
                <p className="text-xs font-semibold text-[#059669] dark:text-emerald-300 px-1 py-2">
                  {isEn ? 'All clear — nothing pending today.' : 'সব কাজ সম্পন্ন — আজ আর কিছু বাকি নেই।'}
                </p>
              ) : (
                <>
                  {principalDashboard.attendancePendingClasses.length > 0 && (
                    <button type="button" onClick={() => handleOpenModule('attendance')} className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold">{isEn ? "Today's attendance not taken" : 'আজকের হাজিরা নেওয়া হয়নি'}</span>
                        <span className="block text-[11px] text-[#8a93a8] truncate">{principalDashboard.attendancePendingClasses.map(c => c.nameBn || c.name).join(', ')}</span>
                      </span>
                      <span className="text-xs font-black shrink-0">{toBn(principalDashboard.attendancePendingClasses.length)}</span>
                      <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  )}
                  {principalDashboard.latestExam && isMarkEntryAllowedForExam(principalDashboard.latestExam, markEntryEnabled, markEntryRole) && (
                    <button type="button" onClick={() => handleOpenModule('exam_settings')} className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold">{isEn ? 'Marks entry open' : 'নম্বর এন্ট্রি চলছে'}</span>
                        <span className="block text-[11px] text-[#8a93a8] truncate">{principalDashboard.latestExam.nameBn || principalDashboard.latestExam.name} · {isEn ? 'marks entered' : 'নম্বর উঠেছে'} {toBn(principalDashboard.latestExamMarks)} {isEn ? '' : 'টি'}</span>
                      </span>
                      <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  )}
                  {principalDashboard.pendingAdmissions > 0 && (
                    <button type="button" onClick={() => handleOpenModule('admission_applications')} className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2">
                      <span className="flex-1 text-[13px] font-bold">{isEn ? 'Admission applications pending' : 'ভর্তির আবেদন অপেক্ষমাণ'}</span>
                      <span className="text-xs font-black shrink-0">{toBn(principalDashboard.pendingAdmissions)}</span>
                      <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  )}
                  {principalDashboard.pendingLeaves.length > 0 && (
                    <button type="button" onClick={() => handleOpenModule('staff_leaves')} className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold">{isEn ? 'Leave applications pending' : 'ছুটির আবেদন অপেক্ষমাণ'}</span>
                        <span className="block text-[11px] text-[#8a93a8] truncate">{principalDashboard.pendingLeaves.slice(0, 2).map(l => l.teacherName).join(', ')}</span>
                      </span>
                      <span className="text-xs font-black shrink-0">{toBn(principalDashboard.pendingLeaves.length)}</span>
                      <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {/* ছুটির আগাম notice — শিক্ষকদের হোমে ছুটি শুরুর ৭ দিন আগে
            থেকে ছুটি শেষ পর্যন্ত (মেহেদির নির্দেশ, ১ জানুয়ারি ২০২৭)।
            ক্যালেন্ডারের ছুটি/ছুটির নোটিশ থেকেই আসে, নতুন ব্যবস্থা নয়। */}
        {userRole === 'teacher' && (() => {
          const now = new Date();
          const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const notice = upcomingHolidayNotice(calendarEvents || [], notices || [], todayLocal);
          if (!notice) return null;
          return (
            <button type="button" onClick={() => handleOpenModule('academic_calendar')}
              className={`${premiumCardCls} w-full text-left p-4 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition-transform`}>
              <span className="w-10 h-10 rounded-2xl brand-soft flex items-center justify-center shrink-0">
                <CalendarDays size={18} className="text-[var(--color-brand)]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-black">{notice.headlineBn}</span>
                <span className="block text-[12px] font-semibold text-[#5b6478] dark:text-slate-400 mt-0.5">{notice.bodyBn}</span>
              </span>
              <ChevronRight size={15} className="text-[#c3c9d9] shrink-0 mt-1" />
            </button>
          );
        })()}

        {/* অধ্যক্ষের জন্য: ২০২৭-এর এক দিনের ছুটি বসানো বাকি থাকলে
            ক্যালেন্ডারে যাওয়ার পথ — বসানো শেষ হলে এই কার্ড আর
            দেখায় না। বড় ছুটি তিনি নিজে বসাবেন (scope সংশোধন,
            ১ জানুয়ারি ২০২৭)। */}
        {userRole === 'principal' && holidays2027Missing(calendarEvents || []).missing.length > 0 && (
          <button type="button" onClick={() => handleOpenModule('academic_calendar')}
            className={`${premiumCardCls} w-full text-left p-4 flex items-start gap-3 cursor-pointer active:scale-[0.99] transition-transform`}>
            <span className="w-10 h-10 rounded-2xl brand-soft flex items-center justify-center shrink-0">
              <CalendarDays size={18} className="text-[var(--color-brand)]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black">২০২৭-এর এক দিনের ছুটি ক্যালেন্ডারে বসানো বাকি</span>
              <span className="block text-[12px] font-semibold text-[#5b6478] dark:text-slate-400 mt-0.5">
                {toBn(holidays2027Missing(calendarEvents || []).missing.length)}টি ছুটি বাকি — ক্যালেন্ডারে গিয়ে এক চাপে বসান
              </span>
            </span>
            <ChevronRight size={15} className="text-[#c3c9d9] shrink-0 mt-1" />
          </button>
        )}

        {/* আসন্ন দিন — calendar/exam/holiday upcoming, every role. */}
        {(() => {
          const now = new Date();
          const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const upcoming = upcomingItems(calendarEvents || [], exams || [], notices || [], todayLocal, 30).slice(0, 3);
          if (upcoming.length === 0) return null;
          const dotCls: Record<string, string> = { holiday: 'bg-blue-500', exam: 'bg-amber-500', event: 'bg-rose-500', other: 'bg-slate-400' };
          return (
            <section className={`${premiumCardCls} p-4 space-y-1`}>
              <div className="flex items-center justify-between px-1 pb-1">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <CalendarDays size={16} className="text-[var(--color-brand)]" />
                  আসন্ন দিন
                </h3>
                <button type="button" onClick={() => handleOpenModule('academic_calendar')} className="min-h-[36px] px-3 rounded-full brand-soft text-[11px] font-black cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  ক্যালেন্ডার
                </button>
              </div>
              {upcoming.map(item => (
                <button key={item.id} type="button" onClick={() => handleOpenModule('academic_calendar')}
                  className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotCls[item.kind]}`} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-bold truncate">{item.title}</span>
                    <span className="block text-[11px] text-[#8a93a8] truncate">{bnDateLong(item.startDate)}{item.startDate !== item.endDate ? ` — ${bnDateLong(item.endDate)}` : ''}</span>
                  </span>
                  <span className="text-[11px] font-black shrink-0 brand-text">
                    {item.daysLeft === 0 ? 'আজ' : item.daysLeft === 1 ? 'আগামীকাল' : `${toBn(item.daysLeft)} দিন পর`}
                  </span>
                </button>
              ))}
            </section>
          );
        })()}

        {/* PARENT: my children — the guardian's OWN child(ren) only.
            An unlinked guardian gets the honest no-link state, never
            another student's card. */}
        {userRole === 'parent' && guardianChildren !== null && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <h3 className="text-sm font-black flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                <GraduationCap size={15} />
              </span>
              {isEn ? 'My children' : 'আমার সন্তান'}
            </h3>
            {guardianChildren.length === 0 ? (
              <p className="text-xs font-semibold text-[#5b6478] dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'No student linked yet — please contact the office'
                  : 'কোনো শিক্ষার্থী যুক্ত করা হয়নি — অফিসে যোগাযোগ করুন'}
              </p>
            ) : (
              <div className="space-y-2">
                {guardianChildren.map(child => {
                  const due = calculateSingleStudentDue(child, feeStructures, transactions, undefined, feeTypes);
                  // The badge is the shared dues figure (finished months
                  // only). A child owing only the current month's fee
                  // shows that fee, labelled as such — never "বকেয়া",
                  // never "পরিশোধিত" while the month's fee is unpaid.
                  const totalDue = agingByStudent.get(child.id)?.totalAged || 0;
                  return (
                    <button
                      key={child.id}
                      onClick={() => { setPortalTabHint('results'); handleOpenModule('guardian_portal'); }}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 text-left active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                    >
                      <span className="w-10 h-10 rounded-xl brand-soft flex items-center justify-center font-black text-sm shrink-0">
                        {(child.nameBn || child.name || 'শ')[0]}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-black truncate">{child.nameBn || child.name}</span>
                        <span className="block text-[11px] font-medium text-[#5b6478] dark:text-slate-400">
                          {child.classLevel}{child.roll ? ` • ${isEn ? 'Roll' : 'রোল'} ${toBn(child.roll)}` : ''}
                        </span>
                      </span>
                      <span className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                        totalDue > 0
                          ? 'bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300'
                          : due.dueThisMonth > 0
                            ? 'bg-[#fef3c7] dark:bg-amber-500/15 text-[#b45309] dark:text-amber-300'
                            : 'bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300'
                      }`}>
                        {totalDue > 0
                          ? `${isEn ? 'Due' : 'বকেয়া'} ৳${toBn(totalDue.toLocaleString('en-IN'))}`
                          : due.dueThisMonth > 0
                            ? `${isEn ? "This month's fee" : 'চলতি মাসের ফি'} ৳${toBn(due.dueThisMonth.toLocaleString('en-IN'))}`
                            : (isEn ? 'Paid' : 'পরিশোধিত')}
                      </span>
                      <ChevronRight size={15} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TEACHER: today's attendance progress */}
        {mobileVisibleSections.includes('attendance') && userRole === 'teacher' && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                  <CheckSquare size={15} />
                </span>
                {isEn ? "Today's Attendance" : 'আজকের হাজিরা'}
              </h3>
              <span className="text-[11px] px-2.5 py-1 rounded-full brand-soft font-bold">{selectedClass}</span>
            </div>
            <div className="flex items-end justify-between">
              <p className="text-[32px] leading-none font-black">
                {toBn(attendanceStats.rate)}<span className="text-lg text-[#8a93a8]">%</span>
              </p>
              <p className="text-[11px] font-semibold text-[#5b6478] dark:text-slate-400">
                {isEn ? 'Taken' : 'নেওয়া হয়েছে'} {toBn(attendanceStats.takenCount)}/{toBn(attendanceStats.total)} {isEn ? 'students' : 'জন'}
              </p>
            </div>
            <div className="h-2.5 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
              <div className="h-full rounded-full bg-[var(--color-brand)] transition-[transform,background-color,border-color,color,opacity] duration-150" style={{ width: `${attendanceTakenPct}%` }} />
            </div>
            <p className="text-[11px] text-[#5b6478] dark:text-slate-400 font-medium">
              {isEn ? 'Present' : 'উপস্থিত'} {toBn(attendanceStats.present)} • {isEn ? 'Absent' : 'অনুপস্থিত'} {toBn(attendanceStats.absent)} • {isEn ? 'Late' : 'দেরি'} {toBn(attendanceStats.late)} • {isEn ? 'Leave' : 'ছুটি'} {toBn(attendanceStats.leave)}
            </p>
            <button
              onClick={() => handleOpenModule('teacher_attendance')}
              className="w-full py-3.5 rounded-2xl brand-flat text-white text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
            >
              <CheckSquare size={16} />
              <span>{attendanceStats.takenCount >= attendanceStats.total && attendanceStats.total > 0 ? (isEn ? 'Attendance done — review' : 'হাজিরা সম্পন্ন ✓ — আবার দেখুন') : (isEn ? 'Take attendance' : 'হাজিরা নিতে যান')}</span>
            </button>
          </section>
        )}

        {/* TEACHER: today's routine strip */}
        {userRole === 'teacher' && routineItems.length > 0 && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl brand-soft flex items-center justify-center">
                  <CalendarDays size={15} />
                </span>
                {isEn ? "Today's Routine" : 'আজকের রুটিন'}
              </h3>
              <button
                onClick={() => handleOpenModule('teacher_routine')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
              >
                {isEn ? 'Full week' : 'পুরো সপ্তাহ'} <ChevronRight size={12} />
              </button>
            </div>
            {routineIsClassFallback && (
              <p className="text-[11px] text-[#8a93a8] font-medium -mt-1">
                {isEn ? 'Showing your class routine (no period is assigned to you by name yet).' : 'আপনার ক্লাসের রুটিন দেখানো হচ্ছে (নামে ঘণ্টা বরাদ্দ হয়নি)।'}
              </p>
            )}
            {todaysRoutineItems.length === 0 ? (
              <p className="text-xs text-[#8a93a8] font-medium py-1">{isEn ? 'No class for you today.' : 'আজ আপনার কোনো ক্লাস নেই।'}</p>
            ) : (
              <div className="space-y-2">
                {todaysRoutineItems.slice(0, 4).map(item => (
                  <button
                    key={item.id}
                    onClick={() => handleOpenModule('teacher_routine')}
                    className="w-full flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150"
                  >
                    <span className="text-[11px] font-black brand-soft px-2 py-1.5 rounded-lg shrink-0 w-[86px] text-center leading-tight">
                      {toBn(item.startTime)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold truncate">{routineSubjectName(item)}</p>
                      <p className="text-[11px] text-[#8a93a8] truncate">
                        {item.classLevel}{item.sectionName ? ` • ${isEn ? 'Section' : 'শাখা'}: ${item.sectionName}` : ''}{item.periodName ? ` • ${item.periodName}` : ''}
                      </p>
                    </div>
                    <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                  </button>
                ))}
                {todaysRoutineItems.length > 4 && (
                  <p className="text-[11px] text-[#8a93a8] font-medium pl-1">
                    + {toBn(todaysRoutineItems.length - 4)} {isEn ? 'more periods today' : 'টি ঘণ্টা আরও আছে আজ'}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* TEACHER: class reports — home shows one summary line only;
            the three report screens (attendance / result / fee) already
            exist as destination modules. */}
        {userRole === 'teacher' && (
          <button onClick={() => handleOpenModule('teacher_report_attendance')} className={`w-full text-left ${cardCls} p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
            <span className="w-9 h-9 rounded-2xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center shrink-0">
              <BarChart3 size={17} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-bold truncate">{isEn ? `Attendance ${monthlyAttendance.rate}%` : `হাজিরা ${toBn(monthlyAttendance.rate)}%`} • {isEn ? `Dues ৳${classDuesSummary.totalDue.toLocaleString('en-IN')}` : `বকেয়া ৳${toBn(classDuesSummary.totalDue.toLocaleString('en-IN'))}`}</span>
              <span className="block text-[11px] text-[#8a93a8]">{isEn ? 'My Class Reports' : 'আমার ক্লাসের রিপোর্ট'}</span>
            </span>
            <span className="text-[11px] font-bold brand-text flex items-center gap-0.5 shrink-0">
              {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
            </span>
          </button>
        )}

        {/* CASHIER: today's income vs expense */}
        {mobileVisibleSections.includes('incomeExpense') && userRole === 'cashier' && (
          <section className={`${cardCls} p-5 space-y-4`}>
            <h3 className="text-sm font-black flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                <Wallet size={15} />
              </span>
              {isEn ? "Today's Accounts" : 'আজকের আয়-ব্যয়'}
            </h3>
            <div className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between text-[12px] font-semibold mb-1.5">
                  <span className="text-[#5b6478] dark:text-slate-400">{isEn ? 'Income (collection)' : 'আয় (আদায়)'}</span>
                  <span className="text-[#059669] dark:text-emerald-300 font-black">+ ৳{toBn(cashierFigures.todayIncome.toLocaleString('en-IN'))}</span>
                </div>
                <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                  <div className="h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${Math.round((cashierFigures.todayIncome / cashierBarMax) * 100)}%` }} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-[12px] font-semibold mb-1.5">
                  <span className="text-[#5b6478] dark:text-slate-400">{isEn ? 'Expense' : 'ব্যয় (খরচ)'}</span>
                  <span className="text-[#dc2626] dark:text-rose-300 font-black">− ৳{toBn(todayExpense.toLocaleString('en-IN'))}</span>
                </div>
                <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                  <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.round((todayExpense / cashierBarMax) * 100)}%` }} />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
                <span className="text-xs font-bold">{isEn ? "Today's net" : 'আজকের নিট'}</span>
                <span className={`text-base font-black ${cashierNet >= 0 ? 'text-[#059669] dark:text-emerald-300' : 'text-[#dc2626] dark:text-rose-300'}`}>
                  ৳{toBn(cashierNet.toLocaleString('en-IN'))}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* CASHIER: recent collections */}
        {mobileVisibleSections.includes('feeCollection') && userRole === 'cashier' && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <h3 className="text-sm font-black">{isEn ? 'Recent Collections' : 'সাম্প্রতিক আদায়'}</h3>
            {cashierFigures.recent.length === 0 ? (
              <p className="text-xs text-[#8a93a8] font-medium py-2">{isEn ? 'No collections yet.' : 'এখনো কোনো আদায়ের রেকর্ড নেই।'}</p>
            ) : (
              <div className="space-y-2.5">
                {cashierFigures.recent.map((t, i) => (
                  <div key={(t as any).id || i} className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Receipt size={16} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-bold truncate">{(t as any).studentNameBn || (t as any).studentName || (t as any).description || (isEn ? 'Fee collection' : 'ফি আদায়')}</p>
                      <p className="text-[11px] text-[#8a93a8]">{(t as any).voucherNo ? `${(t as any).voucherNo} • ` : ''}{toBn(String(t.date || '').slice(0, 10))}</p>
                    </div>
                    <span className="text-[13px] font-black text-[#059669] dark:text-emerald-300 shrink-0">৳{toBn((Number(t.amount) || 0).toLocaleString('en-IN'))}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TEACHER: Due report — current month + aging buckets (Tutor
            pattern). Aging comes from the additive calculateFeeAging:
            September's unpaid fee counts from Oct 1, never before. */}
        {/* TEACHER: due report — home shows one summary line only; the
            full aging buckets + student rows live on the destination
            screen (teacher_students_dues). */}
        {userRole === 'teacher' && (
          <button onClick={() => handleOpenModule('teacher_students_dues')} className={`w-full text-left ${cardCls} p-4 flex items-center gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
            <span className="w-9 h-9 rounded-2xl bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300 flex items-center justify-center shrink-0">
              <Wallet size={17} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-bold truncate">{isEn ? `Total dues ৳${classDuesSummary.totalDue.toLocaleString('en-IN')}` : `মোট বকেয়া ৳${toBn(classDuesSummary.totalDue.toLocaleString('en-IN'))}`}</span>
              <span className="block text-[11px] text-[#8a93a8]">{isEn ? 'Due report' : 'বকেয়া রিপোর্ট'}</span>
            </span>
            <span className="text-[11px] font-bold brand-text flex items-center gap-0.5 shrink-0">
              {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
            </span>
          </button>
        )}

        {/* TEACHER: attendance per assigned class (only when the teacher
            has more than one class — otherwise the monthly card above
            already covers it). */}
        {userRole === 'teacher' && teacherClasses.length > 1 && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <h3 className="text-sm font-black flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                <BarChart3 size={15} />
              </span>
              {isEn ? 'Attendance by class — this month' : 'প্রতি ক্লাসের হাজিরা — এই মাস'}
            </h3>
            <div className="space-y-3">
              {teacherClassAttendance.map(c => (
                <button
                  key={c.className}
                  onClick={() => handleOpenModule('teacher_report_attendance')}
                  className="w-full text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150"
                >
                  <div className="flex items-center justify-between text-[12px] font-semibold mb-1.5">
                    <span>{c.className}</span>
                    <span className="text-[#059669] dark:text-emerald-300 font-black">{toBn(c.rate)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${c.rate}%` }} />
                  </div>
                  <p className="text-[11px] text-[#8a93a8] mt-1">{isEn ? 'School days' : 'কর্মদিবস'} {toBn(c.days)} {isEn ? 'days' : 'দিন'}</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* CASHIER: fee collection trend — last 6 months, real INCOME
            rows by receipt date, plus this month's expected vs paid. */}
        {mobileVisibleSections.includes('feeCollection') && userRole === 'cashier' && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#d1fae5] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
                  <TrendingUp size={15} />
                </span>
                {isEn ? 'Collection trend — 6 months' : 'আদায় ট্রেন্ড — ৬ মাস'}
              </h3>
              <button
                onClick={() => handleOpenModule('finance_reports')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div className="space-y-2.5">
              {monthlyCollectionTrend.months.map(m => (
                <div key={m.month}>
                  <div className="flex items-center justify-between text-[12px] font-semibold mb-1">
                    <span>{toBn(bnMonthLabel(m.month))}</span>
                    <span className="text-[#059669] dark:text-emerald-300 font-black">৳{toBn(m.collected.toLocaleString('en-IN'))}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${Math.round((m.collected / monthlyCollectionTrend.max) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
              <span className="text-xs font-bold">{isEn ? 'This month: expected' : 'এই মাসে ধার্য'}</span>
              <span className="text-xs font-bold">
                ৳{toBn(monthlyCollectionTrend.thisMonthPaid.toLocaleString('en-IN'))} / ৳{toBn(monthlyCollectionTrend.thisMonthExpected.toLocaleString('en-IN'))}
                {monthlyCollectionTrend.thisMonthExpected > 0 ? ` (${toBn(Math.round((monthlyCollectionTrend.thisMonthPaid / monthlyCollectionTrend.thisMonthExpected) * 100))}%)` : ''}
              </span>
            </div>
          </section>
        )}

        {/* CASHIER: Due report with aging buckets (Tutor pattern). */}
        {mobileVisibleSections.includes('feeCollection') && userRole === 'cashier' && (
          <section className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#fee2e2] dark:bg-rose-500/15 text-[#dc2626] dark:text-rose-300 flex items-center justify-center">
                  <Wallet size={15} />
                </span>
                {isEn ? 'Due report' : 'বকেয়া রিপোর্ট'}
              </h3>
              <button
                onClick={() => handleOpenModule('mobile_dues')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'This month' : 'চলতি মাস'}</p>
                <p className={`${premiumAmountCls} text-[#dc2626] dark:text-rose-300`}>৳{toBn(allDuesSummary.currentMonthDue.toLocaleString('en-IN'))}</p>
              </div>
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? '1 month old' : '১ মাস আগের'}</p>
                <p className={`${premiumAmountCls} text-[#d97706] dark:text-amber-300`}>৳{toBn(cashierAging.oneMonthOld.toLocaleString('en-IN'))}</p>
              </div>
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? '2+ months old' : '২+ মাস আগের'}</p>
                <p className={`${premiumAmountCls} text-[#be123c] dark:text-rose-300`}>৳{toBn(cashierAging.twoPlus.toLocaleString('en-IN'))}</p>
              </div>
            </div>
            <DuesAgingBar current={allDuesSummary.currentMonthDue} one={cashierAging.oneMonthOld} twoPlus={cashierAging.twoPlus} isEn={isEn} toBn={toBn} />
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold">{isEn ? 'Total dues' : 'মোট বকেয়া'} · {toBn(cashierAging.agedRows.length)} {isEn ? 'debtors' : 'জন বকেয়াদার'}</span>
            </div>
            {cashierAging.agedRows.length === 0 && (
              <p className="text-xs font-semibold text-[#059669] dark:text-emerald-300 py-1">{isEn ? 'No dues from finished months ✓' : 'শেষ হওয়া মাসের কোনো বকেয়া নেই ✓'}</p>
            )}
          </section>
        )}


        {/* TEACHER: own evaluation progress (contract 2027) — own only. */}
        {userRole === 'teacher' && myTeacherRecord && (() => {
          const evalYear = String(new Date().getFullYear());
          const rec = teacherEvaluations.find(r => r.id === evaluationRecordId(evalYear, myTeacherRecord.id));
          const reg = regularityFromAttendance(dailyStaffAttendance, myTeacherRecord.id, evalYear);
          const admCount = admissionCountForTeacher(students, myTeacherRecord.id, evalYear);
          const info = evaluationTotal(rec, reg.score, admissionScoreFromCount(admCount, rec?.admissionTarget));
          const band = info.complete ? evaluationBand(info.total) : null;
          return (
            <section data-card="teacher-evaluation-own" className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}><Award size={15} /></span>
                  {isEn ? 'My evaluation' : 'আমার মূল্যায়ন'}
                </h3>
                <span className="text-sm font-black tabular-nums whitespace-nowrap">{toBn(info.total)} / {toBn(100)}{band ? ` · ${band.labelBn}` : ''}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                <span className="block h-full rounded-full brand-flat" style={{ width: `${Math.min(100, info.total)}%` }} />
              </div>
              <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400 tabular-nums">
                {isEn ? 'Regularity' : 'নিয়মিততা'}: {reg.score === null ? (isEn ? 'no record yet' : 'রেকর্ড নেই') : `${toBn(reg.score)} / ${toBn(20)}`}
                {' · '}{isEn ? 'Admissions through me' : 'আমার মাধ্যমে ভর্তি'}: {toBn(admCount)} {isEn ? '' : 'জন'}
                {!info.complete && ` · ${isEn ? 'pending' : 'বাকি'}: ${info.pending.join(', ')}`}
              </p>
            </section>
          );
        })()}

        {/* TEACHER: my-class reports (16 Dec, Sagor) — own classes
            only: 7-day trend, seat aim, GPA bands, merit/at-risk,
            chronic absentees, pending marks entry. */}
        {userRole === 'teacher' && (
          <section data-role-report="teacher" className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <BarChart3 size={15} />
                </span>
                {isEn ? 'My class reports' : 'আমার ক্লাসের রিপোর্ট'}
              </h3>
              <button onClick={() => handleOpenModule('teacher_report_result')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div className="flex items-center gap-4">
              <span data-ring="teacher-attendance">
                <Ring pct={roleReportExtras.teacherTodayRate}>
                  <span className="text-[13px] font-black">{roleReportExtras.teacherTodayRate === null ? '—' : `${toBn(roleReportExtras.teacherTodayRate)}%`}</span>
                  <span className="text-[9px] font-bold text-[#8a93a8]">{isEn ? 'today' : 'আজ'}</span>
                </Ring>
              </span>
              <div className="flex-1 min-w-0">
                <p className={premiumSectionLabelCls}>{isEn ? 'Attendance — last 7 days' : 'হাজিরা — শেষ ৭ দিন'}</p>
                <div className="flex items-end gap-1.5 h-12 mt-2">
                  {roleReportExtras.teacherTrend7.map((d, i) => (
                    <span key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                      <span className="text-[9px] font-bold text-[#8a93a8]">{d.rate === null ? '—' : `${toBn(d.rate)}%`}</span>
                      <span className="w-full rounded-t-md brand-flat" style={{ height: `${d.rate === null ? 3 : Math.max(4, Math.round(d.rate * 0.32))}px`, opacity: d.rate === null ? 0.25 : 1 }} />
                      <span className="text-[9px] font-semibold text-[#8a93a8]">{d.label}</span>
                    </span>
                  ))}
                </div>
                {roleReportExtras.teacherTodayRate === null && (
                  <p className="text-[11px] font-semibold text-[#8a93a8] mt-1">{isEn ? 'Attendance not taken today yet' : 'আজ এখনো হাজিরা নেওয়া হয়নি'}</p>
                )}
              </div>
            </div>
            {roleReportExtras.teacherSeatRows.length > 0 && (
              <div className="space-y-2">
                <p className={premiumSectionLabelCls}>{isEn ? 'Seat fill — aim 30 per class' : 'আসন পূরণ — ক্লাসে লক্ষ্য ৩০'}</p>
                {roleReportExtras.teacherSeatRows.map(row => (
                  <div key={row.name}>
                    <div className="flex items-center justify-between text-[12px] font-semibold mb-1">
                      <span className="truncate">{row.name}</span>
                      <span className={row.count >= row.aim ? 'text-[#059669] dark:text-emerald-300 font-black' : 'text-[#d97706] dark:text-amber-300 font-black'}>
                        {toBn(row.count)}/{toBn(row.aim)}{row.count > row.aim ? ` (+${toBn(row.count - row.aim)})` : row.count < row.aim ? ` · ${isEn ? 'empty' : 'খালি'} ${toBn(row.aim - row.count)}` : ''}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                      <div className={`h-full rounded-full ${row.count >= row.aim ? 'bg-[#059669]' : 'brand-flat'}`} style={{ width: `${Math.min(100, Math.round((row.count / row.aim) * 100))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              <p className={premiumSectionLabelCls}>{isEn ? `Result picture — ${selectedClass}` : `ফলাফলের ছবি — ${selectedClass}`}</p>
              {roleReportExtras.teacherScoredCount === 0 ? (
                <p className="text-xs text-[#8a93a8] font-medium">{isEn ? 'No marks yet for the latest exam.' : 'সর্বশেষ পরীক্ষার নম্বর এখনো ওঠেনি।'}</p>
              ) : (
                <>
                  {roleReportExtras.teacherGpaBands.map(band => (
                    <div key={band.label} className="flex items-center gap-2 text-[12px] font-semibold">
                      <span className="w-24 shrink-0 truncate">{band.label}</span>
                      <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                        <span className={`block h-full rounded-full ${band.label === 'নজর দরকার' ? 'bg-[#dc2626]' : 'brand-flat'}`} style={{ width: `${Math.round((band.count / Math.max(1, roleReportExtras.teacherScoredCount)) * 100)}%` }} />
                      </span>
                      <span className="w-8 text-right font-black tabular-nums">{toBn(band.count)}</span>
                    </div>
                  ))}
                  {roleReportExtras.teacherMeritTop.length > 0 && (
                    <p className="text-[12px] font-semibold pt-1">
                      <Award size={13} className="inline -mt-0.5 mr-1 brand-text" />
                      {isEn ? 'Top' : 'মেধা শীর্ষ'}: {roleReportExtras.teacherMeritTop.map(x => `${x.name} (${toBn(x.gpa.toFixed(2))})`).join(' · ')}
                    </p>
                  )}
                  {roleReportExtras.teacherAtRisk.length > 0 && (
                    <p className="text-[12px] font-semibold text-[#dc2626] dark:text-rose-300">
                      {isEn ? 'Needs attention' : 'নজর দরকার'} {toBn(roleReportExtras.teacherAtRisk.length)} {isEn ? 'students' : 'জন'}: {roleReportExtras.teacherAtRisk.slice(0, 3).map(x => x.name).join(', ')}
                    </p>
                  )}
                </>
              )}
              {roleReportExtras.teacherChronic.length > 0 && (
                <p className="text-[12px] font-semibold text-[#d97706] dark:text-amber-300">
                  {isEn ? 'Absent 5+ days this month' : 'এই মাসে ৫+ দিন অনুপস্থিত'}: {roleReportExtras.teacherChronic.map(x => `${x.name} (${toBn(x.days)} ${isEn ? 'days' : 'দিন'})`).join(' · ')}
                </p>
              )}
              {moreReports.subjectAverages.length > 0 && (
                <p className="text-[12px] font-semibold">
                  {isEn ? 'Subject averages' : 'বিষয়ে গড়'}: {moreReports.subjectAverages.slice(0, 3).map(x => `${x.label} ${toBn(x.value)}%`).join(' · ')}
                  {moreReports.subjectAverages.length > 3 ? ` · ${isEn ? 'lowest' : 'সবচেয়ে কম'} ${moreReports.subjectAverages[moreReports.subjectAverages.length - 1].label} ${toBn(moreReports.subjectAverages[moreReports.subjectAverages.length - 1].value)}%` : ''}
                </p>
              )}
              {(moreReports.incompleteInfo.phone > 0 || moreReports.incompleteInfo.roll > 0) && (
                <p className="text-[12px] font-semibold text-[#8a93a8]">
                  {isEn ? 'Incomplete info in my class' : 'আমার ক্লাসে অসম্পূর্ণ তথ্য'}: {isEn ? 'phone missing' : 'ফোন নেই'} {toBn(moreReports.incompleteInfo.phone)} · {isEn ? 'roll missing' : 'রোল নেই'} {toBn(moreReports.incompleteInfo.roll)}
                </p>
              )}
              <button onClick={() => handleOpenModule('teacher_marks')} className="w-full flex items-center justify-between gap-2 pt-2 border-t border-dashed border-[#e7e2d9] dark:border-white/10 cursor-pointer text-left">
                <span className="text-xs font-bold">{isEn ? 'Marks entry pending' : 'নম্বর এন্ট্রি বাকি'}</span>
                <span className={`text-xs font-black ${roleReportExtras.teacherMarksPending.length > 0 ? 'text-[#d97706] dark:text-amber-300' : 'text-[#059669] dark:text-emerald-300'}`}>
                  {roleReportExtras.teacherMarksPending.length > 0
                    ? `${toBn(roleReportExtras.teacherMarksPending.length)} ${isEn ? 'subjects' : 'টি বিষয়'}: ${roleReportExtras.teacherMarksPending.slice(0, 2).join(', ')}`
                    : (isEn ? 'Complete ✓' : 'সম্পন্ন ✓')}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* CASHIER: collection picture (16 Dec, Sagor) — progress vs
            expected, week bars, payment split, top debtors, zero-fee. */}
        {mobileVisibleSections.includes('feeCollection') && userRole === 'cashier' && (
          <section data-role-report="cashier" className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <TrendingUp size={15} />
                </span>
                {isEn ? 'Collection picture' : 'আদায়ের ছবি'}
              </h3>
              <button onClick={() => handleOpenModule('mobile_finance')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div data-bar="cashier-progress" className="space-y-1.5">
              <div className="flex items-center justify-between text-[12px] font-semibold gap-2">
                <span>{isEn ? 'This month collected' : 'এই মাসে আদায় হয়েছে'}</span>
                <span className="font-black tabular-nums whitespace-nowrap">
                  ৳{toBn(monthlyCollectionTrend.thisMonthPaid.toLocaleString('en-IN'))} / ৳{toBn(monthlyCollectionTrend.thisMonthExpected.toLocaleString('en-IN'))}
                  {monthlyCollectionTrend.thisMonthExpected > 0 ? ` (${toBn(Math.round((monthlyCollectionTrend.thisMonthPaid / monthlyCollectionTrend.thisMonthExpected) * 100))}%)` : ''}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                <div className="h-full rounded-full brand-flat" style={{ width: `${monthlyCollectionTrend.thisMonthExpected > 0 ? Math.min(100, Math.round((monthlyCollectionTrend.thisMonthPaid / monthlyCollectionTrend.thisMonthExpected) * 100)) : 0}%` }} />
              </div>
            </div>
            <div data-bar="cashier-week">
              <p className={premiumSectionLabelCls}>{isEn ? 'Collection — last 7 days' : 'আদায় — শেষ ৭ দিন'}</p>
              <div className="flex items-end gap-1.5 h-14 mt-2">
                {roleReportExtras.cashierWeek.map((d, i) => {
                  const max = Math.max(...roleReportExtras.cashierWeek.map(x => x.amount), 1);
                  return (
                    <span key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                      <span className="text-[9px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis max-w-full">{d.amount > 0 ? `৳${toBn(d.amount.toLocaleString('en-IN'))}` : '—'}</span>
                      <span className="w-full rounded-t-md brand-flat" style={{ height: `${d.amount > 0 ? Math.max(4, Math.round((d.amount / max) * 30)) : 3}px`, opacity: d.amount > 0 ? 1 : 0.25 }} />
                      <span className="text-[9px] font-semibold text-[#8a93a8]">{d.label}</span>
                    </span>
                  );
                })}
              </div>
            </div>
            {roleReportExtras.cashierMethods.length > 0 && (
              <div className="space-y-1.5">
                <p className={premiumSectionLabelCls}>{isEn ? 'How money came — this month' : 'টাকা এসেছে যেভাবে — এই মাস'}</p>
                <StackedBar segments={roleReportExtras.cashierMethods.map((m, i) => ({ value: m.amount, color: ['var(--color-brand)', '#059669', '#d97706', '#2563eb', '#be123c'][i % 5] }))} />
                <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-[#8a93a8]">
                  {roleReportExtras.cashierMethods.map((m, i) => (
                    <span key={m.label} className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: ['var(--color-brand)', '#059669', '#d97706', '#2563eb', '#be123c'][i % 5] }} />
                      {m.label} ৳{toBn(m.amount.toLocaleString('en-IN'))}
                    </span>
                  ))}
                </p>
              </div>
            )}
            {cashierAging.agedRows.length > 0 && (
              <div className="space-y-1.5">
                <p className={premiumSectionLabelCls}>{isEn ? 'Highest dues' : 'সবচেয়ে বেশি বকেয়া'}</p>
                {cashierAging.agedRows.slice(0, 3).map(r => (
                  <button key={r.student.id} onClick={() => handleOpenModule('mobile_dues')} className="w-full flex items-center justify-between gap-2 text-[12px] font-semibold cursor-pointer text-left">
                    <span className="truncate">{r.student.nameBn || r.student.name} · {r.student.classLevel}</span>
                    <span className="font-black tabular-nums whitespace-nowrap text-[#dc2626] dark:text-rose-300">৳{toBn(r.aging.totalAged.toLocaleString('en-IN'))}</span>
                  </button>
                ))}
              </div>
            )}
            {(moreReports.collectionByClass.length > 0 || moreReports.expenseCategories.length > 0) && (
              <p className="text-[12px] font-semibold text-[#8a93a8]">
                {moreReports.collectionByClass.length > 0 ? `${isEn ? 'Top collection class' : 'সবচেয়ে বেশি আদায়'}: ${moreReports.collectionByClass[0].label} ${toBn(moreReports.collectionByClass[0].display)}` : ''}
                {moreReports.collectionByClass.length > 0 && moreReports.expenseCategories.length > 0 ? ' · ' : ''}
                {moreReports.expenseCategories.length > 0 ? `${isEn ? 'Top expense' : 'বড় ব্যয়ের খাত'}: ${moreReports.expenseCategories[0].label} ${toBn(moreReports.expenseCategories[0].display)}` : ''}
              </p>
            )}
            {roleReportExtras.cashierZeroFee && (roleReportExtras.cashierZeroFee.waivedStudents > 0 || roleReportExtras.cashierZeroFee.unsetStudents > 0) && (
              <p className="text-[12px] font-semibold text-[#8a93a8] pt-1 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
                {isEn ? 'Full waiver' : 'সম্পূর্ণ ছাড়'} {toBn(roleReportExtras.cashierZeroFee.waivedStudents)} {isEn ? 'students' : 'জন'}
                {' · '}{isEn ? 'Fee not set' : 'ফি ঠিক করা হয়নি'} {toBn(roleReportExtras.cashierZeroFee.unsetStudents)} {isEn ? 'students' : 'জন'}
              </p>
            )}
          </section>
        )}

        {/* GUARDIAN: per-child report cards — own children ONLY. The
            no-link state above stays exactly as it is. */}
        {userRole === 'parent' && guardianChildReports && guardianChildReports.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-black flex items-center gap-2 px-0.5">
              <span className="w-1 h-4 rounded-full brand-bg" />
              {isEn ? 'My children — reports' : 'সন্তানের রিপোর্ট'}
            </h3>
            {guardianChildReports.map(r => {
              const totalDue = r.aging ? r.aging.totalAged : 0;
              return (
                <button
                  key={r.child.id}
                  onClick={() => { setPortalTabHint('results'); handleOpenModule('guardian_portal'); }}
                  className={`${cardCls} p-5 w-full text-left space-y-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl brand-soft flex items-center justify-center font-black text-sm shrink-0">
                      {(r.child.nameBn || r.child.name || 'শ')[0]}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-black truncate">{r.child.nameBn || r.child.name}</p>
                      <p className="text-[11px] font-medium text-[#5b6478] dark:text-slate-400">
                        {r.child.classLevel}{r.child.roll ? ` • ${isEn ? 'Roll' : 'রোল'} ${toBn(r.child.roll)}` : ''}
                      </p>
                    </div>
                    <ChevronRight size={15} className="text-[#c3c9d9] shrink-0" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                      <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Attendance' : 'হাজিরা'}</p>
                      <p className="text-[14px] font-black text-[#059669] dark:text-emerald-300 mt-1">
                        {r.recordedDays > 0 ? `${toBn(r.attendanceRate)}%` : (isEn ? 'No record' : 'রেকর্ড নেই')}
                      </p>
                    </div>
                    <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                      <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Total due' : 'মোট বকেয়া'}</p>
                      <p className={`${premiumAmountCls} text-[#dc2626] dark:text-rose-300`}>৳{toBn(totalDue.toLocaleString('en-IN'))}</p>
                      {r.due.dueThisMonth > 0 && (
                        <p className="text-[10px] text-[#8a93a8] mt-0.5">{isEn ? "This month's fee" : 'চলতি মাসের ফি'} ৳{toBn(r.due.dueThisMonth.toLocaleString('en-IN'))}</p>
                      )}
                    </div>
                    <div className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3">
                      <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Latest exam' : 'সর্বশেষ পরীক্ষা'}</p>
                      <p className="text-[14px] font-black brand-text mt-1">
                        {!r.exam ? (isEn ? 'No exam' : 'পরীক্ষা হয়নি')
                          : !r.examRes || !r.examRes.has ? (r.examRes?.absent ? (isEn ? 'Did not sit/absent 4+' : 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত') : (isEn ? 'No marks' : 'নম্বর নেই'))
                          : `GPA ${toBn(r.examRes.gpa.toFixed(2))}${r.examRes.isFail ? (isEn ? ' • Fail' : ' • ফেল') : ''}`}
                      </p>
                    </div>
                  </div>
                  {/* Child picture (16 Dec, Sagor): attendance ring +
                      month trend, GPA across terms, subject strength,
                      today's routine — this child only. */}
                  <div className="flex items-center gap-4 pt-1">
                    <span data-ring="guardian-attendance">
                      <Ring pct={r.recordedDays > 0 ? r.attendanceRate : null} size={56}>
                        <span className="text-[12px] font-black">{r.recordedDays > 0 ? `${toBn(r.attendanceRate)}%` : '—'}</span>
                        <span className="text-[8px] font-bold text-[#8a93a8]">{isEn ? 'attendance' : 'হাজিরা'}</span>
                      </Ring>
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={premiumSectionLabelCls}>{isEn ? 'Attendance — last 6 months' : 'হাজিরা — শেষ ৬ মাস'}</p>
                      <div className="flex items-end gap-1.5 h-11 mt-1.5">
                        {r.monthTrend.map((m, i) => (
                          <span key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                            <span className="text-[9px] font-bold text-[#8a93a8]">{m.rate === null ? '—' : `${toBn(m.rate)}%`}</span>
                            <span className="w-full rounded-t-md brand-flat" style={{ height: `${m.rate === null ? 3 : Math.max(4, Math.round(m.rate * 0.24))}px`, opacity: m.rate === null ? 0.25 : 1 }} />
                            <span className="text-[9px] font-semibold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis max-w-full">{toBn(bnMonthLabel(m.month))}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {r.gpaTrend.length > 0 && (
                    <div className="space-y-1.5">
                      <p className={premiumSectionLabelCls}>{isEn ? 'GPA by term' : 'পরীক্ষা অনুযায়ী GPA'}</p>
                      <div className="flex items-end gap-2">
                        {r.gpaTrend.map((g, i) => (
                          <span key={i} className="flex-1 min-w-0 flex flex-col items-center gap-1">
                            <span className={`text-[11px] font-black tabular-nums ${g.isFail ? 'text-[#dc2626] dark:text-rose-300' : ''}`}>{toBn(g.gpa.toFixed(2))}</span>
                            <span className={`w-full rounded-t-md ${g.isFail ? 'bg-[#dc2626]' : 'brand-flat'}`} style={{ height: `${Math.max(4, Math.round((g.gpa / 5) * 28))}px` }} />
                            <span className="text-[9px] font-semibold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis max-w-full">{g.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {r.subjectBars.length > 0 && (
                    <div className="space-y-1.5">
                      <p className={premiumSectionLabelCls}>{isEn ? 'Subject strength — latest exam' : 'বিষয়ে শক্তি-দুর্বলতা — সর্বশেষ পরীক্ষা'}</p>
                      {r.subjectBars.slice(0, 5).map((sub, idx) => (
                        <div key={sub.key || `${sub.name}-${idx}`} className="flex items-center gap-2 text-[12px] font-semibold">
                          <span className="w-24 shrink-0 truncate">{sub.name}</span>
                          <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                            <span className={`block h-full rounded-full ${sub.pct < 40 ? 'bg-[#dc2626]' : sub.pct < 60 ? 'bg-[#d97706]' : 'brand-flat'}`} style={{ width: `${sub.pct}%` }} />
                          </span>
                          <span className="w-10 text-right font-black tabular-nums">{toBn(sub.pct)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[12px] font-semibold text-[#5b6478] dark:text-slate-400 pt-1 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
                    {isEn ? "Today's routine" : 'আজকের রুটিন'}:{' '}
                    {r.routineToday.length === 0
                      ? (isEn ? 'no class today / not set' : 'আজ ক্লাস নেই / রুটিন দেওয়া হয়নি')
                      : r.routineToday.slice(0, 4).map(x => `${toBn(x.time)} ${x.subject}`).join(' · ')}
                  </p>
                  {(() => {
                    const g = moreReports.guardianSyllabus.find(x => x.childId === r.child.id);
                    return g && g.pct !== null ? (
                      <p className="text-[12px] font-semibold text-[#5b6478] dark:text-slate-400">
                        {isEn ? 'Syllabus progress' : 'সিলেবাস অগ্রগতি'}: {toBn(g.pct)}% ({toBn(g.done)}/{toBn(g.total)} {isEn ? 'periods' : 'ঘণ্টা'})
                      </p>
                    ) : null;
                  })()}
                </button>
              );
            })}
          </section>
        )}

        {/* STAFF: students by class + notices as report cards. */}
        {userRole === 'staff' && (
          <>
            {/* STAFF: today's office picture (16 Dec, Sagor) — approvals
                waiting + attendance summary; counts only, doors to the
                own pages. */}
            <section data-role-report="staff" className={`${cardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <ClipboardList size={15} />
                </span>
                {isEn ? "Today's office" : 'আজকের অফিস'}
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => handleOpenModule('mobile_leaves')} className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3 text-left cursor-pointer">
                  <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Leave waiting' : 'ছুটি অপেক্ষায়'}</p>
                  <p className={`${premiumAmountCls} ${roleReportExtras.staffPendingLeaves > 0 ? 'text-[#d97706] dark:text-amber-300' : ''}`}>{toBn(roleReportExtras.staffPendingLeaves)} {isEn ? '' : 'টি'}</p>
                </button>
                <button onClick={() => handleOpenModule('mobile_admissions')} className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3 text-left cursor-pointer">
                  <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Admission waiting' : 'ভর্তি অপেক্ষায়'}</p>
                  <p className={`${premiumAmountCls} ${roleReportExtras.staffPendingAdmissions > 0 ? 'text-[#d97706] dark:text-amber-300' : ''}`}>{toBn(roleReportExtras.staffPendingAdmissions)} {isEn ? '' : 'টি'}</p>
                </button>
                <button onClick={() => handleOpenModule('mobile_staff')} className="min-w-0 overflow-hidden rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 p-3 text-left cursor-pointer">
                  <p className="text-[10px] font-bold text-[#8a93a8] whitespace-nowrap overflow-hidden text-ellipsis">{isEn ? 'Member waiting' : 'সদস্য অপেক্ষায়'}</p>
                  <p className={`${premiumAmountCls} ${roleReportExtras.staffPendingMembers > 0 ? 'text-[#d97706] dark:text-amber-300' : ''}`}>{toBn(roleReportExtras.staffPendingMembers)} {isEn ? '' : 'জন'}</p>
                </button>
              </div>
              <button onClick={() => handleOpenModule('mobile_absent')} className="w-full flex items-center justify-between gap-2 pt-1 cursor-pointer text-left">
                <span className="text-xs font-bold">{isEn ? "Today's attendance" : 'আজকের হাজিরা'}</span>
                <span className="text-xs font-black tabular-nums whitespace-nowrap">
                  {roleReportExtras.staffAttToday.rate === null
                    ? (isEn ? 'Not taken yet' : 'এখনো নেওয়া হয়নি')
                    : `${toBn(roleReportExtras.staffAttToday.rate)}% · ${isEn ? 'absent' : 'অনুপস্থিত'} ${toBn(roleReportExtras.staffAttToday.absent)} ${isEn ? '' : 'জন'} · ${toBn(roleReportExtras.staffAttToday.recordedClasses)}/${toBn(roleReportExtras.staffAttToday.totalClasses)} ${isEn ? 'classes' : 'শ্রেণি'}`}
                </span>
              </button>
              <p className="text-[12px] font-semibold text-[#8a93a8]">
                {isEn ? 'Admissions' : 'ভর্তি'}: {moreReports.admissionFunnelRows.map(x => `${x.label} ${toBn(x.value)}`).join(' · ')}
              </p>
              <p className="text-[12px] font-semibold text-[#8a93a8]">
                {isEn ? 'Incomplete info' : 'অসম্পূর্ণ তথ্য'}: {isEn ? 'phone' : 'ফোন'} {toBn(moreReports.incompleteInfo.phone)} · {isEn ? 'guardian' : 'অভিভাবক'} {toBn(moreReports.incompleteInfo.guardian)} · {isEn ? 'roll' : 'রোল'} {toBn(moreReports.incompleteInfo.roll)}
                {moreReports.calendarUpcoming.length > 0 ? ` · ${isEn ? 'Next' : 'সামনে'}: ${moreReports.calendarUpcoming[0].label} (${toBn(moreReports.calendarUpcoming[0].display)})` : ''}
              </p>
            </section>
            <section className={`${cardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#dbeafe] dark:bg-blue-500/15 text-[#2563eb] dark:text-blue-300 flex items-center justify-center">
                  <Users size={15} />
                </span>
                {isEn ? 'Students by class' : 'শ্রেণিভিত্তিক শিক্ষার্থী'}
              </h3>
              {staffByClass.length === 0 ? (
                <p className="text-xs text-[#8a93a8] font-medium py-1">{isEn ? 'No active students yet.' : 'এখনো সক্রিয় শিক্ষার্থী নেই।'}</p>
              ) : (
                <div className="space-y-2.5">
                  {staffByClass.map(c => (
                    <button
                      key={c.className}
                      onClick={() => handleOpenModule('mobile_students')}
                      className="w-full text-left cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150"
                    >
                      <div className="flex items-center justify-between text-[12px] font-semibold mb-1">
                        <span>{c.className}</span>
                        <span>{toBn(c.count)} {isEn ? 'students' : 'জন'}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                        <div
                          className="h-full rounded-full brand-flat"
                          style={{ width: `${Math.round((c.count / Math.max(...staffByClass.map(x => x.count), 1)) * 100)}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300 flex items-center justify-center">
                    <Bell size={15} />
                  </span>
                  {isEn ? 'Notice board' : 'নোটিশ বোর্ড'}
                </h3>
                <button
                  onClick={() => handleOpenModule('notice_board')}
                  className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
                >
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              {notices.length === 0 ? (
                <p className="text-xs text-[#8a93a8] font-medium py-1">{isEn ? 'No notices yet.' : 'এখনো কোনো নোটিশ নেই।'}</p>
              ) : (
                <div className="space-y-2">
                  {notices.slice(0, 5).map(n => (
                    <button
                      key={n.id}
                      onClick={() => handleOpenModule('notice_board')}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#f8fafc] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/5 text-left active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-xl bg-[#fef3c7] dark:bg-amber-500/15 text-[#d97706] dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Bell size={14} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-bold truncate">{n.title}</span>
                        <span className="block text-[11px] text-[#8a93a8]">{toBn(n.publishDate || (n as any).date || '')}</span>
                      </span>
                      <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* PRINCIPAL: today's report — whole madrasa, recorded-only
            attendance with an honest not-taken state (MadrasaReports
            pattern), real ledger money only. */}
        {userRole === 'principal' && mobileVisibleSections.includes('attendance') && (
          <div data-dashboard-section="attendance">
          <section className={`${premiumCardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <Sun size={15} />
                </span>
                {isEn ? "Today's report" : 'আজকের প্রতিবেদন'}
              </h3>
              <button
                onClick={() => handleOpenModule('attendance_reports')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            {/* Today's picture is people, not money (16 Dec, Sagor:
                dashboard was mostly finance; money lives in the
                compact finance cards below, once). */}
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => handleOpenModule('mobile_absent')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                <p className={premiumSectionLabelCls}>{isEn ? 'Absent today' : 'আজ অনুপস্থিত'}</p>
                <p className={`${premiumAmountCls} text-[#dc2626] dark:text-rose-300`}>{principalTodayAttendance.total === 0 ? '—' : `${toBn(principalReportExtras.absentToday)} ${isEn ? '' : 'জন'}`}</p>
              </button>
              <button type="button" onClick={() => handleOpenModule('staff_attendance')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                <p className={premiumSectionLabelCls}>{isEn ? 'Staff present' : 'শিক্ষক উপস্থিত'}</p>
                <p className={`${premiumAmountCls} text-[#059669] dark:text-emerald-300`}>{principalReportExtras.staffRecordedToday === 0 ? '—' : `${toBn(principalReportExtras.staffPresentToday)}/${toBn(principalReportExtras.staffRecordedToday)}`}</p>
              </button>
              <button type="button" onClick={() => handleOpenModule('mobile_routine')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                <p className={premiumSectionLabelCls}>{isEn ? 'Classes today' : 'আজকের ক্লাস'}</p>
                <p className={premiumAmountCls}>{principalReportExtras.routineTodayCount === 0 ? '—' : `${toBn(principalReportExtras.routineTodayCount)} ${isEn ? '' : 'টি'}`}</p>
              </button>
            </div>
            {/* 7-day attendance trend — recorded days only, honest gaps. */}
            <div data-dashboard-section="attendanceTrend" className="space-y-2 pt-1">
              <p className={premiumSectionLabelCls}>{isEn ? 'Attendance — last 7 days' : 'হাজিরা — শেষ ৭ দিন'}</p>
              {principalReportExtras.trend7.every(d => d.rate === null) ? (
                <p className="text-xs font-semibold text-[#8a93a8] py-1">{isEn ? 'No attendance recorded in the last 7 days.' : 'শেষ ৭ দিনে হাজিরা রেকর্ড নেই।'}</p>
              ) : (
                <div className="flex items-center gap-3">
                  <span data-ring="attendance">
                    <Ring pct={principalTodayAttendance.total > 0 ? principalTodayAttendance.rate : null}>
                      <span className="text-[13px] font-black tabular-nums leading-none">{principalTodayAttendance.total > 0 ? `${toBn(principalTodayAttendance.rate)}%` : '—'}</span>
                      <span className="text-[9px] font-bold text-[#8a93a8] mt-0.5">{isEn ? 'today' : 'আজ'}</span>
                    </Ring>
                  </span>
                <div className="flex-1 flex items-end gap-2 h-[72px]">
                  {principalReportExtras.trend7.map(d => (
                    <div key={d.date} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                      <span className="text-[10px] font-black tabular-nums">{d.rate === null ? '—' : `${toBn(d.rate)}%`}</span>
                      <div className="w-full max-w-[28px] rounded-t-lg bg-[var(--color-brand)] opacity-80" style={{ height: `${d.rate === null ? 4 : Math.max(8, d.rate * 0.45)}px` }} />
                      <span className="text-[10px] font-bold text-[#7a847e] dark:text-slate-400">{d.label}</span>
                    </div>
                  ))}
                </div>
                </div>
              )}
            </div>
            {/* Class-wise today (desktop attendance report) — the total
                % already lives in hero + stat card, not repeated here. */}
            {principalTodayAttendance.total === 0 ? (
              <p className="text-xs font-semibold text-[#8a93a8] py-1">
                {isEn ? 'No attendance taken today yet.' : 'আজ এখনো হাজিরা নেওয়া হয়নি।'}
              </p>
            ) : (
              <div className="space-y-2 pt-1">
                <p className={premiumSectionLabelCls}>{isEn ? 'Attendance by class today' : 'শ্রেণি অনুযায়ী আজকের হাজিরা'}</p>
                <div className="grid grid-cols-2 gap-2">
                  {classes.map(c => {
                    const recs = filterStudentRecordsByDateAndClass(dailyStudentAttendance, new Date().toISOString().split('T')[0], c.name || '');
                    if (recs.length === 0) return null;
                    const present = recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
                    return (
                      <div key={c.id || c.name} data-bar="class-heat" className="relative flex items-center justify-between gap-2 min-w-0 overflow-hidden rounded-xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] px-3 py-2.5">
                        <span className="absolute inset-y-0 left-0 bg-[var(--color-brand)] opacity-[0.13]" style={{ width: `${Math.round((present / recs.length) * 100)}%` }} />
                        <span className="relative text-[12px] font-bold truncate">{c.nameBn || c.name}</span>
                        <span className="relative text-[12px] font-black tabular-nums shrink-0">{toBn(Math.round((present / recs.length) * 100))}% · {toBn(present)}/{toBn(recs.length)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
                  </div>
        )}

        {/* PRINCIPAL: Due report with aging buckets (Tutor pattern) over
            all active students — same buckets/rows as the cashier's
            report, same Collect/WhatsApp/call handlers. */}
        {userRole === 'principal' && mobileVisibleSections.includes('finance') && (
          <div data-dashboard-section="finance">
          <section className={`${premiumCardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <Wallet size={15} />
                </span>
                {isEn ? 'Due report' : 'বকেয়া রিপোর্ট'}
              </h3>
              <button
                onClick={() => handleOpenModule('mobile_dues')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3">
                <p className={premiumSectionLabelCls}>{isEn ? 'This month' : 'চলতি মাস'}</p>
                <p className={`${premiumAmountCls} text-[#dc2626] dark:text-rose-300`}>৳{toBn(allDuesSummary.currentMonthDue.toLocaleString('en-IN'))}</p>
              </div>
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3">
                <p className={premiumSectionLabelCls}>{isEn ? '1 month old' : '১ মাস আগের'}</p>
                <p className={`${premiumAmountCls} text-[#d97706] dark:text-amber-300`}>৳{toBn(cashierAging.oneMonthOld.toLocaleString('en-IN'))}</p>
              </div>
              <div className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3">
                <p className={premiumSectionLabelCls}>{isEn ? '2+ months old' : '২+ মাস আগের'}</p>
                <p className={`${premiumAmountCls} text-[#be123c] dark:text-rose-300`}>৳{toBn(cashierAging.twoPlus.toLocaleString('en-IN'))}</p>
              </div>
            </div>
            <DuesAgingBar current={allDuesSummary.currentMonthDue} one={cashierAging.oneMonthOld} twoPlus={cashierAging.twoPlus} isEn={isEn} toBn={toBn} />
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold">{isEn ? 'Total dues' : 'মোট বকেয়া'} · {toBn(cashierAging.agedRows.length)} {isEn ? 'debtors' : 'জন বকেয়াদার'}</span>
            </div>
            {cashierAging.agedRows.length > 0 && (
              <div className="space-y-1">
                <p className={premiumSectionLabelCls}>{isEn ? 'Highest dues' : 'সবচেয়ে বেশি বকেয়া'}</p>
                {cashierAging.agedRows.slice(0, 3).map(r => (
                  <button key={r.student.id} type="button" onClick={() => handleOpenModule('mobile_dues')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[32px]">
                    <span className="flex-1 min-w-0 truncate text-[12px] font-bold">{r.student.nameBn || r.student.name} <span className="text-[#8a93a8] font-semibold">· {r.student.classLevel}</span></span>
                    <span className="shrink-0 text-[12px] font-black tabular-nums text-[#be123c] dark:text-rose-300">৳{toBn(r.aging.totalAged.toLocaleString('en-IN'))}</span>
                  </button>
                ))}
              </div>
            )}
            {cashierAging.agedRows.length === 0 && (
              <p className="text-xs font-semibold text-[#059669] dark:text-emerald-300 py-1">{isEn ? 'No dues from finished months ✓' : 'শেষ হওয়া মাসের কোনো বকেয়া নেই ✓'}</p>
            )}
          </section>
                  </div>
        )}

        {/* PRINCIPAL: this month's report — ledger income/expense/net +
            monthly attendance from recorded days only. */}
        {userRole === 'principal' && ( // incomeExpense always visible on mobile (month card), even when desktop-hidden
          <div data-dashboard-section="incomeExpense">
          <section className={`${premiumCardCls} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <BarChart3 size={15} />
                </span>
                {isEn ? "This month's accounts" : 'এই মাসের হিসাব'}
              </h3>
              <button
                onClick={() => handleOpenModule('finance_reports')}
                className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer"
              >
                {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
              </button>
            </div>
            <div className="flex items-center justify-between text-[12px] font-semibold">
              <span>{isEn ? 'Income' : 'আয়'}</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap text-[#059669] dark:text-emerald-300 font-black">৳{toBn(principalMonthSummary.income.toLocaleString('en-IN'))}</span>
            </div>
            <div className="flex items-center justify-between text-[12px] font-semibold">
              <span>{isEn ? 'Expense' : 'ব্যয়'}</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap text-[#dc2626] dark:text-rose-300 font-black">৳{toBn(principalMonthSummary.expense.toLocaleString('en-IN'))}</span>
            </div>
            <div className="flex items-center justify-between text-[12px] font-black pt-2 border-t border-dashed border-[#e7e2d9] dark:border-white/10">
              <span>{isEn ? 'Net' : 'নিট'}</span>
              <span className={`${premiumNumberCls} shrink-0 whitespace-nowrap`}>৳{toBn(principalMonthSummary.net.toLocaleString('en-IN'))}</span>
            </div>
            {principalMonthSummary.attTotal === 0 ? (
              <p className="text-xs font-semibold text-[#8a93a8] py-1">
                {isEn ? 'No attendance records this month yet.' : 'এই মাসে এখনো হাজিরা রেকর্ড নেই।'}
              </p>
            ) : (
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-bold">{isEn ? 'Monthly attendance (recorded days)' : 'মাসিক হাজিরা (রেকর্ডকৃত দিন)'}</span>
                <span className="text-xs font-black">
                  {toBn(principalMonthSummary.attRate)}% · {toBn(principalMonthSummary.recordedDays)} {isEn ? 'days' : 'দিন'}
                </span>
              </div>
            )}
          </section>
                  </div>
        )}

        {/* PRINCIPAL fee collection summary — this month expected vs
            paid from the shared dues summary + today's collection. */}
        {userRole === 'principal' && mobileVisibleSections.includes('feeCollection') && (
          <div data-dashboard-section="feeCollection">
            <section className={`${premiumCardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                    <Wallet size={15} />
                  </span>
                  {isEn ? 'Fee collection' : 'ফি আদায়'}
                </h3>
                <button onClick={() => handleOpenModule('finance_reports')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              <div className="flex items-center justify-between text-[12px] font-semibold">
                <span>{isEn ? "This month's fee" : 'চলতি মাসের ফি'}</span>
                <span className="font-black">৳{toBn(monthlyCollectionTrend.thisMonthExpected.toLocaleString('en-IN'))}</span>
              </div>
              <div className="flex items-center justify-between text-[12px] font-semibold">
                <span>{isEn ? 'Paid this month' : 'এই মাসে আদায়'}</span>
                <span className="text-[#059669] dark:text-emerald-300 font-black">৳{toBn(monthlyCollectionTrend.thisMonthPaid.toLocaleString('en-IN'))}</span>
              </div>
              <div className="h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                <div className="h-full rounded-full bg-[var(--color-brand)]" style={{ width: `${monthlyCollectionTrend.thisMonthExpected > 0 ? Math.min(100, Math.round((monthlyCollectionTrend.thisMonthPaid / monthlyCollectionTrend.thisMonthExpected) * 100)) : 0}%` }} />
              </div>
              <p className="text-[11px] font-semibold text-[#8a93a8]">
                {monthlyCollectionTrend.thisMonthExpected > 0
                  ? `${isEn ? 'Collected' : 'আদায় হয়েছে'} ${toBn(Math.round((monthlyCollectionTrend.thisMonthPaid / monthlyCollectionTrend.thisMonthExpected) * 100))}%`
                  : (isEn ? 'No fee expected this month.' : 'এই মাসে ফি ধার্য নেই।')}
              </p>
            </section>
          </div>
        )}

        {/* PRINCIPAL academic snapshot — class counts + latest exam;
            merit/at-risk detail lives behind the reports door. */}
        {userRole === 'principal' && mobileVisibleSections.includes('academic') && (
          <div data-dashboard-section="academic">
            <section className={`${premiumCardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                    <GraduationCap size={15} />
                  </span>
                  {isEn ? 'Academic overview' : 'একাডেমিক চিত্র'}
                </h3>
                <button onClick={() => handleOpenModule('academic_reports')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              {principalDashboard.classCounts.length === 0 ? (
                <p className="text-xs font-semibold text-[#8a93a8] py-1">{isEn ? 'No active students yet.' : 'এখনো কোনো সক্রিয় শিক্ষার্থী নেই।'}</p>
              ) : (
                <div className="space-y-1.5" data-bar="gender">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Students by class' : 'শ্রেণি অনুযায়ী শিক্ষার্থী'}{principalReportExtras.genderSplit.male + principalReportExtras.genderSplit.female > 0 ? ` · ছাত্র ${toBn(principalReportExtras.genderSplit.male)} · ছাত্রী ${toBn(principalReportExtras.genderSplit.female)}` : ''}</p>
                  {principalReportExtras.genderSplit.male + principalReportExtras.genderSplit.female > 0 && (
                    <StackedBar segments={[{ value: principalReportExtras.genderSplit.male, color: 'var(--color-brand)' }, { value: principalReportExtras.genderSplit.female, color: '#d97706' }]} />
                  )}
                </div>
              )}
              {principalReportExtras.marksStudents > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Latest exam — merit & attention' : 'সর্বশেষ পরীক্ষা — মেধা ও নজর'}</p>
                  {principalReportExtras.meritTop.map((m, i) => (
                    <div key={`${m.name}-${i}`} className="flex items-center justify-between text-[12px]">
                      <span className="font-bold truncate">{toBn(i + 1)}. {m.name} <span className="text-[#7a847e] dark:text-slate-400 font-semibold">· {m.classLevel}</span></span>
                      <span className="font-black tabular-nums shrink-0">GPA {toBn(m.gpa.toFixed(2))}</span>
                    </div>
                  ))}
                  <p className="text-[11px] font-semibold text-[#8a93a8]">
                    {isEn ? `Marks for ${principalReportExtras.marksStudents} students · ${principalReportExtras.atRiskCount} need attention (fail / GPA < 2)` : `${toBn(principalReportExtras.marksStudents)} জনের নম্বর উঠেছে · ${toBn(principalReportExtras.atRiskCount)} জনের দিকে নজর দরকার (অকৃতকার্য / GPA ২-এর নিচে)${principalReportExtras.absentExamCount > 0 ? ` · পরীক্ষা দেয়নি/বেশি অনুপস্থিত ${toBn(principalReportExtras.absentExamCount)} জন` : ''}`}
                  </p>
                  {principalReportExtras.gpaBands.some(b => b.count > 0) && (
                    <div className="space-y-1 pt-1" data-bar="gpa">
                      <p className={premiumSectionLabelCls}>{isEn ? 'GPA distribution' : 'GPA অনুযায়ী ভাগ'}</p>
                      {principalReportExtras.gpaBands.map(b => (
                        <div key={b.label} className="flex items-center gap-2 text-[11px] font-semibold">
                          <span className="w-[74px] shrink-0 whitespace-nowrap">{b.label}</span>
                          <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                            <span className={`block h-full rounded-full ${b.label === 'নজর দরকার' ? 'bg-[#dc2626]' : 'bg-[var(--color-brand)] opacity-80'}`} style={{ width: `${principalReportExtras.marksStudents > 0 ? Math.round((b.count / principalReportExtras.marksStudents) * 100) : 0}%` }} />
                          </span>
                          <span className="w-8 shrink-0 text-right font-black tabular-nums">{toBn(b.count)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => handleOpenModule('results')} className="flex items-center gap-2 rounded-xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] px-3 py-3 min-h-[52px] text-left cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  <Award size={17} className="text-[var(--color-brand)] shrink-0" />
                  <span className="text-[12px] font-bold leading-tight">{isEn ? 'Merit list' : 'মেধা তালিকা'}</span>
                </button>
                <button type="button" onClick={() => handleOpenModule('academic_reports')} className="flex items-center gap-2 rounded-xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] px-3 py-3 min-h-[52px] text-left cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                  <ListChecks size={17} className="text-[var(--color-brand)] shrink-0" />
                  <span className="text-[12px] font-bold leading-tight">{isEn ? 'Needs attention' : 'নজর দেওয়ার তালিকা'}</span>
                </button>
              </div>
              {principalDashboard.latestExam && (
                <button type="button" onClick={() => handleOpenModule('results')} className="w-full text-left flex items-center gap-2 px-1 py-2 min-h-[44px] cursor-pointer">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-bold truncate">{principalDashboard.latestExam.nameBn || principalDashboard.latestExam.name}</span>
                    <span className="block text-[11px] text-[#8a93a8]">{isEn ? 'Marks entered' : 'নম্বর উঠেছে'} {toBn(principalDashboard.latestExamMarks)} {isEn ? '' : 'টি'}</span>
                  </span>
                  <ChevronRight size={14} className="text-[#c3c9d9] shrink-0" />
                </button>
              )}
            </section>
          </div>
        )}


        {/* PRINCIPAL class seat aim — 30 per class (16 Dec, Sagor). */}
        {userRole === 'principal' && principalReportExtras.seatRows.length > 0 && (
          <div data-dashboard-section="seatAim">
            <section className={`${premiumCardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                    <Users size={15} />
                  </span>
                  {isEn ? 'Seats filled by class' : 'শ্রেণি অনুযায়ী আসন পূরণ'}
                </h3>
                <button onClick={() => handleOpenModule('mobile_classes')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <span data-ring="seats">
                  <Ring pct={principalReportExtras.seatTotal > 0 ? Math.round((principalReportExtras.seatFilled / principalReportExtras.seatTotal) * 100) : null}>
                    <span className="text-[13px] font-black tabular-nums leading-none">{principalReportExtras.seatTotal > 0 ? `${toBn(Math.round((principalReportExtras.seatFilled / principalReportExtras.seatTotal) * 100))}%` : '—'}</span>
                    <span className="text-[9px] font-bold text-[#8a93a8] mt-0.5">{isEn ? 'filled' : 'পূর্ণ'}</span>
                  </Ring>
                </span>
                <p className="flex-1 min-w-0 text-[11px] font-semibold text-[#8a93a8]">
                  {isEn
                    ? `Aim 30 per class · ${principalReportExtras.seatFilled}/${principalReportExtras.seatTotal} seats filled · ${principalReportExtras.seatEmpty} empty${principalReportExtras.seatOver > 0 ? ` · ${principalReportExtras.seatOver} over aim` : ''} · ${principalReportExtras.seatBelowAim} classes below aim`
                    : `প্রতি শ্রেণিতে লক্ষ্য ৩০ জন · ${toBn(principalReportExtras.seatFilled)}/${toBn(principalReportExtras.seatTotal)} আসন পূর্ণ · ${toBn(principalReportExtras.seatEmpty)}টি খালি${principalReportExtras.seatOver > 0 ? ` · লক্ষ্যের বেশি ${toBn(principalReportExtras.seatOver)} জন` : ''} · ${toBn(principalReportExtras.seatBelowAim)}টি শ্রেণি লক্ষ্যের নিচে`}
                </p>
              </div>
              <div className="space-y-1.5">
                {principalReportExtras.seatRows.map(r => (
                  <button key={r.name} type="button" onClick={() => handleOpenModule('mobile_classes')} className="w-full flex items-center gap-2 cursor-pointer min-h-[28px] text-left">
                    <span className="w-[86px] shrink-0 text-[11px] font-bold truncate">{r.name}</span>
                    <span className="flex-1 h-2.5 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                      <span className={`block h-full rounded-full ${r.count >= r.aim ? 'bg-[#059669]' : 'bg-[var(--color-brand)] opacity-80'}`} style={{ width: `${Math.min(100, Math.round((r.count / r.aim) * 100))}%` }} />
                    </span>
                    <span className={`w-14 shrink-0 text-right text-[11px] font-black tabular-nums ${r.count < r.aim ? 'text-[#d97706] dark:text-amber-300' : 'text-[#059669] dark:text-emerald-300'}`}>{toBn(r.count)}/{toBn(r.aim)}{r.count > r.aim ? ` +${toBn(r.count - r.aim)}` : ''}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* PRINCIPAL people & admissions — the human side of the
            madrasa, not money (16 Dec, Sagor). */}
        {userRole === 'principal' && (
          <div data-dashboard-section="peopleToday">
            <section className={`${premiumCardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                    <Users size={15} />
                  </span>
                  {isEn ? 'People & admissions' : 'মানুষ ও ভর্তি'}
                </h3>
                <button onClick={() => handleOpenModule('mobile_staff')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => handleOpenModule('mobile_staff')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Teachers & staff' : 'শিক্ষক ও কর্মী'}</p>
                  <p className={premiumAmountCls}>{toBn(principalReportExtras.staffTotal)} {isEn ? '' : 'জন'}</p>
                  <p className="text-[11px] font-semibold text-[#8a93a8] mt-0.5">{principalReportExtras.staffRecordedToday === 0 ? (isEn ? 'Staff attendance not taken today' : 'আজ স্টাফ হাজিরা নেওয়া হয়নি') : `${isEn ? 'Present' : 'উপস্থিত'} ${toBn(principalReportExtras.staffPresentToday)} · ${isEn ? 'Leave' : 'ছুটি'} ${toBn(principalReportExtras.staffLeaveToday)}`}</p>
                </button>
                <button type="button" onClick={() => handleOpenModule('mobile_admissions')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Admission applications' : 'ভর্তির আবেদন'}</p>
                  <p className={premiumAmountCls}>{toBn(principalReportExtras.admissionsThisMonth)} {isEn ? 'this month' : 'টি এই মাসে'}</p>
                  <p className="text-[11px] font-semibold text-[#8a93a8] mt-0.5">{principalReportExtras.admissionsPending > 0 ? `${toBn(principalReportExtras.admissionsPending)} ${isEn ? 'waiting for decision' : 'টি সিদ্ধান্তের অপেক্ষায়'}` : (isEn ? 'None waiting' : 'অপেক্ষায় নেই')}</p>
                </button>
                <button type="button" onClick={() => handleOpenModule('mobile_routine')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                  <p className={premiumSectionLabelCls}>{isEn ? "Today's routine" : 'আজকের রুটিন'}</p>
                  <p className={premiumAmountCls}>{principalReportExtras.routineTodayCount === 0 ? '—' : `${toBn(principalReportExtras.routineTodayCount)} ${isEn ? 'periods' : 'টি ঘণ্টা'}`}</p>
                  <p className="text-[11px] font-semibold text-[#8a93a8] mt-0.5">{principalReportExtras.routineClassesToday > 0 ? `${toBn(principalReportExtras.routineClassesToday)} ${isEn ? 'classes' : 'টি শ্রেণিতে'}` : (isEn ? 'No routine today' : 'আজ রুটিন নেই')}</p>
                </button>
                <button type="button" onClick={() => handleOpenModule('mobile_notices')} className="min-w-0 overflow-hidden rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] p-3 text-left cursor-pointer active:scale-[0.98] transition-[transform] duration-150">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Notices this month' : 'এই মাসের নোটিশ'}</p>
                  <p className={premiumAmountCls}>{toBn(principalReportExtras.noticesThisMonth)} {isEn ? '' : 'টি'}</p>
                  <p className="text-[11px] font-semibold text-[#8a93a8] mt-0.5 truncate">{principalReportExtras.latestNoticeTitle || (isEn ? 'No notice yet' : 'এখনো নোটিশ নেই')}</p>
                </button>
              </div>
              {principalReportExtras.admissionsTotal > 0 && (
                <button type="button" onClick={() => handleOpenModule('mobile_admissions')} className="w-full text-left space-y-1.5 cursor-pointer" data-bar="admission-funnel">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Admission funnel' : 'ভর্তি আবেদনের ধাপ'}</p>
                  <StackedBar segments={[
                    { value: principalReportExtras.admissionsAdmitted, color: '#059669' },
                    { value: principalReportExtras.admissionsPending, color: '#d97706' },
                    { value: principalReportExtras.admissionsRejected, color: '#dc2626' },
                  ]} />
                  <p className="flex flex-wrap gap-x-3 text-[11px] font-semibold text-[#8a93a8]">
                    <span className="whitespace-nowrap">{isEn ? 'Applied' : 'আবেদন'} {toBn(principalReportExtras.admissionsTotal)}</span>
                    <span className="whitespace-nowrap text-[#059669] dark:text-emerald-300">{isEn ? 'Admitted/approved' : 'ভর্তি/অনুমোদিত'} {toBn(principalReportExtras.admissionsAdmitted)}</span>
                    <span className="whitespace-nowrap text-[#d97706] dark:text-amber-300">{isEn ? 'Waiting' : 'অপেক্ষায়'} {toBn(principalReportExtras.admissionsPending)}</span>
                    {principalReportExtras.admissionsRejected > 0 && <span className="whitespace-nowrap text-[#dc2626] dark:text-rose-300">{isEn ? 'Rejected' : 'বাতিল'} {toBn(principalReportExtras.admissionsRejected)}</span>}
                  </p>
                </button>
              )}
              {principalReportExtras.phoneMissing > 0 && (
                <button type="button" onClick={() => handleOpenModule('mobile_students')} className="w-full text-left text-[11px] font-semibold text-[#d97706] dark:text-amber-300 cursor-pointer min-h-[44px]">
                  {isEn ? `${principalReportExtras.phoneMissing} students have no guardian phone — tap to fix` : `${toBn(principalReportExtras.phoneMissing)} জন শিক্ষার্থীর অভিভাবকের ফোন নম্বর নেই — ঠিক করতে চাপ দিন`}
                </button>
              )}
            </section>
          </div>
        )}

        {/* PRINCIPAL present-day reports — current records only,
            no projections (16 Dec, Sagor correction). */}
        {userRole === 'principal' && (
          <div data-dashboard-section="presentReports">
            <section className={`${premiumCardCls} p-5 space-y-3`}>
              <h3 className="text-sm font-black flex items-center gap-2">
                <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                  <BarChart3 size={15} />
                </span>
                {isEn ? 'More reports' : 'আরও রিপোর্ট'}
              </h3>
              <div className="text-[12px] font-semibold divide-y divide-[#f0ece3] dark:divide-white/5">
                <button type="button" onClick={() => handleOpenModule('mobile_attendance_reports')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                  <span>{isEn ? 'Chronic absentees this month (5+ days)' : 'এই মাসে বেশি অনুপস্থিত (৫+ দিন)'}{principalReportExtras.chronicTopName ? <span className="block text-[11px] text-[#8a93a8]">{principalReportExtras.chronicTopName}</span> : null}</span>
                  <span className="font-black tabular-nums shrink-0">{toBn(principalReportExtras.chronicAbsentees)} {isEn ? '' : 'জন'}</span>
                </button>
                {principalReportExtras.gpaDelta !== null && (
                  <button type="button" onClick={() => handleOpenModule('mobile_exam_analytics')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Average GPA change vs previous exam' : 'আগের পরীক্ষার তুলনায় গড় GPA'}<span className="block text-[11px] text-[#8a93a8]">{toBn(principalReportExtras.gpaCompared)} {isEn ? 'students compared' : 'জন মিলিয়ে দেখা'}</span></span>
                    <span className={`font-black tabular-nums shrink-0 ${principalReportExtras.gpaDelta >= 0 ? 'text-[#059669] dark:text-emerald-300' : 'text-[#dc2626] dark:text-rose-300'}`}>{principalReportExtras.gpaDelta >= 0 ? '+' : ''}{toBn(principalReportExtras.gpaDelta.toFixed(2))}</span>
                  </button>
                )}
                {principalReportExtras.examReadiness !== null && (
                  <button type="button" onClick={() => handleOpenModule('mobile_exams')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Latest exam marks coverage' : 'সর্বশেষ পরীক্ষায় নম্বর ওঠার হার'}</span>
                    <span className="font-black tabular-nums shrink-0">{toBn(principalReportExtras.examReadiness)}%</span>
                  </button>
                )}
                {principalReportExtras.teacherLoadMax > 0 && (
                  <button type="button" onClick={() => handleOpenModule('mobile_staff_analytics')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Teacher load — busiest vs lightest (periods/week)' : 'শিক্ষকের চাপ — সবচেয়ে বেশি বনাম কম (সপ্তাহে ঘণ্টা)'}<span className="block text-[11px] text-[#8a93a8]">{principalReportExtras.teacherLoadName}</span></span>
                    <span className="font-black tabular-nums shrink-0">{toBn(principalReportExtras.teacherLoadMax)} / {toBn(principalReportExtras.teacherLoadMin)}</span>
                  </button>
                )}
                {principalReportExtras.teacherLoadRows.length > 1 && (
                  <div className="space-y-1 py-2" data-bar="teacher-load">
                    {principalReportExtras.teacherLoadRows.map(t => (
                      <div key={t.name} className="flex items-center gap-2 text-[11px] font-semibold">
                        <span className="w-[110px] shrink-0 truncate">{t.name}</span>
                        <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                          <span className="block h-full rounded-full bg-[var(--color-brand)] opacity-80" style={{ width: `${principalReportExtras.teacherLoadMax > 0 ? Math.round((t.periods / principalReportExtras.teacherLoadMax) * 100) : 0}%` }} />
                        </span>
                        <span className="w-10 shrink-0 text-right font-black tabular-nums">{toBn(t.periods)} {isEn ? '' : 'ঘণ্টা'}</span>
                      </div>
                    ))}
                  </div>
                )}
                {principalReportExtras.dataHealth !== null && (
                  <button type="button" onClick={() => handleOpenModule('mobile_students')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Student data completeness (phone, guardian, roll, birth date)' : 'শিক্ষার্থীর তথ্য পূর্ণতা (ফোন, অভিভাবক, রোল, জন্ম তারিখ)'}</span>
                    <span className="font-black tabular-nums shrink-0">{toBn(principalReportExtras.dataHealth)}%</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        )}


        {/* PRINCIPAL: teacher evaluation summary (contract 2027). */}
        {userRole === 'principal' && (() => {
          const evalYear = String(new Date().getFullYear());
          const sum = evaluationSummary(teacherEvaluations, teachers, dailyStaffAttendance, evalYear, students);
          const renewals = contractRenewalsDue(teacherEvaluations, new Date().toISOString().slice(0, 10));
          return (
            <section data-card="teacher-evaluation-summary" className={`${premiumCardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}><Award size={15} /></span>
                  {isEn ? 'Teacher evaluation' : 'শিক্ষক মূল্যায়ন'}
                </h3>
                <button type="button" onClick={() => handleOpenModule('teacher_evaluation')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'See all' : 'সব দেখুন'} <ChevronRight size={12} />
                </button>
              </div>
              <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400 tabular-nums">
                {isEn ? 'Evaluated' : 'মূল্যায়ন সম্পূর্ণ'} {toBn(sum.evaluated)} / {toBn(sum.totalTeachers)} · {isEn ? 'excellent' : 'অতি ভালো'} {toBn(sum.bands.excellent)} · {isEn ? 'good' : 'ভালো'} {toBn(sum.bands.good)} · {isEn ? 'weak' : 'দুর্বল'} {toBn(sum.bands.weak)}
              </p>
              {renewals.length > 0 && (
                <button type="button" onClick={() => handleOpenModule('teacher_evaluation')} className="w-full text-left cursor-pointer min-h-[44px] rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3.5 py-2 text-[12px] font-bold text-amber-800 dark:text-amber-200">
                  {isEn ? 'Contract renewal due' : 'চুক্তি নবায়ন বাকি'}: {renewals.map(r => `${teachers.find((t: any) => t.id === r.teacherId)?.nameBn || teachers.find((t: any) => t.id === r.teacherId)?.name || ''} (${r.daysLeft < 0 ? (isEn ? 'expired' : 'মেয়াদ শেষ') : `${toBn(r.daysLeft)} ${isEn ? 'days left' : 'দিন বাকি'}`})`).join(' · ')}
                </button>
              )}
            </section>
          );
        })()}

        {/* PRINCIPAL deep reports (16 Dec, Sagor): curated additions,
            no repeat with cards above — subject averages, class
            comparison, money by class/category, syllabus, leave,
            incomplete info. Full lists live in the report hub. */}
        {userRole === 'principal' && (
          <div data-dashboard-section="deepReports">
            <section className={`${premiumCardCls} p-5 space-y-4`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center ${premiumIconChipCls}`}>
                    <PieChart size={15} />
                  </span>
                  {isEn ? 'Deep reports' : 'গভীর রিপোর্ট'}
                </h3>
                <button type="button" onClick={() => handleOpenModule('admin_reports')} className="text-[11px] font-bold brand-text flex items-center gap-0.5 cursor-pointer min-h-[44px]">
                  {isEn ? 'All reports' : 'সব রিপোর্ট'} <ChevronRight size={12} />
                </button>
              </div>
              {moreReports.subjectAverages.length > 0 && (
                <div className="space-y-1.5">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Subject averages — latest exam' : 'বিষয়ে গড় নম্বর — সর্বশেষ পরীক্ষা'}</p>
                  {[...moreReports.subjectAverages.slice(0, 3), ...(moreReports.subjectAverages.length > 3 ? [moreReports.subjectAverages[moreReports.subjectAverages.length - 1]] : [])].map((row, idx) => (
                    <div key={row.key || `${row.label}-${idx}`} className="flex items-center gap-2 text-[12px] font-semibold">
                      <span className="w-28 shrink-0 truncate">{row.label}</span>
                      <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                        <span className={`block h-full rounded-full ${row.value < 40 ? 'bg-[#dc2626]' : 'brand-flat'}`} style={{ width: `${row.value}%` }} />
                      </span>
                      <span className="shrink-0 font-black tabular-nums whitespace-nowrap">{toBn(row.display)}</span>
                    </div>
                  ))}
                </div>
              )}
              {moreReports.classComparison.length > 0 && (
                <div className="space-y-1.5">
                  <p className={premiumSectionLabelCls}>{isEn ? 'Class comparison — attendance this month' : 'শ্রেণি তুলনা — এই মাসের হাজিরা'}</p>
                  {[...moreReports.classComparison].sort((a, b) => b.value - a.value).slice(0, 4).map(row => (
                    <div key={row.label} className="flex items-center gap-2 text-[12px] font-semibold">
                      <span className="w-28 shrink-0 truncate">{row.label}</span>
                      <span className="flex-1 h-2 rounded-full bg-[#faf8f4] dark:bg-white/5 overflow-hidden">
                        <span className="block h-full rounded-full brand-flat" style={{ width: `${row.value}%` }} />
                      </span>
                      <span className="shrink-0 font-black tabular-nums whitespace-nowrap">{toBn(row.display)}</span>
                    </div>
                  ))}
                </div>
              )}
              {(moreReports.collectionByClass.length > 0 || moreReports.expenseCategories.length > 0) && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className={premiumSectionLabelCls}>{isEn ? 'Collection by class' : 'শ্রেণি অনুযায়ী আদায়'}</p>
                    {moreReports.collectionByClass.slice(0, 3).map(row => (
                      <p key={row.label} className="text-[12px] font-semibold flex justify-between gap-2">
                        <span className="truncate">{row.label}</span>
                        <span className="font-black tabular-nums whitespace-nowrap">{toBn(row.display)}</span>
                      </p>
                    ))}
                    {moreReports.collectionByClass.length === 0 && <p className="text-[12px] text-[#8a93a8] font-semibold">{isEn ? 'No record' : 'রেকর্ড নেই'}</p>}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className={premiumSectionLabelCls}>{isEn ? 'Expense categories' : 'ব্যয়ের খাত'}</p>
                    {moreReports.expenseCategories.slice(0, 3).map(row => (
                      <p key={row.label} className="text-[12px] font-semibold flex justify-between gap-2">
                        <span className="truncate">{row.label}</span>
                        <span className="font-black tabular-nums whitespace-nowrap">{toBn(row.display)}</span>
                      </p>
                    ))}
                    {moreReports.expenseCategories.length === 0 && <p className="text-[12px] text-[#8a93a8] font-semibold">{isEn ? 'No expense this month' : 'এই মাসে ব্যয় নেই'}</p>}
                  </div>
                </div>
              )}
              <div className="text-[12px] font-semibold divide-y divide-[#f0ece3] dark:divide-white/5">
                {moreReports.syllabusProgress.length > 0 && (
                  <button type="button" onClick={() => handleOpenModule('mobile_syllabus')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Syllabus progress — slowest' : 'সিলেবাস অগ্রগতি — সবচেয়ে পিছিয়ে'}<span className="block text-[11px] text-[#8a93a8] truncate">{moreReports.syllabusProgress[0].label}</span></span>
                    <span className="font-black tabular-nums shrink-0">{toBn(moreReports.syllabusProgress[0].display)}</span>
                  </button>
                )}
                {moreReports.examReadiness && (
                  <button type="button" onClick={() => handleOpenModule('mobile_exams')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                    <span>{isEn ? 'Marks entry by subject' : 'বিষয় অনুযায়ী নম্বর এন্ট্রি'}<span className="block text-[11px] text-[#8a93a8]">{moreReports.examReadiness.examName}</span></span>
                    <span className="font-black tabular-nums shrink-0">{toBn(moreReports.examReadiness.enteredSubjects)}/{toBn(moreReports.examReadiness.scheduledSubjects)} {isEn ? 'subjects' : 'বিষয়'}</span>
                  </button>
                )}
                <button type="button" onClick={() => handleOpenModule('mobile_leaves')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                  <span>{isEn ? 'Leave status' : 'ছুটির অবস্থা'}</span>
                  <span className="font-black tabular-nums shrink-0">{isEn ? 'waiting' : 'অপেক্ষায়'} {toBn(moreReports.leaveSummary.pending)} · {isEn ? 'approved' : 'অনুমোদিত'} {toBn(moreReports.leaveSummary.approved)}</span>
                </button>
                <button type="button" onClick={() => handleOpenModule('mobile_students')} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]">
                  <span>{isEn ? 'Incomplete info' : 'অসম্পূর্ণ তথ্য'}<span className="block text-[11px] text-[#8a93a8]">{isEn ? 'phone / guardian / roll / birth date missing' : 'ফোন / অভিভাবক / রোল / জন্ম তারিখ নেই'}</span></span>
                  <span className="font-black tabular-nums shrink-0">{toBn(moreReports.incompleteInfo.phone)} / {toBn(moreReports.incompleteInfo.guardian)} / {toBn(moreReports.incompleteInfo.roll)} / {toBn(moreReports.incompleteInfo.dob)}</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* PRINCIPAL reports + report doors (desktop counterparts). */}
        {userRole === 'principal' && mobileVisibleSections.includes('reports') && (
          <div data-dashboard-section="reports">
            <button type="button" onClick={() => handleOpenModule('admin_reports')} className={`w-full text-left ${premiumCardCls} p-4 min-h-[56px] flex items-center gap-3 cursor-pointer active:scale-[0.99] transition-[transform,background-color,border-color,color,opacity] duration-150`}>
              <span className="w-10 h-10 rounded-xl brand-soft flex items-center justify-center shrink-0"><BarChart3 size={17} /></span>
              <span className="flex-1 text-sm font-black">{isEn ? 'Madrasa reports' : 'মাদ্রাসা রিপোর্ট'}</span>
              <ChevronRight size={16} className="text-[#c3c9d9] shrink-0" />
            </button>
          </div>
        )}
        {userRole === 'principal' && mobileVisibleSections.includes('doors') && (
          <div data-dashboard-section="doors">
            <section className={`${premiumCardCls} p-4 space-y-3`}>
              <h3 className="text-sm font-black px-1">{isEn ? 'Reports' : 'প্রতিবেদন'}</h3>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { tab: 'finance_reports', label: isEn ? 'Finance' : 'আর্থিক রিপোর্ট', icon: Wallet },
                  { tab: 'attendance_reports', label: isEn ? 'Attendance' : 'হাজিরা রিপোর্ট', icon: UserCheck },
                  { tab: 'student_reports', label: isEn ? 'Students' : 'শিক্ষার্থী রিপোর্ট', icon: Users },
                  { tab: 'academic_reports', label: isEn ? 'Academic' : 'একাডেমিক রিপোর্ট', icon: BookOpen }
                ].map(r => {
                  const RIcon = r.icon;
                  return (
                    <button key={r.tab} type="button" onClick={() => handleOpenModule(r.tab)} className="flex items-center gap-2 rounded-xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/[0.07] px-3 py-3 min-h-[52px] text-left cursor-pointer active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150">
                      <RIcon size={17} className="text-[var(--color-brand)] shrink-0" />
                      <span className="text-[12px] font-bold leading-tight">{r.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {userRole === 'principal' && (
          <button
            type="button"
            data-home-all-modules
            onClick={() => { window.scrollTo(0, 0); setShowAllModules(true); }}
            className="w-full py-4 min-h-[56px] rounded-2xl brand-flat text-white text-sm font-black flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color,border-color,color,opacity] duration-150 cursor-pointer"
          >
            <LayoutGrid size={17} />
            {isEn ? 'All modules' : 'সব মডিউল'}
          </button>
        )}

        {/* Next-task nudge (non-principal roles; principal diary was a
            dead label with no door — removed 15 Dec dashboard audit) */}
        {userRole !== 'principal' && (
        <section className={`${cardCls} p-4 flex items-center gap-3`}>
          <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
            <FileText size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-bold">{roleStats.nextTaskTime}</p>
          </div>
        </section>
        )}

      </ServerDataGate>
      </main>

      {BottomNav}
      {MoreSheet}
    </div>
  );
};
