import { SUPER_ADMIN_EMAIL } from '../services/appConfig';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { MarkRecord, Subject } from '../types';
import { formatNumber } from '../services/utils';
import { toAsciiDigits } from '../services/studentService';
import { classNamesMatch } from '../services/classNames';
import { MARKS_CLOUD_FAILURE_MESSAGE, RETRY_LABEL } from '../services/cloudConfirm';
import { isMarkEntryAllowedForExam } from '../services/markEntryGate';
import { CheckCircle2, Loader2, Sparkles, AlertTriangle, Lock, UserCheck, ShieldAlert, Save, Users, UserPlus, BookOpen, Plus, Award, AlertCircle, Printer, Download } from 'lucide-react';
import { UnconfirmedBadge } from './ui/UnconfirmedBadge';
import { calculateSubjectGrade, calculateSubjectGradePoint } from '../services/gradingEngine';
import { resolveEffectiveSubject, latestMarksByStudent } from '../services/examService';
import { EmptyState } from './ui/EmptyState';
import { shouldAutoAdvance, parsePasteColumn, matchesMarksSearch, compareStudentId, normalizeMarkInput } from '../services/marksEntryUx';
import { PageHeader } from './ui/PageHeader';
import { escapeHtml, exportStyledElementToPdf, sanitizePdfFilename } from '../services/examPdfExport';

interface MarksEntryProps {
  onNavigate?: (tab: string) => void;
}

interface EditableMark {
  obtained: number | string;
  cq: number | string;
  mcq: number | string;
  practical: number | string;
  isAbsent: boolean;
  absentReason?: string;
}

interface MarkValidationResult {
  isValid: boolean;
  cqError?: string;
  mcqError?: string;
  practicalError?: string;
  obtainedError?: string;
}

const validateStudentMark = (mark: EditableMark | undefined, subject: Subject | undefined, language: string): MarkValidationResult => {
  if (!mark || !subject || mark.isAbsent) {
    return { isValid: true };
  }

  let isValid = true;
  let cqError: string | undefined;
  let mcqError: string | undefined;
  let practicalError: string | undefined;
  let obtainedError: string | undefined;

  // Validate CQ
  if (subject.hasCQ && mark.cq !== '' && mark.cq !== undefined && mark.cq !== null) {
    const numCQ = parseFloat(String(mark.cq));
    const maxCQ = subject.cqMarks ?? 0;
    if (isNaN(numCQ) || numCQ < 0 || numCQ > maxCQ) {
      isValid = false;
      cqError = numCQ > maxCQ 
        ? (language === 'bn' ? `সর্বোচ্চ ${formatNumber(maxCQ, language)}` : `Max: ${maxCQ}`)
        : (language === 'bn' ? 'অবৈধ নম্বর' : 'Invalid');
    }
  }

  // Validate MCQ
  if (subject.hasMCQ && mark.mcq !== '' && mark.mcq !== undefined && mark.mcq !== null) {
    const numMCQ = parseFloat(String(mark.mcq));
    const maxMCQ = subject.mcqMarks ?? 0;
    if (isNaN(numMCQ) || numMCQ < 0 || numMCQ > maxMCQ) {
      isValid = false;
      mcqError = numMCQ > maxMCQ 
        ? (language === 'bn' ? `সর্বোচ্চ ${formatNumber(maxMCQ, language)}` : `Max: ${maxMCQ}`)
        : (language === 'bn' ? 'অবৈধ নম্বর' : 'Invalid');
    }
  }

  // Validate Practical
  if (subject.hasPractical && mark.practical !== '' && mark.practical !== undefined && mark.practical !== null) {
    const numPractical = parseFloat(String(mark.practical));
    const maxPractical = subject.practicalMarks ?? 0;
    if (isNaN(numPractical) || numPractical < 0 || numPractical > maxPractical) {
      isValid = false;
      practicalError = numPractical > maxPractical 
        ? (language === 'bn' ? `সর্বোচ্চ ${formatNumber(maxPractical, language)}` : `Max: ${maxPractical}`)
        : (language === 'bn' ? 'অবৈধ নম্বর' : 'Invalid');
    }
  }

  // Validate Simple Obtained (when subject has no breakdown)
  if (!subject.hasCQ && !subject.hasMCQ && !subject.hasPractical && mark.obtained !== '' && mark.obtained !== undefined && mark.obtained !== null) {
    const numObtained = parseFloat(String(mark.obtained));
    const maxObtained = subject.fullMarks;
    if (isNaN(numObtained) || numObtained < 0 || numObtained > maxObtained) {
      isValid = false;
      obtainedError = numObtained > maxObtained 
        ? (language === 'bn' ? `সর্বোচ্চ ${formatNumber(maxObtained, language)}` : `Max: ${maxObtained}`)
        : (language === 'bn' ? 'অবৈধ নম্বর' : 'Invalid');
    }
  }

  // Validate Total Sum if breakdown exceeds fullMarks
  if ((subject.hasCQ || subject.hasMCQ || subject.hasPractical) && mark.obtained !== '' && mark.obtained !== undefined && mark.obtained !== null) {
    const numObtained = parseFloat(String(mark.obtained));
    if (numObtained > subject.fullMarks) {
      isValid = false;
      obtainedError = language === 'bn' ? `মোট সর্বোচ্চ ${formatNumber(subject.fullMarks, language)}` : `Max Total: ${subject.fullMarks}`;
    }
  }

  return { isValid, cqError, mcqError, practicalError, obtainedError };
};

