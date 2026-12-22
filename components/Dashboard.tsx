import { SUPER_ADMIN_EMAIL } from '../services/appConfig';
import { upcomingItems, bnDateLong, toBnDigits } from '../services/academicCalendarGrid';
import React, { useState, useEffect, useMemo, memo, Suspense } from 'react';
import { lazyWithRetry } from '../utils/lazyWithRetry';
// Charts load after dashboard text (13 Dec 2026 loading batch).
const GradeTierChart = lazyWithRetry(() => import('./DashboardCharts').then(m => ({ default: m.GradeTierChart })));
const PassFailChart = lazyWithRetry(() => import('./DashboardCharts').then(m => ({ default: m.PassFailChart })));
import { useApp } from '../context/AppContext';
import { 
  Users, 
  BookOpen, 
  GraduationCap, 
  TrendingUp, 
  TrendingDown,
  Award, 
  AlertCircle, 
  Calendar, 
  Sparkles, 
  CheckCircle2, 
  Loader2,
  XCircle, 
  BarChart3, 
  PieChart as PieIcon, 
  Filter, 
  ArrowUpRight, 
  ArrowDownRight, 
  Minus, 
  Search, 
  Layers, 
  Clock, 
  ChevronRight, 
  HelpCircle, 
  FileText, 
  AlertTriangle, 
  X, 
  ExternalLink, 
  ShieldAlert, 
  ListChecks, 
  Activity, 
  Check, 
  ChevronDown, 
  UserCheck,
  PenTool,
  FileSpreadsheet,
  Wallet,
  Settings as SettingsIcon,
  CreditCard,
  CheckCheck,
  Clock4,
  RefreshCw,
  Building2,
  ShieldCheck,
  Megaphone
} from 'lucide-react';
import { calcPassRate } from '../services/gradingEngine';
import { calcExamPassRate } from '../services/examPassRate';
import { classNamesMatch } from '../services/classNames';
import { DashboardDailyOverview } from './DashboardDailyOverview';
import { MadrasaReports } from './MadrasaReports';
import { DashboardAttendanceReport } from './DashboardAttendanceReport';
import { DashboardIncomeExpenseReport } from './DashboardIncomeExpenseReport';
import { DashboardFeeCollectionReport } from './DashboardFeeCollectionReport';
import { SectionCard } from './ui/SectionCard';
import {
  dashboardRoleKey,
  defaultLayout,
  loadDashboardLayout,
  loadDashboardLayoutLocal,
  resolveVisibleSections,
  type DashboardLayout
} from '../services/dashboardLayout';
import { ProgressBar } from './ui/ProgressBar';
import { calculateTotalDues, topDueEntries, localMonthStr, academicYearFallbackStartMonth, type StudentDueProfile, type TotalDueEntry } from '../services/studentDuesService';
import { getAdmissionApplications } from '../services/admissionApplicationsService';
import { sendInboxMessages, logShareOpened } from '../services/guardianMessagesService';
import { feeReminderSourceId, buildFeeReminderBody, buildWhatsAppLink, buildSmsLink } from '../services/guardianMessageRules';
import { Phone, MessageCircle, UserPlus, Send, MessageSquare } from 'lucide-react';

// =========================================================================
// TYPES FOR MEMOIZED SUB-COMPONENTS
// =========================================================================
interface StudentMetrics {
  total: number;
  active: number;
  inactive: number;
  male: number;
  female: number;
}

interface FinanceMetrics {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
}

interface StructureMetrics {
  classesCount: number;
  subjectsCount: number;
  teachersCount: number;
}

interface ExamMatrixItem {
  examId: string;
  examName: string;
  examNameBn?: string;
  category: string;
  status: string;
  isFinalized: boolean;
  expectedMarks: number;
  enteredMarks: number;
  pendingMarks: number;
  progress: number;
  classes: Array<{
    className: string;
    studentCount: number;
    subjectCount: number;
    expectedMarks: number;
    enteredMarks: number;
    pendingMarks: number;
    progress: number;
    isCompleted: boolean;
  }>;
}

interface ClassSummaryCardItem {
  id: string;
  name: string;
  nameBn?: string;
  studentCount: number;
  evaluatedCount: number;
  absentCount: number;
  passRate: number;
  averageGpa: number;
}

// Convert English digits to Bengali numerals helper
const toBanglaDigits = (num: number | string | undefined | null, language: string) => {
  if (num === undefined || num === null || num === '') return '';
  const str = String(num);
  if (language !== 'bn') return str;
  const banglaNums: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
    '.': '.'
  };
  return str.split('').map(char => banglaNums[char] || char).join('');
};


// =========================================================================
// 3. QUICK LAUNCHPAD — removed in Phase 3 Batch 1: the same nine actions now
// live in the brand hero footer of DashboardDailyOverview (PageHeader tiles),
// so the dashboard opens with one unified Tutor-pattern header instead of
// two stacked shortcut blocks. Navigation targets were identical.
// =========================================================================

// =========================================================================
// 4. MEMOIZED EVALUATION PIPELINE COMPONENT
// =========================================================================
interface EvaluationPipelineProps {
  matrix: ExamMatrixItem[];
  progressPercent: number;
  selectedAcademicYear: string;
  onSelectExamAndNavigate: (examId: string, tab: string) => void;
  language: string;
}

