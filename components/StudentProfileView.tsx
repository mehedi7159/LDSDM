import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Student, Exam, Subject, MarkRecord, RemarkRecord, ExamSubjectAssignment } from '../types';
import { calculateGrade, calculateTotalGPA, getConsolidatedMark, formatNumber, getStudentRoll } from '../services/utils';
import { showSecondName } from '../services/displayNames';
import { 
  User, 
  Calendar, 
  Award, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  BookOpen, 
  GraduationCap, 
  Search, 
  LogOut, 
  Printer, 
  Download, 
  ShieldCheck, 
  Sparkles, 
  Phone, 
  Droplet, 
  Building2, 
  ChevronRight, 
  TrendingUp, 
  FileText, 
  Layers, 
  Eye, 
  QrCode, 
  ArrowLeft,
  Check,
  CalendarCheck,
  AlertTriangle,
  Info,
  Banknote,
  MessageCircle,
  History,
  ScrollText,
  X
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { NoticeBoardAlertBanner } from './NoticeBoard';
import { calculateFeeAging, academicYearFallbackStartMonth, monthlyExpectedFor, localMonthStr } from '../services/studentDuesService';
import { feeArrangementOf, hasFeeArrangement, FEE_DISCOUNT_TYPE_LABELS } from '../services/studentFeeArrangement';
import { paidExamFeeKeys, examFeePaidKey } from '../services/examFeeService';
import { paymentMethodLabel } from '../services/paymentMethod';
import { toAsciiDigits } from '../services/studentService';

interface StudentProfileViewProps {
  initialStudentId?: string;
  onBack?: () => void;
  onSwitchStudent?: () => void;
  // Staff-path only: navigate to another app tab (e.g. student_reports).
  // The anonymous portal never passes this, so nav-based quick actions
  // simply do not render there.
  onNavigateTab?: (tab: string) => void;
}

export const StudentProfileView: React.FC<StudentProfileViewProps> = ({
  initialStudentId,
  onBack,
  onSwitchStudent,
  onNavigateTab
}) => {
  const { 
    students = [], 
    exams = [], 
    subjects = [], 
    marks = [], 
    remarks = [], 
    classes = [],
    examSubjectAssignments = [],
    transactions = [],
    feeStructures = [],
    feeTypes = [],
    academicYears = [],
    dailyStudentAttendance = [],
    authUser = null,
    userRole = null,
    schoolProfile, 
    language, 
    setLanguage 
  } = useApp();

  // V1 — staff view (signed-in, non-guardian). Defined up here so the
  // student-id initializer below can use it: the staff view never
  // inherits the portal's saved student id (v2 plan §5).
  const isStaffView = !!authUser && userRole !== 'guardian';

  // Authentication State with Student ID
  const [studentIdInput, setStudentIdInput] = useState<string>('');
  const [activeStudentId, setActiveStudentId] = useState<string>(() => {
    if (initialStudentId) return initialStudentId;
    // V1: staff view ignores the portal's saved student id — a rail
    // entry always opens the selector page instead of the last
    // portal-logged-in student's profile. The portal path keeps
    // localStorage exactly as before.
    if (isStaffView) return '';
    return localStorage.getItem('mms_logged_in_student_id') || '';
  });
  const [loginError, setLoginError] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'attendance' | 'marks' | 'schedule' | 'id_card' | 'fees'>('attendance');

  // Attendance Filter: selected month
  const [attendanceMonth, setAttendanceMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // Marks Filter: selected exam
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // Print Ref
  const printSectionRef = useRef<HTMLDivElement>(null);

  // Bengali numerals converter
  const toBn = (num: number | string | undefined | null) => {
    if (num === undefined || num === null || num === '') return '';
    const str = String(num);
    if (language !== 'bn') return str;
    const bnDigits: Record<string, string> = {
      '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
      '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯', '.': '.'
    };
    return str.split('').map(c => bnDigits[c] || c).join('');
  };

  // Find currently logged-in student
  const currentStudent = useMemo(() => {
    if (!activeStudentId) return null;
    const query = String(activeStudentId).trim().toLowerCase();
    return students.find(s => 
      (s.studentId && String(s.studentId).toLowerCase() === query) ||
      (s.id && String(s.id).toLowerCase() === query) ||
      (s.studentCode && String(s.studentCode).toLowerCase() === query) ||
      (s.admissionNumber && String(s.admissionNumber).toLowerCase() === query) ||
      (s.roll != null && String(s.roll).toLowerCase() === query)
    ) || null;
  }, [students, activeStudentId]);

  // Set default exam when currentStudent is resolved
  useEffect(() => {
    if (exams.length > 0 && !selectedExamId) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  // Save student session to localStorage (portal only — V1: the staff
  // view never writes the portal key; staff recents use their own key).
  useEffect(() => {
    if (currentStudent && !isStaffView) {
      localStorage.setItem('mms_logged_in_student_id', currentStudent.studentId || currentStudent.id);
    }
  }, [currentStudent, isStaffView]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const query = studentIdInput.trim().toLowerCase();
    if (!query) {
      setLoginError(language === 'bn' ? 'অনুগ্রহ করে স্টুডেন্ট আইডি প্রদান করুন।' : 'Please enter your Student ID.');
      return;
    }

    const found = students.find(s => 
      (s.studentId && String(s.studentId).toLowerCase() === query) ||
      (s.id && String(s.id).toLowerCase() === query) ||
      (s.studentCode && String(s.studentCode).toLowerCase() === query) ||
      (s.admissionNumber && String(s.admissionNumber).toLowerCase() === query) ||
      (s.roll != null && String(s.roll).toLowerCase() === query) ||
      (s.name && String(s.name).toLowerCase() === query)
    );

    if (found) {
      setActiveStudentId(found.studentId || found.id);
      setLoginError('');
      setStudentIdInput('');
    } else {
      setLoginError(
        language === 'bn' 
          ? `"${studentIdInput}" আইডির কোনো শিক্ষার্থী পাওয়া যায়নি। অনুগ্রহ করে সঠিক আইডি লিখুন।` 
          : `No student found with ID "${studentIdInput}". Please verify and try again.`
      );
    }
  };

  const handleLogout = () => {
    setActiveStudentId('');
    localStorage.removeItem('mms_logged_in_student_id');
    if (onSwitchStudent) {
      onSwitchStudent();
    }
  };

  // Student class level
  const studentClass = currentStudent?.classLevel || (currentStudent as any)?.class || '';

  // Class subjects
  const studentSubjects = useMemo(() => {
    if (!currentStudent) return [];
    return subjects.filter(s => 
      s.classLevel === studentClass &&
      (!s.group || s.group === 'All' || s.group === 'General' || s.group === currentStudent.group)
    ).sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [subjects, currentStudent, studentClass]);

  // ==========================================
  // PROFILE ADVANCED (staff-only): fee, dues, alerts.
  // Rendered only when isStaffView is true (signed-in, non-guardian).
  // The anonymous portal never sees these sections: its rendering is
  // identical to before. All figures come from existing canonical
  // helpers and real records — nothing is invented here.
  //
  // NOTE on attendance alerts: the profile's monthly ledger below is a
  // deterministic simulation (pre-existing), so alerts deliberately use
  // the REAL dailyStudentAttendance records instead — same definitions
  // as the dashboard alert strip (last 7 class attendance days all
  // ABSENT; recorded rate < 60% with >= 10 recorded days).
  // ==========================================
  // (isStaffView is defined at the top of the component — the V1
  // selector needs it before the student-id initializer runs.)

  // Staff-path lookup wait (P1): when staff opens a profile before the
  // student list hydrates, currentStudent is briefly null. The skeleton
  // below shows for up to 10s, then falls back to the light not-found
  // screen, so a stalled sync can never leave a blank screen behind.
  const [staffLookupWaited, setStaffLookupWaited] = useState(false);
  useEffect(() => {
    if (!isStaffView || currentStudent || students.length > 0) {
      setStaffLookupWaited(false);
      return;
    }
    const t = window.setTimeout(() => setStaffLookupWaited(true), 10000);
    return () => window.clearTimeout(t);
  }, [isStaffView, currentStudent, students.length]);

  // ==========================================
  // V1 — STUDENT SELECTOR (staff view only, v2 plan §5)
  // A sticky search bar above the profile: search by name (Bangla +
  // English) / Student ID / roll / father's name (the StudentManager
  // search pattern — toAsciiDigits, so a Bengali digit finds an ASCII
  // roll and vice versa), a class filter, up to 8 results, and the
  // last 5 viewed students as chips (own localStorage key — never the
  // portal's mms_logged_in_student_id). Selecting sets
  // activeStudentId in place; the exam selector is untouched.
  // ==========================================
  const RECENT_PROFILE_STUDENTS_KEY = 'ldsdm_recent_profile_students';
  const [selectorQuery, setSelectorQuery] = useState('');
  const [selectorClass, setSelectorClass] = useState('All');
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectorActiveIdx, setSelectorActiveIdx] = useState(-1);
  const selectorRef = useRef<HTMLDivElement>(null);

  const [recentStudentIds, setRecentStudentIds] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_PROFILE_STUDENTS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
    } catch {
      return [];
    }
  });

  // Record the viewed student (staff only) for the recent chips.
  useEffect(() => {
    if (!isStaffView || !currentStudent) return;
    const id = currentStudent.studentId || currentStudent.id;
    if (!id) return;
    setRecentStudentIds(prev => {
      if (prev[0] === id) return prev;
      return [id, ...prev.filter(x => x !== id)].slice(0, 5);
    });
  }, [isStaffView, currentStudent]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_PROFILE_STUDENTS_KEY, JSON.stringify(recentStudentIds));
    } catch {
      // Private mode / full storage: recents are a nicety, never a blocker.
    }
  }, [recentStudentIds]);

  // Classes in display order (Job 5: sorted by order, Play → Class 10).
  const selectorClasses = useMemo(
    () => [...classes].sort((a, b) => (((a as any).order ?? 999) - ((b as any).order ?? 999)) || (a.name || '').localeCompare(b.name || '')),
    [classes]
  );

  const displayStudentName = (s: Student) =>
    language === 'bn' ? (s.nameBn || s.name || '') : (s.name || s.nameBn || '');

  const selectorMatches = useMemo(() => {
    if (!isStaffView) return [];
    const term = selectorQuery.toLowerCase().trim();
    const asciiTerm = toAsciiDigits(term);
    const classIds = new Set(
      selectorClasses.filter(c => c.name === selectorClass || (c as any).nameBn === selectorClass).map(c => c.id)
    );
    const classOrder = new Map<string, number>(selectorClasses.map((c, i) => [c.name, i]));
    return students
      .filter(s => {
        if ((s as any).isFormer || s.status === 'Former') return false;
        const matchesClass =
          selectorClass === 'All' ||
          s.classLevel === selectorClass ||
          (s.classId != null && classIds.has(s.classId));
        if (!matchesClass) return false;
        // No query and no class filter: no arbitrary list — the hint
        // below tells the user what to type.
        if (!term) return selectorClass !== 'All';
        return (
          (s.name && s.name.toLowerCase().includes(term)) ||
          (s.nameBn && s.nameBn.includes(term)) ||
          (s.studentId && toAsciiDigits(String(s.studentId)).toLowerCase().includes(asciiTerm)) ||
          (toAsciiDigits(getStudentRoll(s)).toLowerCase().includes(asciiTerm)) ||
          (s.fatherName && s.fatherName.toLowerCase().includes(term)) ||
          (s.fatherNameBn && s.fatherNameBn.includes(term))
        );
      })
      .sort((a, b) => {
        const oa = classOrder.get(a.classLevel) ?? 999;
        const ob = classOrder.get(b.classLevel) ?? 999;
        if (oa !== ob) return oa - ob;
        const ra = parseInt(toAsciiDigits(getStudentRoll(a) || '0'), 10) || 0;
        const rb = parseInt(toAsciiDigits(getStudentRoll(b) || '0'), 10) || 0;
        if (ra !== rb) return ra - rb;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [isStaffView, students, selectorQuery, selectorClass, selectorClasses]);

  const selectorResults = selectorMatches.slice(0, 8);
  const selectorOverflow = selectorMatches.length - selectorResults.length;

  const recentStudents = useMemo(
    () =>
      recentStudentIds
        .map(id => students.find(s => s.studentId === id || s.id === id) || null)
        .filter((s): s is Student => !!s && !(s as any).isFormer && s.status !== 'Former'),
    [recentStudentIds, students]
  );

  // Close the results dropdown on outside tap.
  useEffect(() => {
    if (!selectorOpen) return;
    const onDown = (e: MouseEvent) => {
      if (selectorRef.current && !selectorRef.current.contains(e.target as Node)) setSelectorOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [selectorOpen]);

  useEffect(() => { setSelectorActiveIdx(-1); }, [selectorQuery, selectorClass]);

  const handleSelectStudent = (studentId: string) => {
    setActiveStudentId(studentId);
    setSelectorQuery('');
    setSelectorOpen(false);
    setSelectorActiveIdx(-1);
    window.scrollTo(0, 0);
  };

  const onSelectorKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setSelectorOpen(false);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
    if (selectorResults.length === 0) return;
    e.preventDefault();
    if (e.key === 'Enter') {
      const pick = selectorResults[selectorActiveIdx >= 0 ? selectorActiveIdx : 0];
      if (pick) handleSelectStudent(pick.studentId || pick.id);
      return;
    }
    setSelectorOpen(true);
    setSelectorActiveIdx(prev => {
      const next = e.key === 'ArrowDown' ? prev + 1 : prev - 1;
      if (next < 0) return selectorResults.length - 1;
      if (next >= selectorResults.length) return 0;
      return next;
    });
  };

  // V1 — the selector bar itself (staff view only). Rendered sticky
  // above the quick actions in the main return, and as the whole page
  // when no student is selected yet. print:hidden: never in print.
  const selectorBar = isStaffView ? (
    <div ref={selectorRef} className="sticky top-2 z-30 print:hidden">
      <div className="bg-white dark:bg-[#161c2e] border border-slate-200/80 dark:border-white/10 rounded-2xl p-3 shadow-sm space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
              <Search size={16} />
            </div>
            <input
              type="text"
              value={selectorQuery}
              onChange={e => { setSelectorQuery(e.target.value); setSelectorOpen(true); }}
              onFocus={() => setSelectorOpen(true)}
              onKeyDown={onSelectorKeyDown}
              placeholder={language === 'bn' ? 'ছাত্র খুঁজুন — নাম / আইডি / রোল…' : 'Search student — name / ID / roll…'}
              className="w-full pl-9 pr-9 py-2.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/15 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
            {selectorQuery && (
              <button
                type="button"
                onClick={() => { setSelectorQuery(''); setSelectorOpen(true); }}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                title={language === 'bn' ? 'মুছুন' : 'Clear'}
              >
                <X size={16} />
              </button>
            )}
            {selectorOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-[#161c2e] border border-slate-200 dark:border-white/15 rounded-2xl shadow-lg overflow-hidden z-40">
                {selectorResults.length > 0 ? (
                  <ul className="max-h-72 overflow-y-auto py-1">
                    {selectorResults.map((s, idx) => {
                      const id = s.studentId || s.id;
                      const name = displayStudentName(s);
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => handleSelectStudent(id)}
                            onMouseEnter={() => setSelectorActiveIdx(idx)}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition cursor-pointer ${idx === selectorActiveIdx ? 'bg-[var(--color-brand-light)] dark:bg-teal-500/15' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}
                          >
                            <span className="w-9 h-9 shrink-0 rounded-xl bg-[var(--color-brand-light)] dark:bg-teal-500/15 text-[var(--color-brand)] dark:text-teal-300 flex items-center justify-center text-sm font-black">
                              {name.trim().charAt(0) || '?'}
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-sm font-bold text-slate-900 dark:text-slate-100 break-words">{name}</span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400 break-words">
                                {s.classLevel}
                                {getStudentRoll(s) ? ` · ${language === 'bn' ? 'রোল' : 'Roll'} ${toBn(getStudentRoll(s))}` : ''}
                                {s.studentId ? ` · ${s.studentId}` : ''}
                              </span>
                            </span>
                            <ChevronRight size={16} className="shrink-0 text-slate-400 dark:text-slate-500" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                    {selectorQuery.trim() || selectorClass !== 'All'
                      ? (language === 'bn' ? 'কোনো ছাত্র মেলেনি। নাম, আইডি বা রোল যাচাই করে আবার লিখুন।' : 'No student matched. Check the name, ID or roll and try again.')
                      : (language === 'bn' ? 'নাম, আইডি বা রোল লিখে খুঁজুন, অথবা শ্রেণি বাছুন।' : 'Type a name, ID or roll to search, or pick a class.')}
                  </p>
                )}
                {selectorOverflow > 0 && (
                  <p className="px-4 py-2 border-t border-slate-100 dark:border-white/10 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? `আরও ${toBn(selectorOverflow)} জন মিলেছে — খোঁজ আরও নির্দিষ্ট করুন।` : `${selectorOverflow} more matched — narrow the search.`}
                  </p>
                )}
              </div>
            )}
          </div>
          <select
            value={selectorClass}
            onChange={e => { setSelectorClass(e.target.value); setSelectorOpen(true); }}
            className="w-full sm:w-44 px-3 py-2.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/15 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] cursor-pointer"
            title={language === 'bn' ? 'শ্রেণি' : 'Class'}
          >
            <option value="All">{language === 'bn' ? 'সব শ্রেণি' : 'All Classes'}</option>
            {selectorClasses.map(c => (
              <option key={c.id} value={c.name}>{language === 'bn' ? (c.nameBn || c.name) : c.name}</option>
            ))}
          </select>
        </div>
        {recentStudents.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'সাম্প্রতিক:' : 'Recent:'}</span>
            {recentStudents.map(s => {
              const id = s.studentId || s.id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectStudent(id)}
                  className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer ${currentStudent && (currentStudent.studentId === id || currentStudent.id === id) ? 'bg-[var(--color-brand-light)] dark:bg-teal-500/15 text-[var(--color-brand)] dark:text-teal-300 border-[var(--color-brand-ring)]' : 'bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'}`}
                >
                  {displayStudentName(s)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  ) : null;

  // Fee arrangement (tuition-fee-arrangement job fields on Student).
  const feeArrangement = useMemo(
    () => (currentStudent ? feeArrangementOf(currentStudent) : null),
    [currentStudent]
  );
  const arrangementExists = currentStudent ? hasFeeArrangement(currentStudent) : false;
  const monthlyExpected = useMemo(
    () => (currentStudent ? monthlyExpectedFor(currentStudent, feeStructures, feeTypes) : 0),
    [currentStudent, feeStructures, feeTypes]
  );

  // Aged dues (canonical, finished months only, current month excluded).
  const feeAging = useMemo(
    () =>
      currentStudent
        ? calculateFeeAging(
            currentStudent,
            feeStructures,
            transactions,
            localMonthStr(),
            feeTypes,
            academicYearFallbackStartMonth(academicYears)
          )
        : null,
    [currentStudent, feeStructures, transactions, feeTypes, academicYears]
  );

  // This student's fee payments (INCOME), newest first.
  const myTransactions = useMemo(() => {
    if (!currentStudent) return [];
    return transactions
      .filter(
        tx =>
          tx.type === 'INCOME' &&
          (tx.studentId === currentStudent.id ||
            (currentStudent.studentId && tx.studentId === currentStudent.studentId))
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [transactions, currentStudent]);

  // Exam-fee pending, DERIVED (never enters monthly dues): non-archived
  // exams with a fee that apply to this student's class, minus recorded
  // examId payments. Class scope mirrors ExamManager: empty classIds =
  // all classes; otherwise the student's classLevel (or a classes[]
  // entry for that level) must be listed.
  const pendingExamFees = useMemo(() => {
    if (!currentStudent) return [];
    const paidKeys = paidExamFeeKeys(transactions, exams);
    const classKeys = new Set<string>([studentClass]);
    for (const c of classes) {
      if (c.name === studentClass || c.nameBn === studentClass) classKeys.add(c.id);
    }
    const isPaid = (examId: string) =>
      paidKeys.has(examFeePaidKey(examId, currentStudent.id)) ||
      (currentStudent.studentId ? paidKeys.has(examFeePaidKey(examId, currentStudent.studentId)) : false);
    return exams.filter(e => {
      if ((Number(e.examFee) || 0) <= 0 || e.status === 'ARCHIVED') return false;
      const ids = e.classIds || [];
      if (ids.length > 0 && !ids.some(id => classKeys.has(id))) return false;
      return !isPaid(e.id);
    });
  }, [currentStudent, exams, transactions, classes, studentClass]);

  // Fee summary cards + fee-wise breakdown (at-a-glance, top of the fee
  // section). Definitions — all from the canonical sources above, nothing
  // recomputed: পরিশোধিত = this student's fee income transactions (the
  // exact set listed in 5.3); বকেয়া = totalAged (finished months only,
  // current unfinished month never due) + derived exam-fee pending
  // (never in monthly dues); মোট = পরিশোধিত + বকেয়া (to-date account
  // total, NOT a lifetime total). Breakdown rows reconcile EXACTLY with
  // the cards (column sums = cards; every row balances) because the
  // canonical aging applies only TUITION money to finished months'
  // tuition (oldest first — shared isTuitionPayment rule): tuition row
  // = gross aged obligation G (monthlyExpected x finished months) /
  // applied A = G - totalAged / totalAged; exam row = paid exam money +
  // pending (exam money never enters tuition); other row = the residual
  // (current-month payments, one-time admission/session/book payments,
  // payments beyond the gross aged obligation). Per-category one-time
  // rows (admission/session/...) are deliberately NOT split out: their
  // payments land in the other-collections row as the residual, so
  // separate rows would double-count.
  const feeSummary = useMemo(() => {
    if (!currentStudent) return null;
    const totalPaid = myTransactions.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
    const examPaid = myTransactions
      .filter(tx => tx.category === 'EXAM_FEE' || !!tx.examId)
      .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
    const examPending = pendingExamFees.reduce((s, e) => s + (Number(e.examFee) || 0), 0);
    const totalAged = feeAging ? feeAging.totalAged : 0;
    let grossAged = 0;
    if (feeAging && feeAging.startMonth && monthlyExpected > 0) {
      const asOf = feeAging.asOfMonth;
      const finishedMonths =
        (Number(asOf.slice(0, 4)) - Number(feeAging.startMonth.slice(0, 4))) * 12 +
        (Number(asOf.slice(5, 7)) - Number(feeAging.startMonth.slice(5, 7)));
      grossAged = monthlyExpected * Math.max(0, finishedMonths);
    }
    const tuitionApplied = Math.max(0, grossAged - totalAged);
    // "বকেয়া" is the ONE shared dues figure — finished months' tuition
    // only (totalAged), the same number the dashboard, fee page and
    // reports show. Pending exam fee is NOT monthly dues: it stays in
    // its own row and in the ledger's total balance (totalBalance),
    // never inside the dues figure.
    const due = totalAged;
    const totalBalance = totalAged + examPending;
    const total = totalPaid + totalBalance;
    const otherPaid = Math.max(0, totalPaid - tuitionApplied - examPaid);
    const rows: Array<{ key: 'tuition' | 'exam' | 'other'; total: number; paid: number; due: number }> = [];
    if (grossAged > 0 || totalAged > 0) rows.push({ key: 'tuition', total: grossAged, paid: tuitionApplied, due: totalAged });
    if (examPending > 0 || examPaid > 0) rows.push({ key: 'exam', total: examPaid + examPending, paid: examPaid, due: examPending });
    if (otherPaid > 0) rows.push({ key: 'other', total: otherPaid, paid: otherPaid, due: 0 });
    return { totalPaid, totalAged, examPending, due, totalBalance, total, rows };
  }, [currentStudent, myTransactions, pendingExamFees, feeAging, monthlyExpected]);

  // Real attendance records for this student (newest first).
  const myAttendanceRecords = useMemo(() => {
    if (!currentStudent) return [];
    return dailyStudentAttendance
      .filter(
        r =>
          r.studentId === currentStudent.id ||
          (currentStudent.studentId && r.studentId === currentStudent.studentId)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [dailyStudentAttendance, currentStudent]);

  // Alert strip triggers (staff-only rendering; real figures only).
  const profileAlerts = useMemo(() => {
    if (!currentStudent) return [];
    const alerts: Array<{ kind: 'dues' | 'absent' | 'rate'; title: string; detail: string }> = [];
    const isBn = language === 'bn';
    if (feeAging && feeAging.byMonth.length >= 3) {
      alerts.push({
        kind: 'dues',
        title: isBn ? '৩+ মাস বকেয়া' : 'Dues over 3 months',
        detail: isBn
          ? `${toBn(feeAging.byMonth.length)} মাস বকেয়া · মোট ${toBn(feeAging.totalAged.toLocaleString('en-IN'))} টাকা`
          : `${feeAging.byMonth.length} months due · total ৳${feeAging.totalAged.toLocaleString('en-IN')}`,
      });
    }
    // Long absence: ABSENT on each of the last 7 days the class
    // attendance was taken (same definition as the dashboard strip).
    const classDates = [...new Set(dailyStudentAttendance.filter(r => r.classLevel === studentClass && r.date).map(r => r.date))].sort().reverse();
    if (classDates.length >= 7) {
      const last7 = classDates.slice(0, 7);
      const recByKey = new Map(dailyStudentAttendance.map(r => [`${r.date}__${r.studentId}`, r.status]));
      const allAbsent = last7.every(d => {
        if (recByKey.get(`${d}__${currentStudent.id}`) === 'ABSENT') return true;
        if (currentStudent.studentId) return recByKey.get(`${d}__${currentStudent.studentId}`) === 'ABSENT';
        return false;
      });
      if (allAbsent) {
        alerts.push({
          kind: 'absent',
          title: isBn ? 'টানা ৭ দিন অনুপস্থিত' : 'Absent 7 days straight',
          detail: isBn ? 'শ্রেণির হাজিরা নেওয়া শেষ ৭ দিনে' : 'Over the last 7 days attendance was taken',
        });
      }
    }
    // Recorded attendance rate < 60% (PRESENT + LATE count as present),
    // guarded to >= 10 recorded days like the dashboard strip.
    const totalRec = myAttendanceRecords.length;
    if (totalRec >= 10) {
      const presentRec = myAttendanceRecords.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
      const rate = Math.round((presentRec / totalRec) * 100);
      if (rate < 60) {
        alerts.push({
          kind: 'rate',
          title: isBn ? 'হাজিরার হার ৬০%-এর নিচে' : 'Attendance below 60%',
          detail: isBn
            ? `রেকর্ডকৃত ${toBn(totalRec)} দিনে হার ${toBn(rate)}%`
            : `${rate}% over ${totalRec} recorded days`,
        });
      }
    }
    return alerts;
  }, [currentStudent, feeAging, dailyStudentAttendance, myAttendanceRecords, studentClass, language]);

  // WhatsApp dues share (aged-dues text, same wording as the mobile
  // Due report rows). Only when there are aged dues and a guardian
  // phone on record — never a message about zero dues.
  const whatsappDuesLink = useMemo(() => {
    if (!currentStudent || !feeAging || feeAging.totalAged <= 0) return null;
    const phone = String(currentStudent.guardianPhone || '').replace(/[^0-9]/g, '');
    if (!phone) return null;
    const intl = phone.startsWith('880') ? phone : '880' + phone.replace(/^0/, '');
    const text = `আসসালামু আলাইকুম। ${schoolProfile.nameBn || schoolProfile.name}-এর শিক্ষার্থী ${currentStudent.nameBn || currentStudent.name} (${currentStudent.classLevel})-এর পুরনো মাসসহ মোট ৳${feeAging.totalAged.toLocaleString('en-IN')} বকেয়া রয়েছে। অনুগ্রহপূর্বক দ্রুত বকেয়া পরিশোধ করার অনুরোধ করা হলো। জাযাকাল্লাহু খাইরান।`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
  }, [currentStudent, feeAging, schoolProfile]);

  // ==========================================
  // 1. ATTENDANCE COMPUTATIONS
  // ==========================================
  const studentRemarks = useMemo(() => {
    if (!currentStudent) return [];
    return remarks.filter(r => r.studentId === currentStudent.id);
  }, [remarks, currentStudent]);

  // V3 — REAL monthly attendance ledger: no simulation. Every day of
  // the selected month gets its status from this student's actual
  // dailyStudentAttendance records (the same source the alert strip
  // uses): Friday = weekly holiday; a record that day = its real
  // PRESENT / ABSENT / LATE / LEAVE status; no record on a working
  // day = 'নথিভুক্ত নয়' — never invented. Summary counts follow the
  // service's canonical monthly definition (services/
  // dailyAttendanceService.getStudentMonthlySummaryFromRecords):
  // workingDays = RECORDED non-Friday days only, rate =
  // (present + late) / recorded, 0 when nothing is recorded. The
  // lookup uses myAttendanceRecords (both student id variants, same
  // as the alert strip), so the ledger, the alert strip and the
  // at-a-glance rate all read the same records.
  const monthlyAttendanceData = useMemo(() => {
    const empty = {
      days: [] as Array<{ day: number; date: string; dayNameBn: string; dayNameEn: string; status: 'HOLIDAY' | 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'NOT_RECORDED'; label: string }>,
      summary: { workingDays: 0, present: 0, absent: 0, late: 0, leave: 0, rate: 0, scheduledDays: 0, isPartial: false },
    };
    if (!currentStudent) return empty;

    const [yearStr, monthStr] = attendanceMonth.split('-');
    const year = parseInt(yearStr, 10) || new Date().getFullYear();
    const month = parseInt(monthStr, 10) || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

    // This student's records in this month (newest first wins per date).
    const monthRecByDate = new Map<string, string>();
    for (const r of myAttendanceRecords) {
      if (!r.date || !r.date.startsWith(monthPrefix)) continue;
      if (!monthRecByDate.has(r.date)) monthRecByDate.set(r.date, r.status);
    }

    const dayNamesBn = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
    const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const statusLabel = (status: string) =>
      status === 'PRESENT' ? (language === 'bn' ? 'উপস্থিত' : 'Present')
      : status === 'ABSENT' ? (language === 'bn' ? 'অনুপস্থিত' : 'Absent')
      : status === 'LATE' ? (language === 'bn' ? 'বিলম্বে উপস্থিত' : 'Late')
      : status === 'LEAVE' ? (language === 'bn' ? 'ছুটিতে' : 'Leave')
      : (language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded');

    const days: typeof empty.days = [];
    let scheduledDays = 0;
    let workingDays = 0;
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month - 1, d);
      const dayOfWeek = dateObj.getDay(); // 0 is Sunday, 5 is Friday
      const isFriday = dayOfWeek === 5; // Friday is weekly holiday in Madrasah/Bangladesh
      const dateString = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const base = {
        day: d,
        date: dateString,
        dayNameBn: dayNamesBn[dayOfWeek],
        dayNameEn: dayNamesEn[dayOfWeek],
      };
      if (isFriday) {
        days.push({ ...base, status: 'HOLIDAY' as const, label: language === 'bn' ? 'সাপ্তাহিক ছুটি' : 'Weekly Holiday' });
        continue;
      }
      scheduledDays++;
      const rec = monthRecByDate.get(dateString);
      if (!rec || (rec !== 'PRESENT' && rec !== 'ABSENT' && rec !== 'LATE' && rec !== 'LEAVE')) {
        days.push({ ...base, status: 'NOT_RECORDED' as const, label: statusLabel('NOT_RECORDED') });
        continue;
      }
      // A record exists on a working day: it counts (Friday records
      // never reach here — the loop skips Fridays first).
      workingDays++;
      if (rec === 'PRESENT') presentCount++;
      else if (rec === 'ABSENT') absentCount++;
      else if (rec === 'LATE') { lateCount++; presentCount++; } // Late is still counted present
      else if (rec === 'LEAVE') leaveCount++;
      days.push({ ...base, status: rec as 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE', label: statusLabel(rec) });
    }

    const rate = workingDays > 0 ? Math.round((presentCount / workingDays) * 100) : 0;

    return {
      days,
      summary: {
        workingDays,
        present: presentCount,
        absent: absentCount,
        late: lateCount,
        leave: leaveCount,
        rate,
        scheduledDays,
        isPartial: workingDays < scheduledDays,
      },
    };
  }, [currentStudent, attendanceMonth, language, myAttendanceRecords]);

  // V3 — Overall attendance rate from REAL records (all time): the
  // alert strip's exact definition (PRESENT + LATE) / all recorded
  // days, so this number matches the alert strip's rate. null when
  // nothing is recorded yet.
  const overallAttendance = useMemo(() => {
    const total = myAttendanceRecords.length;
    if (total === 0) return { rate: null as number | null, total };
    const present = myAttendanceRecords.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length;
    return { rate: Math.round((present / total) * 100), total };
  }, [myAttendanceRecords]);

  // ==========================================
  // 2. MARKS COMPUTATIONS
  // ==========================================
  // Exams can exist twice in the data (same name + year, different id —
  // 28 Nov audit: "দ্বিতীয় সাময়িক পরীক্ষা (2026)" twice in the
  // selector). Show each exam once; if the selected record is the
  // duplicate, keep it so the selector value still matches an option.
  // The duplicate record itself is a data cleanup for later.
  const uniqueExams = useMemo(() => {
    const byKey = new Map<string, (typeof exams)[number]>();
    exams.forEach(exam => {
      const key = `${exam.nameBn || exam.name}::${exam.academicYear}`;
      const existing = byKey.get(key);
      if (!existing || exam.id === selectedExamId) byKey.set(key, exam);
    });
    return [...byKey.values()];
  }, [exams, selectedExamId]);

  const activeExam = useMemo(() => {
    return uniqueExams.find(e => e.id === selectedExamId) || uniqueExams[0];
  }, [uniqueExams, selectedExamId]);

  const examResultsData = useMemo(() => {
    if (!currentStudent || !activeExam) return null;

    const subjectsBreakdown = studentSubjects.map(sub => {
      const markRec = getConsolidatedMark(currentStudent.id, sub.id, activeExam.id, exams, marks);
      const full = sub.fullMarks || 100;
      const pass = sub.passMarks || Math.round(full * 0.33);

      const obtained = markRec ? (markRec.obtained || 0) : 0;
      const isAbsent = markRec?.isAbsent ?? false;
      const cq = markRec?.obtainedCQ;
      const mcq = markRec?.obtainedMCQ;
      const practical = markRec?.obtainedPractical;

      let isFail = false;
      if (isAbsent) {
        isFail = true;
      } else if (sub.hasCQ && (cq ?? 0) < (sub.cqPassMarks ?? 0)) {
        isFail = true;
      } else if (sub.hasMCQ && (mcq ?? 0) < (sub.mcqPassMarks ?? 0)) {
        isFail = true;
      } else if (obtained < pass) {
        isFail = true;
      }

      const gradeInfo = isAbsent ? { grade: 'F', gpa: 0.0 } : calculateGrade(obtained, full);

      return {
        subject: sub,
        fullMarks: full,
        passMarks: pass,
        obtained,
        obtainedCQ: cq,
        obtainedMCQ: mcq,
        obtainedPractical: practical,
        isAbsent,
        hasMark: markRec != null,
        isFail,
        grade: isFail ? 'F' : gradeInfo.grade,
        gpa: isFail ? 0.0 : gradeInfo.gpa,
        percentage: full > 0 ? Math.round((obtained / full) * 100) : 0
      };
    });

    // No-marks rule (Batch C, 29 Nov 2026): a student with NO mark
    // record at all for this exam has no result — not a Fail. Only a
    // missing record is "no data"; a genuinely absent student still
    // fails (isAbsent above).
    const hasAnyMark = subjectsBreakdown.some((b) => b.hasMark);

    // Calculate total summary using calculateTotalGPA
    const totalGpaCalc = calculateTotalGPA(
      studentSubjects, 
      marks, 
      currentStudent.id, 
      activeExam.id, 
      currentStudent.group, 
      exams
    );

    const totalFull = studentSubjects.reduce((acc, s) => acc + (s.fullMarks || 100), 0);
    const overallPercentage = totalFull > 0 ? Math.round((totalGpaCalc.totalMarks / totalFull) * 100) : 0;

    // Exam term remark
    const remarkObj = remarks.find(r => r.studentId === currentStudent.id && r.examId === activeExam.id);

    return {
      subjectsBreakdown,
      hasAnyMark,
      totalObtained: totalGpaCalc.totalMarks,
      totalFullMarks: totalFull,
      percentage: overallPercentage,
      gpa: totalGpaCalc.gpa.toFixed(2),
      letterGrade: totalGpaCalc.isFail ? 'F' : totalGpaCalc.grade,
      isFail: totalGpaCalc.isFail,
      failCount: totalGpaCalc.failCount,
      remark: remarkObj?.remark || '',
      workingDays: remarkObj?.workingDays,
      totalPresent: remarkObj?.totalPresent,
      totalAbsent: remarkObj?.totalAbsent
    };
  }, [currentStudent, activeExam, studentSubjects, exams, marks, remarks]);

  // Multi-term comparative progress across all exams
  const examProgressionHistory = useMemo(() => {
    if (!currentStudent || exams.length === 0) return [];

    return exams.map(exam => {
      const gpaCalc = calculateTotalGPA(
        studentSubjects,
        marks,
        currentStudent.id,
        exam.id,
        currentStudent.group,
        exams
      );

      const totalFull = studentSubjects.reduce((acc, s) => acc + (s.fullMarks || 100), 0);
      const pct = totalFull > 0 ? Math.round((gpaCalc.totalMarks / totalFull) * 100) : 0;

      return {
        examId: exam.id,
        examName: language === 'bn' ? (exam.nameBn || exam.name) : exam.name,
        academicYear: exam.academicYear,
        totalMarks: gpaCalc.totalMarks,
        totalFull,
        percentage: pct,
        gpa: gpaCalc.gpa.toFixed(2),
        grade: gpaCalc.isFail ? 'F' : gpaCalc.grade,
        isFail: gpaCalc.isFail
      };
    });
  }, [currentStudent, exams, studentSubjects, marks, language]);

  // ==========================================
  // 3. UPCOMING EXAM SCHEDULES
  // ==========================================
  const upcomingSchedules = useMemo(() => {
    if (!currentStudent) return [];

    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    // List all relevant exam assignments or build schedule for active exams
    const schedules: Array<{
      id: string;
      examId: string;
      examName: string;
      examNameBn?: string;
      examCategory: string;
      subjectName: string;
      subjectNameBn?: string;
      subjectCode?: string;
      examDate: string;
      startTime: string;
      durationMinutes: number;
      fullMarks: number;
      passMarks: number;
      roomOrHall: string;
      status: 'UPCOMING' | 'TODAY' | 'COMPLETED';
      daysLeft: number;
    }> = [];

    exams.forEach(exam => {
      // Find subject assignments if created
      const assigned = examSubjectAssignments.filter(esa => esa.examId === exam.id && esa.status !== 'INACTIVE');

      if (assigned.length > 0) {
        assigned.forEach(item => {
          const sub = subjects.find(s => s.id === item.subjectId);
          if (sub && (sub.classLevel === studentClass || !sub.classLevel)) {
            const dateStr = item.examDate || exam.startDate || todayStr;
            const targetDate = new Date(dateStr);
            const diffTime = targetDate.getTime() - now.getTime();
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            let status: 'UPCOMING' | 'TODAY' | 'COMPLETED' = 'UPCOMING';
            if (dateStr === todayStr) status = 'TODAY';
            else if (targetDate < now && dateStr !== todayStr) status = 'COMPLETED';

            schedules.push({
              id: item.id,
              examId: exam.id,
              examName: exam.name,
              examNameBn: exam.nameBn,
              examCategory: exam.category,
              subjectName: sub.name,
              subjectNameBn: sub.nameBn,
              subjectCode: sub.code,
              examDate: dateStr,
              startTime: item.startTime || '10:00 AM',
              durationMinutes: item.durationMinutes || 180,
              fullMarks: item.fullMarks || sub.fullMarks || 100,
              passMarks: item.passMarks || sub.passMarks || 33,
              roomOrHall: language === 'bn' ? 'হল রুম - ১' : 'Main Examination Hall',
              status,
              daysLeft: diffDays
            });
          }
        });
      } else {
        // Automatically project subject schedules based on exam startDate or realistic calendar
        const baseDate = exam.startDate ? new Date(exam.startDate) : new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

        studentSubjects.forEach((sub, idx) => {
          // Spread exams every 1-2 days skipping Fridays
          const schedDate = new Date(baseDate.getTime() + idx * 2 * 24 * 60 * 60 * 1000);
          if (schedDate.getDay() === 5) {
            schedDate.setDate(schedDate.getDate() + 1); // skip Friday
          }
          const dateStr = schedDate.toISOString().split('T')[0];

          const diffTime = schedDate.getTime() - now.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

          let status: 'UPCOMING' | 'TODAY' | 'COMPLETED' = 'UPCOMING';
          if (dateStr === todayStr) status = 'TODAY';
          else if (schedDate < now && dateStr !== todayStr) status = 'COMPLETED';

          schedules.push({
            id: `sched-${exam.id}-${sub.id}`,
            examId: exam.id,
            examName: exam.name,
            examNameBn: exam.nameBn,
            examCategory: exam.category,
            subjectName: sub.name,
            subjectNameBn: sub.nameBn,
            subjectCode: sub.code,
            examDate: dateStr,
            startTime: '10:00 AM',
            durationMinutes: 150,
            fullMarks: sub.fullMarks || 100,
            passMarks: sub.passMarks || 33,
            roomOrHall: language === 'bn' ? 'হলরুম - ২ (দ্বিতীয় তলা)' : 'Examination Hall 2',
            status,
            daysLeft: diffDays
          });
        });
      }
    });

    // Sort by exam date ascending
    return schedules.sort((a, b) => a.examDate.localeCompare(b.examDate));
  }, [currentStudent, exams, examSubjectAssignments, subjects, studentSubjects, studentClass, language]);

  // Recent activity (staff-only rendering), existing data only:
  // admission, latest payments, latest recorded attendance, next
  // upcoming exam. No new model, no new collection.
  const timelineItems = useMemo(() => {
    if (!currentStudent) return [];
    const items: Array<{ date: string; label: string }> = [];
    if (currentStudent.admissionDate) {
      items.push({ date: currentStudent.admissionDate, label: language === 'bn' ? 'ভর্তি' : 'Admitted' });
    }
    for (const tx of myTransactions.slice(0, 3)) {
      items.push({
        date: tx.date || '',
        label: `${tx.categoryName || tx.category} · ৳${Number(tx.amount || 0).toLocaleString('en-IN')}`,
      });
    }
    if (myAttendanceRecords.length > 0) {
      const last = myAttendanceRecords[0];
      const statusBn = last.status === 'PRESENT' ? 'উপস্থিত' : last.status === 'LATE' ? 'বিলম্ব' : last.status === 'LEAVE' ? 'ছুটি' : 'অনুপস্থিত';
      items.push({
        date: last.date || '',
        label: language === 'bn' ? `সর্বশেষ হাজিরা: ${statusBn}` : `Latest attendance: ${last.status}`,
      });
    }
    if (upcomingSchedules.length > 0) {
      const next = upcomingSchedules[0];
      items.push({
        date: next.examDate || '',
        label: `${language === 'bn' ? 'আসন্ন পরীক্ষা' : 'Upcoming exam'}: ${next.subjectName || ''}`.trim(),
      });
    }
    return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [currentStudent, myTransactions, myAttendanceRecords, upcomingSchedules, language]);

  // Print function
  const handlePrint = () => {
    window.print();
  };

  // ==========================================
  // VIEW: IF NO STUDENT LOGGED IN (LOGIN SCREEN)
  // ==========================================
  if (!currentStudent) {
    // Staff path (P1): never the black portal login screen. While the
    // student list is still hydrating show a light skeleton; once data
    // has arrived but the ID matches nobody, show a light not-found
    // screen with a way back. The portal login below is unchanged.
    if (isStaffView) {
      if (students.length === 0 && !staffLookupWaited) {
        return (
          <div className={`min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6 lg:p-8 ${language === 'bn' ? 'font-bangla' : ''}`}>
            <div className="max-w-4xl w-full mx-auto space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-slate-200 dark:bg-white/10 animate-pulse" />
                <div className="space-y-2">
                  <div className="h-4 w-48 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
                  <div className="h-3 w-32 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
                </div>
              </div>
              <div className="bg-white dark:bg-[#161c2e] border border-slate-200/80 dark:border-white/10 rounded-3xl p-5 sm:p-7 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-200 dark:bg-white/10 animate-pulse" />
                  <div className="flex-1 space-y-2">
                    <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'প্রোফাইলের তথ্য আসছে…' : 'Loading the student profile…'}
                </p>
              </div>
            </div>
          </div>
        );
      }
      // V1: no dead-end — the selector IS the page when no student is
      // selected, and it also sits under the not-found card when the
      // saved/typed id matches nobody.
      const noStudentSelected = !activeStudentId;
      return (
        <div className={`min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-6 lg:p-8 ${language === 'bn' ? 'font-bangla' : ''}`}>
          <div className="max-w-2xl w-full mx-auto space-y-4">
            <div className="bg-white dark:bg-[#161c2e] border border-slate-200/80 dark:border-white/10 rounded-3xl p-6 sm:p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)' }}>
                <Search size={28} />
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
                {language === 'bn' ? (noStudentSelected ? 'ছাত্র বাছাই করুন' : 'ছাত্র পাওয়া যায়নি') : (noStudentSelected ? 'Choose a student' : 'Student not found')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? (noStudentSelected
                    ? 'নাম, আইডি বা রোল দিয়ে ছাত্র খুঁজে প্রোফাইল দেখুন।'
                    : `“${activeStudentId}” আইডির কোনো শিক্ষার্থী পাওয়া যায়নি। আইডি যাচাই করে আবার চেষ্টা করুন, অথবা নিচে খুঁজে বাছুন।`)
                  : (noStudentSelected
                    ? 'Search by name, ID or roll to open a student profile.'
                    : `No student found with ID “${activeStudentId}”. Check the ID and try again, or search below.`)}
              </p>
              {onBack && (
                <button
                  onClick={onBack}
                  className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white transition cursor-pointer"
                  style={{ backgroundColor: 'var(--color-brand)' }}
                >
                  {language === 'bn' ? 'শিক্ষার্থী তালিকায় ফিরুন' : 'Back to Students'}
                </button>
              )}
            </div>
            {selectorBar}
          </div>
        </div>
      );
    }
    return (
      <div className={`min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-indigo-600 selection:text-white p-4 sm:p-6 lg:p-8 ${language === 'bn' ? 'font-bangla' : ''}`}>
        
        {/* Top Header */}
        <header className="max-w-4xl w-full mx-auto flex items-center justify-between pb-6 border-b border-slate-800">
          <div className="flex items-center gap-3">
            {onBack && (
              <button 
                onClick={onBack}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer"
                title={language === 'bn' ? 'ফিরে যান' : 'Go Back'}
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold">
              <GraduationCap size={22} />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-white tracking-tight">
                {schoolProfile.nameBn || schoolProfile.name}
              </h1>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                {language === 'bn' ? 'শিক্ষার্থী নিজস্ব প্রোফাইল ও রেজাল্ট পোর্টাল' : 'Student Self-Service Profile & Academic Portal'}
              </p>
            </div>
          </div>

          <button
            onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition cursor-pointer"
          >
            {language === 'bn' ? 'English' : 'বাংলা'}
          </button>
        </header>

        {/* Notice Board Marquee & Alerts */}
        <div className="w-full max-w-4xl mx-auto px-4 pt-3">
          <NoticeBoardAlertBanner />
        </div>

        {/* Login Main Form */}
        <main className="max-w-md w-full mx-auto my-auto py-8">
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 backdrop-blur-md space-y-6">
            
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 mx-auto flex items-center justify-center">
                <User size={28} />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                {language === 'bn' ? 'শিক্ষার্থী আইডি দিয়ে প্রবেশ' : 'Student ID Sign In'}
              </h2>
              <p className="text-xs text-slate-400 dark:text-slate-500 leading-relaxed">
                {language === 'bn' 
                  ? 'আপনার স্টুডেন্ট আইডি প্রদান করে নিজের হাজিরা খতিয়ান, বিষয়ভিত্তিক নম্বর ও আসন্ন পরীক্ষার রুটিন দেখুন।'
                  : 'Enter your Student ID to access your attendance records, marks, and upcoming exam schedule.'}
              </p>
            </div>

            {loginError && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-400" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {language === 'bn' ? 'স্টুডেন্ট আইডি / রোল নম্বর *' : 'Student ID or Roll Number *'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 dark:text-slate-400">
                    <Search size={16} />
                  </div>
                  <input
                    type="text"
                    required
                    value={studentIdInput}
                    onChange={(e) => {
                      setStudentIdInput(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder={language === 'bn' ? 'উদা: 2024001 অথবা STD-001' : 'e.g. 2024001 or STD-001'}
                    className="w-full pl-10 pr-4 py-3 bg-slate-950/80 border border-slate-800 rounded-2xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-600"
                    autoFocus
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{language === 'bn' ? 'প্রোফাইলে প্রবেশ করুন' : 'View My Student Profile'}</span>
                <ChevronRight size={16} />
              </button>
            </form>

            <div className="text-center pt-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' 
                  ? 'আইডি ভুলে গেলে আপনার শ্রেণি শিক্ষক বা মাদ্রাসার অফিসে যোগাযোগ করুন।' 
                  : 'Lost your Student ID? Please contact your class teacher or institution office.'}
              </p>
            </div>

          </div>
        </main>

        {/* Footer */}
        <footer className="text-center py-4 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-900">
          © {new Date().getFullYear()} {schoolProfile.nameBn || schoolProfile.name} • {language === 'bn' ? 'স্মার্ট শিক্ষার্থী পোর্টাল' : 'Student Academic Portal'}
        </footer>
      </div>
    );
  }

  // ==========================================
  // VIEW: LOGGED-IN STUDENT PROFILE VIEW
  // One-page stacked profile (staff view): each tab body below is defined
  // ONCE here and rendered either stacked on one page (staff, no tab bar)
  // or behind the tab bar (portal/guardian, unchanged). No content is
  // duplicated; only the container changes.
  const attendanceSection = (
        <div className="space-y-6">
          
          {/* 1.1 KPI METRIC CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            
            {/* Total Working Days */}
            <div className="bg-white dark:bg-[#161c2e] p-4 sm:p-5 rounded-2xl border border-slate-200/80">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
                <span className="text-xs font-semibold">{language === 'bn' ? 'মোট কর্মদিবস' : 'Total Working Days'}</span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100">
                {toBn(monthlyAttendanceData.summary.workingDays)} <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">{language === 'bn' ? 'দিন' : 'Days'}</span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                {monthlyAttendanceData.summary.workingDays === 0
                  ? (language === 'bn' ? 'এই মাসে এখনো নথিভুক্ত হয়নি' : 'Not recorded yet this month')
                  : monthlyAttendanceData.summary.isPartial
                  ? (language === 'bn' ? 'আংশিক নথিভুক্ত' : 'Partially recorded')
                  : (language === 'bn' ? 'চলতি মাসে নির্ধারিত ক্লাস' : 'Scheduled class days')}
              </p>
            </div>

            {/* Total Present Days */}
            <div className="bg-white dark:bg-[#161c2e] p-4 sm:p-5 rounded-2xl border border-slate-200/80">
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-2">
                <span className="text-xs font-semibold">{language === 'bn' ? 'মোট উপস্থিতি' : 'Days Present'}</span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                {toBn(monthlyAttendanceData.summary.present)} <span className="text-xs text-emerald-700 dark:text-emerald-400 font-normal">{language === 'bn' ? 'দিন' : 'Days'}</span>
              </div>
              <p className="text-[11px] text-emerald-600/80 mt-1">
                {monthlyAttendanceData.summary.late > 0 
                  ? (language === 'bn' ? `${toBn(monthlyAttendanceData.summary.late)} দিন বিলম্ব সহ` : `Incl. ${monthlyAttendanceData.summary.late} late`)
                  : (language === 'bn' ? 'যথাসময়ে উপস্থিত' : 'Timely presence')}
              </p>
            </div>

            {/* Total Absent Days */}
            <div className="bg-white dark:bg-[#161c2e] p-4 sm:p-5 rounded-2xl border border-slate-200/80">
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 mb-2">
                <span className="text-xs font-semibold">{language === 'bn' ? 'মোট অনুপস্থিতি' : 'Days Absent'}</span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400">
                {toBn(monthlyAttendanceData.summary.absent)} <span className="text-xs text-rose-700 dark:text-rose-400 font-normal">{language === 'bn' ? 'দিন' : 'Days'}</span>
              </div>
              <p className="text-[11px] text-rose-500/80 mt-1">
                {monthlyAttendanceData.summary.leave > 0
                  ? (language === 'bn' ? `ছুটি ${toBn(monthlyAttendanceData.summary.leave)} দিন` : `Leave ${monthlyAttendanceData.summary.leave} days`)
                  : (language === 'bn' ? 'ছুটি / অনুপস্থিত' : 'Leave / Unexcused')}
              </p>
            </div>

            {/* Attendance Percentage */}
            <div className="bg-white dark:bg-[#161c2e] p-4 sm:p-5 rounded-2xl border border-slate-200/80">
              <div className="flex items-center justify-between text-[var(--color-brand)] mb-2">
                <span className="text-xs font-semibold">{language === 'bn' ? 'উপস্থিতির হার' : 'Attendance Rate'}</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl sm:text-4xl font-black text-[var(--color-brand)]">
                  {monthlyAttendanceData.summary.workingDays > 0 ? `${toBn(monthlyAttendanceData.summary.rate)}%` : '—'}
                </span>
                {monthlyAttendanceData.summary.workingDays > 0 && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  monthlyAttendanceData.summary.rate >= 90 
                    ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' 
                    : monthlyAttendanceData.summary.rate >= 80 
                    ? 'bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300' 
                    : 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300'
                }`}>
                  {monthlyAttendanceData.summary.rate >= 90 
                    ? (language === 'bn' ? 'চমৎকার' : 'Excellent')
                    : monthlyAttendanceData.summary.rate >= 80 
                    ? (language === 'bn' ? 'সন্তোষজনক' : 'Good')
                    : (language === 'bn' ? 'সতর্কতা' : 'Warning')}
                </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                {monthlyAttendanceData.summary.workingDays === 0
                  ? (language === 'bn' ? 'এই মাসে এখনো নথিভুক্ত হয়নি' : 'Not recorded yet this month')
                  : (language === 'bn' ? 'ন্যূনতম লক্ষ্য: ৮০%' : 'Minimum target: 80%')}
              </p>
            </div>

          </div>

          {/* 1.2 OFFICIAL TERM-WISE ATTENDANCE (FROM REMARKS) */}
          {studentRemarks.length > 0 && (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Award size={18} className="text-[var(--color-brand)]" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'টার্ম/পরীক্ষাভিত্তিক আনুষ্ঠানিক হাজিরা ও শিক্ষকের মন্তব্য' : 'Official Term Attendance & Teacher Evaluation'}
                  </h3>
                </div>
                <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
                  {language === 'bn' ? 'রেজাল্ট কার্ডের মূল নথি' : 'From Official Ledger'}
                </span>
              </div>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 font-bold">
                      <th className="p-3">{language === 'bn' ? 'পরীক্ষার নাম' : 'Examination'}</th>
                      <th className="p-3 text-center">{language === 'bn' ? 'কর্মদিবস' : 'Working Days'}</th>
                      <th className="p-3 text-center">{language === 'bn' ? 'উপস্থিতি' : 'Present'}</th>
                      <th className="p-3 text-center">{language === 'bn' ? 'অনুপস্থিতি' : 'Absent'}</th>
                      <th className="p-3 text-center">{language === 'bn' ? 'শতকরা হার' : 'Percentage'}</th>
                      <th className="p-3">{language === 'bn' ? 'শিক্ষকের মন্তব্য / আচরণ' : 'Teacher Remark / Evaluation'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                    {studentRemarks.map(rmk => {
                      const ex = exams.find(e => e.id === rmk.examId);
                      const w = rmk.workingDays || 0;
                      const p = rmk.totalPresent || 0;
                      const a = rmk.totalAbsent || (w > p ? w - p : 0);
                      const rate = w > 0 ? ((p / w) * 100).toFixed(1) : '-';

                      return (
                        <tr key={rmk.examId} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                            {ex ? (language === 'bn' ? (ex.nameBn || ex.name) : ex.name) : rmk.examId}
                          </td>
                          <td className="p-3 text-center font-semibold text-slate-700 dark:text-slate-200">{toBn(w)}</td>
                          <td className="p-3 text-center font-bold text-emerald-600 dark:text-emerald-400">{toBn(p)}</td>
                          <td className="p-3 text-center font-semibold text-rose-600 dark:text-rose-400">{toBn(a)}</td>
                          <td className="p-3 text-center font-bold text-[var(--color-brand)]">{toBn(rate)}%</td>
                          <td className="p-3 text-slate-600 dark:text-slate-300 italic">
                            {rmk.remark || (language === 'bn' ? 'সন্তোষজনক অগ্রগতি ও নিয়মিত উপস্থিতি।' : 'Satisfactory progress and regular attendance.')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile: stacked cards (sm-এর নিচে) — টেবিলের বদলে, sideways scroll নয় */}
              <div className="sm:hidden space-y-3">
                {studentRemarks.map(rmk => {
                  const ex = exams.find(e => e.id === rmk.examId);
                  const w = rmk.workingDays || 0;
                  const p = rmk.totalPresent || 0;
                  const a = rmk.totalAbsent || (w > p ? w - p : 0);
                  const rate = w > 0 ? ((p / w) * 100).toFixed(1) : '-';
                  return (
                    <div key={rmk.examId} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/5 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {ex ? (language === 'bn' ? (ex.nameBn || ex.name) : ex.name) : rmk.examId}
                        </div>
                        <div className="text-lg font-black text-[var(--color-brand)] shrink-0">{toBn(rate)}%</div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'কর্মদিবস' : 'Working'}</div>
                          <div className="text-sm font-black text-slate-900 dark:text-slate-100">{toBn(w)}</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'উপস্থিতি' : 'Present'}</div>
                          <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">{toBn(p)}</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'অনুপস্থিতি' : 'Absent'}</div>
                          <div className="text-sm font-black text-rose-600 dark:text-rose-400">{toBn(a)}</div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 italic">
                        {rmk.remark || (language === 'bn' ? 'সন্তোষজনক অগ্রগতি ও নিয়মিত উপস্থিতি।' : 'Satisfactory progress and regular attendance.')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 1.3 MONTHLY CALENDAR GRID & DAILY LOG */}
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5 space-y-4">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Calendar size={18} className="text-[var(--color-brand)]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'মাসভিত্তিক দিনভিত্তিক হাজিরা ক্যালেন্ডার' : 'Daily Attendance Calendar'}
                  </h3>
                </div>
                {/* V3 — "আংশিক": এই মাসের সব কর্মদিবস নথিভুক্ত হয়নি */}
                {monthlyAttendanceData.summary.isPartial && monthlyAttendanceData.summary.workingDays > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 shrink-0">
                    {language === 'bn' ? 'আংশিক' : 'Partial'}
                  </span>
                )}
              </div>

              {/* Month selector */}
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'মাস নির্বাচন:' : 'Select Month:'}
                </label>
                <input 
                  type="month"
                  value={attendanceMonth}
                  onChange={(e) => setAttendanceMonth(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] bg-white dark:bg-[#161c2e]"
                />
              </div>
            </div>

            {/* V3 — কভারেজ নোট: কত দিন নথিভুক্ত হয়েছে, সৎভাবে */}
            {monthlyAttendanceData.summary.isPartial && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {monthlyAttendanceData.summary.workingDays === 0
                  ? (language === 'bn' ? 'এই মাসে এখনো কোনো হাজিরা নথিভুক্ত হয়নি।' : 'No attendance recorded yet this month.')
                  : (language === 'bn'
                    ? `এই মাসে ${toBn(monthlyAttendanceData.summary.scheduledDays)} কর্মদিবসের মধ্যে ${toBn(monthlyAttendanceData.summary.workingDays)} দিন নথিভুক্ত হয়েছে — বাকি দিনগুলো 'নথিভুক্ত নয়' হিসেবে দেখাচ্ছে।`
                    : `${monthlyAttendanceData.summary.workingDays} of ${monthlyAttendanceData.summary.scheduledDays} working days recorded this month — the rest show as 'Not recorded'.`)}
              </p>
            )}

            {/* Attendance Days Grid — V3: কিছুই নথিভুক্ত না হলে সৎ empty state, গ্রিড নয় */}
            {monthlyAttendanceData.summary.workingDays === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{language === 'bn' ? 'এই মাসে এখনো কোনো হাজিরা নথিভুক্ত হয়নি।' : 'No attendance recorded yet this month.'}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{language === 'bn' ? 'শ্রেণি শিক্ষক হাজিরা নিলে এখানে দেখা যাবে।' : 'It will appear here once the class teacher takes attendance.'}</p>
              </div>
            ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7 gap-1.5 sm:gap-2">
              {monthlyAttendanceData.days.map((dayItem) => {
                const isHoliday = dayItem.status === 'HOLIDAY';
                const isPresent = dayItem.status === 'PRESENT';
                const isLate = dayItem.status === 'LATE';
                const isAbsent = dayItem.status === 'ABSENT';
                const isLeave = dayItem.status === 'LEAVE';
                const isNotRecorded = dayItem.status === 'NOT_RECORDED';

                return (
                  <div
                    key={dayItem.day}
                    className={`p-1.5 sm:p-2.5 min-h-[54px] rounded-xl border text-center transition-all ${
                      isHoliday 
                        ? 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-400 dark:text-slate-500'
                        : isPresent 
                        ? 'bg-emerald-50/80 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-300 font-medium'
                        : isLate 
                        ? 'bg-amber-50/80 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-950 dark:text-amber-300 font-medium'
                        : isLeave
                        ? 'bg-sky-50/80 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/30 text-sky-950 dark:text-sky-300 font-medium'
                        : isNotRecorded
                        ? 'bg-slate-50 dark:bg-white/5 border-dashed border-slate-300 dark:border-white/20 text-slate-400 dark:text-slate-500'
                        : 'bg-rose-50/80 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-300 font-medium'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-bold font-mono">{toBn(dayItem.day)}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[44px] sm:max-w-none">
                        {language === 'bn' ? dayItem.dayNameBn : dayItem.dayNameEn}
                      </span>
                    </div>

                    <div className="flex items-center justify-center py-0.5 sm:py-1">
                      {isHoliday && <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">{language === 'bn' ? 'ছুটি' : 'Holiday'}</span>}
                      {isPresent && (
                        <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 size={12} className="shrink-0" />
                          <span>{language === 'bn' ? 'হাজির' : 'Present'}</span>
                        </div>
                      )}
                      {isLate && (
                        <div className="flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          <Clock size={12} className="shrink-0" />
                          <span>{language === 'bn' ? 'বিলম্ব' : 'Late'}</span>
                        </div>
                      )}
                      {isAbsent && (
                        <div className="flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          <XCircle size={12} className="shrink-0" />
                          <span>{language === 'bn' ? 'অনুপস্থিত' : 'Absent'}</span>
                        </div>
                      )}
                      {isLeave && (
                        <div className="flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                          <span>{language === 'bn' ? 'ছুটিতে' : 'Leave'}</span>
                        </div>
                      )}
                      {isNotRecorded && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">{language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded'}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {/* Attendance Legend */}
            <div className="flex flex-wrap items-center justify-center gap-4 pt-3 border-t border-slate-100 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
                <span>{language === 'bn' ? 'উপস্থিত' : 'Present'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-amber-500"></span>
                <span>{language === 'bn' ? 'বিলম্বে উপস্থিত' : 'Late'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-rose-500"></span>
                <span>{language === 'bn' ? 'অনুপস্থিত' : 'Absent'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-slate-300"></span>
                <span>{language === 'bn' ? 'ছুটি / শুক্রবার' : 'Holiday / Friday'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-sky-500"></span>
                <span>{language === 'bn' ? 'ছুটিতে' : 'Leave'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-slate-200 border border-dashed border-slate-400"></span>
                <span>{language === 'bn' ? 'নথিভুক্ত নয়' : 'Not recorded'}</span>
              </div>
            </div>

          </div>

        </div>
  );
  const marksSection = (
        <div className="space-y-6">
          
          {/* 2.1 EXAM SELECTOR BAR */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2">
              <Award size={18} className="text-[var(--color-brand)]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {language === 'bn' ? 'পরীক্ষা নির্বাচন করুন' : 'Select Examination'}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="px-4 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)] cursor-pointer min-w-[220px]"
              >
                {uniqueExams.map(exam => (
                  <option key={exam.id} value={exam.id}>
                    {language === 'bn' ? (exam.nameBn || exam.name) : exam.name} ({exam.academicYear})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2.1b কোনো পরীক্ষা না থাকলে সৎ empty state */}
          {!examResultsData && (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'এখনো কোনো পরীক্ষা নির্ধারিত নেই।' : 'No examination scheduled yet.'}</p>
            </div>
          )}

          {/* No-marks rule (Batch C, 29 Nov 2026): the exam exists but
              this student has no mark record at all — no result, not a
              Fail. */}
          {examResultsData && !examResultsData.hasAnyMark && (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'এই পরীক্ষায় এখনো কোনো নম্বর দেওয়া হয়নি।' : 'No marks have been entered for this examination yet.'}</p>
            </div>
          )}

          {/* 2.2 PERFORMANCE SUMMARY CARD */}
          {examResultsData && examResultsData.hasAnyMark && (
            <div className="bg-white dark:bg-[#161c2e] rounded-3xl p-6 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-white/10">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                
                <div className="space-y-2">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--color-brand-light)] border border-[var(--color-brand-ring)] text-[var(--color-brand)] text-xs font-semibold">
                    {language === 'bn' ? (activeExam?.nameBn || activeExam?.name) : activeExam?.name} • {activeExam?.academicYear}
                  </span>
                  <h3 className="text-2xl font-black text-slate-900 dark:text-slate-100">
                    {examResultsData.isFail 
                      ? (language === 'bn' ? 'ফলাফল: অকৃতকার্য (Fail)' : 'Result: Failed')
                      : (language === 'bn' ? 'ফলাফল: উত্তীর্ণ (Passed)' : 'Result: Passed')}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-lg leading-relaxed">
                    {examResultsData.remark 
                      ? examResultsData.remark
                      : (language === 'bn'
                        ? 'পরীক্ষায় শিক্ষার্থী উল্লেখযোগ্য মেধা প্রদর্শন করেছে। নিয়মিত অধ্যবসায় অব্যাহত রাখার পরামর্শ দেওয়া হলো।'
                        : 'The student has performed consistently. Continued effort and dedication is advised.')}
                  </p>
                </div>

                {/* Score Badges */}
                <div className="grid grid-cols-3 gap-3 text-center shrink-0">
                  {/* Total Marks */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1">
                      {language === 'bn' ? 'মোট প্রাপ্ত নম্বর' : 'Total Obtained'}
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100">
                      {toBn(examResultsData.totalObtained)}
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-normal"> / {toBn(examResultsData.totalFullMarks)}</span>
                    </div>
                    <div className="text-[10px] text-[var(--color-brand)] font-bold mt-0.5">
                      {toBn(examResultsData.percentage)}%
                    </div>
                  </div>

                  {/* GPA */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1">
                      {language === 'bn' ? 'প্রাপ্ত জিপিএ' : 'GPA (Out of 5)'}
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
                      {toBn(examResultsData.gpa)}
                    </div>
                    <div className="text-[10px] text-amber-600 dark:text-amber-300 font-bold mt-0.5">
                      {language === 'bn' ? 'স্কেল: ৫.০০' : 'Scale 5.00'}
                    </div>
                  </div>

                  {/* Letter Grade */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1">
                      {language === 'bn' ? 'গ্রেড লেটার' : 'Letter Grade'}
                    </div>
                    <div className={`text-2xl sm:text-3xl font-black ${
                      examResultsData.letterGrade === 'A+' ? 'text-emerald-600 dark:text-emerald-400' :
                      examResultsData.letterGrade === 'F' ? 'text-rose-600 dark:text-rose-400' : 'text-blue-600 dark:text-blue-300'
                    }`}>
                      {examResultsData.letterGrade}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                      {examResultsData.isFail ? (language === 'bn' ? 'পুনর্বিবেচনা' : 'Review') : (language === 'bn' ? 'উত্তীর্ণ' : 'Pass')}
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* 2.3 DETAILED SUBJECT-WISE MARKS TABLE */}
          {examResultsData && examResultsData.hasAnyMark && (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'বিষয়ভিত্তিক বিস্তারিত নম্বর বিভাজন' : 'Subject-Wise Marks Breakdown'}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'লিখিত (CQ), নৈর্ব্যক্তিক (MCQ) ও ব্যবহারিক নম্বর' : 'Theory (CQ), Objective (MCQ), and Practical breakdown'}
                  </p>
                </div>
                <button
                  onClick={handlePrint}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--color-brand-light)] text-[var(--color-brand)] hover:opacity-80 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={14} />
                  <span>{language === 'bn' ? 'মার্কশিট প্রিন্ট করুন' : 'Print Marksheet'}</span>
                </button>
              </div>

              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 font-bold">
                      <th className="p-3.5">#</th>
                      <th className="p-3.5">{language === 'bn' ? 'বিষয়ের নাম' : 'Subject Name'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'পূর্ণমান' : 'Full'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'পাস নম্বর' : 'Pass'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'প্রাপ্ত নম্বর' : 'Obtained'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'শতকরা' : '%'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'গ্রেড' : 'Grade'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'জিপিএ' : 'GPA'}</th>
                      <th className="p-3.5 text-center">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                    {examResultsData.subjectsBreakdown.map((item, idx) => {
                      const isPassing = !item.isFail;

                      return (
                        <tr key={item.subject.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="p-3.5 text-slate-400 dark:text-slate-500 font-mono">{idx + 1}</td>
                          <td className="p-3.5">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {language === 'bn' ? (item.subject.nameBn || item.subject.name) : item.subject.name}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-2">
                              {item.subject.code && <span>{language === 'bn' ? 'কোড:' : 'Code:'} {item.subject.code}</span>}
                              {item.subject.isOptional && (
                                <span className="text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 px-1 rounded font-semibold">
                                  {language === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3.5 text-center font-semibold text-slate-700 dark:text-slate-200">{toBn(item.fullMarks)}</td>
                          <td className="p-3.5 text-center text-slate-500 dark:text-slate-400">{toBn(item.passMarks)}</td>
                          <td className="p-3.5 text-center">
                            <span className={`font-black text-sm ${isPassing ? 'text-[var(--color-brand)]' : 'text-rose-600 dark:text-rose-400'}`}>
                              {toBn(item.obtained)}
                            </span>
                            {/* Detailed CQ / MCQ sub marks if available */}
                            {(item.obtainedCQ !== undefined || item.obtainedMCQ !== undefined) && (
                              <div className="text-[9px] text-slate-400 dark:text-slate-500 font-normal">
                                {item.obtainedCQ !== undefined && `CQ: ${item.obtainedCQ} `}
                                {item.obtainedMCQ !== undefined && `MCQ: ${item.obtainedMCQ}`}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5 text-center font-medium text-slate-600 dark:text-slate-300">
                            {toBn(item.percentage)}%
                          </td>
                          <td className="p-3.5 text-center">
                            <span className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                              item.grade === 'A+' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' :
                              item.grade === 'A' ? 'bg-teal-100 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300' :
                              item.grade === 'F' ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-100'
                            }`}>
                              {item.grade}
                            </span>
                          </td>
                          <td className="p-3.5 text-center font-bold font-mono text-slate-800 dark:text-slate-100">
                            {toBn(item.gpa.toFixed(2))}
                          </td>
                          <td className="p-3.5 text-center">
                            {isPassing ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 size={13} />
                                <span>{language === 'bn' ? 'উত্তীর্ণ' : 'Passed'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                <XCircle size={13} />
                                <span>{language === 'bn' ? 'অনুত্তীর্ণ' : 'Failed'}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-white/5 font-bold border-t-2 border-slate-300 text-slate-900 dark:text-slate-100">
                      <td colSpan={2} className="p-3.5 text-right">
                        {language === 'bn' ? 'সর্বমোট প্রাপ্ত নম্বর ও ফলাফল:' : 'Grand Total & Final GPA:'}
                      </td>
                      <td className="p-3.5 text-center">{toBn(examResultsData.totalFullMarks)}</td>
                      <td></td>
                      <td className="p-3.5 text-center text-sm font-black text-[var(--color-brand)]">
                        {toBn(examResultsData.totalObtained)}
                      </td>
                      <td className="p-3.5 text-center text-[var(--color-brand)]">
                        {toBn(examResultsData.percentage)}%
                      </td>
                      <td className="p-3.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-[var(--color-brand-light)] text-[var(--color-brand)] font-black">
                          {examResultsData.letterGrade}
                        </span>
                      </td>
                      <td className="p-3.5 text-center font-black font-mono text-[var(--color-brand)]">
                        {toBn(examResultsData.gpa)}
                      </td>
                      <td className="p-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                          examResultsData.isFail ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                        }`}>
                          {examResultsData.isFail ? (language === 'bn' ? 'ব্যর্থ' : 'Fail') : (language === 'bn' ? 'পাস' : 'Pass')}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Mobile: stacked cards (sm-এর নিচে) — টেবিলের বদলে, sideways scroll নয় */}
              <div className="sm:hidden space-y-3 p-4">
                {examResultsData.subjectsBreakdown.map((item) => {
                  const isPassing = !item.isFail;
                  return (
                    <div key={item.subject.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/5 p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                            {language === 'bn' ? (item.subject.nameBn || item.subject.name) : item.subject.name}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-2 mt-0.5">
                            {item.subject.code && <span>{language === 'bn' ? 'কোড:' : 'Code:'} {item.subject.code}</span>}
                            {item.subject.isOptional && (
                              <span className="text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 px-1 rounded font-semibold">
                                {language === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0 ${
                          item.grade === 'A+' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' :
                          item.grade === 'A' ? 'bg-teal-100 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300' :
                          item.grade === 'F' ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-100'
                        }`}>
                          {item.grade}
                        </span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5 py-1">
                        <span className={`font-black text-2xl ${isPassing ? 'text-[var(--color-brand)]' : 'text-rose-600 dark:text-rose-400'}`}>
                          {toBn(item.obtained)}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">/ {toBn(item.fullMarks)}</span>
                        {(item.obtainedCQ !== undefined || item.obtainedMCQ !== undefined) && (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal">
                            {item.obtainedCQ !== undefined && `CQ: ${item.obtainedCQ} `}
                            {item.obtainedMCQ !== undefined && `MCQ: ${item.obtainedMCQ}`}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center">
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'পাস' : 'Pass'}</div>
                          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{toBn(item.passMarks)}</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'শতকরা' : '%'}</div>
                          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{toBn(item.percentage)}%</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'জিপিএ' : 'GPA'}</div>
                          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">{toBn(item.gpa.toFixed(2))}</div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 py-2">
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'অবস্থা' : 'Status'}</div>
                          <div className={`text-sm font-bold ${isPassing ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {isPassing ? (language === 'bn' ? 'উত্তীর্ণ' : 'Passed') : (language === 'bn' ? 'অনুত্তীর্ণ' : 'Failed')}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {/* Mobile: সর্বমোট কার্ড (tfoot-এর বদলে) */}
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{language === 'bn' ? 'সর্বমোট প্রাপ্ত নম্বর' : 'Grand Total'}</div>
                    <div className="text-2xl font-black text-[var(--color-brand)]">
                      {toBn(examResultsData.totalObtained)}
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-normal"> / {toBn(examResultsData.totalFullMarks)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                      {toBn(examResultsData.percentage)}% • {language === 'bn' ? 'জিপিএ' : 'GPA'} {toBn(examResultsData.gpa)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-2xl font-black text-slate-900 dark:text-slate-100">{examResultsData.letterGrade}</div>
                    <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                      examResultsData.isFail ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                    }`}>
                      {examResultsData.isFail ? (language === 'bn' ? 'ব্যর্থ' : 'Fail') : (language === 'bn' ? 'পাস' : 'Pass')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2.4 CROSS-TERM PROGRESSION TRAJECTORY */}
          {examProgressionHistory.length > 1 && (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp size={18} className="text-[var(--color-brand)]" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? 'টার্মভিত্তিক ফলাফল ও অগ্রগতির ধারা' : 'Term-by-Term Academic Progress'}
                  </h4>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {examProgressionHistory.map(hist => (
                  <div key={hist.examId} className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{hist.examName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {language === 'bn' ? 'নম্বর:' : 'Marks:'} {toBn(hist.totalMarks)} / {toBn(hist.totalFull)} ({toBn(hist.percentage)}%)
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-black text-[var(--color-brand)] font-mono">
                        {toBn(hist.gpa)}
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        hist.grade === 'A+' ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' :
                        hist.grade === 'F' ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300' : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                      }`}>
                        {hist.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
  );
  // Routine tab shows ONLY the selected exam (28 Nov audit): the list
  // used to merge every exam, so each subject appeared once per exam
  // (1st + 2nd term = doubled, same date). Timeline / next-exam still
  // use the full list — only the routine views filter.
  const visibleSchedules = useMemo(() => {
    if (!activeExam) return upcomingSchedules;
    return upcomingSchedules.filter(s => s.examId === activeExam.id);
  }, [upcomingSchedules, activeExam]);

  const scheduleSection = (
        <div className="space-y-6">
          
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock size={18} className="text-[var(--color-brand)]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {language === 'bn' ? 'আসন্ন পরীক্ষার রুটিন ও সময়সূচী' : 'Upcoming Exam Schedule & Routine'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? `${activeExam ? (activeExam.nameBn || activeExam.name) + ' — ' : ''}${currentStudent.classLevel || studentClass} এর সকল নির্ধারিত বিষয়` : `All scheduled subjects for ${currentStudent.classLevel || studentClass}${activeExam ? ` — ${activeExam.name}` : ''}`}
                </p>
              </div>
            </div>

            <button
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--color-brand-light)] text-[var(--color-brand)] hover:opacity-80 transition flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
            >
              <Printer size={14} />
              <span>{language === 'bn' ? 'রুটিন প্রিন্ট করুন' : 'Print Routine'}</span>
            </button>
          </div>

          {/* Schedule List / Table */}
          {visibleSchedules.length === 0 ? (
            <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-12 text-center space-y-3">
              <Calendar size={36} className="text-slate-300 mx-auto" />
              <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {language === 'bn' ? 'কোনো আসন্ন পরীক্ষা নির্ধারিত নেই' : 'No Upcoming Exams Scheduled'}
              </h4>
              <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                {language === 'bn' 
                  ? 'নতুন পরীক্ষার তারিখ নির্ধারিত হলে এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।' 
                  : 'Upcoming examination routines will be published here once announced.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleSchedules.map((item, idx) => {
                const isToday = item.status === 'TODAY';
                const isUpcoming = item.status === 'UPCOMING';
                const isCompleted = item.status === 'COMPLETED';

                return (
                  <div 
                    key={item.id || idx}
                    className={`rounded-2xl border p-4 sm:p-5 transition-all relative overflow-hidden ${
                      isToday 
                        ? 'bg-amber-50/70 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/30 ring-2 ring-amber-400/40' 
                        : isUpcoming 
                        ? 'bg-white dark:bg-[#161c2e] border-slate-200 dark:border-white/10 hover:border-[var(--color-brand-ring)]'
                        : 'bg-slate-50 dark:bg-white/5 border-slate-200/80 dark:border-white/10 opacity-75'
                    }`}
                  >
                    {/* Status Pill */}
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-bold text-[var(--color-brand)] bg-[var(--color-brand-light)] px-2.5 py-0.5 rounded-full border border-[var(--color-brand-ring)]">
                        {language === 'bn' ? (item.examNameBn || item.examName) : item.examName}
                      </span>

                      {isToday ? (
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 animate-pulse">
                          {language === 'bn' ? 'আজকের পরীক্ষা' : 'Today'}
                        </span>
                      ) : isUpcoming ? (
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 px-2 py-0.5 rounded-full">
                          {item.daysLeft > 0 
                            ? (language === 'bn' ? `${toBn(item.daysLeft)} দিন বাকি` : `In ${item.daysLeft} days`)
                            : (language === 'bn' ? 'আসন্ন' : 'Upcoming')}
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-200 dark:bg-white/10 px-2 py-0.5 rounded-full">
                          {language === 'bn' ? 'সম্পন্ন' : 'Completed'}
                        </span>
                      )}
                    </div>

                    {/* Subject info */}
                    <div className="space-y-1 mb-3">
                      <h4 className="text-base font-black break-words text-slate-900 dark:text-slate-100">
                        {language === 'bn' ? (item.subjectNameBn || item.subjectName) : item.subjectName}
                      </h4>
                      {item.subjectCode && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'বিষয় কোড:' : 'Subject Code:'} <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{item.subjectCode}</span>
                        </p>
                      )}
                    </div>

                    {/* Details Grid */}
                    <div className="grid grid-cols-2 gap-2 text-xs pt-3 border-t border-slate-100 dark:border-white/10 text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={13} className="text-[var(--color-brand)] shrink-0" />
                        <span className="font-semibold text-slate-800 dark:text-slate-100">{item.examDate}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={13} className="text-[var(--color-brand)] shrink-0" />
                        <span>{item.startTime} ({toBn(item.durationMinutes)} {language === 'bn' ? 'মিনিট' : 'min'})</span>
                      </div>
                      <div className="flex items-center gap-1.5 col-span-2">
                        <Building2 size={13} className="text-[var(--color-brand)] shrink-0" />
                        <span>{item.roomOrHall}</span>
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{language === 'bn' ? 'পূর্ণমান:' : 'Full Marks:'} <strong>{toBn(item.fullMarks)}</strong></span>
                      <span>{language === 'bn' ? 'পাস নম্বর:' : 'Pass Marks:'} <strong>{toBn(item.passMarks)}</strong></span>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

          {/* Exam Rules & Instructions Card */}
          <div className="bg-white dark:bg-[#161c2e] text-slate-700 dark:text-slate-200 rounded-2xl p-5 border border-slate-200/80 dark:border-white/10 space-y-3">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs sm:text-sm">
              <AlertTriangle size={16} />
              <span>{language === 'bn' ? 'পরীক্ষার্থীদের জন্য জরুরি নির্দেশনাবলী' : 'Important Student Exam Guidelines'}</span>
            </div>
            <ul className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300 list-disc list-inside leading-relaxed">
              <li>{language === 'bn' ? 'পরীক্ষা শুরুর অন্তত ৩০ মিনিট পূর্বে নিজ নিজ আসন গ্রহণ করতে হবে।' : 'Students must arrive and take their designated seats at least 30 minutes before exam start.'}</li>
              <li>{language === 'bn' ? 'অবশ্যই প্রবেশপত্র (Admit Card) ও শিক্ষার্থী আইডি কার্ড সাথে রাখতে হবে।' : 'Admit Card and Student ID card must be presented upon entering the examination hall.'}</li>
              <li>{language === 'bn' ? 'পরীক্ষার হলে কোনো প্রকার মোবাইল ফোন, স্মার্টওয়াচ বা অবৈধ কাগজপত্র বহন সম্পূর্ণ নিষিদ্ধ।' : 'Mobile phones, digital devices, and unauthorized notes are strictly prohibited.'}</li>
              <li>{language === 'bn' ? 'যেকোনো সাহায্যের জন্য দায়িত্বপ্রাপ্ত হল পরিদর্শকের সাথে কথা বলুন।' : 'Raise hand and seek assistance only from authorized invigilators.'}</li>
            </ul>
          </div>

        </div>
  );
  const idCardSection = (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <QrCode size={18} className="text-[var(--color-brand)]" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {language === 'bn' ? 'শিক্ষার্থীর ডিজিটাল আইডি কার্ড' : 'Digital Student Identity Card'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'অনলাইন ও অফলাইন পরীক্ষার সত্যতা যাচাইকারী আইডি' : 'Official verification badge and academic identity'}
                </p>
              </div>
            </div>

            <button
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--color-brand-light)] text-[var(--color-brand)] hover:opacity-80 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={14} />
              <span>{language === 'bn' ? 'আইডি কার্ড প্রিন্ট' : 'Print ID Card'}</span>
            </button>
          </div>

          {/* ID Card Display Card */}
          <div className="flex justify-center p-4">
            <div className="w-full max-w-sm bg-white dark:bg-[#161c2e] rounded-3xl border-2 border-[var(--color-brand-ring)] overflow-hidden relative">
              
              {/* Institution Header */}
              <div className="bg-[var(--color-brand)] print:bg-indigo-800 text-white p-4 text-center space-y-1 relative">
                <div className="w-10 h-10 rounded-full bg-white text-[var(--color-brand)] print:text-indigo-800 font-bold mx-auto flex items-center justify-center text-sm">
                  <GraduationCap size={20} />
                </div>
                <h4 className="text-xs font-black tracking-tight leading-tight uppercase">
                  {schoolProfile.nameBn || schoolProfile.name}
                </h4>
                <p className="text-[10px] text-white/85">
                  {schoolProfile.addressBn || schoolProfile.address}
                </p>
                <div className="inline-block px-3 py-0.5 rounded-full bg-black/15 text-[10px] font-bold text-amber-200 border border-white/25">
                  {language === 'bn' ? 'স্টুডেন্ট আইডি কার্ড' : 'STUDENT IDENTITY CARD'}
                </div>
              </div>

              {/* Student Body */}
              <div className="p-5 text-center space-y-3">
                {/* Photo */}
                <div className="w-24 h-24 mx-auto rounded-2xl bg-slate-100 dark:bg-white/5 border-2 border-[var(--color-brand-ring)] overflow-hidden flex items-center justify-center">
                  {currentStudent.photoUrl ? (
                    <img src={currentStudent.photoUrl} alt={currentStudent.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-[var(--color-brand)] font-black text-4xl">
                      {(currentStudent.name || 'S').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-black break-words text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? (currentStudent.nameBn || currentStudent.name) : currentStudent.name}
                  </h3>
                  <p className="text-xs text-[var(--color-brand)] font-mono font-bold">
                    ID: {currentStudent.studentId || currentStudent.id}
                  </p>
                </div>

                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-3 border border-slate-100 dark:border-white/10 text-left text-xs space-y-1 text-slate-700 dark:text-slate-200">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'শ্রেণি:' : 'Class:'}</span>
                    <span className="font-bold">{currentStudent.classLevel || studentClass}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'রোল:' : 'Roll:'}</span>
                    <span className="font-bold">{toBn(getStudentRoll(currentStudent) || '—')}</span>
                  </div>
                  {currentStudent.bloodGroup && (
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'রক্তের গ্রুপ:' : 'Blood Group:'}</span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">{currentStudent.bloodGroup}</span>
                    </div>
                  )}
                  {currentStudent.guardianPhone && (
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'জরুরি ফোন:' : 'Guardian Phone:'}</span>
                      <span className="font-mono">{toBn(currentStudent.guardianPhone)}</span>
                    </div>
                  )}
                </div>

                {/* QR Code for Verification */}
                <div className="pt-2 flex flex-col items-center justify-center">
                  <div className="p-2 bg-white dark:bg-[#161c2e] rounded-xl border border-slate-200 dark:border-white/10">
                    <QRCodeSVG 
                      value={`${window.location.origin}/?verify=1&sid=${encodeURIComponent(currentStudent.id)}`}
                      size={70}
                      level="M"
                    />
                  </div>
                  <span className="text-[9px] text-slate-400 dark:text-slate-500 mt-1 font-mono">
                    VERIFY #{currentStudent.studentId || currentStudent.id}
                  </span>
                </div>

              </div>

              {/* ID Card Footer */}
              <div className="bg-slate-100 dark:bg-white/5 p-2.5 text-center border-t border-slate-200 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'অধ্যক্ষ / সুপারিনটেনডেন্টের স্বাক্ষর' : 'Head of Institution Signature'}
              </div>

            </div>
          </div>
        </div>
  );
  const feesSection = (
        <div className="space-y-6">

          {/* 5.0 Fee summary — P3: extracted to feeSummaryCard above the
              return; staff view shows it beside the identity card
              (desktop 2-col) / directly under it (mobile). feesSection
              keeps 5.1 arrangement, 5.2 aged dues, 5.3 transactions,
              5.4 exam-fee pending. */}
          {/* 5.1 Fee arrangement */}
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
            <div className="flex items-center gap-2 mb-3">
              <Banknote size={18} className="text-[var(--color-brand)] dark:text-teal-300" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {language === 'bn' ? 'টিউশন ফি ব্যবস্থা' : 'Tuition Fee Arrangement'}
              </h3>
              {feeArrangement && feeArrangement.discountType === 'full' && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-black">
                  {language === 'bn' ? 'সম্পূর্ণ ছাড়' : 'Full waiver'}
                </span>
              )}
              {/* V2 — ধরন chip-এ (আগের "ধরন:" সারির বদলে; arrangement এখন এক লাইনের সূত্র) */}
              {feeArrangement && feeArrangement.discountType !== 'full' && feeArrangement.discountType !== 'none' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--color-brand-light)] text-[var(--color-brand)] text-[11px] font-black">
                  {language === 'bn'
                    ? FEE_DISCOUNT_TYPE_LABELS[feeArrangement.discountType]
                    : feeArrangement.discountType === 'partial' ? 'Partial waiver'
                      : feeArrangement.discountType === 'etim' ? 'Orphan fund' : 'Other fund'}
                </span>
              )}
            </div>
            {feeArrangement && arrangementExists ? (
              <div className="text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
                {/* V2 — এক লাইন সূত্র: বেস − ছাড় − ফান্ড = দেয় (আগের ৫ সারির বদলে; সংখ্যা একই) */}
                <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-sm leading-relaxed">
                  <span className="font-bold text-slate-900 dark:text-slate-100">৳{toBn(feeArrangement.baseAmount.toLocaleString('en-IN'))}</span>
                  {feeArrangement.waiverAmount > 0 && (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">− {language === 'bn' ? 'ছাড়' : 'waiver'} ৳{toBn(feeArrangement.waiverAmount.toLocaleString('en-IN'))}</span>
                  )}
                  {feeArrangement.fundAmount > 0 && (
                    <span className="font-semibold text-slate-600 dark:text-slate-300">− {language === 'bn' ? 'ফান্ড' : 'fund'} ৳{toBn(feeArrangement.fundAmount.toLocaleString('en-IN'))}{feeArrangement.fundSource ? ` (${feeArrangement.fundSource})` : ''}</span>
                  )}
                  <span className="text-slate-400">=</span>
                  <span className="font-black text-base text-slate-900 dark:text-slate-100">{language === 'bn' ? 'দেয়' : 'pays'} ৳{toBn(feeArrangement.payableAmount.toLocaleString('en-IN'))}</span>
                </p>
                {feeArrangement.fundAmount > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'ফান্ডের টাকা শিক্ষার্থীর ঋণ নয়।' : 'The fund share is not student debt.'}
                  </p>
                )}
              </div>
            ) : monthlyExpected > 0 ? (
              <div className="text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
                <p className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'কোনো বিশেষ ছাড়/ফান্ড ব্যবস্থা নেই — শ্রেণির নির্ধারিত ফি প্রযোজ্য।' : 'No special discount/fund arrangement — the class fee applies.'}
                </p>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মাসিক ফি:' : 'Monthly fee:'}</span>
                  <span className="font-black text-slate-900 dark:text-slate-100">৳{toBn(monthlyExpected.toLocaleString('en-IN'))}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'এই শ্রেণির ফি কাঠামো নির্ধারিত হয়নি।' : 'No fee structure set for this class.'}
              </p>
            )}
          </div>

          {/* 5.2 Aged dues */}
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              {language === 'bn' ? 'বকেয়া (সমাপ্ত মাসের হিসাব)' : 'Aged Dues (finished months)'}
            </h3>
            {feeAging && monthlyExpected > 0 ? (
              <div className="space-y-3">
                {/* V2 — fee hero-র বকেয়া সংখ্যা এখানে আর repeat নয় (মোট উপরে hero-তে আছে); এখানে শুধু মাসভিত্তিক বিবরণ */}
                {feeAging.totalAged <= 0 && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {language === 'bn' ? 'কোনো বকেয়া নেই' : 'No dues outstanding'}
                  </p>
                )}
                {feeAging.byMonth.length > 0 && (
                  <div className="text-xs space-y-1 text-slate-700 dark:text-slate-200">
                    {feeAging.byMonth.map(m => (
                      <div key={m.month} className="flex justify-between gap-2 border-b border-slate-50 pb-1">
                        <span className="text-slate-500 dark:text-slate-400">{toBn(m.month)}</span>
                        <span className="font-bold text-rose-600 dark:text-rose-400">৳{toBn(m.due.toLocaleString('en-IN'))}</span>
                      </div>
                    ))}
                  </div>
                )}
                {feeAging.currentMonthDue > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? `চলতি (অসমাপ্ত) মাস: ৳${toBn(feeAging.currentMonthDue.toLocaleString('en-IN'))} — এটি এখনো বকেয়া নয়, উপরের মোটে ধরা হয়নি।`
                      : `Current (unfinished) month: ৳${feeAging.currentMonthDue.toLocaleString('en-IN')} — not yet due, excluded from the total above.`}
                  </p>
                )}
                {feeAging.startMonth && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? `হিসাব শুরু: ${toBn(feeAging.startMonth)}` : `Counted from: ${feeAging.startMonth}`}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'এই শ্রেণির ফি কাঠামো নির্ধারিত হয়নি।' : 'No fee structure set for this class.'}
              </p>
            )}
          </div>

          {/* 5.3 Fee transactions */}
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              {language === 'bn' ? 'ফি লেনদেন' : 'Fee Transactions'}
            </h3>
            {myTransactions.length > 0 ? (
              <>
                {/* P3 — Desktop: table (sm+); mobile: stacked cards — no sideways scroll */}
                <div className="hidden sm:block">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/10">
                      <th className="py-1.5 pr-2 font-semibold">{language === 'bn' ? 'তারিখ' : 'Date'}</th>
                      <th className="py-1.5 pr-2 font-semibold">{language === 'bn' ? 'রসিদ' : 'Receipt'}</th>
                      <th className="py-1.5 pr-2 font-semibold">{language === 'bn' ? 'ধরন' : 'Type'}</th>
                      <th className="py-1.5 pr-2 font-semibold">{language === 'bn' ? 'মাস' : 'Month'}</th>
                      <th className="py-1.5 pr-2 font-semibold text-right">{language === 'bn' ? 'টাকা' : 'Amount'}</th>
                      <th className="py-1.5 font-semibold">{language === 'bn' ? 'মাধ্যম' : 'Mode'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myTransactions.map(tx => (
                      <tr key={tx.id} className="border-b border-slate-50">
                        <td className="py-1.5 pr-2 whitespace-nowrap">{toBn(tx.date || '')}</td>
                        <td className="py-1.5 pr-2 font-mono">{tx.voucherNo || '—'}</td>
                        <td className="py-1.5 pr-2">{tx.categoryName || tx.category}</td>
                        <td className="py-1.5 pr-2">{tx.feeMonth ? toBn(tx.feeMonth) : '—'}</td>
                        <td className="py-1.5 pr-2 text-right font-bold text-emerald-700 dark:text-emerald-400">৳{toBn(Number(tx.amount || 0).toLocaleString('en-IN'))}</td>
                        <td className="py-1.5">{paymentMethodLabel(tx.paymentMethod, language === 'bn')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <div className="sm:hidden space-y-2">
                  {myTransactions.map(tx => (
                    <div key={tx.id} className="rounded-xl border border-slate-100 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words">{tx.categoryName || tx.category}</span>
                        <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">৳{toBn(Number(tx.amount || 0).toLocaleString('en-IN'))}</span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{language === 'bn' ? 'তারিখ:' : 'Date:'} <span className="font-semibold text-slate-700 dark:text-slate-200">{toBn(tx.date || '')}</span></span>
                        <span>{language === 'bn' ? 'রসিদ:' : 'Receipt:'} <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{tx.voucherNo || '—'}</span></span>
                        <span>{language === 'bn' ? 'মাস:' : 'Month:'} <span className="font-semibold text-slate-700 dark:text-slate-200">{tx.feeMonth ? toBn(tx.feeMonth) : '—'}</span></span>
                        <span>{language === 'bn' ? 'মাধ্যম:' : 'Mode:'} <span className="font-semibold text-slate-700 dark:text-slate-200">{paymentMethodLabel(tx.paymentMethod, language === 'bn')}</span></span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'কোনো লেনদেন নেই।' : 'No transactions.'}</p>
            )}
          </div>

          {/* 5.4 Exam-fee pending (derived; never enters monthly dues) */}
          <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              {language === 'bn' ? 'পরীক্ষার ফি বাকি' : 'Exam Fee Pending'}
            </h3>
            {pendingExamFees.length > 0 ? (
              <div className="text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
                {pendingExamFees.map(e => (
                  <div key={e.id} className="flex justify-between gap-2 border-b border-slate-50 pb-1">
                    <span className="font-semibold">{language === 'bn' ? (e.nameBn || e.name) : e.name}</span>
                    <span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">৳{toBn(Number(e.examFee || 0).toLocaleString('en-IN'))}</span>
                      <span className="ml-2 px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 text-[10px] font-black">
                        {language === 'bn' ? 'বাকি' : 'Pending'}
                      </span>
                    </span>
                  </div>
                ))}
                <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-3 flex items-start gap-2">
                  <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {language === 'bn' ? 'পরীক্ষার ফি মাসিক বকেয়ায় ধরা হয় না; শ্রেণি শিক্ষকের মাধ্যমে আদায় হয়।' : 'Exam fees never enter monthly dues; they are collected by the class teacher.'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">{language === 'bn' ? 'কোনো পরীক্ষার ফি বাকি নেই।' : 'No exam fee pending.'}</p>
            )}
          </div>

        </div>
  );

  // ==========================================
  // P2 — Quick action chips (plan §8 P2): the hero's buttons, moved up into
  // Defined just above the main return so handlePrint (declared above) is in scope.
  // one chip row above the identity card. Only destinations that really
  // exist are listed: Edit has no deep link from this view (edit lives in
  // the Students list modal) and Character Certificate / Admit Card /
  // Archive have no page, so no chip for them. Staff-only chips are gated
  // exactly like the hero buttons were. "ফি আদায়" opens the Finance
  // module — the student is picked there (no preselection plumbing yet).
  type QuickActionTone = 'neutral' | 'brand' | 'emerald' | 'rose';
  const quickActions: {
    key: string;
    labelBn: string;
    labelEn: string;
    icon: React.ComponentType<{ size?: number | string; className?: string }>;
    tone: QuickActionTone;
    onClick?: () => void;
    href?: string;
  }[] = [];
  if (onBack) quickActions.push({ key: 'back', labelBn: 'মূল পাতা', labelEn: 'Back', icon: ArrowLeft, tone: 'neutral', onClick: onBack });
  if (isStaffView && onNavigateTab) quickActions.push({ key: 'fee', labelBn: 'ফি আদায়', labelEn: 'Collect Fee', icon: Banknote, tone: 'brand', onClick: () => onNavigateTab('finance') });
  if (isStaffView) quickActions.push({ key: 'id', labelBn: 'আইডি কার্ড', labelEn: 'ID Card', icon: QrCode, tone: 'brand', onClick: () => { document.getElementById('profile-section-id_card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  if (isStaffView && onNavigateTab) quickActions.push({ key: 'report', labelBn: 'রিপোর্ট কার্ড', labelEn: 'Report Card', icon: FileText, tone: 'brand', onClick: () => onNavigateTab('student_reports') });
  if (isStaffView && onNavigateTab) quickActions.push({ key: 'tc', labelBn: 'TC', labelEn: 'TC', icon: ScrollText, tone: 'brand', onClick: () => onNavigateTab('student_tc') });
  quickActions.push({ key: 'print', labelBn: 'প্রিন্ট', labelEn: 'Print', icon: Printer, tone: 'neutral', onClick: handlePrint });
  if (isStaffView && whatsappDuesLink) quickActions.push({ key: 'wa', labelBn: 'বকেয়া WhatsApp', labelEn: 'WhatsApp Dues', icon: MessageCircle, tone: 'emerald', href: whatsappDuesLink });
  // V1: staff view — "অন্য ছাত্র" (opens the selector page); the portal
  // keeps "লগআউট" (switches the logged-in student id).
  quickActions.push({ key: 'logout', labelBn: isStaffView ? 'অন্য ছাত্র' : 'লগআউট', labelEn: isStaffView ? 'Other Student' : 'Logout', icon: LogOut, tone: 'rose', onClick: handleLogout });
  const quickActionToneClass = (tone: QuickActionTone) =>
    tone === 'emerald'
      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
      : tone === 'rose'
        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/25'
        : 'bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/10';

  // P3 — Fee Summary card (plan §8 P3): lifted out of feesSection so the
  // staff view can show it beside the identity card on desktop (2-col)
  // and directly under it on mobile. Presentation only — every figure
  // comes from the unchanged feeSummary memo (to-date; dues = finished
  // months only). Portal never renders it (feesSection is staff-only).
  const feeSummaryCard = feeSummary ? (
    <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
        {language === 'bn' ? 'ফি সারাংশ' : 'Fee Summary'}
      </h3>
      {/* P3 — Fee hero (DE-AI: সংখ্যাই হিরো): বকেয়া বড়; মোট/পরিশোধিত নিচে ২ কলামে */}
      <div className={feeSummary.due > 0 ? 'rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20 p-4 text-center' : 'rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 p-4 text-center'}>
        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'বকেয়া' : 'Pending'}</div>
        <div className={`text-3xl sm:text-4xl font-black break-words ${feeSummary.due > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>৳{toBn(feeSummary.due.toLocaleString('en-IN'))}</div>
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">{language === 'bn' ? 'সমাপ্ত মাসের বকেয়া' : 'Finished months’ dues'}</div>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <div className="rounded-xl bg-[var(--color-brand-light)] dark:bg-teal-500/15 border border-[var(--color-brand-ring)] p-3 text-center">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মোট' : 'Total'}</div>
          <div className="text-xl sm:text-2xl font-black text-[var(--color-brand)] dark:text-teal-300 break-words">৳{toBn(feeSummary.total.toLocaleString('en-IN'))}</div>
        </div>
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-100 p-3 text-center">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'পরিশোধিত' : 'Paid'}</div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 break-words">৳{toBn(feeSummary.totalPaid.toLocaleString('en-IN'))}</div>
        </div>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
        {language === 'bn'
          ? 'মোট = পরিশোধিত + বকেয়া + পরীক্ষার ফি বাকি। বকেয়া শুধু সমাপ্ত মাসের মাসিক বেতন — অফিসের ড্যাশবোর্ডের মোট বকেয়ার সমান। পরিশোধিত-এ চলতি মাসের আদায়ও আছে; বকেয়ায় চলতি অসমাপ্ত মাসের ফি ধরা হয়নি।'
          : 'Total = paid + dues + pending exam fee. Dues are finished months’ tuition only — the same as the office dashboard’s total dues. Paid includes current-month collections; dues exclude the current unfinished month.'}
      </p>

      {feeSummary.rows.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/10">
          <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 mb-2">
            {language === 'bn' ? 'ফি-ভিত্তিক বিবরণ' : 'Fee-wise Breakdown'}
          </h4>
          {/* Desktop: table like the reference; mobile: stacked rows (no sideways scroll) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/10">
                  <th className="py-1.5 pr-2 font-semibold">{language === 'bn' ? 'ফি-র ধরন' : 'Fee Type'}</th>
                  <th className="py-1.5 pr-2 font-semibold text-right">{language === 'bn' ? 'মোট' : 'Total'}</th>
                  <th className="py-1.5 pr-2 font-semibold text-right">{language === 'bn' ? 'পরিশোধিত' : 'Paid'}</th>
                  <th className="py-1.5 font-semibold text-right">{language === 'bn' ? 'বাকি' : 'Balance'}</th>
                </tr>
              </thead>
              <tbody>
                {feeSummary.rows.map(row => (
                  <tr key={row.key} className="border-b border-slate-50">
                    <td className="py-1.5 pr-2 font-semibold">
                      {row.key === 'tuition'
                        ? (language === 'bn' ? 'মাসিক বেতন (সমাপ্ত মাস)' : 'Tuition (finished months)')
                        : row.key === 'exam'
                          ? (language === 'bn' ? 'পরীক্ষার ফি' : 'Exam Fee')
                          : (language === 'bn' ? 'অন্যান্য আদায়' : 'Other Collections')}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-bold">৳{toBn(row.total.toLocaleString('en-IN'))}</td>
                    <td className="py-1.5 pr-2 text-right font-bold text-emerald-700 dark:text-emerald-400">৳{toBn(row.paid.toLocaleString('en-IN'))}</td>
                    <td className="py-1.5 text-right font-bold text-rose-600 dark:text-rose-400">৳{toBn(row.due.toLocaleString('en-IN'))}</td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200 dark:border-white/10">
                  <td className="py-1.5 pr-2 font-black">{language === 'bn' ? 'মোট' : 'Total'}</td>
                  <td className="py-1.5 pr-2 text-right font-black">৳{toBn(feeSummary.total.toLocaleString('en-IN'))}</td>
                  <td className="py-1.5 pr-2 text-right font-black text-emerald-700 dark:text-emerald-400">৳{toBn(feeSummary.totalPaid.toLocaleString('en-IN'))}</td>
                  <td className="py-1.5 text-right font-black text-rose-600 dark:text-rose-400">৳{toBn(feeSummary.totalBalance.toLocaleString('en-IN'))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="sm:hidden space-y-2">
            {feeSummary.rows.map(row => (
              <div key={row.key} className="rounded-xl border border-slate-100 dark:border-white/10 p-3">
                <div className="font-bold text-xs mb-1.5">
                  {row.key === 'tuition'
                    ? (language === 'bn' ? 'মাসিক বেতন (সমাপ্ত মাস)' : 'Tuition (finished months)')
                    : row.key === 'exam'
                      ? (language === 'bn' ? 'পরীক্ষার ফি' : 'Exam Fee')
                      : (language === 'bn' ? 'অন্যান্য আদায়' : 'Other Collections')}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মোট' : 'Total'}</div><div className="text-xs font-black">৳{toBn(row.total.toLocaleString('en-IN'))}</div></div>
                  <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'পরিশোধিত' : 'Paid'}</div><div className="text-xs font-black text-emerald-700 dark:text-emerald-400">৳{toBn(row.paid.toLocaleString('en-IN'))}</div></div>
                  <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'বাকি' : 'Balance'}</div><div className="text-xs font-black text-rose-600 dark:text-rose-400">৳{toBn(row.due.toLocaleString('en-IN'))}</div></div>
                </div>
              </div>
            ))}
            <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3">
              <div className="font-black text-xs mb-1.5">{language === 'bn' ? 'মোট' : 'Total'}</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মোট' : 'Total'}</div><div className="text-xs font-black">৳{toBn(feeSummary.total.toLocaleString('en-IN'))}</div></div>
                <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'পরিশোধিত' : 'Paid'}</div><div className="text-xs font-black text-emerald-700 dark:text-emerald-400">৳{toBn(feeSummary.totalPaid.toLocaleString('en-IN'))}</div></div>
                <div><div className="text-[10px] text-slate-500 dark:text-slate-400">{language === 'bn' ? 'বাকি' : 'Balance'}</div><div className="text-xs font-black text-rose-600 dark:text-rose-400">৳{toBn(feeSummary.totalBalance.toLocaleString('en-IN'))}</div></div>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
            {language === 'bn'
              ? 'পরীক্ষার ফি-র নিজের সারি আছে — আদায়কৃত ও বাকি দুটোই; পরীক্ষার ফি মাসিক বেতনের বকেয়ায় ধরা হয় না। ভর্তি/সেশন/অন্য ফি-র আলাদা সারি নেই, সেগুলো অন্যান্য আদায় সারিতে থাকে।'
              : 'Exam fees have their own row — paid and pending; exam money never counts toward tuition dues. No separate admission/session rows: those sit in other collections.'}
          </p>
        </div>
      )}
    </div>

  ) : null;

  // P3 — Identity card (plan §4): the hero, lifted into a variable so
  // the staff view can pair it with the fee summary card in a 2-col
  // desktop grid; the portal renders it alone, exactly as before.
  const identityCard = (
    <div className="bg-white dark:bg-[#161c2e] border border-slate-200/80 dark:border-white/10 rounded-3xl p-5 sm:p-6 text-slate-900 dark:text-slate-100 relative overflow-hidden print:hidden">

      {/* Ambient Top Glow */}

      <div className="relative z-10">

        {/* P2 — Student Identity Block */}
        <div className="flex items-start sm:items-center gap-4">
          {/* Avatar Photo */}
          <div className="relative shrink-0">
            {currentStudent.photoUrl ? (
              <img 
                src={currentStudent.photoUrl} 
                alt={currentStudent.name} 
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2" style={{ borderColor: 'var(--color-brand-ring)' }}
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex items-center justify-center font-bold text-2xl sm:text-3xl" style={{ backgroundColor: 'var(--color-brand-light)', borderColor: 'var(--color-brand-ring)', color: 'var(--color-brand)' }}>
                {(currentStudent.name || 'S').charAt(0).toUpperCase()}
              </div>
            )}
            <span className="absolute -bottom-1.5 -right-1.5 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
              {language === 'bn' ? 'নিয়মিত' : 'Active'}
            </span>
          </div>
          {/* Info details — P2: name + status chips + labeled field grid */}
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight break-words">
                {language === 'bn' ? (currentStudent.nameBn || currentStudent.name) : currentStudent.name}
              </h2>
              {language !== 'bn' && showSecondName(currentStudent.name, currentStudent.nameBn) && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">({currentStudent.nameBn})</span>
              )}
            </div>
            {/* Status chips: class / roll / status (+ group when present) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {language === 'bn' ? 'শ্রেণি:' : 'Class:'} <span className="font-bold text-slate-900 dark:text-slate-100">{currentStudent.classLevel || studentClass}</span>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {language === 'bn' ? 'রোল:' : 'Roll:'} <span className="font-bold text-slate-900 dark:text-slate-100">{toBn(getStudentRoll(currentStudent) || '—')}</span>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {language === 'bn' ? 'অবস্থা:' : 'Status:'} <span className="font-bold text-slate-900 dark:text-slate-100">{currentStudent.isFormer || currentStudent.status === 'Former' || currentStudent.status === 'archived'
                    ? (language === 'bn' ? 'প্রাক্তন' : 'Former')
                    : currentStudent.status === 'inactive' || currentStudent.status === 'Inactive'
                      ? (language === 'bn' ? 'নিষ্ক্রিয়' : 'Inactive')
                      : currentStudent.status === 'transferred'
                        ? (language === 'bn' ? 'বদলি' : 'Transferred')
                        : currentStudent.status === 'graduated'
                          ? (language === 'bn' ? 'উত্তীর্ণ' : 'Graduated')
                          : currentStudent.status === 'dropped'
                            ? (language === 'bn' ? 'ঝরে পড়া' : 'Dropped')
                            : (language === 'bn' ? 'সক্রিয়' : 'Active')}</span>
              </span>
              {currentStudent.group && (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'বিভাগ:' : 'Group:'} <span className="font-bold text-slate-900 dark:text-slate-100">{currentStudent.group}</span>
                </span>
              )}
            </div>

            {/* Labeled identity fields — show-when-present; staff-only fields gated on isStaffView (same gating as before). Guardian email is not shown in the hero (name, not email). */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-2">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'আইডি:' : 'ID:'}</p>
                <p className="mt-0.5"><span className="font-mono font-bold text-sm px-2 py-0.5 rounded-md border" style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)', borderColor: 'var(--color-brand-ring)' }}>{currentStudent.studentId || currentStudent.id}</span></p>
              </div>
              {currentStudent.fatherName && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'পিতা:' : 'Father:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{language === 'bn' ? (currentStudent.fatherNameBn || currentStudent.fatherName) : currentStudent.fatherName}</p>
                </div>
              )}
              {isStaffView && currentStudent.motherName?.trim() && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মাতা:' : 'Mother:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{language === 'bn' ? (currentStudent.motherNameBn || currentStudent.motherName) : currentStudent.motherName}</p>
                </div>
              )}
              {isStaffView && currentStudent.dateOfBirth?.trim() && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'জন্ম তারিখ:' : 'DOB:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{language === 'bn' ? toBn(currentStudent.dateOfBirth) : currentStudent.dateOfBirth}</p>
                </div>
              )}
              {currentStudent.guardianPhone && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'ফোন:' : 'Phone:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words flex items-center gap-1"><Phone size={12} className="text-slate-500 dark:text-slate-400 shrink-0" /><span>{toBn(currentStudent.guardianPhone)}</span></p>
                </div>
              )}
              {isStaffView && currentStudent.guardianName?.trim() && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'অভিভাবক:' : 'Guardian:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{currentStudent.guardianName}</p>
                </div>
              )}
              {currentStudent.admissionDate && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'ভর্তি:' : 'Admitted:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{language === 'bn' ? toBn(currentStudent.admissionDate) : currentStudent.admissionDate}</p>
                </div>
              )}
              {currentStudent.bloodGroup && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'রক্তের গ্রুপ:' : 'Blood Group:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-rose-600 dark:text-rose-400 break-words flex items-center gap-1"><Droplet size={12} className="shrink-0" /><span>{currentStudent.bloodGroup}</span></p>
                </div>
              )}
              {isStaffView && currentStudent.gender && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'লিঙ্গ:' : 'Gender:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{language === 'bn'
                      ? (currentStudent.gender === 'male' ? 'পুরুষ' : currentStudent.gender === 'female' ? 'মহিলা' : currentStudent.gender === 'other' ? 'অন্যান্য' : currentStudent.gender)
                      : (currentStudent.gender === 'male' ? 'Male' : currentStudent.gender === 'female' ? 'Female' : currentStudent.gender === 'other' ? 'Other' : currentStudent.gender)}</p>
                </div>
              )}
              {isStaffView && currentStudent.address?.trim() && (
                <div className="sm:col-span-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'ঠিকানা:' : 'Address:'}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">{currentStudent.address}</p>
                </div>
              )}
            </div>
          </div>
        </div>

      </div>

    </div>
  );

  // ==========================================
  // V2 — এক নজরে strip (staff view only): আসল ডেটা শুধু।
  // V3 — ৪ stat: বকেয়া মাস · শেষ পরীক্ষার GPA · হাজিরার হার (আসল,
  // overallAttendance — alert strip-এর সংজ্ঞাই) · আসন্ন পরীক্ষা।
  // মোবাইলে ২×২ grid, ডেস্কটপে ৪-কলাম (ফাঁকা স্লট নয়)।
  // GPA শুধু ওই পরীক্ষার যেটায় আসলেই মার্ক দেওয়া হয়েছে (নইলে
  // 0/F দেখাত — G2-র ফাঁদ); মার্ক না থাকলে সৎ "মার্ক এখনো দেওয়া হয়নি"।
  // ==========================================
  const lastMarkedExam = [...examProgressionHistory].reverse().find(h =>
    marks.some(m => m.studentId === currentStudent.id && m.examId === h.examId)
  );
  const nextExam = upcomingSchedules.find(s => s.status === 'UPCOMING' || s.status === 'TODAY');
  const atAGlanceStrip = isStaffView ? (
    <div className="print:hidden">
      <div className="flex items-center gap-2 px-1 mb-2">
        <Eye size={18} className="text-[var(--color-brand)]" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'এক নজরে' : 'At a Glance'}</h3>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {/* বকেয়া মাস */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#161c2e] p-3 text-center flex flex-col items-center justify-center min-h-[84px]">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'বকেয়া মাস' : 'Due Months'}</div>
          <div className={`text-2xl font-black ${feeAging && feeAging.totalAged > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {feeAging ? toBn(feeAging.byMonth.length) : '—'}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {feeAging
              ? (feeAging.totalAged > 0
                ? (language === 'bn' ? `মোট ৳${toBn(feeAging.totalAged.toLocaleString('en-IN'))}` : `Total ৳${feeAging.totalAged.toLocaleString('en-IN')}`)
                : (language === 'bn' ? 'কোনো বকেয়া নেই' : 'No dues'))
              : (language === 'bn' ? 'ফি কাঠামো নির্ধারিত হয়নি' : 'No fee structure')}
          </div>
        </div>
        {/* শেষ পরীক্ষার GPA */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#161c2e] p-3 text-center flex flex-col items-center justify-center min-h-[84px]">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'শেষ পরীক্ষার GPA' : 'Latest Exam GPA'}</div>
          <div className={`text-2xl font-black ${lastMarkedExam?.isFail ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--color-brand)] dark:text-teal-300'}`}>
            {lastMarkedExam ? toBn(lastMarkedExam.gpa) : '—'}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 break-words">
            {lastMarkedExam
              ? `${lastMarkedExam.examName} · ${language === 'bn' ? 'গ্রেড' : 'Grade'} ${lastMarkedExam.grade}`
              : (exams.length === 0
                ? (language === 'bn' ? 'এখনো কোনো পরীক্ষা নির্ধারিত নেই' : 'No exam scheduled yet')
                : (language === 'bn' ? 'মার্ক এখনো দেওয়া হয়নি' : 'Marks not given yet'))}
          </div>
        </div>
        {/* হাজিরার হার (আসল) — V3: overallAttendance, alert strip-এর সংজ্ঞাই, তাই হার মিলবে */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#161c2e] p-3 text-center flex flex-col items-center justify-center min-h-[84px]">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'হাজিরার হার' : 'Attendance Rate'}</div>
          <div className={`text-2xl font-black ${overallAttendance.rate !== null && overallAttendance.rate < 60 ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--color-brand)] dark:text-teal-300'}`}>
            {overallAttendance.rate !== null ? `${toBn(overallAttendance.rate)}%` : '—'}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {overallAttendance.total > 0
              ? (language === 'bn' ? `রেকর্ডকৃত ${toBn(overallAttendance.total)} দিনে` : `Over ${overallAttendance.total} recorded days`)
              : (language === 'bn' ? 'এখনো নথিভুক্ত হয়নি' : 'Not recorded yet')}
          </div>
        </div>
        {/* আসন্ন পরীক্ষা */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#161c2e] p-3 text-center flex flex-col items-center justify-center min-h-[84px]">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{language === 'bn' ? 'আসন্ন পরীক্ষা' : 'Next Exam'}</div>
          <div className="text-lg font-black text-slate-900 dark:text-slate-100 break-words leading-snug">
            {nextExam ? (language === 'bn' ? (nextExam.examNameBn || nextExam.examName) : nextExam.examName) : '—'}
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {nextExam
              ? (nextExam.status === 'TODAY'
                ? (language === 'bn' ? `আজ · ${toBn(nextExam.examDate)}` : `Today · ${nextExam.examDate}`)
                : (language === 'bn' ? `${toBn(nextExam.examDate)} · ${toBn(nextExam.daysLeft)} দিন বাকি` : `${nextExam.examDate} · in ${nextExam.daysLeft} days`))
              : (language === 'bn' ? 'কোনো আসন্ন পরীক্ষা নেই' : 'No upcoming exam')}
          </div>
        </div>
      </div>
    </div>
  ) : null;

  // V2 — Section nav (staff view only): anchor chip — চাপলে ওই সেকশনে
  // scroll (section-গুলোতে scroll-mt-24 আছে, sticky selector bar-এর নিচে থামে)
  const sectionNavItems = [
    { id: 'profile-section-fees', icon: Banknote, labelBn: 'ফি', labelEn: 'Fees' },
    { id: 'profile-section-marks', icon: Award, labelBn: 'নম্বর', labelEn: 'Marks' },
    { id: 'profile-section-attendance', icon: CalendarCheck, labelBn: 'হাজিরা', labelEn: 'Attendance' },
    { id: 'profile-section-schedule', icon: Clock, labelBn: 'রুটিন', labelEn: 'Routine' },
    { id: 'profile-section-id_card', icon: QrCode, labelBn: 'আইডি কার্ড', labelEn: 'ID Card' },
  ];
  const sectionNav = isStaffView ? (
    <div className="flex flex-wrap gap-2 print:hidden">
      {sectionNavItems.map(item => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="flex items-center gap-1.5 rounded-full border border-[var(--color-brand-ring)] bg-[var(--color-brand-light)] dark:bg-teal-500/15 px-3.5 py-2 text-xs font-semibold text-[var(--color-brand)] dark:text-teal-300 transition cursor-pointer"
          >
            <Icon size={14} />
            <span>{language === 'bn' ? item.labelBn : item.labelEn}</span>
          </button>
        );
      })}
    </div>
  ) : null;

  return (
    <div className={`space-y-6 pb-12 ${language === 'bn' ? 'font-bangla' : ''}`}>
      
      {/* 0. NOTICE BOARD MARQUEE & URGENT ALERT BANNER */}
      <NoticeBoardAlertBanner />

      {/* V1 — STUDENT SELECTOR BAR (staff view only, sticky; print:hidden) */}
      {selectorBar}

      {/* P2 — QUICK ACTION CHIPS (plan §4/§5): hero buttons moved up; only real destinations */}
      {quickActions.length > 0 && (
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 print:hidden">
          {quickActions.map((action, idx) => {
            const Icon = action.icon;
            const oddLast = quickActions.length % 2 === 1 && idx === quickActions.length - 1;
            const cls = `flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${quickActionToneClass(action.tone)}${oddLast ? ' col-span-2 sm:col-span-1' : ''}`;
            const label = language === 'bn' ? action.labelBn : action.labelEn;
            const iconCls = action.tone === 'brand' ? 'text-[var(--color-brand)]' : undefined;
            return action.href ? (
              <a key={action.key} href={action.href} target="_blank" rel="noreferrer" className={cls}>
                <Icon size={14} className={iconCls} />
                <span>{label}</span>
              </a>
            ) : (
              <button key={action.key} type="button" onClick={action.onClick} className={cls} title={action.key === 'logout' ? (language === 'bn' ? 'অন্য আইডি দিয়ে প্রবেশ করুন' : 'Switch Student') : undefined}>
                <Icon size={14} className={iconCls} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 1. STUDENT PROFILE HEADER CARD — P3 (plan §4): staff view pairs
          the identity card with the fee summary card in a 2-col desktop
          grid; mobile stacks identity → fee summary. Portal renders the
          identity card alone, exactly as before. When there is no fee
          summary (null) the grid is skipped — never an empty slot. */}
      {isStaffView && feeSummaryCard ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {identityCard}
          {feeSummaryCard}
        </div>
      ) : identityCard}
      {/* 1.5. STAFF-ONLY ALERT STRIP (real figures only; never on the portal) */}
      {isStaffView && profileAlerts.length > 0 && (
        <div className="space-y-2 print:hidden">
          {profileAlerts.map((alert, idx) => (
            <div
              key={`${alert.kind}-${idx}`}
              className={`flex items-start gap-2.5 rounded-2xl border p-3.5 ${
                alert.kind === 'dues'
                  ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                  : alert.kind === 'absent'
                    ? 'bg-violet-50 dark:bg-violet-500/15 border-violet-200 dark:border-violet-500/30 text-violet-800 dark:text-violet-300'
                    : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
              }`}
            >
              <span className="shrink-0 mt-0.5">
                {alert.kind === 'dues' ? (
                  <AlertTriangle size={16} className="text-rose-600 dark:text-rose-400" />
                ) : alert.kind === 'absent' ? (
                  <AlertCircle size={16} className="text-violet-600 dark:text-violet-400" />
                ) : (
                  <TrendingUp size={16} className="text-amber-600 dark:text-amber-400" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-black">{alert.title}</p>
                <p className="text-xs font-medium opacity-80">{alert.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* V2 — এক নজরে strip + section nav (staff view only; portal-এ null) */}
      {atAGlanceStrip}
      {sectionNav}

      {/* 2. TAB NAVIGATION BAR (portal/guardian only — staff view stacks all sections, no tabs) */}
      {!isStaffView && (
      <div className="flex items-center justify-between border-b border-slate-200 bg-white p-1.5 rounded-2xl print:hidden gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none w-full sm:w-auto">
          
          {/* TAB 1: ATTENDANCE */}
          <button
            onClick={() => setActiveTab('attendance')}
            className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'attendance'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <CalendarCheck size={16} />
            <span className="hidden sm:inline">{language === 'bn' ? 'হাজিরা খতিয়ান (Attendance)' : 'Attendance History'}</span>
            <span className="sm:hidden">{language === 'bn' ? 'হাজিরা' : 'Attendance'}</span>
          </button>

          {/* TAB 2: MARKS & RESULTS */}
          <button
            onClick={() => setActiveTab('marks')}
            className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'marks'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Award size={16} />
            <span className="hidden sm:inline">{language === 'bn' ? 'পরীক্ষার নম্বর ও রেজাল্ট (Marks)' : 'Marks & Results'}</span>
            <span className="sm:hidden">{language === 'bn' ? 'রেজাল্ট' : 'Results'}</span>
          </button>

          {/* TAB 3: UPCOMING EXAM SCHEDULE */}
          <button
            onClick={() => setActiveTab('schedule')}
            className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'schedule'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Clock size={16} />
            <span className="hidden sm:inline">{language === 'bn' ? 'পরীক্ষার রুটিন ও সিডিউল' : 'Exam Schedules'}</span>
            <span className="sm:hidden">{language === 'bn' ? 'রুটিন' : 'Routine'}</span>
            {visibleSchedules.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                activeTab === 'schedule' ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300' : 'bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
              }`}>
                {toBn(visibleSchedules.length)}
              </span>
            )}
          </button>

          {/* TAB 4: DIGITAL ID CARD */}
          <button
            onClick={() => setActiveTab('id_card')}
            className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
              activeTab === 'id_card'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <QrCode size={16} />
            <span className="hidden sm:inline">{language === 'bn' ? 'ডিজিটাল আইডি কার্ড' : 'Student ID Card'}</span>
            <span className="sm:hidden">{language === 'bn' ? 'আইডি কার্ড' : 'ID Card'}</span>
          </button>

          {/* TAB 5: FEES & DUES (staff-only; never rendered on the portal) */}
          {isStaffView && (
            <button
              onClick={() => setActiveTab('fees')}
              className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shrink-0 ${
                activeTab === 'fees'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Banknote size={16} />
              <span className="hidden sm:inline">{language === 'bn' ? 'ফি ও বকেয়া' : 'Fees & Dues'}</span>
              <span className="sm:hidden">{language === 'bn' ? 'ফি' : 'Fees'}</span>
            </button>
          )}

        </div>

        {/* Quick Language Toggle */}
        <button
          onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-white/5 transition cursor-pointer shrink-0"
        >
          {language === 'bn' ? 'English' : 'বাংলা'}
        </button>
      </div>
      )}

      {/* STAFF: ONE SCROLLABLE PAGE — the five tab bodies are stacked here
          (V2: fees -> marks -> attendance -> schedule + ID card side by
          side), then the timeline below. No tab bar in staff view.
          PORTAL/GUARDIAN: the tab bar above and the active tab body below,
          exactly as before. */}
      {isStaffView ? (
        <div className="space-y-6">
          <section id="profile-section-fees" className="space-y-4 scroll-mt-24">
            <div className="flex items-center gap-2 px-1">
              <Banknote size={18} className="text-[var(--color-brand)]" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'ফি ও বকেয়া' : 'Fees & Dues'}</h3>
            </div>
            {feesSection}
          </section>
          <section id="profile-section-marks" className="space-y-4 scroll-mt-24">
            <div className="flex items-center gap-2 px-1">
              <Award size={18} className="text-[var(--color-brand)]" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'পরীক্ষার নম্বর ও রেজাল্ট' : 'Marks & Results'}</h3>
            </div>
            {marksSection}
          </section>
          <section id="profile-section-attendance" className="space-y-4 scroll-mt-24">
            <div className="flex items-center gap-2 px-1">
              <CalendarCheck size={18} className="text-[var(--color-brand)]" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'হাজিরা খতিয়ান' : 'Attendance History'}</h3>
            </div>
            {attendanceSection}
          </section>
          {/* V2 — schedule + ID card পাশাপাশি (ডেস্কটপ ২-কলাম, মোবাইল stacked) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section id="profile-section-schedule" className="space-y-4 scroll-mt-24">
              <div className="flex items-center gap-2 px-1">
                <Clock size={18} className="text-[var(--color-brand)]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'পরীক্ষার রুটিন ও সিডিউল' : 'Exam Schedules'}</h3>
              </div>
              {scheduleSection}
            </section>
            <section id="profile-section-id_card" className="space-y-4 scroll-mt-24">
              <div className="flex items-center gap-2 px-1">
                <QrCode size={18} className="text-[var(--color-brand)]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{language === 'bn' ? 'ডিজিটাল আইডি কার্ড' : 'Student ID Card'}</h3>
              </div>
              {idCardSection}
            </section>
          </div>
        </div>
      ) : (
        <>
          {activeTab === 'attendance' && attendanceSection}
          {activeTab === 'marks' && marksSection}
          {activeTab === 'schedule' && scheduleSection}
          {activeTab === 'id_card' && idCardSection}
        </>
      )}

      {/* STAFF-ONLY RECENT ACTIVITY (existing data only) */}
      {isStaffView && timelineItems.length === 0 && (
        <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
          <div className="flex items-center gap-2 mb-3">
            <History size={18} className="text-[var(--color-brand)]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {language === 'bn' ? 'সাম্প্রতিক কার্যক্রম' : 'Recent Activity'}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'কোনো সাম্প্রতিক কার্যক্রম নেই।' : 'No recent activity yet.'}
          </p>
        </div>
      )}
      {isStaffView && timelineItems.length > 0 && (
        <div className="bg-white dark:bg-[#161c2e] rounded-2xl border border-slate-200/80 p-5">
          <div className="flex items-center gap-2 mb-3">
            <History size={18} className="text-[var(--color-brand)]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {language === 'bn' ? 'সাম্প্রতিক কার্যক্রম' : 'Recent Activity'}
            </h3>
          </div>
          <div className="text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
            {/* V2 — timeline compact: সর্বোচ্চ ৫টা */}
            {timelineItems.slice(0, 5).map((item, idx) => (
              <div key={`${item.date}-${idx}`} className="flex justify-between gap-2 border-b border-slate-50 pb-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-brand)] shrink-0 mt-1.5" />
                <span className="font-semibold flex-1">{item.label}</span>
                <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">{item.date ? toBn(item.date) : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* 4. CLEAN PRINT VIEW (OFF-SCREEN / FOR BROWSER PRINT) */}
      {/* ==================================================== */}
      <div className="hidden print:block text-black bg-white p-6 font-sans">
        
        {/* Print Header */}
        <div className="text-center pb-4 border-b-2 border-black space-y-1">
          <h2 className="text-xl font-bold uppercase">{schoolProfile.nameBn || schoolProfile.name}</h2>
          <p className="text-xs">{schoolProfile.addressBn || schoolProfile.address}</p>
          <p className="text-xs font-semibold">
            {language === 'bn' ? 'শিক্ষার্থী একাডেমিক ও উপস্থিতি প্রতিবেদন' : 'Student Academic & Attendance Transcript'}
          </p>
        </div>

        {/* Student Bio */}
        <div className="grid grid-cols-2 gap-2 text-xs my-4 p-3 border border-gray-300 rounded">
          <div><strong>{language === 'bn' ? 'নাম:' : 'Name:'}</strong> {currentStudent.name}{showSecondName(currentStudent.name, currentStudent.nameBn) ? ` (${currentStudent.nameBn})` : ''}</div>
          <div><strong>{language === 'bn' ? 'স্টুডেন্ট আইডি:' : 'Student ID:'}</strong> {currentStudent.studentId || currentStudent.id}</div>
          <div><strong>{language === 'bn' ? 'শ্রেণি:' : 'Class:'}</strong> {currentStudent.classLevel || studentClass}</div>
          <div><strong>{language === 'bn' ? 'রোল:' : 'Roll:'}</strong> {getStudentRoll(currentStudent) || '—'}</div>
          <div><strong>{language === 'bn' ? 'হাজিরার হার:' : 'Attendance:'}</strong> {monthlyAttendanceData.summary.rate}%</div>
          <div><strong>{language === 'bn' ? 'শিক্ষাবর্ষ:' : 'Academic Year:'}</strong> {schoolProfile.academicYear || '2026'}</div>
        </div>

        {/* Marks Summary if available */}
        {examResultsData && examResultsData.hasAnyMark && (
          <div className="space-y-2 mt-4">
            <h4 className="font-bold text-xs border-b pb-1">
              {language === 'bn' ? 'পরীক্ষার ফলাফল:' : 'Exam Result:'} {activeExam?.name}
            </h4>
            <table className="w-full text-xs border-collapse border border-gray-400">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-400 p-1.5 text-left">Subject</th>
                  <th className="border border-gray-400 p-1.5 text-center">Full</th>
                  <th className="border border-gray-400 p-1.5 text-center">Pass</th>
                  <th className="border border-gray-400 p-1.5 text-center">Obtained</th>
                  <th className="border border-gray-400 p-1.5 text-center">Grade</th>
                  <th className="border border-gray-400 p-1.5 text-center">GPA</th>
                </tr>
              </thead>
              <tbody>
                {examResultsData.subjectsBreakdown.map(sb => (
                  <tr key={sb.subject.id}>
                    <td className="border border-gray-400 p-1.5">{sb.subject.name}</td>
                    <td className="border border-gray-400 p-1.5 text-center">{sb.fullMarks}</td>
                    <td className="border border-gray-400 p-1.5 text-center">{sb.passMarks}</td>
                    <td className="border border-gray-400 p-1.5 text-center font-bold">{sb.obtained}</td>
                    <td className="border border-gray-400 p-1.5 text-center font-bold">{sb.grade}</td>
                    <td className="border border-gray-400 p-1.5 text-center font-bold">{sb.gpa.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-gray-100 font-bold">
                  <td className="border border-gray-400 p-1.5">Total & GPA</td>
                  <td className="border border-gray-400 p-1.5 text-center">{examResultsData.totalFullMarks}</td>
                  <td className="border border-gray-400 p-1.5"></td>
                  <td className="border border-gray-400 p-1.5 text-center">{examResultsData.totalObtained}</td>
                  <td className="border border-gray-400 p-1.5 text-center">{examResultsData.letterGrade}</td>
                  <td className="border border-gray-400 p-1.5 text-center">{examResultsData.gpa}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Routine Summary */}
        {visibleSchedules.length > 0 && (
          <div className="space-y-2 mt-6">
            <h4 className="font-bold text-xs border-b pb-1">
              {language === 'bn' ? 'আসন্ন পরীক্ষার রুটিন:' : 'Upcoming Exam Routine:'}
            </h4>
            <table className="w-full text-xs border-collapse border border-gray-400">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-400 p-1.5 text-left">Date</th>
                  <th className="border border-gray-400 p-1.5 text-left">Subject</th>
                  <th className="border border-gray-400 p-1.5 text-left">Time</th>
                  <th className="border border-gray-400 p-1.5 text-left">Hall</th>
                </tr>
              </thead>
              <tbody>
                {visibleSchedules.slice(0, 10).map((sc, i) => (
                  <tr key={i}>
                    <td className="border border-gray-400 p-1.5">{sc.examDate}</td>
                    <td className="border border-gray-400 p-1.5 font-bold">{sc.subjectName}</td>
                    <td className="border border-gray-400 p-1.5">{sc.startTime} ({sc.durationMinutes}m)</td>
                    <td className="border border-gray-400 p-1.5">{sc.roomOrHall}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Signature Line */}
        <div className="mt-12 flex justify-between text-xs pt-8">
          <div className="border-t border-gray-400 pt-1 text-center w-36">
            {language === 'bn' ? 'অভিভাবকের স্বাক্ষর' : 'Guardian Signature'}
          </div>
          <div className="border-t border-gray-400 pt-1 text-center w-36">
            {language === 'bn' ? 'শ্রেণি শিক্ষকের স্বাক্ষর' : 'Class Teacher Signature'}
          </div>
          <div className="border-t border-gray-400 pt-1 text-center w-36">
            {language === 'bn' ? 'অধ্যক্ষ / সুপারিনটেনডেন্ট' : 'Head of Institution'}
          </div>
        </div>

      </div>

    </div>
  );
};