export const MarksEntry: React.FC<MarksEntryProps> = ({ onNavigate }) => {
  const { 
    students, 
    subjects, 
    marks, 
    exams, 
    examSubjectAssignments,
    classes, 
    bulkUpdateMarks, 
    confirmMarksCloudSync,
    isRecordUnconfirmed,
    markEntryEnabled,
    t, 
    language, 
    authContext,
    isSuperAdmin,
    isAdmin,
    userRole,
    authUser,
    adminEmail,
    schoolProfile
  } = useApp();

  const isOwnerAdmin = isSuperAdmin || (authUser?.email || adminEmail || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

  const [selectedClass, setSelectedClass] = useState<string>(classes[0]?.name || '');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error' | 'idle'>('saved');
  // Truthful-save Step 2-বাকি: the last marks list whose cloud
  // confirmation failed — kept for the retry button (re-confirm only,
  // the marks themselves are already saved locally).
  const [cloudFailure, setCloudFailure] = useState<string | null>(null);
  const lastFailedMarksRef = useRef<MarkRecord[] | null>(null);
  // 7 Nov 2026 Job 7 (instant save): retry in flight + the sequence of
  // the latest local save, so a stale background confirm can never
  // overwrite the status of a newer save.
  const [isRetrying, setIsRetrying] = useState(false);
  const saveSeqRef = useRef(0);
  // Invalid marks: message text (not just a red border) — set when a
  // typed mark fails validation, cleared once the pending edits are
  // all valid and saved.
  const [invalidMarksMessage, setInvalidMarksMessage] = useState<string | null>(null);
  // Instant-save note: the local mutation applied at once; the cloud
  // confirm is still running in the background. Shown briefly after an
  // explicit Save click — never a 'saved to cloud' claim.
  const [showLocalSaveNote, setShowLocalSaveNote] = useState(false);
  const localSaveNoteTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'id' | 'roll'>('id');
  const [marksSearch, setMarksSearch] = useState('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Local state to store edits for fast snappy input response
  const [localMarks, setLocalMarks] = useState<Record<string, EditableMark>>({});
  const pendingUpdatesRef = useRef<Record<string, EditableMark>>({});
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // DataScope Scoping
  const userScope = authContext?.dataScopes;
  const isScopedTeacher = !isSuperAdmin && !isAdmin && userScope && (!userScope.allClasses || !userScope.allSubjects);

  const allowedClasses = classes.filter(cls => {
    if (!isScopedTeacher || !userScope?.classes) return true;
    return userScope.classes.includes(cls.id) || userScope.classes.includes(cls.name);
  });

  const classSubjectsInThisClass = subjects.filter(s => classNamesMatch(s.classLevel, selectedClass));
  const subjectsAssignedToThisExam = classSubjectsInThisClass.filter(s => s.examIds && s.examIds.includes(selectedExamId));
  const anySubjectAssignedToThisExam = subjectsAssignedToThisExam.length > 0;

  const filteredSubjects = classSubjectsInThisClass
    .filter(s => {
      if (isScopedTeacher && userScope?.subjects) {
        if (!userScope.subjects.includes(s.id)) return false;
      }
      if (anySubjectAssignedToThisExam) {
        return s.examIds && s.examIds.includes(selectedExamId);
      }
      return true;
    });

  // Select first subject default
  useEffect(() => {
    if (filteredSubjects.length > 0) {
      if (!selectedSubjectId || !filteredSubjects.find(s => s.id === selectedSubjectId)) {
        setSelectedSubjectId(filteredSubjects[0].id);
      }
    } else {
      setSelectedSubjectId('');
    }
  }, [selectedClass, selectedExamId, subjects, filteredSubjects]);

  // Select first exam default
  useEffect(() => {
    if (exams.length > 0 && !selectedExamId) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams]);

  const currentSubject = subjects.find(s => s.id === selectedSubjectId);
  const currentExam = exams.find(e => e.id === selectedExamId);
  // One source for marks limits: the subject record first (the exam
  // assignment is a schedule-time copy, stale after subject edits —
  // 21 Dec 2026) — the same source buildUpsertMarkPayload uses, so
  // this screen can no longer accept a mark the builder then refuses
  // (or refuse one the builder would accept).
  const currentAssignment = useMemo(
    () => examSubjectAssignments.find(es => es.examId === selectedExamId && es.subjectId === selectedSubjectId),
    [examSubjectAssignments, selectedExamId, selectedSubjectId],
  );
  const effectiveSubject = useMemo(
    () => resolveEffectiveSubject(currentSubject, currentAssignment),
    [currentSubject, currentAssignment],
  );
  const isExamLocked = !isOwnerAdmin && (currentExam?.status === 'FINALIZED' || currentExam?.status === 'ARCHIVED');

  // Admin mark-entry switches (Nov 2026; Sagor 21 Dec): global OFF or
  // this exam's toggle OFF closes entry for principal/teacher only —
  // the admin (owner/super_admin) always enters. Missing flags =
  // allowed. Entry inputs + Save honour the combined block.
  // isAdmin is NOT the bypass signal: it also covers the principal.
  const markEntryRole = isOwnerAdmin ? 'admin' : userRole;
  const isEntryClosedByAdmin = !isMarkEntryAllowedForExam(currentExam, markEntryEnabled, markEntryRole);
  const isEntryClosedForOthers = isOwnerAdmin && !isMarkEntryAllowedForExam(currentExam, markEntryEnabled);
  const isEntryDisabled = isExamLocked || isEntryClosedByAdmin;

  // Sagor 21 Dec: marks-entry list in student-ID order (numeric-aware).
  // Search, paste-column and next/auto-advance all follow this order.
  const enrolledStudents = students
    .filter(s => classNamesMatch(s.classLevel, selectedClass) && s.status === 'Active' && !s.isFormer)
    .filter(s => {
      if (!currentSubject || !currentSubject.group || currentSubject.group === 'All') return true;
      return s.group === currentSubject.group;
    })
    .sort((a, b) => {
      if (sortBy === 'roll') {
        const rollA = parseInt(toAsciiDigits(String(a.rollNumber ?? a.roll ?? '')), 10);
        const rollB = parseInt(toAsciiDigits(String(b.rollNumber ?? b.roll ?? '')), 10);
        if (!Number.isNaN(rollA) && !Number.isNaN(rollB) && rollA !== rollB) return rollA - rollB;
        if (Number.isNaN(rollA) !== Number.isNaN(rollB)) return Number.isNaN(rollA) ? 1 : -1;
        return String(a.rollNumber ?? a.roll ?? '').localeCompare(String(b.rollNumber ?? b.roll ?? '')) || a.name.localeCompare(b.name);
      }
      if (sortBy === 'id') {
        return compareStudentId(a, b);
      }
      return a.name.localeCompare(b.name);
    });

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message — a generic message
  // after a long silent wait is what made the Save button look dead.
  const confirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (language === 'bn' ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || MARKS_CLOUD_FAILURE_MESSAGE));

  // Flush any pending auto-save immediately, skipping any invalid records
  const flushPendingSave = useCallback(async (fromSaveButton?: unknown): Promise<'saved' | 'error' | 'idle'> => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    
    if (!effectiveSubject || !selectedExamId || isExamLocked) return 'idle';
    const studentIds = Object.keys(pendingUpdatesRef.current);
    if (studentIds.length === 0) return 'idle';

    // Admin switch gate: pending edits for a closed exam are refused,
    // never silently saved — the closed banner above explains why.
    // Pending edits are left untouched so they can still save if the
    // admin re-opens entry.
    if (isEntryClosedByAdmin) {
      setSaveStatus('error');
      return 'error';
    }

    const updates: (Omit<MarkRecord, 'id'> & { id?: string })[] = [];
    const remainingPending: Record<string, EditableMark> = {};

    const existingByStudent = latestMarksByStudent(marks, effectiveSubject.id, selectedExamId);
    studentIds.forEach(studentId => {
      const markData = pendingUpdatesRef.current[studentId];
      if (!markData) return;
      
      const validation = validateStudentMark(markData, effectiveSubject, language);
      if (!validation.isValid) {
        remainingPending[studentId] = markData;
        return;
      }

      // Cut back to blank over an existing entry = clear it
      // (tombstone, counts as not-entered), never a silent zero-F
      // and never the old mark resurfacing. Blank with no existing
      // entry creates nothing.
      const allBlank = !markData.isAbsent
        && (markData.obtained === '' || markData.obtained === undefined)
        && (markData.cq === '' || markData.cq === undefined)
        && (markData.mcq === '' || markData.mcq === undefined)
        && (markData.practical === '' || markData.practical === undefined);
      const componentBlank = !markData.isAbsent
        && (effectiveSubject.hasCQ || effectiveSubject.hasMCQ || effectiveSubject.hasPractical)
        && (markData.cq === '' || markData.cq === undefined)
        && (markData.mcq === '' || markData.mcq === undefined)
        && (markData.practical === '' || markData.practical === undefined);
      if (allBlank || componentBlank) {
        const existing = existingByStudent.get(studentId);
        if (existing) updates.push({
          id: existing.id, studentId, subjectId: effectiveSubject.id, examId: selectedExamId,
          obtained: 0, isAbsent: false, status: 'CLEARED',
          total: effectiveSubject.fullMarks, fullMarks: effectiveSubject.fullMarks, passMarks: effectiveSubject.passMarks,
        });
        return;
      }

      const obtained = markData.obtained === '' ? 0 : Number(markData.obtained);
      const cq = markData.cq === '' ? undefined : Number(markData.cq);
      const mcq = markData.mcq === '' ? undefined : Number(markData.mcq);
      const practical = markData.practical === '' ? undefined : Number(markData.practical);

      updates.push({
        studentId,
        subjectId: effectiveSubject.id,
        examId: selectedExamId,
        obtained,
        obtainedCQ: cq,
        obtainedMCQ: mcq,
        obtainedPractical: practical,
        isAbsent: markData.isAbsent,
        absentReason: markData.absentReason,
        total: effectiveSubject.fullMarks,
        fullMarks: effectiveSubject.fullMarks,
        passMarks: effectiveSubject.passMarks
      });
    });

    // 7 Nov 2026 Job 7 (instant save): the local mutation applies at
    // once and the UI responds immediately — the cloud confirm below
    // NEVER blocks this path. It runs in the background; on failure the
    // payload is queued, the affected rows show the amber 'cloud-এ
    // যায়নি' badge, and the banner offers Retry. 'saved' is set only
    // when the background confirm actually succeeds.
    let nextMarks: MarkRecord[] | null = null;
    let rejectedErrors: string[] = [];
    if (updates.length > 0) {
      setSaveStatus('saving');
      const result = bulkUpdateMarks(updates);
      nextMarks = result.marks;
      rejectedErrors = result.errors;
    }

    pendingUpdatesRef.current = remainingPending;
    const hadInvalid = Object.keys(remainingPending).length > 0 || rejectedErrors.length > 0;
    if (hadInvalid) {
      // Rejected rows (over-full, finalized/locked, absent-with-marks)
      // were skipped, not saved — name the reason instead of a bare red border.
      setInvalidMarksMessage(language === 'bn'
        ? (rejectedErrors.length > 0
          ? `${rejectedErrors.length}টি নম্বর সংরক্ষণ হয়নি — ${rejectedErrors[0]}`
          : 'কিছু নম্বর অবৈধ — লাল ঘরের নম্বর ঠিক করুন। অবৈধ নম্বর সংরক্ষণ হয়নি।')
        : (rejectedErrors.length > 0
          ? `${rejectedErrors.length} mark(s) were not saved — ${rejectedErrors[0]}`
          : 'Some marks are invalid — fix the highlighted fields. Invalid marks were not saved.'));
    } else {
      setInvalidMarksMessage(null);
    }
    // bulkUpdateMarks returns null when the exam closed after the
    // edits were typed — refuse, do not confirm anything.
    if (nextMarks === null) {
      setSaveStatus('error');
      return 'error';
    }
    if (nextMarks) {
      if (fromSaveButton) {
        setShowLocalSaveNote(true);
        if (localSaveNoteTimeoutRef.current) clearTimeout(localSaveNoteTimeoutRef.current);
        localSaveNoteTimeoutRef.current = setTimeout(() => setShowLocalSaveNote(false), 2500);
      }
      const seq = ++saveSeqRef.current;
      void confirmMarksCloudSync(nextMarks).then((result) => {
        if (seq !== saveSeqRef.current) return;
        if (!result.success) {
          setCloudFailure(confirmErrorMessage(result));
          lastFailedMarksRef.current = nextMarks;
          setSaveStatus('error');
          return;
        }
        setCloudFailure(null);
        lastFailedMarksRef.current = null;
        setSaveStatus(hadInvalid ? 'error' : 'saved');
      }).catch((err) => {
        console.error('Background marks cloud confirm failed:', err);
        if (seq !== saveSeqRef.current) return;
        setCloudFailure(MARKS_CLOUD_FAILURE_MESSAGE);
        lastFailedMarksRef.current = nextMarks;
        setSaveStatus('error');
      });
    }
    if (hadInvalid) {
      setSaveStatus('error');
      return 'error';
    }
    setSaveStatus(nextMarks ? 'saving' : 'saved');
    return 'saved';
  }, [effectiveSubject, selectedExamId, bulkUpdateMarks, confirmMarksCloudSync, language, isExamLocked, isEntryClosedByAdmin, marks]);

  // Retry re-confirms the last failed marks list (never re-saves).
  const retryMarksCloudSync = async () => {
    const list = lastFailedMarksRef.current;
    if (!list || isRetrying) return;
    setIsRetrying(true);
    // A retry supersedes any background confirm still in flight — its
    // late callback must not overwrite the retry's outcome.
    saveSeqRef.current++;
    try {
      const result = await confirmMarksCloudSync(list);
      if (result.success) {
        setCloudFailure(null);
        lastFailedMarksRef.current = null;
        setSaveStatus('saved');
      } else {
        setCloudFailure(confirmErrorMessage(result));
      }
    } catch (err) {
      console.error('Marks cloud retry failed:', err);
      setCloudFailure(MARKS_CLOUD_FAILURE_MESSAGE);
    } finally {
      setIsRetrying(false);
    }
  };

  // Initialize local state when selection changes
  useEffect(() => {
    flushPendingSave();

    const initialMarks: Record<string, EditableMark> = {};
    if (currentSubject && selectedExamId) {
      const existingByStudent = latestMarksByStudent(marks, currentSubject.id, selectedExamId);
      enrolledStudents.forEach(student => {
        const existing = existingByStudent.get(student.id);
        initialMarks[student.id] = {
          obtained: existing ? existing.obtained : '',
          cq: existing?.obtainedCQ ?? '',
          mcq: existing?.obtainedMCQ ?? '',
          practical: existing?.obtainedPractical ?? '',
          isAbsent: existing?.isAbsent ?? false,
          absentReason: existing?.absentReason ?? ''
        };
      });
    }
    setLocalMarks(initialMarks);
    // Truthful-save Step 2-বাকি: flush নিজেই terminal status
    // ('saved'/'error') সেট করে — এখানে আর unconditional 'saved'
    // বসানো যাবে না, নইলে cloud-failure ঢাকা পড়বে।
  }, [selectedClass, selectedSubjectId, selectedExamId, currentSubject?.id]); 

  // Clean up on unmount
  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleInputChange = (studentId: string, field: 'obtained' | 'cq' | 'mcq' | 'practical' | 'isAbsent' | 'absentReason', value: string | boolean) => {
    if (isExamLocked || isEntryClosedByAdmin) return;

    setLocalMarks(prev => {
      const current = prev[studentId] || { obtained: '', cq: '', mcq: '', practical: '', isAbsent: false };
      const updated = { ...current, [field]: value };
      
      if (field === 'isAbsent' && value === true) {
        updated.obtained = 0;
        updated.cq = 0;
        updated.mcq = 0;
        updated.practical = 0;
      }

      // Auto-calculate total if breakdown present
      if (currentSubject && (currentSubject.hasCQ || currentSubject.hasMCQ || currentSubject.hasPractical) && field !== 'isAbsent' && field !== 'absentReason') {
        const parse = (val: string | number | undefined | null) => (val === undefined || val === null || val === '') ? 0 : parseFloat(String(val));
        
        const cqVal = field === 'cq' ? parse(value as string) : parse(current.cq);
        const mcqVal = field === 'mcq' ? parse(value as string) : parse(current.mcq);
        const practicalVal = field === 'practical' ? parse(value as string) : parse(current.practical);
        updated.obtained = cqVal + mcqVal + practicalVal;
      }

      pendingUpdatesRef.current[studentId] = updated;

      const validation = validateStudentMark(updated, effectiveSubject, language);
      if (!validation.isValid) {
        setSaveStatus('error');
        // Invalid marks show a message, not just a red border — the
        // flush re-checks all pending rows and clears this once every
        // pending edit is valid.
        setInvalidMarksMessage(language === 'bn'
          ? 'কিছু নম্বর অবৈধ — লাল ঘরের নম্বর ঠিক করুন। অবৈধ নম্বর সংরক্ষণ হয়নি।'
          : 'Some marks are invalid — fix the highlighted fields. Invalid marks were not saved.');
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      } else {
        setSaveStatus('saving');
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        // 2s quiet before autosave: 350ms fired the whole save chain
        // (cloud confirm + portal rebuild) between students while typing.
        const delay = field === 'isAbsent' ? 350 : 2000;
        saveTimeoutRef.current = setTimeout(() => {
          flushPendingSave();
        }, delay);
      }

      return {
        ...prev,
        [studentId]: updated
      };
    });
  };

  const focusNextMarksInput = (el: HTMLInputElement) => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-desktop-marks-input="1"]:not(:disabled)'));
    const idx = inputs.indexOf(el);
    inputs[idx + 1]?.focus();
    inputs[idx + 1]?.select?.();
  };
  const handleMarksPaste = (e: React.ClipboardEvent<HTMLInputElement>, studentId: string, field: 'obtained' | 'cq' | 'mcq' | 'practical') => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\n')) return;
    e.preventDefault();
    const values = parsePasteColumn(text);
    const start = enrolledStudents.findIndex(st => st.id === studentId);
    values.forEach((v, i) => {
      const st = enrolledStudents[start + i];
      if (!st || v === null) return;
      if (v === 'ABSENT') handleInputChange(st.id, 'isAbsent', true);
      else handleInputChange(st.id, field, v);
    });
  };
  const enteredCount = enrolledStudents.filter(st => {
    const m = localMarks[st.id];
    return m && (m.isAbsent || m.obtained !== '' && m.obtained !== undefined);
  }).length;
  const visibleStudents = enrolledStudents.filter(st => matchesMarksSearch(st, marksSearch));

  const handleDownloadMarksPdf = async () => {
    if (!currentSubject || !currentExam || enrolledStudents.length === 0 || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const isBn = language === 'bn';
      const schoolName = escapeHtml(isBn ? (schoolProfile?.nameBn || schoolProfile?.name || '') : (schoolProfile?.name || ''));
      const schoolAddr = escapeHtml(isBn ? (schoolProfile?.addressBn || schoolProfile?.address || '') : (schoolProfile?.address || ''));
      const examTitle = escapeHtml(isBn ? (currentExam.nameBn || currentExam.name) : currentExam.name);
      const subjectTitle = escapeHtml(isBn ? (currentSubject.nameBn || currentSubject.name) : currentSubject.name);
      const classTitle = escapeHtml(selectedClass);
      const hasCQ = !!currentSubject.hasCQ;
      const hasMCQ = !!currentSubject.hasMCQ;
      const hasPractical = !!currentSubject.hasPractical;

      let passedCount = 0;
      let failedCount = 0;
      let absentCount = 0;

      const rowsHtml = enrolledStudents.map((st, idx) => {
        const m = localMarks[st.id];
        const hasVal = m && (m.isAbsent || (m.obtained !== '' && m.obtained !== undefined));
        const isAbs = !!m?.isAbsent;
        const numObt = m && m.obtained !== '' && m.obtained !== undefined ? Number(m.obtained) : 0;
        const gr = hasVal ? calculateSubjectGrade(numObt, effectiveSubject?.fullMarks, undefined, isAbs, effectiveSubject?.passMarks) : '—';
        const gp = hasVal && !isAbs ? calculateSubjectGradePoint(numObt, effectiveSubject?.fullMarks, undefined, isAbs, effectiveSubject?.passMarks).toFixed(2) : '—';
        if (hasVal) {
          if (isAbs) absentCount++;
          else if (gr === 'F') failedCount++;
          else passedCount++;
        }
        const rollText = escapeHtml(st.rollNumber || st.roll || idx + 1);
        const idText = escapeHtml(st.studentId || '—');
        const nameText = escapeHtml(isBn ? (st.nameBn || st.name) : st.name);
        const cqText = hasVal ? (isAbs ? '—' : escapeHtml(m?.cq !== '' && m?.cq !== undefined ? m.cq : '—')) : '—';
        const mcqText = hasVal ? (isAbs ? '—' : escapeHtml(m?.mcq !== '' && m?.mcq !== undefined ? m.mcq : '—')) : '—';
        const prText = hasVal ? (isAbs ? '—' : escapeHtml(m?.practical !== '' && m?.practical !== undefined ? m.practical : '—')) : '—';
        const totText = hasVal ? (isAbs ? (isBn ? 'অনুপস্থিত' : 'ABS') : escapeHtml(m?.obtained)) : '—';
        const statusColor = isAbs ? '#64748b' : gr === 'F' ? '#b91c1c' : hasVal ? '#065f46' : '#94a3b8';
        return `
          <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
            <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${rollText}</td>
            <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-family:'Anek Bangla',sans-serif;">${idText}</td>
            <td style="border:1px solid #334155;padding:5px 8px;text-align:left;font-weight:600;">${nameText}</td>
            ${hasCQ ? `<td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${cqText}</td>` : ''}
            ${hasMCQ ? `<td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${mcqText}</td>` : ''}
            ${hasPractical ? `<td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${prText}</td>` : ''}
            <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;color:${statusColor};">${totText}</td>
            <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;color:${statusColor};">${escapeHtml(gr)}</td>
            <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(gp)}</td>
          </tr>`;
      }).join('');

      const sheet = document.createElement('div');
      sheet.className = 'font-bangla';
      sheet.style.padding = '18px 20px';
      sheet.style.background = '#ffffff';
      sheet.style.color = '#0f172a';
      sheet.innerHTML = `
        <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;">
          <div style="font-size:20px;font-weight:900;line-height:1.3;">${schoolName}</div>
          ${schoolAddr ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${schoolAddr}</div>` : ''}
          <div style="display:inline-block;margin-top:8px;padding:3px 16px;border:1px solid #0f172a;background:#f1f5f9;font-size:12px;font-weight:800;">
            ${isBn ? 'বিষয়ভিত্তিক নম্বর বিবরণী' : 'Subject Marks Sheet'}
          </div>
          <div style="font-size:12px;font-weight:700;margin-top:6px;">
            ${examTitle} &nbsp;|&nbsp; ${isBn ? 'শ্রেণি' : 'Class'}: ${classTitle} &nbsp;|&nbsp; ${isBn ? 'বিষয়' : 'Subject'}: ${subjectTitle}
          </div>
          <div style="font-size:11px;color:#334155;margin-top:3px;">
            ${isBn ? 'পূর্ণমান' : 'Full'}: ${escapeHtml(effectiveSubject?.fullMarks ?? 100)}
            &nbsp;•&nbsp; ${isBn ? 'পাস নম্বর' : 'Pass'}: ${escapeHtml(effectiveSubject?.passMarks ?? 33)}
            &nbsp;•&nbsp; ${isBn ? 'নম্বর এন্ট্রি' : 'Entered'}: ${escapeHtml(enteredCount)}/${escapeHtml(enrolledStudents.length)}
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
          <thead>
            <tr style="background:#e2e8f0;color:#0f172a;font-weight:800;">
              <th style="border:1px solid #334155;padding:6px;width:52px;text-align:center;">${isBn ? 'রোল' : 'Roll'}</th>
              <th style="border:1px solid #334155;padding:6px;width:82px;text-align:center;">${isBn ? 'আইডি' : 'ID'}</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:left;">${isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
              ${hasCQ ? `<th style="border:1px solid #334155;padding:6px;width:64px;text-align:center;">CQ (${escapeHtml(effectiveSubject?.cqMarks ?? '')})</th>` : ''}
              ${hasMCQ ? `<th style="border:1px solid #334155;padding:6px;width:64px;text-align:center;">MCQ (${escapeHtml(effectiveSubject?.mcqMarks ?? '')})</th>` : ''}
              ${hasPractical ? `<th style="border:1px solid #334155;padding:6px;width:68px;text-align:center;">${isBn ? 'ব্যবহারিক' : 'Prac'} (${escapeHtml(effectiveSubject?.practicalMarks ?? '')})</th>` : ''}
              <th style="border:1px solid #334155;padding:6px;width:78px;text-align:center;">${isBn ? 'প্রাপ্ত নম্বর' : 'Total'}</th>
              <th style="border:1px solid #334155;padding:6px;width:56px;text-align:center;">${isBn ? 'গ্রেড' : 'Grade'}</th>
              <th style="border:1px solid #334155;padding:6px;width:56px;text-align:center;">GP</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div data-pdf-keep="1" style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;border:1px solid #334155;background:#f8fafc;padding:7px 12px;font-size:11px;font-weight:700;">
            <span>${isBn ? 'মোট শিক্ষার্থী' : 'Total'}: ${escapeHtml(enrolledStudents.length)}</span>
            <span>${isBn ? 'নম্বর উঠেছে' : 'Entered'}: ${escapeHtml(enteredCount)}</span>
            <span style="color:#065f46;">${isBn ? 'পাস' : 'Passed'}: ${escapeHtml(passedCount)}</span>
            <span style="color:#b91c1c;">${isBn ? 'ফেল' : 'Failed'}: ${escapeHtml(failedCount)}</span>
            <span style="color:#475569;">${isBn ? 'অনুপস্থিত' : 'Absent'}: ${escapeHtml(absentCount)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:38px;font-size:11px;font-weight:700;">
            <div style="width:170px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'বিষয় শিক্ষকের স্বাক্ষর' : 'Subject Teacher'}</div>
            <div style="width:170px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'প্রধান শিক্ষক / সুপার' : 'Principal / Superintendent'}</div>
          </div>
        </div>
      `;

      const fname = `Marks_${sanitizePdfFilename(selectedClass)}_${sanitizePdfFilename(currentExam.name)}_${sanitizePdfFilename(currentSubject.name)}`;
      const ok = await exportStyledElementToPdf(sheet, {
        filename: fname,
        orientation: 'portrait',
        marginMm: 8,
        desiredScale: 2.1,
        footerLeft: `${selectedClass} • ${currentSubject.name}`,
      });
      if (!ok) window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Status */}
      <PageHeader
        icon={Sparkles}
        title={language === 'bn' ? 'নম্বর এন্ট্রি ও মূল্যায়ন' : 'Marks Entry & Evaluation'}
      >
        <div className="flex items-center gap-3">
          {isExamLocked && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-bold rounded-xl border border-amber-200 dark:border-amber-800">
              <Lock size={14} />
              {language === 'bn' ? 'পরীক্ষা চূড়ান্তকৃত (Read-Only)' : 'Finalized (Read-Only)'}
            </div>
          )}

          {isEntryClosedByAdmin && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 text-xs font-bold rounded-xl border border-rose-200 dark:border-rose-800">
              <Lock size={14} />
              {language === 'bn' ? 'মার্ক এন্ট্রি বন্ধ (এডমিন)' : 'Marks entry closed (admin)'}
            </div>
          )}

          {isEntryClosedForOthers && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800">
              {language === 'bn' ? 'এন্ট্রি খোলা (admin) · অধ্যক্ষ/শিক্ষকদের জন্য বন্ধ' : 'Entry open (admin) · closed for principal/teachers'}
            </div>
          )}

          {/* Auto-Save Indicator */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-slate-800/60 text-gray-600 dark:text-slate-300 text-xs font-bold rounded-xl border border-gray-200 dark:border-slate-700">
            {saveStatus === 'saving' && (
              <>
                <Loader2 size={13} className="animate-spin text-[var(--color-brand)] dark:text-teal-300" />
                <span className="text-[var(--color-brand)] dark:text-teal-300">{language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'}</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <>
                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">{language === 'bn' ? 'সংরক্ষিত' : 'Saved'}</span>
              </>
            )}
            {saveStatus === 'error' && (
              <>
                <AlertTriangle size={13} className="text-amber-600 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-400">{language === 'bn' ? 'ত্রুটি' : 'Error'}</span>
              </>
            )}
          </div>

          <button
            onClick={flushPendingSave}
            disabled={isEntryDisabled || saveStatus === 'saving'}
            className="px-3.5 py-1.5 bg-[var(--color-brand)] text-white rounded-xl text-xs font-bold hover:bg-[var(--color-brand-hover)] transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                {language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'}
              </>
            ) : (
              <>
                <Save size={14} />
                {language === 'bn' ? 'সেভ করুন' : 'Save'}
              </>
            )}
          </button>
        </div>
      </PageHeader>

      {/* Admin-switch closed banner (Nov 2026): entry refused while
          closed; pending edits stay untouched for a later re-open. No
          retry button — retrying a cloud confirm must never write
          marks for a closed exam. */}
      {isEntryClosedByAdmin && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-center gap-3">
          <Lock size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="flex-1 text-xs font-bold leading-relaxed">
            {language === 'bn'
              ? 'মার্ক এন্ট্রি এখন বন্ধ আছে — এডমিন এই পরীক্ষার জন্য এন্ট্রি বন্ধ রেখেছেন। এন্ট্রি চালু করতে Exam Management থেকে মার্ক এন্ট্রি খুলতে হবে।'
              : 'Marks entry is closed for this exam by the admin. Re-open it from Exam Management to enter marks again.'}
          </div>
        </div>
      )}

      {/* Finalized/archived exam: inputs are read-only — say so in a
          banner, not only the small header badge (23 Dec সন্ধ্যা:
          "কিছুই লেখা যাচ্ছে না" with no visible reason). */}
      {isExamLocked && !isEntryClosedByAdmin && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-3">
          <Lock size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
          <div className="flex-1 text-xs font-bold leading-relaxed">
            {language === 'bn'
              ? 'এই পরীক্ষা চূড়ান্তকৃত — নম্বরের ঘরগুলো বন্ধ (শুধু দেখা যাবে)। নম্বর বসাতে হলে Exam Management থেকে পরীক্ষার অবস্থা আবার চলমান করতে হবে।'
              : 'This exam is finalized — mark fields are read-only. Set the exam back to running from Exam Management to enter marks.'}
          </div>
        </div>
      )}

      {/* Job 7 (instant save): cloud-failure banner — the marks stay
          local, retry re-confirms the same list only. The message is
          specific: a timeout says so explicitly. */}
      {cloudFailure && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-3">
          <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
          <div className="flex-1 text-xs font-bold leading-relaxed">{cloudFailure}</div>
          <button
            type="button"
            onClick={retryMarksCloudSync}
            disabled={isRetrying}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRetrying
              ? (language === 'bn' ? 'আবার চেষ্টা করা হচ্ছে...' : 'Retrying...')
              : (language === 'bn' ? RETRY_LABEL : 'Retry')}
          </button>
        </div>
      )}

      {/* Job 7 (instant save): the local mutation applied at once — this
          means 'saved on this device, syncing', never a cloud success.
          The header spinner shows the background confirm; 'সংরক্ষিত'
          appears only when it actually lands. */}
      {showLocalSaveNote && !cloudFailure && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 flex items-center gap-3">
          <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="flex-1 text-xs font-bold leading-relaxed">
            {language === 'bn'
              ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…'
              : 'Saved on this device — syncing to cloud…'}
          </div>
        </div>
      )}

      {/* Invalid marks: message text next to the red border — the
          per-field error sits under each invalid input below. */}
      {invalidMarksMessage && !isEntryClosedByAdmin && (
        <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-300 flex items-center gap-3">
          <AlertCircle size={16} className="text-red-600 dark:text-red-400 shrink-0" />
          <div className="flex-1 text-xs font-bold leading-relaxed">{invalidMarksMessage}</div>
        </div>
      )}

      {/* Control Filters */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-slate-800 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 items-center w-full sm:w-auto">
          {/* Exam Selector */}
          <div className="flex flex-col gap-1 w-full">
            <label className="text-[11px] font-bold text-gray-600 dark:text-slate-300">{t('exam')}:</label>
            <select
              className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white w-full"
              value={selectedExamId}
              onChange={e => setSelectedExamId(e.target.value)}
            >
              {exams.map(e => (
                <option key={e.id} value={e.id}>{language === 'bn' ? (e.nameBn || e.name) : e.name}</option>
              ))}
            </select>
          </div>

          {/* Class Selector */}
          <div className="flex flex-col gap-1 w-full">
            <label className="text-[11px] font-bold text-gray-600 dark:text-slate-300">{t('selectClass')}:</label>
            <select
              className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white w-full"
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
            >
              {allowedClasses.map(c => (
                <option key={c.id} value={c.name}>{language === 'bn' ? (c.displayName || c.nameBn || c.name) : c.name}</option>
              ))}
            </select>
          </div>

          {/* Subject Selector */}
          <div className="flex flex-col gap-1 w-full">
            <label className="text-[11px] font-bold text-gray-600 dark:text-slate-300">{t('subject')}:</label>
            <select
              className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white w-full sm:min-w-[200px]"
              value={selectedSubjectId}
              onChange={e => setSelectedSubjectId(e.target.value)}
            >
              {filteredSubjects.map(s => (
                <option key={s.id} value={s.id}>
                  {language === 'bn' ? (s.nameBn || s.name) : s.name} (পূর্ণমান: {s.fullMarks})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Total Students Counter */}
        <div className="text-xs font-bold text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-gray-100 dark:border-slate-800 self-stretch sm:self-auto text-center sm:text-left">
          {language === 'bn' ? `শিক্ষার্থী সংখ্যা: ${enrolledStudents.length} জন` : `Enrolled Students: ${enrolledStudents.length}`}
        </div>
      </div>

      {/* Marks Table or Friendly Empty State */}
      {filteredSubjects.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-10 border border-slate-200/80">
          <EmptyState
            icon={BookOpen}
            title={language === 'bn' ? `${selectedClass} শ্রেণীতে কোনো বিষয় যোগ করা হয়নি` : `No subjects found in ${selectedClass}`}
            description={language === 'bn' 
              ? 'প্রথমে বিষয় যোগ করুন।' 
              : 'Add a subject first.'}
            actionLabel={language === 'bn' ? 'প্রথম বিষয় যোগ করুন' : 'Add First Subject'}
            actionIcon={Plus}
            onAction={() => onNavigate ? onNavigate('subjects') : null}
            secondaryActionLabel={allowedClasses.length > 1 ? (language === 'bn' ? 'অন্য শ্রেণি নির্বাচন' : 'Change Class') : undefined}
            onSecondaryAction={() => {
              const nextClass = allowedClasses.find(c => c.name !== selectedClass);
              if (nextClass) setSelectedClass(nextClass.name);
            }}
            badge={language === 'bn' ? 'বিষয় অনুপস্থিত' : 'No Subjects'}
          />
        </div>
      ) : (
        <div className="mobile-responsive-table bg-white dark:bg-slate-900 rounded-2xl border border-gray-100 dark:border-slate-800 overflow-hidden">
          <div className="p-3 bg-gray-50/80 dark:bg-slate-800/50 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between print:hidden">
            <span className="text-xs font-bold text-gray-700 dark:text-slate-300">
              {selectedClass} • {currentSubject?.nameBn || currentSubject?.name}{exams.find(e => e.id === selectedExamId)?.name ? ` • ${exams.find(e => e.id === selectedExamId)?.name}` : ''}
              {' · '}নম্বর ওঠা {enteredCount}/{enrolledStudents.length}
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <input type="search" value={marksSearch} onChange={e => setMarksSearch(e.target.value)}
                placeholder="রোল বা নাম দিয়ে খুঁজুন"
                className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white w-48 sm:w-52" />
              <button
                type="button"
                onClick={handleDownloadMarksPdf}
                disabled={isDownloadingPdf || enrolledStudents.length === 0}
                className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                title={language === 'bn' ? 'নম্বর শিট সরাসরি PDF ডাউনলোড করুন' : 'Download marks sheet PDF'}
              >
                {isDownloadingPdf ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                <span>{language === 'bn' ? 'PDF ডাউনলোড' : 'PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-xl bg-[var(--color-brand)] hover:bg-[var(--color-brand-hover)] active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                title={language === 'bn' ? 'নম্বর তালিকা প্রিন্ট করুন' : 'Print marks table'}
              >
                <Printer size={13} />
                <span>{language === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/80 border-b border-gray-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs w-16">রোল</th>
                  <th className="px-4 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs">শিক্ষার্থীর নাম</th>
                  
                  {currentSubject?.hasCQ && (
                    <th className="px-3 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-28">
                      CQ ({effectiveSubject?.cqMarks})
                    </th>
                  )}

                  {currentSubject?.hasMCQ && (
                    <th className="px-3 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-28">
                      MCQ ({effectiveSubject?.mcqMarks})
                    </th>
                  )}

                  {currentSubject?.hasPractical && (
                    <th className="px-3 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-28">
                      ব্যবহারিক ({effectiveSubject?.practicalMarks})
                    </th>
                  )}

                  <th className="px-3 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-32">
                    মোট নম্বর ({effectiveSubject?.fullMarks || 100})
                  </th>

                  <th className="px-3 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-24">গ্রেড / GPA</th>
                  <th className="px-4 py-3 font-bold text-gray-700 dark:text-slate-200 text-xs text-center w-24">অনুপস্থিত</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                {enrolledStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 sm:p-12">
                      <EmptyState
                        icon={Users}
                        title={language === 'bn' ? `${selectedClass} শ্রেণীতে কোনো শিক্ষার্থী নেই` : `No students enrolled in ${selectedClass}`}
                        description={language === 'bn' 
                          ? 'প্রথমে শিক্ষার্থী ভর্তি করুন।' 
                          : 'Enroll a student first.'}
                        actionLabel={language === 'bn' ? 'শিক্ষার্থী ভর্তি করুন' : 'Add First Student'}
                        actionIcon={UserPlus}
                        onAction={() => onNavigate ? onNavigate('students') : null}
                        secondaryActionLabel={allowedClasses.length > 1 ? (language === 'bn' ? 'অন্য শ্রেণি দেখুন' : 'Switch Class') : undefined}
                        onSecondaryAction={() => {
                          const nextClass = allowedClasses.find(c => c.name !== selectedClass);
                          if (nextClass) setSelectedClass(nextClass.name);
                        }}
                        badge={language === 'bn' ? 'শূন্য শিক্ষার্থী' : 'No Students'}
                      />
                    </td>
                  </tr>
                ) : (
                visibleStudents.map((student, idx) => {
                  const mark = localMarks[student.id] || { obtained: '', cq: '', mcq: '', practical: '', isAbsent: false };
                  const validation = validateStudentMark(mark, effectiveSubject, language);
                  const isAbsent = mark.isAbsent;
                  // Row's saved record — its amber badge shows when the
                  // background cloud confirm failed and the payload is
                  // still queued (local-only).
                  const existingMark = currentSubject && selectedExamId
                    ? marks.find(m =>
                        m.studentId === student.id &&
                        m.subjectId === currentSubject.id &&
                        m.examId === selectedExamId)
                    : undefined;
                  
                  const numObtained = mark.obtained === '' ? 0 : Number(mark.obtained);
                  const grade = calculateSubjectGrade(numObtained, effectiveSubject?.fullMarks, undefined, isAbsent, effectiveSubject?.passMarks);
                  const gradePoint = calculateSubjectGradePoint(numObtained, effectiveSubject?.fullMarks, undefined, isAbsent, effectiveSubject?.passMarks);

                  return (
                    <tr key={student.id} className={idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-gray-50/40'}>
                      <td className="px-4 py-3 font-mono font-bold text-xs text-gray-700 dark:text-slate-200">
                        {student.rollNumber || student.roll || idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900 dark:text-white text-xs font-bangla">{student.name}</div>
                        <div className="text-[10px] text-gray-400 dark:text-slate-500 font-mono">{student.studentId || student.id}</div>
                        {existingMark && isRecordUnconfirmed('marks', existingMark.id) && (
                          <UnconfirmedBadge isBn={language === 'bn'} />
                        )}
                      </td>

                      {/* CQ Input */}
                      {currentSubject?.hasCQ && (
                        <td className="px-3 py-2 text-center">
                          <input
                            type="text" inputMode="decimal"
                            disabled={isAbsent || isEntryDisabled}
                            value={mark.cq ?? ''}
                            data-desktop-marks-input="1" onPaste={e => handleMarksPaste(e, student.id, 'cq')}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); focusNextMarksInput(e.currentTarget); } }}
                            onChange={e => { handleInputChange(student.id, 'cq', normalizeMarkInput(e.target.value)); if (shouldAutoAdvance(normalizeMarkInput(e.target.value), effectiveSubject?.cqMarks ?? 0)) focusNextMarksInput(e.target); }}
                            className={`w-20 text-center border rounded-lg p-1.5 text-xs font-bold ${
                              validation.cqError ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200' : 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white border-gray-200 dark:border-slate-700'
                            } disabled:bg-gray-100 disabled:opacity-50`}
                            placeholder="0"
                          />
                          {validation.cqError && (
                            <div className="mt-1 text-[10px] leading-tight font-bold text-red-600 dark:text-red-400">{validation.cqError}</div>
                          )}
                        </td>
                      )}

                      {/* MCQ Input */}
                      {currentSubject?.hasMCQ && (
                        <td className="px-3 py-2 text-center">
                          <input
                            type="text" inputMode="decimal"
                            disabled={isAbsent || isEntryDisabled}
                            value={mark.mcq ?? ''}
                            data-desktop-marks-input="1" onPaste={e => handleMarksPaste(e, student.id, 'mcq')}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); focusNextMarksInput(e.currentTarget); } }}
                            onChange={e => { handleInputChange(student.id, 'mcq', normalizeMarkInput(e.target.value)); if (shouldAutoAdvance(normalizeMarkInput(e.target.value), effectiveSubject?.mcqMarks ?? 0)) focusNextMarksInput(e.target); }}
                            className={`w-20 text-center border rounded-lg p-1.5 text-xs font-bold ${
                              validation.mcqError ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200' : 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white border-gray-200 dark:border-slate-700'
                            } disabled:bg-gray-100 disabled:opacity-50`}
                            placeholder="0"
                          />
                          {validation.mcqError && (
                            <div className="mt-1 text-[10px] leading-tight font-bold text-red-600 dark:text-red-400">{validation.mcqError}</div>
                          )}
                        </td>
                      )}

                      {/* Practical Input */}
                      {currentSubject?.hasPractical && (
                        <td className="px-3 py-2 text-center">
                          <input
                            type="text" inputMode="decimal"
                            disabled={isAbsent || isEntryDisabled}
                            value={mark.practical ?? ''}
                            data-desktop-marks-input="1" onPaste={e => handleMarksPaste(e, student.id, 'practical')}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); focusNextMarksInput(e.currentTarget); } }}
                            onChange={e => { handleInputChange(student.id, 'practical', normalizeMarkInput(e.target.value)); if (shouldAutoAdvance(normalizeMarkInput(e.target.value), effectiveSubject?.practicalMarks ?? 0)) focusNextMarksInput(e.target); }}
                            className={`w-20 text-center border rounded-lg p-1.5 text-xs font-bold ${
                              validation.practicalError ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200' : 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white border-gray-200 dark:border-slate-700'
                            } disabled:bg-gray-100 disabled:opacity-50`}
                            placeholder="0"
                          />
                          {validation.practicalError && (
                            <div className="mt-1 text-[10px] leading-tight font-bold text-red-600 dark:text-red-400">{validation.practicalError}</div>
                          )}
                        </td>
                      )}

                      {/* Total Obtained */}
                      <td className="px-3 py-2 text-center">
                        <input
                          type="text" inputMode="decimal"
                          disabled={isAbsent || isEntryDisabled || currentSubject?.hasCQ || currentSubject?.hasMCQ || currentSubject?.hasPractical}
                          value={mark.obtained ?? ''}
                          data-desktop-marks-input="1" onPaste={e => handleMarksPaste(e, student.id, 'obtained')}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); focusNextMarksInput(e.currentTarget); } }}
                            onChange={e => { handleInputChange(student.id, 'obtained', normalizeMarkInput(e.target.value)); if (shouldAutoAdvance(normalizeMarkInput(e.target.value), effectiveSubject?.fullMarks ?? 0)) focusNextMarksInput(e.target); }}
                          className={`w-24 text-center border rounded-lg p-1.5 text-xs font-black ${
                            validation.obtainedError ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200' : 'bg-gray-50 dark:bg-slate-800/60 text-slate-900 dark:text-teal-200 border-gray-200 dark:border-slate-700'
                          } disabled:opacity-75`}
                          placeholder="0"
                        />
                        {validation.obtainedError && (
                          <div className="mt-1 text-[10px] leading-tight font-bold text-red-600 dark:text-red-400">{validation.obtainedError}</div>
                        )}
                      </td>

                      {/* Grade / GPA preview */}
                      <td className="px-3 py-2 text-center">
                        {isAbsent ? (
                          <span className="text-[11px] font-bold text-gray-400 dark:text-slate-500">ABS</span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <span className={`text-xs font-black px-2 py-0.5 rounded ${
                              grade === 'F' ? 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-400' : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                            }`}>
                              {grade}
                            </span>
                            <span className="text-[10px] font-mono text-gray-500 dark:text-slate-400">
                              ({gradePoint.toFixed(1)})
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Absent Toggle */}
                      <td className="px-4 py-2 text-center">
                        <label className="inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isEntryDisabled}
                            checked={isAbsent}
                            onChange={e => handleInputChange(student.id, 'isAbsent', e.target.checked)}
                            className="rounded text-red-600 dark:text-red-400 focus:ring-red-500"
                          />
                        </label>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
};
