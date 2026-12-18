import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  GraduationCap, 
  Receipt, 
  Check, 
  Search, 
  Sparkles, 
  Printer, 
  Download,
  Layers, 
  UserCheck, 
  Calendar,
  CreditCard,
  Percent,
  Plus,
  Users,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Briefcase,
  ArrowRight,
  ShieldCheck,
  Clock,
  Phone,
  Copy,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ChevronRight,
  HelpCircle,
  FileText,
  DollarSign,
  ArrowDownLeft,
  ArrowUpRight,
  Scale
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { 
  FinanceTransaction, 
  ClassFeeStructure, 
  Student, 
  SchoolClass 
} from '../../types';
import type { FeeTypeDef } from '../../services/feeTypes';
import type { AcademicYear } from '../../types/academic';
import { calculateTotalDues, academicYearFallbackStartMonth, localMonthStr } from '../../services/studentDuesService';
import {
  getTrxSubmissions,
  getPendingTrxSubmissions,
  subscribeTrxSubmissions,
  markTrxConfirmed,
  markTrxCancelled,
  type TrxSubmission,
} from '../../services/trxSubmissionsService';
import { buildConfirmedFeeTransaction, isDuplicateTrxId } from '../../services/guardianMessageRules';
import { formatBanglaNumber, generateVoucherNo, amountToBengaliWords, getStudentRoll } from '../../services/utils';
import { feeCloudFailureMessage, FEE_CLOUD_FAILURE_MESSAGE } from '../../services/cloudConfirm';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { DuesPrintModal } from './DuesPrintModal';
import { computeDueHistory, monthShort, monthFull, type DueHistory } from '../../services/studentDuesHistory';
import { dueMonthChipLabel } from '../../services/feeDueCard';
import { amountFor } from '../../services/feeTypes';
import { paymentMethodLabel, PAYMENT_METHOD_ORDER } from '../../services/paymentMethod';
import { SegmentedControl } from '../ui/SegmentedControl';

// Payment Behavioral Profile Types
export type PaymentBehaviorType = 'REGULAR' | 'DELAYED' | 'PARTIAL' | 'CHRONIC_DUE' | 'SCHOLARSHIP';

interface StudentFeeCollectionProps {
  students: Student[];
  classes: SchoolClass[];
  feeStructures: ClassFeeStructure[];
  feeTypes?: FeeTypeDef[];
  academicYears?: AcademicYear[];
  transactions: FinanceTransaction[];
  language: 'en' | 'bn';
  onAddTransaction: (tx: Omit<FinanceTransaction, 'id' | 'createdAt'>) => FinanceTransaction;
  onShowReceipt: (tx: FinanceTransaction) => void;
  showToast: (msg: string) => void;
  onNavigateTab?: (tab: string) => void;
  // Truthful receipt (25 Oct 2026): awaited cloud confirmation for the
  // new receipt; when absent, the old immediate-success behavior stays.
  // 7 Nov 2026 Job 3 (instant save): the confirm now runs in the
  // BACKGROUND (Job 1 salary template) — rawMessage carries the specific
  // failure reason for the retry banner.
  onConfirmFeeCloudSync?: (nextTransactions: FinanceTransaction[], failureMessage?: string) => Promise<{ success: boolean; message?: string; rawMessage?: string }>;
  // Called with the confirmation outcome BEFORE onShowReceipt, so the
  // print modal can mark a local-only receipt honestly. Job 3: called
  // with false at once (local-only), then true when the background
  // confirm lands, so the open receipt flips live.
  onReceiptCloudStatus?: (confirmed: boolean) => void;
}

