import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  dailyAttendanceService,
  isFridayDate,
  validateRemarkAttendance,
  cappedAttendanceRate,
  DailyStudentAttendanceRecord,
  DailyStaffAttendanceRecord,
  AttendanceStatus
} from '../../services/dailyAttendanceService';
import { formatNumber, formatSafeDate } from '../../services/utils';
import { ATTENDANCE_CLOUD_FAILURE_MESSAGE, RETRY_LABEL } from '../../services/cloudConfirm';
import {
  generateAbsentSmsText,
} from '../../services/smsNotificationService';
import {
  sendInboxMessages,
  logShareOpened,
  type InboxSendInput,
} from '../../services/guardianMessagesService';
import {
  absenceAlertSourceId,
  buildWhatsAppLink,
  buildSmsLink,
  buildWhatsAppShareLink,
  canShareViaPhone,
} from '../../services/guardianMessageRules';
import { UnconfirmedBadge } from '../ui/UnconfirmedBadge';
import { Button } from '../ui/Button';
import { RosterCard, RosterSummaryChips } from './RosterCard';
import { 
  Calendar, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Users, 
  UserCheck, 
  UserX, 
  Phone, 
  MessageSquare, 
  Printer, 
  Download, 
  Sparkles, 
  Save, 
  RotateCcw,
  GraduationCap,
  Briefcase,
  Check,
  Send,
  HelpCircle,
  Copy,
  ExternalLink,
  Share2,
  FileText,
  Loader2,
  Award,
  Edit3
} from 'lucide-react';

interface DailyAttendanceHubProps {
  onNavigateTab?: (tab: string) => void;
  initialMode?: 'students' | 'staff' | 'absentees' | 'sync_exam';
  hideTopSwitcher?: boolean;
}

