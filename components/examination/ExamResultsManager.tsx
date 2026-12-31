import React, { useState, useMemo, Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useApp } from '../../context/AppContext';
import { compareMeritScore } from '../../services/meritOrder';
import { 
  Award, 
  Armchair,
  Layers, 
  PenTool, 
  FileSpreadsheet, 
  Printer, 
  Globe, 
  QrCode, 
  MessageSquare, 
  BarChart3, 
  Download, 
  Sparkles, 
  CheckCircle2, 
  Users, 
  BookOpen, 
  Filter, 
  Search, 
  Eye, 
  ShieldCheck, 
  TrendingUp, 
  Trophy,
  Calendar,
  AlertCircle,
  HelpCircle,
  Phone,
  Send,
  Copy,
  ExternalLink,
  ChevronRight,
  FileText
} from 'lucide-react';
import { formatNumber, calculateTotalGPA, calculateGrade } from '../../services/utils';
import { calcExamPassRate } from '../../services/examPassRate';
import { examYears, examsForYear, resolveExamSelection } from '../../services/examYearFilter';
import { printElementAsVectorPdf, sanitizePdfFilename } from '../../services/examPdfExport';
import { ExamManager } from '../ExamManager';
import { MarksEntry } from '../MarksEntry';
// Phase 5: the marksheet/result sub-views are the heaviest files in this
// manager's tree (ResultView alone is ~190 KB) — load each on demand when
// its sub-tab opens. Import-site change only; the files are untouched.
const BlankMarksheetView = lazyWithRetry(() => import('../BlankMarksheetView').then(m => ({ default: m.BlankMarksheetView })));
const ResultGenerator = lazyWithRetry(() => import('../ResultView').then(m => ({ default: m.ResultGenerator })));
const ClassResultView = lazyWithRetry(() => import('../ClassResultView').then(m => ({ default: m.ClassResultView })));
const SeatPlanManager = lazyWithRetry(() => import('./SeatPlanManager').then(m => ({ default: m.SeatPlanManager })));
import { WebResultView } from '../WebResultView';
import { ResultSmsNotificationModal } from '../ResultSmsNotificationModal';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { SortableHeader } from '../ui/SortableHeader';
import { nextSort, sortRowsByNumber, type SortState } from '../../services/sortableList';
import { SkeletonTable } from '../ui/ShimmerSkeleton';

export type ExamSubTab = 
  | 'setup' 
  | 'seat_plan'
  | 'marks' 
  | 'blank_sheet' 
  | 'cards' 
  | 'tabulation' 
  | 'web_results' 
  | 'sms' 
  | 'analytics';

interface ExamResultsManagerProps {
  initialSubTab?: ExamSubTab;
  onNavigateTab?: (tab: string) => void;
}