export const StudentFeeCollection: React.FC<StudentFeeCollectionProps> = ({
  students,
  classes,
  feeStructures,
  feeTypes = [],
  academicYears = [],
  transactions,
  language,
  onAddTransaction,
  onShowReceipt,
  showToast,
  onNavigateTab,
  onConfirmFeeCloudSync,
  onReceiptCloudStatus,
}) => {
  const isBn = language === 'bn';
  const { schoolProfile } = useApp();
  const [isDuesPrintOpen, setIsDuesPrintOpen] = useState(false);

  // Active Sub-Tab View
  // 3 Dec 2026 (audit fix, Bug 2): remember the last sub-tab — a fresh load
  // always reset to 'collect', so the dues directory looked "gone".
  const FEE_SUBTAB_KEY = 'ldsdm-fee-subtab';
  type FeeSubTab = 'collect' | 'dues' | 'salary-bridge' | 'class-breakdown' | 'history';
  const VALID_FEE_SUBTABS: FeeSubTab[] = ['collect', 'dues', 'salary-bridge', 'class-breakdown', 'history'];
  const readSavedFeeSubTab = (): FeeSubTab | null => {
    try {
      const saved = localStorage.getItem(FEE_SUBTAB_KEY);
      return saved && (VALID_FEE_SUBTABS as string[]).includes(saved) ? (saved as FeeSubTab) : null;
    } catch {
      return null;
    }
  };
  const [activeSubTab, setActiveSubTab] = useState<FeeSubTab>(
    () => readSavedFeeSubTab() ?? 'collect',
  );

  useEffect(() => {
    try {
      localStorage.setItem(FEE_SUBTAB_KEY, activeSubTab);
    } catch {
      // Storage unavailable — the sub-tab just resets next load.
    }
  }, [activeSubTab]);

  // Form State for Quick Collection
  const [selectedClass, setSelectedClass] = useState<string>(classes[0]?.name || 'Play');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [feeMonth, setFeeMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [feeDate, setFeeDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK_TRANSFER'>('CASH');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [collectedBy, setCollectedBy] = useState<string>('অফিস সহকারী');
  const [notes, setNotes] = useState<string>('');

  // Guardian automation Flow 3 (5 Dec 2026): pending TrxID claims —
  // guardians paid by bKash/Nagad and submitted the TrxID; the office
  // verifies and confirms (receipt auto-created) or cancels. A pending
  // claim is NOT a transaction — it never reduces dues.
  const [pendingTrx, setPendingTrx] = useState<TrxSubmission[]>(() => getPendingTrxSubmissions());
  const [confirmFeeMonth, setConfirmFeeMonth] = useState<Record<string, string>>({});
  useEffect(() => subscribeTrxSubmissions(() => setPendingTrx(getPendingTrxSubmissions())), []);

  const recentFeeMonths = useMemo(() => {
    const months: string[] = [];
    const d = new Date();
    for (let i = 0; i < 12; i++) {
      months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      d.setMonth(d.getMonth() - 1);
    }
    return months;
  }, []);

  const handleConfirmTrx = (sub: TrxSubmission) => {
    // Live-store guard: a double-tap must never confirm twice.
    const live = getTrxSubmissions().find(s => s.id === sub.id);
    if (!live || live.status !== 'pending') return;
    // Cross-device guard (review Important 2, 5 Dec): another device
    // may have confirmed this same TrxID inside the sync window — the
    // same-device live check above cannot see it. Re-check the live
    // transactions list before minting a second payment. The claim
    // itself is excluded: it is the one being confirmed.
    if (isDuplicateTrxId(sub.referenceNo, getTrxSubmissions().filter(s => s.id !== sub.id), transactions)) {
      setPendingTrx(getPendingTrxSubmissions());
      return;
    }
    const feeMonth = defaultFeeMonthFor(sub);
    const voucherNo = generateVoucherNo('INCOME', transactions);
    const tx = buildConfirmedFeeTransaction(sub, voucherNo, feeMonth, feeDate, collectedBy);
    const created = onAddTransaction(tx);
    markTrxConfirmed(sub.id, created.id, created.voucherNo);
    onReceiptCloudStatus?.(false);
    showToast(isBn ? `রসিদ ${created.voucherNo} তৈরি হয়েছে — cloud-এ যাচ্ছে…` : `Receipt ${created.voucherNo} created — syncing to cloud…`);
    onShowReceipt(created);
    // Background cloud confirm, same as the manual collection save —
    // the receipt opens at once and flips to confirmed when it lands.
    if (onConfirmFeeCloudSync) {
      void onConfirmFeeCloudSync([...transactions, created]).then(res => {
        if (res.success) onReceiptCloudStatus?.(true);
      });
    }
  };

  const handleCancelTrx = (sub: TrxSubmission) => {
    const live = getTrxSubmissions().find(s => s.id === sub.id);
    if (!live || live.status !== 'pending') {
      // Already handled elsewhere — refresh so the stale row goes away.
      setPendingTrx(getPendingTrxSubmissions());
      return;
    }
    markTrxCancelled(sub.id);
    showToast(isBn ? 'TrxID বাতিল হয়েছে।' : 'TrxID cancelled.');
  };

  // 7 Nov 2026 Job 3 (instant save, Job 1 salary template): NO blocking
  // await on the cloud confirm — the old block-await sat for 60-90s on
  // a slow connection, and a double-tap minted a second voucher. The
  // double-create guard below is a synchronous fingerprint check
  // instead: an identical collection (same student, month, date,
  // amount, method, reference) is refused while its background confirm
  // is still in flight, or within 10s of the last submit — a double-tap
  // can never mint a second voucher, while a genuinely different
  // payment always goes through at once.
  const [feeConfirmError, setFeeConfirmError] = useState<string | null>(null);
  const [feePendingTx, setFeePendingTx] = useState<FinanceTransaction | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const lastFeeSubmitRef = useRef<{ fp: string; at: number } | null>(null);
  const feeConfirmPendingRef = useRef(false);

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message — a generic message
  // after a long silent wait is what made the Save button look dead.
  const confirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (isBn ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, ফি জমা শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the fee collection did not finish. Try again on a better connection.')
      : (result.message || FEE_CLOUD_FAILURE_MESSAGE));

  // Fee retry — re-confirm only, never a second voucher. The pending
  // voucher is deduped out of the list (it already landed in local
  // state), so the confirm writes each voucher exactly once.
  const handleRetryFeeConfirm = async () => {
    if (!feePendingTx || isRetrying || !onConfirmFeeCloudSync) return;
    setIsRetrying(true);
    try {
      const failureMsg = isBn
        ? feeCloudFailureMessage(feePendingTx.voucherNo)
        : `Receipt ${feePendingTx.voucherNo} saved on this device only — not yet in the cloud. Please retry.`;
      const list = [feePendingTx, ...transactions.filter((t) => t.id !== feePendingTx.id)];
      const result = await onConfirmFeeCloudSync(list, failureMsg);
      if (!result.success) {
        setFeeConfirmError(confirmErrorMessage(result));
        return;
      }
      setFeePendingTx(null);
      setFeeConfirmError(null);
      onReceiptCloudStatus?.(true);
      showToast(isBn ? `রসিদ নং ${feePendingTx.voucherNo} সফলভাবে জমা হয়েছে!` : `Receipt ${feePendingTx.voucherNo} created!`);
      onShowReceipt(feePendingTx);
    } catch (err) {
      console.error('Failed to retry fee confirm:', err);
      setFeeConfirmError(isBn
        ? `ফি cloud-এ যায়নি (${err instanceof Error ? err.message : 'অজানা ত্রুটি'}) — আবার চেষ্টা করুন।`
        : `Fee did not reach cloud (${err instanceof Error ? err.message : 'unknown error'}) — please retry.`);
    } finally {
      setIsRetrying(false);
    }
  };

  // Dues Directory Filter State
  const [dueClassFilter, setDueClassFilter] = useState<string>('ALL');
  const [dueSearchQuery, setDueSearchQuery] = useState<string>('');
  const [dueBehaviorFilter, setDueBehaviorFilter] = useState<string>('ALL');
  const [expandedDueId, setExpandedDueId] = useState<string | null>(null);

  const currentMonthStr = feeMonth;
  const todayStr = feeDate;

  // Active Students List — the canonical set (status 'Active', not
  // former), exactly as the dashboard, finance header and reports filter
  // it. A status-less or former student is counted nowhere in dues.
  const activeStudents = useMemo(() => {
    return students.filter(s => s.status === 'Active' && !s.isFormer);
  }, [students]);

  // Current fee structure for selected class
  const currentStructure = useMemo(() => {
    return feeStructures.find(f => f.classLevel === selectedClass) || {
      classLevel: selectedClass,
      monthlyTuition: 700,
      admissionFee: 1500,
      examFee: 400,
      boardingFee: 2600,
      bookFee: 800,
    };
  }, [feeStructures, selectedClass]);

  // Fee Heads in Collection Wizard
  // New vs continuing (feeTypes.ts): admission is new-only, session is
  // yearly continuing-only. New = admitted in the current calendar year;
  // a missing admission date counts as continuing (dateless students are
  // treated as old everywhere else, e.g. the aging fallback).
  const isNewStudent = (s: Student | null): boolean => {
    if (!s) return false;
    return (s.admissionDate || '').slice(0, 4) === String(new Date().getFullYear());
  };

  // Sync the form's fee heads from a class structure, gating the
  // one-time heads on the selected student's new/continuing status.
  const syncFeeItemsForStudent = (s: Student) => {
    const str = feeStructures.find(f => f.classLevel === s.classLevel);
    if (!str) return;
    const isNew = isNewStudent(s);
    const sessionAmount = amountFor(str, 'session');
    const admissionAmount = str.admissionFee || 0;
    setFeeItems(prev => ({
      ...prev,
      tuition: { ...prev.tuition, amount: str.monthlyTuition, enabled: true },
      boarding: { ...prev.boarding, amount: str.boardingFee || 0, enabled: Boolean(str.boardingFee) },
      admission: { ...prev.admission, amount: admissionAmount, enabled: isNew && admissionAmount > 0 },
      book: { ...prev.book, amount: str.bookFee || 0 },
      session: { ...prev.session, amount: sessionAmount, enabled: !isNew && sessionAmount > 0 },
    }));
  };

  const [feeItems, setFeeItems] = useState<{
    tuition: { enabled: boolean; amount: number };
    boarding: { enabled: boolean; amount: number };
    admission: { enabled: boolean; amount: number };
    book: { enabled: boolean; amount: number };
    session: { enabled: boolean; amount: number };
    other: { enabled: boolean; amount: number; label: string };
    waiver: number;
  }>(() => {
    // No hardcoded session fee: Fee Setup (amounts.session) is the source;
    // 0 means no session fee set for the class.
    const first = feeStructures.find(f => f.classLevel === selectedClass);
    return {
      tuition: { enabled: true, amount: 700 },
      boarding: { enabled: false, amount: 2600 },
      admission: { enabled: false, amount: 1500 },
      book: { enabled: false, amount: 800 },
      session: { enabled: false, amount: first ? amountFor(first, 'session') : 0 },
      other: { enabled: false, amount: 0, label: 'বিবিধ' },
      waiver: 0,
    };
  });

  // Handle Class Switch in Form
  const handleClassChange = (newClass: string) => {
    setSelectedClass(newClass);
    setSelectedStudentId('');
    setStudentSearch('');
    const str = feeStructures.find(f => f.classLevel === newClass);
    if (str) {
      setFeeItems(prev => ({
        ...prev,
        tuition: { ...prev.tuition, amount: str.monthlyTuition },
        boarding: { ...prev.boarding, amount: str.boardingFee || 0 },
        admission: { ...prev.admission, amount: str.admissionFee || 0 },
        book: { ...prev.book, amount: str.bookFee || 0 },
        session: { ...prev.session, amount: amountFor(str, 'session') },
      }));
    }
  };

  // Filtered student list for the collection form
  const classStudents = useMemo(() => {
    return activeStudents.filter(s => {
      if (s.classLevel !== selectedClass) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.toLowerCase().trim();
        return (
          s.name?.toLowerCase().includes(q) ||
          s.nameBn?.includes(q) ||
          s.studentId?.toLowerCase().includes(q) ||
          s.guardianPhone?.includes(q)
        );
      }
      return true;
    });
  }, [activeStudents, selectedClass, studentSearch]);

  const selectedStudent = useMemo(() => {
    return activeStudents.find(s => s.id === selectedStudentId) || null;
  }, [activeStudents, selectedStudentId]);

  // =========================================================================
  // 1. ADVANCED STUDENT DUE & BEHAVIORAL PROFILING CALCULATION
  //    — the ONE shared dues total (calculateTotalDues): finished
  //    months' unpaid dues ONLY (a month's fee becomes due only after
  //    that month ends). The old inline math invented ৳700 for a
  //    missing fee structure, ignored fee arrangements and per-student
  //    overrides, always added boarding, and matched payments by
  //    internal id only — that is why this page disagreed with the
  //    dashboard and the header. Behavior labels still describe THIS
  //    month's payment; the displayed due is the shared total
  //    (finished months only).
  // =========================================================================
  // Aging fallback start, shared by the summary above and the 12-month
  // history grid below, so both count from the same first month.
  const agingFallbackStart = useMemo(
    () => academicYearFallbackStartMonth(academicYears, currentMonthStr),
    [academicYears, currentMonthStr]
  );

  const duesSummary = useMemo(() => {
    const fallback = agingFallbackStart;
    return calculateTotalDues(activeStudents, feeStructures, transactions, currentMonthStr, feeTypes, fallback);
  }, [activeStudents, feeStructures, transactions, currentMonthStr, feeTypes, agingFallbackStart]);

  const studentFeeProfiles = useMemo(() => {
    // Payment counts (any INCOME tx for the student, id or studentId) —
    // only for the behavior label (a student who ever paid is not chronic).
    const transactionCountMap: Record<string, number> = {};
    transactions.forEach(tx => {
      if (tx.type === 'INCOME' && tx.studentId) {
        transactionCountMap[tx.studentId] = (transactionCountMap[tx.studentId] || 0) + 1;
      }
    });

    return duesSummary.entries.map(({ profile, aging, totalDue }) => {
      const student = profile.student;
      const monthlyExpected = profile.monthlyExpected;
      const paidThisMonth = profile.paidThisMonth;
      const dueThisMonth = profile.dueThisMonth;
      const totalPaidAllTime = profile.totalPaidLifetime;
      const countTx = (transactionCountMap[student.id] || 0)
        + (student.studentId && student.studentId !== student.id ? (transactionCountMap[student.studentId] || 0) : 0);

      const hasPaidFull = paidThisMonth >= monthlyExpected;
      const hasPaidPartial = paidThisMonth > 0 && paidThisMonth < monthlyExpected;

      // Determine Payment Behavior Profile
      let behavior: PaymentBehaviorType = 'REGULAR';
      let behaviorLabelBn = 'নিয়মিত (পরিশোধিত)';
      let behaviorLabelEn = 'Regular & Paid';
      let behaviorColor = 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800';
      let behaviorBadge = '🟢';

      if (hasPaidFull) {
        behavior = 'REGULAR';
        behaviorLabelBn = 'নিয়মিত (পরিশোধিত)';
        behaviorLabelEn = 'Regular & Paid';
        behaviorColor = 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800';
        behaviorBadge = '🟢';
      } else if (hasPaidPartial) {
        behavior = 'PARTIAL';
        behaviorLabelBn = 'আংশিক পরিশোধকারী';
        behaviorLabelEn = 'Partial Payer';
        behaviorColor = 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800';
        behaviorBadge = '🔵';
      } else if (countTx === 0 && totalDue > 0) {
        // 2 Dec 2026 (Bug 4): chronic needs aged dues — a
        // current-month-only never-payer is DELAYED, not chronic.
        behavior = 'CHRONIC_DUE';
        behaviorLabelBn = 'ক্রনিক বকেয়া / উচ্চ ঝুঁকি';
        behaviorLabelEn = 'Chronic Defaulter';
        behaviorColor = 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800';
        behaviorBadge = '🔴';
      } else {
        behavior = 'DELAYED';
        behaviorLabelBn = 'দেরিতে প্রদান / বকেয়া';
        behaviorLabelEn = 'Delayed / Due';
        behaviorColor = 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800';
        behaviorBadge = '🟡';
      }

      return {
        student,
        monthlyExpected,
        paidThisMonth,
        dueThisMonth,
        totalPaidAllTime,
        agedDue: aging.totalAged,
        agedMonths: aging.byMonth.length,
        // Flow 3 (review, 5 Dec): the OLDEST due month — the confirm's
        // default fee month. A payment stamped with the current
        // (unfinished) month lands in currentPaid and never reduces
        // the aged total, so the office must not default to it.
        oldestDueMonth: aging.byMonth[0]?.month || '',
        totalDue,
        behavior,
        behaviorLabelBn,
        behaviorLabelEn,
        behaviorColor,
        behaviorBadge,
        hasPaidFull,
      };
    });
  }, [duesSummary, transactions]);

  // Flow 3 (review, 5 Dec): per-student dues info for the TrxID
  // verify panel — the office sees the real dues before picking the
  // fee month, and the confirm defaults to the OLDEST due month.
  const duesInfoByStudent = useMemo(() => {
    const map = new Map<string, { totalDue: number; agedMonths: number; oldestDueMonth: string }>();
    for (const item of studentFeeProfiles) {
      map.set(item.student.id, { totalDue: item.totalDue, agedMonths: item.agedMonths, oldestDueMonth: item.oldestDueMonth || '' });
    }
    return map;
  }, [studentFeeProfiles]);

  // Declared here (next to the memo above), not with the early
  // handlers: these read duesInfoByStudent, and a useMemo-free helper
  // declared before it would be a TDZ trap for any future early call.
  // The default is the OLDEST due month; a picked month that is no
  // longer among the options (oldest moved) falls back to it.
  const defaultFeeMonthFor = (sub: TrxSubmission): string => {
    const opts = feeMonthOptionsFor(sub.studentId);
    const picked = confirmFeeMonth[sub.id];
    if (picked && opts.includes(picked)) return picked;
    return duesInfoByStudent.get(sub.studentId)?.oldestDueMonth || localMonthStr();
  };

  const feeMonthOptionsFor = (studentId: string): string[] => {
    const oldest = duesInfoByStudent.get(studentId)?.oldestDueMonth;
    return oldest && !recentFeeMonths.includes(oldest) ? [oldest, ...recentFeeMonths] : recentFeeMonths;
  };

  // Aggregate Stats — read straight off the ONE shared dues total, so the
  // header cards can never disagree with the dashboard or the header KPI.
  // totalDueFees is the shared total (finished months only); the
  // current month's fee is shown separately under the card, labelled
  // as not-yet-due. Collection rate stays this month's.
  const aggregateMetrics = useMemo(() => {
    const chronicDefaulterCount = studentFeeProfiles.filter(p => p.behavior === 'CHRONIC_DUE').length;

    const collectionRate = duesSummary.totalExpected > 0
      ? Math.round((duesSummary.totalPaid / duesSummary.totalExpected) * 100)
      : 0;

    return {
      totalExpectedFees: duesSummary.totalExpected,
      totalCollectedFees: duesSummary.totalPaid,
      totalDueFees: duesSummary.totalDue,
      currentMonthDueFees: duesSummary.currentMonthDue,
      agedDueFees: duesSummary.agedDue,
      // 2 Dec 2026 (Bug 4): count profiles with nothing owed anywhere
      // instead of the arithmetic residual (total − debtors), which
      // counted a current-month-only student as "paid".
      totalPaidStudentsCount: studentFeeProfiles.filter(p => p.totalDue === 0 && p.dueThisMonth === 0).length,
      totalDueStudentsCount: duesSummary.dueStudentsCount,
      chronicDefaulterCount,
      collectionRate,
      activeStudentCount: activeStudents.length,
    };
  }, [duesSummary, studentFeeProfiles, activeStudents]);

  // =========================================================================
  // 2. TEACHER SALARY BRIDGE & LIQUIDITY RUNWAY CALCULATION
  // =========================================================================
  const salaryBridgeMetrics = useMemo(() => {
    // 1. Calculate Teacher Salaries paid this month
    let teacherSalariesPaidThisMonth = 0;
    let lastMonthTeacherSalaries = 0;

    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    const lastMonthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

    transactions.forEach(tx => {
      if (tx.type === 'EXPENSE' && (tx.category === 'STAFF_SALARY' || tx.category === 'TEACHER_SALARY')) {
        if (tx.date && tx.date.startsWith(currentMonthStr)) {
          teacherSalariesPaidThisMonth += tx.amount;
        } else if (tx.date && tx.date.startsWith(lastMonthStr)) {
          lastMonthTeacherSalaries += tx.amount;
        }
      }
    });

    // Monthly Teacher Salary Payroll Obligation — recorded salaries only.
    // No invented figure: when neither this month nor last month has a
    // salary record, the obligation is unknown (null) and the coverage /
    // readiness verdict is suppressed instead of measured against ৳65,000.
    const hasSalaryRecord = teacherSalariesPaidThisMonth > 0 || lastMonthTeacherSalaries > 0;
    const monthlySalaryObligation = hasSalaryRecord
      ? Math.max(teacherSalariesPaidThisMonth, lastMonthTeacherSalaries)
      : null;
    const studentFeeInflow = aggregateMetrics.totalCollectedFees;

    // Coverage Ratio (%) — null when the obligation is unknown.
    const coverageRatio = monthlySalaryObligation
      ? Math.min(100, Math.round((studentFeeInflow / monthlySalaryObligation) * 100))
      : null;

    // Remaining required student fees to safely disburse all teacher salaries
    const salaryGap = monthlySalaryObligation ? Math.max(0, monthlySalaryObligation - studentFeeInflow) : null;
    const salarySurplus = monthlySalaryObligation ? Math.max(0, studentFeeInflow - monthlySalaryObligation) : null;

    // Readiness Status
    let readinessStatus: 'READY' | 'PARTIAL' | 'CRITICAL' | 'UNKNOWN' = 'UNKNOWN';
    let readinessTitleBn = 'বেতন নির্ধারণ নেই';
    let readinessBadgeColor = 'bg-slate-100 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';

    if (coverageRatio !== null && coverageRatio >= 100) {
      readinessStatus = 'READY';
      readinessTitleBn = '১০০% উস্তাদ বেতন সম্পূর্ণ সুরক্ষিত ও প্রস্তুত';
      readinessBadgeColor = 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700';
    } else if (coverageRatio !== null && coverageRatio >= 60) {
      readinessStatus = 'PARTIAL';
      readinessTitleBn = 'আংশিক বেতন প্রদানের সক্ষমতা তৈরি হয়েছে';
      readinessBadgeColor = 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700';
    } else if (coverageRatio !== null) {
      readinessStatus = 'CRITICAL';
      readinessTitleBn = 'বেতন প্রদানে ঘাটতি (বকেয়া আদায় জরুরি)';
      readinessBadgeColor = 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700';
    }

    return {
      monthlySalaryObligation,
      teacherSalariesPaidThisMonth,
      studentFeeInflow,
      coverageRatio,
      salaryGap,
      salarySurplus,
      readinessStatus,
      readinessTitleBn,
      readinessBadgeColor,
    };
  }, [transactions, currentMonthStr, aggregateMetrics.totalCollectedFees]);

  // =========================================================================
  // 3. CLASS-WISE INFLOW & SALARY CONTRIBUTION BREAKDOWN
  // =========================================================================
  const classBreakdowns = useMemo(() => {
    const classMap: Record<string, { expected: number; collected: number; due: number; students: number }> = {};

    classes.forEach(c => {
      classMap[c.name] = { expected: 0, collected: 0, due: 0, students: 0 };
    });

    studentFeeProfiles.forEach(p => {
      const cName = p.student.classLevel || 'Play';
      if (!classMap[cName]) {
        classMap[cName] = { expected: 0, collected: 0, due: 0, students: 0 };
      }
      classMap[cName].students += 1;
      classMap[cName].expected += p.monthlyExpected;
      classMap[cName].collected += p.paidThisMonth;
      // Current-month slice only (expected − collected = due, and the rate
      // is this month's): the selected month's collection status, not
      // the total dues — the header card shows the shared total.
      classMap[cName].due += p.dueThisMonth;
    });

    return Object.entries(classMap).map(([className, data]) => {
      const rate = data.expected > 0 ? Math.round((data.collected / data.expected) * 100) : 0;
      const salaryContributionShare = aggregateMetrics.totalCollectedFees > 0
        ? Math.round((data.collected / aggregateMetrics.totalCollectedFees) * 100)
        : 0;
      return {
        className,
        ...data,
        rate,
        salaryContributionShare,
      };
    });
  }, [classes, studentFeeProfiles, aggregateMetrics.totalCollectedFees]);

  // =========================================================================
  // 4. RECENT STUDENT FEE TRANSACTIONS LIST
  // =========================================================================
  const recentFeeTransactions = useMemo(() => {
    return transactions
      .filter(tx => tx.type === 'INCOME' && (tx.category === 'STUDENT_TUITION' || tx.studentId))
      .slice(0, 30);
  }, [transactions]);

  // Method-wise totals over exactly the rows the history table below shows,
  // in the collect form's own method order; unknown codes trail at the end.
  const methodSummary = useMemo(() => {
    const totals = new Map<string, { amount: number; count: number }>();
    recentFeeTransactions.forEach(tx => {
      const code = (tx.paymentMethod || 'CASH').toUpperCase();
      const cur = totals.get(code) || { amount: 0, count: 0 };
      cur.amount += tx.amount || 0;
      cur.count += 1;
      totals.set(code, cur);
    });
    const ordered = PAYMENT_METHOD_ORDER.filter(c => totals.has(c));
    const others = [...totals.keys()].filter(c => !(PAYMENT_METHOD_ORDER as readonly string[]).includes(c));
    const totalAmount = recentFeeTransactions.reduce((s, tx) => s + (tx.amount || 0), 0);
    return { rows: [...ordered, ...others].map(code => ({ code, ...totals.get(code)! })), totalAmount, totalCount: recentFeeTransactions.length };
  }, [recentFeeTransactions]);

  // Filtered Dues Directory
  const filteredDueList = useMemo(() => {
    return studentFeeProfiles.filter(item => {
      if (dueClassFilter !== 'ALL' && item.student.classLevel !== dueClassFilter) return false;
      if (dueBehaviorFilter === 'DUE_ONLY' && item.totalDue <= 0) return false;
      if (dueBehaviorFilter === 'REGULAR' && item.behavior !== 'REGULAR') return false;
      if (dueBehaviorFilter === 'CHRONIC' && item.behavior !== 'CHRONIC_DUE') return false;

      if (dueSearchQuery.trim()) {
        const q = dueSearchQuery.toLowerCase().trim();
        return (
          item.student.name?.toLowerCase().includes(q) ||
          item.student.nameBn?.includes(q) ||
          item.student.studentId?.toLowerCase().includes(q) ||
          item.student.guardianPhone?.includes(q)
        );
      }
      return true;
    });
  }, [studentFeeProfiles, dueClassFilter, dueBehaviorFilter, dueSearchQuery]);

  // Month-wise dues history for the filtered directory (12 finished months,
  // feeMonth-aware, admission-guarded). Arithmetic only, computed once per filter.
  const dueHistoryById = useMemo(() => {
    const now = new Date();
    const asOf = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const map = new Map<string, DueHistory>();
    for (const item of filteredDueList) {
      // The fallback start keeps the grid on the shared window: without
      // it a dateless student showed 12 months / ৳18,000 here while the
      // shared total said 10 months / ৳15,000 (21 Nov 2026 audit).
      map.set(item.student.id, computeDueHistory(item.student, transactions, item.monthlyExpected, asOf, 12, agingFallbackStart));
    }
    return map;
  }, [filteredDueList, transactions, agingFallbackStart]);

  // =========================================================================
  // QUICK PRESETS & SUBMIT HANDLERS
  // =========================================================================
  const applyPreset = (type: 'ALL' | 'TUITION_ONLY' | 'TUITION_AND_FOOD' | 'ADMISSION_ONLY') => {
    setFeeItems(prev => {
      switch (type) {
        case 'ALL':
          return {
            ...prev,
            tuition: { ...prev.tuition, enabled: true, amount: currentStructure.monthlyTuition },
            boarding: { ...prev.boarding, enabled: Boolean(currentStructure.boardingFee), amount: currentStructure.boardingFee || 0 },
            admission: { ...prev.admission, enabled: Boolean(currentStructure.admissionFee) && (!selectedStudent || isNewStudent(selectedStudent)), amount: currentStructure.admissionFee || 0 },
            book: { ...prev.book, enabled: Boolean(currentStructure.bookFee), amount: currentStructure.bookFee || 0 },
            session: { ...prev.session, enabled: !!selectedStudent && !isNewStudent(selectedStudent) && amountFor(currentStructure, 'session') > 0, amount: amountFor(currentStructure, 'session') },
          };
        case 'TUITION_ONLY':
          return {
            ...prev,
            tuition: { ...prev.tuition, enabled: true, amount: currentStructure.monthlyTuition },
            boarding: { ...prev.boarding, enabled: false },
            admission: { ...prev.admission, enabled: false },
            book: { ...prev.book, enabled: false },
            session: { ...prev.session, enabled: false },
          };
        case 'TUITION_AND_FOOD':
          return {
            ...prev,
            tuition: { ...prev.tuition, enabled: true, amount: currentStructure.monthlyTuition },
            boarding: { ...prev.boarding, enabled: true, amount: currentStructure.boardingFee || 2600 },
            admission: { ...prev.admission, enabled: false },
            book: { ...prev.book, enabled: false },
            session: { ...prev.session, enabled: false },
          };
        case 'ADMISSION_ONLY':
          return {
            ...prev,
            tuition: { ...prev.tuition, enabled: false },
            boarding: { ...prev.boarding, enabled: false },
            admission: { ...prev.admission, enabled: !selectedStudent || isNewStudent(selectedStudent), amount: currentStructure.admissionFee || 1500 },
            book: { ...prev.book, enabled: true, amount: currentStructure.bookFee || 800 },
            session: { ...prev.session, enabled: false },
          };
        default:
          return prev;
      }
    });
  };

  // Select a student from Dues Directory directly into Fee Collection
  const handleSelectStudentForPayment = (student: Student) => {
    setSelectedClass(student.classLevel);
    setSelectedStudentId(student.id);
    setActiveSubTab('collect');
    syncFeeItemsForStudent(student);
    showToast(isBn ? `${student.nameBn || student.name}-এর ফি গ্রহণের ফর্ম লোড হয়েছে` : `Loaded fee form for ${student.name}`);
  };

  // Copy Reminder SMS to clipboard — the ONE shared dues total
  // (finished months only) with its month count, so the message never
  // says ৳0 for a student who owes only old months.
  const handleCopyReminderSMS = (item: typeof studentFeeProfiles[0]) => {
    const s = item.student;
    const totalMonths = item.agedMonths;
    const msg = `সম্মানিত অভিভাবক, আপনার সন্তান ${s.nameBn || s.name} (শ্রেণি: ${s.classLevel})-এর ${totalMonths} মাসের ফি বাবদ মোট ৳${item.totalDue.toLocaleString('en-IN')} বকেয়া রয়েছে। মাদ্রাসার পরিচালনা ও উস্তাদদের বেতন নিয়মিত রাখতে দ্রুত ফি পরিশোধের অনুরোধ করা হচ্ছে। ধন্যবাদ।`;
    navigator.clipboard.writeText(msg);
    showToast(isBn ? 'তাগাদা মেসেজ ক্লিপবোর্ডে কপি হয়েছে!' : 'Reminder notice copied to clipboard!');
  };

  // WhatsApp reminder for a dues-directory row: the ONE shared dues total
  // (finished months only), so the message never says ৳0 for a
  // student who owes only old months.
  const duesWhatsappLink = (item: typeof studentFeeProfiles[0]) => {
    const s = item.student;
    const phone = String(s.guardianPhone || '').replace(/[^0-9]/g, '');
    if (!phone) return null;
    const intl = phone.startsWith('880') ? phone : '880' + phone.replace(/^0/, '');
    const totalMonths = item.agedMonths;
    const totalAmount = item.totalDue;
    if (totalMonths === 0) return null;
    const msg = `সম্মানিত অভিভাবক, আপনার সন্তান ${s.nameBn || s.name} (শ্রেণি: ${s.classLevel})-এর ${totalMonths} মাসের ফি বাবদ মোট ৳${totalAmount.toLocaleString('en-IN')} বকেয়া রয়েছে। অনুগ্রহ করে দ্রুত পরিশোধ করবেন। ধন্যবাদ।`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`;
  };

  // Copy guardian phones of every filtered defaulter (current or past months).
  const handleCopyAllDueNumbers = () => {
    const phones = filteredDueList
      .filter(item => item.dueThisMonth > 0 || (dueHistoryById.get(item.student.id)?.dueMonths || 0) > 0)
      .map(item => item.student.guardianPhone)
      .filter((p): p is string => !!p)
      .join(',');
    if (!phones) {
      showToast(isBn ? 'কপি করার মতো কোনো নম্বর পাওয়া যায়নি।' : 'No phone numbers found.');
      return;
    }
    navigator.clipboard.writeText(phones);
    showToast(isBn ? 'বকেয়া শিক্ষার্থীদের সকল নম্বর কপি হয়েছে!' : 'Copied all due students’ numbers!');
  };

  // Computed Totals for Form
  const computedTotal = useMemo(() => {
    let gross = 0;
    if (feeItems.tuition.enabled) gross += Number(feeItems.tuition.amount) || 0;
    if (feeItems.boarding.enabled) gross += Number(feeItems.boarding.amount) || 0;
    if (feeItems.admission.enabled) gross += Number(feeItems.admission.amount) || 0;
    if (feeItems.book.enabled) gross += Number(feeItems.book.amount) || 0;
    if (feeItems.session.enabled) gross += Number(feeItems.session.amount) || 0;
    if (feeItems.other.enabled) gross += Number(feeItems.other.amount) || 0;

    const discount = Number(feeItems.waiver) || 0;
    const net = Math.max(0, gross - discount);
    return { gross, discount, net };
  }, [feeItems]);

  // Form Submit — truthful receipt (25 Oct 2026): the "successfully
  // deposited" toast fires ONLY after the cloud confirmation — never a
  // false 'saved to cloud'. 7 Nov 2026 Job 3 (instant save, Job 1
  // salary template): the form used to block-await the cloud confirm
  // — getDoc of the full ~341 KB main_store + setDoc of the full
  // transactions array — so one click sat for 60-90s on a slow
  // connection, and a double-tap minted a second voucher. Now the
  // local voucher applies and the receipt opens AT ONCE (marked
  // local-only); the confirm runs in the BACKGROUND via the same
  // confirmFeeCloudSync (raw error text). On failure it queues the
  // payload, the ledger row shows the amber 'cloud-এ যায়নি' badge,
  // and the banner below offers Retry. The receipt flips to
  // cloud-confirmed live when the background confirm lands.
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) {
      showToast(isBn ? 'দয়া করে একজন ছাত্র নির্বাচন করুন!' : 'Please select a student!');
      return;
    }
    if (computedTotal.net <= 0) {
      showToast(isBn ? 'মোট ফি এর পরিমাণ ০ এর বেশি হতে হবে!' : 'Total fee must be greater than 0!');
      return;
    }

    // Double-create guard (synchronous — set BEFORE the local add, so a
    // double-tap in the same tick is refused too). Identical collection
    // while its confirm is in flight, or within 10s of the last submit.
    const fingerprint = [selectedStudentId, feeMonth, feeDate, computedTotal.net, paymentMethod, referenceNo.trim()].join('|');
    const now = Date.now();
    if (
      lastFeeSubmitRef.current?.fp === fingerprint &&
      (now - lastFeeSubmitRef.current.at < 10000 || feeConfirmPendingRef.current)
    ) {
      showToast(isBn ? 'এই ফি ইতিমধ্যে জমা দেওয়া হয়েছে — আবার চাপবেন না।' : 'This fee was already submitted — please do not submit it again.');
      return;
    }
    lastFeeSubmitRef.current = { fp: fingerprint, at: now };

    const nextVoucher = generateVoucherNo('INCOME', transactions);
    const breakdown: { name: string; nameBn: string; amount: number }[] = [];

    if (feeItems.tuition.enabled && feeItems.tuition.amount > 0) {
      breakdown.push({ name: 'Monthly Tuition', nameBn: 'মাসিক বেতন', amount: Number(feeItems.tuition.amount) });
    }
    if (feeItems.boarding.enabled && feeItems.boarding.amount > 0) {
      breakdown.push({ name: 'Boarding & Food Fee', nameBn: 'বোর্ডিং ও খাবার ফি', amount: Number(feeItems.boarding.amount) });
    }
    if (feeItems.admission.enabled && feeItems.admission.amount > 0) {
      breakdown.push({ name: 'Admission Fee', nameBn: 'ভর্তি ও সেশন চার্জ', amount: Number(feeItems.admission.amount) });
    }
    if (feeItems.book.enabled && feeItems.book.amount > 0) {
      breakdown.push({ name: 'Books & Stationery', nameBn: 'কিতাব ও পাঠাগার ফি', amount: Number(feeItems.book.amount) });
    }
    if (feeItems.session.enabled && feeItems.session.amount > 0) {
      breakdown.push({ name: 'Session Charge', nameBn: 'বার্ষিক সেশন ফি', amount: Number(feeItems.session.amount) });
    }
    if (feeItems.other.enabled && feeItems.other.amount > 0) {
      breakdown.push({ name: feeItems.other.label || 'Other', nameBn: feeItems.other.label || 'অন্যান্য', amount: Number(feeItems.other.amount) });
    }
    if (feeItems.waiver > 0) {
      breakdown.push({ name: 'Scholarship / Waiver', nameBn: 'বিশেষ ছাড় / এতিম বৃত্তি', amount: -Number(feeItems.waiver) });
    }

    const newTx: Omit<FinanceTransaction, 'id' | 'createdAt'> = {
      voucherNo: nextVoucher,
      type: 'INCOME',
      category: 'STUDENT_TUITION',
      categoryName: isBn ? 'ছাত্র ফি ও বেতন' : 'Student Fees',
      fundType: 'GENERAL',
      amount: computedTotal.net,
      date: feeDate,
      paymentMethod,
      referenceNo,
      studentId: selectedStudent?.id,
      studentCode: selectedStudent?.studentId,
      studentName: selectedStudent?.name,
      studentNameBn: selectedStudent?.nameBn,
      classLevel: selectedClass,
      feeMonth,
      feeBreakdown: breakdown,
      payerOrPayee: selectedStudent?.guardianName ? `${selectedStudent.guardianName} (অভিভাবক)` : (selectedStudent?.nameBn || selectedStudent?.name || ''),
      contactNo: selectedStudent?.guardianPhone || '',
      description: notes || `${feeMonth} মাসের ফি পরিশোধ`,
      collectedBy,
    };

    // Local mutation first — the voucher exists and the receipt opens
    // at once. The cloud confirm below never blocks this path.
    const created = onAddTransaction(newTx);
    setFeePendingTx(created);
    setFeeConfirmError(null);
    feeConfirmPendingRef.current = true;
    onReceiptCloudStatus?.(false);
    showToast(isBn ? `রসিদ নং ${nextVoucher} এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…` : `Receipt ${nextVoucher} saved on this device — syncing to cloud…`);
    onShowReceipt(created);

    const failureMsg = isBn
      ? feeCloudFailureMessage(nextVoucher)
      : `Receipt ${nextVoucher} saved on this device only — not yet in the cloud. Please retry.`;
    if (!onConfirmFeeCloudSync) {
      feeConfirmPendingRef.current = false;
      setFeePendingTx(null);
      return;
    }

    // Background confirm — fire and forget from the UI's point of view.
    // On failure confirmFeeCloudSync queues the payload (via
    // confirmUpsertFailure), so the ledger badge appears and the
    // Diagnostics queue can retry it.
    void onConfirmFeeCloudSync([created, ...transactions], failureMsg).then((confirmResult) => {
      feeConfirmPendingRef.current = false;
      if (!confirmResult.success) {
        setFeeConfirmError(confirmErrorMessage(confirmResult));
        return;
      }
      setFeePendingTx(null);
      setFeeConfirmError(null);
      onReceiptCloudStatus?.(true);
      showToast(isBn ? `রসিদ নং ${nextVoucher} সফলভাবে জমা হয়েছে!` : `Receipt ${nextVoucher} created!`);
    }).catch((err) => {
      feeConfirmPendingRef.current = false;
      console.error('Background fee cloud confirm failed:', err);
      setFeeConfirmError(isBn
        ? `ফি cloud-এ যায়নি (${err instanceof Error ? err.message : 'অজানা ত্রুটি'}) — আবার চেষ্টা করুন।`
        : `Fee did not reach cloud (${err instanceof Error ? err.message : 'unknown error'}) — please retry.`);
    });
  };

  return (
    <div className="space-y-5">

      {/* Flow 3: pending TrxID claims — guardians paid by bKash/Nagad
          and submitted the TrxID. The office matches the TrxID and
          confirms (receipt auto-created, dues reduce) or cancels a
          wrong one. Shown only when claims exist. */}
      {pendingTrx.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Clock className="w-4 h-4" />
            {isBn ? `TrxID যাচাই অপেক্ষমাণ (${formatBanglaNumber(pendingTrx.length)})` : `TrxID pending verification (${pendingTrx.length})`}
          </h3>
          <p className="text-xs text-amber-800 dark:text-amber-300">
            {isBn ? 'অভিভাবক বিকাশ/নগদে টাকা পাঠিয়ে TrxID জমা দিয়েছেন। TrxID মিলিয়ে "নিশ্চিত করুন" চাপুন — রসিদ তৈরি হবে, বকেয়া কমবে। ভুল TrxID হলে "বাতিল" করুন।' : 'Guardians paid by bKash/Nagad and submitted the TrxID. Match the TrxID and confirm — a receipt is created and dues reduce. Cancel a wrong TrxID.'}
          </p>
          <div className="space-y-2">
            {pendingTrx.map(sub => {
              const duesInfo = duesInfoByStudent.get(sub.studentId);
              return (
              <div key={sub.id} className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200/70 dark:border-amber-500/20 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                    {sub.studentNameBn || sub.studentName} • {sub.classLevel}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {sub.method === 'BKASH' ? 'বিকাশ' : 'নগদ'} • TrxID: <span className="font-mono font-bold">{sub.referenceNo}</span>
                  </span>
                  {duesInfo && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {isBn ? `বকেয়া: ৳${formatBanglaNumber(duesInfo.totalDue)} (${formatBanglaNumber(duesInfo.agedMonths)} মাস)` : `Due: ৳${duesInfo.totalDue.toLocaleString('en-IN')} (${duesInfo.agedMonths} months)`}
                    </span>
                  )}
                </div>
                <span className="font-black text-slate-900 dark:text-white font-mono text-sm shrink-0">
                  ৳{isBn ? formatBanglaNumber(sub.amount) : sub.amount.toLocaleString('en-IN')}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={defaultFeeMonthFor(sub)}
                    onChange={(e) => setConfirmFeeMonth(prev => ({ ...prev, [sub.id]: e.target.value }))}
                    className="px-2 py-2 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg text-xs font-bold"
                    aria-label={isBn ? 'কোন মাসের ফি' : 'Fee month'}
                  >
                    {feeMonthOptionsFor(sub.studentId).map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleConfirmTrx(sub)}
                    className="px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {isBn ? 'নিশ্চিত করুন' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCancelTrx(sub)}
                    className="px-3 py-2 rounded-lg bg-white dark:bg-white/5 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}
      
      {/* ========================================================================= */}
      {/* 🚀 HIGH-IMPACT METRIC HERO: INFLOW, DUES & TEACHER SALARY COVERAGE */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        
        {/* 1. Collected Fees */}
        <div className="bg-emerald-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col justify-between border border-emerald-700/60 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-200 uppercase tracking-wider flex items-center gap-1.5">
              <ArrowDownLeft className="w-4 h-4 text-emerald-300" />
              {isBn ? 'ছাত্র ফি থেকে মোট আদায়' : 'Collected Fees'}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              {aggregateMetrics.collectionRate}% {isBn ? 'আদায়' : 'Paid'}
            </span>
          </div>

          <div className="my-2.5">
            <div className="text-3xl sm:text-4xl font-black text-white flex items-baseline gap-1 font-mono">
              <span className="text-emerald-300 font-sans">৳</span>
              <span>{isBn ? formatBanglaNumber(aggregateMetrics.totalCollectedFees) : aggregateMetrics.totalCollectedFees.toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-emerald-200/90 mt-0.5 flex items-center gap-1">
              <span>{isBn ? 'পরিশোধ করেছে:' : 'Paid:'}</span>
              <strong className="text-white">{isBn ? formatBanglaNumber(aggregateMetrics.totalPaidStudentsCount) : aggregateMetrics.totalPaidStudentsCount}</strong>
              <span>/ {isBn ? formatBanglaNumber(aggregateMetrics.activeStudentCount) : aggregateMetrics.activeStudentCount} {isBn ? 'জন ছাত্র' : 'students'}</span>
            </p>
          </div>

          <div className="w-full bg-emerald-950/60 rounded-full h-1.5 overflow-hidden">
            <div 
              className="bg-emerald-300 h-full rounded-full transition-all duration-500" 
              style={{ width: `${Math.min(100, aggregateMetrics.collectionRate)}%` }}
            />
          </div>
        </div>

        {/* 2. Remaining Dues */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              {isBn ? 'মোট বকেয়া / আসা বাকি' : 'Total Pending Dues'}
            </span>
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded-md border border-rose-200/60">
              {isBn ? `${formatBanglaNumber(aggregateMetrics.totalDueStudentsCount)} জনের বাকি` : `${aggregateMetrics.totalDueStudentsCount} Due`}
            </span>
          </div>

          <div className="my-2">
            <div className="text-3xl sm:text-4xl font-black text-rose-600 dark:text-rose-400 flex items-baseline gap-1 font-mono">
              <span className="text-slate-700 dark:text-slate-200 font-sans">৳</span>
              <span>{isBn ? formatBanglaNumber(aggregateMetrics.totalDueFees) : aggregateMetrics.totalDueFees.toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn ? 'প্রদেয় মোট বাজেট:' : 'Total Expected:'} <strong className="text-slate-800 dark:text-slate-100 font-mono">৳{isBn ? formatBanglaNumber(aggregateMetrics.totalExpectedFees) : aggregateMetrics.totalExpectedFees.toLocaleString('en-IN')}</strong>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn ? `চলতি মাসের ফি ৳${formatBanglaNumber(aggregateMetrics.currentMonthDueFees)} (এই মাস শেষে বকেয়া হবে)` : `This month's fee ৳${aggregateMetrics.currentMonthDueFees.toLocaleString('en-IN')} (becomes due when the month ends)`}
            </p>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">{isBn ? 'ক্রনিক বকেয়াদার:' : 'Chronic Defaulters:'} <strong className="text-rose-600 dark:text-rose-400">{isBn ? formatBanglaNumber(aggregateMetrics.chronicDefaulterCount) : aggregateMetrics.chronicDefaulterCount}</strong></span>
            <button 
              onClick={() => { setActiveSubTab('dues'); setDueBehaviorFilter('CHRONIC'); }}
              className="text-[var(--color-brand)] dark:text-teal-300 hover:text-[var(--color-brand)] font-bold text-[11px] flex items-center gap-0.5"
            >
              <span>{isBn ? 'তালিকা দেখুন' : 'View List'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 3. Teacher Salary Bridge & Runway Meter */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 flex flex-col justify-between border border-slate-200/80 dark:border-slate-700/80 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--color-brand)] dark:text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
              {isBn ? 'উস্তাদ বেতন কভারেজ' : 'Teacher Salary Bridge'}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              salaryBridgeMetrics.coverageRatio === null
                ? 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-500/20 dark:text-slate-300 dark:border-slate-500/30'
                : salaryBridgeMetrics.coverageRatio >= 100
                  ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 border border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300'
            }`}>
              {salaryBridgeMetrics.coverageRatio === null ? '—' : `${salaryBridgeMetrics.coverageRatio}% ${isBn ? 'সুরক্ষিত' : 'Covered'}`}
            </span>
          </div>

          <div className="my-2.5">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-baseline gap-1">
              <span className="text-amber-600 dark:text-amber-400">{salaryBridgeMetrics.coverageRatio === null ? '—' : salaryBridgeMetrics.coverageRatio >= 100 ? '✅' : '⏳'}</span>
              <span className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">{salaryBridgeMetrics.readinessTitleBn}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {salaryBridgeMetrics.salaryGap === null
                ? (isBn ? 'বেতন নির্ধারণ নেই — এই/গত মাসে বেতনের রেকর্ড নেই।' : 'No salary set — no salary record for this or last month.')
                : salaryBridgeMetrics.salaryGap > 0 
                  ? (isBn ? `বেতন ছাড়তে আরও প্রয়োজন ৳${formatBanglaNumber(salaryBridgeMetrics.salaryGap)}` : `Need ৳${salaryBridgeMetrics.salaryGap.toLocaleString('en-IN')} more for salary`)
                  : (isBn ? `উদ্বৃত্ত তহবিল সংরক্ষিত আছে ৳${formatBanglaNumber(salaryBridgeMetrics.salarySurplus)}` : `Surplus ৳${salaryBridgeMetrics.salarySurplus.toLocaleString('en-IN')}`)}
            </p>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span>{isBn ? 'মাসিক বেতন বাজেট:' : 'Salary Obligation:'} <strong className="text-amber-600 dark:text-amber-300 font-mono">{salaryBridgeMetrics.monthlySalaryObligation === null ? '—' : `৳${isBn ? formatBanglaNumber(salaryBridgeMetrics.monthlySalaryObligation) : salaryBridgeMetrics.monthlySalaryObligation.toLocaleString('en-IN')}`}</strong></span>
            <button
              onClick={() => setActiveSubTab('salary-bridge')}
              className="text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300 font-bold flex items-center gap-0.5"
            >
              <span>{isBn ? 'বিশ্লেষণ' : 'Analyze'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 4. Payment Characteristics Ratio */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              {isBn ? 'পেমেন্ট প্যাটার্ন ও আচরণ' : 'Payment Behavior'}
            </span>
            <span className="text-[11px] font-bold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 px-2 py-0.5 rounded-md">
              {isBn ? 'প্রোফাইলিং' : 'Profiling'}
            </span>
          </div>

          <div className="my-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {isBn ? 'নিয়মিত ও সময়মতো:' : 'Regular Payers:'}
              </span>
              <span className="font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {isBn ? formatBanglaNumber(aggregateMetrics.totalPaidStudentsCount) : aggregateMetrics.totalPaidStudentsCount} {isBn ? 'জন' : ''}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                {isBn ? 'বকেয়াদার / অনিয়মিত:' : 'Defaulters:'}
              </span>
              <span className="font-bold font-mono text-rose-700 dark:text-rose-400">
                {isBn ? formatBanglaNumber(aggregateMetrics.totalDueStudentsCount) : aggregateMetrics.totalDueStudentsCount} {isBn ? 'জন' : ''}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{isBn ? 'তাগাদা নোটিশ পাঠাতে:' : 'For auto notices:'}</span>
            <button 
              onClick={() => setActiveSubTab('dues')} 
              className="text-[var(--color-brand)] dark:text-teal-300 hover:text-[var(--color-brand)] font-bold text-[11px] flex items-center gap-0.5"
            >
              <span>{isBn ? 'বকেয়া ডিরেক্টরি' : 'Due Directory'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 🧭 SUB-NAVIGATION TABS */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setActiveSubTab('collect')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeSubTab === 'collect'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            <Receipt className={`w-4 h-4 ${activeSubTab === 'collect' ? 'text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>{isBn ? 'ফি গ্রহণ' : 'Collect Fee'}</span>
          </button>

          <button
            onClick={() => setActiveSubTab('dues')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeSubTab === 'dues'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            <Users className={`w-4 h-4 ${activeSubTab === 'dues' ? 'text-rose-400' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>{isBn ? 'বকেয়া' : 'Dues'}</span>
            {aggregateMetrics.totalDueStudentsCount > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                activeSubTab === 'dues' ? 'bg-rose-500 text-white' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-400'
              }`}>
                {isBn ? formatBanglaNumber(aggregateMetrics.totalDueStudentsCount) : aggregateMetrics.totalDueStudentsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveSubTab('salary-bridge')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeSubTab === 'salary-bridge'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            <Scale className={`w-4 h-4 ${activeSubTab === 'salary-bridge' ? 'text-amber-400' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>{isBn ? 'বেতন ব্রিজ' : 'Salary Bridge'}</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
              {salaryBridgeMetrics.coverageRatio === null ? '—' : `${salaryBridgeMetrics.coverageRatio}%`}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('class-breakdown')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeSubTab === 'class-breakdown'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            <TrendingUp className={`w-4 h-4 ${activeSubTab === 'class-breakdown' ? 'text-teal-300' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>{isBn ? 'জামাতভিত্তিক' : 'By Class'}</span>
          </button>

          <button
            onClick={() => setActiveSubTab('history')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeSubTab === 'history'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100/80'
            }`}
          >
            <Clock className={`w-4 h-4 ${activeSubTab === 'history' ? 'text-teal-300' : 'text-slate-500 dark:text-slate-400'}`} />
            <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 📌 TAB 1: QUICK FEE COLLECTION WIZARD */}
      {/* ========================================================================= */}
      {activeSubTab === 'collect' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Form (8 Cols) */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {isBn ? 'ছাত্র ফি গ্রহণ ও তাৎক্ষণিক মানি রসিদ' : 'Student Fee Collection Wizard'}
                  </h2>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => applyPreset('TUITION_ONLY')}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:text-emerald-700"
                >
                  {isBn ? 'শুধু মাসিক বেতন' : 'Tuition Only'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('TUITION_AND_FOOD')}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:text-emerald-700"
                >
                  {isBn ? 'বেতন + খাবার' : 'Tuition + Food'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('ADMISSION_ONLY')}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:text-emerald-700"
                >
                  {isBn ? 'ভর্তি ও সেশন' : 'Admission'}
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Class & Student Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {isBn ? 'শ্রেণি / জামাত নির্বাচন করুন *' : 'Select Class / Jamat *'}
                  </label>
                  <select
                    value={selectedClass}
                    onChange={(e) => handleClassChange(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    {classes.map(c => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {isBn ? 'শিক্ষার্থী নির্বাচন করুন *' : 'Select Student *'}
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => {
                      setSelectedStudentId(e.target.value);
                      const picked = activeStudents.find(s => s.id === e.target.value);
                      if (picked) syncFeeItemsForStudent(picked);
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="">{isBn ? '-- ছাত্র নির্বাচন করুন --' : '-- Select Student --'}</option>
                    {classStudents.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.studentId ? `[${s.studentId}] ` : ''}{s.nameBn || s.name} {getStudentRoll(s) ? `(রোল: ${getStudentRoll(s)})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Student Quick Card if selected */}
              {selectedStudent && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                      {selectedStudent.name?.charAt(0) || 'S'}
                    </div>
                    <div>
                      <div className="font-bold text-emerald-950 dark:text-emerald-200">
                        {selectedStudent.nameBn || selectedStudent.name}
                      </div>
                      <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                        আইডি: {selectedStudent.studentId || 'N/A'} • অভিভাবক: {selectedStudent.guardianName || 'N/A'} ({selectedStudent.guardianPhone || 'N/A'})
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 font-mono">
                      মাসিক প্রদেয়: ৳{isBn ? formatBanglaNumber(currentStructure.monthlyTuition + (currentStructure.boardingFee || 0)) : (currentStructure.monthlyTuition + (currentStructure.boardingFee || 0)).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )}

              {/* Date, Month & Payment Method */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isBn ? 'বেতনের মাস *' : 'Fee Month *'}
                  </label>
                  <input
                    type="month"
                    value={feeMonth}
                    onChange={(e) => setFeeMonth(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isBn ? 'আদায়ের তারিখ *' : 'Payment Date *'}
                  </label>
                  <input
                    type="date"
                    value={feeDate}
                    onChange={(e) => setFeeDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    {isBn ? 'পরিশোধের মাধ্যম *' : 'Payment Method *'}
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                    className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="CASH">{isBn ? 'নগদ ক্যাশ (Cash)' : 'Cash'}</option>
                    <option value="BKASH">{isBn ? 'বিকাশ (bKash)' : 'bKash'}</option>
                    <option value="NAGAD">{isBn ? 'নগদ (Nagad)' : 'Nagad'}</option>
                    <option value="ROCKET">{isBn ? 'রকেট (Rocket)' : 'Rocket'}</option>
                    <option value="BANK_TRANSFER">{isBn ? 'ব্যাংক ট্রান্সফার / চেক' : 'Bank Transfer'}</option>
                  </select>
                </div>
              </div>

              {/* Fee Heads Selection Grid */}
              <div className="pt-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                  {isBn ? 'আদায়কৃত ফি এর খাতসমূহ নির্বাচন করুন:' : 'Select Fee Heads:'}
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Monthly Tuition */}
                  <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                    feeItems.tuition.enabled ? 'bg-emerald-50/60 border-emerald-300 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 opacity-60'
                  }`}>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 select-none">
                      <input
                        type="checkbox"
                        checked={feeItems.tuition.enabled}
                        onChange={(e) => setFeeItems(p => ({ ...p, tuition: { ...p.tuition, enabled: e.target.checked } }))}
                        className="rounded text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                      />
                      <span>{isBn ? 'মাসিক বেতন (Tuition)' : 'Monthly Tuition'}</span>
                    </label>
                    <input
                      type="number"
                      disabled={!feeItems.tuition.enabled}
                      value={feeItems.tuition.amount}
                      onChange={(e) => setFeeItems(p => ({ ...p, tuition: { ...p.tuition, amount: Number(e.target.value) } }))}
                      className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1 text-xs text-right font-mono font-bold"
                    />
                  </div>

                  {/* Boarding / Food */}
                  <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                    feeItems.boarding.enabled ? 'bg-emerald-50/60 border-emerald-300 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 opacity-60'
                  }`}>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 select-none">
                      <input
                        type="checkbox"
                        checked={feeItems.boarding.enabled}
                        onChange={(e) => setFeeItems(p => ({ ...p, boarding: { ...p.boarding, enabled: e.target.checked } }))}
                        className="rounded text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                      />
                      <span>{isBn ? 'খাবার ও বোর্ডিং ফি' : 'Boarding / Food'}</span>
                    </label>
                    <input
                      type="number"
                      disabled={!feeItems.boarding.enabled}
                      value={feeItems.boarding.amount}
                      onChange={(e) => setFeeItems(p => ({ ...p, boarding: { ...p.boarding, amount: Number(e.target.value) } }))}
                      className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1 text-xs text-right font-mono font-bold"
                    />
                  </div>

                  {/* Exam fee is NOT collected here (2 Nov 2026): a
                      scheduled exam's fee is collected only by its class
                      teacher from the teacher mobile view. */}
                  <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-500/5 text-[11px] leading-relaxed text-emerald-900 dark:text-emerald-200 font-semibold">
                    {isBn ? 'পরীক্ষার ফি এখানে নেওয়া হয় না — নির্ধারিত পরীক্ষার ফি শ্রেণি শিক্ষক মোবাইল থেকে আদায় করেন।' : 'Exam fee is not collected here — a scheduled exam\u2019s fee is collected by its class teacher from the teacher mobile view.'}
                  </div>

                  {/* Admission Fee */}
                  <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                    feeItems.admission.enabled ? 'bg-emerald-50/60 border-emerald-300 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 opacity-60'
                  }`}>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100 select-none">
                      <input
                        type="checkbox"
                        checked={feeItems.admission.enabled}
                        onChange={(e) => setFeeItems(p => ({ ...p, admission: { ...p.admission, enabled: e.target.checked } }))}
                        className="rounded text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                      />
                      <span>{isBn ? 'ভর্তি ফি / সেশন চার্জ' : 'Admission Fee'}</span>
                    </label>
                    <input
                      type="number"
                      disabled={!feeItems.admission.enabled}
                      value={feeItems.admission.amount}
                      onChange={(e) => setFeeItems(p => ({ ...p, admission: { ...p.admission, amount: Number(e.target.value) } }))}
                      className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-1 text-xs text-right font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Special Waiver / Discount */}
              <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <Percent className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span className="font-bold text-amber-900 dark:text-amber-200">
                    {isBn ? 'বিশেষ ছাড় / এতিম বৃত্তি / ওয়েভার (টাকা):' : 'Scholarship / Waiver Discount (৳):'}
                  </span>
                </div>
                <input
                  type="number"
                  placeholder="0"
                  value={feeItems.waiver || ''}
                  onChange={(e) => setFeeItems(p => ({ ...p, waiver: Number(e.target.value) || 0 }))}
                  className="w-28 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1 text-xs text-right font-mono font-bold text-amber-950 dark:text-amber-200"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-3">
                <Button
                  type="submit"
                  size="lg"
                  variant="primary"
                  className="w-full font-bold text-sm py-3"
                >
                  <Printer className="w-4 h-4 mr-2" />
                  <span>{isBn ? `ফি জমা করুন ও রসিদ তৈরি করুন (মোট: ৳${formatBanglaNumber(computedTotal.net)})` : `Collect Fee & Print Receipt (৳${computedTotal.net.toLocaleString('en-IN')})`}</span>
                </Button>
              </div>

              {/* Job 3 (optimistic save): the background cloud confirm failed
                  — voucher stays local (badged in the ledger), retry
                  re-confirms the same voucher (never a second one). */}
              {feeConfirmError && (
                <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl p-3 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">{feeConfirmError}</span>
                  <button
                    type="button"
                    onClick={handleRetryFeeConfirm}
                    disabled={isRetrying}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    {isRetrying ? (isBn ? 'চেষ্টা চলছে…' : 'Retrying…') : (isBn ? 'আবার চেষ্টা করুন' : 'Retry')}
                  </button>
                </div>
              )}
            </form>
          </div>

          {/* Right Summary Panel (4 Cols) */}
          <div className="lg:col-span-4 space-y-4">
            {/* Live Amount Box */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                  {isBn ? 'মোট আদায়ের হিসাব' : 'Fee Calculation'}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {feeMonth}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>{isBn ? 'মোট ফি (Gross):' : 'Gross Total:'}</span>
                  <span className="font-mono font-bold">৳ {isBn ? formatBanglaNumber(computedTotal.gross) : computedTotal.gross.toLocaleString('en-IN')}</span>
                </div>
                {computedTotal.discount > 0 && (
                  <div className="flex justify-between text-amber-600 dark:text-amber-400">
                    <span>{isBn ? 'বিশেষ ছাড় (Waiver):' : 'Waiver Discount:'}</span>
                    <span className="font-mono font-bold">- ৳ {isBn ? formatBanglaNumber(computedTotal.discount) : computedTotal.discount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{isBn ? 'মোট প্রদেয় (Net):' : 'Net Total:'}</span>
                  <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    ৳ {isBn ? formatBanglaNumber(computedTotal.net) : computedTotal.net.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1">
                  কথায়: {amountToBengaliWords(computedTotal.net)}
                </div>
              </div>
            </div>

            {/* Quick Link to Dues */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  {isBn ? 'বকেয়াদার ছাত্র তালিকা' : 'Pending Defaulters'}
                </span>
                <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded">
                  {aggregateMetrics.totalDueStudentsCount} {isBn ? 'জন' : ''}
                </span>
              </div>

              <Button
                onClick={() => setActiveSubTab('dues')}
                size="sm"
                variant="secondary"
                className="w-full text-xs font-bold"
              >
                <span>{isBn ? 'বকেয়া তালিকা ওপেন করুন' : 'Open Dues Directory'}</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 📌 TAB 2: STUDENT DUES & BEHAVIORAL DIRECTORY */}
      {/* ========================================================================= */}
      {activeSubTab === 'dues' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
          
          {/* Header & Controls */}
          <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <span>{isBn ? 'ছাত্র বকেয়া খতিয়ান ও পেমেন্ট আচরণ ডিরেক্টরি' : 'Student Dues & Behavioral Directory'}</span>
              </h2>
            </div>

            {/* Print & PDF Dues Sheet */}
            <div className="flex items-center gap-2">
              <Button
                onClick={handleCopyAllDueNumbers}
                size="sm"
                variant="secondary"
                className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-xs font-bold"
              >
                <Copy className="w-3.5 h-3.5 mr-1.5" />
                <span>{isBn ? 'সব নম্বর কপি' : 'Copy All Numbers'}</span>
              </Button>
              <Button
                onClick={() => setIsDuesPrintOpen(true)}
                size="sm"
                variant="secondary"
                className="bg-[var(--color-brand-light)] dark:bg-teal-950/50 text-[var(--color-brand)] dark:text-teal-300 border-[var(--color-brand-ring)] dark:border-teal-800 hover:bg-[var(--color-brand-light)] text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                <span>{isBn ? 'পিডিএফ ডাউনলোড' : 'Download PDF'}</span>
              </Button>
              <Button
                onClick={() => setIsDuesPrintOpen(true)}
                size="sm"
                variant="primary"
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                <span>{isBn ? 'বকেয়া শিট প্রিন্ট' : 'Print Due Sheet'}</span>
              </Button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-12 gap-3">
            {/* Search */}
            <div className="lg:col-span-8 relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dueSearchQuery}
                onChange={(e) => setDueSearchQuery(e.target.value)}
                placeholder={isBn ? 'ছাত্রের নাম, রোল, আইডি বা মোবাইল নম্বর খুঁজুন...' : 'Search name, roll, phone...'}
                className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-medium focus:ring-2 focus:ring-[var(--color-brand-ring)] focus:outline-none"
              />
            </div>

            {/* Class Filter */}
            <div className="lg:col-span-4">
              <select
                value={dueClassFilter}
                onChange={(e) => setDueClassFilter(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-slate-100 font-semibold focus:ring-2 focus:ring-[var(--color-brand-ring)] focus:outline-none"
              >
                <option value="ALL">{isBn ? 'সকল শ্রেণি / জামাত' : 'All Classes'}</option>
                {classes.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

          </div>

          {/* Behavior Filter — segmented (same values as the old select) */}
          <SegmentedControl
            value={dueBehaviorFilter}
            onChange={setDueBehaviorFilter}
            ariaLabel={isBn ? 'বকেয়া আচরণ ফিল্টার' : 'Dues behavior filter'}
            options={[
              { id: 'ALL', label: isBn ? 'সকল' : 'All' },
              { id: 'DUE_ONLY', label: isBn ? 'বকেয়া আছে' : 'Due Only' },
              { id: 'CHRONIC', label: isBn ? 'ক্রনিক বকেয়া' : 'Chronic' },
              { id: 'REGULAR', label: isBn ? 'নিয়মিত' : 'Regular' },
            ]}
          />

          {/* Dues Table */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">শিক্ষার্থীর নাম ও জামাত</th>
                  <th className="py-3 px-3 text-center">আইডি / রোল</th>
                  <th className="py-3 px-3 text-center">পেমেন্ট প্যাটার্ন</th>
                  <th className="py-3 px-3 text-right">মাসিক ফি</th>
                  <th className="py-3 px-3 text-right">পরিশোধিত</th>
                  <th className="py-3 px-3 text-right">মোট বকেয়া</th>
                  <th className="py-3 px-3 text-center">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDueList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      {isBn ? 'কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি।' : 'No students matching filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredDueList.map(item => {
                    const s = item.student;
                    // Shared total: a student owing only old months still has dues.
                    // Batch F (30 Nov 2026): "has due" also covers this month's
                    // fee — aged-only ৳0 read as "Paid ✅" while the behavior
                    // badge said Chronic (never paid + owes this month).
                    const hasDue = item.totalDue > 0 || item.dueThisMonth > 0;
                    const dueShown = item.totalDue;
                    // Finished months only — the current month is not dues yet.
                    const dueMonthCount = item.agedMonths;
                    const hist = dueHistoryById.get(s.id);
                    const waLink = duesWhatsappLink(item);
                    return (
                      <React.Fragment key={s.id}>
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">{s.nameBn || s.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                            <span>শ্রেণি: {s.classLevel}</span>
                            {s.guardianPhone && (
                              <span className="font-mono text-slate-400 dark:text-slate-500">📞 {s.guardianPhone}</span>
                            )}
                          </div>
                          {hist && hist.months.some(c => c.status === 'unpaid' || c.status === 'partial') && (
                            <div className="flex flex-wrap gap-1 mt-1.5" aria-label={isBn ? 'বকেয়া মাস' : 'Due months'}>
                              {hist.months.filter(c => c.status === 'unpaid' || c.status === 'partial').map(c => (
                                <span key={c.month} className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">{dueMonthChipLabel(c.month)}</span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-200">
                          {s.studentId || getStudentRoll(s) || '---'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${item.behaviorColor}`}>
                            <span>{item.behaviorBadge}</span>
                            <span>{isBn ? item.behaviorLabelBn : item.behaviorLabelEn}</span>
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="inline-block rounded-lg bg-[var(--color-brand-light)] px-2 py-1 font-mono text-sm font-black text-[var(--color-brand)]">
                            ৳{isBn ? formatBanglaNumber(item.monthlyExpected) : item.monthlyExpected.toLocaleString('en-IN')}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          ৳{isBn ? formatBanglaNumber(item.paidThisMonth) : item.paidThisMonth.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-black">
                          {hasDue ? (
                            <span className="inline-block text-right">
                              <span className="text-base text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
                                ৳{isBn ? formatBanglaNumber(dueShown) : dueShown.toLocaleString('en-IN')}
                              </span>
                              <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                                {item.totalDue > 0
                                  ? (isBn ? `${formatBanglaNumber(dueMonthCount)} মাসের বকেয়া` : `${dueMonthCount}-month due`)
                                  : (isBn ? 'শেষ হওয়া মাসের বকেয়া নেই' : 'No finished-month due')}
                                {item.dueThisMonth > 0 && (isBn ? ` + চলতি মাস ৳${formatBanglaNumber(item.dueThisMonth)}` : ` + current month ৳${item.dueThisMonth.toLocaleString('en-IN')}`)}
                              </span>
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              {isBn ? 'পরিশোধিত ✅' : 'Paid ✅'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {hasDue && (
                              <>
                                <button
                                  onClick={() => handleSelectStudentForPayment(s)}
                                  className="px-2 py-1 bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] text-white rounded-lg text-[11px] font-bold transition-colors"
                                  title={isBn ? 'ফি গ্রহণ করুন' : 'Collect Fee'}
                                >
                                  {isBn ? 'ফি গ্রহণ' : 'Collect'}
                                </button>
                                <button
                                  onClick={() => handleCopyReminderSMS(item)}
                                  className="p-1 text-slate-600 dark:text-slate-300 hover:text-[var(--color-brand)] hover:bg-[var(--color-brand-light)] rounded-lg transition-colors"
                                  title={isBn ? 'তাগাদা এসএমএস টেক্সট কপি করুন' : 'Copy Reminder SMS'}
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {s.guardianPhone && (
                              <a
                                href={`tel:${s.guardianPhone}`}
                                title={isBn ? 'অভিভাবককে কল করুন' : 'Call guardian'}
                                aria-label={isBn ? 'অভিভাবককে কল করুন' : 'Call guardian'}
                                className="p-1 text-slate-600 dark:text-slate-300 hover:text-[var(--color-brand)] hover:bg-[var(--color-brand-light)] rounded-lg transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {waLink && (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                title={isBn ? 'WhatsApp-এ তাগাদা পাঠান' : 'Send reminder on WhatsApp'}
                                className="p-1 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setExpandedDueId(expandedDueId === s.id ? null : s.id)}
                              title={isBn ? 'মাসভিত্তিক ফি চিত্র দেখুন' : 'View month-wise fee history'}
                              className="p-1 text-slate-600 dark:text-slate-300 hover:text-[var(--color-brand)] hover:bg-[var(--color-brand-light)] rounded-lg transition-colors"
                            >
                              {expandedDueId === s.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expandedDueId === s.id && hist && (
                        <tr>
                          <td colSpan={7} className="bg-slate-50/60 dark:bg-slate-800/30 px-3 py-3">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                  {isBn ? `গত ১২ সমাপ্ত মাস (${monthFull(hist.from)} ${formatBanglaNumber(Number(hist.from.split('-')[0]))} – ${monthFull(hist.to)} ${formatBanglaNumber(Number(hist.to.split('-')[0]))})` : `Last 12 finished months (${monthFull(hist.from)} ${hist.from.split('-')[0]} – ${monthFull(hist.to)} ${hist.to.split('-')[0]})`}
                                  {hist.dueMonths > 0
                                    ? (isBn ? ` · ${formatBanglaNumber(hist.dueMonths)} মাস বকেয়া · ৳${formatBanglaNumber(hist.dueAmount)}` : ` · ${hist.dueMonths} months due · ৳${hist.dueAmount.toLocaleString('en-IN')}`)
                                    : (isBn ? ' · সব মাস পরিশোধিত' : ' · All months paid')}
                                  {item.dueThisMonth > 0 && (isBn ? ` + চলতি মাস ৳${formatBanglaNumber(item.dueThisMonth)}` : ` + current month ৳${item.dueThisMonth.toLocaleString('en-IN')}`)}
                                </span>
                                {waLink && (
                                  <a
                                    href={waLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition-colors"
                                  >
                                    {isBn ? 'WhatsApp-এ তাগাদা' : 'WhatsApp reminder'}
                                  </a>
                                )}
                              </div>
                              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                                {hist.months.map(cell => (
                                  <div
                                    key={cell.month}
                                    title={`${monthFull(cell.month)} ${cell.month.split('-')[0]}: ${cell.status === 'paid' ? (isBn ? 'পরিশোধিত' : 'Paid') : cell.status === 'partial' ? (isBn ? `আংশিক ৳${formatBanglaNumber(cell.paid)}` : `Partial ৳${cell.paid.toLocaleString('en-IN')}`) : cell.status === 'unpaid' ? (isBn ? 'বাকি' : 'Due') : (isBn ? 'হিসাবের শুরুর আগের মাস' : 'Before the counted start')}`}
                                    className={`rounded-lg border px-1 py-1.5 text-center ${
                                      cell.status === 'paid'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                                        : cell.status === 'partial'
                                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                                        : cell.status === 'unpaid'
                                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400'
                                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold leading-tight">{monthShort(cell.month)}</div>
                                    <div className="text-[10px] leading-tight mt-0.5">
                                      {cell.status === 'paid' ? (isBn ? 'দেওয়া' : 'Paid') : cell.status === 'partial' ? (isBn ? `৳${formatBanglaNumber(cell.paid)}` : `৳${cell.paid.toLocaleString('en-IN')}`) : cell.status === 'unpaid' ? (isBn ? 'বাকি' : 'Due') : '—'}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {isBn ? 'সবুজ = পরিশোধিত · হলুদ = আংশিক · লাল = বাকি · ধূসর = হিসাবের শুরুর আগের মাস' : 'Green = paid · Amber = partial · Red = due · Grey = before the counted start'}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 📌 TAB 3: TEACHER SALARY BRIDGE & LIQUIDITY RUNWAY */}
      {/* ========================================================================= */}
      {activeSubTab === 'salary-bridge' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {isBn ? 'ছাত্র ফি বনাম উস্তাদ বেতন কভারেজ ইঞ্জিন (Salary Bridge)' : 'Student Fee ➔ Teacher Salary Bridge'}
                  </h2>
                </div>
              </div>

              {onNavigateTab && (
                <Button
                  onClick={() => onNavigateTab('salary')}
                  size="sm"
                  variant="primary"
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                >
                  <Briefcase className="w-3.5 h-3.5 mr-1.5" />
                  <span>{isBn ? 'উস্তাদ বেতন প্রদান ভাউচারে যান' : 'Go to Salary Voucher'}</span>
                </Button>
              )}
            </div>

            {/* Coverage Meter Hero Card */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                  {isBn ? 'চলতি মাসের বেতন সুরক্ষা ইনডেক্স' : 'Monthly Payroll Coverage Status'}
                </span>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${salaryBridgeMetrics.readinessBadgeColor}`}>
                  {salaryBridgeMetrics.readinessTitleBn}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>{isBn ? 'বেতন কভারেজ প্রোগ্রেস:' : 'Coverage Progress:'}</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400 text-sm">{salaryBridgeMetrics.coverageRatio === null ? '—' : `${salaryBridgeMetrics.coverageRatio}%`}</span>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-3 overflow-hidden p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      (salaryBridgeMetrics.coverageRatio ?? 0) >= 100 ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.min(100, salaryBridgeMetrics.coverageRatio ?? 0)}%` }}
                  />
                </div>
              </div>

              {/* 3 Metric Pillars */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="bg-slate-50 dark:bg-white/10 rounded-xl p-3 text-center border border-slate-200/80 dark:border-white/10">
                  <span className="text-[11px] text-slate-500 dark:text-slate-300 block">{isBn ? 'মোট উস্তাদ বেতন বাজেট' : 'Monthly Salary Budget'}</span>
                  <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                    {salaryBridgeMetrics.monthlySalaryObligation === null ? '—' : `৳ ${isBn ? formatBanglaNumber(salaryBridgeMetrics.monthlySalaryObligation) : salaryBridgeMetrics.monthlySalaryObligation.toLocaleString('en-IN')}`}
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-white/10 rounded-xl p-3 text-center border border-slate-200/80 dark:border-white/10">
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-300 block">{isBn ? 'ছাত্র ফি থেকে আদায়কৃত' : 'Student Inflow Collected'}</span>
                  <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    + ৳ {isBn ? formatBanglaNumber(salaryBridgeMetrics.studentFeeInflow) : salaryBridgeMetrics.studentFeeInflow.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="bg-slate-50 dark:bg-white/10 rounded-xl p-3 text-center border border-slate-200/80 dark:border-white/10">
                  <span className="text-[11px] text-amber-600 dark:text-amber-300 block">{isBn ? 'বেতন পরিশোধে আরও প্রয়োজন' : 'Remaining Gap to Collect'}</span>
                  <span className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono">
                    {salaryBridgeMetrics.salaryGap === null ? '—' : `৳ ${isBn ? formatBanglaNumber(salaryBridgeMetrics.salaryGap) : salaryBridgeMetrics.salaryGap.toLocaleString('en-IN')}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Class-wise Contribution to Salary Pool */}
            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isBn ? 'কোন জামাত উস্তাদ বেতনের কত শতাংশ জোগাড় করছে (Class Contribution):' : 'Class-wise Contribution to Teacher Salary Pool:'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {classBreakdowns.map(c => (
                  <div key={c.className} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 bg-slate-50 dark:bg-slate-800/60 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <strong className="text-slate-900 dark:text-white">{c.className}</strong>
                      <span className="text-[11px] font-bold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 px-2 py-0.5 rounded border border-[var(--color-brand-ring)] dark:border-teal-800">
                        {c.salaryContributionShare}% {isBn ? 'বেতন শেয়ার' : 'Share'}
                      </span>
                    </div>

                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                      <span>{isBn ? 'সংগৃহীত ফি:' : 'Collected:'}</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400 font-mono">৳{isBn ? formatBanglaNumber(c.collected) : c.collected.toLocaleString('en-IN')}</span>
                    </div>

                    <ProgressBar value={c.salaryContributionShare * 2} tone="brand" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 📌 TAB 4: CLASS-WISE BREAKDOWN */}
      {/* ========================================================================= */}
      {activeSubTab === 'class-breakdown' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[var(--color-brand)] dark:text-teal-300" />
              <span>{isBn ? 'জামাতভিত্তিক ফি আদায় ও বকেয়ার সামগ্রিক চিত্র' : 'Class-wise Fee & Due Breakdown'}</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classBreakdowns.map(c => (
              <div key={c.className} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50 dark:bg-slate-800/60 space-y-3">
                <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{c.className}</h3>
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isBn ? `${formatBanglaNumber(c.students)} জন ছাত্র` : `${c.students} Students`}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{isBn ? 'প্রদেয় মোট ফি:' : 'Expected Fee:'}</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">৳{isBn ? formatBanglaNumber(c.expected) : c.expected.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{isBn ? 'আদায় হয়েছে:' : 'Collected:'}</span>
                    <span className="font-mono font-bold">+ ৳{isBn ? formatBanglaNumber(c.collected) : c.collected.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-rose-600 dark:text-rose-400">
                    <span>{isBn ? 'আদায় বাকি (বকেয়া):' : 'Pending Dues:'}</span>
                    <span className="font-mono font-bold">৳{isBn ? formatBanglaNumber(c.due) : c.due.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex justify-between text-[11px] font-bold">
                    <span className="text-slate-600 dark:text-slate-300">{isBn ? 'আদায়ের অগ্রগতি:' : 'Collection Rate:'}</span>
                    <span className="text-[var(--color-brand)] dark:text-teal-300 font-mono">{c.rate}%</span>
                  </div>
                  <ProgressBar value={c.rate} tone="emerald" size="md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 📌 TAB 5: RECENT INFLOW HISTORY */}
      {/* ========================================================================= */}
      {activeSubTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-[var(--color-brand)] dark:text-teal-300" />
                <span>{isBn ? 'সাম্প্রতিক ছাত্র ফি আদায়ের খতিয়ান' : 'Recent Fee Transactions'}</span>
              </h2>
            </div>
          </div>

          {recentFeeTransactions.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-4 py-3">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-2">{isBn ? 'মাধ্যমভিত্তিক আদায়' : 'Collection by Method'}</p>
              <div className="flex flex-wrap gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100">
                  {isBn ? 'মোট' : 'Total'} · ৳{isBn ? formatBanglaNumber(methodSummary.totalAmount) : methodSummary.totalAmount.toLocaleString('en-IN')}
                  <span className="ml-1 font-semibold text-slate-500 dark:text-slate-400">({isBn ? `${formatBanglaNumber(methodSummary.totalCount)}টি` : `${methodSummary.totalCount} txns`})</span>
                </span>
                {methodSummary.rows.map(r => (
                  <span key={r.code} className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {paymentMethodLabel(r.code, isBn)} · ৳{isBn ? formatBanglaNumber(r.amount) : r.amount.toLocaleString('en-IN')}
                    <span className="ml-1 font-semibold text-slate-500 dark:text-slate-400">({isBn ? `${formatBanglaNumber(r.count)}টি` : `${r.count} txns`})</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">ভাউচার নং</th>
                  <th className="py-3 px-3">তারিখ</th>
                  <th className="py-3 px-3">শিক্ষার্থী ও শ্রেণি</th>
                  <th className="py-3 px-3">বেতনের মাস</th>
                  <th className="py-3 px-3">মাধ্যম</th>
                  <th className="py-3 px-3 text-right">আদায়ের পরিমাণ</th>
                  <th className="py-3 px-3 text-center">রসিদ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentFeeTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      {isBn ? 'কোনো সাম্প্রতিক লেনদেন নেই।' : 'No recent transactions.'}
                    </td>
                  </tr>
                ) : (
                  recentFeeTransactions.map(tx => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-white">{tx.voucherNo}</td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 font-mono">{tx.date}</td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 dark:text-white">{tx.studentNameBn || tx.studentName || tx.payerOrPayee}</span>
                        {tx.classLevel && <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400">[{tx.classLevel}]</span>}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-200">{tx.feeMonth || '---'}</td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{paymentMethodLabel(tx.paymentMethod, isBn)}</td>
                      <td className="py-3 px-3 text-right font-mono font-black text-emerald-700 dark:text-emerald-400">
                        + ৳{isBn ? formatBanglaNumber(tx.amount) : tx.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => onShowReceipt(tx)}
                          className="p-1.5 text-[var(--color-brand)] dark:text-teal-300 hover:bg-[var(--color-brand-light)] rounded-lg transition-colors"
                          title={isBn ? 'রসিদ প্রিন্ট করুন' : 'Print Receipt'}
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dues Print & PDF Export Modal */}
      {isDuesPrintOpen && (
        <DuesPrintModal
          dueList={filteredDueList}
          classFilter={dueClassFilter}
          behaviorFilter={dueBehaviorFilter}
          schoolProfile={schoolProfile}
          language={language}
          onClose={() => setIsDuesPrintOpen(false)}
        />
      )}

    </div>
  );
};