const EvaluationPipeline = memo<EvaluationPipelineProps>(({
  matrix,
  progressPercent,
  selectedAcademicYear,
  onSelectExamAndNavigate,
  language
}) => {
  if (matrix.length === 0) return null;

  return (
    <SectionCard
      title={language === 'bn' ? 'টার্ম ও পরীক্ষার মূল্যায়ন পাইপলাইন' : 'Marks Evaluation & Result Pipeline'}
      icon={ListChecks}
      iconTone="amber"
      bodyClassName="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
      action={
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সেশন অগ্রগতি:' : 'Session Progress:'}
          </span>
          <span className="rounded-full px-2.5 py-0.5 font-bold text-xs border" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)', borderColor: 'var(--color-brand-ring)' }}>
            {toBanglaDigits(progressPercent, language)}%
          </span>
        </div>
      }
    >
        {matrix.map((matrixExam) => (
          <div
            key={matrixExam.examId}
            className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 hover:border-slate-300 dark:hover:border-slate-600 transition-all space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {language === 'bn' ? matrixExam.examNameBn || matrixExam.examName : matrixExam.examName}
                </h3>
                <span className="text-[11px] text-slate-400 block">
                  {matrixExam.category} • {toBanglaDigits(selectedAcademicYear, language)}
                </span>
              </div>

              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                matrixExam.isFinalized
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : matrixExam.progress >= 100
                  ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300'
                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              }`}>
                {matrixExam.isFinalized
                  ? (language === 'bn' ? 'ফাইনাল' : 'Final')
                  : matrixExam.progress >= 100
                  ? (language === 'bn' ? 'সম্পন্ন' : 'Ready')
                  : (language === 'bn' ? `${toBanglaDigits(matrixExam.pendingMarks, language)} বাকি` : `${matrixExam.pendingMarks} Left`)}
              </span>
            </div>

            {/* Progress Bar */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1 font-medium">
                <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'অগ্রগতি' : 'Progress'}</span>
                <span className="text-slate-700 dark:text-slate-200 font-bold">{toBanglaDigits(matrixExam.progress, language)}%</span>
              </div>
              <ProgressBar
                value={matrixExam.progress}
                tone={matrixExam.progress >= 100 ? 'emerald' : matrixExam.progress >= 60 ? 'brand' : 'amber'}
              />
            </div>

            {/* Classes breakdown list */}
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-700/60 text-xs">
              {matrixExam.classes.slice(0, 4).map((clsItem, cIdx) => (
                <div key={cIdx} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-700 dark:text-slate-200 font-medium truncate max-w-[120px]">
                    {clsItem.className}
                  </span>
                  <div>
                    {clsItem.isCompleted ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                        <Check size={11} /> {language === 'bn' ? 'সম্পন্ন' : 'Done'}
                      </span>
                    ) : clsItem.expectedMarks === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        {toBanglaDigits(clsItem.pendingMarks, language)} {language === 'bn' ? 'বাকি' : 'left'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                onClick={() => onSelectExamAndNavigate(matrixExam.examId, 'marks')}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white text-xs font-semibold text-center transition cursor-pointer"
              >
                {language === 'bn' ? 'নম্বর এন্ট্রি' : 'Enter Marks'}
              </button>
              <button
                onClick={() => onSelectExamAndNavigate(matrixExam.examId, 'results')}
                className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold text-center transition cursor-pointer"
              >
                {language === 'bn' ? 'রেজাল্ট' : 'Results'}
              </button>
            </div>
          </div>
        ))}
    </SectionCard>
  );
});
EvaluationPipeline.displayName = 'EvaluationPipeline';

// =========================================================================
// 5. MEMOIZED CLASS SUMMARY GRID COMPONENT
// =========================================================================
interface ClassGridProps {
  classCards: ClassSummaryCardItem[];
  language: string;
}

const ClassGrid = memo<ClassGridProps>(({ classCards, language }) => {
  return (
    <SectionCard
      title={language === 'bn' ? 'শ্রেণিভিত্তিক শিক্ষার্থী ও পারফরম্যান্স খতিয়ান' : 'Class Enrolment & Performance Grid'}
      icon={GraduationCap}
      iconTone="brand"
      bodyClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
      action={
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full border" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)', borderColor: 'var(--color-brand-ring)' }}>
          {toBanglaDigits(classCards.length, language)} {language === 'bn' ? 'শ্রেণি' : 'Classes'}
        </span>
      }
    >
        {classCards.map((clsCard, i) => (
          <div
            key={clsCard.id}
            className={`p-4 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-50/60 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-all space-y-2.5${i === classCards.length - 1 && (classCards.length + 1) % 12 === 0 ? ' sm:col-span-2 lg:col-span-2 xl:col-span-2' : ''}`}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {clsCard.name}
              </h4>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)' }}>
                {toBanglaDigits(clsCard.studentCount, language)} {language === 'bn' ? 'জন' : 'students'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 block text-[10px] font-medium">{language === 'bn' ? 'পাস' : 'Pass'}</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 text-xs">{toBanglaDigits(clsCard.passRate, language)}%</span>
              </div>
              {clsCard.absentCount > 0 && (
                <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                  <span className="text-slate-400 block text-[10px] font-medium">{language === 'bn' ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত' : 'Did not sit/absent 4+'}</span>
                  <span className="font-bold text-slate-600 dark:text-slate-300 text-xs">{toBanglaDigits(clsCard.absentCount, language)} {language === 'bn' ? 'জন' : ''}</span>
                </div>
              )}
              <div className="bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                <span className="text-slate-400 block text-[10px] font-medium">{language === 'bn' ? 'গড় GPA' : 'Avg GPA'}</span>
                <span className="font-bold text-[var(--color-brand)] dark:text-teal-300 text-xs">{toBanglaDigits(clsCard.averageGpa.toFixed(2), language)}</span>
              </div>
            </div>
          </div>
        ))}
    </SectionCard>
  );
});
ClassGrid.displayName = 'ClassGrid';

// =========================================================================
// 5B. URGENT NOTICES CARD (Overview view)
// The old notice marquee banner that sat above the hero was deleted at the
// owner's direction. Urgent/cancellation notices now live here — a compact
// card inside the Overview view, rendered only when such notices exist.
// =========================================================================
interface UrgentNoticeItem {
  id: string;
  title: string;
  category?: string;
  priority?: string;
  date?: string;
  createdAt?: string;
}

const UrgentNoticesCard = memo<{ notices: UrgentNoticeItem[]; language: string; onOpenNoticeBoard: () => void }>(({
  notices,
  language,
  onOpenNoticeBoard
}) => {
  if (notices.length === 0) return null;
  const isBn = language === 'bn';
  return (
    <SectionCard
      title={isBn ? 'জরুরি নোটিশ' : 'Urgent Notices'}
      icon={AlertTriangle}
      iconTone="rose"
      bodyClassName="space-y-2"
      action={
        <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          {toBanglaDigits(notices.length, language)} {isBn ? 'টি' : ''}
        </span>
      }
    >
      {notices.map(n => (
        <button
          key={n.id}
          onClick={onOpenNoticeBoard}
          className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all text-left cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span className="min-w-0">
              <span className="font-bold text-xs text-slate-900 dark:text-white block truncate">{n.title}</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {n.category} • {(n.date || n.createdAt || '').slice(0, 10)}
              </span>
            </span>
          </span>
          <ChevronRight size={14} className="text-rose-400 shrink-0" />
        </button>
      ))}
    </SectionCard>
  );
});
UrgentNoticesCard.displayName = 'UrgentNoticesCard';

// =========================================================================
// 5C. ACTION ROW (Action & Advice view) — one pending-task row
// =========================================================================
interface ActionRowProps {
  icon: React.ElementType;
  iconCls: string;
  title: string;
  detail?: string;
  count: number;
  language: string;
  onClick: () => void;
}

const ActionRow = memo<ActionRowProps>(({ icon: Icon, iconCls, title, detail, count, language, onClick }) => (
  <button
    onClick={onClick}
    className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[var(--color-brand-ring)] transition-all text-left cursor-pointer"
  >
    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconCls}`}>
      <Icon size={18} />
    </span>
    <span className="flex-1 min-w-0">
      <span className="font-bold text-sm text-slate-900 dark:text-white block truncate">{title}</span>
      {detail && <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">{detail}</span>}
    </span>
    <span className="rounded-full px-2.5 py-1 text-xs font-black bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shrink-0">
      {toBanglaDigits(count, language)}
    </span>
    <ChevronRight size={16} className="text-slate-400 shrink-0" />
  </button>
));
ActionRow.displayName = 'ActionRow';

// =========================================================================
// 6. MAIN DASHBOARD ORCHESTRATOR COMPONENT
// =========================================================================
export const Dashboard = () => {
  const {
    students = [],
    subjects = [],
    marks = [],
    exams = [],
    classes = [],
    academicYears = [],
    schoolProfile,
    transactions = [],
    feeStructures = [],
    feeTypes = [],
    notices = [],
    calendarEvents = [],
    staffLeaves = [],
    dailyStudentAttendance = [],
    teachers = [],
    currentUser,
    isOwnerAdmin,
    isSuperAdmin,
    currentMember,
    pendingMembers = [],
    pendingMembersError = null,
    refreshPendingMembers,
    t, 
    language = 'bn', 
    setIsRecoveryModalOpen,
    setActiveTab,
    // The exam selector is shared (AppContext): every pass-rate surface
    // reads this one id, so it never resets on navigation.
    selectedExamId,
    setSelectedExamId
  } = useApp();

  // Academic Year State
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(() => {
    const currentYearObj = (academicYears || []).find(y => y.isCurrent || y.status === 'ACTIVE');
    return currentYearObj?.name || schoolProfile?.academicYear || new Date().getFullYear().toString();
  });

  const [selectedClass, setSelectedClass] = useState<string>('All');
  // "আজকের করণীয়" mount load (16–17 Nov audit): the actionData memo
  // below only re-reads the non-React admission store when the refresh
  // tick bumps, so the first paint could stay blank until mount.
  // The tick forces one fresh recompute right after mount; the flag
  // drives the loading row (and gates the all-clear message).
  const [todayTasksRefreshTick, setTodayTasksRefreshTick] = useState(0);
  const [todayTasksLoaded, setTodayTasksLoaded] = useState(false);

  // Dashboard layout (22 Nov 2026): each user arranges their own
  // dashboard in My Settings; sections render in that order, hidden
  // ones do not render. Cloud load on mount; the arrange panel in
  // Settings dispatches 'dashboard-layout-changed' after every save.
  const layoutUserId = currentUser?.id || 'anonymous';
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayout>(() =>
    loadDashboardLayoutLocal(layoutUserId) ?? defaultLayout()
  );
  useEffect(() => {
    let cancelled = false;
    loadDashboardLayout(layoutUserId).then(({ layout }) => { if (!cancelled) setDashboardLayout(layout); });
    const onChanged = () => {
      const local = loadDashboardLayoutLocal(layoutUserId);
      if (local) setDashboardLayout(local);
    };
    window.addEventListener('dashboard-layout-changed', onChanged);
    return () => { cancelled = true; window.removeEventListener('dashboard-layout-changed', onChanged); };
  }, [layoutUserId]);
  const dashboardRole = dashboardRoleKey(currentUser?.role, currentMember?.roleId, isOwnerAdmin || isSuperAdmin);
  const visibleDashboardSections = resolveVisibleSections(dashboardLayout, dashboardRole, 'desktop');
  const [activeSectionTab, setActiveSectionTab] = useState<'overview' | 'student' | 'subjects' | 'merit'>('overview');
  const [meritSearchQuery, setMeritSearchQuery] = useState<string>('');
  const [dashboardMode, setDashboardMode] = useState<string>(() => {
    return localStorage.getItem('ai_dashboard_mode') || 'standard';
  });

  // Phase 1 live notice: refresh the pending-applicant list every time
  // the dashboard mounts, so approvals never wait silently.
  useEffect(() => {
    refreshPendingMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "আজকের করণীয়" loads on mount: recompute the action data once
  // after mount (tick is a dep of the actionData memo) and mark it
  // loaded, so the card never sits blank waiting for a tab click.
  useEffect(() => {
    setTodayTasksRefreshTick(t => t + 1);
    setTodayTasksLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the academic-year filter changes (or the shared exam changes) and
  // the shared exam is not in that year, fall back to the year's first
  // exam — the hero selector only lists this year's exams.
  useEffect(() => {
    if (!selectedExamId) return;
    const yearExams = (exams || []).filter(e =>
      selectedAcademicYear === 'ALL' ||
      !e.academicYear ||
      e.academicYear === selectedAcademicYear
    );
    if (yearExams.length > 0 && !yearExams.some(e => e.id === selectedExamId)) {
      setSelectedExamId(yearExams[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, selectedAcademicYear, selectedExamId]);

  // =========================================================================
  // GRANULAR, TARGETED MEMOIZED METRICS COMPUTATIONS
  // =========================================================================

  // 1. Student Metrics (Only re-computes when students or academic year change!)
  const studentMetrics = useMemo<StudentMetrics>(() => {
    const yearStudents = (students || []).filter(s => {
      if (!s) return false;
      if (selectedAcademicYear === 'ALL') return true;
      if (!s.academicYear) return true;
      return s.academicYear === selectedAcademicYear;
    });

    const active = yearStudents.filter(s => s.status === 'Active' && !s.isFormer).length;
    const inactive = yearStudents.filter(s => s.status !== 'Active' || s.isFormer).length;

    const male = yearStudents.filter(s => 
      (s.gender || '').toLowerCase() === 'male' || 
      (s.gender || '').toLowerCase() === 'ছেলে' || 
      (s.gender || '').toLowerCase() === 'm'
    ).length;

    const female = yearStudents.filter(s => 
      (s.gender || '').toLowerCase() === 'female' || 
      (s.gender || '').toLowerCase() === 'মেয়ে' || 
      (s.gender || '').toLowerCase() === 'f'
    ).length;

    return { total: yearStudents.length, active, inactive, male, female };
  }, [students, selectedAcademicYear]);

  // 2. Exam Metrics (Only re-computes when exams or academic year change!)
  const { yearExams, examMetrics } = useMemo(() => {
    const filtered = (exams || []).filter(e => {
      if (!e) return false;
      if (selectedAcademicYear === 'ALL') return true;
      if (!e.academicYear) return true;
      return e.academicYear === selectedAcademicYear;
    });

    const active = filtered.filter(e => 
      e.status === 'IN_PROGRESS' || 
      e.status === 'MARKS_ENTRY' || 
      (!e.isFinalized && e.status !== 'ARCHIVED' && e.status !== 'FINALIZED')
    ).length;

    const scheduled = filtered.filter(e => 
      e.status === 'SCHEDULED' || (!e.status && !e.isFinalized)
    ).length;

    const finalized = filtered.filter(e => 
      e.isFinalized || e.status === 'FINALIZED' || e.status === 'COMPLETED'
    ).length;

    return {
      yearExams: filtered,
      examMetrics: { total: filtered.length, active, scheduled, finalized }
    };
  }, [exams, selectedAcademicYear]);

  // 3. Evaluation Pipeline Matrix (Computes only when marks, exams, classes, or students change)
  const { evaluationMetrics, examEvaluationMatrix } = useMemo(() => {
    const activeStudents = (students || []).filter(s => 
      s &&
      s.status === 'Active' && 
      !s.isFormer && 
      (selectedAcademicYear === 'ALL' || !s.academicYear || s.academicYear === selectedAcademicYear)
    );

    let expMarksTotal = 0;
    let entMarksTotal = 0;

    const matrix = (yearExams || []).map(exam => {
      const relevantClassNames = (exam.classIds && exam.classIds.length > 0)
        ? (classes || []).filter(c => c && (exam.classIds!.includes(c.id) || exam.classIds!.includes(c.name))).map(c => c.name)
        : (classes || []).map(c => c.name);

      const classBreakdown = relevantClassNames.map(clsName => {
        const clsStudents = activeStudents.filter(s => s && classNamesMatch(s.classLevel, clsName));
        const clsSubjects = (subjects || []).filter(s => {
          if (!s || !classNamesMatch(s.classLevel, clsName)) return false;
          if (s.examIds && s.examIds.length > 0 && !s.examIds.includes(exam.id)) return false;
          return true;
        });

        const expectedForClass = clsStudents.length * clsSubjects.length;
        const studentIds = new Set(clsStudents.map(s => s.id));
        const subjectIds = new Set(clsSubjects.map(s => s.id));

        const enteredForClass = (marks || []).filter(m => 
          m &&
          m.examId === exam.id && 
          studentIds.has(m.studentId) && 
          subjectIds.has(m.subjectId) &&
          (m.obtained !== undefined || m.isAbsent)
        ).length;

        const pendingForClass = Math.max(0, expectedForClass - enteredForClass);
        const progressPct = expectedForClass > 0 ? Math.round((enteredForClass / expectedForClass) * 100) : 100;

        expMarksTotal += expectedForClass;
        entMarksTotal += enteredForClass;

        return {
          className: clsName,
          studentCount: clsStudents.length,
          subjectCount: clsSubjects.length,
          expectedMarks: expectedForClass,
          enteredMarks: enteredForClass,
          pendingMarks: pendingForClass,
          progress: progressPct,
          isCompleted: expectedForClass > 0 && enteredForClass >= expectedForClass
        };
      });

      const examExpected = classBreakdown.reduce((sum, c) => sum + c.expectedMarks, 0);
      const examEntered = classBreakdown.reduce((sum, c) => sum + c.enteredMarks, 0);
      const examPending = Math.max(0, examExpected - examEntered);
      const examProgress = examExpected > 0 ? Math.round((examEntered / examExpected) * 100) : 100;

      return {
        examId: exam.id,
        examName: exam.name,
        examNameBn: exam.nameBn,
        category: exam.category || 'Term',
        status: exam.status || (exam.isFinalized ? 'FINALIZED' : 'SCHEDULED'),
        isFinalized: !!exam.isFinalized,
        expectedMarks: examExpected,
        enteredMarks: examEntered,
        pendingMarks: examPending,
        progress: examProgress,
        classes: classBreakdown
      };
    });

    const pendingTotal = Math.max(0, expMarksTotal - entMarksTotal);
    const progressPercent = expMarksTotal > 0 ? Math.round((entMarksTotal / expMarksTotal) * 100) : (entMarksTotal > 0 ? 100 : 0);

    return {
      evaluationMetrics: {
        totalExpected: expMarksTotal,
        totalEntered: entMarksTotal,
        totalPending: pendingTotal,
        progressPercent
      },
      examEvaluationMatrix: matrix
    };
  }, [yearExams, classes, subjects, marks, students, selectedAcademicYear]);

  // 4. Finance Metrics (Only re-computes when transactions or academic year change!)
  const financeMetrics = useMemo<FinanceMetrics>(() => {
    const yearTransactions = (transactions || []).filter(tx => {
      if (selectedAcademicYear === 'ALL') return true;
      if (tx.academicYear) return tx.academicYear === selectedAcademicYear;
      if (tx.date) return tx.date.startsWith(selectedAcademicYear);
      return true;
    });

    const inc = yearTransactions
      .filter(tx => tx.type === 'INCOME' || tx.type === 'INFLOW' || tx.category === 'FEE' || !tx.type)
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    const exp = yearTransactions
      .filter(tx => tx.type === 'EXPENSE' || tx.type === 'OUTFLOW')
      .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

    return { totalIncome: inc, totalExpense: exp, netBalance: inc - exp, transactionCount: yearTransactions.length };
  }, [transactions, selectedAcademicYear]);

  // 5. Structure Metrics
  const structureMetrics = useMemo<StructureMetrics>(() => {
    return {
      classesCount: classes.length,
      subjectsCount: subjects.length,
      teachersCount: teachers.length || 0
    };
  }, [classes, subjects, teachers]);

  // 6. Academic Performance & Results Analysis
  const {
    academicHealth,
    classCards,
    topStudents,
    atRiskStudents,
    gradeTiers,
    statusData
  } = useMemo(() => {
    const activeStudents = (students || []).filter(s => 
      s &&
      s.status === 'Active' && 
      !s.isFormer && 
      (selectedAcademicYear === 'ALL' || !s.academicYear || s.academicYear === selectedAcademicYear)
    );

    const effectiveTargetStudents = selectedClass === 'All'
      ? activeStudents
      : activeStudents.filter(s => s && classNamesMatch(s.classLevel, selectedClass));

    // One shared pass-rate definition (services/examPassRate, D3 option
    // (k)): the selected exam, evaluated = an Active student who
    // appeared in >= 1 exam subject, 0 = fail, no-marks and
    // all-absent students excluded (Sagor 22 Dec: পরীক্ষা দেয়নি/বেশি অনুপস্থিত is
    // counted separately, never as fail). The pie, the
    // header badge, the class cards, the top/at-risk lists and every other
    // surface read this same result, so one exam shows one rate.
    const examRate = selectedExamId
      ? calcExamPassRate({
          students: effectiveTargetStudents,
          marks,
          subjects,
          exams,
          examId: selectedExamId,
        })
      : { evaluated: 0, passed: 0, failed: 0, passRate: 0, results: [] as Array<any>, absent: 0, absentStudents: [] as Array<any> };

    const passed = examRate.passed;
    const failed = examRate.failed;
    const gradeCounts: Record<string, number> = { 'A+': 0, 'A': 0, 'A-': 0, 'B': 0, 'C': 0, 'D': 0, 'F': 0 };
    const performers: Array<any> = examRate.results.map(r => {
      if (gradeCounts[r.grade] !== undefined) {
        gradeCounts[r.grade]++;
      }
      return {
        id: r.student.id,
        name: r.student.name,
        nameBn: r.student.nameBn,
        roll: r.student.roll,
        studentId: r.student.studentId || '',
        gpa: r.gpa,
        grade: r.grade,
        isFail: r.isFail,
        group: r.student.group,
        classLevel: r.student.classLevel,
        totalMarks: r.totalMarks,
        failCount: r.failCount
      };
    });

    const totalEvaluated = examRate.evaluated;
    const passRate = examRate.passRate;
    const overallAverageGpa = totalEvaluated > 0
      ? Number((performers.reduce((sum, s) => sum + s.gpa, 0) / totalEvaluated).toFixed(2))
      : 0;
    const aPlusCount = gradeCounts['A+'] || 0;

    // Build Class Summary Cards
    const cards = (classes || []).map(cls => {
      const clsStudents = activeStudents.filter(s => s && classNamesMatch(s.classLevel, cls.name));
      const clsPerf = performers.filter(s => s && classNamesMatch(s.classLevel, cls.name));
      const clsEvaluated = clsPerf.length;
      const clsPassed = clsPerf.filter(s => !s.isFail).length;
      const clsPassRate = calcPassRate(clsPassed, clsEvaluated);
      const clsAvgGpa = clsEvaluated > 0 
        ? Number((clsPerf.reduce((sum, s) => sum + s.gpa, 0) / clsEvaluated).toFixed(2)) 
        : 0;

      return {
        id: cls.id,
        name: cls.name,
        nameBn: cls.nameBn,
        studentCount: clsStudents.length,
        evaluatedCount: clsEvaluated,
        absentCount: examRate.absentStudents.filter(s => s && classNamesMatch(s.classLevel, cls.name)).length,
        passRate: clsPassRate,
        averageGpa: clsAvgGpa
      };
    });

    // Sorted top performers
    const sortedPerformers = [...performers].sort((a, b) => {
      if (a.isFail && !b.isFail) return 1;
      if (!a.isFail && b.isFail) return -1;
      if (b.gpa !== a.gpa) return b.gpa - a.gpa;
      return b.totalMarks - a.totalMarks;
    });

    // At-Risk students
    const atRisk = sortedPerformers
      .filter(s => s && (s.isFail || s.failCount > 0))
      .map(s => {
        const studentMarks = (marks || []).filter(m =>
          m &&
          m.studentId === s.id &&
          m.examId === selectedExamId
        );
        const failedSubjectDetails: Array<{ name: string; marks: number; fullMarks: number }> = [];
        studentMarks.forEach(m => {
          const subj = (subjects || []).find(sub => sub && sub.id === m.subjectId);
          if (subj) {
            const passMark = subj.passMarks ?? 33;
            if ((m.obtained ?? 0) < passMark || m.isAbsent) {
              failedSubjectDetails.push({
                name: language === 'bn' ? (subj.nameBn || subj.name) : subj.name,
                marks: m.isAbsent ? 0 : (m.obtained ?? 0),
                fullMarks: subj.fullMarks || 100
              });
            }
          }
        });
        return { ...s, failedSubjectNames: failedSubjectDetails };
      });

    const tiers = [
      { name: 'A+ (৫.০০)', count: gradeCounts['A+'] || 0, fill: '#10b981' },
      { name: 'A (৪.০০)', count: gradeCounts['A'] || 0, fill: '#3b82f6' },
      { name: 'A- (৩.৫০)', count: gradeCounts['A-'] || 0, fill: '#0d9488' },
      { name: 'B (৩.০০)', count: gradeCounts['B'] || 0, fill: '#eab308' },
      { name: 'C (২.০০)', count: gradeCounts['C'] || 0, fill: '#f97316' },
      { name: 'D (১.০০)', count: gradeCounts['D'] || 0, fill: '#fb7185' },
      { name: 'F (ফেল)', count: gradeCounts['F'] || 0, fill: '#ef4444' }
    ];

    const statusChart = [
      { name: language === 'bn' ? 'পাস' : 'Passed', value: passed, fill: '#10b981' },
      { name: language === 'bn' ? 'ফেল' : 'Failed', value: failed, fill: '#ef4444' },
      // পরীক্ষা দেয়নি/বেশি অনুপস্থিত (zero appeared or absent 4+) is its own slice — not part of the
      // pass-rate denominator, never folded into ফেল.
      ...(examRate.absent > 0
        ? [{ name: language === 'bn' ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত' : 'Did not sit/absent 4+', value: examRate.absent, fill: '#94a3b8' }]
        : [])
    ];

    return {
      academicHealth: { passRate, overallAverageGpa, aPlusCount, absentCount: examRate.absent },
      classCards: cards,
      topStudents: sortedPerformers,
      atRiskStudents: atRisk,
      gradeTiers: tiers,
      statusData: statusChart
    };
  }, [students, marks, subjects, classes, exams, selectedAcademicYear, selectedExamId, selectedClass, language]);

  // =========================================================================
  // ACTION & ADVICE DATA — every count below comes from a live record set;
  // nothing is estimated or invented.
  // =========================================================================

  // Urgent notices for the Overview card — the same predicate the deleted
  // above-hero banner used (urgent priority/category + cancellations).
  const urgentNotices = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return (notices || [])
      .filter(n => {
        if (!n || n.isActive === false) return false;
        if (n.showAlertBanner === false) return false;
        if (n.expiresAt && String(n.expiresAt).slice(0, 10) < todayStr) return false;
        return n.priority === 'urgent' || n.category === 'urgent' || n.category === 'cancellation';
      })
      .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))
      .slice(0, 3);
  }, [notices]);

  const actionData = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];

    // 1. Classes whose daily attendance has not been recorded today
    //    (context dailyStudentAttendance mirrors the daily attendance service).
    const recordedClasses = new Set(
      (dailyStudentAttendance || []).filter(r => r && r.date === todayStr).map(r => r.classLevel)
    );
    const attendancePendingClasses = (classes || []).filter(c => {
      if (!c || c.status === 'INACTIVE') return false;
      const hasActiveStudents = (students || []).some(s => s && s.classLevel === c.name && s.status === 'Active' && !s.isFormer);
      return hasActiveStudents && !recordedClasses.has(c.name);
    });

    // 2 + 6. Marks entry pending, and results complete but not yet finalized
    //    (both read off the evaluation matrix computed above).
    const marksPendingExams = (examEvaluationMatrix || []).filter(m => !m.isFinalized && m.pendingMarks > 0);
    const totalPendingMarks = marksPendingExams.reduce((sum, m) => sum + (m.pendingMarks || 0), 0);
    const readyToFinalizeExams = (examEvaluationMatrix || []).filter(m => !m.isFinalized && m.expectedMarks > 0 && m.progress >= 100);

    // 3. Fee dues follow-up — the ONE shared dues total (calculateTotalDues):
    //    finished months' unpaid dues ONLY (a month's fee becomes due
    //    only after that month ends — the current month is never inside
    //    the total), same student set / month / feeTypes as Finance,
    //    the fee page and Reports. The follow-up list itself stays
    //    current-month (the reminder text is about this month's fee,
    //    which the office collects during the month). The top-5 card,
    //    though, shows the SHARED total (topDueEntries on the
    //    summary's entries) — it used to show the current month only,
    //    while the Overview list showed finished months only, so the
    //    same 5 students showed ৳1,500 in one place and ৳15,000 in
    //    the other (20 Nov 2026 audit).
    const activeStudents = (students || []).filter(s => s && s.status === 'Active' && !s.isFormer);
    const month = localMonthStr();
    const duesSummary = calculateTotalDues(activeStudents, feeStructures, transactions, month, feeTypes, academicYearFallbackStartMonth(academicYears, month));
    const dueProfiles = (duesSummary.profiles || [])
      .filter(p => p.dueThisMonth > 0)
      .sort((a, b) => b.dueThisMonth - a.dueThisMonth);

    // 4. Admission applications awaiting a decision (canonical store).
    let pendingAdmissions: ReturnType<typeof getAdmissionApplications> = [];
    try {
      pendingAdmissions = getAdmissionApplications().filter(a => a.status === 'pending' || a.status === 'interview_called');
    } catch {
      pendingAdmissions = [];
    }

    // 5. Staff leave applications awaiting approval.
    const pendingLeaves = (staffLeaves || []).filter(l => l && l.status === 'PENDING');

    // Badge on the Action & Advice button: total pending items across all
    // categories (classes + exams + due students + applications + leaves
    // + results awaiting finalize).
    const badgeCount =
      attendancePendingClasses.length +
      marksPendingExams.length +
      dueProfiles.length +
      pendingAdmissions.length +
      pendingLeaves.length +
      readyToFinalizeExams.length;

    return {
      attendancePendingClasses,
      marksPendingExams,
      totalPendingMarks,
      readyToFinalizeExams,
      duesSummary,
      dueProfiles,
      topDueProfiles: topDueEntries(duesSummary.entries),
      pendingAdmissions,
      pendingLeaves,
      badgeCount
    };
    // todayTasksRefreshTick is a deliberate dep: admission applications
    // live outside React state (canonical local store), so the mount
    // effect bumps it once and the first paint recomputes instead of
    // waiting for a click. (No view switch anymore — one unified page.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, students, dailyStudentAttendance, examEvaluationMatrix, feeStructures, feeTypes, academicYears, transactions, staffLeaves, todayTasksRefreshTick]);

  // Flow 3: the fee-reminder body — finished-months total + which
  // months + the madrasa's bKash/Nagad numbers when set. One text for
  // the inbox, WhatsApp and SMS, so a guardian never gets two versions.
  const duesReminderBody = (e: TotalDueEntry) => buildFeeReminderBody({
    studentName: e.profile.student.nameBn || e.profile.student.name,
    classLevel: e.profile.classLevel,
    dueAmount: e.totalDue,
    dueMonths: e.aging.byMonth.map(b => b.month),
    bkashNumber: schoolProfile?.bkashNumber,
    nagadNumber: schoolProfile?.nagadNumber,
    institutionName: schoolProfile?.nameBn || schoolProfile?.name || '',
  });

  // WhatsApp fee-reminder link — the same pattern as StaffMobileApp.
  const duesWhatsappLink = (e: TotalDueEntry) => buildWhatsAppLink(
    e.profile.student.guardianPhone,
    duesReminderBody(e),
  );

  // Flow 3: inbox fee reminder for one guardian (one per student per
  // month — planInboxSend skips the ones already sent this month).
  // 'sent' = the cloud has it; 'local' = written on this device only
  // (the next signed-in start backfills it); 'already' = sent before.
  const [reminderSent, setReminderSent] = useState<Record<string, 'sent' | 'local' | 'already'>>({});
  const handleSendFeeReminder = async (e: TotalDueEntry) => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const res = await sendInboxMessages([{
      studentId: e.profile.student.id,
      studentName: e.profile.student.nameBn || e.profile.student.name,
      kind: 'fee_reminder',
      title: language === 'bn' ? 'ফি রিমাইন্ডার' : 'Fee Reminder',
      body: duesReminderBody(e),
      date: today,
      sourceId: feeReminderSourceId(localMonthStr(), e.profile.student.id),
      dueAmount: e.totalDue,
    }], currentUser?.name);
    setReminderSent(prev => ({ ...prev, [e.profile.student.id]: res.sent.length > 0 ? (res.cloudConfirmed ? 'sent' : 'local') : 'already' }));
  };

  // Filtered top performers for search query
  const filteredTopStudents = useMemo(() => {
    if (!meritSearchQuery.trim()) return (topStudents || []).slice(0, 10);
    const q = meritSearchQuery.toLowerCase().trim();
    return (topStudents || []).filter(s => 
      s && (
        (s.name && s.name.toLowerCase().includes(q)) || 
        (s.nameBn && s.nameBn.includes(q)) || 
        (s.studentId && String(s.studentId).toLowerCase().includes(q)) ||
        (s.roll != null && String(s.roll).toLowerCase().includes(q))
      )
    ).slice(0, 15);
  }, [topStudents, meritSearchQuery]);

  return (
    <div id="madrasha-executive-dashboard" className="flex flex-col gap-6 pb-12">

      {/* HERO — brand PageHeader (school name, date/session, quick-action
          tiles). Nothing renders above the hero anymore: the notice marquee
          banner that used to sit here was deleted at the owner's direction;
          urgent notices now appear as a compact card inside the Dashboard. */}
      {visibleDashboardSections.includes('hero') && (
        <div data-dashboard-section="hero" style={{ order: visibleDashboardSections.indexOf('hero') }}>
      <DashboardDailyOverview
        section="hero"
        onNavigate={setActiveTab}
        onOpenRecoveryModal={() => setIsRecoveryModalOpen(true)}
      />
        </div>
      )}

      {/* Urgent notices — compact card inside Overview (the alert content of
          the deleted above-hero banner lives here now; self-hides when none) */}
      {visibleDashboardSections.includes('notices') && (
        <div data-dashboard-section="notices" style={{ order: visibleDashboardSections.indexOf('notices') }}>
      <UrgentNoticesCard
        notices={urgentNotices}
        language={language}
        onOpenNoticeBoard={() => setActiveTab('notice_board')}
      />
        </div>
      )}

      {/* আসন্ন দিন — calendar/exam/holiday upcoming (16 Dec 2026). */}
      {(() => {
        const now = new Date();
        const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const upcoming = upcomingItems(calendarEvents || [], exams || [], notices || [], todayLocal, 30).slice(0, 4);
        if (upcoming.length === 0) return null;
        const dotCls: Record<string, string> = { holiday: 'bg-blue-500', exam: 'bg-amber-500', event: 'bg-rose-500', other: 'bg-slate-400' };
        return (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-[#e7e2d9] dark:border-slate-800 p-5 space-y-1">
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-sm font-black flex items-center gap-2 text-slate-900 dark:text-white">
                <Calendar size={16} className="text-[var(--color-brand,#0d9488)]" /> আসন্ন দিন
              </h3>
              <button type="button" onClick={() => setActiveTab('academic_calendar')}
                className="min-h-[36px] px-3 rounded-full text-[11px] font-black cursor-pointer bg-[#f0fdfa] dark:bg-teal-500/10 text-[#0f766e] dark:text-teal-300">
                ক্যালেন্ডার
              </button>
            </div>
            {upcoming.map(item => (
              <button key={item.id} type="button" onClick={() => setActiveTab('academic_calendar')}
                className="w-full text-left px-2 py-2.5 min-h-[44px] rounded-xl hover:bg-[#faf8f4] dark:hover:bg-white/5 cursor-pointer flex items-center gap-2.5">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotCls[item.kind]}`} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-bold truncate text-slate-800 dark:text-slate-100">{item.title}</span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{bnDateLong(item.startDate)}{item.startDate !== item.endDate ? ` — ${bnDateLong(item.endDate)}` : ''}</span>
                </span>
                <span className="text-[11px] font-black shrink-0 text-[#0f766e] dark:text-teal-300">
                  {item.daysLeft === 0 ? 'আজ' : item.daysLeft === 1 ? 'আগামীকাল' : `${toBnDigits(item.daysLeft)} দিন পর`}
                </span>
              </button>
            ))}
          </section>
        );
      })()}

      {/* Pending approvals — admin notice card (Phase 1): applications
          used to wait silently with no notice to the admin. The count
          now surfaces on the dashboard itself, with a direct door to
          HR approval. Hidden for non-admin viewers. A failed refresh
          must NOT show the banner on its own: with 0 pending members
          it read "অনুমোদনের অপেক্ষায় 0 জন" plus a stale-list warning
          — a banner about nobody. The stale warning + Retry still show
          inside the banner when the list is non-empty. */}
      {visibleDashboardSections.includes('approvals') && (isOwnerAdmin || isSuperAdmin || currentMember?.roleId === 'role_principal') && pendingMembers.length > 0 && (
        <div data-dashboard-section="approvals" style={{ order: visibleDashboardSections.indexOf('approvals') }}>
        <div className="bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h4 className="font-black text-slate-900 dark:text-white text-sm">
              {language === 'bn'
                ? `অনুমোদনের অপেক্ষায় ${pendingMembers.length} জন`
                : `${pendingMembers.length} awaiting approval`}
            </h4>
            <button
              type="button"
              onClick={() => setActiveTab('user_roles')}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
            >
              {language === 'bn' ? 'HR-এ অনুমোদন করুন' : 'Review in HR'}
            </button>
          </div>
          {pendingMembers.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {pendingMembers.slice(0, 5).map(m => m.displayName || m.email || 'User').join(', ')}
              {pendingMembers.length > 5 ? ` +${pendingMembers.length - 5}` : ''}
            </div>
          )}
          {pendingMembersError && (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">{pendingMembersError}</span>
              <button
                type="button"
                onClick={() => refreshPendingMembers()}
                className="px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer"
              >
                {language === 'bn' ? 'আবার চেষ্টা করুন' : 'Retry'}
              </button>
            </div>
          )}
        </div>
        </div>
      )}

      {visibleDashboardSections.includes('tasks') && (
        <div data-dashboard-section="tasks" style={{ order: visibleDashboardSections.indexOf('tasks') }}>
      {/* TO-DO — pending work from live records only; a category with
          nothing pending simply does not appear. */}
      <SectionCard
        title={language === 'bn' ? 'আজকের করণীয়' : "Today's To-Do"}
        icon={ListChecks}
        iconTone="amber"
        bodyClassName="space-y-2.5"
        action={actionData.badgeCount > 0 ? (
          <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            {toBanglaDigits(actionData.badgeCount, language)} {language === 'bn' ? 'টি বাকি' : 'pending'}
          </span>
        ) : undefined}
      >
        {!todayTasksLoaded && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm font-semibold text-slate-400">
            <Loader2 size={18} className="animate-spin" />
            <span>{language === 'bn' ? 'আজকের করণীয় লোড হচ্ছে…' : 'Loading today’s tasks…'}</span>
          </div>
        )}

        {actionData.attendancePendingClasses.length > 0 && (
          <ActionRow
            icon={UserCheck}
            iconCls="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300"
            title={language === 'bn' ? 'আজকের হাজিরা নেওয়া হয়নি' : "Today's attendance not taken"}
            detail={
              actionData.attendancePendingClasses.slice(0, 4).map(c => language === 'bn' ? (c.nameBn || c.name) : c.name).join(', ') +
              (actionData.attendancePendingClasses.length > 4 ? ` +${toBanglaDigits(actionData.attendancePendingClasses.length - 4, language)}` : '')
            }
            count={actionData.attendancePendingClasses.length}
            language={language}
            onClick={() => setActiveTab('attendance')}
          />
        )}

        {actionData.marksPendingExams.length > 0 && (
          <ActionRow
            icon={PenTool}
            iconCls="bg-[var(--color-brand-light)] text-[var(--color-brand)]"
            title={language === 'bn' ? 'নম্বর এন্ট্রি বাকি' : 'Marks entry pending'}
            detail={language === 'bn'
              ? `মোট ${toBanglaDigits(actionData.totalPendingMarks, language)}টি নম্বর বাকি`
              : `${actionData.totalPendingMarks} entries pending in total`}
            count={actionData.marksPendingExams.length}
            language={language}
            onClick={() => {
              const first = actionData.marksPendingExams[0];
              if (first) setSelectedExamId(first.examId);
              setActiveTab('marks');
            }}
          />
        )}

        {actionData.dueProfiles.length > 0 && (
          <ActionRow
            icon={Wallet}
            iconCls="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300"
            title={language === 'bn' ? 'বকেয়া ফি অনুসরণ' : 'Fee dues follow-up'}
            detail={language === 'bn'
              ? `মোট বকেয়া ৳${toBanglaDigits(actionData.duesSummary.totalDue.toLocaleString('en-IN'), language)}`
              : `Total due ৳${actionData.duesSummary.totalDue.toLocaleString('en-IN')}`}
            count={actionData.duesSummary.dueStudentsCount}
            language={language}
            onClick={() => setActiveTab('finance')}
          />
        )}

        {actionData.pendingAdmissions.length > 0 && (
          <ActionRow
            icon={UserPlus}
            iconCls="bg-[var(--color-brand-light)] text-[var(--color-brand)]"
            title={language === 'bn' ? 'ভর্তির আবেদন অপেক্ষমাণ' : 'Admission applications pending'}
            count={actionData.pendingAdmissions.length}
            language={language}
            onClick={() => setActiveTab('admission_applications')}
          />
        )}

        {actionData.pendingLeaves.length > 0 && (
          <ActionRow
            icon={Calendar}
            iconCls="bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300"
            title={language === 'bn' ? 'ছুটির আবেদন অপেক্ষমাণ' : 'Leave applications pending'}
            detail={
              actionData.pendingLeaves.slice(0, 2).map(l => l.teacherName).join(', ') +
              (actionData.pendingLeaves.length > 2 ? '…' : '')
            }
            count={actionData.pendingLeaves.length}
            language={language}
            onClick={() => setActiveTab('staff_leaves')}
          />
        )}

        {actionData.readyToFinalizeExams.length > 0 && (
          <ActionRow
            icon={CheckCheck}
            iconCls="bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-300"
            title={language === 'bn' ? 'ফলাফল চূড়ান্ত করার অপেক্ষায়' : 'Results ready to finalize'}
            detail={actionData.readyToFinalizeExams.map(m => language === 'bn' ? (m.examNameBn || m.examName) : m.examName).join(', ')}
            count={actionData.readyToFinalizeExams.length}
            language={language}
            onClick={() => {
              const first = actionData.readyToFinalizeExams[0];
              if (first) setSelectedExamId(first.examId);
              setActiveTab('results');
            }}
          />
        )}

        {todayTasksLoaded && actionData.badgeCount === 0 && (
          <div className="text-center py-8 text-emerald-600 dark:text-emerald-400 text-sm font-semibold flex items-center justify-center gap-1.5">
            <CheckCircle2 size={18} />
            <span>{language === 'bn' ? 'সব কাজ সম্পন্ন — আজ আর কিছু বাকি নেই।' : 'All clear — nothing pending today.'}</span>
          </div>
        )}
      </SectionCard>
        </div>
      )}
      {visibleDashboardSections.includes('academic') && (
        <div data-dashboard-section="academic" style={{ order: visibleDashboardSections.indexOf('academic') }}>
        <div className="space-y-6">
          {/* একাডেমিক চিত্র — সব একাডেমিক কার্ড এক জায়গায়। ফিল্টারগুলো
              এখানেই থাকে, কারণ সেশন/পরীক্ষা/শ্রেণি বদলালে নিচের সব কার্ড
              (শ্রেণি, গ্রেড, পাস/ফেল, মেধা, ঝুঁকি) একসাথে বদলায়। */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)' }}>
                <GraduationCap size={20} />
              </span>
              <div>
                <h2 className="font-black text-lg text-slate-900 dark:text-white">{language === 'bn' ? 'একাডেমিক চিত্র' : 'Academic Overview'}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'শ্রেণি, পরীক্ষা ও সেশন অনুযায়ী ফলাফল' : 'Results by class, exam and session'}</p>
                {/* এক নজরে — সংখ্যাগুলো একাডেমিক হিসাবেই আছে, এখানে নতুন
                    করে কিছু হিসাব করা হয়নি। */}
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{toBanglaDigits(topStudents.length, language)} {language === 'bn' ? 'জন মূল্যায়িত' : 'evaluated'} • {toBanglaDigits(academicHealth.passRate, language)}% {language === 'bn' ? 'পাস' : 'pass'} • {language === 'bn' ? 'গড় GPA' : 'Avg GPA'} {toBanglaDigits(academicHealth.overallAverageGpa.toFixed(2), language)} • A+ {toBanglaDigits(academicHealth.aPlusCount, language)} {language === 'bn' ? 'জন' : ''}{academicHealth.absentCount > 0 && <> • {language === 'bn' ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত' : 'did not sit/absent 4+'} {toBanglaDigits(academicHealth.absentCount, language)} {language === 'bn' ? 'জন' : ''}</>}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">{language === 'bn' ? 'সেশন:' : 'Session:'}</span>
                <select
                  value={selectedAcademicYear}
                  onChange={(e) => setSelectedAcademicYear(e.target.value)}
                  className="bg-transparent text-slate-700 dark:text-slate-200 font-bold outline-none cursor-pointer text-xs"
                >
                  <option value="ALL" className="bg-slate-900 text-white">{language === 'bn' ? 'সকল সেশন' : 'All'}</option>
                  {academicYears.map(y => (
                    <option key={y.id} value={y.name} className="bg-slate-900 text-white">
                      {toBanglaDigits(y.name, language)}
                    </option>
                  ))}
                  {academicYears.length === 0 && (
                    <option value={selectedAcademicYear} className="bg-slate-900 text-white">{toBanglaDigits(selectedAcademicYear, language)}</option>
                  )}
                </select>
              </div>
              {yearExams.length > 0 && (
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">{language === 'bn' ? 'পরীক্ষা:' : 'Exam:'}</span>
                  <select
                    value={selectedExamId || ''}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                    className="bg-transparent text-slate-700 dark:text-slate-200 font-bold outline-none cursor-pointer text-xs max-w-[120px] truncate"
                  >
                    {yearExams.map(e => (
                      <option key={e.id} value={e.id} className="bg-slate-900 text-white">
                        {language === 'bn' ? (e.nameBn || e.name) : e.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-700 dark:text-slate-200">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">{language === 'bn' ? 'শ্রেণি:' : 'Class:'}</span>
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="bg-transparent text-slate-700 dark:text-slate-200 font-bold outline-none cursor-pointer text-xs max-w-[120px] truncate"
                >
                  <option value="All" className="bg-slate-900 text-white">{language === 'bn' ? 'সকল শ্রেণি' : 'All classes'}</option>
                  {(classes || []).map(c => (
                    <option key={c.id} value={c.name} className="bg-slate-900 text-white">
                      {language === 'bn' ? (c.nameBn || c.name) : c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Class Grid */}
          <ClassGrid classCards={selectedClass === 'All' ? classCards : classCards.filter(c => classNamesMatch(c.name, selectedClass))} language={language} />

          {/* Dual Visual Analytics Cards: Grade Tiers & Pass/Fail Ratio */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Grade Tier Chart Card */}
            <SectionCard
              title={language === 'bn' ? 'গ্রেডভিত্তিক ফলাফল বিন্যাস' : 'Grade Distribution'}
              icon={BarChart3}
              iconTone="brand"
            >
              <Suspense fallback={<div className="h-64 w-full" />}>
                <GradeTierChart gradeTiers={gradeTiers} language={language} />
              </Suspense>
            </SectionCard>

            {/* Pass vs Fail Ratio Card */}
            <SectionCard
              title={language === 'bn' ? 'পাস বনাম ফেল অনুপাত' : 'Pass vs Fail Ratio'}
              icon={PieIcon}
              iconTone="emerald"
              className="flex flex-col justify-between"
              bodyClassName="space-y-4 flex flex-col justify-between flex-1"
              action={
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {toBanglaDigits(academicHealth.passRate, language)}% {language === 'bn' ? 'পাস' : 'Pass'}
                </span>
              }
            >

              <Suspense fallback={<div className="h-52 w-full" />}>
                <PassFailChart statusData={statusData} language={language} />
              </Suspense>

              <div className={`grid ${academicHealth.absentCount > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-center`}>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 block">{language === 'bn' ? 'পাসকৃত' : 'Passed'}</span>
                  <span className="text-base font-bold text-emerald-950 dark:text-emerald-100">
                    {toBanglaDigits(statusData.find(d => d.name === 'Passed' || d.name === 'পাস')?.value || 0, language)} {language === 'bn' ? 'জন' : ''}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50">
                  <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 block">{language === 'bn' ? 'ফেল' : 'Failed'}</span>
                  <span className="text-base font-bold text-rose-950 dark:text-rose-100">
                    {toBanglaDigits(statusData.find(d => d.name === 'Failed' || d.name === 'ফেল')?.value || 0, language)} {language === 'bn' ? 'জন' : ''}
                  </span>
                </div>
                {academicHealth.absentCount > 0 && (
                  <div className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">{language === 'bn' ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত' : 'Did not sit/absent 4+'}</span>
                    <span className="text-base font-bold text-slate-800 dark:text-slate-100">
                      {toBanglaDigits(academicHealth.absentCount, language)} {language === 'bn' ? 'জন' : ''}
                    </span>
                  </div>
                )}
              </div>
            </SectionCard>

          </div>

          {/* Top 5 Honor Roll & At-Risk Quick Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Top 5 Merit Performers */}
            <SectionCard
              title={language === 'bn' ? 'শীর্ষ মেধা তালিকা (টপ ৫)' : 'Top 5 Honor Roll'}
              icon={Award}
              iconTone="amber"
              bodyClassName="space-y-2"
              action={
                <button
                  onClick={() => setActiveSectionTab('merit')}
                  className="text-xs font-semibold text-[var(--color-brand)] dark:text-teal-300 hover:opacity-80 flex items-center gap-1 cursor-pointer"
                >
                  <span>{language === 'bn' ? 'সম্পূর্ণ তালিকা' : 'View All'}</span>
                  <ChevronRight size={13} />
                </button>
              }
            >
                {topStudents.slice(0, 5).map((st, idx) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 hover:bg-slate-100/70 dark:hover:bg-slate-800 transition-all text-xs"
                  >
                    <div className="flex items-center gap-3 truncate">
                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs ${
                        idx === 0 ? 'bg-amber-400 text-amber-950' :
                        idx === 1 ? 'bg-slate-300 text-slate-900' :
                        idx === 2 ? 'bg-amber-600/30 text-amber-900 dark:text-amber-200' :
                        'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}>
                        {toBanglaDigits(idx + 1, language)}
                      </span>
                      <div className="truncate">
                        <span className="font-bold text-slate-900 dark:text-white block truncate">
                          {language === 'bn' ? st.nameBn || st.name : st.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {st.classLevel} • {language === 'bn' ? 'রোল:' : 'Roll:'} {toBanglaDigits(st.roll || '-', language)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="font-bold text-[var(--color-brand)] dark:text-teal-300 block">
                        GPA {toBanglaDigits(st.gpa.toFixed(2), language)}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {toBanglaDigits(st.totalMarks, language)} {language === 'bn' ? 'নম্বর' : 'marks'}
                      </span>
                    </div>
                  </div>
                ))}
            </SectionCard>

            {/* At-Risk Students Panel */}
            <SectionCard
              title={language === 'bn' ? 'বিশেষ যত্ন প্রয়োজন (ঝুঁকিপূর্ণ)' : 'At-Risk Students'}
              subtitle={language === 'bn' ? 'এক বা একাধিক বিষয়ে অকৃতকার্য শিক্ষার্থী' : 'Students failing in 1 or more subjects'}
              icon={AlertTriangle}
              iconTone="rose"
              bodyClassName="space-y-2"
              action={
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {toBanglaDigits(atRiskStudents.length, language)} {language === 'bn' ? 'জন' : 'Students'}
                </span>
              }
            >
                {atRiskStudents.slice(0, 5).map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-all text-xs"
                  >
                    <div className="truncate pr-2">
                      <span className="font-bold text-slate-900 dark:text-white block truncate">
                        {language === 'bn' ? st.nameBn || st.name : st.name}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {st.classLevel} • {language === 'bn' ? 'রোল:' : 'Roll:'} {toBanglaDigits(st.roll || '-', language)}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="rounded-full px-2.5 py-0.5 bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 font-bold text-xs">
                        {toBanglaDigits(st.failCount, language)} {language === 'bn' ? 'বিষয়ে ফেল' : 'fails'}
                      </span>
                    </div>
                  </div>
                ))}

                {atRiskStudents.length === 0 && (
                  <div className="text-center py-8 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center justify-center gap-1.5">
                    <CheckCircle2 size={16} />
                    <span>{language === 'bn' ? 'আলহামদুলিল্লাহ! কোনো শিক্ষার্থী ঝুঁকিপূর্ণ তালিকায় নেই।' : 'No at-risk students recorded.'}</span>
                  </div>
                )}
            </SectionCard>

          </div>

        </div>
        </div>
      )}
      {visibleDashboardSections.includes('finance') && (
        <div data-dashboard-section="finance" style={{ order: visibleDashboardSections.indexOf('finance') }}>
      {/* আর্থিক চিত্র — বকেয়া ফি অনুসরণ ও অভিভাবকের সাথে যোগাযোগ
          এক জায়গায়। */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)' }}>
            <Wallet size={20} />
          </span>
          <div>
            <h2 className="font-black text-lg text-slate-900 dark:text-white">{language === 'bn' ? 'আর্থিক চিত্র' : 'Finance Overview'}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'বকেয়া ফি অনুসরণ ও অভিভাবকের সাথে যোগাযোগ' : 'Fee dues follow-up and guardian contact'}</p>
          </div>
        </div>
      </div>

      {/* TOP DUES — the five largest follow-ups, with call / WhatsApp
          (same reminder pattern as the staff mobile app). */}
      {actionData.topDueProfiles.length > 0 && (
        <SectionCard
          title={language === 'bn' ? 'সর্বোচ্চ বকেয়া (শীর্ষ ৫)' : 'Top Fee Dues (Top 5)'}
          icon={Wallet}
          iconTone="rose"
          bodyClassName="space-y-2"
          action={
            <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              ৳{toBanglaDigits(actionData.duesSummary.totalDue.toLocaleString('en-IN'), language)}
            </span>
          }
        >
          {actionData.topDueProfiles.map(e => {
            const p = e.profile;
            const waLink = duesWhatsappLink(e);
            const smsLink = buildSmsLink(p.student.guardianPhone, duesReminderBody(e));
            const rawPhone = String(p.student.guardianPhone || '').replace(/[^0-9]/g, '');
            const logShare = (channel: 'whatsapp' | 'sms') => logShareOpened({
              kind: 'fee_reminder',
              studentId: p.student.id,
              studentName: p.student.nameBn || p.student.name,
              classLevel: p.classLevel,
              recipientPhone: p.student.guardianPhone || '',
              message: duesReminderBody(e),
              channel,
            });
            return (
              <div
                key={p.student.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 dark:text-white block truncate">
                    {language === 'bn' ? p.student.nameBn || p.student.name : p.student.name}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {p.classLevel} • {language === 'bn' ? 'রোল:' : 'Roll:'} {toBanglaDigits(p.student.roll || '-', language)} • {language === 'bn' ? `${toBanglaDigits(e.dueMonthCount, language)} মাসের বকেয়া` : `${e.dueMonthCount}-month due`}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-black text-rose-600 dark:text-rose-300">
                    ৳{toBanglaDigits(e.totalDue.toLocaleString('en-IN'), language)}
                  </span>
                  {rawPhone && (
                    <a
                      href={`tel:${rawPhone}`}
                      className="w-8 h-8 rounded-lg bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100 border border-[var(--color-brand-ring)] dark:border-slate-700 flex items-center justify-center"
                      aria-label="Call guardian"
                    >
                      <Phone size={14} />
                    </a>
                  )}
                  {waLink && (
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => logShare('whatsapp')}
                      className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center"
                      aria-label="WhatsApp reminder"
                    >
                      <MessageCircle size={14} />
                    </a>
                  )}
                  {smsLink && (
                    <a
                      href={smsLink}
                      onClick={() => logShare('sms')}
                      className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center justify-center"
                      aria-label="SMS reminder"
                    >
                      <MessageSquare size={14} />
                    </a>
                  )}
                  {reminderSent[p.student.id] ? (
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${reminderSent[p.student.id] === 'local' ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300 border border-amber-200 dark:border-amber-800' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'}`}
                      title={language === 'bn' ? (reminderSent[p.student.id] === 'sent' ? 'ইনবক্সে পাঠানো হয়েছে' : reminderSent[p.student.id] === 'local' ? 'এই ডিভাইসে লেখা হয়েছে — cloud-এ যায়নি' : 'এই মাসে আগেই পাঠানো হয়েছে') : 'Reminder sent'}
                    >
                      <Check size={14} />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSendFeeReminder(e)}
                      className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center justify-center cursor-pointer"
                      aria-label="Send inbox reminder"
                      title={language === 'bn' ? 'ইনবক্সে রিমাইন্ডার পাঠান' : 'Send inbox reminder'}
                    >
                      <Send size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </SectionCard>
      )}
        </div>
      )}

      {visibleDashboardSections.includes('attendance') && (
        <div data-dashboard-section="attendance" style={{ order: visibleDashboardSections.indexOf('attendance') }}>
          <DashboardAttendanceReport records={dailyStudentAttendance} students={students} classes={classes} language={language} />
        </div>
      )}
      {visibleDashboardSections.includes('incomeExpense') && (
        <div data-dashboard-section="incomeExpense" style={{ order: visibleDashboardSections.indexOf('incomeExpense') }}>
          <DashboardIncomeExpenseReport totalIncome={financeMetrics.totalIncome} totalExpense={financeMetrics.totalExpense} netBalance={financeMetrics.netBalance} transactionCount={financeMetrics.transactionCount} language={language} />
        </div>
      )}
      {visibleDashboardSections.includes('feeCollection') && (
        <div data-dashboard-section="feeCollection" style={{ order: visibleDashboardSections.indexOf('feeCollection') }}>
          <DashboardFeeCollectionReport transactions={transactions} classes={classes} language={language} />
        </div>
      )}

      {visibleDashboardSections.includes('reports') && (
        <div data-dashboard-section="reports" style={{ order: visibleDashboardSections.indexOf('reports') }}>
      <MadrasaReports />
        </div>
      )}

      {visibleDashboardSections.includes('doors') && (
        <div data-dashboard-section="doors" style={{ order: visibleDashboardSections.indexOf('doors') }}>
      {/* REPORTS ACCESS — daily / weekly / monthly reporting lives in the
          existing report modules; these are direct doors to them from the
          Overview (no report engines rebuilt here). */}
      <SectionCard
        title={language === 'bn' ? 'প্রতিবেদন' : 'Reports'}
        icon={FileSpreadsheet}
        iconTone="brand"
        bodyClassName="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
      >
        {[
          { tab: 'admin_reports', bn: 'প্রাতিষ্ঠানিক রিপোর্ট', en: 'Institutional Reports', icon: Building2, box: 'bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100', hover: 'hover:border-[var(--color-brand-ring)]' },
          { tab: 'finance_reports', bn: 'আর্থিক রিপোর্ট', en: 'Finance Reports', icon: Wallet, box: 'bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100', hover: 'hover:border-[var(--color-brand-ring)]' },
          { tab: 'attendance_reports', bn: 'হাজিরা রিপোর্ট', en: 'Attendance Reports', icon: UserCheck, box: 'bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100', hover: 'hover:border-[var(--color-brand-ring)]' },
          { tab: 'student_reports', bn: 'শিক্ষার্থী রিপোর্ট', en: 'Student Reports', icon: Users, box: 'bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100', hover: 'hover:border-[var(--color-brand-ring)]' },
          { tab: 'academic_reports', bn: 'একাডেমিক রিপোর্ট', en: 'Academic Reports', icon: BookOpen, box: 'bg-[var(--color-brand-light)] dark:bg-slate-800 text-[var(--color-brand)] dark:text-slate-100', hover: 'hover:border-[var(--color-brand-ring)]' }
        ].map((r, i, arr) => {
          const RIcon = r.icon;
          return (
            <button
              key={r.tab}
              data-report-tile={r.tab}
              onClick={() => setActiveTab(r.tab)}
              className={`flex flex-col items-center gap-2 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/60 ${r.hover} transition-all text-center cursor-pointer${i === arr.length - 1 && arr.length % 2 === 1 ? ' col-span-2 lg:col-span-1' : ''}`}
            >
              <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${r.box}`}>
                <RIcon size={22} />
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">{language === 'bn' ? r.bn : r.en}</span>
            </button>
          );
        })}
      </SectionCard>
        </div>
      )}

    </div>
  );
};
