import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useTheme } from '../context/ThemeContext';
import { Student, SchoolClass, Exam } from '../types';
import { 
  StudentPromotionItem, 
  PromotionAction, 
  RollAssignmentMode, 
  PromotionRuleMode,
  PromotionSessionConfig,
  PromotionHistoryRecord 
} from '../types/promotion';
import {
  getNextClass,
  computeClassExamPerformance,
  buildInitialPromotionItems,
  recalculateRollNumbers,
  executeClassPromotion,
  findAlreadyPromotedStudents,
  planDoublePromotionRepair,
  executeDoublePromotionRepair,
  planRetainedRollIdRepair,
  executeRetainedRollIdRepair,
  planRollSequenceRepair,
  executeRollSequenceRepair,
  retainedBaseRoll,
  promotionBlockForStudent,
  promotionHistoryCounts,
  promotionHistoryDateLabel,
  repairWarningVisible,
  repairBlockedVisible
} from '../services/promotionService';
import { formatNumber } from '../services/utils';
import { showSecondName } from '../services/displayNames';
import { RETRY_LABEL } from '../services/cloudConfirm';
import { pendingPromotionSync, cloudFailureReasonMessage, promotionRetryOutcome } from '../services/promotionSync';
import { readPendingPayloads } from '../services/payloadQueue';
import { Button } from './ui/Button';
import { SortableHeader } from './ui/SortableHeader';
import { nextSort, sortRowsByNumber, type SortState } from '../services/sortableList';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { buildClassListRows, downloadClassStudentListPdf, type ClassListScope } from '../services/classStudentListPdf';
import { PromotionGazetteModal } from './PromotionGazetteModal';
import { 
  GraduationCap, 
  X, 
  ArrowRight, 
  Award, 
  CheckCircle2, 
  AlertCircle, 
  Filter, 
  Search, 
  RefreshCw, 
  Sliders, 
  History, 
  Printer, 
  Check, 
  ChevronRight,
  TrendingUp,
  Sparkles,
  Users,
  ShieldCheck,
  Calendar,
  Download
} from 'lucide-react';

interface ClassPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialClass?: string;
}

