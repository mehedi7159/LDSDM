import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Exam, ExamSubjectAssignment, ExamStatus } from '../types';
import { Button } from './ui/Button';
import {
  Plus,
  Trash2,
  Edit2,
  X,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Archive,
  Lock,
  Layers,
  BookOpen,
  Search,
  CheckCheck,
  ShieldAlert
} from 'lucide-react';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { UnconfirmedBadge } from './ui/UnconfirmedBadge';
import { EXAMS_CLOUD_FAILURE_MESSAGE, ASSIGNMENTS_CLOUD_FAILURE_MESSAGE, MARK_ENTRY_CLOUD_FAILURE_MESSAGE, RETRY_LABEL } from '../services/cloudConfirm';
import { PageHeader } from './ui/PageHeader';
import { SectionCard } from './ui/SectionCard';
import { EmptyState } from './ui/EmptyState';
import { useTheme } from '../context/ThemeContext';
import { validateExamFinalization } from '../services/examValidation';
import { examSubjectComponentMarks, scheduledExamSubjectIds } from '../services/examService';
import { examMarksProgress, validateExamWeights } from '../services/examProgress';
import { amountFor, isFeeTypeEnabled } from '../services/feeTypes';

export const ExamManager = () => {
  const { 
    exams,
    addExam,
    updateExam,
    archiveExam,
    finalizeExam,
    deleteExam,
    classes,
    subjects,
    academicYears,
    classSubjectAssignments,
    examSubjectAssignments,
    scheduleExamSubject,
    archiveExamSubject,
    confirmExamsCloudSync,
    confirmExamSubjectAssignmentsCloudSync,
    confirmMarkEntryEnabledCloudSync,
    isRecordUnconfirmed,
    marks,
    students,
    teachers = [],
    feeTypes = [],
    feeStructures = [],
    t,
    language,
    hasPermission,
    isOwnerAdmin,
    markEntryEnabled,
    setMarkEntryEnabled
  } = useApp();
  const { showToast } = useTheme();

  const [selectedYearId, setSelectedYearId] = useState<string>(
    academicYears.find(y => y.isCurrent)?.id || academicYears[0]?.id || ''
  );
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ExamStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Active modal/tab states
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [schedulingExam, setSchedulingExam] = useState<Exam | null>(null);
  const [examToFinalize, setExamToFinalize] = useState<Exam | null>(null);
  const [examToDelete, setExamToDelete] = useState<Exam | null>(null);
  const [expandedExamId, setExpandedExamId] = useState<string | null>(null);
  // ওজন সেটিংস (16 Dec 2026): তিন সাময়িক মিলিয়ে বার্ষিক ফল। ডিফল্ট
  // বন্ধ — অধ্যক্ষ চালু করে ওজন না বসালে হিসাব আগের মতোই।
  const [weightExamId, setWeightExamId] = useState<string>('');
  const [weightEnabled, setWeightEnabled] = useState(false);
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});
  const [weightError, setWeightError] = useState<string | null>(null);
  const weightExam = exams.find(e => e.id === weightExamId) || null;
  const openWeightSettings = (examId: string) => {
    const exam = exams.find(e => e.id === examId);
    setWeightExamId(examId);
    setWeightEnabled(!!exam?.enableContributions);
    setWeightInputs(Object.fromEntries((exam?.contributions || []).map(c => [c.examId, String(c.percentage)])));
    setWeightError(null);
  };
  const saveWeightSettings = () => {
    if (!weightExam) return;
    const contributions = Object.entries(weightInputs)
      .map(([examId, v]) => ({ examId, percentage: Number(v) || 0 }))
      .filter(c => c.percentage > 0);
    const check = validateExamWeights(contributions);
    if (weightEnabled && !check.ok) { setWeightError(check.error || 'ওজন ঠিক নেই'); return; }
    const saved = updateExam({
      ...weightExam,
      enableContributions: weightEnabled && contributions.length > 0,
      contributions: weightEnabled ? contributions : [],
    });
    if (saved.error || !saved.exam) { setWeightError(saved.error || 'সংরক্ষণ হয়নি'); return; }
    setWeightError(null);
    confirmExamsInBackground(saved.exams, saved.exam.id);
    showToast({ type: 'success', title: 'ওজন সেটিংস সংরক্ষিত', message: 'ডিভাইসে সংরক্ষিত — cloud-এ যাচ্ছে…' });
  };

  // 7 Nov 2026 Job 2 (instant save): background-confirm state. The
  // pending list is what Retry re-confirms; the banner hides once
  // isRecordUnconfirmed turns false for the saved record.
  const [pendingExamSave, setPendingExamSave] = useState<Exam[] | null>(null);
  const [pendingExamId, setPendingExamId] = useState<string | null>(null);
  const [pendingExamError, setPendingExamError] = useState<string | null>(null);
  const [isRetryingExam, setIsRetryingExam] = useState(false);
  const [examSaveNote, setExamSaveNote] = useState(false);
  const [pendingAssignmentSave, setPendingAssignmentSave] = useState<ExamSubjectAssignment[] | null>(null);
  const [pendingAssignmentId, setPendingAssignmentId] = useState<string | null>(null);
  const [pendingAssignmentError, setPendingAssignmentError] = useState<string | null>(null);
  const [isRetryingAssignment, setIsRetryingAssignment] = useState(false);
  const [assignmentSaveError, setAssignmentSaveError] = useState<string | null>(null);

  // 7 Nov 2026 Job 7 (instant save): the master mark-entry switch used
  // to toast instant success with no cloud confirm at all. The toggle
  // still applies locally at once; the confirm runs in the BACKGROUND
  // and the green toast appears ONLY when it lands.
  const [pendingMarkEntryValue, setPendingMarkEntryValue] = useState<boolean | null>(null);
  const [pendingMarkEntryError, setPendingMarkEntryError] = useState<string | null>(null);
  const [isRetryingMarkEntry, setIsRetryingMarkEntry] = useState(false);
  const [isTogglingMarkEntry, setIsTogglingMarkEntry] = useState(false);

  // New/Edit Exam Form State
  const [formData, setFormData] = useState<Partial<Exam>>({
    name: '',
    nameBn: '',
    academicYear: academicYears.find(y => y.isCurrent)?.name || new Date().getFullYear().toString(),
    category: 'Term',
    status: 'SCHEDULED',
    startDate: '',
    endDate: '',
    description: '',
    classIds: []
  });

  // Exam-fee prefill (2 Nov 2026): exams carry no class in this app, so a
  // new exam defaults to the institute's standard exam amount from the
  // fee-types model (first class structure with an exam amount, when the
  // exam type is enabled). Fully editable per exam; blank/0 means no
  // exam-fee pending for that exam. Applied once per create session so
  // clearing the field by hand is never undone (the key resets on save).
  const standardExamFee = React.useMemo(() => {
    if (!isFeeTypeEnabled(feeTypes, 'exam')) return undefined;
    for (const st of feeStructures) {
      const amt = amountFor(st, 'exam');
      if (amt > 0) return amt;
    }
    return undefined;
  }, [feeTypes, feeStructures]);
  const examFeePrefillKey = React.useRef('');
  React.useEffect(() => {
    if (editingExamId) { examFeePrefillKey.current = `edit:${editingExamId}`; return; }
    if (examFeePrefillKey.current === 'new') return;
    examFeePrefillKey.current = 'new';
    if (standardExamFee !== undefined) {
      setFormData(prev => (prev.examFee === undefined ? { ...prev, examFee: standardExamFee } : prev));
    }
  }, [editingExamId, standardExamFee]);

  const filteredExams = exams
    .filter(e => {
      const matchYear = !selectedYearId || e.academicYearId === selectedYearId || e.academicYear === selectedYearId || e.academicYear === academicYears.find(y => y.id === selectedYearId)?.name;
      const matchStatus = statusFilter === 'ALL' || e.status === statusFilter || (!e.status && statusFilter === 'SCHEDULED');
      const matchClass = selectedClass === 'ALL' || !e.classIds || e.classIds.length === 0 || e.classIds.includes(selectedClass);
      const matchSearch = !searchQuery || 
        e.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        (e.nameBn && e.nameBn.includes(searchQuery));
      return matchYear && matchStatus && matchClass && matchSearch;
    });

  const handleSaveExam = (e: React.FormEvent) => {
    e.preventDefault();
    // 7 Nov 2026 Job 2: the empty-name guard used to return silently.
    if (!formData.name?.trim()) {
      showToast({
        type: 'error',
        title: language === 'bn' ? 'পরীক্ষার নাম আবশ্যক' : 'Exam name is required',
        message: language === 'bn' ? 'পরীক্ষার নাম না দিলে সংরক্ষণ হবে না।' : 'Enter an exam name before saving.'
      });
      return;
    }

    // 7 Nov 2026 Job 2 (instant save, Job 0 pattern): the local mutation
    // applies and the form resets at once; the cloud confirm runs in the
    // BACKGROUND via confirmExamsCloudSync. On failure the payload is
    // queued, the exam shows the amber 'cloud-এ যায়নি' badge, and the
    // banner below offers Retry. Closing the form means 'saved on this
    // device, syncing' — never a false 'saved to cloud'. A builder
    // refusal (e.g. duplicate name) saves nothing and keeps the form
    // open with the real reason.
    let saved: { exam: Exam | null; exams: Exam[]; error?: string };
    if (editingExamId) {
      const existing = exams.find(ex => ex.id === editingExamId);
      if (!existing) return;
      saved = updateExam({
        ...existing,
        ...formData,
        name: formData.name.trim(),
        academicYear: formData.academicYear || existing.academicYear,
        category: formData.category || existing.category
      } as Exam);
    } else {
      saved = addExam(
        formData.name.trim(),
        formData.category || 'Term',
        formData.nameBn?.trim(),
        {
          ...formData,
          academicYearId: selectedYearId
        }
      );
    }
    if (saved.error || !saved.exam) {
      showToast({
        type: 'error',
        title: language === 'bn' ? 'পরীক্ষা সংরক্ষণ হয়নি' : 'Exam not saved',
        message: saved.error || EXAMS_CLOUD_FAILURE_MESSAGE
      });
      return;
    }
    const savedExamId = saved.exam.id;
    const nextExams = saved.exams;
    setEditingExamId(null);

    setFormData({
      name: '',
      nameBn: '',
      academicYear: academicYears.find(y => y.id === selectedYearId)?.name || new Date().getFullYear().toString(),
      category: 'Term',
      status: 'SCHEDULED',
      startDate: '',
      endDate: '',
      description: '',
      examFee: undefined,
      classIds: []
    });
    // Next create session may prefill the standard fee again.
    examFeePrefillKey.current = '';

    setExamSaveNote(true);
    setTimeout(() => setExamSaveNote(false), 2000);
    confirmExamsInBackground(nextExams, savedExamId);
  };

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message.
  const examConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (language === 'bn' ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || EXAMS_CLOUD_FAILURE_MESSAGE));

  const assignmentConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (language === 'bn' ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || ASSIGNMENTS_CLOUD_FAILURE_MESSAGE));

  const confirmExamsInBackground = (nextExams: Exam[], savedExamId: string) => {
    void confirmExamsCloudSync(nextExams).then((confirmResult) => {
      if (!confirmResult.success) {
        setPendingExamSave(nextExams);
        setPendingExamId(savedExamId);
        setPendingExamError(examConfirmErrorMessage(confirmResult));
      }
    }).catch((err) => {
      console.error('Background exam cloud confirm failed:', err);
      setPendingExamSave(nextExams);
      setPendingExamId(savedExamId);
      setPendingExamError(EXAMS_CLOUD_FAILURE_MESSAGE);
    });
  };

  const confirmAssignmentsInBackground = (next: ExamSubjectAssignment[], savedAssignmentId: string) => {
    void confirmExamSubjectAssignmentsCloudSync(next).then((confirmResult) => {
      if (!confirmResult.success) {
        setPendingAssignmentSave(next);
        setPendingAssignmentId(savedAssignmentId);
        setPendingAssignmentError(assignmentConfirmErrorMessage(confirmResult));
      }
    }).catch((err) => {
      console.error('Background exam-subject cloud confirm failed:', err);
      setPendingAssignmentSave(next);
      setPendingAssignmentId(savedAssignmentId);
      setPendingAssignmentError(ASSIGNMENTS_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-confirms the still-local save (no re-save needed). The
  // Diagnostics queue Retry covers the same payload, so whichever path
  // lands first clears the badge.
  const retryExamSave = async () => {
    if (!pendingExamSave || isRetryingExam) return;
    setIsRetryingExam(true);
    try {
      const result = await confirmExamsCloudSync(pendingExamSave);
      if (result.success) {
        setPendingExamSave(null);
        setPendingExamId(null);
        setPendingExamError(null);
      } else {
        setPendingExamError(examConfirmErrorMessage(result));
      }
    } finally {
      setIsRetryingExam(false);
    }
  };

  const retryAssignmentSave = async () => {
    if (!pendingAssignmentSave || isRetryingAssignment) return;
    setIsRetryingAssignment(true);
    try {
      const result = await confirmExamSubjectAssignmentsCloudSync(pendingAssignmentSave);
      if (result.success) {
        setPendingAssignmentSave(null);
        setPendingAssignmentId(null);
        setPendingAssignmentError(null);
      } else {
        setPendingAssignmentError(assignmentConfirmErrorMessage(result));
      }
    } finally {
      setIsRetryingAssignment(false);
    }
  };

  // Plain-language confirm failure for the master switch: a timeout
  // (slow connection) says so explicitly instead of the generic message.
  const markEntryConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (language === 'bn' ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || MARK_ENTRY_CLOUD_FAILURE_MESSAGE));

  // Master mark-entry switch (Job 7): applies locally at once; the
  // cloud confirm runs in the BACKGROUND. The success toast appears
  // ONLY when the confirm lands — never an instant 'saved' claim.
  // Failure queues the payload and shows the amber banner with Retry
  // (same boolean value, never a second toggle). The button stays
  // disabled while a toggle/Retry is in flight (double-toggle guard).
  const handleToggleMarkEntryEnabled = () => {
    if (isTogglingMarkEntry || isRetryingMarkEntry) return;
    const next = !markEntryEnabled;
    setIsTogglingMarkEntry(true);
    setMarkEntryEnabled(next);
    setPendingMarkEntryValue(next);
    setPendingMarkEntryError(null);
    void confirmMarkEntryEnabledCloudSync(next).then((confirmResult) => {
      setIsTogglingMarkEntry(false);
      if (confirmResult.success) {
        setPendingMarkEntryValue(null);
        setPendingMarkEntryError(null);
        showToast({
          type: next ? 'success' : 'info',
          title: language === 'bn' ? (next ? 'মার্ক এন্ট্রি খোলা হয়েছে' : 'মার্ক এন্ট্রি বন্ধ করা হয়েছে') : (next ? 'Mark entry opened' : 'Mark entry closed'),
          message: language === 'bn'
            ? (next ? 'সব পরীক্ষায় মার্ক এন্ট্রি আবার চালু হয়েছে (যে পরীক্ষার নিজস্ব টগল বন্ধ, সেটি বন্ধই থাকবে)।' : 'এখন থেকে অধ্যক্ষ ও শিক্ষকরা কোনো পরীক্ষায় মার্ক এন্ট্রি করতে পারবেন না। Admin সবসময় পারবেন।')
            : (next ? 'Mark entry is open again for all exams (exams with their own toggle off stay closed).' : 'Principal and teachers cannot enter marks now. Admin always can.')
        });
      } else {
        setPendingMarkEntryError(markEntryConfirmErrorMessage(confirmResult));
      }
    }).catch((err) => {
      console.error('Background mark-entry cloud confirm failed:', err);
      setIsTogglingMarkEntry(false);
      setPendingMarkEntryValue(next);
      setPendingMarkEntryError(MARK_ENTRY_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-confirms the same boolean value — never toggles again.
  const retryMarkEntrySave = async () => {
    if (pendingMarkEntryValue === null || isRetryingMarkEntry || isTogglingMarkEntry) return;
    setIsRetryingMarkEntry(true);
    try {
      const result = await confirmMarkEntryEnabledCloudSync(pendingMarkEntryValue);
      if (result.success) {
        setPendingMarkEntryValue(null);
        setPendingMarkEntryError(null);
      } else {
        setPendingMarkEntryError(markEntryConfirmErrorMessage(result));
      }
    } finally {
      setIsRetryingMarkEntry(false);
    }
  };

  // Per-exam mark-entry toggle is an exam edit too — same background
  // confirm as the form save (Job 2).
  const handleToggleMarkEntry = (exam: Exam) => {
    const nextOpen = !(markEntryEnabled !== false && exam.markEntryAllowed !== false);
    const saved = updateExam({ ...exam, markEntryAllowed: nextOpen });
    if (saved.error || !saved.exam) {
      showToast({
        type: 'error',
        title: language === 'bn' ? 'পরিবর্তন হয়নি' : 'Change not saved',
        message: saved.error || EXAMS_CLOUD_FAILURE_MESSAGE
      });
      return;
    }
    confirmExamsInBackground(saved.exams, saved.exam.id);
    if (nextOpen && markEntryEnabled === false) {
      setMarkEntryEnabled(true);
      setPendingMarkEntryValue(true);
      void confirmMarkEntryEnabledCloudSync(true).then(r => {
        if (r.success) { setPendingMarkEntryValue(null); setPendingMarkEntryError(null); }
        else setPendingMarkEntryError(markEntryConfirmErrorMessage(r));
      }).catch(() => setPendingMarkEntryError(MARK_ENTRY_CLOUD_FAILURE_MESSAGE));
    }
  };

  // Subject-schedule toggle: a refused build used to flip the tile back
  // with no message at all. Now the reason is shown and nothing flips.
  const handleToggleSubjectSchedule = (
    sub: typeof subjects[number],
    cls: typeof classes[number],
    isScheduled: boolean,
    assignment?: ExamSubjectAssignment
  ) => {
    setAssignmentSaveError(null);
    if (isScheduled && assignment) {
      const res = archiveExamSubject(assignment.id);
      if (!res.assignment) return;
      confirmAssignmentsInBackground(res.examSubjectAssignments, res.assignment.id);
      return;
    }
    const targetClassId = cls.id || cls.name;
    const res = scheduleExamSubject({
      examId: schedulingExam!.id,
      academicYearId: selectedYearId,
      classId: targetClassId,
      subjectId: sub.id,
      fullMarks: sub.fullMarks,
      passMarks: sub.passMarks,
      ...examSubjectComponentMarks(sub),
      status: 'ACTIVE'
    });
    if (res.error || !res.assignment) {
      setAssignmentSaveError(res.error || ASSIGNMENTS_CLOUD_FAILURE_MESSAGE);
      return;
    }
    confirmAssignmentsInBackground(res.examSubjectAssignments, res.assignment.id);
  };

  // সব বিষয় একসাথে যোগ (12 Dec 2026, সাগরের নির্দেশ): শ্রেণিভিত্তিক
  // "সবগুলো" আর সব শ্রেণির "সব বিষয়" — আগে একটা একটা করে চাপতে হতো।
  // শুধু যোগ হয়: যেগুলো আগেই আছে সেগুলো বাদ (skip), কিছু মুছে না।
  // Cloud confirm একবারই, পুরো জমা তালিকা দিয়ে।
  const handleAddAllSubjectSchedules = (onlyClass?: typeof classes[number]) => {
    if (!schedulingExam) return;
    setAssignmentSaveError(null);
    const added: ExamSubjectAssignment[] = [];
    let firstError = '';
    for (const cls of classes) {
      if (onlyClass && cls.id !== onlyClass.id) continue;
      const targetClassId = cls.id || cls.name;
      const classSubjects = subjects.filter(
        (sub) => sub.classLevel === cls.name && sub.status !== 'INACTIVE',
      );
      for (const sub of classSubjects) {
        const already = examSubjectAssignments.some(
          (es) => es.examId === schedulingExam.id &&
            es.subjectId === sub.id &&
            (es.classId === targetClassId || es.classId === cls.name) &&
            es.status === 'ACTIVE',
        );
        if (already) continue;
        const res = scheduleExamSubject({
          examId: schedulingExam.id,
          academicYearId: selectedYearId,
          classId: targetClassId,
          subjectId: sub.id,
          fullMarks: sub.fullMarks,
          passMarks: sub.passMarks,
          ...examSubjectComponentMarks(sub),
          status: 'ACTIVE'
        });
        if (res.error || !res.assignment) {
          if (!firstError) {
            const classLabel = cls.displayName || cls.nameBn || cls.name;
            const subjectLabel = sub.nameBn || sub.name;
            firstError = `${classLabel} — ${subjectLabel} যোগ হয়নি: ${res.error || ASSIGNMENTS_CLOUD_FAILURE_MESSAGE}`;
          }
        } else {
          added.push(res.assignment);
        }
      }
    }
    if (added.length > 0) {
      confirmAssignmentsInBackground(
        [...examSubjectAssignments, ...added],
        added[added.length - 1].id,
      );
    }
    if (firstError) setAssignmentSaveError(firstError);
  };

  const startEditExam = (exam: Exam) => {
    setEditingExamId(exam.id);
    setFormData({
      name: exam.name,
      nameBn: exam.nameBn,
      academicYear: exam.academicYear,
      category: exam.category,
      status: exam.status || 'SCHEDULED',
      startDate: exam.startDate || '',
      endDate: exam.endDate || '',
      description: exam.description || '',
      examFee: exam.examFee,
      classIds: exam.classIds || []
    });
  };

  const handleFinalizeConfirm = (exam: Exam) => {
    const relevantAssignments = examSubjectAssignments.filter(es => es.examId === exam.id && es.status === 'ACTIVE');
    const validation = validateExamFinalization(exam, relevantAssignments, marks, students, subjects);
    if (!validation.isValid) {
      showToast({
        type: 'error',
        title: language === 'bn' ? 'যাচাইকরণ ব্যর্থ হয়েছে' : 'Validation Failed',
        message: Object.values(validation.errors)[0]
      });
      return;
    }
    finalizeExam(exam.id);
    setExamToFinalize(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        icon={Calendar}
        title={language === 'bn' ? 'পরীক্ষা ব্যবস্থাপনা ও সিডিউল' : 'Exam Management & Scheduling'}
      >
        {/* Admin mark-entry master switch (Nov 2026 emergency): OFF closes
            entry for principal/teacher instantly (admin always enters). Per-exam
            toggles below still work while the master is off, so an exam
            can be pre-opened; effective permission = master AND exam. */}
        <div className="flex items-center gap-2 bg-gray-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700">
          <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{language === 'bn' ? 'মার্ক এন্ট্রি (সব পরীক্ষা):' : 'Mark entry (all exams):'}</label>
          <button
            type="button"
            aria-pressed={markEntryEnabled}
            title={language === 'bn' ? 'চাপ দিলে সব পরীক্ষার মার্ক এন্ট্রি খুলবে/বন্ধ হবে' : 'Toggle mark entry for all exams'}
            onClick={handleToggleMarkEntryEnabled}
            disabled={isTogglingMarkEntry || isRetryingMarkEntry}
            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              markEntryEnabled
                ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'
            }`}
          >
            {markEntryEnabled ? (language === 'bn' ? 'খোলা' : 'Open') : (language === 'bn' ? 'বন্ধ' : 'Closed')}
          </button>
        </div>
        <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700">
          <label className="text-xs font-bold text-gray-600 dark:text-slate-300">শিক্ষাবর্ষ:</label>
          <select
            className="bg-transparent text-xs font-bold text-gray-900 dark:text-white border-none outline-none cursor-pointer"
            value={selectedYearId}
            onChange={(e) => {
              setSelectedYearId(e.target.value);
              const yr = academicYears.find(y => y.id === e.target.value);
              if (yr) setFormData(prev => ({ ...prev, academicYear: yr.name }));
            }}
          >
            {academicYears.map(y => (
              <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
            ))}
          </select>
        </div>
      </PageHeader>

      {/* Job 2 (instant save): the background cloud confirm failed for
          the just-saved exam — it sits queued with its amber badge.
          This banner offers Retry; it hides itself once the payload
          lands (here or via the Diagnostics queue retry). */}
      {pendingExamSave && pendingExamId && isRecordUnconfirmed('exams', pendingExamId) && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
          <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 leading-relaxed">
            <p className="font-semibold">{pendingExamError || EXAMS_CLOUD_FAILURE_MESSAGE}</p>
            <p className="text-amber-800 dark:text-amber-300">{language === 'bn' ? 'তথ্যটি এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'The record is saved on this device — it has not reached the cloud yet.'}</p>
          </div>
          <button type="button" onClick={retryExamSave} disabled={isRetryingExam} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">{RETRY_LABEL}</button>
        </div>
      )}

      {/* Job 2: the form closed at once — the exam is saved on this
          device and syncing to the cloud in the background. */}
      {examSaveNote && !pendingExamSave && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{language === 'bn' ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
        </div>
      )}

      {/* Job 7 (instant save): the master mark-entry switch's background
          cloud confirm failed — the toggle sits queued, applied on this
          device only. Retry re-confirms the same value; it never
          toggles again. */}
      {pendingMarkEntryValue !== null && pendingMarkEntryError && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
          <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 leading-relaxed">
            <p className="font-semibold">{pendingMarkEntryError}</p>
            <p className="text-amber-800 dark:text-amber-300">{language === 'bn' ? 'সেটিংটি এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'The setting is saved on this device — it has not reached the cloud yet.'}</p>
          </div>
          <button type="button" onClick={retryMarkEntrySave} disabled={isRetryingMarkEntry} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">{RETRY_LABEL}</button>
        </div>
      )}

      {/* Job 7: the switch applied on this device at once and is
          syncing to the cloud in the background. */}
      {pendingMarkEntryValue !== null && !pendingMarkEntryError && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{language === 'bn' ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
        </div>
      )}

      {/* Main Grid: Exam List & Create Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Exam List Panel */}
        <div className="lg:col-span-2 space-y-4">
          {/* Filter Toolbar */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-gray-100 dark:border-slate-800 flex flex-wrap gap-3 items-center justify-between">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 text-gray-400 dark:text-slate-500" size={16} />
              <input
                type="text"
                placeholder={language === 'bn' ? 'পরীক্ষা খুঁজুন...' : 'Search exams...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 border border-gray-200 dark:border-slate-700 rounded-lg text-xs bg-gray-50 dark:bg-slate-800/60 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-500 transition-colors"
              />
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-gray-600 dark:text-slate-300">স্ট্যাটাস:</label>
              <select 
                className="border border-gray-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
              >
                <option value="ALL">All Status</option>
                <option value="SCHEDULED">নির্ধারিত (Scheduled)</option>
                <option value="MARKS_ENTRY">নম্বর গ্রহণ (Marks Entry)</option>
                <option value="FINALIZED">চূড়ান্তকৃত (Finalized)</option>
                <option value="ARCHIVED">আর্কাইভ (Archived)</option>
              </select>
            </div>
          </div>

          {/* Exams List Cards */}
          <div className="space-y-3">
            {filteredExams.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={language === 'bn' ? 'কোন পরীক্ষা পাওয়া যায়নি।' : 'No exams found.'}
                description={language === 'bn' ? 'ডানদিকের ফর্ম থেকে নতুন পরীক্ষা যোগ করুন।' : 'Create an exam using the form.'}
                className="max-w-none"
              />
            ) : (
              filteredExams.map(exam => {
                const isFinalized = exam.status === 'FINALIZED';
                const isArchived = exam.status === 'ARCHIVED';
                const scheduledCount = scheduledExamSubjectIds(exam.id, examSubjectAssignments, subjects).size;
                const prog = examMarksProgress(exam, examSubjectAssignments, subjects, students, marks, teachers);
                        const entryOpen = markEntryEnabled !== false && exam.markEntryAllowed !== false;

                return (
                  <div 
                    key={exam.id} 
                    className={`bg-white dark:bg-slate-900 p-5 rounded-2xl border transition-all ${
                      isFinalized ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/20' : 
                      isArchived ? 'border-gray-200 dark:border-slate-700 opacity-60 bg-gray-50 dark:bg-slate-800/60' : 'border-gray-100 dark:border-slate-800 hover:border-blue-200'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-gray-900 dark:text-white text-base font-bangla">
                            {language === 'bn' ? (exam.nameBn || exam.name) : exam.name}
                          </h3>
                          <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-400">
                            {exam.category}
                          </span>
                          {isFinalized && (
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                              <Lock size={12} /> চূড়ান্তকৃত (Finalized)
                            </span>
                          )}
                          {!entryOpen && (isOwnerAdmin ? (
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                              {language === 'bn' ? 'এন্ট্রি খোলা (admin) · অধ্যক্ষ/শিক্ষকদের জন্য বন্ধ' : 'Entry open (admin) · closed for principal/teachers'}
                            </span>
                          ) : (
                            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300 flex items-center gap-1">
                              <Lock size={12} /> {language === 'bn' ? 'মার্ক এন্ট্রি বন্ধ' : 'Mark entry closed'}
                            </span>
                          ))}
                          {/* Job 2: background cloud confirm failed — the
                              record is local-only until the retry lands it. */}
                          {isRecordUnconfirmed('exams', exam.id) && (
                            <UnconfirmedBadge isBn={language === 'bn'} />
                          )}
                        </div>

                        <div className="text-xs text-gray-500 dark:text-slate-400 mt-1 flex flex-wrap gap-3">
                          <span>শিক্ষাবর্ষ: <strong>{exam.academicYear}</strong></span>
                          <span>•</span>
                          <span>নির্ধারিত বিষয়: <strong>{scheduledCount} টি</strong></span>
                          {exam.startDate && (
                            <>
                              <span>•</span>
                              <span>তারিখ: {exam.startDate} {exam.endDate ? `- ${exam.endDate}` : ''}</span>
                            </>
                          )}
                          <span>•</span>
                          <button type="button" onClick={() => setExpandedExamId(expandedExamId === exam.id ? null : exam.id)} className="font-bold cursor-pointer">
                            <span className={prog.pending > 0 ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300'}>
                              নম্বর বাকি {prog.pendingPct}% ({prog.pending}/{prog.expected})
                            </span>
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300">{prog.statusLabel}{entryOpen ? '' : isOwnerAdmin ? ' · এন্ট্রি খোলা (admin)' : ' · এন্ট্রি বন্ধ'}</span>
                          </button>
                        </div>
                        {expandedExamId === exam.id && (
                          <div className="mt-3 space-y-1 text-xs">
                            {prog.rows.filter(r => r.pending > 0).length === 0
                              ? <p className="font-bold text-emerald-600 dark:text-emerald-300">সব বিষয়ে নম্বর উঠেছে।</p>
                              : prog.rows.filter(r => r.pending > 0).map(r => (
                                <div key={r.subjectId} className="flex justify-between gap-3">
                                  <span className="font-semibold">{r.classLevel} · {r.subjectName}{r.teacherNames.length ? ` · ${r.teacherNames.join(', ')}` : ''}</span>
                                  <span className="font-bold text-amber-600 dark:text-amber-300 shrink-0">বাকি {r.pending}/{r.expected}</span>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Per-exam mark-entry toggle (Nov 2026): one tap
                            closes/opens entry for this exam only. Works
                            even while the master switch is off (effective
                            permission = master AND exam), so exams can be
                            pre-opened. Absent flag = open. */}
                        <button
                          onClick={() => handleToggleMarkEntry(exam)}
                          title={language === 'bn' ? 'চাপ দিলে এই পরীক্ষার মার্ক এন্ট্রি খুলবে/বন্ধ হবে' : 'Toggle mark entry for this exam'}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer ${
                            !entryOpen
                              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                          }`}
                        >
                          <Lock size={14} />
                          {language === 'bn'
                            ? (entryOpen ? 'মার্ক এন্ট্রি: খোলা' : 'মার্ক এন্ট্রি: বন্ধ')
                            : (entryOpen ? 'Mark entry: Open' : 'Mark entry: Closed')}
                        </button>

                        {/* Subject Scheduling Button */}
                        <button
                          onClick={() => setSchedulingExam(exam)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 hover:bg-blue-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <Layers size={14} />
                          {language === 'bn' ? 'বিষয় সিডিউল' : 'Subjects'}
                        </button>

                        {/* Finalize Button */}
                        {!isFinalized && !isArchived && (
                          <button
                            onClick={() => setExamToFinalize(exam)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer"
                            title="Finalize Exam & Lock Grades"
                          >
                            <CheckCheck size={14} />
                            {language === 'bn' ? 'ফাইনাল লক' : 'Finalize'}
                          </button>
                        )}

                        {/* Edit Button */}
                        {!isFinalized && (
                          <button
                            onClick={() => startEditExam(exam)}
                            className="p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Exam"
                          >
                            <Edit2 size={16} />
                          </button>
                        )}

                        {/* Archive Toggle */}
                        <button
                          onClick={() => archiveExam(exam.id)}
                          className="p-1.5 text-amber-600 dark:text-amber-400 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                          title={isArchived ? 'Unarchive' : 'Archive'}
                        >
                          <Archive size={16} />
                        </button>

                        {/* Delete Button */}
                        {!isFinalized && (
                          <button
                            onClick={() => setExamToDelete(exam)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 size={16} />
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

        {/* ওজন সেটিংস: তিন সাময়িক মিলিয়ে বার্ষিক */}
        <SectionCard className="h-fit mt-4" icon={Layers} iconTone="blue" title="ওজন সেটিংস — সাময়িক মিলিয়ে বার্ষিক ফল">
          <div className="space-y-3 text-sm">
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {weightExam?.enableContributions
                ? 'চালু আছে — এই পরীক্ষার ফলে অন্য পরীক্ষার ওজন যোগ হয়।'
                : 'বন্ধ আছে — অধ্যক্ষ চালু করে ওজন না বসালে ফলাফলের হিসাব আগের মতোই থাকবে।'}
            </p>
            <select
              className="w-full border border-gray-300 dark:border-slate-600 rounded-lg px-2.5 py-2 text-sm font-semibold bg-white dark:bg-slate-900"
              value={weightExamId}
              onChange={e => openWeightSettings(e.target.value)}
            >
              <option value="">বার্ষিক পরীক্ষা বাছুন…</option>
              {exams.filter(e => e.status !== 'ARCHIVED').map(e => (
                <option key={e.id} value={e.id}>{e.nameBn || e.name}</option>
              ))}
            </select>
            {weightExam && (
              <>
                <label className="flex items-center gap-2 font-bold text-xs cursor-pointer">
                  <input type="checkbox" checked={weightEnabled} onChange={e => setWeightEnabled(e.target.checked)} />
                  ওজন মিলিয়ে ফল চালু করুন
                </label>
                {weightEnabled && exams.filter(e => e.id !== weightExam.id && e.status !== 'ARCHIVED').map(e => (
                  <div key={e.id} className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-xs">{e.nameBn || e.name}</span>
                    <span className="flex items-center gap-1">
                      <input
                        type="number" min="0" max="100" inputMode="numeric"
                        className="w-20 border border-gray-300 dark:border-slate-600 rounded-lg px-2 py-1.5 text-sm font-bold text-center bg-white dark:bg-slate-900"
                        value={weightInputs[e.id] ?? ''}
                        onChange={ev => setWeightInputs(prev => ({ ...prev, [e.id]: ev.target.value }))}
                        placeholder="০"
                      />
                      <span className="font-bold">%</span>
                    </span>
                  </div>
                ))}
                {weightEnabled && (() => {
                  const check = validateExamWeights(Object.entries(weightInputs).map(([examId, v]) => ({ examId, percentage: Number(v) || 0 })));
                  return (
                    <p className={`text-xs font-bold ${check.ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>
                      এই পরীক্ষার নিজের ওজন: {check.ownWeight}% · মোট ১০০% হতে হবে
                      {check.error ? ` — ${check.error}` : ''}
                    </p>
                  );
                })()}
                {weightError && <p className="text-xs font-bold text-red-600 dark:text-red-300">{weightError}</p>}
                <button type="button" onClick={saveWeightSettings} className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-bold cursor-pointer">
                  ওজন সংরক্ষণ করুন
                </button>
              </>
            )}
          </div>
        </SectionCard>

        {/* Create / Edit Exam Form */}
        <SectionCard
          className="h-fit"
          icon={editingExamId ? Edit2 : Plus}
          iconTone="blue"
          title={editingExamId ? t('update') : (language === 'bn' ? 'নতুন পরীক্ষা তৈরি' : 'Create New Exam')}
          action={editingExamId ? (
            <button
              onClick={() => {
                setEditingExamId(null);
                setFormData({
                  name: '',
                  nameBn: '',
                  academicYear: academicYears.find(y => y.id === selectedYearId)?.name || new Date().getFullYear().toString(),
                  category: 'Term',
                  status: 'SCHEDULED'
                });
              }}
              className="text-xs text-red-500 flex items-center hover:underline cursor-pointer"
            >
              <X size={13} className="mr-0.5"/> Cancel
            </button>
          ) : undefined}
        >
          <form onSubmit={handleSaveExam} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">পরীক্ষার নাম (English / Standard) *</label>
              <input 
                required 
                type="text" 
                className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500" 
                value={formData.name || ''} 
                onChange={e => setFormData({ ...formData, name: e.target.value })} 
                placeholder="e.g. 1st Term Examination / Annual Exam"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">পরীক্ষার নাম (বাংলা)</label>
              <input 
                type="text" 
                className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white font-bangla focus:ring-2 focus:ring-blue-500" 
                value={formData.nameBn || ''} 
                onChange={e => setFormData({ ...formData, nameBn: e.target.value })} 
                placeholder="যেমন: ১ম সাময়িক পরীক্ষা / বার্ষিক পরীক্ষা"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">ক্যাটাগরি *</label>
                <select 
                  className="w-full border rounded-lg p-2 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={formData.category || 'Term'}
                  onChange={e => setFormData({ ...formData, category: e.target.value as any })}
                >
                  <option value="Term">সাময়িক (Term Exam)</option>
                  <option value="Model">মডেল টেস্ট (Model Test)</option>
                  <option value="Monthly">মাসিক মূল্যায়ন (Monthly)</option>
                  <option value="ClassTest">ক্লাস টেস্ট (Class Test)</option>
                  <option value="Final">চূড়ান্ত পরীক্ষা (Final)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">স্ট্যাটাস</label>
                <select 
                  className="w-full border rounded-lg p-2 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={formData.status || 'SCHEDULED'}
                  onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                >
                  <option value="SCHEDULED">নির্ধারিত (Scheduled)</option>
                  <option value="MARKS_ENTRY">নম্বর গ্রহণ (Marks Entry)</option>
                  <option value="DRAFT">খসড়া (Draft)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">শুরুর তারিখ</label>
                <input 
                  type="date" 
                  className="w-full border rounded-lg p-2 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={formData.startDate || ''}
                  onChange={e => setFormData({ ...formData, startDate: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">শেষের তারিখ</label>
                <input 
                  type="date" 
                  className="w-full border rounded-lg p-2 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={formData.endDate || ''}
                  onChange={e => setFormData({ ...formData, endDate: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">পরীক্ষার ফি (৳)</label>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                className="w-full border rounded-lg p-2 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                value={formData.examFee === undefined || formData.examFee === null ? '' : String(formData.examFee)}
                onChange={e => {
                  const v = e.target.value;
                  setFormData({ ...formData, examFee: v === '' ? undefined : Math.max(0, Number(v) || 0) });
                }}
                placeholder="যেমন: ৪০০"
              />
              <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1 leading-relaxed">
                {standardExamFee !== undefined
                  ? `নির্ধারিত পরীক্ষার ফি ৳${standardExamFee.toLocaleString('en-IN')} থেকে নেওয়া — বদলাতে পারবেন।`
                  : 'ফি দিলে এই পরীক্ষার শিক্ষার্থীদের পরীক্ষার ফি বকেয়া (pending) দেখাবে, শ্রেণি শিক্ষক মোবাইল থেকে আদায় করতে পারবেন।'}
                {' '}খালি রাখলে এই পরীক্ষার জন্য কোনো ফি-বকেয়া হবে না।
              </p>
            </div>

            <Button type="submit" className="w-full py-2.5 font-bold">
              {editingExamId ? <Edit2 size={16} className="mr-2" /> : <Plus size={16} className="mr-2" />}
              {editingExamId ? t('update') : (language === 'bn' ? 'পরীক্ষা সংরক্ষণ করুন' : 'Save Exam')}
            </Button>
          </form>
        </SectionCard>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* SUBJECT SCHEDULING MODAL                                      */}
      {/* ------------------------------------------------------------- */}
      {schedulingExam && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white text-lg flex items-center gap-2 font-bangla">
                  <Layers className="text-blue-600 dark:text-blue-400" size={20} />
                  {schedulingExam.nameBn || schedulingExam.name} - বিষয় সিডিউল
                </h3>
              </div>
              <button onClick={() => setSchedulingExam(null)} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            {/* Job 2: a refused schedule build shows its reason here
                (the tile used to flip back silently); a failed background
                confirm shows the amber banner with Retry. */}
            {assignmentSaveError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-xs font-semibold flex items-start gap-2">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{assignmentSaveError}</span>
              </div>
            )}
            {pendingAssignmentSave && pendingAssignmentId && isRecordUnconfirmed('examSubjectAssignments', pendingAssignmentId) && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl text-xs flex items-start gap-2">
                <ShieldAlert size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0 leading-relaxed">
                  <p className="font-semibold">{pendingAssignmentError || ASSIGNMENTS_CLOUD_FAILURE_MESSAGE}</p>
                  <p className="text-amber-800 dark:text-amber-300">{language === 'bn' ? 'তথ্যটি এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'The record is saved on this device — it has not reached the cloud yet.'}</p>
                </div>
                <button type="button" onClick={retryAssignmentSave} disabled={isRetryingAssignment} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">{RETRY_LABEL}</button>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() => handleAddAllSubjectSchedules()}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all flex items-center gap-2 cursor-pointer"
              >
                <CheckCheck size={15} />
                <span>{language === 'bn' ? 'সব শ্রেণির সব বিষয় যোগ করুন' : 'Add all subjects of all classes'}</span>
              </button>
            </div>

            <div className="space-y-4">
              {classes.map(cls => {
                const classSubjects = subjects.filter(s => s.classLevel === cls.name && s.status !== 'INACTIVE');
                if (classSubjects.length === 0) return null;

                return (
                  <div key={cls.id} className="border border-gray-200 dark:border-slate-700 rounded-xl p-4 bg-gray-50/50 space-y-3">
                    <h4 className="font-bold text-gray-800 dark:text-slate-100 text-sm flex flex-wrap items-center justify-between gap-2">
                      <span>{cls.displayName || cls.nameBn || cls.name}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-gray-400 dark:text-slate-500">মোট বিষয়: {classSubjects.length} টি</span>
                        <button
                          type="button"
                          onClick={() => handleAddAllSubjectSchedules(cls)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition-all cursor-pointer"
                        >
                          {language === 'bn' ? 'এই শ্রেণির সবগুলো যোগ করুন' : 'Add all of this class'}
                        </button>
                      </span>
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {classSubjects.map(sub => {
                        const targetClassId = cls.id || cls.name;
                        const assignment = examSubjectAssignments.find(
                          es => es.examId === schedulingExam.id &&
                               es.subjectId === sub.id &&
                               (es.classId === targetClassId || es.classId === cls.name) &&
                               es.status === 'ACTIVE'
                        );
                        const inOlderList = !assignment && !!sub.examIds?.includes(schedulingExam.id);
                        const isScheduled = !!assignment ||
                          scheduledExamSubjectIds(schedulingExam.id, examSubjectAssignments, subjects).has(sub.id);

                        return (
                          <div
                            key={sub.id}
                            onClick={() => handleToggleSubjectSchedule(sub, cls, isScheduled, assignment)}
                            className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                              isScheduled
                                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-950 dark:text-blue-200 font-bold'
                                : 'bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:border-gray-300'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-bangla">{sub.nameBn || sub.name}</div>
                              <div className="text-[10px] text-gray-400 dark:text-slate-500 font-normal">পূর্ণমান: {sub.fullMarks}{inOlderList ? ' · আগের তালিকায় আছে' : ''}</div>
                              {/* Job 2: this assignment's background cloud
                                  confirm failed — local-only until retry. */}
                              {assignment && isRecordUnconfirmed('examSubjectAssignments', assignment.id) && (
                                <UnconfirmedBadge isBn={language === 'bn'} />
                              )}
                            </div>

                            <div>
                              {isScheduled ? (
                                <CheckCircle2 className="text-blue-600 dark:text-blue-400" size={18} />
                              ) : (
                                <div className="w-4 h-4 rounded-full border border-gray-300 dark:border-slate-600"></div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex justify-end">
              <Button onClick={() => setSchedulingExam(null)}>
                সম্পন্ন (Done)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Finalize Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!examToFinalize}
        onClose={() => setExamToFinalize(null)}
        onConfirm={() => {
          if (examToFinalize) handleFinalizeConfirm(examToFinalize);
        }}
        title={language === 'bn' ? 'পরীক্ষা চূড়ান্তকরণ ও ফলাফল লক' : 'Finalize Exam & Lock Grades'}
        message={language === 'bn' 
          ? 'আপনি কি নিশ্চিত যে এই পরীক্ষাটি চূড়ান্ত করতে চান? চূড়ান্তকরণের পর সাধারণ শিক্ষকরা আর কোনো নম্বর পরিবর্তন করতে পারবেন না।' 
          : 'Are you sure you want to finalize this exam? Marks and result cards will be permanently locked against teacher edits.'}
        highlightText={examToFinalize ? (examToFinalize.nameBn || examToFinalize.name) : undefined}
        confirmLabel={language === 'bn' ? 'হ্যাঁ, চূড়ান্ত লক করুন' : 'Yes, Finalize & Lock'}
        cancelLabel={language === 'bn' ? 'বাতিল' : 'Cancel'}
        variant="warning"
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!examToDelete}
        onClose={() => setExamToDelete(null)}
        onConfirm={() => {
          if (examToDelete) {
            deleteExam(examToDelete.id);
            setExamToDelete(null);
          }
        }}
        title={language === 'bn' ? 'পরীক্ষা ডিলিট নিশ্চিতকরণ' : 'Confirm Exam Deletion'}
        message={language === 'bn' 
          ? 'আপনি কি নিশ্চিত যে এই পরীক্ষাটি ডিলিট করতে চান? (এটি ট্র্যাশ বিনে জমা হবে)' 
          : 'Are you sure you want to delete this exam?'}
        highlightText={examToDelete ? (examToDelete.nameBn || examToDelete.name) : undefined}
        confirmLabel={language === 'bn' ? 'হ্যাঁ, ডিলিট করুন' : 'Yes, Delete'}
        cancelLabel={language === 'bn' ? 'বাতিল' : 'Cancel'}
        variant="danger"
      />
    </div>
  );
};