export const DailyAttendanceHub: React.FC<DailyAttendanceHubProps> = ({ 
  onNavigateTab, 
  initialMode = 'students',
  hideTopSwitcher = false
}) => {
  const { 
    students = [], 
    classes = [], 
    teachers = [], 
    dailyStudentAttendance = [],
    dailyStaffAttendance = [],
    hasPermission,
    confirmAttendanceCloudSync,
    confirmStaffAttendanceCloudSync,
    isRecordUnconfirmed,
    exams = [], 
    remarks = [], 
    updateRemark, 
    schoolProfile, 
    language, 
    t,
    authUser,
  } = useApp();
  const isBn = language === 'bn';

  const [activeMode, setActiveMode] = useState<'students' | 'staff' | 'absentees' | 'sync_exam'>(initialMode);

  useEffect(() => {
    if (initialMode) {
      setActiveMode(initialMode);
    }
  }, [initialMode]);
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  // Master audit F5: Friday is the weekly holiday — the picker refuses
  // it and the saves refuse it too (a Friday can still be the initial
  // date when the Hub opens on a Friday). One message, shown by the
  // date picker, so the admin sees why nothing saved.
  const [fridayNotice, setFridayNotice] = useState<string | null>(() =>
    isFridayDate(new Date().toISOString().split('T')[0])
      ? 'শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।'
      : null
  );
  const handleDateChange = (value: string) => {
    if (isFridayDate(value)) {
      setFridayNotice('শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।');
      return;
    }
    setFridayNotice(null);
    setSelectedDate(value);
  };
  const [selectedClass, setSelectedClass] = useState<string>(classes[0]?.name || '১ম শ্রেণি');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'syncing' | 'saved' | 'error'>('idle');

  // 7 Nov 2026 Job 7 (staff attendance ONLY — the student save above is
  // untouched): instant/optimistic staff save. The old staff path
  // block-awaited the cloud confirm and on failure showed only a
  // generic 5-second button label. Now the local save applies at once,
  // the confirm runs in the BACKGROUND, and a failure stays visible as
  // a persistent amber banner + per-row 'cloud-এ যায়নি' badges until
  // it is retried or lands. No timeout ever clears the error.
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffSyncing, setStaffSyncing] = useState(false);
  const [staffRetrying, setStaffRetrying] = useState(false);
  const [staffSaveError, setStaffSaveError] = useState<string | null>(null);
  const [staffSavedJustNow, setStaffSavedJustNow] = useState(false);
  const staffSaveInFlightRef = useRef(false);

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message.
  const staffConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (isBn ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || ATTENDANCE_CLOUD_FAILURE_MESSAGE));

  // Enrolled active students in selected class
  const classStudents = useMemo(() => {
    return students
      .filter(s => (s.classLevel === selectedClass || s.classId === selectedClass) && !s.isFormer && s.status !== 'Former')
      .sort((a, b) => (Number(a.roll || a.rollNumber || '0') || 0) - (Number(b.roll || b.rollNumber || '0') || 0));
  }, [students, selectedClass]);

  // Current attendance map for students: studentId -> status
  const [attendanceMap, setAttendanceMap] = useState<Record<string, { status: AttendanceStatus; timeIn?: string; note?: string }>>({});

  // Staff attendance map: staffId -> status
  const [staffAttendanceMap, setStaffAttendanceMap] = useState<Record<string, { status: AttendanceStatus; inTime?: string; outTime?: string; note?: string; lateMinutes?: number }>>({});

  // SAVED records for the selected date (+class) — the only source the
  // summary strip may present as fact. The working maps above are
  // pre-filled with PRESENT defaults to make taking attendance one-tap;
  // counting them would invent attendance that was never recorded.
  // Step 3: derived from the SHARED context arrays (not the service
  // singleton, not local state) with the exact service predicates, so
  // the strip refreshes when another device's attendance lands in the
  // cloud. Post-save refreshes are unnecessary — the bridge mirrors
  // every service write into context, so the memo recomputes on save.
  const savedStudentRecords = useMemo(() => dailyStudentAttendance.filter(
    r => r.date === selectedDate && (selectedClass === 'All' || r.classLevel === selectedClass)
  ), [dailyStudentAttendance, selectedDate, selectedClass]);
  const savedStaffRecords = useMemo(() => dailyStaffAttendance.filter(
    r => r.date === selectedDate
  ), [dailyStaffAttendance, selectedDate]);

  // Today's saved staff records still sitting in the payload queue
  // (i.e. local-only). The banner shows while any of them is
  // unconfirmed, so it survives a remount and hides only once the
  // payload lands — here or via the Diagnostics queue retry.
  const staffUnconfirmedToday = useMemo(() =>
    savedStaffRecords.some(r => isRecordUnconfirmed('dailyStaffAttendance', r.id)),
    [savedStaffRecords, isRecordUnconfirmed]);

  // Load student attendance for selectedDate & selectedClass
  // Step 3: edit maps initialize from the shared-context derivation.
  // Deps deliberately exclude the context arrays: a cloud arrival
  // mid-edit must not clobber the admin's unsaved taps (the summary
  // strip above stays reactive through the memo itself).
  useEffect(() => {
    const records = savedStudentRecords;
    const newMap: Record<string, { status: AttendanceStatus; timeIn?: string; note?: string }> = {};

    classStudents.forEach(student => {
      const existing = records.find(r => r.studentId === student.id);
      if (existing) {
        newMap[student.id] = {
          status: existing.status,
          timeIn: existing.timeIn,
          note: existing.note
        };
      } else {
        // Default to PRESENT for easy 1-click taking
        newMap[student.id] = {
          status: 'PRESENT',
          timeIn: '08:00 AM',
          note: ''
        };
      }
    });

    setAttendanceMap(newMap);
  }, [selectedDate, selectedClass, classStudents]);

  // Load staff attendance for selectedDate
  // Step 3: same editor-state protection as the student map above.
  // Master audit F1: ONLY already-saved records load into the map.
  // An unmarked teacher gets no entry — the old code pre-filled every
  // unmarked teacher as PRESENT, so one Save recorded the whole staff
  // present without anyone marking them.
  useEffect(() => {
    const records = savedStaffRecords;
    const newStaffMap: Record<string, { status: AttendanceStatus; inTime?: string; outTime?: string; note?: string; lateMinutes?: number }> = {};

    teachers.forEach(teacher => {
      const existing = records.find(r => r.staffId === teacher.id);
      if (existing) {
        newStaffMap[teacher.id] = {
          status: existing.status,
          inTime: existing.inTime,
          outTime: existing.outTime,
          note: existing.note,
          // U6: saved late minutes come back (mobile load effect-এর মতো)
          // — reload-এর পর badge-এ "দেরি · X মিনিট" থাকে; শুধু LATE-তেই।
          ...(existing.status === 'LATE' && existing.lateMinutes ? { lateMinutes: existing.lateMinutes } : {})
        };
      }
    });

    setStaffAttendanceMap(newStaffMap);
  }, [selectedDate, teachers]);

  // Quick Action: Mark All Present
  const handleMarkAllPresent = () => {
    setAttendanceMap(prev => {
      const updated = { ...prev };
      classStudents.forEach(s => {
        updated[s.id] = { ...updated[s.id], status: 'PRESENT' };
      });
      return updated;
    });
  };

  // Quick Action: Mark All Absent
  const handleMarkAllAbsent = () => {
    setAttendanceMap(prev => {
      const updated = { ...prev };
      classStudents.forEach(s => {
        updated[s.id] = { ...updated[s.id], status: 'ABSENT' };
      });
      return updated;
    });
  };

  // Change individual student status
  const handleSetStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setAttendanceMap(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        status
      }
    }));
  };

  // U3: staff counterpart of handleSetStudentStatus — same one-line
  // status set; in/out times live on the same map entries, untouched.
  // U6: LATE ছাড়া অন্য স্ট্যাটাসে মিনিট থাকে না (mobile-এর নিয়ম);
  // LATE-তে আগের মিনিট বহাল থাকে (hub-এ picker নেই — মোবাইলে বাছা
  // মিনিট re-stamp-এ হারাবে না)।
  const handleSetStaffStatus = (staffId: string, status: AttendanceStatus) => {
    setStaffAttendanceMap(prev => {
      const entry = { ...prev[staffId], status };
      if (status !== 'LATE') delete entry.lateMinutes;
      return { ...prev, [staffId]: entry };
    });
  };

  // U3: staff quick actions — mark every staff member at once (the
  // students toolbar has the same two buttons; no Reset in the hub,
  // same as students mode).
  const handleMarkAllStaffPresent = () => {
    setStaffAttendanceMap(prev => {
      const updated = { ...prev };
      teachers.forEach(t => {
        const entry = { ...updated[t.id], status: 'PRESENT' as AttendanceStatus };
        delete entry.lateMinutes;
        updated[t.id] = entry;
      });
      return updated;
    });
  };
  const handleMarkAllStaffAbsent = () => {
    setStaffAttendanceMap(prev => {
      const updated = { ...prev };
      teachers.forEach(t => {
        const entry = { ...updated[t.id], status: 'ABSENT' as AttendanceStatus };
        delete entry.lateMinutes;
        updated[t.id] = entry;
      });
      return updated;
    });
  };

  // Save student attendance — local save first (never dropped), UI
  // answers instantly ('ডিভাইসে সংরক্ষিত — cloud-এ যাচ্ছে…'), cloud
  // confirm runs in background; 'সংরক্ষিত হয়েছে' only after it lands.
  const handleSaveStudentAttendance = async () => {
    // Master audit F5: Friday is never a working day.
    if (isFridayDate(selectedDate)) {
      setFridayNotice('শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।');
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 5000);
      return;
    }
    const recordsToSave: DailyStudentAttendanceRecord[] = classStudents.map(student => {
      const current = attendanceMap[student.id] || { status: 'PRESENT' };
      return {
        id: `${selectedDate}_${student.id}`,
        date: selectedDate,
        studentId: student.id,
        studentName: student.nameBn || student.name,
        roll: student.roll || student.rollNumber,
        classLevel: student.classLevel,
        status: current.status,
        timeIn: current.timeIn,
        note: current.note
      };
    });

    dailyAttendanceService.batchSaveStudentAttendance(recordsToSave);
    setSaveStatus('syncing');
    void (async () => {
      let confirmed = false;
      if (confirmAttendanceCloudSync) {
        const result = await confirmAttendanceCloudSync();
        confirmed = result.success;
      }
      setSaveStatus(confirmed ? 'saved' : 'error');
      setTimeout(() => setSaveStatus('idle'), confirmed ? 2500 : 5000);
      // Flow 2: after a successful save, prompt the office to alert the
      // guardians of today's absent students (manual send — the office
      // reviews first; a wrong attendance must not auto-alert).
      if (confirmed) {
        setShowAbsentPrompt(recordsToSave.some(r => r.status === 'ABSENT'));
      }
    })();
  };

  // Flow 2: send today's absence alerts to the guardian inbox
  // (ABSENT only, one per student per day — planInboxSend skips the
  // ones already sent today). No phone needed for the inbox; the
  // WhatsApp/SMS actions are separate per-tap shares.
  const handleSendAbsenceInbox = async () => {
    const candidates: InboxSendInput[] = absentOnlyStudents.map(s => ({
      studentId: s.id,
      studentName: s.nameBn || s.name,
      kind: 'absence',
      title: isBn ? 'অনুপস্থিতির অ্যালার্ট' : 'Absence Alert',
      body: generateAbsentSmsText(s, formatSafeDate(selectedDate, isBn), schoolProfile.nameBn || schoolProfile.name || 'মাদরাসা কর্তৃপক্ষ', isBn ? 'bn' : 'en'),
      date: selectedDate,
      sourceId: absenceAlertSourceId(selectedDate, s.id),
    }));
    const res = await sendInboxMessages(candidates, authUser?.email);
    setInboxSendResult({ sent: res.sent.length, skipped: res.skipped.length, cloudConfirmed: res.cloudConfirmed });
  };

  // Save staff attendance — INSTANT/OPTIMISTIC (Job 7, staff only):
  // the local save applies at once and the UI responds immediately;
  // the cloud confirm NEVER blocks this handler — it runs in the
  // background. On failure the confirm queues the payload (via
  // confirmUpsertFailure), the rows show the amber 'cloud-এ যায়নি'
  // badge, and the persistent banner below offers Retry. The instant
  // response means 'saved on this device, syncing' — never a false
  // 'saved to cloud'. The 'সংরক্ষিত হয়েছে' note appears only after
  // the background confirm actually succeeds.
  const handleSaveStaffAttendance = () => {
    // Master audit F1: staff attendance is admin-only (principal's
    // 25-Oct-2026 rule). Re-checked here, not just at the route/tab —
    // the Hub is also embedded from StaffManager, so the save itself
    // must refuse a non-admin.
    if (!hasPermission('staff.attendance.manage')) {
      setStaffSaveError(isBn ? 'স্টাফ হাজিরা শুধু অ্যাডমিন সংরক্ষণ করতে পারেন।' : 'Only an admin can save staff attendance.');
      return;
    }
    // Master audit F5: Friday is never a working day.
    if (isFridayDate(selectedDate)) {
      setFridayNotice('শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।');
      setStaffSaveError('শুক্রবার সাপ্তাহিক ছুটি — এই দিনে হাজিরা নেওয়া হয় না।');
      return;
    }
    if (staffSaveInFlightRef.current || staffSyncing) return;
    staffSaveInFlightRef.current = true;
    setStaffSaving(true);
    setStaffSaveError(null);
    setStaffSavedJustNow(false);
    // ONLY teachers the admin explicitly marked (a map entry) are
    // saved. An unmarked teacher is never defaulted to PRESENT.
    const markedTeachers = teachers.filter(teacher => staffAttendanceMap[teacher.id]);
    if (markedTeachers.length === 0) {
      staffSaveInFlightRef.current = false;
      setStaffSaving(false);
      setStaffSaveError(isBn ? 'কাউকে চিহ্নিত করা হয়নি — সংরক্ষণের আগে অন্তত একজন শিক্ষক/কর্মীর হাজিরা চিহ্নিত করুন।' : 'Nobody is marked — mark at least one staff member before saving.');
      return;
    }
    const recordsToSave: DailyStaffAttendanceRecord[] = markedTeachers.map(teacher => {
      const current = staffAttendanceMap[teacher.id];
      const status = current.status || 'PRESENT';
      return {
        id: `${selectedDate}_${teacher.id}`,
        date: selectedDate,
        staffId: teacher.id,
        staffName: teacher.name,
        designation: teacher.designation || 'শিক্ষক',
        // An entry with no status (e.g. only a time/note was typed)
        // means the admin touched the row — count it present.
        status,
        // U6: LATE-র মিনিট রেকর্ডে লেখা হয় (mobile save-এর মতো) —
        // hub-এ picker নেই বলে মিনিট শুধু আগের save থেকে আসতে পারে
        // (মোবাইলে বাছা); অন্য স্ট্যাটাসে মিনিট থাকে না।
        ...(status === 'LATE' && current.lateMinutes ? { lateMinutes: current.lateMinutes } : {}),
        inTime: current.inTime,
        outTime: current.outTime,
        note: current.note
      };
    });

    // Local mutation first — synchronous, so the save lands on this
    // device at once. Step 3: no manual refresh — the context
    // derivation above recomputes from the mirrored write.
    dailyAttendanceService.batchSaveStaffAttendance(recordsToSave);
    setStaffSaving(false);
    staffSaveInFlightRef.current = false;

    // Background confirm — fire and forget from the UI's point of
    // view. The save button stays disabled while it is in flight
    // (double-submit guard); Retry lives in the banner below.
    if (!confirmStaffAttendanceCloudSync) return;
    setStaffSyncing(true);
    void confirmStaffAttendanceCloudSync().then((result) => {
      setStaffSyncing(false);
      if (result.success) {
        setStaffSaveError(null);
        setStaffSavedJustNow(true);
        setTimeout(() => setStaffSavedJustNow(false), 2500);
      } else {
        setStaffSaveError(staffConfirmErrorMessage(result));
      }
    }).catch((err) => {
      console.error('Background staff attendance cloud confirm failed:', err);
      setStaffSyncing(false);
      setStaffSaveError(ATTENDANCE_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-runs ONLY the cloud confirm for the already-saved staff
  // records — never a second local write. The Diagnostics queue retry
  // covers the same payload, so whichever lands first clears the
  // badges (the banner hides once isRecordUnconfirmed turns false).
  const handleRetryStaffAttendanceSave = async () => {
    if (staffRetrying || !confirmStaffAttendanceCloudSync) return;
    setStaffRetrying(true);
    try {
      const result = await confirmStaffAttendanceCloudSync();
      if (result.success) {
        setStaffSaveError(null);
        setStaffSavedJustNow(true);
        setTimeout(() => setStaffSavedJustNow(false), 2500);
      } else {
        setStaffSaveError(staffConfirmErrorMessage(result));
      }
    } catch (err) {
      console.error('Staff attendance retry failed:', err);
      setStaffSaveError(ATTENDANCE_CLOUD_FAILURE_MESSAGE);
    } finally {
      setStaffRetrying(false);
    }
  };

  // Auto-Rollup: Calculate attendance from Daily Records into Exam Remarks
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || '');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // SMS Modal State
  const [isSmsModalOpen, setIsSmsModalOpen] = useState<boolean>(false);
  const [smsCopiedNotice, setSmsCopiedNotice] = useState<string | null>(null);
  const [customSmsText, setCustomSmsText] = useState<string>('');

  // Guardian automation Flow 2 (5 Dec 2026): inbox send result + the
  // post-save prompt. Manual send only — the office reviews first.
  const [inboxSendResult, setInboxSendResult] = useState<{ sent: number; skipped: number; cloudConfirmed: boolean } | null>(null);
  const [showAbsentPrompt, setShowAbsentPrompt] = useState(false);

  // Remarks Table State & Auto-save for Exam Rollup / Fine-Tuning
  const [localRemarksData, setLocalRemarksData] = useState<Record<string, { workingDays?: number; totalPresent?: number; totalAbsent?: number; remark?: string }>>({});
  // Master audit F10: studentId -> why this student's triple cannot
  // be saved (shown above the remarks table until fixed).
  const [remarksWarnings, setRemarksWarnings] = useState<Record<string, string>>({});
  const pendingRemarksRef = useRef<Record<string, any>>({});
  const remarksSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [remarksSaveStatus, setRemarksSaveStatus] = useState<'saved' | 'saving' | 'idle'>('saved');

  // Load remarks for selectedExamId & classStudents
  useEffect(() => {
    if (!selectedExamId) return;
    const initialData: Record<string, any> = {};
    classStudents.forEach(st => {
      const existing = remarks.find(r => r.studentId === st.id && r.examId === selectedExamId);
      initialData[st.id] = {
        workingDays: existing?.workingDays ?? undefined,
        totalPresent: existing?.totalPresent ?? undefined,
        totalAbsent: existing?.totalAbsent ?? undefined,
        remark: existing?.remark ?? ''
      };
    });
    setLocalRemarksData(initialData);
    setRemarksSaveStatus('saved');
  }, [selectedExamId, selectedClass, classStudents, remarks]);

  const flushRemarksSave = () => {
    if (remarksSaveTimeoutRef.current) {
      clearTimeout(remarksSaveTimeoutRef.current);
      remarksSaveTimeoutRef.current = null;
    }
    if (!selectedExamId) return;

    const studentIds = Object.keys(pendingRemarksRef.current);
    if (studentIds.length === 0) return;

    studentIds.forEach(studentId => {
      const data = pendingRemarksRef.current[studentId];
      if (data) {
        // Master audit F10: re-validate at flush time — an invalid
        // triple is never handed to updateRemark, even if it was
        // queued before the warning state existed.
        const problem = validateRemarkAttendance(data.workingDays, data.totalPresent, data.totalAbsent);
        if (problem) {
          setRemarksWarnings(w => ({ ...w, [studentId]: problem }));
          return;
        }
        updateRemark(studentId, selectedExamId, {
          workingDays: data.workingDays,
          totalPresent: data.totalPresent,
          totalAbsent: data.totalAbsent,
          remark: data.remark
        });
      }
    });

    pendingRemarksRef.current = {};
    setRemarksSaveStatus('saved');
  };

  const handleRemarkFieldChange = (studentId: string, field: 'workingDays' | 'totalPresent' | 'totalAbsent' | 'remark', value: string) => {
    setRemarksSaveStatus('saving');
    setLocalRemarksData(prev => {
      const current = prev[studentId] || {};
      const parsed = field === 'remark' ? value : (value === '' ? undefined : Number(value));
      const updated = { ...current, [field]: parsed };
      // Master audit F10: an impossible triple (present + absent >
      // working days, or any negative) is warned about and NEVER
      // queued for save — it must not silently land on the marksheet.
      // The typed value stays visible so the admin can fix it.
      if (field !== 'remark') {
        const problem = validateRemarkAttendance(updated.workingDays, updated.totalPresent, updated.totalAbsent);
        if (problem) {
          setRemarksWarnings(w => ({ ...w, [studentId]: problem }));
          delete pendingRemarksRef.current[studentId];
          return { ...prev, [studentId]: updated };
        }
        setRemarksWarnings(w => {
          if (!(studentId in w)) return w;
          const next = { ...w };
          delete next[studentId];
          return next;
        });
      }
      pendingRemarksRef.current[studentId] = updated;

      if (remarksSaveTimeoutRef.current) clearTimeout(remarksSaveTimeoutRef.current);
      remarksSaveTimeoutRef.current = setTimeout(() => {
        flushRemarksSave();
      }, 400);

      return { ...prev, [studentId]: updated };
    });
  };

  const handleApplyPresetRemark = (studentId: string, presetText: string) => {
    handleRemarkFieldChange(studentId, 'remark', presetText);
  };

  const handleSyncToExam = () => {
    if (!selectedExamId) {
      setSyncStatus(isBn ? 'অনুগ্রহ করে একটি পরীক্ষা নির্বাচন করুন।' : 'Please select an exam.');
      setTimeout(() => setSyncStatus(null), 3000);
      return;
    }

    let updatedCount = 0;
    const newLocalData = { ...localRemarksData };

    classStudents.forEach(student => {
      const autoData = dailyAttendanceService.calculateStudentAttendanceForExam(student.id);
      const remarkText = autoData.attendancePercentage >= 90 
        ? (isBn ? 'খুব ভালো ও নিয়মিত' : 'Excellent') 
        : (autoData.attendancePercentage >= 75 ? (isBn ? 'সন্তোষজনক' : 'Good') : (isBn ? 'উপস্থিতি বৃদ্ধি প্রয়োজন' : 'Needs Improvement'));
      
      updateRemark(student.id, selectedExamId, {
        workingDays: autoData.workingDays,
        totalPresent: autoData.totalPresent,
        totalAbsent: autoData.totalAbsent,
        remark: remarkText
      });

      newLocalData[student.id] = {
        workingDays: autoData.workingDays,
        totalPresent: autoData.totalPresent,
        totalAbsent: autoData.totalAbsent,
        remark: remarkText
      };
      updatedCount++;
    });

    setLocalRemarksData(newLocalData);
    setSyncStatus(isBn 
      ? `সফলভাবে ${formatNumber(updatedCount, language)} জন শিক্ষার্থীর উপস্থিতি পরীক্ষার মার্কশিটে যুক্ত করা হয়েছে!` 
      : `Successfully synced attendance for ${updatedCount} students to exam marksheet!`
    );
    setTimeout(() => setSyncStatus(null), 4000);
  };

  // Computed summary metrics — RECORDED DATA ONLY (owner rule).
  // A previous version counted the working attendanceMap, which is
  // pre-filled with PRESENT defaults for one-tap taking, so an untouched
  // class reported 100% present / a fabricated rate. These figures now
  // come from the saved records for this date+class; the rate is over
  // recorded entries only, and is null until something is recorded.
  const summary = useMemo(() => {
    const total = classStudents.length;
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;

    savedStudentRecords.forEach(r => {
      if (r.status === 'PRESENT') present++;
      else if (r.status === 'ABSENT') absent++;
      else if (r.status === 'LATE') late++;
      else if (r.status === 'LEAVE') leave++;
    });

    const recorded = savedStudentRecords.length;
    const percentage = recorded > 0 ? Math.round(((present + late) / recorded) * 100) : null;
    return {
      total, present, absent, late, leave,
      recorded,
      pending: Math.max(0, total - recorded),
      percentage
    };
  }, [classStudents, savedStudentRecords]);

  // Staff summary for the same date (saved records only — unmarked staff are
  // never counted as present). Powers the metrics strip in staff mode.
  const staffSummary = useMemo(() => {
    const total = teachers.length;
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    savedStaffRecords.forEach(r => {
      if (r.status === 'PRESENT') present++;
      else if (r.status === 'ABSENT') absent++;
      else if (r.status === 'LATE') late++;
      else if (r.status === 'LEAVE') leave++;
    });
    const recorded = savedStaffRecords.length;
    const percentage = recorded > 0 ? Math.round(((present + late) / recorded) * 100) : null;
    return {
      total, present, absent, late, leave,
      recorded,
      pending: Math.max(0, total - recorded),
      percentage
    };
  }, [teachers, savedStaffRecords]);

  // The strip follows the active mode: staff numbers in staff mode, class
  // numbers everywhere else (students / absentees / sync).
  const stripSummary = activeMode === 'staff' ? staffSummary : summary;

  // Filtered students by search
  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return classStudents;
    const q = searchQuery.toLowerCase().trim();
    return classStudents.filter(s => 
      s.name.toLowerCase().includes(q) ||
      (s.nameBn && s.nameBn.includes(q)) ||
      (s.roll && String(s.roll).includes(q)) ||
      (s.studentId && s.studentId.toLowerCase().includes(q)) ||
      (s.guardianPhone && s.guardianPhone.includes(q))
    );
  }, [classStudents, searchQuery]);

  // U3: staff list filtered by the same search box (name / designation /
  // phone). The box existed in staff mode before but filtered nothing —
  // the table mapped `teachers` directly.
  const filteredTeachers = useMemo(() => {
    if (!searchQuery.trim()) return teachers;
    const q = searchQuery.toLowerCase().trim();
    return teachers.filter(t =>
      t.name.toLowerCase().includes(q) ||
      (t.nameBn && t.nameBn.includes(q)) ||
      (t.designation && t.designation.toLowerCase().includes(q)) ||
      (t.phone && t.phone.includes(q))
    );
  }, [teachers, searchQuery]);

  // List of absent students
  const absentStudents = useMemo(() => {
    return classStudents.filter(s => {
      const st = attendanceMap[s.id]?.status;
      return st === 'ABSENT' || st === 'LEAVE';
    });
  }, [classStudents, attendanceMap]);

  // Flow 2: inbox alerts go to ABSENT students only — LEAVE gets no
  // alert in v1 (the table above lists both).
  const absentOnlyStudents = useMemo(() => {
    return classStudents.filter(s => attendanceMap[s.id]?.status === 'ABSENT');
  }, [classStudents, attendanceMap]);

  return (
    <div className="space-y-6">
      
      {/* 1. Header & Mode Switcher */}
      {!hideTopSwitcher && (
        <div className="bg-white dark:bg-[#161c2e] p-5 rounded-3xl border border-slate-200 dark:border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-teal-600 text-white rounded-2xl">
                <Calendar size={22} />
              </div>
              <div>
                <h2 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight font-bangla">
                  {isBn ? 'দৈনিক উপস্থিতি ব্যবস্থাপনা' : 'Daily Attendance Management'}
                </h2>
              </div>
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-white/5 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10 text-xs font-bold w-full md:w-auto">
            <button
              onClick={() => setActiveMode('students')}
              className={`py-2 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'students' ? 'bg-white dark:bg-[#161c2e] text-teal-800 dark:text-teal-300' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Users size={15} />
              <span>{isBn ? 'শিক্ষার্থী' : 'Students'}</span>
            </button>
            <button
              onClick={() => setActiveMode('staff')}
              className={`py-2 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'staff' ? 'bg-white dark:bg-[#161c2e] text-teal-800 dark:text-teal-300' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Briefcase size={15} />
              <span>{isBn ? 'স্টাফ' : 'Staff'}</span>
            </button>
            <button
              onClick={() => setActiveMode('absentees')}
              className={`py-2 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'absentees' ? 'bg-white dark:bg-[#161c2e] text-rose-800 dark:text-rose-300' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <UserX size={15} />
              <span>{isBn ? 'অনুপস্থিত' : 'Absentees'}</span>
              {absentStudents.length > 0 && (
                <span className="px-1.5 py-0.2 bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 rounded-full text-[10px]">
                  {formatNumber(absentStudents.length, language)}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveMode('sync_exam')}
              className={`py-2 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeMode === 'sync_exam' ? 'bg-white dark:bg-[#161c2e] text-teal-800 dark:text-teal-300' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles size={15} />
              <span>{isBn ? 'সিঙ্ক' : 'Exam Sync'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. Top Summary Metrics Strip — students + staff modes: the 5
          shared summary chips (recorded data only, same numbers as the
          old 7 tiles); other modes keep the 7-tile strip (U4 scope). */}
      {activeMode === 'students' || activeMode === 'staff' ? (
        <div className="bg-white dark:bg-[#161c2e] p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-white/10">
          <RosterSummaryChips stats={activeMode === 'staff'
            ? { present: staffSummary.present, late: staffSummary.late, absent: staffSummary.absent, leave: staffSummary.leave, unmarked: staffSummary.pending }
            : { present: summary.present, late: summary.late, absent: summary.absent, leave: summary.leave, unmarked: summary.pending }} isEn={!isBn} />
        </div>
      ) : (
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5">
        <div className="bg-white dark:bg-[#161c2e] p-3.5 rounded-2xl border border-slate-200 dark:border-white/10">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">{activeMode === 'staff' ? (isBn ? 'মোট স্টাফ' : 'Total staff') : (isBn ? 'মোট শিক্ষার্থী' : 'Total')}</span>
          <p className="text-2xl font-black text-slate-800 dark:text-white mt-1 font-bangla">{formatNumber(stripSummary.total, language)}</p>
          <span className="text-[10px] text-teal-700 dark:text-teal-300 font-semibold">{activeMode === 'staff' ? (isBn ? 'শিক্ষক ও কর্মী' : 'Teachers & staff') : selectedClass}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/20 dark:bg-emerald-500/10">
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">{isBn ? 'উপস্থিত' : 'Present'}</span>
          <p className="text-2xl font-black text-emerald-900 dark:text-emerald-300 mt-1 font-bangla">{stripSummary.recorded > 0 ? formatNumber(stripSummary.present, language) : '—'}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-rose-200 dark:border-rose-500/20 bg-rose-50/20 dark:bg-rose-500/10">
          <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 uppercase">{isBn ? 'অনুপস্থিত' : 'Absent'}</span>
          <p className="text-2xl font-black text-rose-900 dark:text-rose-300 mt-1 font-bangla">{stripSummary.recorded > 0 ? formatNumber(stripSummary.absent, language) : '—'}</p>
          <span className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold">{isBn ? 'অনুমতি ছাড়া' : 'Unexcused'}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-amber-200 dark:border-amber-500/20 bg-amber-50/20 dark:bg-amber-500/10">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 uppercase">{isBn ? 'বিলম্বিত' : 'Late'}</span>
          <p className="text-2xl font-black text-amber-900 dark:text-amber-300 mt-1 font-bangla">{stripSummary.recorded > 0 ? formatNumber(stripSummary.late, language) : '—'}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-blue-200 dark:border-blue-500/20 bg-blue-50/20 dark:bg-blue-500/10">
          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 uppercase">{isBn ? 'ছুটি / মার্জিত' : 'Leave'}</span>
          <p className="text-2xl font-black text-blue-900 dark:text-blue-300 mt-1 font-bangla">{stripSummary.recorded > 0 ? formatNumber(stripSummary.leave, language) : '—'}</p>
          <span className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold">{isBn ? 'দরখাস্ত গৃহীত' : 'Approved Leave'}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-slate-300 dark:border-white/10 bg-slate-50/40 dark:bg-white/5">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase">{isBn ? 'চিহ্নিত হয়নি' : 'Unmarked'}</span>
          <p className="text-2xl font-black text-slate-800 dark:text-white mt-1 font-bangla">{formatNumber(stripSummary.pending, language)}</p>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{stripSummary.recorded === 0 ? (isBn ? 'হাজিরা নেওয়া হয়নি' : 'Not taken yet') : (isBn ? 'এখনো চিহ্নিত হয়নি' : 'Not marked yet')}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-teal-200 dark:border-teal-500/20 bg-teal-50/30 dark:bg-teal-500/10">
          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 uppercase">{isBn ? 'উপস্থিতির হার' : 'Rate'}</span>
          {stripSummary.percentage !== null ? (
            <>
              <p className="text-2xl font-black text-teal-900 dark:text-teal-300 mt-1 font-bangla">{formatNumber(stripSummary.percentage, language)}%</p>
              <span className="text-[10px] text-teal-700 dark:text-teal-300 font-semibold">{isBn ? `রেকর্ডকৃত ${formatNumber(stripSummary.recorded, language)} জনের ভিত্তিতে` : `Based on ${formatNumber(stripSummary.recorded, language)} recorded`}</span>
            </>
          ) : (
            <p className="text-sm font-black text-amber-600 dark:text-amber-400 mt-1.5">{isBn ? 'হাজিরা নেওয়া হয়নি' : 'Not taken yet'}</p>
          )}
        </div>
      </div>
      )}

      {/* 3. Controls Bar: Date, Class, Quick Bulk Actions */}
      <div className="bg-white dark:bg-[#161c2e] p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-3 w-full">
          {/* Date Picker */}
          <div className="w-44 shrink-0">
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{isBn ? 'তারিখ' : 'Date'}</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500"
            />
            {fridayNotice && (
              <p className="text-[11px] font-bold text-amber-700 mt-1">{fridayNotice}</p>
            )}
          </div>

          {/* Class Selector (for Students mode) */}
          {activeMode !== 'staff' && (
            <div className="w-48 shrink-0">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{isBn ? 'শ্রেণি / জামাত' : 'Class'}</label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500"
              >
                {classes.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Search Query */}
          <div className="flex-1">
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{isBn ? 'খোঁজ' : 'Search'}</label>
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeMode === 'staff'
                ? (isBn ? 'নাম, পদবি বা মোবাইল দিয়ে খুঁজুন...' : 'Search name, designation or phone...')
                : (isBn ? 'নাম, রোল বা মোবাইল দিয়ে খুঁজুন...' : 'Search student or phone...')}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        {/* Quick Bulk Actions */}
        <div className="flex items-center gap-2 shrink-0 pt-4 md:pt-0">
          {/* মোট + হার — টুলবারের ডানে ছোট করে (৭-টাইলের স্ট্রিপের বদলে, students mode-এ)। */}
          {activeMode === 'students' && (
            <div className="shrink-0 text-right leading-tight px-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{isBn ? 'মোট' : 'Total'} {formatNumber(summary.total, language)}{isBn ? ' জন' : ''}</span>
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">•</span>
              <span className="text-[11px] font-bold text-teal-700 dark:text-teal-400">{isBn ? 'হার' : 'Rate'} {summary.percentage !== null ? `${formatNumber(summary.percentage, language)}%` : '—'}</span>
            </div>
          )}
          {/* U3: staff mode-এ একই মিনি-ব্লক (staffSummary-র সংখ্যা)। */}
          {activeMode === 'staff' && (
            <div className="shrink-0 text-right leading-tight px-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{isBn ? 'মোট' : 'Total'} {formatNumber(staffSummary.total, language)}{isBn ? ' জন' : ''}</span>
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">•</span>
              <span className="text-[11px] font-bold text-teal-700 dark:text-teal-400">{isBn ? 'হার' : 'Rate'} {staffSummary.percentage !== null ? `${formatNumber(staffSummary.percentage, language)}%` : '—'}</span>
            </div>
          )}
          {activeMode === 'students' && (
            <>
              <button
                onClick={handleMarkAllPresent}
                className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title={isBn ? 'সকলকে উপস্থিত হিসেবে চিহ্নিত করুন' : 'Mark all present'}
              >
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{isBn ? 'সবাই উপস্থিত' : 'All Present'}</span>
              </button>
              <button
                onClick={handleMarkAllAbsent}
                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title={isBn ? 'সকলকে অনুপস্থিত হিসেবে চিহ্নিত করুন' : 'Mark all absent'}
              >
                <XCircle size={14} className="text-rose-600" />
                <span>{isBn ? 'সবাই অনুপস্থিত' : 'All Absent'}</span>
              </button>
            </>
          )}

          {/* U3: staff quick বোতাম (students mode-এর মতোই)। Save বোতাম
              টুলবার থেকে সরে নিচের sticky বারে গেছে (students mode-এর মতো)। */}
          {activeMode === 'staff' && (
            <>
              <button
                onClick={handleMarkAllStaffPresent}
                className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title={isBn ? 'সকলকে উপস্থিত হিসেবে চিহ্নিত করুন' : 'Mark all present'}
              >
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span>{isBn ? 'সবাই উপস্থিত' : 'All Present'}</span>
              </button>
              <button
                onClick={handleMarkAllStaffAbsent}
                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title={isBn ? 'সকলকে অনুপস্থিত হিসেবে চিহ্নিত করুন' : 'Mark all absent'}
              >
                <XCircle size={14} className="text-rose-600" />
                <span>{isBn ? 'সবাই অনুপস্থিত' : 'All Absent'}</span>
              </button>
            </>
          )}

          <Button
            variant="secondary"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 text-xs font-bold"
          >
            <Printer size={15} />
            <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
          </Button>
        </div>
      </div>

      {/* Job 7 (staff only): persistent failure banner + honest sync
          feedback. The banner shows while any of today's staff records
          is still queued (local-only) and hides only once the payload
          lands — no timeout ever clears it. The syncing note means
          'saved on this device, syncing'; 'সংরক্ষিত হয়েছে' appears
          only after the background confirm succeeds. */}
      {activeMode === 'staff' && staffUnconfirmedToday && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 leading-relaxed">
            <p className="font-semibold">{staffSaveError || ATTENDANCE_CLOUD_FAILURE_MESSAGE}</p>
            <p className="text-amber-800">{isBn ? 'স্টাফ হাজিরা এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'Staff attendance is saved on this device — it has not reached the cloud yet.'}</p>
          </div>
          <button
            type="button"
            onClick={handleRetryStaffAttendanceSave}
            disabled={staffRetrying || staffSyncing}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {RETRY_LABEL}
          </button>
        </div>
      )}
      {activeMode === 'staff' && staffSyncing && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 text-teal-800 rounded-2xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <Loader2 size={16} className="animate-spin shrink-0" />
          <span>{isBn ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
        </div>
      )}
      {activeMode === 'staff' && staffSavedJustNow && !staffSyncing && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{isBn ? 'স্টাফ হাজিরা cloud-এ সংরক্ষিত হয়েছে।' : 'Staff attendance saved to cloud.'}</span>
        </div>
      )}

      {/* 4. MODE 1: Student Daily Attendance List */}
      {activeMode === 'students' && (
        <>
        <div className="bg-white dark:bg-[#161c2e] rounded-3xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <div className="p-4 bg-slate-50/80 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={17} className="text-teal-700 dark:text-teal-400" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                {selectedClass} • {formatSafeDate(selectedDate, isBn)} ({formatNumber(filteredStudents.length, language)} {isBn ? 'জন শিক্ষার্থী' : 'students'})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all print:hidden"
              title={isBn ? 'হাজিরা তালিকা প্রিন্ট করুন' : 'Print attendance list'}
            >
              <Printer size={13} />
              <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
            </button>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="py-12 text-center text-slate-400 dark:text-slate-500">
              <Users className="w-12 h-12 mx-auto mb-2 opacity-30" />
              <p>{isBn ? 'এই শ্রেণিতে কোনো সক্রিয় শিক্ষার্থী পাওয়া যায়নি।' : 'No students found in this class.'}</p>
            </div>
          ) : (
            <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-w-7xl mx-auto">
              {filteredStudents.map(student => {
                const current = attendanceMap[student.id] || { status: 'PRESENT' };
                const currentStatus = current.status;
                return (
                  <div key={student.id} className="space-y-2">
                    <RosterCard
                      id={student.id}
                      name={student.nameBn || student.name}
                      subLine={<>{student.guardianPhone ? (<a href={`tel:${student.guardianPhone}`} className="text-teal-700 dark:text-teal-400 hover:underline font-mono font-bold">{student.guardianPhone}</a>) : '—'} • {isBn ? 'রোল' : 'Roll'}: {student.roll || student.rollNumber || '—'}</>}
                      status={currentStatus}
                      isEn={!isBn}
                      unconfirmed={isRecordUnconfirmed('dailyStudentAttendance', `${selectedDate}_${student.id}`)}
                      onSelect={(s) => handleSetStudentStatus(student.id, s)}
                      onLatePress={() => handleSetStudentStatus(student.id, 'LATE')}
                    />
                    {/* প্রবেশ সময় + নোট — টেবিলের কলাম দুটো কার্ডের নিচে ছোট স্ট্রিপে
                        রাখা হলো; RosterCard-এ হাত পড়েনি (U1-এর ফাইল, U1-এর push-এর)। */}
                    <div className="flex items-center gap-2 bg-white dark:bg-[#161c2e] border border-[#e8ecf4] dark:border-white/5 rounded-2xl px-3 py-2">
                      <input
                        type="text"
                        value={current.timeIn || '08:00 AM'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAttendanceMap(prev => ({
                            ...prev,
                            [student.id]: { ...prev[student.id], timeIn: val }
                          }));
                        }}
                        title={isBn ? 'প্রবেশ সময়' : 'Time in'}
                        className="w-24 px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                      <input
                        type="text"
                        value={current.note || ''}
                        placeholder={isBn ? 'নোট...' : 'Note...'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAttendanceMap(prev => ({
                            ...prev,
                            [student.id]: { ...prev[student.id], note: val }
                          }));
                        }}
                        className="flex-1 min-w-0 px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Flow 2: after saving, prompt the office to alert the
            guardians of today's absent students — manual, reviewed. */}
        {showAbsentPrompt && (
          <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 print:hidden">
            <div className="flex-1">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">আজ {formatNumber(absentOnlyStudents.length, language)} জন অনুপস্থিত — অভিভাবককে জানাবেন?</p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">অনুপস্থিত শিক্ষার্থীদের অভিভাবকের ইনবক্সে অ্যালার্ট পাঠান।</p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => { setShowAbsentPrompt(false); setActiveMode('absentees'); }}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
              >
                অভিভাবককে জানান
              </button>
              <button
                type="button"
                onClick={() => setShowAbsentPrompt(false)}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold cursor-pointer"
              >
                পরে
              </button>
            </div>
          </div>
        )}

        {/* Sticky save bar — mobile reference-এর মতো, PC-তেও নিচে আটকে থাকে। */}
        <div className="sticky bottom-0 z-10 print:hidden">
          <div className="bg-white dark:bg-[#161c2e] border border-slate-200 dark:border-white/10 rounded-2xl p-3 shadow-md">
            <button
              type="button"
              onClick={handleSaveStudentAttendance}
              disabled={false}
              className="w-full h-12 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-all"
            >
              <Save size={16} />
              <span>{saveStatus === 'saved' ? (isBn ? 'সংরক্ষিত হয়েছে!' : 'Saved!') : saveStatus === 'syncing' ? (isBn ? 'ডিভাইসে সংরক্ষিত — cloud-এ যাচ্ছে…' : 'Saved on device — syncing…') : saveStatus === 'error' ? (isBn ? 'সংরক্ষণ ব্যর্থ — আবার চেষ্টা করুন' : 'Save failed — try again') : (isBn ? 'হাজিরা সংরক্ষণ করুন' : 'Save Attendance')}</span>
            </button>
          </div>
        </div>
        </>
      )}

      {/* 5. MODE 2: Staff / Teacher Attendance — U3: table → card grid
          (same RosterCard as the student roll-call; LATE is a real
          button now, LEAVE is blue via the shared card; the Save button
          moved from the toolbar to the sticky bar below). */}
      {activeMode === 'staff' && (
        <>
        <div className="bg-white dark:bg-[#161c2e] rounded-3xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <div className="p-4 bg-slate-50/80 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Briefcase size={17} className="text-teal-700 dark:text-teal-400" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                {isBn ? 'শিক্ষক ও কর্মচারী দৈনিক উপস্থিতি তালিকা' : 'Staff Daily Attendance'} • {formatSafeDate(selectedDate, isBn)} ({formatNumber(filteredTeachers.length, language)} {isBn ? 'জন শিক্ষক ও কর্মী' : 'staff members'})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all print:hidden"
              title={isBn ? 'হাজিরা তালিকা প্রিন্ট করুন' : 'Print attendance list'}
            >
              <Printer size={13} />
              <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
            </button>
          </div>

          {filteredTeachers.length === 0 ? (
            <div className="py-12 text-center text-slate-400 dark:text-slate-500">
              <Briefcase className="w-12 h-12 mx-auto mb-2 opacity-30" />
              <p>{searchQuery.trim() ? (isBn ? 'খুঁজে কোনো শিক্ষক/কর্মী মেলেনি।' : 'No staff member matches your search.') : (isBn ? 'কোনো শিক্ষক/কর্মী পাওয়া যায়নি।' : 'No staff members found.')}</p>
            </div>
          ) : (
            <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-w-7xl mx-auto">
              {filteredTeachers.map(teacher => {
                const current: { status?: AttendanceStatus; inTime?: string; outTime?: string; note?: string; lateMinutes?: number } = staffAttendanceMap[teacher.id] || {};
                return (
                  <div key={teacher.id} className="space-y-2">
                    <RosterCard
                      id={teacher.id}
                      name={teacher.nameBn || teacher.name}
                      subLine={<>{teacher.designation || 'শিক্ষক'}{teacher.phone ? (<> • <a href={`tel:${teacher.phone}`} className="text-teal-700 dark:text-teal-400 hover:underline font-mono font-bold">{teacher.phone}</a></>) : ''}</>}
                      status={current.status}
                      // U6: saved late minutes — reload-এর পরেও badge-এ
                      // "দেরি · X মিনিট" দেখায় (RosterCard মিনিট শুধু
                      // LATE badge-এই দেখায়)।
                      lateMinutes={current.lateMinutes}
                      isEn={!isBn}
                      unconfirmed={isRecordUnconfirmed('dailyStaffAttendance', `${selectedDate}_${teacher.id}`)}
                      onSelect={(s) => handleSetStaffStatus(teacher.id, s)}
                      onLatePress={() => handleSetStaffStatus(teacher.id, 'LATE')}
                    />
                    {/* প্রবেশ/প্রস্থান সময় + নোট — টেবিলের কলামগুলো কার্ডের
                        নিচে ছোট স্ট্রিপে; RosterCard-এ হাত পড়েনি। */}
                    <div className="flex items-center gap-2 bg-white dark:bg-[#161c2e] border border-[#e8ecf4] dark:border-white/5 rounded-2xl px-3 py-2">
                      <input
                        type="text"
                        value={current.inTime || '08:15 AM'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStaffAttendanceMap(prev => ({
                            ...prev,
                            [teacher.id]: { ...prev[teacher.id], inTime: val }
                          }));
                        }}
                        title={isBn ? 'প্রবেশ সময়' : 'Time in'}
                        className="w-24 px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                      <input
                        type="text"
                        value={current.outTime || '04:00 PM'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStaffAttendanceMap(prev => ({
                            ...prev,
                            [teacher.id]: { ...prev[teacher.id], outTime: val }
                          }));
                        }}
                        title={isBn ? 'প্রস্থান সময়' : 'Time out'}
                        className="w-24 px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                      <input
                        type="text"
                        value={current.note || ''}
                        placeholder={isBn ? 'মন্তব্য...' : 'Note...'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStaffAttendanceMap(prev => ({
                            ...prev,
                            [teacher.id]: { ...prev[teacher.id], note: val }
                          }));
                        }}
                        className="flex-1 min-w-0 px-2 py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky save bar — students mode-এর মতো, PC-তেও নিচে আটকে থাকে। */}
        <div className="sticky bottom-0 z-10 print:hidden">
          <div className="bg-white dark:bg-[#161c2e] border border-slate-200 dark:border-white/10 rounded-2xl p-3 shadow-md">
            <button
              type="button"
              onClick={handleSaveStaffAttendance}
              disabled={staffSaving || staffSyncing || staffRetrying}
              className="w-full h-12 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-all"
            >
              <Save size={16} />
              <span>{staffSyncing ? (isBn ? 'cloud-এ যাচ্ছে…' : 'Syncing to cloud…') : (isBn ? 'স্টাফ হাজিরা সংরক্ষণ' : 'Save Staff')}</span>
            </button>
          </div>
        </div>
        </>
      )}
      {/* 6. MODE 3: Absentees & SMS Notification */}
      {activeMode === 'absentees' && (
        <div className="bg-white dark:bg-[#161c2e] rounded-3xl border border-slate-200 dark:border-white/10 p-6 space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 dark:border-white/5 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <UserX className="text-rose-600" size={20} />
                <span>{isBn ? 'অনুপস্থিত শিক্ষার্থীর তালিকা ও অভিভাবক যোগাযোগ' : 'Absent Students & Guardian Alert'}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {isBn ? `${formatSafeDate(selectedDate, isBn)} তারিখে ${selectedClass} এর অনুপস্থিত তালিবুল ইলম` : `Absentees on ${selectedDate}`}
              </p>
            </div>
            <Button 
              onClick={() => setIsSmsModalOpen(true)}
              className="bg-rose-700 hover:bg-rose-800 text-white font-bold flex items-center gap-2 cursor-pointer"
            >
              <Send size={15} />
              <span>{isBn ? 'অভিভাবককে জানান' : 'Notify Guardians'}</span>
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 font-bold uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">{isBn ? 'রোল' : 'Roll'}</th>
                  <th className="py-2.5 px-3">{isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                  <th className="py-2.5 px-3">{isBn ? 'পিতা / অভিভাবক' : 'Guardian'}</th>
                  <th className="py-2.5 px-3">{isBn ? 'মোবাইল নম্বর' : 'Phone'}</th>
                  <th className="py-2.5 px-3 text-center">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="py-2.5 px-3 text-right">{isBn ? 'দ্রুত যোগাযোগ' : 'Quick Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5 font-medium">
                {absentStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-emerald-700 dark:text-emerald-300 font-bold">
                      <CheckCircle2 size={32} className="mx-auto mb-2 text-emerald-600 dark:text-emerald-400" />
                      <p>{isBn ? 'কোনো শিক্ষার্থী অনুপস্থিত নেই।' : 'No absentees in this class today!'}</p>
                    </td>
                  </tr>
                ) : (
                  absentStudents.map(student => {
                    // Flow 2: only ABSENT students get alert actions —
                    // LEAVE students are listed but never alerted in v1.
                    const isAbsent = attendanceMap[student.id]?.status === 'ABSENT';
                    const smsBody = isAbsent
                      ? generateAbsentSmsText(student, formatSafeDate(selectedDate, isBn), schoolProfile.nameBn || schoolProfile.name || 'মাদরাসা কর্তৃপক্ষ', isBn ? 'bn' : 'en')
                      : '';
                    const smsLink = isAbsent ? buildSmsLink(student.guardianPhone, smsBody) : null;
                    const waLink = isAbsent ? buildWhatsAppLink(student.guardianPhone, smsBody) : null;
                    const logOpen = (channel: 'sms' | 'whatsapp') => logShareOpened({
                      kind: 'absence',
                      studentId: student.id,
                      studentName: student.nameBn || student.name,
                      classLevel: student.classLevel,
                      recipientPhone: student.guardianPhone || '',
                      message: smsBody,
                      channel,
                    });

                    return (
                      <tr key={student.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-700 dark:text-slate-300">{student.roll || student.rollNumber || '—'}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{student.nameBn || student.name}</td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-300">{student.fatherNameBn || student.fatherName || '—'}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-teal-800 dark:text-teal-300">{student.guardianPhone || '—'}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isAbsent ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300'}`}>
                            {isAbsent ? (isBn ? 'অনুপস্থিত' : 'Absent') : (isBn ? 'ছুটি' : 'Leave')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {student.guardianPhone && (
                              <a 
                                href={`tel:${student.guardianPhone}`} 
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs font-bold border border-emerald-200 dark:border-emerald-500/20 transition"
                              >
                                <Phone size={12} />
                                <span>{isBn ? 'কল' : 'Call'}</span>
                              </a>
                            )}
                            {smsLink && (
                              <a 
                                href={smsLink}
                                onClick={() => logOpen('sms')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/10 dark:hover:bg-teal-500/20 text-teal-800 dark:text-teal-300 rounded-lg text-xs font-bold border border-teal-200 dark:border-teal-500/20 transition"
                              >
                                <MessageSquare size={12} />
                                <span>SMS</span>
                              </a>
                            )}
                            {waLink && (
                              <a 
                                href={waLink}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => logOpen('whatsapp')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs font-bold border border-emerald-200 dark:border-emerald-500/20 transition"
                              >
                                <MessageSquare size={12} />
                                <span>WhatsApp</span>
                              </a>
                            )}
                            {isAbsent && student.guardianPhone && !canShareViaPhone(student.guardianPhone) && (
                              <span className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">নম্বর ঠিক নয়</span>
                            )}
                          </div>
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

      {/* 7. MODE 4: Sync to Exam Marksheet & Remarks Fine-Tuning */}
      {activeMode === 'sync_exam' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#161c2e] rounded-3xl border border-slate-200 dark:border-white/10 p-6 space-y-6">
            <div className="border-b border-slate-100 dark:border-white/5 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
                  <Sparkles className="text-teal-700 dark:text-teal-400" size={20} />
                  <span>{isBn ? 'দৈনিক উপস্থিতি থেকে পরীক্ষার মার্কশিটে স্বয়ংক্রিয় গণনা ও সিঙ্ক' : 'Automated Rollup to Exam Marksheets'}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
                  {isBn 
                    ? 'আলাদা করে ম্যানুয়াল হিসাব করার প্রয়োজন নেই! সংরক্ষিত দৈনিক হাজিরার ডেটা বিশ্লেষণ করে পরীক্ষার টার্মের মোট কার্যদিবস ও উপস্থিতি স্বয়ংক্রিয়ভাবে রেজাল্ট শিটে যুক্ত হবে।' 
                    : 'Automatically calculate and push student working days, total present, and absent counts directly to Exam result cards.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {remarksSaveStatus === 'saving' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                    <Loader2 size={13} className="animate-spin text-amber-600" />
                    <span>{isBn ? 'সংরক্ষিত হচ্ছে...' : 'Auto-saving...'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    <span>{isBn ? 'অটো-সেভ সক্রিয়' : 'Auto-saved'}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Filter and Action Bar */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50/70 dark:bg-white/5 p-4 rounded-2xl border border-slate-200/80 dark:border-white/10">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                  {isBn ? '১. টার্ম / পরীক্ষা নির্বাচন করুন' : '1. Select Exam Term'}
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-xl text-xs font-bold focus:ring-2 focus:ring-teal-500 text-slate-800 dark:text-slate-200"
                >
                  {exams.map(e => (
                    <option key={e.id} value={e.id}>{e.name} ({e.academicYear})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                  {isBn ? '২. লক্ষ্য শ্রেণি' : '2. Target Class'}
                </label>
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-xl text-xs font-bold focus:ring-2 focus:ring-teal-500 text-slate-800 dark:text-slate-200"
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <Button
                  onClick={handleSyncToExam}
                  className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 text-xs cursor-pointer"
                >
                  <Sparkles size={16} />
                  <span>{isBn ? 'দৈনিক হাজিরা থেকে অটো সিঙ্ক' : 'Auto-Sync from Daily'}</span>
                </Button>
              </div>
            </div>

            {syncStatus && (
              <div className="p-3 bg-emerald-100 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2 animate-fadeIn">
                <CheckCircle2 size={16} />
                <span>{syncStatus}</span>
              </div>
            )}
          </div>

          {/* Detailed Exam Attendance & Remarks Editor Table */}
          <div className="bg-white dark:bg-[#161c2e] rounded-3xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="p-4 bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award size={16} className="text-teal-700 dark:text-teal-400" />
                  <span>{isBn ? 'পরীক্ষার মার্কশিট হাজিরা ও শিক্ষক মন্তব্য এডিটর' : 'Exam Attendance & Remarks Editor'}</span>
                </h4>
              </div>

              <div className="text-xs font-bold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/10 px-3 py-1.5 rounded-xl border border-teal-200 dark:border-teal-500/20">
                {formatNumber(classStudents.length, language)} {isBn ? 'জন শিক্ষার্থী' : 'students'}
              </div>
            </div>

            {/* Master audit F10: impossible triples are warned here and
                never saved — fix the numbers and the warning clears. */}
            {Object.keys(remarksWarnings).length > 0 && (
              <div className="mx-4 mt-3 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-900 dark:text-amber-200 rounded-2xl text-xs font-semibold space-y-1">
                {Object.entries(remarksWarnings).map(([studentId, problem]) => {
                  const st = classStudents.find(s => s.id === studentId);
                  return (
                    <p key={studentId}>
                      {st ? `${st.nameBn || st.name} (রোল ${st.roll || st.rollNumber || '-'})` : ''}: {problem} সংরক্ষণ হয়নি — ঠিক করে আবার লিখুন।
                    </p>
                  );
                })}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-400 uppercase text-[11px] font-bold border-b border-slate-200 dark:border-white/10">
                  <tr>
                    <th className="py-3 px-3 text-center w-12">{isBn ? 'ক্রমিক' : 'SL'}</th>
                    <th className="py-3 px-3 text-left w-24">{isBn ? 'রোল / আইডি' : 'Roll / ID'}</th>
                    <th className="py-3 px-3 text-left min-w-[150px]">{isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                    <th className="py-3 px-3 text-center w-24">{isBn ? 'মোট কর্মদিবস' : 'Working Days'}</th>
                    <th className="py-3 px-3 text-center w-24">{isBn ? 'মোট উপস্থিতি' : 'Present'}</th>
                    <th className="py-3 px-3 text-center w-24">{isBn ? 'মোট অনুপস্থিত' : 'Absent'}</th>
                    <th className="py-3 px-3 text-center w-20">{isBn ? 'শতকরা %' : 'Rate %'}</th>
                    <th className="py-3 px-3 text-left min-w-[240px]">{isBn ? 'শিক্ষকের চারিত্রিক মন্তব্য' : 'Teacher Remark'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5 font-medium">
                  {classStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400 dark:text-slate-500 font-bold">
                        {isBn ? 'এই শ্রেণিতে কোনো শিক্ষার্থী নেই।' : 'No students in this class.'}
                      </td>
                    </tr>
                  ) : (
                    classStudents.map((student, idx) => {
                      const data = localRemarksData[student.id] || {};
                      const workingDays = Number(data.workingDays) || 0;
                      const present = Number(data.totalPresent) || 0;
                      // Master audit F10: rate is capped at 100% — an
                      // impossible triple must never print over 100%.
                      const rate = cappedAttendanceRate(present, workingDays);

                      return (
                        <tr key={student.id} className="hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 dark:text-slate-400 font-bold">{formatNumber(idx + 1, language)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-700 dark:text-slate-300">
                            {formatNumber(student.roll || student.rollNumber || student.studentId || '-', language)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900 dark:text-white">{student.nameBn || student.name}</div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">ID: {student.studentId || '-'}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input 
                              type="number"
                              min="0"
                              value={data.workingDays ?? ''}
                              onChange={(e) => handleRemarkFieldChange(student.id, 'workingDays', e.target.value)}
                              placeholder="0"
                              className="w-16 px-2 py-1 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg text-center text-xs font-bold text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-teal-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input 
                              type="number"
                              min="0"
                              value={data.totalPresent ?? ''}
                              onChange={(e) => handleRemarkFieldChange(student.id, 'totalPresent', e.target.value)}
                              placeholder="0"
                              className="w-16 px-2 py-1 bg-white dark:bg-white/5 border border-emerald-300 dark:border-emerald-500/30 rounded-lg text-center text-xs font-bold text-emerald-800 dark:text-emerald-300 focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input 
                              type="number"
                              min="0"
                              value={data.totalAbsent ?? ''}
                              onChange={(e) => handleRemarkFieldChange(student.id, 'totalAbsent', e.target.value)}
                              placeholder="0"
                              className="w-16 px-2 py-1 bg-white dark:bg-white/5 border border-rose-300 dark:border-rose-500/30 rounded-lg text-center text-xs font-bold text-rose-800 dark:text-rose-300 focus:ring-2 focus:ring-rose-500 outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] ${
                              rate >= 85 ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' : (rate >= 70 ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300')
                            }`}>
                              {formatNumber(rate, language)}%
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="space-y-1">
                              <input 
                                type="text"
                                value={data.remark ?? ''}
                                onChange={(e) => handleRemarkFieldChange(student.id, 'remark', e.target.value)}
                                placeholder={isBn ? 'চারিত্রিক ও আচরণিক মন্তব্য...' : 'Behavioral remark...'}
                                className="w-full px-2.5 py-1 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:ring-2 focus:ring-teal-500 outline-none"
                              />
                              <div className="flex items-center gap-1 flex-wrap">
                                {[
                                  isBn ? 'খুব ভালো ও নিয়মিত' : 'Excellent',
                                  isBn ? 'সন্তোষজনক' : 'Good',
                                  isBn ? 'উপস্থিতি বৃদ্ধি প্রয়োজন' : 'Needs Work'
                                ].map(preset => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => handleApplyPresetRemark(student.id, preset)}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 hover:bg-teal-100 dark:hover:bg-teal-500/15 hover:text-teal-800 dark:hover:text-teal-300 text-slate-600 dark:text-slate-300 font-semibold transition cursor-pointer"
                                  >
                                    +{preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. Absentee SMS Composer Modal */}
      {isSmsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white dark:bg-[#161c2e] rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-5 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/5 pb-3">
              <div className="flex items-center gap-2.5 text-rose-700">
                <div className="p-2 bg-rose-100 rounded-xl">
                  <Send size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {isBn ? 'অনুপস্থিত শিক্ষার্থীর অভিভাবক SMS নোটিফিকেশন' : 'Absentee Guardian SMS Alert'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatSafeDate(selectedDate, isBn)} • {selectedClass}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setIsSmsModalOpen(false)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 p-1 rounded-lg text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Target Recipients Summary */}
            <div className="bg-rose-50/80 dark:bg-rose-500/10 p-3.5 rounded-2xl border border-rose-200/80 dark:border-rose-500/20 text-xs text-rose-950 dark:text-rose-200 space-y-1">
              <div className="flex items-center justify-between font-bold">
                <span>{isBn ? 'অনুপস্থিত (অ্যালার্ট যাবে):' : 'Absent (will be alerted):'}</span>
                <span className="text-rose-700 dark:text-rose-300 font-mono text-sm">{formatNumber(absentOnlyStudents.length, language)} {isBn ? 'জন' : ''}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>{isBn ? 'সচল মোবাইল নম্বর (WhatsApp/SMS):' : 'Valid phone numbers (WhatsApp/SMS):'}</span>
                <span className="font-mono font-bold text-teal-800 dark:text-teal-300">
                  {formatNumber(absentOnlyStudents.filter(s => canShareViaPhone(s.guardianPhone)).length, language)} {isBn ? 'টি' : ''}
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 pt-1">
                {isBn ? 'ছুটির শিক্ষার্থীদের অ্যালার্ট যায় না — শুধু অনুপস্থিতদের যায়।' : 'Leave students get no alert — absent students only.'}
              </p>
            </div>

            {/* Message Preview — one per student, with their own name */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                {isBn ? 'বার্তার নমুনা (প্রত্যেক অভিভাবকের মেসেজে নিজের সন্তানের নাম থাকবে):' : 'Message sample (each guardian’s message carries their own child’s name):'}
              </label>
              <div className="p-3 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-200 font-sans leading-relaxed whitespace-pre-line">
                {absentOnlyStudents[0]
                  ? generateAbsentSmsText(absentOnlyStudents[0], formatSafeDate(selectedDate, isBn), schoolProfile.nameBn || schoolProfile.name || 'মাদরাসা কর্তৃপক্ষ', isBn ? 'bn' : 'en')
                  : (isBn ? 'আজ কেউ অনুপস্থিত নেই।' : 'No absentees today.')}
              </div>
            </div>

            {/* Action Feedback Notification */}
            {smsCopiedNotice && (
              <div className="p-2.5 bg-emerald-100 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold flex items-center gap-2">
                <CheckCircle2 size={15} />
                <span>{smsCopiedNotice}</span>
              </div>
            )}

            {/* Flow 2: one-click inbox send — the proven path. A student
                already alerted today is skipped (no double alert). */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleSendAbsenceInbox}
                disabled={absentOnlyStudents.length === 0}
                className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 rounded-xl cursor-pointer disabled:opacity-50 transition"
              >
                <Send size={14} />
                <span>{isBn ? 'সবাইকে পাঠান (অভিভাবকের ইনবক্সে)' : 'Send to all (guardian inbox)'}</span>
              </button>
              {inboxSendResult && (
                <p className={`text-xs font-bold text-center ${inboxSendResult.sent > 0 && !inboxSendResult.cloudConfirmed ? 'text-amber-700 dark:text-amber-300' : 'text-teal-700 dark:text-teal-300'}`}>
                  {isBn
                    ? (inboxSendResult.sent > 0
                        ? (inboxSendResult.cloudConfirmed
                            ? `${formatNumber(inboxSendResult.sent, language)} জনের ইনবক্সে পৌঁছেছে${inboxSendResult.skipped > 0 ? ` • ${formatNumber(inboxSendResult.skipped, language)} জনকে আজ আগেই পাঠানো হয়েছে` : ''}`
                            : `${formatNumber(inboxSendResult.sent, language)} জনের ইনবক্সে লেখা হয়েছে (এই ডিভাইসে) — cloud-এ যায়নি। সাইন ইন থাকলে অ্যাপ আবার খুললে যাবে।`)
                        : `${formatNumber(inboxSendResult.skipped, language)} জনকে আজ আগেই পাঠানো হয়েছে`)
                    : (inboxSendResult.sent > 0
                        ? (inboxSendResult.cloudConfirmed
                            ? `${inboxSendResult.sent} delivered to inbox${inboxSendResult.skipped > 0 ? ` • ${inboxSendResult.skipped} already sent today` : ''}`
                            : `${inboxSendResult.sent} written to inbox on this device — not in the cloud yet.`)
                        : `${inboxSendResult.skipped} already sent today`)}
                </p>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed">
                {isBn ? 'ইনবক্সে পৌঁছেছে = প্রমাণিত। WhatsApp/SMS অ্যাপে খুলবে — পাঠাতে আপনাকে Send চাপতে হবে।' : 'Inbox delivery is proven. WhatsApp/SMS opens the app — you still tap Send.'}
              </p>
            </div>

            {/* Modal Action Buttons — device SMS / WhatsApp shares */}
            <div className="flex flex-col sm:flex-row items-center gap-2 pt-2">
              <Button
                type="button"
                onClick={() => {
                  const phones = absentOnlyStudents.map(s => s.guardianPhone).filter(Boolean).join(',');
                  if (phones) {
                    navigator.clipboard.writeText(phones);
                    setSmsCopiedNotice(isBn ? 'সকল মোবাইল নম্বর ক্লিপবোর্ডে কপি হয়েছে!' : 'Copied all numbers to clipboard!');
                    setTimeout(() => setSmsCopiedNotice(null), 3000);
                  } else {
                    setSmsCopiedNotice(isBn ? 'কোনো নম্বর পাওয়া যায়নি।' : 'No phone numbers found.');
                    setTimeout(() => setSmsCopiedNotice(null), 3000);
                  }
                }}
                className="w-full sm:w-1/2 bg-slate-800 hover:bg-slate-900 dark:bg-white/10 dark:hover:bg-white/15 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 rounded-xl cursor-pointer"
              >
                <Copy size={14} />
                <span>{isBn ? 'নম্বরসমূহ কপি করুন' : 'Copy All Numbers'}</span>
              </Button>

              {(() => {
                // No absentees → no bulk share (an empty sms: link or a
                // generic "absent" WhatsApp share would mislead).
                if (absentOnlyStudents.length === 0) return null;
                const validStudents = absentOnlyStudents.filter(s => canShareViaPhone(s.guardianPhone));
                const phones = validStudents.map(s => s.guardianPhone).join(',');
                const defaultMsg = isBn 
                  ? `সম্মানিত অভিভাবক, আপনার সন্তান আজ (${formatSafeDate(selectedDate, true)}) মাদরাসায় অনুপস্থিত। - ${schoolProfile.nameBn || schoolProfile.name || 'মাদরাসা'}`
                  : `Dear Guardian, student absent today (${selectedDate}). - ${schoolProfile.name || 'Madrasah'}`;
                const waShare = buildWhatsAppShareLink(defaultMsg);
                const logBulkOpen = (channel: 'sms' | 'whatsapp') => {
                  if (channel === 'whatsapp') {
                    // One tap opens ONE chat the sender picks — a single
                    // summary entry, not one per student (review Minor 5,
                    // 5 Dec). The SMS link really does address every
                    // number, so its per-student entries stay.
                    logShareOpened({
                      kind: 'absence',
                      studentId: '',
                      studentName: isBn ? 'সব অনুপস্থিত শিক্ষার্থী' : 'All absent students',
                      recipientPhone: '',
                      message: defaultMsg,
                      channel,
                    });
                    return;
                  }
                  validStudents.forEach(s => logShareOpened({
                    kind: 'absence',
                    studentId: s.id,
                    studentName: s.nameBn || s.name,
                    classLevel: s.classLevel,
                    recipientPhone: s.guardianPhone || '',
                    message: defaultMsg,
                    channel,
                  }));
                };

                return (
                  <>
                    {phones && (
                      <a
                        href={`sms:${phones}?body=${encodeURIComponent(defaultMsg)}`}
                        onClick={() => logBulkOpen('sms')}
                        className="w-full sm:w-1/2 bg-rose-700 hover:bg-rose-800 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 rounded-xl transition cursor-pointer text-center"
                      >
                        <Send size={14} />
                        <span>{isBn ? 'SMS অ্যাপে খুলুন' : 'Open in SMS App'}</span>
                      </a>
                    )}
                    {waShare && (
                      <a
                        href={waShare}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => logBulkOpen('whatsapp')}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 text-xs flex items-center justify-center gap-1.5 rounded-xl transition cursor-pointer text-center"
                      >
                        <MessageSquare size={14} />
                        <span>{isBn ? 'WhatsApp-এ শেয়ার করুন' : 'Share on WhatsApp'}</span>
                      </a>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