export const ClassPromotionModal: React.FC<ClassPromotionModalProps> = ({
  isOpen,
  onClose,
  initialClass
}) => {
  const { 
    students, 
    classes, 
    exams, 
    marks, 
    subjects, 
    academicYears, 
    schoolProfile, 
    language, 
    t,
    authUser,
    authClaims,
    isSuperAdmin,
    bulkPromoteStudents,
    confirmPromotionHistoryCloudSync,
    confirmStudentsCloudSync,
    pendingPayloads,
    retryPendingCloudConfirms,
    promotionHistory,
    clearPromotionHistory
  } = useApp();
  const { showError } = useTheme();

  // Active view tab: 'wizard' | 'history'
  const [activeView, setActiveView] = useState<'wizard' | 'history'>('wizard');

  // Selected gazette record to preview/print
  const [viewingGazette, setViewingGazette] = useState<PromotionHistoryRecord | null>(null);

  // Attendance-register list PDF (Sagor, 31 Dec 2026): class +
  // academic year + all/promoted-only, downloaded from history tab.
  const [listClass, setListClass] = useState('');
  const [listYear, setListYear] = useState('');
  const [listScope, setListScope] = useState<ClassListScope>('all');
  const [isDownloadingList, setIsDownloadingList] = useState(false);

  // Success summary modal state
  const [completedRecord, setCompletedRecord] = useState<PromotionHistoryRecord | null>(null);

  // Confirmation dialog state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [showClearHistoryConfirm, setShowClearHistoryConfirm] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // 7 Nov 2026 Job 7 (instant save): the completion screen used to show
  // BEFORE any cloud write. The promotion still applies locally at
  // once, but the completion screen now carries an honest sync state:
  // 'syncing' until the background confirms land, an error + Retry if
  // either fails. Retry re-confirms the SAME snapshots — never re-runs
  // the promotion (that would duplicate it).
  const [pendingPromotionHistory, setPendingPromotionHistory] = useState<PromotionHistoryRecord[] | null>(null);
  const [pendingPromotionStudents, setPendingPromotionStudents] = useState<Student[] | null>(null);
  const [pendingPromotionError, setPendingPromotionError] = useState<string | null>(null);
  const [isRetryingPromotion, setIsRetryingPromotion] = useState(false);
  const [promotionCloudConfirmed, setPromotionCloudConfirmed] = useState(false);

  // Search & Filter inside promotion table
  const [tableSearch, setTableSearch] = useState('');
  const [filterAction, setFilterAction] = useState<'all' | 'promoted' | 'retained' | 'passed' | 'failed'>('all');
  // Display-only header sorting (Sagor, 31 Dec 2026): rank, current
  // roll, new roll. Null = the list's original order, unchanged.
  const [tableSort, setTableSort] = useState<SortState<'rank' | 'roll' | 'newRoll'> | null>(null);

  // Form configuration state
  const [sourceClass, setSourceClass] = useState<string>('');
  const [examId, setExamId] = useState<string>('none');
  const [targetClass, setTargetClass] = useState<string>('');
  const [targetAcademicYear, setTargetAcademicYear] = useState<string>('');
  const [ruleMode, setRuleMode] = useState<PromotionRuleMode>('passed_only');
  const [minGpa, setMinGpa] = useState<number>(1.0);
  const [maxFailedSubjects, setMaxFailedSubjects] = useState<number>(0);
  const [rollMode, setRollMode] = useState<RollAssignmentMode>('merit');

  // Working promotion items state
  const [promotionItems, setPromotionItems] = useState<StudentPromotionItem[]>([]);

  // Initialize Source Class & Target Year
  useEffect(() => {
    if (!isOpen) return;

    // Pick initial source class
    const defaultSource = (initialClass && initialClass !== 'All') 
      ? initialClass 
      : (classes[0]?.name || '');
    setSourceClass(defaultSource);

    // Pick target academic year (e.g., current year + 1 or next year in list)
    const currentYearNum = parseInt(schoolProfile.academicYear || String(new Date().getFullYear()), 10);
    const nextYearStr = String(currentYearNum + 1);
    const existingNextYear = academicYears.find(y => y.name === nextYearStr);
    setTargetAcademicYear(existingNextYear ? existingNextYear.name : nextYearStr);

    // Pick latest exam if available
    if (exams && exams.length > 0) {
      const finalOrTermExam = exams.find(e => 
        e.category === 'Final' || 
        e.category === 'Term' || 
        e.name.toLowerCase().includes('annual') || 
        e.name.toLowerCase().includes('final') ||
        (e.nameBn && (e.nameBn.includes('বার্ষিক') || e.nameBn.includes('চূড়ান্ত')))
      );
      setExamId(finalOrTermExam ? finalOrTermExam.id : exams[0].id);
    } else {
      setExamId('none');
    }
  }, [isOpen, initialClass, classes, exams, academicYears, schoolProfile]);

  // When sourceClass changes, auto-detect target class
  useEffect(() => {
    if (!sourceClass) return;

    const { nextClass, isLastClass } = getNextClass(sourceClass, classes);
    if (nextClass) {
      setTargetClass(nextClass.name);
    } else if (isLastClass) {
      setTargetClass('GRADUATE');
    } else {
      setTargetClass(classes[0]?.name || '');
    }
  }, [sourceClass, classes]);

  // Students in source class
  const classStudents = useMemo(() => {
    if (!sourceClass) return [];
    return students.filter(
      s => (s.classLevel === sourceClass || s.classId === sourceClass) && !s.isFormer && s.status !== 'Former'
    );
  }, [students, sourceClass]);

  // Compute performance map whenever sourceClass or examId changes
  const performanceMap = useMemo(() => {
    if (!sourceClass || classStudents.length === 0) return {};
    return computeClassExamPerformance(
      classStudents,
      examId !== 'none' ? examId : undefined,
      marks,
      subjects,
      sourceClass,
      schoolProfile.gradingSystem
    );
  }, [classStudents, examId, marks, subjects, sourceClass, schoolProfile.gradingSystem]);

  // Re-generate promotion items when configuration, students, or performance changes
  useEffect(() => {
    if (!sourceClass || classStudents.length === 0) {
      setPromotionItems([]);
      return;
    }

    const { isLastClass } = getNextClass(sourceClass, classes);
    const config: PromotionSessionConfig = {
      sourceClassLevel: sourceClass,
      targetClassLevel: targetClass === 'GRADUATE' ? (language === 'bn' ? 'সমাপনী সম্পন্ন' : 'Graduated') : targetClass,
      examId: examId !== 'none' ? examId : undefined,
      targetAcademicYearId: targetAcademicYear,
      targetAcademicYear,
      promotionHistory,
      ruleMode,
      minGpa,
      maxFailedSubjects,
      rollAssignmentMode: rollMode
    };

    const items = buildInitialPromotionItems(
      classStudents,
      config,
      performanceMap,
      targetClass === 'GRADUATE' || isLastClass
    );

    setPromotionItems(items);
  }, [sourceClass, targetClass, targetAcademicYear, examId, ruleMode, minGpa, maxFailedSubjects, classStudents, performanceMap, classes, language, promotionHistory]);

  // Eligibility (31 Dec 2026): who was kept OUT of the list and
  // why, so the office sees the guard working instead of wondering
  // where a student went. Double-promoted = history shows the same
  // student moved twice for one target year (needs the principal's
  // decision to bring back — never auto-reversed here).
  const excludedStudents = useMemo(() => {
    const alreadyPromoted = findAlreadyPromotedStudents(classStudents, targetAcademicYear, promotionHistory);
    const alreadyIds = new Set(alreadyPromoted.map(s => s.id));
    const didNotSit = classStudents.filter(s =>
      !alreadyIds.has(s.id) &&
      promotionBlockForStudent(s, {
        targetAcademicYear, promotionHistory,
        performance: performanceMap[s.id],
        examSelected: examId !== 'none',
      }) === 'did_not_sit');
    return { alreadyPromoted, didNotSit };
  }, [classStudents, targetAcademicYear, promotionHistory, performanceMap, examId]);
  // Double-promotion repair (Sagor, 31 Dec 2026): students moved
  // twice for one target year go back to the first promotion's
  // placement, verified against that year's annual exam record.
  // The button below is his one confirmation; nothing auto-runs.
  const repairPlan = useMemo(
    () => planDoublePromotionRepair({ students, promotionHistory, exams, marks, subjects }),
    [students, promotionHistory, exams, marks, subjects]
  );
  const [isRepairConfirmOpen, setIsRepairConfirmOpen] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [repairMessage, setRepairMessage] = useState<string | null>(null);
  // A finished repair must not keep the red warning box alive:
  // success reads green, only an unfinished repair reads amber.
  const [repairMessageOk, setRepairMessageOk] = useState(false);
  // Retained roll/ID repair (Sagor, 31 Dec 2026): retained
  // students kept old rolls, promoted-in students took 1..N, so
  // one class has duplicate rolls. The plan names the duplicate
  // classes and who is retained; one confirmation moves retained
  // roll/ID after the promoted-in students.
  const retainedPlan = useMemo(
    () => planRetainedRollIdRepair({ students, promotionHistory, targetAcademicYear }),
    [students, promotionHistory, targetAcademicYear]
  );
  const [isRetainedConfirmOpen, setIsRetainedConfirmOpen] = useState(false);
  const [isRetainedRepairing, setIsRetainedRepairing] = useState(false);
  const [retainedMessage, setRetainedMessage] = useState<string | null>(null);
  const [retainedMessageOk, setRetainedMessageOk] = useState(false);
  // Roll-gap repair (Sagor, 31 Dec 2026): rolls jumped 12 -> 23.
  // Current order kept, gap closes, ID never changes.
  const gapPlan = useMemo(
    () => planRollSequenceRepair({ students, promotionHistory, targetAcademicYear }),
    [students, promotionHistory, targetAcademicYear]
  );
  const [isGapConfirmOpen, setIsGapConfirmOpen] = useState(false);
  const [isGapRepairing, setIsGapRepairing] = useState(false);
  const [gapMessage, setGapMessage] = useState<string | null>(null);
  const [gapMessageOk, setGapMessageOk] = useState(false);
  const retainedBase = retainedBaseRoll(students, sourceClass, targetAcademicYear, promotionHistory);

  // Handle re-calculating roll numbers when roll mode changes
  const handleRollModeChange = (mode: RollAssignmentMode) => {
    setRollMode(mode);
    setPromotionItems(prev => recalculateRollNumbers(prev, mode, retainedBase));
  };

  // Toggle individual student promotion action
  const setStudentAction = (studentId: string, action: PromotionAction) => {
    setPromotionItems(prev => {
      const updated = prev.map(item => {
        if (item.studentId === studentId) {
          return {
            ...item,
            action,
            selected: action === 'PROMOTE' || action === 'GRADUATE'
          };
        }
        return item;
      });
      return recalculateRollNumbers(updated, rollMode, retainedBase);
    });
  };

  // Inline edit of student's new roll
  const updateStudentNewRoll = (studentId: string, roll: string) => {
    setPromotionItems(prev => prev.map(item => {
      if (item.studentId === studentId) {
        return { ...item, newRoll: roll.trim() };
      }
      return item;
    }));
  };

  // Batch action: Promote All Passed
  const handlePromoteAllPassed = () => {
    setPromotionItems(prev => {
      const updated = prev.map(item => {
        // Batch buttons never move a flagged student (no marks
        // entered) — that decision is taken one by one, by hand.
        if (item.promotionBlock) return item;
        const isPassed = item.examSummary ? item.examSummary.isPassed : true;
        const targetAction: PromotionAction = targetClass === 'GRADUATE' ? 'GRADUATE' : 'PROMOTE';
        return {
          ...item,
          action: isPassed ? targetAction : 'RETAIN',
          selected: isPassed
        };
      });
      return recalculateRollNumbers(updated, rollMode, retainedBase);
    });
  };

  // Batch action: Select All / Promote All
  const handlePromoteAll = () => {
    setPromotionItems(prev => {
      const targetAction: PromotionAction = targetClass === 'GRADUATE' ? 'GRADUATE' : 'PROMOTE';
      const updated = prev.map(item => item.promotionBlock ? item : ({
        ...item,
        action: targetAction,
        selected: true
      }));
      return recalculateRollNumbers(updated, rollMode, retainedBase);
    });
  };

  // Batch action: Retain All
  const handleRetainAll = () => {
    setPromotionItems(prev => {
      const updated = prev.map(item => item.promotionBlock ? item : ({
        ...item,
        action: 'RETAIN' as PromotionAction,
        selected: false
      }));
      return recalculateRollNumbers(updated, 'keep_existing', retainedBase);
    });
  };

  // Summary statistics
  const stats = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let promoteCount = 0;
    let retainCount = 0;
    let graduateCount = 0;
    let skipCount = 0;

    promotionItems.forEach(item => {
      if (item.examSummary?.isPassed) passed++;
      else if (item.examSummary && !item.examSummary.isPassed) failed++;

      if (item.action === 'PROMOTE') promoteCount++;
      else if (item.action === 'RETAIN') retainCount++;
      else if (item.action === 'GRADUATE') graduateCount++;
      else if (item.action === 'SKIP') skipCount++;
    });

    return {
      total: promotionItems.length,
      passed,
      failed,
      promoteCount,
      retainCount,
      graduateCount,
      skipCount
    };
  }, [promotionItems]);

  // Filtered list of students for display
  const displayItems = useMemo(() => {
    const filtered = promotionItems.filter(item => {
      // Action/Status filter
      if (filterAction === 'promoted' && item.action !== 'PROMOTE') return false;
      if (filterAction === 'retained' && item.action !== 'RETAIN') return false;
      if (filterAction === 'passed' && !item.examSummary?.isPassed) return false;
      if (filterAction === 'failed' && item.examSummary?.isPassed) return false;

      // Search term
      if (!tableSearch.trim()) return true;
      const term = tableSearch.toLowerCase().trim();
      const s = item.student;
      return (
        s.name.toLowerCase().includes(term) ||
        (s.nameBn && s.nameBn.includes(term)) ||
        (s.studentId && s.studentId.toLowerCase().includes(term)) ||
        (item.currentRoll && item.currentRoll.includes(term)) ||
        (item.newRoll && item.newRoll.includes(term))
      );
    });
    // Sorting only reorders the rows on screen — promotionItems,
    // selection and roll assignment are never touched by it.
    if (!tableSort) return filtered;
    const valueOf = (item: StudentPromotionItem) =>
      tableSort.key === 'rank'
        ? item.examSummary?.meritRank
        : tableSort.key === 'roll'
          ? item.currentRoll
          : item.action === 'PROMOTE'
            ? item.newRoll
            : item.action === 'RETAIN'
              ? item.newRoll
              : undefined;
    return sortRowsByNumber(filtered, valueOf, tableSort.dir);
  }, [promotionItems, filterAction, tableSearch, tableSort]);

  // Plain-language confirm failures (31 Dec 2026): the REAL reason —
  // permission, offline, timeout, signed-out — in simple words, not
  // one generic line for everything.
  const promotionConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    cloudFailureReasonMessage(result.rawMessage || result.message, language === 'bn' ? 'bn' : 'en');

  const promotionStudentsConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    cloudFailureReasonMessage(result.rawMessage || result.message, language === 'bn' ? 'bn' : 'en');

  // Durable pending state: the payload queue, not modal state. This
  // is what brings the banner + retry back after closing the modal
  // or reloading, and what finds data stuck from an older build.
  const queuedPromotion = pendingPromotionSync(pendingPayloads);
  const promotionSyncPending = queuedPromotion.pending || !!pendingPromotionError;

  // A promotion writes TWO fields: the students (new class/roll) and
  // the promotion history record. Both confirms run in the background;
  // either failure keeps BOTH snapshots pending so Retry re-confirms
  // the same data. The promotion itself is never re-run.
  const runPromotionConfirms = async (nextHistory: PromotionHistoryRecord[], nextStudents: Student[]) => {
    const [historyResult, studentsResult] = await Promise.all([
      confirmPromotionHistoryCloudSync(nextHistory),
      confirmStudentsCloudSync(nextStudents)
    ]);
    // Success only when BOTH confirms landed AND the queue no longer
    // holds promotion records — a queue-only confirm must never read
    // as cloud success (31 Dec 2026).
    const remaining = pendingPromotionSync(readPendingPayloads());
    if (historyResult.success && studentsResult.success && !remaining.pending) {
      setPendingPromotionHistory(null);
      setPendingPromotionStudents(null);
      setPendingPromotionError(null);
      setPromotionCloudConfirmed(true);
      return true;
    }
    if (historyResult.success && studentsResult.success && remaining.pending) {
      setPendingPromotionError(
        language === 'bn'
          ? `প্রমোশনের ${remaining.recordCount}টি তথ্য এখনো cloud-এ যায়নি — এই ডিভাইসে নিরাপদ আছে। "আবার চেষ্টা করুন" চাপুন।`
          : `${remaining.recordCount} promotion record(s) have not reached the cloud yet — safe on this device. Tap retry.`
      );
      return false;
    }
    setPendingPromotionError(
      !historyResult.success
        ? promotionConfirmErrorMessage(historyResult)
        : promotionStudentsConfirmErrorMessage(studentsResult)
    );
    return false;
  };

  const confirmPromotionInBackground = (nextHistory: PromotionHistoryRecord[], nextStudents: Student[]) => {
    void runPromotionConfirms(nextHistory, nextStudents).catch((err) => {
      console.error('Background promotion cloud confirm failed:', err);
      setPendingPromotionError(cloudFailureReasonMessage(err instanceof Error ? err.message : String(err), language === 'bn' ? 'bn' : 'en'));
    });
  };

  // Retry sends the SAME queued records to the cloud — it never
  // re-runs the promotion, which would duplicate it. The queue is
  // the source (works after reload / from an older build); the modal
  // snapshots are only a fallback when nothing is queued. Progress
  // and the real failure reason are shown (31 Dec 2026: the button
  // used to look dead for the whole 40–90s confirm).
  const retryPromotionSave = async () => {
    if (isRetryingPromotion || isProcessing) return;
    setIsRetryingPromotion(true);
    setPendingPromotionError(null);
    try {
      const queued = pendingPromotionSync(readPendingPayloads());
      if (queued.pending) {
        const res = await retryPendingCloudConfirms({ isManual: true });
        const remaining = pendingPromotionSync(readPendingPayloads());
        if (promotionRetryOutcome({ retrySuccess: res.success, remaining }) === 'confirmed') {
          setPendingPromotionHistory(null);
          setPendingPromotionStudents(null);
          setPendingPromotionError(null);
          setPromotionCloudConfirmed(true);
        } else {
          setPendingPromotionError(
            cloudFailureReasonMessage(res.error, language === 'bn' ? 'bn' : 'en')
          );
        }
      } else if (pendingPromotionHistory && pendingPromotionStudents) {
        await runPromotionConfirms(pendingPromotionHistory, pendingPromotionStudents);
      } else {
        // Nothing queued and no snapshot: already in the cloud.
        setPendingPromotionError(null);
        setPromotionCloudConfirmed(true);
      }
    } catch (err) {
      console.error('Promotion cloud retry failed:', err);
      setPendingPromotionError(
        cloudFailureReasonMessage(err instanceof Error ? err.message : String(err), language === 'bn' ? 'bn' : 'en')
      );
    } finally {
      setIsRetryingPromotion(false);
    }
  };

  const retryButtonLabel = isRetryingPromotion
    ? (language === 'bn' ? 'cloud-এ পাঠানো হচ্ছে…' : 'Sending to cloud…')
    : RETRY_LABEL;

  // Handle final execution of promotion
  const handleExecutePromotion = async () => {
    setIsProcessing(true);
    try {
      const selectedExam = exams.find(e => e.id === examId);
      const targetClassDisplayName = targetClass === 'GRADUATE' 
        ? (language === 'bn' ? 'সমাপনী সম্পন্ন' : 'Graduated')
        : targetClass;

      const actor = {
        uid: authUser?.uid || 'admin_user',
        email: authUser?.email || '',
        name: authUser?.displayName || (isSuperAdmin ? 'Super Admin' : 'Administrator')
      };

      const { updatedStudents, historyRecord } = executeClassPromotion(
        students,
        promotionItems,
        {
          sourceClass,
          targetClass: targetClassDisplayName,
          examId: examId !== 'none' ? examId : undefined,
          examName: selectedExam ? selectedExam.name : undefined,
          academicYear: schoolProfile.academicYear || String(new Date().getFullYear()),
          targetAcademicYear: targetAcademicYear || String(new Date().getFullYear() + 1),
          actor,
          promotionHistory
        }
      );

      await bulkPromoteStudents(updatedStudents, historyRecord);

      setIsConfirmOpen(false);
      setCompletedRecord(historyRecord);
      // Job 7: honest local state — the completion screen shows the
      // promotion as saved on this device, syncing; the background
      // confirms below decide the cloud state.
      setPromotionCloudConfirmed(false);
      const nextHistory = [historyRecord, ...promotionHistory];
      setPendingPromotionHistory(nextHistory);
      setPendingPromotionStudents(updatedStudents);
      setPendingPromotionError(null);
      confirmPromotionInBackground(nextHistory, updatedStudents);
    } catch (err) {
      console.error('Failed to execute promotion:', err);
      showError('Failed to execute promotion. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Bring double-promoted students back (31 Dec 2026 repair).
  // Same cloud path as a promotion: applied on this device at
  // once, then both confirms; failure keeps the queued records
  // and the retry banner above — data stays safe on the phone.
  const handleRepairDoublePromotion = async () => {
    if (isRepairing || isProcessing) return;
    setIsRepairing(true);
    setRepairMessage(null);
    try {
      const actor = {
        uid: authUser?.uid || 'admin_user',
        email: authUser?.email || '',
        name: authUser?.displayName || (isSuperAdmin ? 'Super Admin' : 'Administrator')
      };
      const { updatedStudents, historyRecord, repairs } = executeDoublePromotionRepair({
        students, promotionHistory, exams, marks, subjects, actor
      });
      setIsRepairConfirmOpen(false);
      if (!historyRecord || repairs.length === 0) {
        setRepairMessageOk(true);
        setRepairMessage(language === 'bn'
          ? 'ফেরানোর মতো কেউ নেই — সবাই ঠিক জায়গায় আছে।'
          : 'Nobody needs bringing back — everyone is in the right place.');
        return;
      }
      await bulkPromoteStudents(updatedStudents, historyRecord);
      const nextHistory = [historyRecord, ...promotionHistory];
      setPendingPromotionHistory(nextHistory);
      setPendingPromotionStudents(updatedStudents);
      setPendingPromotionError(null);
      setPromotionCloudConfirmed(false);
      const confirmed = await runPromotionConfirms(nextHistory, updatedStudents);
      setRepairMessageOk(confirmed);
      setRepairMessage(confirmed
        ? (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জনকে ঠিক শ্রেণিতে ফিরিয়ে আনা হয়েছে, cloud-এও গেছে ✓`
          : `${repairs.length} student(s) brought back to the right class, saved to cloud ✓`)
        : (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জনকে এই ফোনে ফিরিয়ে আনা হয়েছে, কিন্তু cloud-এ যায়নি — তথ্য ফোনে নিরাপদ আছে, উপরের "আবার চেষ্টা করুন" চাপুন।`
          : `${repairs.length} student(s) brought back on this phone, but not yet in the cloud — data is safe here, tap retry above.`));
    } catch (err) {
      console.error('Failed to repair double promotion:', err);
      setRepairMessageOk(false);
      setRepairMessage(cloudFailureReasonMessage(
        err instanceof Error ? err.message : String(err), language === 'bn' ? 'bn' : 'en'));
    } finally {
      setIsRepairing(false);
    }
  };

  const handleRepairRetainedRollId = async () => {
    if (isRetainedRepairing || isProcessing) return;
    setIsRetainedRepairing(true);
    setRetainedMessage(null);
    try {
      const actor = {
        uid: authUser?.uid || 'admin_user',
        email: authUser?.email || '',
        name: authUser?.displayName || (isSuperAdmin ? 'Super Admin' : 'Administrator')
      };
      const { updatedStudents, historyRecord, repairs } = executeRetainedRollIdRepair({
        students, promotionHistory, targetAcademicYear, actor
      });
      setIsRetainedConfirmOpen(false);
      if (!historyRecord || repairs.length === 0) {
        setRetainedMessageOk(true);
        setRetainedMessage(language === 'bn'
          ? 'ঠিক করার মতো কেউ নেই — সবার রোল ঠিক আছে।'
          : 'Nobody needs fixing — every roll is already right.');
        return;
      }
      await bulkPromoteStudents(updatedStudents, historyRecord);
      const nextHistory = [historyRecord, ...promotionHistory];
      setPendingPromotionHistory(nextHistory);
      setPendingPromotionStudents(updatedStudents);
      setPendingPromotionError(null);
      setPromotionCloudConfirmed(false);
      const confirmed = await runPromotionConfirms(nextHistory, updatedStudents);
      setRetainedMessageOk(confirmed);
      setRetainedMessage(confirmed
        ? (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জন বহাল ছাত্রের রোল ও আইডি প্রমোশন পেয়ে আসাদের পরে বসানো হয়েছে, cloud-এও গেছে ✓`
          : `${repairs.length} retained student(s) moved after the promoted-in rolls, saved to cloud ✓`)
        : (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জন বহাল ছাত্রের রোল ও আইডি এই ফোনে ঠিক করা হয়েছে, কিন্তু cloud-এ যায়নি — তথ্য ফোনে নিরাপদ আছে, উপরের "আবার চেষ্টা করুন" চাপুন।`
          : `${repairs.length} retained student(s) fixed on this phone, but not yet in the cloud — data is safe here, tap retry above.`));
    } catch (err) {
      console.error('Failed to repair retained roll/ID:', err);
      setRetainedMessageOk(false);
      setRetainedMessage(cloudFailureReasonMessage(
        err instanceof Error ? err.message : String(err), language === 'bn' ? 'bn' : 'en'));
    } finally {
      setIsRetainedRepairing(false);
    }
  };

  const handleRepairRollGap = async () => {
    if (isGapRepairing || isProcessing) return;
    setIsGapRepairing(true);
    setGapMessage(null);
    try {
      const actor = {
        uid: authUser?.uid || 'admin_user',
        email: authUser?.email || '',
        name: authUser?.displayName || (isSuperAdmin ? 'Super Admin' : 'Administrator')
      };
      const { updatedStudents, historyRecord, repairs } = executeRollSequenceRepair({
        students, promotionHistory, targetAcademicYear, actor
      });
      setIsGapConfirmOpen(false);
      if (!historyRecord || repairs.length === 0) {
        setGapMessageOk(true);
        setGapMessage(language === 'bn'
          ? 'রোলে কোনো ফাঁক নেই — সব শ্রেণির রোল ধারাবাহিক আছে।'
          : 'No roll gaps — every class roll runs in sequence.');
        return;
      }
      await bulkPromoteStudents(updatedStudents, historyRecord);
      const nextHistory = [historyRecord, ...promotionHistory];
      setPendingPromotionHistory(nextHistory);
      setPendingPromotionStudents(updatedStudents);
      setPendingPromotionError(null);
      setPromotionCloudConfirmed(false);
      const confirmed = await runPromotionConfirms(nextHistory, updatedStudents);
      setGapMessageOk(confirmed);
      setGapMessage(confirmed
        ? (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জনের রোলের ফাঁক বন্ধ হয়েছে, আইডি আগেরটাই আছে, cloud-এও গেছে ✓`
          : `${repairs.length} roll gap(s) closed, IDs unchanged, saved to cloud ✓`)
        : (language === 'bn'
          ? `${formatNumber(repairs.length, language)} জনের রোলের ফাঁক এই ফোনে বন্ধ হয়েছে, কিন্তু cloud-এ যায়নি — তথ্য ফোনে নিরাপদ আছে, উপরের "আবার চেষ্টা করুন" চাপুন।`
          : `${repairs.length} roll gap(s) closed on this phone, but not yet in the cloud — data is safe here, tap retry above.`));
    } catch (err) {
      console.error('Failed to repair roll gaps:', err);
      setGapMessageOk(false);
      setGapMessage(cloudFailureReasonMessage(
        err instanceof Error ? err.message : String(err), language === 'bn' ? 'bn' : 'en'));
    } finally {
      setIsGapRepairing(false);
    }
  };

  // Register-list PDF choices: default to the wizard's target
  // class/year so the just-promoted class is one tap away.
  const listYearOptions = Array.from(new Set([
    targetAcademicYear,
    schoolProfile.academicYear,
    ...academicYears.map(y => y.name),
    ...promotionHistory.map(r => r.targetAcademicYear),
  ].filter(Boolean)));
  const effectiveListClass = listClass || (targetClass && targetClass !== 'GRADUATE' ? targetClass : classes[0]?.name || '');
  const effectiveListYear = listYear || targetAcademicYear || schoolProfile.academicYear || '';
  const listRows = buildClassListRows(students, promotionHistory, {
    classLevel: effectiveListClass,
    academicYear: effectiveListYear,
    scope: listScope,
  });
  const handleDownloadList = async () => {
    if (listRows.length === 0 || isDownloadingList) return;
    setIsDownloadingList(true);
    try {
      const ok = await downloadClassStudentListPdf({
        schoolName: language === 'bn' && schoolProfile.nameBn ? schoolProfile.nameBn : schoolProfile.name,
        address: language === 'bn' && schoolProfile.addressBn ? schoolProfile.addressBn : schoolProfile.address,
        classLevel: effectiveListClass,
        academicYear: effectiveListYear,
        scope: listScope,
        rows: listRows,
        language: language === 'bn' ? 'bn' : 'en',
      });
      if (!ok) showError(language === 'bn' ? 'PDF তৈরি হয়নি, আবার চেষ্টা করুন।' : 'PDF could not be created, please try again.');
    } finally {
      setIsDownloadingList(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[95vh] animate-in fade-in zoom-in-95 duration-150">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-[var(--color-brand)] text-white border-b border-[var(--color-brand)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 text-white flex items-center justify-center font-bold">
                <GraduationCap size={24} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold">
                    {language === 'bn' ? 'শ্রেণি উত্তরণ ও মেধানুযায়ী রোল বরাদ্দ' : 'Class Promotion & Merit-Based Progression'}
                  </h3>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* View Switcher: Wizard vs History */}
              <div className="flex bg-slate-800/80 p-0.5 rounded-lg border border-slate-700">
                <button
                  type="button"
                  onClick={() => setActiveView('wizard')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    activeView === 'wizard'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <TrendingUp size={14} />
                  <span>{language === 'bn' ? 'উত্তরণ প্রক্রিয়া' : 'Promotion Wizard'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('history')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    activeView === 'history'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <History size={14} />
                  <span>{language === 'bn' ? 'ইতিহাস' : 'History'}</span>
                  {promotionHistory.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 bg-emerald-500 text-white text-[10px] rounded-full font-bold">
                      {promotionHistory.length}
                    </span>
                  )}
                </button>
              </div>

              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors ml-2"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* VIEW: Promotion Wizard */}
          {activeView === 'wizard' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50/50">
              {/* Job 7: the last promotion's background cloud confirm
                  failed — it sits queued, applied on this device only.
                  Retry re-confirms the same records, never re-runs the
                  promotion. */}
              {promotionSyncPending && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 leading-relaxed">
                    <p className="font-semibold">
                      {isRetryingPromotion
                        ? (language === 'bn' ? 'প্রমোশনের তথ্য cloud-এ পাঠানো হচ্ছে… একটু অপেক্ষা করুন, পেজ বন্ধ করবেন না।' : 'Sending the promotion to the cloud… please wait, do not close this page.')
                        : (pendingPromotionError || (language === 'bn' ? 'প্রমোশনের তথ্য এই ডিভাইসে সংরক্ষিত হয়েছে, কিন্তু cloud-এ যায়নি।' : 'The promotion is saved on this device — it has not reached the cloud yet.'))}
                    </p>
                    <p className="text-amber-800">
                      {language === 'bn'
                        ? `অপেক্ষমাণ: ${queuedPromotion.recordCount}টি তথ্য শুধু এই ডিভাইসে আছে। লগআউট করবেন না, তথ্য মুছবেন না।`
                        : `Waiting: ${queuedPromotion.recordCount} record(s) are only on this device. Do not sign out or clear data.`}
                    </p>
                  </div>
                  <button type="button" onClick={retryPromotionSave} disabled={isRetryingPromotion} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
                    {isRetryingPromotion && <RefreshCw size={12} className="animate-spin" />}
                    {retryButtonLabel}
                  </button>
                </div>
              )}
              {!promotionSyncPending && promotionCloudConfirmed && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2.5">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <span>{language === 'bn' ? 'প্রমোশনের তথ্য cloud-এ গেছে ✓' : 'Promotion data reached the cloud ✓'}</span>
                </div>
              )}
              {/* Configuration Panel */}
              <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Sliders size={18} className="text-[var(--color-brand)]" />
                    <h4 className="font-bold text-slate-800 text-sm">
                      {language === 'bn' ? 'শ্রেণি ও পরীক্ষা সেশন নির্ধারণ' : 'Session & Academic Target Selection'}
                    </h4>
                  </div>
                  <span className="text-xs text-slate-500">
                    {language === 'bn' ? 'চলতি শিক্ষাবর্ষ' : 'Current Session'}: <strong className="text-slate-700">{schoolProfile.academicYear}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  {/* Source Class */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {language === 'bn' ? '১. বর্তমান শ্রেণি (উৎস)' : '1. Source (Current) Class'}
                    </label>
                    <select
                      value={sourceClass}
                      onChange={(e) => setSourceClass(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[var(--color-brand-ring)] focus:bg-white"
                    >
                      {classes.map(c => {
                        const count = students.filter(s => (s.classLevel === c.name || s.classId === c.name) && !s.isFormer && s.status !== 'Former').length;
                        return (
                          <option key={c.id} value={c.name}>
                            {c.nameBn || c.name} ({formatNumber(count, language)} {language === 'bn' ? 'জন' : 'students'})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Exam Session */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {language === 'bn' ? '২. পরীক্ষা সেশন' : '2. Exam Session'}
                    </label>
                    <select
                      value={examId}
                      onChange={(e) => setExamId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[var(--color-brand-ring)] focus:bg-white"
                    >
                      {exams.map(e => (
                        <option key={e.id} value={e.id}>
                          {e.nameBn || e.name} ({e.category || 'Term'})
                        </option>
                      ))}
                      <option value="none">
                        {language === 'bn' ? '— পরীক্ষা ছাড়া সাধারণ উত্তরণ —' : '— Without Exam Marks —'}
                      </option>
                    </select>
                  </div>

                  {/* Target Class */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
                      <span>{language === 'bn' ? '৩. উত্তীর্ণ (পরবর্তী) শ্রেণি' : '3. Target (Next) Class'}</span>
                      <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                        <Check size={12} /> {language === 'bn' ? 'স্বয়ংক্রিয়' : 'Auto'}
                      </span>
                    </label>
                    <select
                      value={targetClass}
                      onChange={(e) => setTargetClass(e.target.value)}
                      className="w-full bg-emerald-50/50 border border-emerald-300 rounded-lg px-3 py-2 text-sm font-bold text-emerald-800 focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                    >
                      {classes.map(c => (
                        <option key={c.id} value={c.name}>
                          {c.nameBn || c.name}
                        </option>
                      ))}
                      <option value="GRADUATE">
                        🎓 {language === 'bn' ? 'সমাপনী উত্তীর্ণ (গ্র্যাজুয়েট / প্রাক্তন)' : 'Graduated / Alumni'}
                      </option>
                    </select>
                  </div>

                  {/* Target Academic Year */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {language === 'bn' ? '৪. পরবর্তী শিক্ষাবর্ষ' : '4. Target Academic Year'}
                    </label>
                    <input
                      type="text"
                      value={targetAcademicYear}
                      onChange={(e) => setTargetAcademicYear(e.target.value)}
                      placeholder="e.g. 2027"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-[var(--color-brand-ring)] focus:bg-white"
                    />
                  </div>
                </div>

                {/* Second row: Promotion Rules & Roll Assignment */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                  {/* Promotion Rule Selectors */}
                  <div>
                    <span className="block font-semibold text-slate-700 mb-2">
                      {language === 'bn' ? 'উত্তরণের নীতি / শর্ত:' : 'Promotion Criteria:'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setRuleMode('passed_only')}
                        className={`px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          ruleMode === 'passed_only'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {language === 'bn' ? 'পাসকৃতদের উত্তরণ (পাস মার্ক ও GPA > 0)' : 'Pass Only (GPA > 0)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRuleMode('all')}
                        className={`px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          ruleMode === 'all'
                            ? 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {language === 'bn' ? 'সকলকে উত্তরণ (General Promotion)' : 'All Students'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRuleMode('min_gpa')}
                        className={`px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          ruleMode === 'min_gpa'
                            ? 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {language === 'bn' ? 'শর্তসাপেক্ষ (Custom Criteria)' : 'Custom Criteria'}
                      </button>
                    </div>

                    {ruleMode === 'min_gpa' && (
                      <div className="flex items-center gap-4 mt-2.5 bg-[var(--color-brand-light)] p-2.5 rounded-lg border border-[var(--color-brand-ring)]">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[var(--color-brand)] font-medium">{language === 'bn' ? 'ন্যূনতম GPA:' : 'Min GPA:'}</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="5"
                            value={minGpa}
                            onChange={(e) => setMinGpa(parseFloat(e.target.value) || 0)}
                            className="w-16 bg-white border border-[var(--color-brand-ring)] rounded-md px-2 py-1 text-center font-bold text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[var(--color-brand)] font-medium">{language === 'bn' ? 'সর্বোচ্চ ফেল বিষয়:' : 'Max Fails Allowed:'}</span>
                          <input
                            type="number"
                            min="0"
                            max="5"
                            value={maxFailedSubjects}
                            onChange={(e) => setMaxFailedSubjects(parseInt(e.target.value, 10) || 0)}
                            className="w-16 bg-white border border-[var(--color-brand-ring)] rounded-md px-2 py-1 text-center font-bold text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Roll Assignment Mode */}
                  <div>
                    <span className="block font-semibold text-slate-700 mb-2">
                      {language === 'bn' ? 'নতুন রোল নম্বর বরাদ্দ পদ্ধতি:' : 'New Roll Number Assignment:'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleRollModeChange('merit')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          rollMode === 'merit'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        <Award size={14} />
                        <span>{language === 'bn' ? 'মেধানুযায়ী (১, ২, ৩...)' : 'By Exam Merit'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRollModeChange('keep_existing')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          rollMode === 'keep_existing'
                            ? 'bg-slate-700 text-white border-slate-700'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        <RefreshCw size={14} />
                        <span>{language === 'bn' ? 'পূর্বের রোল অপরিবর্তিত' : 'Keep Existing Rolls'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRollModeChange('manual')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border transition-all ${
                          rollMode === 'manual'
                            ? 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        <Sliders size={14} />
                        <span>{language === 'bn' ? 'ম্যানুয়াল / কাস্টম' : 'Manual Editing'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Eligibility guard (31 Dec 2026): one promotion per
                  student per target year; did-not-sit students are
                  not listed. Say who was kept out and why. */}
              {(excludedStudents.alreadyPromoted.length > 0 || excludedStudents.didNotSit.length > 0) && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 leading-relaxed space-y-1">
                    {excludedStudents.alreadyPromoted.length > 0 && (
                      <p>
                        <span className="font-semibold">
                          {language === 'bn'
                            ? `${formatNumber(excludedStudents.alreadyPromoted.length, language)} জন এই শিক্ষাবর্ষে (${formatNumber(targetAcademicYear, language)}) ইতিমধ্যে প্রমোশন পেয়েছে — তালিকায় রাখা হয়নি, আবার প্রমোশন হবে না: `
                            : `${excludedStudents.alreadyPromoted.length} student(s) already promoted for ${targetAcademicYear} — kept out of this list: `}
                        </span>
                        {excludedStudents.alreadyPromoted.map(s => (language === 'bn' && s.nameBn) || s.name).join(', ')}
                      </p>
                    )}
                    {excludedStudents.didNotSit.length > 0 && (
                      <p>
                        <span className="font-semibold">
                          {language === 'bn'
                            ? `${formatNumber(excludedStudents.didNotSit.length, language)} জন পরীক্ষা দেয়নি (৩-এর বেশি বিষয়ে অনুপস্থিত) — তালিকায় রাখা হয়নি: `
                            : `${excludedStudents.didNotSit.length} student(s) did not sit the exam — kept out of this list: `}
                        </span>
                        {excludedStudents.didNotSit.map(s => (language === 'bn' && s.nameBn) || s.name).join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Double-promotion repair (31 Dec 2026): who moved
                  twice in one target year, where they are now and
                  where the first promotion had placed them. One
                  confirmation brings them all back. */}
              {/* Red only while someone is left to bring back. The
                  manual-check list and the result message get
                  their own boxes, so a finished repair never
                  leaves a red warning on the page. */}
              {repairWarningVisible(repairPlan) && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 leading-relaxed space-y-1.5">
                      <>
                        <p className="font-semibold">
                          {language === 'bn'
                            ? `সতর্কতা: ${formatNumber(repairPlan.repairs.length, language)} জন একই শিক্ষাবর্ষে দুইবার প্রমোশন পেয়ে উপরের শ্রেণিতে চলে গেছে। বার্ষিক পরীক্ষার ফলাফল অনুযায়ী তাদের ঠিক জায়গা:`
                            : `Warning: ${repairPlan.repairs.length} student(s) were promoted twice in one academic year. Their right place, from the annual exam result:`}
                        </p>
                        <ul className="list-disc ps-5 space-y-0.5">
                          {repairPlan.repairs.map(r => (
                            <li key={`${r.studentId}-${r.targetAcademicYear}`}>
                              {language === 'bn'
                                ? `${r.studentName}: এখন ${r.fromClass} (রোল ${formatNumber(r.fromRoll || '—', language)}, আইডি ${formatNumber(r.fromStudentId || '—', language)}) → ফিরবে ${r.toClass} (রোল ${formatNumber(r.toRoll || '—', language)}, আইডি ${formatNumber(r.toStudentId || '—', language)})`
                                : `${r.studentName}: now ${r.fromClass} (roll ${r.fromRoll || '—'}, ID ${r.fromStudentId || '—'}) → back to ${r.toClass} (roll ${r.toRoll || '—'}, ID ${r.toStudentId || '—'})`}
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          onClick={() => setIsRepairConfirmOpen(true)}
                          disabled={isRepairing || isProcessing}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                        >
                          {isRepairing && <RefreshCw size={12} className="animate-spin" />}
                          {isRepairing
                            ? (language === 'bn' ? 'ফিরিয়ে আনা হচ্ছে, cloud-এ পাঠানো হচ্ছে…' : 'Bringing back, sending to cloud…')
                            : (language === 'bn' ? 'ভুল প্রমোশন ফিরিয়ে আনুন' : 'Bring back wrong promotions')}
                        </button>
                      </>
                  </div>
                </div>
              )}
              {repairBlockedVisible(repairPlan) && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="flex-1 min-w-0 leading-relaxed">
                    <span className="font-semibold">
                      {language === 'bn'
                        ? `বাকি আছে: ${formatNumber(repairPlan.blocked.length, language)} জনকে নিজে থেকে ফেরানো যাবে না, হাতে দেখতে হবে — `
                        : `Still to check by hand: ${repairPlan.blocked.length} student(s) cannot be brought back automatically — `}
                    </span>
                    {repairPlan.blocked.map(b => `${b.studentName} (${b.reason})`).join(', ')}
                  </p>
                </div>
              )}
              {repairMessage && (
                <div className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${repairMessageOk
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                  {repairMessageOk
                    ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    : <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />}
                  <p className="flex-1 min-w-0 leading-relaxed font-semibold">{repairMessage}</p>
                </div>
              )}

              {/* Retained roll/ID repair: duplicate rolls per
                  class, who is retained, and the one button that
                  moves retained roll/ID after promoted-in. */}
              {retainedPlan.repairs.length > 0 && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 leading-relaxed space-y-1.5">
                    <p className="font-semibold">
                      {language === 'bn'
                        ? 'সতর্কতা: বহাল থাকা ছাত্রদের পুরোনো রোল রয়ে যাওয়ায় একই শ্রেণিতে একই রোল দুইজনের হয়ে গেছে। বহালদের রোল ও আইডি প্রমোশন পেয়ে আসাদের পরে বসবে:'
                        : 'Warning: retained students kept old rolls, so one class has duplicate rolls. Retained roll and ID will move after the promoted-in students:'}
                    </p>
                    {retainedPlan.duplicates.map(d => (
                      <p key={d.classLevel}>
                        {language === 'bn'
                          ? `${d.classLevel}: রোল ${d.rolls.map(r => formatNumber(r, language)).join(', ')} দুইজনের — ${d.students.map(x => `${x.studentName}${x.isRetained ? ' (বহাল)' : ''}`).join(', ')}`
                          : `${d.classLevel}: roll ${d.rolls.join(', ')} held by two — ${d.students.map(x => `${x.studentName}${x.isRetained ? ' (retained)' : ''}`).join(', ')}`}
                      </p>
                    ))}
                    <ul className="list-disc ps-5 space-y-0.5">
                      {retainedPlan.repairs.map(r => (
                        <li key={r.studentId}>
                          {language === 'bn'
                            ? `${r.studentName} (${r.classLevel}${r.isRetained ? ', বহাল' : ''}): রোল ${formatNumber(r.fromRoll || '—', language)} → ${formatNumber(r.toRoll, language)}, আইডি ${formatNumber(r.fromStudentId || '—', language)} → ${formatNumber(r.toStudentId || '—', language)}`
                            : `${r.studentName} (${r.classLevel}${r.isRetained ? ', retained' : ''}): roll ${r.fromRoll || '—'} → ${r.toRoll}, ID ${r.fromStudentId || '—'} → ${r.toStudentId || '—'}`}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => setIsRetainedConfirmOpen(true)}
                      disabled={isRetainedRepairing || isProcessing}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      {isRetainedRepairing && <RefreshCw size={12} className="animate-spin" />}
                      {isRetainedRepairing
                        ? (language === 'bn' ? 'ঠিক করা হচ্ছে, cloud-এ পাঠানো হচ্ছে…' : 'Fixing, sending to cloud…')
                        : (language === 'bn' ? 'রোল ও ID ঠিক করুন' : 'Fix roll and ID')}
                    </button>
                  </div>
                </div>
              )}
              {retainedPlan.blocked.length > 0 && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="flex-1 min-w-0 leading-relaxed">
                    <span className="font-semibold">
                      {language === 'bn'
                        ? `বাকি আছে: ${formatNumber(retainedPlan.blocked.length, language)} জনের রোল নিজে থেকে ঠিক করা যাবে না, হাতে দেখতে হবে — `
                        : `Still to check by hand: ${retainedPlan.blocked.length} roll(s) cannot be fixed automatically — `}
                    </span>
                    {retainedPlan.blocked.map(b => `${b.studentName} (${b.classLevel}: ${b.reason})`).join(', ')}
                  </p>
                </div>
              )}
              {retainedMessage && (
                <div className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${retainedMessageOk
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                  {retainedMessageOk
                    ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    : <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />}
                  <p className="flex-1 min-w-0 leading-relaxed font-semibold">{retainedMessage}</p>
                </div>
              )}

              {/* Roll-gap repair: current order kept, gap closes,
                  ID unchanged. */}
              {gapPlan.repairs.length > 0 && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 leading-relaxed space-y-1.5">
                    <p className="font-semibold">
                      {language === 'bn'
                        ? 'রোলে ফাঁক আছে। ক্রম একই থাকবে, শুধু ফাঁক বন্ধ হয়ে রোল ধারাবাহিক হবে (১, ২, ৩...), কারো আইডি বদলাবে না:'
                        : 'Rolls have gaps. Order stays the same, only the gap closes so rolls run 1, 2, 3...; no ID changes:'}
                    </p>
                    <ul className="list-disc ps-5 space-y-0.5">
                      {gapPlan.repairs.map(r => (
                        <li key={r.studentId}>
                          {language === 'bn'
                            ? `${r.studentName} (${r.classLevel}): রোল ${formatNumber(r.fromRoll || '—', language)} → ${formatNumber(r.toRoll, language)}, আইডি ${formatNumber(r.studentIdPublic || '—', language)} আগেরটাই`
                            : `${r.studentName} (${r.classLevel}): roll ${r.fromRoll || '—'} → ${r.toRoll}, ID ${r.studentIdPublic || '—'} unchanged`}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => setIsGapConfirmOpen(true)}
                      disabled={isGapRepairing || isProcessing}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      {isGapRepairing && <RefreshCw size={12} className="animate-spin" />}
                      {isGapRepairing
                        ? (language === 'bn' ? 'ঠিক করা হচ্ছে, cloud-এ পাঠানো হচ্ছে…' : 'Fixing, sending to cloud…')
                        : (language === 'bn' ? 'রোলের ফাঁক বন্ধ করুন' : 'Close roll gaps')}
                    </button>
                  </div>
                </div>
              )}
              {gapPlan.blocked.length > 0 && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="flex-1 min-w-0 leading-relaxed">
                    <span className="font-semibold">
                      {language === 'bn'
                        ? `বাকি আছে: ${formatNumber(gapPlan.blocked.length, language)} জনের রোল নেই, হাতে দেখতে হবে — `
                        : `Still to check by hand: ${gapPlan.blocked.length} student(s) have no roll — `}
                    </span>
                    {gapPlan.blocked.map(b => `${b.studentName} (${b.classLevel}: ${b.reason})`).join(', ')}
                  </p>
                </div>
              )}
              {gapMessage && (
                <div className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${gapMessageOk
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                  {gapMessageOk
                    ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    : <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />}
                  <p className="flex-1 min-w-0 leading-relaxed font-semibold">{gapMessage}</p>
                </div>
              )}

              {/* Summary Stats Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <span className="text-slate-500 block">{language === 'bn' ? 'মোট শিক্ষার্থী' : 'Total Students'}</span>
                  <span className="text-lg font-extrabold text-slate-800">{formatNumber(stats.total, language)}</span>
                </div>
                <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200">
                  <span className="text-emerald-800 font-semibold block">{language === 'bn' ? 'পরীক্ষায় উত্তীর্ণ' : 'Passed'}</span>
                  <span className="text-lg font-extrabold text-emerald-700">
                    {formatNumber(stats.passed, language)}
                    <span className="text-xs font-normal text-emerald-600 ml-1">
                      ({stats.total > 0 ? Math.round((stats.passed / stats.total) * 100) : 0}%)
                    </span>
                  </span>
                </div>
                <div className="bg-rose-50/70 p-3 rounded-xl border border-rose-200">
                  <span className="text-rose-800 font-semibold block">{language === 'bn' ? 'অনুত্তীর্ণ (ফেল)' : 'Failed'}</span>
                  <span className="text-lg font-extrabold text-rose-700">{formatNumber(stats.failed, language)}</span>
                </div>
                <div className="bg-[var(--color-brand-light)]/70 p-3 rounded-xl border border-[var(--color-brand-ring)]">
                  <span className="text-[var(--color-brand)] font-semibold block">{language === 'bn' ? 'উত্তীর্ণ হবে' : 'To Promote'}</span>
                  <span className="text-lg font-extrabold text-[var(--color-brand)]">{formatNumber(stats.promoteCount, language)}</span>
                </div>
                <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200">
                  <span className="text-amber-800 font-semibold block">{language === 'bn' ? 'একই শ্রেণিতে থাকবে' : 'To Retain'}</span>
                  <span className="text-lg font-extrabold text-amber-700">{formatNumber(stats.retainCount, language)}</span>
                </div>
                <div className="bg-purple-50/70 p-3 rounded-xl border border-purple-200">
                  <span className="text-purple-800 font-semibold block">{language === 'bn' ? 'সমাপনী সম্পন্ন' : 'Graduating'}</span>
                  <span className="text-lg font-extrabold text-purple-700">{formatNumber(stats.graduateCount, language)}</span>
                </div>
              </div>

              {/* Table Toolbar & Search */}
              <div className="bg-white rounded-t-xl border border-b-0 border-slate-200 p-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs">
                {/* Search */}
                <div className="relative w-full sm:w-64">
                  <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder={language === 'bn' ? 'নাম বা রোল দিয়ে খুঁজুন...' : 'Search student or roll...'}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:ring-1 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 mr-1 flex items-center gap-1">
                    <Filter size={13} /> {language === 'bn' ? 'ফিল্টার:' : 'Filter:'}
                  </span>
                  {(['all', 'promoted', 'retained', 'passed', 'failed'] as const).map(f => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFilterAction(f)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-all ${
                        filterAction === f
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f === 'all' ? (language === 'bn' ? 'সকল' : 'All') :
                       f === 'promoted' ? (language === 'bn' ? 'উত্তীর্ণ' : 'Promoted') :
                       f === 'retained' ? (language === 'bn' ? 'বহাল' : 'Retained') :
                       f === 'passed' ? (language === 'bn' ? 'পাস' : 'Passed') :
                       (language === 'bn' ? 'ফেল' : 'Failed')}
                    </button>
                  ))}
                </div>

                {/* Quick Batch Actions */}
                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={handlePromoteAllPassed}
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-md font-semibold text-xs transition-colors"
                  >
                    {language === 'bn' ? 'পাসকৃতদের নির্বাচন' : 'Select All Passed'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePromoteAll}
                    className="px-2.5 py-1 bg-[var(--color-brand-light)] hover:bg-[var(--color-brand-light)] text-[var(--color-brand)] border border-[var(--color-brand-ring)] rounded-md font-semibold text-xs transition-colors"
                  >
                    {language === 'bn' ? 'সবাইকে উত্তরণ' : 'Promote All'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRetainAll}
                    className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-300 rounded-md font-semibold text-xs transition-colors"
                  >
                    {language === 'bn' ? 'সবাইকে বহাল' : 'Retain All'}
                  </button>
                </div>
              </div>

              {/* Student Promotion Interactive Table */}
              <div className="bg-white rounded-b-xl border border-slate-200 overflow-x-auto">
                {displayItems.length === 0 ? (
                  <div className="py-12 text-center text-slate-500">
                    <Users size={32} className="mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-sm">{language === 'bn' ? 'কোন শিক্ষার্থী পাওয়া যায়নি' : 'No students found'}</p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/90 text-slate-700 font-semibold border-b border-slate-200 uppercase tracking-wider">
                        <SortableHeader label={language === 'bn' ? 'মেধা' : 'Rank'} sortKey="rank" sort={tableSort} onSort={key => setTableSort(prev => nextSort(prev, key))} isBn={language === 'bn'} className="py-3 px-3 text-center w-12" />
                        <SortableHeader label={language === 'bn' ? 'রোল' : 'Roll'} sortKey="roll" sort={tableSort} onSort={key => setTableSort(prev => nextSort(prev, key))} isBn={language === 'bn'} className="py-3 px-3 w-16 text-center" />
                        <th className="py-3 px-4">{language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                        <th className="py-3 px-3 text-center">{language === 'bn' ? 'মোট প্রাপ্ত' : 'Obtained'}</th>
                        <th className="py-3 px-3 text-center">{language === 'bn' ? 'GPA ও গ্রেড' : 'GPA & Grade'}</th>
                        <th className="py-3 px-3 text-center">{language === 'bn' ? 'ফলাফল' : 'Result'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'উত্তরণ পদক্ষেপ (Action)' : 'Promotion Action'}</th>
                        <SortableHeader label={language === 'bn' ? 'নতুন রোল' : 'New Roll'} sortKey="newRoll" sort={tableSort} onSort={key => setTableSort(prev => nextSort(prev, key))} isBn={language === 'bn'} className="py-3 px-3 text-center w-24 bg-emerald-50/70 text-emerald-900" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayItems.map((item) => {
                        const perf = item.examSummary;
                        const isPassed = perf ? perf.isPassed : true;
                        const isActionPromote = item.action === 'PROMOTE';
                        const isActionRetain = item.action === 'RETAIN';
                        const isActionGraduate = item.action === 'GRADUATE';

                        return (
                          <tr 
                            key={item.studentId}
                            className={`hover:bg-slate-50 transition-colors ${
                              isActionPromote ? 'bg-emerald-50/20' : 
                              isActionRetain ? 'bg-amber-50/20' : 
                              isActionGraduate ? 'bg-purple-50/20' : ''
                            }`}
                          >
                            {/* Merit Rank */}
                            <td className="py-2.5 px-3 text-center font-bold text-slate-700">
                              {perf ? (
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs ${
                                  perf.meritRank === 1 ? 'bg-amber-400 text-amber-950 font-black' :
                                  perf.meritRank === 2 ? 'bg-slate-300 text-slate-800 font-bold' :
                                  perf.meritRank === 3 ? 'bg-amber-600 text-white font-bold' :
                                  'text-slate-600'
                                }`}>
                                  {formatNumber(perf.meritRank, language)}
                                </span>
                              ) : '-'}
                            </td>

                            {/* Current Roll */}
                            <td className="py-2.5 px-3 text-center font-semibold text-slate-600">
                              {item.currentRoll ? formatNumber(item.currentRoll, language) : '-'}
                            </td>

                            {/* Name & ID */}
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              <div>
                                <span className="font-bold">
                                  {language === 'bn' && item.student.nameBn ? item.student.nameBn : item.student.name}
                                </span>
                                {language !== 'bn' && showSecondName(item.student.name, item.student.nameBn) && (
                                  <span className="block text-[11px] text-slate-500 font-normal">{item.student.nameBn}</span>
                                )}
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  ID: {item.student.studentId || item.student.id.substring(0, 8)}
                                </span>
                              </div>
                            </td>

                            {/* Total Obtained */}
                            <td className="py-2.5 px-3 text-center">
                              {perf && perf.totalFullMarks > 0 ? (
                                <div>
                                  <span className="font-bold text-slate-800">
                                    {formatNumber(perf.totalObtained, language)}
                                  </span>
                                  <span className="text-[10px] text-slate-400 block">
                                    /{formatNumber(perf.totalFullMarks, language)} ({formatNumber(perf.percentage, language)}%)
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            {/* GPA & Grade */}
                            <td className="py-2.5 px-3 text-center font-bold">
                              {perf && perf.totalFullMarks > 0 ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="text-slate-800">{formatNumber(perf.gpa.toFixed(2), language)}</span>
                                  <span className={`px-1.5 py-0.2 rounded-xs text-[11px] font-bold ${
                                    perf.overallGrade === 'A+' ? 'bg-emerald-100 text-emerald-800' :
                                    perf.overallGrade === 'F' ? 'bg-rose-100 text-rose-800' :
                                    'bg-[var(--color-brand-light)] text-[var(--color-brand)]'
                                  }`}>
                                    {perf.overallGrade}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            {/* Result & Fail info */}
                            <td className="py-2.5 px-3 text-center">
                              {item.promotionBlock === 'no_marks_entered' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                                  <AlertCircle size={12} />
                                  <span>{language === 'bn' ? 'নম্বর ওঠেনি — সিদ্ধান্ত বাকি' : 'No marks entered — decision pending'}</span>
                                </span>
                              ) : perf && perf.totalFullMarks > 0 ? (
                                isPassed ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                                    <CheckCircle2 size={12} />
                                    <span>{language === 'bn' ? 'পাস' : 'Passed'}</span>
                                  </span>
                                ) : (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
                                      <AlertCircle size={12} />
                                      <span>{language === 'bn' ? 'ফেল' : 'Failed'} ({formatNumber(perf.failedSubjectCount, language)})</span>
                                    </span>
                                    {perf.failedSubjectNames && perf.failedSubjectNames.length > 0 && (
                                      <span className="text-[10px] text-rose-600 mt-0.5 max-w-[130px] truncate" title={perf.failedSubjectNames.join(', ')}>
                                        {perf.failedSubjectNames.join(', ')}
                                      </span>
                                    )}
                                  </div>
                                )
                              ) : (
                                <span className="text-slate-400 text-xs">{language === 'bn' ? 'মূল্যায়নহীন' : 'Unrated'}</span>
                              )}
                            </td>

                            {/* Action selector */}
                            <td className="py-2.5 px-4 text-center">
                              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                                <button
                                  type="button"
                                  onClick={() => setStudentAction(item.studentId, 'PROMOTE')}
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                                    isActionPromote
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                  title={language === 'bn' ? 'পরবর্তী শ্রেণিতে উত্তীর্ণ করুন' : 'Promote to next class'}
                                >
                                  {language === 'bn' ? 'উত্তীর্ণ' : 'Promote'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setStudentAction(item.studentId, 'RETAIN')}
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                                    isActionRetain
                                      ? 'bg-amber-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                  title={language === 'bn' ? 'একই শ্রেণিতে বহাল রাখুন' : 'Retain in same class'}
                                >
                                  {language === 'bn' ? 'বহাল' : 'Retain'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setStudentAction(item.studentId, 'GRADUATE')}
                                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                                    isActionGraduate
                                      ? 'bg-purple-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                  title={language === 'bn' ? 'সমাপনী উত্তীর্ণ (গ্র্যাজুয়েট)' : 'Graduate'}
                                >
                                  🎓
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setStudentAction(item.studentId, 'SKIP')}
                                  className={`px-2 py-1 rounded-md text-xs font-semibold transition-all ${
                                    item.action === 'SKIP'
                                      ? 'bg-slate-700 text-white'
                                      : 'text-slate-400 hover:text-slate-700'
                                  }`}
                                  title={language === 'bn' ? 'বাদ দিন' : 'Skip'}
                                >
                                  ✕
                                </button>
                              </div>
                            </td>

                            {/* New Roll Number Input */}
                            <td className="py-2.5 px-3 text-center bg-emerald-50/30">
                              {isActionPromote ? (
                                <input
                                  type="text"
                                  value={item.newRoll || ''}
                                  onChange={(e) => updateStudentNewRoll(item.studentId, e.target.value)}
                                  className="w-16 mx-auto bg-white border border-emerald-300 rounded-md px-2 py-1 text-center font-bold text-emerald-900 text-xs focus:ring-2 focus:ring-emerald-500"
                                  placeholder="Roll"
                                />
                              ) : isActionRetain ? (
                                <span className="text-amber-800 font-semibold text-xs">
                                  {item.newRoll ? formatNumber(item.newRoll, language) : '-'} ({language === 'bn' ? 'বহাল' : 'Retained'})
                                </span>
                              ) : isActionGraduate ? (
                                <span className="text-purple-700 font-bold text-xs">
                                  {language === 'bn' ? 'সমাপ্ত' : 'Alumni'}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Bottom Action Footer */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="text-xs text-slate-600">
                  <span>
                    {language === 'bn'
                      ? `মোট ${formatNumber(stats.total, language)} জন শিক্ষার্থীর মধ্যে ${formatNumber(stats.promoteCount, language)} জন পরবর্তী শ্রেণি (${targetClass === 'GRADUATE' ? 'সমাপনী' : targetClass}) তে উত্তীর্ণ হবে।`
                      : `Promoting ${stats.promoteCount} of ${stats.total} students from ${sourceClass} to ${targetClass}.`}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    onClick={onClose}
                    className="text-xs"
                  >
                    {t('cancel')}
                  </Button>

                  <Button
                    onClick={() => setIsConfirmOpen(true)}
                    disabled={stats.promoteCount === 0 && stats.graduateCount === 0 && stats.retainCount === 0}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 text-sm flex items-center gap-2"
                  >
                    <CheckCircle2 size={18} />
                    <span>
                      {language === 'bn' ? 'শ্রেণি উত্তরণ নিশ্চিত করুন' : 'Confirm & Execute Promotion'}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* VIEW: Promotion History Tab */}
          {activeView === 'history' && (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-800 text-base">
                    {language === 'bn' ? 'পূর্ববর্তী শ্রেণি উত্তরণের ইতিহাস ও গেজেট' : 'Past Promotion History & Gazettes'}
                  </h4>
                </div>

                {promotionHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearHistoryConfirm(true)}
                    className="text-xs text-rose-600 hover:text-rose-800 font-semibold"
                  >
                    {language === 'bn' ? 'ইতিহাস মুছে ফেলুন' : 'Clear History'}
                  </button>
                )}
              </div>

              {/* Attendance-register list PDF: roll, ID, name,
                  father, mother, mobile — class + year + scope. */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                <div>
                  <h5 className="font-bold text-slate-800 text-sm">
                    {language === 'bn' ? 'হাজিরা খাতার জন্য ছাত্র তালিকা (PDF)' : 'Student List for Attendance Register (PDF)'}
                  </h5>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {language === 'bn'
                      ? 'রোল, আইডি, নাম, বাবার নাম, মায়ের নাম, মোবাইল নম্বর ও জন্ম তারিখ — রোলের ক্রমে।'
                      : 'Roll, ID, name, father, mother, mobile and birth date — in roll order.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                    {language === 'bn' ? 'শ্রেণি' : 'Class'}
                    <select
                      value={effectiveListClass}
                      onChange={(e) => setListClass(e.target.value)}
                      className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 bg-white min-w-32"
                    >
                      {classes.map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                    {language === 'bn' ? 'শিক্ষাবর্ষ' : 'Academic Year'}
                    <select
                      value={effectiveListYear}
                      onChange={(e) => setListYear(e.target.value)}
                      className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 bg-white min-w-28"
                    >
                      {listYearOptions.map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setListScope('all')}
                      className={`px-3 py-2 rounded-md text-xs font-semibold transition-all ${listScope === 'all' ? 'bg-[var(--color-brand)] text-white' : 'text-slate-600 hover:text-slate-900'}`}
                    >
                      {language === 'bn' ? 'সবাই (উত্তীর্ণ + বহাল)' : 'All (promoted + retained)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setListScope('promoted')}
                      className={`px-3 py-2 rounded-md text-xs font-semibold transition-all ${listScope === 'promoted' ? 'bg-[var(--color-brand)] text-white' : 'text-slate-600 hover:text-slate-900'}`}
                    >
                      {language === 'bn' ? 'শুধু উত্তীর্ণ' : 'Promoted only'}
                    </button>
                  </div>
                  <Button
                    onClick={handleDownloadList}
                    disabled={listRows.length === 0 || isDownloadingList}
                    className="bg-[var(--color-brand)] hover:opacity-90 text-white text-sm font-semibold px-4 py-2 flex items-center gap-2 disabled:opacity-50 w-full sm:w-auto justify-center"
                  >
                    <Download size={16} />
                    <span>
                      {isDownloadingList
                        ? (language === 'bn' ? 'PDF তৈরি হচ্ছে…' : 'Creating PDF…')
                        : `${language === 'bn' ? 'তালিকা ডাউনলোড করুন' : 'Download List'} (${formatNumber(listRows.length, language)}${language === 'bn' ? ' জন' : ''})`}
                    </span>
                  </Button>
                </div>
                {listRows.length === 0 && (
                  <p className="text-xs text-amber-700">
                    {language === 'bn'
                      ? 'এই শ্রেণি ও শিক্ষাবর্ষে তালিকায় কোনো ছাত্র নেই।'
                      : 'No students in this class and academic year list.'}
                  </p>
                )}
              </div>

              {promotionHistory.length === 0 ? (
                <div className="py-16 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
                  <History size={36} className="mx-auto mb-2 text-slate-300" />
                  <p className="font-semibold text-sm">{language === 'bn' ? 'এখনো কোন শ্রেণি উত্তরণ সম্পন্ন করা হয়নি' : 'No promotion history recorded yet'}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {promotionHistory.map((rec) => (
                    <div 
                      key={rec.id}
                      className="bg-white p-4 rounded-xl border border-slate-200 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">
                            {rec.sourceClass} ➔ {rec.targetClass}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--color-brand-light)] text-[var(--color-brand)] font-semibold border border-[var(--color-brand-ring)]">
                            {rec.academicYear} ➔ {rec.targetAcademicYear}
                          </span>
                          {rec.examName && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {rec.examName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-4 text-xs text-slate-500">
                          <span>{language === 'bn' ? 'তারিখ' : 'Date'}: {promotionHistoryDateLabel(rec, language)}</span>
                          <span>•</span>
                          {promotionHistoryCounts(rec).isCorrection ? (
                            <span>{language === 'bn' ? 'ফেরানো হয়েছে' : 'Brought back'}: <strong className="text-emerald-700">{formatNumber(promotionHistoryCounts(rec).corrected, language)}{language === 'bn' ? ' জন' : ''}</strong></span>
                          ) : (
                            <>
                              <span>{language === 'bn' ? 'উত্তীর্ণ' : 'Promoted'}: <strong className="text-emerald-700">{formatNumber(rec.totalPromoted, language)}</strong></span>
                              <span>•</span>
                              <span>{language === 'bn' ? 'বহাল' : 'Retained'}: <strong className="text-amber-700">{formatNumber(rec.totalRetained, language)}</strong></span>
                            </>
                          )}
                          <span>•</span>
                          <span>{language === 'bn' ? 'কর্তৃপক্ষ' : 'By'}: {rec.promotedBy}</span>
                        </div>
                      </div>

                      <Button
                        onClick={() => setViewingGazette(rec)}
                        className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 flex items-center gap-2"
                      >
                        <Printer size={15} />
                        <span>{language === 'bn' ? 'গেজেট দেখুন ও প্রিন্ট' : 'View & Print Gazette'}</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Dialog — Phase 5: fixed to ConfirmDialog's real
          props. The old confirmText/cancelText/confirmVariant/onCancel
          props were silently ignored (tsc does not catch excess JSX
          props), so Cancel did nothing and the labels were defaults. */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title={language === 'bn' ? 'শ্রেণি উত্তরণ নিশ্চিতকরণ' : 'Confirm Bulk Class Promotion'}
        message={
          language === 'bn'
            ? `আপনি কি নিশ্চিত যে ${sourceClass} শ্রেণির ${formatNumber(stats.promoteCount, language)} জন শিক্ষার্থীকে ${targetClass} শ্রেণিতে উত্তীর্ণ এবং নতুন রোল নম্বর বরাদ্দ করতে চান? এটি শিক্ষার্থীদের শ্রেণি ও রোল আপডেট করবে এবং স্টুডেন্ট আইডি নতুন নিয়মে (শিক্ষাবর্ষ+শ্রেণি+রোল, ৬ ডিজিট) বদলে যাবে — পুরোনো আইডি দিয়ে খুঁজলেও পাওয়া যাবে, অভিভাবকের PIN বদলাবে না।`
            : `Are you sure you want to promote ${stats.promoteCount} students from ${sourceClass} to ${targetClass} for academic year ${targetAcademicYear}? This will update their class placement and roll numbers, and re-assign student IDs (year+class+roll, 6 digits) — old IDs stay searchable and guardian PINs do not change.`
        }
        confirmLabel={language === 'bn' ? 'হ্যাঁ, উত্তরণ সম্পন্ন করুন' : 'Yes, Execute Promotion'}
        cancelLabel={t('cancel')}
        variant="primary"
        isLoading={isProcessing}
        onConfirm={handleExecutePromotion}
      />

      {/* Success Modal / Action Dialog */}
      {completedRecord && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-gray-200 p-6 text-center space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 size={32} />
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                {language === 'bn' ? 'শ্রেণি উত্তরণ সফলভাবে সম্পন্ন হয়েছে!' : 'Class Promotion Completed Successfully!'}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {completedRecord.sourceClass} ➔ {completedRecord.targetClass} ({completedRecord.targetAcademicYear})
              </p>
            </div>

            {/* Job 7: honest sync state — the promotion applied on this
                device at once; the green cloud confirmation appears
                only when both background confirms land. */}
            {promotionSyncPending ? (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs text-left flex items-start gap-2">
                <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0 leading-relaxed">
                  <p className="font-semibold">
                    {isRetryingPromotion
                      ? (language === 'bn' ? 'প্রমোশনের তথ্য cloud-এ পাঠানো হচ্ছে… একটু অপেক্ষা করুন।' : 'Sending the promotion to the cloud… please wait.')
                      : (pendingPromotionError || (language === 'bn' ? 'প্রমোশনের তথ্য এই ডিভাইসে সংরক্ষিত হয়েছে, কিন্তু cloud-এ যায়নি।' : 'The promotion is saved on this device — it has not reached the cloud yet.'))}
                  </p>
                  <p className="text-amber-800">
                    {language === 'bn'
                      ? `অপেক্ষমাণ: ${queuedPromotion.recordCount}টি তথ্য শুধু এই ডিভাইসে আছে।`
                      : `Waiting: ${queuedPromotion.recordCount} record(s) are only on this device.`}
                  </p>
                </div>
                <button type="button" onClick={retryPromotionSave} disabled={isRetryingPromotion} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
                  {isRetryingPromotion && <RefreshCw size={12} className="animate-spin" />}
                  {retryButtonLabel}
                </button>
              </div>
            ) : promotionCloudConfirmed ? (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{language === 'bn' ? 'cloud-এ সংরক্ষিত হয়েছে ✓' : 'Saved to cloud ✓'}</span>
              </div>
            ) : (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{language === 'bn' ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
              </div>
            )}

            {/* ID re-assignment warnings (30 Dec 2026 rule): a student
                whose new ID could not be built safely kept the old
                ID — the office must see exactly who and why. */}
            {(completedRecord.idWarnings || []).length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs text-left space-y-1">
                <p className="font-semibold">{language === 'bn' ? 'আইডি নিয়ে সতর্কতা:' : 'Student ID warnings:'}</p>
                {(completedRecord.idWarnings || []).map((w, i) => (
                  <p key={i} className="leading-relaxed">{w}</p>
                ))}
              </div>
            )}

            {(completedRecord.skippedWarnings || []).length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs text-left space-y-1">
                <p className="font-semibold">{language === 'bn' ? 'যাদের প্রমোশন দেওয়া হয়নি:' : 'Not promoted:'}</p>
                {(completedRecord.skippedWarnings || []).map((w, i) => (
                  <p key={i} className="leading-relaxed">{w}</p>
                ))}
              </div>
            )}

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs grid grid-cols-3 gap-2">
              <div>
                <span className="text-slate-500 block">{language === 'bn' ? 'উত্তীর্ণ' : 'Promoted'}</span>
                <span className="font-extrabold text-emerald-700 text-base">{formatNumber(completedRecord.totalPromoted, language)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{language === 'bn' ? 'বহাল' : 'Retained'}</span>
                <span className="font-extrabold text-amber-700 text-base">{formatNumber(completedRecord.totalRetained, language)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{language === 'bn' ? 'সমাপ্ত' : 'Graduated'}</span>
                <span className="font-extrabold text-purple-700 text-base">{formatNumber(completedRecord.totalGraduated, language)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                onClick={() => {
                  setViewingGazette(completedRecord);
                  setCompletedRecord(null);
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 py-2.5 text-sm"
              >
                <Printer size={16} />
                <span>{language === 'bn' ? 'অফিসিয়াল উত্তরণ গেজেট প্রিন্ট করুন' : 'Print Official Promotion Gazette'}</span>
              </Button>

              <Button
                variant="outline"
                onClick={() => {
                  setCompletedRecord(null);
                  onClose();
                }}
                className="text-xs py-2 text-slate-600"
              >
                {language === 'bn' ? 'শিক্ষার্থী তালিকায় ফিরে যান' : 'Return to Student Registry'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Double-promotion repair confirmation (31 Dec 2026) */}
      <ConfirmDialog
        isOpen={isRepairConfirmOpen}
        onClose={() => setIsRepairConfirmOpen(false)}
        onConfirm={handleRepairDoublePromotion}
        title={language === 'bn' ? 'ভুল প্রমোশন ফিরিয়ে আনা' : 'Bring back wrong promotions'}
        message={
          language === 'bn'
            ? `${formatNumber(repairPlan.repairs.length, language)} জনকে বার্ষিক পরীক্ষার ফলাফল অনুযায়ী ঠিক শ্রেণি, রোল আর আইডিতে ফিরিয়ে আনা হবে। কারো নম্বর, ফি বা উপস্থিতি বদলাবে না, ভুল আইডিটা ইতিহাসে থেকে যাবে। নিশ্চিত তো?`
            : `${repairPlan.repairs.length} student(s) will go back to the right class, roll and ID from the annual exam result. Marks, fees and attendance do not change; the wrong ID stays in history. Are you sure?`
        }
        confirmLabel={language === 'bn' ? 'হ্যাঁ, ফিরিয়ে আনুন' : 'Yes, bring them back'}
        cancelLabel={t('cancel')}
        variant="primary"
        isLoading={isRepairing}
      />

      {/* Retained roll/ID repair confirmation (31 Dec 2026) */}
      <ConfirmDialog
        isOpen={isRetainedConfirmOpen}
        onClose={() => setIsRetainedConfirmOpen(false)}
        onConfirm={handleRepairRetainedRollId}
        title={language === 'bn' ? 'বহাল ছাত্রের রোল ও আইডি ঠিক করা' : 'Fix retained roll and ID'}
        message={
          language === 'bn'
            ? `${formatNumber(retainedPlan.repairs.length, language)} জন বহাল ছাত্রের রোল ও আইডি প্রমোশন পেয়ে আসা ছাত্রদের পরে বসানো হবে। কারো নম্বর, ফি, উপস্থিতি বা অভিভাবকের PIN বদলাবে না, পুরোনো আইডিটা ইতিহাসে থেকে যাবে। নিশ্চিত তো?`
            : `${retainedPlan.repairs.length} retained student(s) will get roll and ID after the promoted-in students. Marks, fees, attendance and guardian PIN do not change; the old ID stays in history. Are you sure?`
        }
        confirmLabel={language === 'bn' ? 'হ্যাঁ, ঠিক করুন' : 'Yes, fix them'}
        cancelLabel={t('cancel')}
        variant="primary"
        isLoading={isRetainedRepairing}
      />

      {/* Roll-gap repair confirmation (31 Dec 2026) */}
      <ConfirmDialog
        isOpen={isGapConfirmOpen}
        onClose={() => setIsGapConfirmOpen(false)}
        onConfirm={handleRepairRollGap}
        title={language === 'bn' ? 'রোলের ফাঁক বন্ধ করা' : 'Close roll gaps'}
        message={
          language === 'bn'
            ? `${formatNumber(gapPlan.repairs.length, language)} জনের রোল ক্রম ঠিক রেখে ধারাবাহিক করা হবে। কারো আইডি, নম্বর, ফি বা উপস্থিতি বদলাবে না। নিশ্চিত তো?`
            : `${gapPlan.repairs.length} roll(s) will be made sequential, keeping the current order. No ID, marks, fees or attendance change. Are you sure?`
        }
        confirmLabel={language === 'bn' ? 'হ্যাঁ, ঠিক করুন' : 'Yes, fix them'}
        cancelLabel={t('cancel')}
        variant="primary"
        isLoading={isGapRepairing}
      />

      {/* Clear History Confirmation */}
      <ConfirmDialog
        isOpen={showClearHistoryConfirm}
        onClose={() => setShowClearHistoryConfirm(false)}
        onConfirm={() => {
          clearPromotionHistory();
          setShowClearHistoryConfirm(false);
        }}
        title={language === 'bn' ? 'ইতিহাস মুছে ফেলার নিশ্চিতকরণ' : 'Clear History Confirmation'}
        message={language === 'bn' ? 'আপনি কি নিশ্চিত যে সকল উত্তরণ ইতিহাস মুছে ফেলতে চান?' : 'Clear all promotion history?'}
        confirmLabel={language === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Clear'}
        cancelLabel={language === 'bn' ? 'বাতিল' : 'Cancel'}
        variant="danger"
      />

      {/* Gazette Modal */}
      {viewingGazette && (
        <PromotionGazetteModal
          record={viewingGazette}
          onClose={() => setViewingGazette(null)}
        />
      )}
    </>
  );
};