export const ExamResultsManager: React.FC<ExamResultsManagerProps> = ({
  initialSubTab = 'setup',
  onNavigateTab
}) => {
  const { 
    exams = [], 
    classes = [], 
    subjects = [], 
    students = [], 
    marks = [], 
    schoolProfile, 
    language, 
    t, 
    hasPermission, 
    isOwnerAdmin, 
    isAdmin, 
    isSuperAdmin,
    // The exam selector is shared (AppContext): the KPI header and the
    // analytics tab follow the same exam as the Dashboard, and the
    // selection never resets on navigation.
    selectedExamId,
    setSelectedExamId
  } = useApp();

  const isBn = language === 'bn';
  const [activeTab, setActiveTab] = useState<ExamSubTab>(initialSubTab);

  // Tabulation Sheet exam and class selector
  const [tabulationExamId, setTabulationExamId] = useState<string>(() => exams[0]?.id || '');
  const [tabulationYear, setTabulationYear] = useState<string | null>(null);
  const [tabulationClass, setTabulationClass] = useState<string>(() => classes[0]?.name || '');

  // SMS Modal State
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);
  const [smsExamId, setSmsExamId] = useState<string>(() => exams[0]?.id || '');
  const [smsYear, setSmsYear] = useState<string | null>(null);
  const [smsClass, setSmsClass] = useState<string>(() => classes[0]?.name || '');
  const [smsCopiedNotice, setSmsCopiedNotice] = useState<string | null>(null);

  // Analytics filter state (exam itself is the shared selector above)
  const [analyticsClass, setAnalyticsClass] = useState<string>('ALL');
  const [analyticsYear, setAnalyticsYear] = useState<string | null>(null);

  // Display-only header sorting (Sagor, 31 Dec 2026): rank/roll
  // headers toggle small-to-big / big-to-small. Null = original order.
  const [smsSort, setSmsSort] = useState<SortState<'roll'> | null>(null);
  const [meritSort, setMeritSort] = useState<SortState<'rank' | 'roll'> | null>(null);

  // Real-time KPI Calculations for Step 6 — the SELECTED exam (shared
  // selector), not the first SCHEDULED / MARKS_ENTRY exam: the old rule
  // pinned this header to Second Term while the Dashboard selector said
  // First Term. Counts + rate come from the one shared definition.
  const kpis = useMemo(() => {
    const totalExamsCount = exams.length;
    const activeExam = exams.find(e => e.id === selectedExamId) || exams[0];
    const totalMarksEntries = marks.length;

    // Calculate pass rate and GPA 5 count in the selected exam
    if (!activeExam) {
      return {
        totalExamsCount,
        activeExamName: isBn ? 'কোনো সক্রিয় পরীক্ষা নেই' : 'No active exam',
        totalMarksEntries,
        passRate: 0,
        gpa5Count: 0,
        evaluatedStudentsCount: 0,
        absentStudentsCount: 0
      };
    }

    const rate = calcExamPassRate({ students, marks, subjects, exams, examId: activeExam.id });
    const gpa5 = rate.results.filter(r => !r.isFail && r.gpa >= 5.0).length;

    return {
      totalExamsCount,
      activeExamName: isBn ? (activeExam.nameBn || activeExam.name) : activeExam.name,
      totalMarksEntries,
      passRate: rate.passRate,
      gpa5Count: gpa5,
      evaluatedStudentsCount: rate.evaluated,
      absentStudentsCount: rate.absent
    };
  }, [exams, marks, students, subjects, isBn, selectedExamId]);

  // Tab definitions
  const tabs = [
    { 
      id: 'setup' as ExamSubTab, 
      labelBn: 'সেটআপ', 
      labelEn: 'Setup', 
      icon: Layers 
    },
    { 
      id: 'seat_plan' as ExamSubTab, 
      labelBn: 'সিট প্ল্যান', 
      labelEn: 'Seat Plan', 
      icon: Armchair 
    },
    { 
      id: 'marks' as ExamSubTab, 
      labelBn: 'নম্বর এন্ট্রি', 
      labelEn: 'Marks Entry', 
      icon: PenTool,
    },
    { 
      id: 'blank_sheet' as ExamSubTab, 
      labelBn: 'মার্কশিট প্রিন্ট', 
      labelEn: 'Blank Sheets', 
      icon: Printer 
    },
    { 
      id: 'cards' as ExamSubTab, 
      labelBn: 'ফলাফল', 
      labelEn: 'Result Cards', 
      icon: Award 
    },
    { 
      id: 'tabulation' as ExamSubTab, 
      labelBn: 'মেধাতালিকা', 
      labelEn: 'Merit List', 
      icon: FileSpreadsheet 
    },
    { 
      id: 'web_results' as ExamSubTab, 
      labelBn: 'পোর্টাল', 
      labelEn: 'Web Results', 
      icon: Globe 
    },
    { 
      id: 'sms' as ExamSubTab, 
      labelBn: 'SMS', 
      labelEn: 'SMS', 
      icon: MessageSquare 
    },
    { 
      id: 'analytics' as ExamSubTab, 
      labelBn: 'অ্যানালিটিক্স', 
      labelEn: 'Analytics', 
      icon: BarChart3 
    },
  ];

  // Helper for SMS bulk copy
  const handleCopyPhoneNumbers = (phoneList: string[]) => {
    const valid = phoneList.filter(Boolean);
    if (valid.length === 0) return;
    navigator.clipboard.writeText(valid.join(', '));
    setSmsCopiedNotice(isBn ? `${valid.length} টি ফোন নম্বর কপি করা হয়েছে` : `${valid.length} numbers copied`);
    setTimeout(() => setSmsCopiedNotice(null), 3000);
  };

  // Selected exam objects. Academic year is chosen before the exam
  // (Sagor 31 Dec): the exam list holds only that year's exams, and a
  // year change moves the selection into the new year.
  const currentYear = schoolProfile?.academicYear;
  const tabulationSel = resolveExamSelection(exams, tabulationYear, tabulationExamId, currentYear);
  const smsSel = resolveExamSelection(exams, smsYear, smsExamId, currentYear);
  const sharedExam = exams.find(e => e.id === selectedExamId);
  const sharedExamYear = sharedExam ? String(sharedExam.academicYear ?? '').trim() : null;
  const analyticsSel = resolveExamSelection(
    exams, analyticsYear ?? sharedExamYear, selectedExamId, currentYear);
  const pickYear = (
    year: string,
    setYear: (y: string) => void,
    setExamId: (id: string) => void,
  ) => {
    setYear(year);
    setExamId(examsForYear(exams, year)[0]?.id || '');
  };
  const selectedTabulationExam = exams.find(e => e.id === tabulationSel.examId);
  const selectedSmsExam = exams.find(e => e.id === smsSel.examId);

  // Students for SMS list in selected class
  const smsClassStudents = useMemo(() => {
    if (!smsClass) return [];
    return students
      .filter(s => s.classLevel === smsClass && s.status === 'Active' && !s.isFormer)
      .sort((a, b) => (Number(a.roll) || 0) - (Number(b.roll) || 0));
  }, [students, smsClass]);

  const smsDisplayStudents = useMemo(
    () => (smsSort ? sortRowsByNumber<any>(smsClassStudents, s => s.roll, smsSort.dir) : smsClassStudents),
    [smsClassStudents, smsSort]
  );

  // Analytics students calculation — the SELECTED exam (shared selector)
  // and the ONE shared pass-rate definition per class.
  const analyticsData = useMemo(() => {
    const examObj = exams.find(e => e.id === selectedExamId) || exams[0];
    if (!examObj) return { classBreakdown: [], topAchievers: [], gpaDistribution: {} };

    const classBreakdown = classes.map(cls => {
      const clsStudents = students.filter(s => s.classLevel === cls.name && s.status === 'Active' && !s.isFormer);

      const rate = calcExamPassRate({ students, marks, subjects, exams, examId: examObj.id, classLevel: cls.name });
      const gpa5 = rate.results.filter(r => !r.isFail && r.gpa >= 5.0).length;
      const totalMarksAccum = rate.results.reduce((sum, r) => sum + r.totalMarks, 0);

      const total = clsStudents.length;
      // Average over students who sat the exam — all-absent/no-marks
      // students must not drag it down (Sagor 22 Dec).
      const avgMarks = rate.evaluated > 0 ? (totalMarksAccum / rate.evaluated).toFixed(1) : '0';

      return {
        className: cls.name,
        total,
        pass: rate.passed,
        fail: rate.failed,
        absent: rate.absent,
        gpa5,
        passRate: rate.passRate,
        avgMarks
      };
    });

    // Top Achievers across all classes or selected class
    const eligibleStudents = students.filter(s => {
      const matchClass = analyticsClass === 'ALL' || s.classLevel === analyticsClass;
      return matchClass && s.status === 'Active' && !s.isFormer;
    });

    const studentRanks = eligibleStudents.map(st => {
      const stSubjects = subjects.filter(s => s.classLevel === st.classLevel);
      const res = calculateTotalGPA(stSubjects, marks, st.id, examObj.id, st.group, exams);
      return {
        student: st,
        res
      };
    }).filter(item => !item.res.isFail)
      .sort((a, b) => compareMeritScore(a.res, b.res, analyticsClass === 'ALL' ? undefined : analyticsClass))
      .slice(0, 10);

    return {
      classBreakdown,
      topAchievers: studentRanks
    };
  }, [exams, selectedExamId, analyticsClass, classes, students, subjects, marks]);

  // Rank is fixed to the student before any display sorting, so
  // sorting by roll never renumbers the merit positions.
  const meritDisplayRows = useMemo(() => {
    const ranked = analyticsData.topAchievers.map((item, index) => ({ ...item, rank: index + 1 }));
    if (!meritSort) return ranked;
    return sortRowsByNumber<any>(
      ranked,
      item => (meritSort.key === 'rank' ? item.rank : item.student.roll),
      meritSort.dir
    );
  }, [analyticsData.topAchievers, meritSort]);

  return (
    <div className="space-y-6">
      {/* Top Banner Header: Step 6 • Exams & Results Suite */}
      <PageHeader
        tone="brand"
        icon={Trophy}
        title={isBn ? 'পরীক্ষা, নম্বর মূল্যায়ন ও ডিজিটাল ফলাফল কেন্দ্র' : 'Examination & Results Hub'}
        className="print:hidden"
        footer={
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'মোট পরীক্ষা ও টার্ম' : 'Total Exams'}</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{formatNumber(kpis.totalExamsCount, 'bn')} টি</div>
              <div className="text-[11px] text-[var(--color-brand)] dark:text-teal-300 font-semibold truncate">{kpis.activeExamName}</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'মূল্যায়নকৃত নম্বর' : 'Recorded Marks'}</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{formatNumber(kpis.totalMarksEntries, 'bn')} টি</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{formatNumber(kpis.evaluatedStudentsCount, 'bn')} জন শিক্ষার্থী</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'প্রাতিষ্ঠানিক পাশের হার' : 'Avg Pass Rate'}</div>
              <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{kpis.passRate}%</div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">{isBn ? 'নির্বাচিত পরীক্ষায়' : 'Selected Exam'}{kpis.absentStudentsCount > 0 && (isBn ? ` • পরীক্ষা দেয়নি/বেশি অনুপস্থিত ${formatNumber(kpis.absentStudentsCount, 'bn')} জন` : ` • ${kpis.absentStudentsCount} did not sit/absent 4+`)}</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'জিপিএ ৫.০০ (মুমতাজ)' : 'GPA 5.0 (A+)'}</div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{formatNumber(kpis.gpa5Count, 'bn')} জন</div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'কিউআর ভেরিফিকেশন' : 'QR Verification'}</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5">
                <ShieldCheck size={18} className="text-teal-600 dark:text-teal-400" />
                <span>{isBn ? 'সক্রিয়' : 'Active'}</span>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{isBn ? 'ফলাফল SMS সিস্টেম' : 'SMS Alert'}</div>
              <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5 flex items-center gap-1.5">
                <MessageSquare size={18} className="text-rose-600 dark:text-rose-400" />
                <span>{isBn ? 'রেডি' : 'Ready'}</span>
              </div>
            </div>
          </div>
        }
      >
        <button
          type="button"
          onClick={() => setActiveTab('marks')}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <PenTool size={14} className="text-[var(--color-brand)] dark:text-teal-300" />
          <span>{isBn ? 'নম্বর এন্ট্রি' : 'Marks Entry'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tabulation')}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[var(--color-brand-light)] dark:bg-teal-500/10 hover:bg-[var(--color-brand-light)] dark:hover:bg-teal-500/20 text-[var(--color-brand)] dark:text-teal-300 border border-[var(--color-brand-ring)] dark:border-teal-500/30 transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <FileSpreadsheet size={14} />
          <span>{isBn ? 'ট্যাবুলেশন শিট' : 'Tabulation Sheet'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('web_results')}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 transition-all flex items-center gap-1.5 cursor-pointer"
        >
          <QrCode size={14} />
          <span>{isBn ? 'অনলাইন রেজাল্ট' : 'Web Results'}</span>
        </button>
      </PageHeader>

      {/* Sub-Tabs Navigation Bar */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  isActive
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon size={15} className={isActive ? 'text-white' : 'text-slate-500'} />
                <span>{isBn ? tab.labelBn : tab.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area based on Active Sub-Tab */}
      <div className="transition-all duration-200">
        {/* 1. Exam & Terms Setup */}
        {activeTab === 'setup' && (
          <div className="space-y-4">
            <ExamManager />
          </div>
        )}

        {/* 2. Seat Plan (auto-assign) */}
        {activeTab === 'seat_plan' && (
          <div className="space-y-4">
            <Suspense fallback={<SkeletonTable rows={6} />}>
              <SeatPlanManager />
            </Suspense>
          </div>
        )}

        {/* 3. Marks Entry & Evaluation */}
        {activeTab === 'marks' && (
          <div className="space-y-4">
            <MarksEntry onNavigate={(tab) => onNavigateTab ? onNavigateTab(tab) : undefined} />
          </div>
        )}

        {/* 4. Blank Marksheets for Teachers */}
        {activeTab === 'blank_sheet' && (
          <div className="space-y-4">
            <Suspense fallback={<SkeletonTable rows={6} />}>
              <BlankMarksheetView />
            </Suspense>
          </div>
        )}

        {/* 5. Individual Marksheets / Grade Cards */}
        {activeTab === 'cards' && (
          <div className="space-y-4">
            <Suspense fallback={<SkeletonTable rows={6} />}>
              <ResultGenerator />
            </Suspense>
          </div>
        )}

        {/* 6. Class Merit Tabulation Sheet */}
        {activeTab === 'tabulation' && (
          <div className="space-y-4">
            {/* Tabulation Top Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 print:hidden">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শিক্ষাবর্ষ:' : 'Academic Year:'}</label>
                  <select
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[120px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    onChange={(e) => pickYear(e.target.value, setTabulationYear, setTabulationExamId)}
                    value={tabulationSel.year}
                  >
                    {examYears(exams).map(y => <option key={y || 'none'} value={y}>{y ? (isBn ? formatNumber(y, 'bn') : y) : (isBn ? 'বছর দেওয়া নেই' : 'No year')}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'পরীক্ষা নির্বাচন:' : 'Select Exam:'}</label>
                  <select
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[200px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    onChange={(e) => setTabulationExamId(e.target.value)}
                    value={tabulationSel.examId}
                  >
                    {examsForYear(exams, tabulationSel.year).map(e => <option key={e.id} value={e.id}>{isBn ? (e.nameBn || e.name) : e.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শ্রেণি নির্বাচন:' : 'Select Class:'}</label>
                  <select 
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[150px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    value={tabulationClass}
                    onChange={(e) => setTabulationClass(e.target.value)}
                  >
                    {classes.map(c => <option key={c.id} value={c.name}>{isBn ? (t(`cls_${c.name.replace(' ', '')}` as any) || c.name) : c.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const sheet = document.getElementById('tabulation-sheet-inner');
                    if (!sheet) {
                      window.print();
                      return;
                    }
                    const ok = await printElementAsVectorPdf(sheet, {
                      title: `Tabulation_${sanitizePdfFilename(selectedTabulationExam?.name || 'Exam')}_${sanitizePdfFilename(tabulationClass)}`,
                      orientation: 'landscape',
                      marginMm: 5,
                      extraCss: `
                        #tabulation-sheet-inner { width: 100% !important; padding: 0 !important; margin: 0 !important; }
                        #tabulation-sheet-inner table { width: 100% !important; font-size: 9.5pt !important; }
                        #tabulation-sheet-inner th, #tabulation-sheet-inner td { padding: 3px 4px !important; }
                        #tabulation-sheet-inner td { overflow: visible !important; text-overflow: clip !important; }
                      `,
                    });
                    if (!ok) window.print();
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={15} />
                  <span>{isBn ? 'ট্যাবুলেশন শিট প্রিন্ট / PDF' : 'Print / PDF Tabulation'}</span>
                </button>
              </div>
            </div>

            {/* Tabulation Sheet Content */}
            {selectedTabulationExam ? (
              <div id="tabulation-sheet" className="print-container">
                <Suspense fallback={<SkeletonTable rows={6} />}>
                  <ClassResultView exam={selectedTabulationExam} classLevel={tabulationClass} />
                </Suspense>
              </div>
            ) : (
              <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-500">
                <FileSpreadsheet size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="font-semibold text-sm">{isBn ? 'দয়া করে একটি পরীক্ষা ও শ্রেণি নির্বাচন করুন' : 'Please select an exam and class'}</p>
              </div>
            )}
          </div>
        )}

        {/* 7. Online Result Search & Public QR Verification */}
        {activeTab === 'web_results' && (
          <div className="space-y-4">
            <WebResultView />
          </div>
        )}

        {/* 8. Result SMS Broadcast Hub */}
        {activeTab === 'sms' && (
          <div className="space-y-5">
            {/* SMS Hub Control Bar */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-4">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                    <MessageSquare size={18} className="text-rose-500" />
                    <span>{isBn ? 'অভিভাবকদের ফলাফল SMS প্রেরণ কনসোল' : 'Parent Result SMS Dispatch Console'}</span>
                  </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleCopyPhoneNumbers(smsClassStudents.map(s => s.guardianPhone || ''))}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={14} />
                    <span>{isBn ? 'সকল নম্বর কপি' : 'Copy All Numbers'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSmsModalOpen(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={14} />
                    <span>{isBn ? 'এসএমএস মডাল খুলুন' : 'Open SMS Sender'}</span>
                  </button>
                </div>
              </div>

              {smsCopiedNotice && (
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-600" />
                  <span>{smsCopiedNotice}</span>
                </div>
              )}

              {/* Class & Exam selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শিক্ষাবর্ষ:' : 'Academic Year:'}</label>
                  <select
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                    onChange={(e) => pickYear(e.target.value, setSmsYear, setSmsExamId)}
                    value={smsSel.year}
                  >
                    {examYears(exams).map(y => <option key={y || 'none'} value={y}>{y ? (isBn ? formatNumber(y, 'bn') : y) : (isBn ? 'বছর দেওয়া নেই' : 'No year')}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'পরীক্ষা নির্বাচন:' : 'Exam:'}</label>
                  <select
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                    onChange={(e) => setSmsExamId(e.target.value)}
                    value={smsSel.examId}
                  >
                    {examsForYear(exams, smsSel.year).map(e => <option key={e.id} value={e.id}>{isBn ? (e.nameBn || e.name) : e.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শ্রেণি নির্বাচন:' : 'Class:'}</label>
                  <select 
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
                    value={smsClass}
                    onChange={(e) => setSmsClass(e.target.value)}
                  >
                    {classes.map(c => <option key={c.id} value={c.name}>{isBn ? (t(`cls_${c.name.replace(' ', '')}` as any) || c.name) : c.name}</option>)}
                  </select>
                </div>

                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-slate-500 font-semibold">{isBn ? 'শ্রেণিতে মোট শিক্ষার্থী' : 'Total Students'}</span>
                    <div className="text-base font-bold text-slate-800">{formatNumber(smsClassStudents.length, 'bn')} জন</div>
                  </div>
                  <Users size={20} className="text-slate-400" />
                </div>
              </div>
            </div>

            {/* SMS Student Directory & Preview Table */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {isBn ? `${smsClass} শ্রেণির শিক্ষার্থীদের ফলাফল ও এসএমএস স্ট্যাটাস` : `Student Result & SMS List for ${smsClass}`}
                </h4>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200/80">
                    <tr>
                      <SortableHeader label={isBn ? 'রোল' : 'Roll'} sortKey="roll" sort={smsSort} onSort={key => setSmsSort(prev => nextSort(prev, key))} isBn={isBn} align="left" className="py-3 px-4" />
                      <th className="py-3 px-4">{isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                      <th className="py-3 px-4">{isBn ? 'অভিভাবকের মোবাইল' : 'Guardian Mobile'}</th>
                      <th className="py-3 px-4 text-center">{isBn ? 'মোট নম্বর' : 'Total Marks'}</th>
                      <th className="py-3 px-4 text-center">{isBn ? 'জিপিএ' : 'GPA'}</th>
                      <th className="py-3 px-4 text-center">{isBn ? 'গ্রেড' : 'Grade'}</th>
                      <th className="py-3 px-4 text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {smsDisplayStudents.map(student => {
                      const classSubjects = subjects.filter(s => s.classLevel === student.classLevel);
                      const res = calculateTotalGPA(classSubjects, marks, student.id, smsSel.examId, student.group, exams);
                      const phone = student.guardianPhone || '';
                      
                      // Bangla SMS text preview for student
                      const smsBody = `${schoolProfile.nameBn || schoolProfile.name}: ${student.nameBn || student.name}-এর ${selectedSmsExam?.nameBn || selectedSmsExam?.name || 'পরীক্ষা'} ফলাফল: মোট নম্বর: ${res.totalMarks}, GPA: ${res.gpa.toFixed(2)}, গ্রেড: ${res.grade}${res.isFail ? ' (অনুত্তীর্ণ)' : ' (উত্তীর্ণ)'}। বিস্তারিত দেখতে ভিজিট করুন।`;

                      return (
                        <tr key={student.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-700">{formatNumber(student.roll, 'bn')}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{isBn ? (student.nameBn || student.name) : student.name}</div>
                            <div className="text-[10px] text-slate-400">ID: {student.studentId || 'N/A'}</div>
                          </td>
                          <td className="py-3 px-4">
                            {phone ? (
                              <span className="font-mono text-slate-700 font-semibold">{phone}</span>
                            ) : (
                              <span className="text-amber-500 text-[11px] font-semibold">{isBn ? 'নম্বর নেই' : 'No Phone'}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-slate-800">
                            {formatNumber(res.totalMarks, 'bn')}
                          </td>
                          <td className="py-3 px-4 text-center font-black">
                            <span className={res.isFail ? 'text-rose-600' : 'text-emerald-600'}>
                              {res.gpa.toFixed(2)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              res.isFail 
                                ? 'bg-rose-100 text-rose-700' 
                                : res.grade === 'A+' 
                                  ? 'bg-amber-100 text-amber-800' 
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {res.grade}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {phone && (
                                <>
                                  <a
                                    href={`tel:${phone}`}
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                                    title={isBn ? 'কল করুন' : 'Call'}
                                  >
                                    <Phone size={13} />
                                  </a>
                                  <a
                                    href={`sms:${phone}?body=${encodeURIComponent(smsBody)}`}
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors"
                                    title={isBn ? 'সরাসরি এসএমএস পাঠান' : 'Direct SMS'}
                                  >
                                    <Send size={13} />
                                  </a>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(smsBody);
                                  setSmsCopiedNotice(isBn ? `${student.name}-এর এসএমএস টেক্সট কপি করা হয়েছে` : `SMS text copied for ${student.name}`);
                                  setTimeout(() => setSmsCopiedNotice(null), 3000);
                                }}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
                                title={isBn ? 'এসএমএস টেক্সট কপি করুন' : 'Copy Text'}
                              >
                                <Copy size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Dedicated Modal for SMS Dispatches */}
            {selectedSmsExam && (
              <ResultSmsNotificationModal 
                isOpen={isSmsModalOpen} 
                onClose={() => setIsSmsModalOpen(false)} 
                exam={selectedSmsExam} 
                classLevel={smsClass} 
              />
            )}
          </div>
        )}

        {/* 9. Exam Performance Analytics */}
        {activeTab === 'analytics' && (
          <div className="space-y-5">
            {/* Analytics Filter Strip */}
            <div className="bg-white p-4 rounded-3xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শিক্ষাবর্ষ:' : 'Academic Year:'}</label>
                  <select
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[120px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    onChange={(e) => pickYear(e.target.value, setAnalyticsYear, setSelectedExamId)}
                    value={analyticsSel.year}
                  >
                    {examYears(exams).map(y => <option key={y || 'none'} value={y}>{y ? (isBn ? formatNumber(y, 'bn') : y) : (isBn ? 'বছর দেওয়া নেই' : 'No year')}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'বিশ্লেষণ পরীক্ষা:' : 'Analysis Exam:'}</label>
                  <select
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[200px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    onChange={(e) => setSelectedExamId(e.target.value)}
                    value={analyticsSel.examId}
                  >
                    {examsForYear(exams, analyticsSel.year).map(e => <option key={e.id} value={e.id}>{isBn ? (e.nameBn || e.name) : e.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">{isBn ? 'শ্রেণি ফিল্টার:' : 'Class Filter:'}</label>
                  <select 
                    className="border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[150px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                    value={analyticsClass}
                    onChange={(e) => setAnalyticsClass(e.target.value)}
                  >
                    <option value="ALL">{isBn ? 'সকল শ্রেণি (All Classes)' : 'All Classes'}</option>
                    {classes.map(c => <option key={c.id} value={c.name}>{isBn ? (t(`cls_${c.name.replace(' ', '')}` as any) || c.name) : c.name}</option>)}
                  </select>
                </div>
              </div>

            </div>

            {/* Class Pass Rate Comparison Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {analyticsData.classBreakdown.map((clsItem) => (
                <div key={clsItem.className} className="bg-white p-5 rounded-3xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-base font-bold text-slate-900">{clsItem.className}</h4>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                      clsItem.passRate >= 80 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : clsItem.passRate >= 60 
                          ? 'bg-amber-100 text-amber-800' 
                          : 'bg-rose-100 text-rose-800'
                    }`}>
                      {clsItem.passRate}% {isBn ? 'পাশের হার' : 'Pass'}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex">
                    <div 
                      className="bg-emerald-500 h-full transition-all duration-500" 
                      style={{ width: `${clsItem.passRate}%` }} 
                    />
                    <div 
                      className="bg-rose-400 h-full transition-all duration-500" 
                      style={{ width: `${100 - clsItem.passRate}%` }} 
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400 font-semibold">{isBn ? 'মোট শিক্ষার্থী' : 'Total'}</div>
                      <div className="text-sm font-black text-slate-700">{formatNumber(clsItem.total, 'bn')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-semibold">{isBn ? 'উত্তীর্ণ' : 'Passed'}</div>
                      <div className="text-sm font-black text-emerald-600">{formatNumber(clsItem.pass, 'bn')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-semibold">{isBn ? 'মুমতাজ (A+)' : 'GPA 5'}</div>
                      <div className="text-sm font-black text-amber-600">{formatNumber(clsItem.gpa5, 'bn')}</div>
                    </div>
                    {clsItem.absent > 0 && (
                      <div>
                        <div className="text-[10px] text-slate-400 font-semibold">{isBn ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত' : 'Did not sit/absent 4+'}</div>
                        <div className="text-sm font-black text-slate-500">{formatNumber(clsItem.absent, 'bn')}</div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Top 10 Achievers Leaderboard */}
            <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-amber-500/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                    🏆
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {isBn ? 'শীর্ষ ১০ মেধাবী শিক্ষার্থী (Top 10 Achievers Leaderboard)' : 'Top 10 Achievers Leaderboard'}
                    </h4>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <SortableHeader label={isBn ? 'মেধাক্রম' : 'Rank'} sortKey="rank" sort={meritSort} onSort={key => setMeritSort(prev => nextSort(prev, key))} isBn={isBn} align="left" className="py-3 px-4" />
                      <th className="py-3 px-4">{isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                      <th className="py-3 px-4">{isBn ? 'শ্রেণি' : 'Class'}</th>
                      <SortableHeader label={isBn ? 'রোল' : 'Roll'} sortKey="roll" sort={meritSort} onSort={key => setMeritSort(prev => nextSort(prev, key))} isBn={isBn} align="left" className="py-3 px-4" />
                      <th className="py-3 px-4 text-center">{isBn ? 'প্রাপ্ত মোট নম্বর' : 'Total Marks'}</th>
                      <th className="py-3 px-4 text-center">{isBn ? 'জিপিএ' : 'GPA'}</th>
                      <th className="py-3 px-4 text-center">{isBn ? 'গ্রেড' : 'Grade'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {meritDisplayRows.map((item) => (
                      <tr key={item.student.id} className="hover:bg-amber-50/40 transition-colors">
                        <td className="py-3 px-4 font-black">
                          <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs ${
                            item.rank === 1
                              ? 'bg-amber-500 text-white font-black'
                              : item.rank === 2
                                ? 'bg-slate-300 text-slate-800 font-black' 
                                : item.rank === 3
                                  ? 'bg-amber-700 text-white font-black' 
                                  : 'bg-slate-100 text-slate-600'
                          }`}>
                            {formatNumber(item.rank, 'bn')}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{isBn ? (item.student.nameBn || item.student.name) : item.student.name}</div>
                          <div className="text-[10px] text-slate-400">ID: {item.student.studentId || 'N/A'}</div>
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-700">{item.student.classLevel}</td>
                        <td className="py-3 px-4 font-bold text-slate-600">{formatNumber(item.student.roll, 'bn')}</td>
                        <td className="py-3 px-4 text-center font-bold text-slate-800">
                          {formatNumber(item.res.totalMarks, 'bn')}
                        </td>
                        <td className="py-3 px-4 text-center font-black text-emerald-600">
                          {item.res.gpa.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            {item.res.grade}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {analyticsData.topAchievers.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-slate-400 font-semibold">
                          {isBn ? 'এই পরীক্ষার জন্য এখনও ফলাফল বা নম্বর পাওয়া যায়নি।' : 'No verified marks found for this exam.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

