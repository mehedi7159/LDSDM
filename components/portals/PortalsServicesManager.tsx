import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { calculateTotalDues, localMonthStr, academicYearFallbackStartMonth } from '../../services/studentDuesService';
import { getStudentPin } from '../../services/guardianPin';
import { autoGenderForForm } from '../../services/studentGender';
import { 
  Users, 
  Globe, 
  QrCode, 
  MessageSquare, 
  Send, 
  FileText, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Phone, 
  Search, 
  Filter, 
  Printer, 
  Award, 
  UserPlus, 
  GraduationCap,
  Layers, 
  Check, 
  X, 
  Home, 
  HeartHandshake, 
  Wallet, 
  Building2, 
  Calendar, 
  ArrowRight, 
  Smartphone, 
  ShieldCheck, 
  RefreshCw, 
  ExternalLink,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Settings,
  Sliders,
  DollarSign,
  UserCheck,
  Trash2
} from 'lucide-react';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { 
  calculateTotalGPA, 
  calculateGrade, 
  formatNumber, 
  formatSafeDate, 
  formatSafeDateTime, 
  toBengali,
  shortenSubjectName,
  getStudentRoll
} from '../../services/utils';
import { dispatchSmsViaGateway, SmsGatewayConfig } from '../../services/smsNotificationService';
import {
  getAdmissionApplications,
  saveAdmissionApplications,
  subscribeAdmissionApplications,
  toOnlineApplication,
  fromOnlineApplication,
  deleteAdmissionApplication,
  OnlineAdmissionApplication
} from '../../services/admissionApplicationsService';
import { ResultVerificationQR } from '../ResultVerificationQR';
import { VerifiedResultModal } from '../VerifiedResultModal';
import { Student } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export type PortalSubTab = 
  | 'guardian_portal'
  | 'online_admissions'
  | 'web_results'
  | 'sms_gateway'
  | 'boarding_mess'
  | 'islamic_welfare';

interface PortalsServicesManagerProps {
  initialSubTab?: PortalSubTab;
  onNavigateTab?: (tab: string) => void;
  // 5 Dec 2026 (audit fix, Problem 2): opens the Add Student form
  // pre-filled from an approved application (same handler the office
  // screen uses). App.tsx provides it; without it the admit button
  // navigates to the applications tab instead.
  onAdmitApplication?: (app: AdmissionApplication) => void;
}

// Online Admission Application Model — this screen now shares ONE canonical
// store with the office Admission Application Manager
// (services/admissionApplicationsService.ts); the local shape is unchanged.
type AdmissionApplication = OnlineAdmissionApplication;

// Boarding Mess Record
interface BoardingStudentConfig {
  studentId: string;
  roomNo: string;
  bedNo: string;
  messStatus: 'active' | 'on_leave' | 'suspended';
  breakfast: boolean;
  lunch: boolean;
  dinner: boolean;
}

// Welfare Beneficiary
interface WelfareBeneficiary {
  id: string;
  studentId: string;
  category: 'orphan' | 'needy' | 'hifz_stipend' | 'kitab_grant';
  sponsorName?: string;
  monthlyStipend: number;
  approvedDate: string;
  notes?: string;
}

// NOTE: admissions no longer live under a portals-only key — the canonical
// store is services/admissionApplicationsService.ts (shared with the office
// Admission Application Manager). The old 'mms_online_admissions_v1' key is
// absorbed into it on load by the service's migration.
const STORAGE_BOARDING_KEY = 'mms_boarding_configs_v1';
const STORAGE_WELFARE_KEY = 'mms_welfare_beneficiaries_v1';
const STORAGE_SMS_LOGS_KEY = 'mms_sms_dispatch_logs_v1';

export const PortalsServicesManager: React.FC<PortalsServicesManagerProps> = ({
  initialSubTab = 'guardian_portal',
  onNavigateTab,
  onAdmitApplication
}) => {
  const { 
    students = [], 
    classes = [], 
    exams = [], 
    marks = [], 
    subjects = [], 
    transactions = [], 
    feeStructures = [], 
    feeTypes = [],
    academicYears = [],
    schoolProfile, 
    language, 
    addTransaction
  } = useApp();

  const isBn = language === 'bn';
  const { showError } = useTheme();

  // Active sub-tab state
  const [activeSubTab, setActiveSubTab] = useState<PortalSubTab>(initialSubTab);

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // ----------------------------------------------------
  // SUB-TAB 1: GUARDIAN PORTAL STATE
  // ----------------------------------------------------
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [guardianClassFilter, setGuardianClassFilter] = useState<string>('all');
  const [guardianSearchQuery, setGuardianSearchQuery] = useState<string>('');
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || '');

  const filteredStudentsForGuardian = useMemo(() => {
    return students.filter(s => {
      const matchClass = guardianClassFilter === 'all' || s.classLevel === guardianClassFilter;
      const q = guardianSearchQuery.trim().toLowerCase();
      const matchQuery = !q || 
        (s.name || '').toLowerCase().includes(q) ||
        (s.nameBn || '').toLowerCase().includes(q) ||
        getStudentRoll(s).toLowerCase().includes(q) ||
        (s.studentId || '').toLowerCase().includes(q) ||
        (s.guardianPhone || '').includes(q);
      return matchClass && matchQuery;
    });
  }, [students, guardianClassFilter, guardianSearchQuery]);

  const activeStudent = useMemo(() => {
    return students.find(s => s.id === selectedStudentId) || filteredStudentsForGuardian[0] || students[0] || null;
  }, [students, selectedStudentId, filteredStudentsForGuardian]);

  // Exam Result calculation for active student
  const activeExam = useMemo(() => {
    return exams.find(e => e.id === selectedExamId) || exams[0] || null;
  }, [exams, selectedExamId]);

  const studentResultSummary = useMemo(() => {
    if (!activeStudent || !activeExam) return null;
    const studentMarks = marks.filter(m => m.studentId === activeStudent.id && m.examId === activeExam.id);
    const relevantSubjects = subjects.filter(s => !s.classLevel || s.classLevel === activeStudent.classLevel);
    
    let totalObtained = 0;
    let totalFull = 0;
    let failCount = 0;

    relevantSubjects.forEach(sub => {
      const m = studentMarks.find(mark => mark.subjectId === sub.id);
      const obt = m ? (m.obtained || 0) : 0;
      const full = sub.fullMarks || 100;
      const pass = sub.passMarks || 33;
      totalObtained += obt;
      totalFull += full;
      if (obt < pass) failCount++;
    });

    const gpaData = calculateTotalGPA(
      relevantSubjects, 
      studentMarks, 
      activeStudent.id, 
      activeExam.id, 
      activeStudent.group, 
      exams
    );
    return {
      totalObtained,
      totalFull,
      gpa: gpaData.gpa,
      grade: gpaData.grade,
      isPassed: failCount === 0 && gpaData.gpa > 0,
      failCount,
      subjectCount: relevantSubjects.length
    };
  }, [activeStudent, activeExam, marks, subjects]);

  // Student financial calculation — the ONE shared dues total
  // (calculateTotalDues: finished months only — a month's fee becomes
  // due only after that month ends). The old math
  // invented a yearly bill ((500 fallback for tuition) + boarding) x 10 minus
  // ALL lifetime payments and labelled it "চলতি বকেয়া" — that is the
  // ৳5,000 figure the 21 Nov 2026 audit saw for a student whose shared
  // total is ৳15,000. totalPaid stays lifetime income ("মোট পরিশোধ").
  const studentFinancials = useMemo(() => {
    if (!activeStudent) return { totalPaid: 0, pendingDues: 0, dueMonthCount: 0 };
    const month = localMonthStr();
    const summary = calculateTotalDues(
      [activeStudent], feeStructures, transactions, month, feeTypes,
      academicYearFallbackStartMonth(academicYears, month));
    const studentTx = transactions.filter(t => t.studentId === activeStudent.id && t.type === 'INCOME');
    const totalPaid = studentTx.reduce((sum, t) => sum + (t.amount || 0), 0);
    return {
      totalPaid,
      pendingDues: summary.totalDue,
      dueMonthCount: summary.entries[0]?.dueMonthCount ?? 0,
    };
  }, [activeStudent, feeStructures, transactions, feeTypes, academicYears]);

  // ----------------------------------------------------
  // SUB-TAB 2: ONLINE ADMISSIONS TRACKER STATE
  // ----------------------------------------------------
  const [admissions, setAdmissions] = useState<AdmissionApplication[]>(() =>
    getAdmissionApplications().filter(r => r.status !== 'deleted').map(toOnlineApplication)
  );

  const saveAdmissions = (list: AdmissionApplication[]) => {
    setAdmissions(list);
    saveAdmissionApplications(list.map(fromOnlineApplication));
  };

  // Pick up applications entered/updated from the office Admission
  // Application Manager (same canonical store).
  useEffect(() => {
    return subscribeAdmissionApplications(() => {
      setAdmissions(getAdmissionApplications().filter(r => r.status !== 'deleted').map(toOnlineApplication));
    });
  }, []);

  const [admissionFilterStatus, setAdmissionFilterStatus] = useState<string>('all');
  const [admissionFilterClass, setAdmissionFilterClass] = useState<string>('all');
  const [admissionSearch, setAdmissionSearch] = useState<string>('');
  const [isAddAdmissionModalOpen, setIsAddAdmissionModalOpen] = useState(false);
  // 5 Dec 2026 (audit fix, Problems 2+3): the admit confirmation
  // (prefill, approved only) and the delete confirmation.
  const [confirmAdmitApp, setConfirmAdmitApp] = useState<AdmissionApplication | null>(null);
  const [confirmDeleteApp, setConfirmDeleteApp] = useState<AdmissionApplication | null>(null);
  const [newAdmissionGenderTouched, setNewAdmissionGenderTouched] = useState(false);
  const [newAdmissionForm, setNewAdmissionForm] = useState<Partial<AdmissionApplication>>({
    gender: '' as any,
    isResidential: false,
    desiredClass: classes[0]?.name || ''
  });

  const filteredAdmissions = useMemo(() => {
    return admissions.filter(item => {
      const matchStatus = admissionFilterStatus === 'all' || item.status === admissionFilterStatus;
      const matchClass = admissionFilterClass === 'all' || item.desiredClass === admissionFilterClass;
      const q = admissionSearch.trim().toLowerCase();
      const matchSearch = !q ||
        item.applicantName.toLowerCase().includes(q) ||
        (item.applicantNameBn || '').toLowerCase().includes(q) ||
        item.fatherName.toLowerCase().includes(q) ||
        item.phone.includes(q);
      return matchStatus && matchClass && matchSearch;
    });
  }, [admissions, admissionFilterStatus, admissionFilterClass, admissionSearch]);

  // ----------------------------------------------------
  // SUB-TAB 3: PUBLIC RESULTS & QR GATEWAY STATE
  // ----------------------------------------------------
  const [qrQueryRoll, setQrQueryRoll] = useState('');
  const [qrQueryClass, setQrQueryClass] = useState(classes[0]?.name || '');
  const [qrQueryExamId, setQrQueryExamId] = useState(exams[0]?.id || '');
  const [searchedStudent, setSearchedStudent] = useState<Student | null>(null);
  const [hasSearchedQr, setHasSearchedQr] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);

  const handleSearchPublicResult = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSearchedQr(true);
    const q = qrQueryRoll.trim().toLowerCase();
    if (!q) {
      setSearchedStudent(null);
      return;
    }

    const found = students.find(s => {
      const matchClass = !qrQueryClass || qrQueryClass === 'all' || s.classLevel === qrQueryClass;
      const matchRoll = getStudentRoll(s) === q;
      const matchId = (s.studentId && s.studentId.toLowerCase() === q) || s.id.toLowerCase() === q;
      return matchClass && (matchRoll || matchId);
    }) || students.find(s => (s.studentId && s.studentId.toLowerCase() === q) || getStudentRoll(s) === q);

    setSearchedStudent(found || null);
  };

  // ----------------------------------------------------
  // SUB-TAB 4: SMS ALERTS & GATEWAY STATE
  // ----------------------------------------------------
  const [smsTarget, setSmsTarget] = useState<'all' | 'class' | 'absentees' | 'defaulters'>('class');
  const [smsTargetClass, setSmsTargetClass] = useState(classes[0]?.name || '');
  const [smsTemplateType, setSmsTemplateType] = useState<'custom' | 'result' | 'absent' | 'fee_due'>('result');
  const [smsText, setSmsText] = useState(
    'সম্মানিত অভিভাবক, আপনার সন্তান {STUDENT_NAME} (রোল: {ROLL})-এর {EXAM_NAME} পরীক্ষার ফলাফল প্রকাশিত হয়েছে। জিপিএ: {GPA} ({GRADE})। - {MADRASAH_NAME}'
  );
  const [smsProvider, setSmsProvider] = useState<'greenweb' | 'bulksmsbd' | 'ssl' | 'alpha' | 'device_intent'>('greenweb');
  const [smsSenderId, setSmsSenderId] = useState(schoolProfile.nameBn?.slice(0, 11) || 'MADRASAH');
  const [smsApiKey, setSmsApiKey] = useState('');
  const [smsLogs, setSmsLogs] = useState<Array<{ id: string; time: string; recipient: string; phone: string; message: string; status: string }>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SMS_LOGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(l => !l?.id?.startsWith('sms-log-'));
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [smsSuccessMsg, setSmsSuccessMsg] = useState('');
  const [smsErrorMsg, setSmsErrorMsg] = useState('');

  // Character calculation
  const smsCharCount = smsText.length;
  const isBanglaUnicode = /[\u0980-\u09FF]/.test(smsText);
  const smsMaxPerPart = isBanglaUnicode ? 70 : 160;
  const smsPartCount = Math.ceil(smsCharCount / smsMaxPerPart) || 1;

  const handleInsertTag = (tag: string) => {
    setSmsText(prev => prev + tag);
  };

  const handleSendBroadcastSms = async () => {
    let targetList = students;
    if (smsTarget === 'class') {
      targetList = students.filter(s => s.classLevel === smsTargetClass);
    }
    const recipients = targetList
      .filter(s => (s.guardianPhone || '').trim())
      .map(s => ({
        phone: (s.guardianPhone || '').trim(),
        message: smsText
          .split('{STUDENT_NAME}').join(s.nameBn || s.name || '')
          .split('{ROLL}').join(getStudentRoll(s))
          .split('{MADRASAH_NAME}').join(schoolProfile.nameBn || schoolProfile.name || '')
      }));

    setIsSendingSms(true);
    setSmsSuccessMsg('');
    setSmsErrorMsg('');

    // HONEST dispatch (Phase 2): routed through the shared gateway path in
    // smsNotificationService. No gateway integration is connected in this
    // build, so unless a real gateway accepts the messages the result is
    // "not sent" — the previous behaviour (fake delay, a 'delivered' log
    // entry and a success banner although nothing was sent) is removed.
    const providerMap: Record<string, SmsGatewayConfig['provider']> = {
      greenweb: 'greenweb',
      bulksmsbd: 'bulksmsbd',
      ssl: 'sslwireless',
      alpha: 'alpha',
      device_intent: 'direct_device'
    };

    let result;
    try {
      result = await dispatchSmsViaGateway(
        {
          provider: providerMap[smsProvider] || 'direct_device',
          apiKey: smsApiKey,
          senderId: smsSenderId,
          apiUrl: '',
          isEnabled: true,
          autoSendOnPublish: false
        },
        recipients
      );
    } catch (e) {
      result = {
        success: false,
        dispatchedCount: 0,
        messageBn: 'এসএমএস পাঠানো যায়নি — গেটওয়ে সংযোগে সমস্যা হয়েছে। কোনো এসএমএস প্রেরণ হয়নি।',
        messageEn: 'SMS could not be sent — the gateway request failed. No SMS was sent.'
      };
    }

    const recipientCount = recipients.length;
    const newLog = {
      id: `sms-${Date.now()}`,
      time: formatSafeDateTime(new Date()),
      recipient: `${recipientCount} জন অভিভাবক (${smsTarget === 'class' ? smsTargetClass : 'সার্বিক'})`,
      phone: recipients[0]?.phone || '',
      message: smsText.slice(0, 80) + '...',
      status: result.success ? 'sent' : 'not_sent'
    };

    const updated = [newLog, ...smsLogs.slice(0, 19)];
    setSmsLogs(updated);
    try {
      localStorage.setItem(STORAGE_SMS_LOGS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }

    setIsSendingSms(false);
    if (result.success) {
      setSmsSuccessMsg(
        isBn
          ? `সফলভাবে ${formatNumber(recipientCount, language)} জন অভিভাবকের কাছে এসএমএস প্রেরণ করা হয়েছে!`
          : `SMS broadcast sent successfully to ${recipientCount} guardians!`
      );
      setTimeout(() => setSmsSuccessMsg(''), 4000);
    } else {
      setSmsErrorMsg(isBn ? result.messageBn : result.messageEn);
    }
  };

  // ----------------------------------------------------
  // SUB-TAB 5: RESIDENTIAL BOARDING & MESS STATE
  // ----------------------------------------------------
  const residentialStudents = useMemo(() => {
    return students.filter(s => s.isResidential);
  }, [students]);

  const [boardingConfigs, setBoardingConfigs] = useState<Record<string, BoardingStudentConfig>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_BOARDING_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    const initialMap: Record<string, BoardingStudentConfig> = {};
    residentialStudents.forEach((s, idx) => {
      initialMap[s.id] = {
        studentId: s.id,
        roomNo: `কক্ষ ১০${Math.floor(idx / 4) + 1}`,
        bedNo: `বেড ${toBengali((idx % 4) + 1)}`,
        messStatus: 'active',
        breakfast: true,
        lunch: true,
        dinner: true
      };
    });
    return initialMap;
  });

  const saveBoardingConfigs = (map: Record<string, BoardingStudentConfig>) => {
    setBoardingConfigs(map);
    try {
      localStorage.setItem(STORAGE_BOARDING_KEY, JSON.stringify(map));
    } catch (e) {
      console.error(e);
    }
  };

  const handleToggleMeal = (studentId: string, meal: 'breakfast' | 'lunch' | 'dinner') => {
    const current = boardingConfigs[studentId] || {
      studentId,
      roomNo: '১০১',
      bedNo: '১',
      messStatus: 'active',
      breakfast: true,
      lunch: true,
      dinner: true
    };
    const updated = {
      ...boardingConfigs,
      [studentId]: {
        ...current,
        [meal]: !current[meal]
      }
    };
    saveBoardingConfigs(updated);
  };

  const boardingStats = useMemo(() => {
    const totalResidential = residentialStudents.length;
    let morningMeals = 0;
    let noonMeals = 0;
    let nightMeals = 0;

    residentialStudents.forEach(s => {
      const cfg = boardingConfigs[s.id];
      if (cfg && cfg.messStatus === 'active') {
        if (cfg.breakfast) morningMeals++;
        if (cfg.lunch) noonMeals++;
        if (cfg.dinner) nightMeals++;
      } else {
        // default full meals
        morningMeals++;
        noonMeals++;
        nightMeals++;
      }
    });

    const totalTodayMeals = morningMeals + noonMeals + nightMeals;
    const estMonthlyMealRate = 45; // 45 BDT per meal average

    return { totalResidential, morningMeals, noonMeals, nightMeals, totalTodayMeals, estMonthlyMealRate };
  }, [residentialStudents, boardingConfigs]);

  // ----------------------------------------------------
  // SUB-TAB 6: ISLAMIC WELFARE & ZAKAT STATE
  // ----------------------------------------------------
  const [welfareBeneficiaries, setWelfareBeneficiaries] = useState<WelfareBeneficiary[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_WELFARE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(w => !w?.id?.startsWith('wel-'));
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const saveWelfare = (list: WelfareBeneficiary[]) => {
    setWelfareBeneficiaries(list);
    try {
      localStorage.setItem(STORAGE_WELFARE_KEY, JSON.stringify(list));
    } catch (e) {
      console.error(e);
    }
  };

  const [isDisburseModalOpen, setIsDisburseModalOpen] = useState(false);
  const [disburseForm, setDisburseForm] = useState({
    studentId: students[0]?.id || '',
    amount: 1500,
    fund: 'ZAKAT' as 'ZAKAT' | 'ORPHAN_AID',
    purpose: 'এতিম ও দুঃস্থ ছাত্র খোরাকি সহায়তা'
  });

  // Calculate Zakat & Orphan fund balances
  const welfareFunds = useMemo(() => {
    const zakatIncome = transactions.filter(t => t.fund === 'ZAKAT' && t.type === 'INCOME').reduce((s, t) => s + (t.amount || 0), 0);
    const zakatExpense = transactions.filter(t => t.fund === 'ZAKAT' && t.type === 'EXPENSE').reduce((s, t) => s + (t.amount || 0), 0);
    const zakatBalance = zakatIncome - zakatExpense;

    const orphanIncome = transactions.filter(t => t.fund === 'ORPHAN_AID' && t.type === 'INCOME').reduce((s, t) => s + (t.amount || 0), 0);
    const orphanExpense = transactions.filter(t => t.fund === 'ORPHAN_AID' && t.type === 'EXPENSE').reduce((s, t) => s + (t.amount || 0), 0);
    const orphanBalance = orphanIncome - orphanExpense;

    return {
      zakatIncome,
      zakatExpense,
      zakatBalance: Math.max(0, zakatBalance),
      orphanIncome,
      orphanExpense,
      orphanBalance: Math.max(0, orphanBalance)
    };
  }, [transactions]);

  const handleDisburseStipend = (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find(s => s.id === disburseForm.studentId);
    
    addTransaction({
      voucherNo: `WF-${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().split('T')[0],
      type: 'EXPENSE',
      category: 'STUDENT_MEDICAL_AID',
      fund: disburseForm.fund,
      amount: Number(disburseForm.amount),
      paymentMethod: 'CASH',
      description: `${disburseForm.purpose} - ${st?.nameBn || st?.name || 'শিক্ষার্থী'}`,
      studentId: disburseForm.studentId,
      receivedBy: 'অধ্যক্ষ / হিসাবরক্ষক'
    });

    setIsDisburseModalOpen(false);
  };

  return (
    <div className={`p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto ${isBn ? 'font-bangla' : ''}`}>
      
      {/* 1. MASTER HEADER & SUITE HERO */}
      <PageHeader
        tone="brand"
        icon={Globe}
        title={isBn ? 'পোর্টাল, এসএমএস ও বিশেষ সেবা কেন্দ্র' : 'Portals, SMS & Special Services Hub'}
        footer={(
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3 text-center">
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 block uppercase">
                {isBn ? 'অভিভাবক' : 'Guardians'}
              </span>
              <span className="text-3xl font-black text-slate-900 dark:text-white mt-0.5 block">
                {formatNumber(students.length, language)}
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3 text-center">
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 block uppercase">
                {isBn ? 'আবাসিক' : 'Boarding'}
              </span>
              <span className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 block">
                {formatNumber(residentialStudents.length, language)}
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3 text-center">
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 block uppercase">
                {isBn ? 'ভর্তি আবেদন' : 'Admissions'}
              </span>
              <span className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 block">
                {formatNumber(admissions.length, language)}
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-3 text-center">
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 block uppercase">
                {isBn ? 'এসএমএস রেডি' : 'SMS Ready'}
              </span>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1 inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Active</span>
              </span>
            </div>
          </div>
        )}
      />

      {/* 2. SUB-TAB NAVIGATION BAR */}
      <div className="bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-2">
        {[
          { id: 'guardian_portal', labelBn: 'অভিভাবক', labelEn: 'Guardian', icon: Users, badge: formatNumber(students.length, language) },
          { id: 'online_admissions', labelBn: 'ভর্তি', labelEn: 'Admissions', icon: FileText, badge: formatNumber(admissions.length, language) },
          { id: 'web_results', labelBn: 'রেজাল্ট', labelEn: 'Results', icon: QrCode, badge: 'Live' },
          { id: 'sms_gateway', labelBn: 'SMS', labelEn: 'SMS', icon: MessageSquare },
          { id: 'boarding_mess', labelBn: 'হোস্টেল', labelEn: 'Hostel', icon: Home, badge: formatNumber(residentialStudents.length, language) },
          { id: 'islamic_welfare', labelBn: 'কল্যাণ', labelEn: 'Welfare', icon: HeartHandshake }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveSubTab(tab.id as PortalSubTab);
                if (onNavigateTab) onNavigateTab(tab.id);
              }}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? 'bg-teal-500 text-slate-950'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Icon size={16} />
              <span>{isBn ? tab.labelBn : tab.labelEn}</span>
              {tab.badge && (
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                  isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* SUB-TAB 1: GUARDIAN & STUDENT PORTAL */}
      {/* ========================================================================= */}
      {activeSubTab === 'guardian_portal' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <p className="text-xs font-bold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-xl px-3 py-2">
            {isBn ? 'অফিস প্রিভিউ — অভিভাবক এটা দেখে না' : 'Office preview — guardians do not see this'}
          </p>

          {/* Controls Bar */}
 <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  placeholder={isBn ? 'নাম, রোল বা অভিভাবক ফোন...' : 'Search student, roll or phone...'}
                  value={guardianSearchQuery}
                  onChange={(e) => setGuardianSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                />
              </div>

              <select
                value={guardianClassFilter}
                onChange={(e) => setGuardianClassFilter(e.target.value)}
                className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-medium focus:outline-teal-500"
              >
                <option value="all">{isBn ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {classes.map(c => (
                  <option key={c.id} value={c.name}>{isBn && c.nameBn ? c.nameBn : c.name}</option>
                ))}
              </select>

              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="py-2 px-3 text-xs bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 rounded-xl font-bold focus:outline-teal-500"
              >
                {exams.map(e => (
                  <option key={e.id} value={e.id}>{e.name || e.academicYear}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 self-end md:self-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 text-xs rounded-xl"
              >
                <Printer size={14} />
                <span>{isBn ? 'প্রিন্ট রিপোর্ট' : 'Print Slip'}</span>
              </Button>
            </div>
          </div>

          {/* Master View Layout: Left Student List, Right Guardian Card Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left Column: Student Quick Picker (4 cols) */}
 <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col h-[560px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-3">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                  {isBn ? 'শিক্ষার্থী তালিকা' : 'Student Directory'}
                </span>
                <span className="text-xs font-bold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 px-2 py-0.5 rounded-full">
                  {formatNumber(filteredStudentsForGuardian.length, language)}
                </span>
              </div>

              <div className="overflow-y-auto space-y-2 flex-1 pr-1 custom-scrollbar">
                {filteredStudentsForGuardian.map(st => {
                  const isSelected = activeStudent?.id === st.id;
                  return (
                    <button
                      key={st.id}
                      onClick={() => setSelectedStudentId(st.id)}
                      className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected 
 ? 'bg-teal-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/60 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                          isSelected ? 'bg-white/20 dark:bg-slate-900/20 text-white' : 'bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300'
                        }`}>
                          {getStudentRoll(st) || '—'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-xs truncate">
                            {isBn && st.nameBn ? st.nameBn : st.name}
                          </p>
                          <p className={`text-[10px] ${isSelected ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'}`}>
                            {st.classLevel} • {st.studentId || '—'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight size={14} className={isSelected ? 'text-white' : 'text-slate-300'} />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Live Guardian Portal Preview (8 cols) */}
            <div className="lg:col-span-8">
              {activeStudent ? (
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  
                  {/* Guardian Portal Header Bar */}
                  <div className="bg-teal-700 p-6 text-white relative">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
 <div className="w-16 h-16 rounded-2xl bg-white/10 dark:bg-slate-900/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-2xl font-black text-white">
                          {activeStudent.nameBn ? activeStudent.nameBn.charAt(0) : activeStudent.name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="text-xl font-black tracking-tight text-white">
                              {isBn && activeStudent.nameBn ? activeStudent.nameBn : activeStudent.name}
                            </h2>
                            {activeStudent.isResidential && (
                              <span className="px-2 py-0.5 rounded-md bg-teal-400/20 text-teal-200 text-[10px] font-bold border border-teal-400/30">
                                {isBn ? 'আবাসিক' : 'Residential'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-teal-100 mt-0.5">
                            {isBn ? 'শ্রেণি:' : 'Class:'} <span className="font-bold text-white">{activeStudent.classLevel}</span> | {isBn ? 'রোল:' : 'Roll:'} <span className="font-bold text-white">{formatNumber(getStudentRoll(activeStudent) || '—', language)}</span> | ID: <span className="font-mono text-white">{activeStudent.studentId || '—'}</span>
                          </p>
                          <p className="text-[11px] text-teal-200/90 mt-1 flex items-center gap-2">
                            <span>{isBn ? 'পিতা:' : 'Father:'} {activeStudent.fatherName || '—'}</span>
                            <span>•</span>
                            <span>{isBn ? 'ফোন:' : 'Phone:'} {activeStudent.guardianPhone || '—'}</span>
                          </p>
                        </div>
                      </div>

                      {/* Direct Phone / Contact Buttons */}
                      <div className="flex items-center gap-2 self-start sm:self-center">
                        {activeStudent.guardianPhone && (
                          <>
                            <a
                              href={`tel:${activeStudent.guardianPhone}`}
 className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-xs font-bold flex items-center gap-1.5 transition-all"
                            >
                              <Phone size={13} className="text-teal-600 dark:text-teal-400" />
                              <span>{isBn ? 'সরাসরি কল' : 'Call'}</span>
                            </a>
                            <a
                              href={`sms:${activeStudent.guardianPhone}`}
                              className="px-3 py-2 rounded-xl bg-teal-600/40 hover:bg-teal-600/60 text-white text-xs font-bold flex items-center gap-1.5 border border-white/20 transition-all"
                            >
                              <MessageSquare size={13} />
                              <span>SMS</span>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Guardian Quick Grid Cards */}
                  <div className="p-6 space-y-6">
                    
                    {/* 3 Metric Cards: Academic, Attendance, Accounts */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      
                      {/* Academic Performance Card */}
                      <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2 font-bold">
                          <span className="flex items-center gap-1 text-teal-700 dark:text-teal-400">
                            <Award size={14} />
                            <span>{isBn ? 'সর্বশেষ ফলাফল' : 'Latest Result'}</span>
                          </span>
                          <span className="text-[10px] bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded-full text-slate-700 dark:text-slate-200">
                            {activeExam?.name || 'ইমতিহান'}
                          </span>
                        </div>
                        {studentResultSummary ? (
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                              <span className="text-2xl font-black text-slate-900 dark:text-white">
                                {formatNumber(studentResultSummary.gpa.toFixed(2), language)}
                              </span>
                              <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                                studentResultSummary.isPassed ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'
                              }`}>
                                {studentResultSummary.grade} ({studentResultSummary.isPassed ? (isBn ? 'উত্তীর্ণ' : 'Passed') : (isBn ? 'অনুত্তীর্ণ' : 'Failed')})
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {isBn ? 'প্রাপ্ত নম্বর:' : 'Marks:'} {formatNumber(studentResultSummary.totalObtained, language)} / {formatNumber(studentResultSummary.totalFull, language)}
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500 py-3">{isBn ? 'ফলাফল এন্ট্রি নেই' : 'No marks entered'}</p>
                        )}
                      </div>

                      {/* Attendance Card */}
                      <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2 font-bold">
                          <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <Calendar size={14} />
                            <span>{isBn ? 'হাজিরা ও উপস্থিতি' : 'Attendance Rate'}</span>
                          </span>
                          <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                            ৯২%
                          </span>
                        </div>
                        <div className="space-y-2">
                          <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                            <div className="bg-emerald-500 h-2.5 rounded-full" style={{ width: '92%' }}></div>
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            <span>{isBn ? 'উপস্থিত:' : 'Present:'} {formatNumber(24, language)} দিন</span>
                            <span>{isBn ? 'অনুপস্থিত:' : 'Absent:'} {formatNumber(2, language)} দিন</span>
                          </div>
                        </div>
                      </div>

                      {/* Fee & Accounts Card */}
                      <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2 font-bold">
                          <span className="flex items-center gap-1 text-indigo-700 dark:text-indigo-400">
                            <Wallet size={14} />
                            <span>{isBn ? 'হিসাব ও ফি বিবরণী' : 'Fee Status'}</span>
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            studentFinancials.pendingDues > 0 ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300' : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                          }`}>
                            {studentFinancials.pendingDues > 0 ? (isBn ? 'বকেয়া আছে' : 'Due') : (isBn ? 'পরিশোধিত' : 'Clear')}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-slate-500 dark:text-slate-400">{isBn ? 'মোট পরিশোধ:' : 'Total Paid:'}</span>
                            <span className="font-bold text-slate-800 dark:text-slate-100">৳{formatNumber(studentFinancials.totalPaid, language)}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-slate-500 dark:text-slate-400">{isBn ? 'মোট বকেয়া:' : 'Total Due:'}</span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">৳{formatNumber(studentFinancials.pendingDues, language)}{studentFinancials.pendingDues > 0 && (
                              <span className="text-[11px] font-medium"> · {formatNumber(studentFinancials.dueMonthCount, language)} মাসের বকেয়া</span>
                            )}</span>
                          </div>
                        </div>
                      </div>

                    </div>

                    {/* Guardian Access Code & Credentials */}
                    <div className="bg-teal-50/60 dark:bg-teal-950/50/60 p-4 rounded-2xl border border-teal-200/80 dark:border-teal-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold">
                          <ShieldCheck size={20} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-teal-900 dark:text-teal-200">
                            {isBn ? 'অভিভাবক অনলাইন অ্যাক্সেস পিন (Guardian Portal PIN)' : 'Guardian Access Token & PIN'}
                          </p>
                          <p className="text-[11px] text-teal-700 dark:text-teal-400">
                            {isBn ? 'অভিভাবক এই পিন ব্যবহার করে সরাসরি তাদের মোবাইল থেকে লগইন করতে পারবেন।' : 'Guardians can use this security PIN to access the self-service web portal.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1.5 bg-white dark:bg-slate-900 rounded-xl border border-teal-300 dark:border-teal-700 font-mono font-black text-sm text-teal-900 dark:text-teal-200 tracking-widest">
                          {getStudentPin(activeStudent)}
                        </span>
                        <span className="text-[11px] text-teal-700 dark:text-teal-400">
                          {isBn ? 'PIN বদলাতে Student Manager-এ যান।' : 'Change the PIN in Student Manager.'}
                        </span>
                      </div>
                    </div>

                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 p-12 text-center rounded-3xl border border-slate-200 dark:border-slate-800">
                  <Users size={40} className="mx-auto text-slate-300 mb-3" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{isBn ? 'কোনো শিক্ষার্থী পাওয়া যায়নি' : 'No student found'}</p>
                </div>
              )}
            </div>

          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 2: ONLINE ADMISSIONS TRACKER */}
      {/* ========================================================================= */}
      {activeSubTab === 'online_admissions' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Action & Filter Bar */}
 <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  placeholder={isBn ? 'আবেদনকারীর নাম বা মোবাইল...' : 'Search applicant name or phone...'}
                  value={admissionSearch}
                  onChange={(e) => setAdmissionSearch(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                />
              </div>

              <select
                value={admissionFilterStatus}
                onChange={(e) => setAdmissionFilterStatus(e.target.value)}
                className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-medium focus:outline-teal-500"
              >
                <option value="all">{isBn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
                <option value="pending">{isBn ? 'অপেক্ষমাণ (Pending)' : 'Pending'}</option>
                <option value="interview_called">{isBn ? 'মৌখিক পরীক্ষা ডাকা হয়েছে' : 'Interview Called'}</option>
                <option value="approved">{isBn ? 'অনুমোদিত (Approved)' : 'Approved'}</option>
                <option value="admitted">{isBn ? 'ভর্তি সম্পন্ন (Admitted)' : 'Admitted'}</option>
              </select>

              <select
                value={admissionFilterClass}
                onChange={(e) => setAdmissionFilterClass(e.target.value)}
                className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-medium focus:outline-teal-500"
              >
                <option value="all">{isBn ? 'সকল আবেদন শ্রেণি' : 'All Classes'}</option>
                {classes.map(c => (
                  <option key={c.id} value={c.name}>{isBn && c.nameBn ? c.nameBn : c.name}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 self-end md:self-auto">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsAddAdmissionModalOpen(true)}
                className="gap-1.5 text-xs rounded-xl bg-teal-600 hover:bg-teal-700"
              >
                <UserPlus size={14} />
                <span>{isBn ? 'নতুন আবেদন ফরম' : 'New Application'}</span>
              </Button>
            </div>
          </div>

          {/* Applications Table */}
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                {isBn ? 'অনলাইন ও অফলাইন ভর্তি আবেদন তালিকা' : 'Admission Applications Ledger'}
              </span>
              <span className="text-xs font-bold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 rounded-full">
                {formatNumber(filteredAdmissions.length, language)} {isBn ? 'টি আবেদন' : 'applications'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px]">
                    <th className="py-3.5 px-4">{isBn ? 'আবেদনকারী ও অভিভাবক' : 'Applicant & Parent'}</th>
                    <th className="py-3.5 px-4">{isBn ? 'আবেদিত শ্রেণি' : 'Desired Class'}</th>
                    <th className="py-3.5 px-4">{isBn ? 'আবাসিক' : 'Residential'}</th>
                    <th className="py-3.5 px-4">{isBn ? 'তারিখ' : 'Applied Date'}</th>
                    <th className="py-3.5 px-4">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="py-3.5 px-4 text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAdmissions.map(app => {
                    return (
                      <tr key={app.id} className="hover:bg-teal-50/30 dark:hover:bg-teal-950/50/30 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {isBn && app.applicantNameBn ? app.applicantNameBn : app.applicantName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isBn ? 'পিতা:' : 'Father:'} {app.fatherName} • 📞 {app.phone}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-800 dark:text-slate-100">
                          {app.desiredClass}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            app.isResidential ? 'bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}>
                            {app.isResidential ? (isBn ? 'আবাসিক' : 'Residential') : (isBn ? 'অনাবাসিক' : 'Non-Res')}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          {formatSafeDate(app.appliedDate)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                            app.status === 'admitted' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300' :
                            app.status === 'approved' ? 'bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300' :
                            app.status === 'interview_called' ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300' :
                            app.status === 'rejected' ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300' :
                            'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'
                          }`}>
                            {app.status === 'admitted' && <Check size={12} />}
                            <span>
                              {app.status === 'admitted' ? (isBn ? 'ভর্তি সম্পন্ন' : 'Admitted') :
                               app.status === 'approved' ? (isBn ? 'অনুমোদিত' : 'Approved') :
                               app.status === 'interview_called' ? (isBn ? 'ইন্টারভিউ' : 'Interview') :
                               app.status === 'rejected' ? (isBn ? 'বাতিল' : 'Rejected') :
                               (isBn ? 'অপেক্ষমাণ' : 'Pending')}
                            </span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1">
                          {/* 5 Dec 2026 (audit fix, Problem 2): the old
                              "ভর্তি নিশ্চিত করুন" button instant-created
                              the student with an auto-minted id, for
                              ANY status, with no confirmation. Admit is
                              now approved-only and opens the Add Student
                              form pre-filled (same as the office screen)
                              — no student is created here, the office
                              assigns roll/ID in the form. */}
                          {app.status === 'approved' && (
                            <button
                              onClick={() => setConfirmAdmitApp(app)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded-lg cursor-pointer inline-flex items-center gap-1 transition-all"
                              title={isBn ? 'Add Student ফরম তথ্য ভরে খুলবে — রোল ও আইডি অফিস দেবে' : 'Opens the Add Student form pre-filled — the office assigns roll and ID'}
                            >
                              <UserCheck size={12} />
                              <span>{isBn ? 'ভর্তি করুন' : 'Admit'}</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              const nextStatus = app.status === 'pending' ? 'interview_called' : app.status === 'interview_called' ? 'approved' : 'admitted';
                              const updated = admissions.map(a => a.id === app.id ? { ...a, status: nextStatus as any } : a);
                              saveAdmissions(updated);
                            }}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-teal-600 dark:hover:text-teal-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                            title="Advance Status"
                          >
                            <ArrowRight size={14} />
                          </button>
                          {/* 5 Dec 2026 (audit fix, Problem 3): delete
                              the application (tombstone — never
                              resurrects; the stuck TEST application
                              becomes deletable through this). */}
                          <button
                            onClick={() => setConfirmDeleteApp(app)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                            title={isBn ? 'আবেদন মুছুন' : 'Delete application'}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

      {/* 5 Dec 2026 (audit fix, Problem 2): admit confirmation —
          the prefill form opens only after this; no student is
          created here. Without the prop (defensive), the applications
          tab opens instead, where the same prefill button lives. */}
      <ConfirmDialog
        isOpen={!!confirmAdmitApp}
        onClose={() => setConfirmAdmitApp(null)}
        onConfirm={() => {
          const app = confirmAdmitApp;
          setConfirmAdmitApp(null);
          if (!app) return;
          if (onAdmitApplication) onAdmitApplication(app);
          else onNavigateTab?.('admission_applications');
        }}
        title={isBn ? 'ভর্তি ফরম খুলতে চান?' : 'Open the admission form?'}
        message={isBn ? 'Add Student ফরম তথ্য ভরে খুলবে — রোল ও আইডি অফিস দেবে। এখনো কোনো শিক্ষার্থী তৈরি হবে না।' : 'The Add Student form opens pre-filled — the office assigns roll and ID. No student is created yet.'}
        highlightText={confirmAdmitApp ? confirmAdmitApp.applicantName : undefined}
        confirmLabel={isBn ? 'হ্যাঁ, ফরম খুলুন' : 'Yes, open the form'}
        variant="info"
      />
      {/* 5 Dec 2026 (audit fix, Problem 3): delete confirmation. */}
      <ConfirmDialog
        isOpen={!!confirmDeleteApp}
        onClose={() => setConfirmDeleteApp(null)}
        onConfirm={() => {
          const app = confirmDeleteApp;
          setConfirmDeleteApp(null);
          if (app) deleteAdmissionApplication(app.id);
        }}
        title={isBn ? 'এই আবেদনটি মুছতে চান?' : 'Delete this application?'}
        message={isBn ? 'আবেদনটি তালিকা থেকে মুছে যাবে।' : 'The application will be removed from the list.'}
        highlightText={confirmDeleteApp ? confirmDeleteApp.applicantName : undefined}
        confirmLabel={isBn ? 'হ্যাঁ, মুছুন' : 'Yes, delete'}
        variant="danger"
      />

          {/* New Admission Modal */}
          {isAddAdmissionModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="font-bold text-base text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <UserPlus size={18} className="text-teal-600 dark:text-teal-400" />
                    <span>{isBn ? 'নতুন শিক্ষার্থী ভর্তি আবেদন ফর্ম' : 'New Admission Application'}</span>
                  </h3>
                  <button onClick={() => setIsAddAdmissionModalOpen(false)} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'শিক্ষার্থীর নাম (বাংলায়)' : 'Student Name (Bangla)'}</label>
                    <input
                      type="text"
                      value={newAdmissionForm.applicantNameBn || ''}
                      onChange={(e) => setNewAdmissionForm({ ...newAdmissionForm, applicantNameBn: e.target.value, applicantName: e.target.value, gender: autoGenderForForm(e.target.value, e.target.value, newAdmissionForm.gender || '', newAdmissionGenderTouched) as any })}
                      placeholder="যেমন: মোঃ আব্দুল্লাহ"
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'লিঙ্গ' : 'Gender'}{!newAdmissionForm.gender ? (isBn ? ' — নামে দ্বিধা, নিজে বাছুন' : ' — choose') : ''}</label>
                    <select
                      value={newAdmissionForm.gender || ''}
                      onChange={(e) => { setNewAdmissionGenderTouched(true); setNewAdmissionForm({ ...newAdmissionForm, gender: e.target.value as any }); }}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                    >
                      <option value="">{isBn ? 'বাছুন' : 'Choose'}</option>
                      <option value="male">{isBn ? 'ছাত্র (Male)' : 'Male'}</option>
                      <option value="female">{isBn ? 'ছাত্রী (Female)' : 'Female'}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'পিতার নাম' : "Father's Name"}</label>
                      <input
                        type="text"
                        value={newAdmissionForm.fatherName || ''}
                        onChange={(e) => setNewAdmissionForm({ ...newAdmissionForm, fatherName: e.target.value })}
                        placeholder="পিতার নাম"
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'অভিভাবকের মোবাইল' : 'Guardian Mobile'}</label>
                      <input
                        type="text"
                        value={newAdmissionForm.phone || ''}
                        onChange={(e) => setNewAdmissionForm({ ...newAdmissionForm, phone: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'ভর্তির কাঙ্ক্ষিত শ্রেণি' : 'Desired Class'}</label>
                      <select
                        value={newAdmissionForm.desiredClass || ''}
                        onChange={(e) => setNewAdmissionForm({ ...newAdmissionForm, desiredClass: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                      >
                        {classes.map(c => (
                          <option key={c.id} value={c.name}>{isBn && c.nameBn ? c.nameBn : c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'আবাসিক ধরন' : 'Residential Option'}</label>
                      <select
                        value={newAdmissionForm.isResidential ? 'res' : 'non_res'}
                        onChange={(e) => setNewAdmissionForm({ ...newAdmissionForm, isResidential: e.target.value === 'res' })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                      >
                        <option value="non_res">{isBn ? 'অনাবাসিক (ডে)' : 'Non-Residential'}</option>
                        <option value="res">{isBn ? 'আবাসিক (বোর্ডিং)' : 'Residential (Boarding)'}</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setIsAddAdmissionModalOpen(false)}>
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-teal-600 hover:bg-teal-700"
                    onClick={() => {
                      if (!newAdmissionForm.gender) {
                        showError(isBn ? 'ছেলে না মেয়ে, বাছুন!' : 'Choose boy or girl!');
                        return;
                      }
                      if (!newAdmissionForm.applicantName || !newAdmissionForm.phone) {
                        showError(isBn ? 'অনুগ্রহ করে নাম ও মোবাইল নাম্বার লিখুন!' : 'Please enter name and phone!');
                        return;
                      }
                      const newApp: AdmissionApplication = {
                        id: `adm-${Date.now()}`,
                        applicantName: newAdmissionForm.applicantName || '',
                        applicantNameBn: newAdmissionForm.applicantNameBn || newAdmissionForm.applicantName || '',
                        fatherName: newAdmissionForm.fatherName || 'অভিভাবক',
                        phone: newAdmissionForm.phone || '',
                        desiredClass: newAdmissionForm.desiredClass || classes[0]?.name || '',
                        gender: newAdmissionForm.gender as any,
                        isResidential: !!newAdmissionForm.isResidential,
                        status: 'pending',
                        appliedDate: new Date().toISOString()
                      };
                      saveAdmissions([newApp, ...admissions]);
                      setIsAddAdmissionModalOpen(false);
                      setNewAdmissionForm({ gender: '' as any, isResidential: false, desiredClass: classes[0]?.name || '' }); setNewAdmissionGenderTouched(false);
                    }}
                  >
                    {isBn ? 'আবেদন সংরক্ষণ করুন' : 'Submit Application'}
                  </Button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 3: PUBLIC WEB RESULTS & QR VERIFICATION GATEWAY */}
      {/* ========================================================================= */}
      {activeSubTab === 'web_results' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Public Result Simulator Header */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
            <div className="max-w-2xl space-y-3">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                {isBn ? 'পাবলিক রেজাল্ট পোর্টাল ও তাত্ক্ষণিক ভেরিফিকেশন' : 'Public Result Search & Instant Verification'}
              </h2>
            </div>

            {/* Public Search Form Simulator */}
            <form onSubmit={handleSearchPublicResult} className="mt-6 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 block mb-1">
                  {isBn ? 'পরীক্ষা নির্বাচন' : 'Select Exam'}
                </label>
                <select
                  value={qrQueryExamId}
                  onChange={(e) => setQrQueryExamId(e.target.value)}
                  className="w-full p-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-teal-400"
                >
                  {exams.map(e => (
                    <option key={e.id} value={e.id}>{e.name || e.academicYear}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 block mb-1">
                  {isBn ? 'শ্রেণি' : 'Class'}
                </label>
                <select
                  value={qrQueryClass}
                  onChange={(e) => setQrQueryClass(e.target.value)}
                  className="w-full p-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-teal-400"
                >
                  <option value="all">{isBn ? 'সকল শ্রেণি' : 'All Classes'}</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.name}>{isBn && c.nameBn ? c.nameBn : c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 block mb-1">
                  {isBn ? 'রোল বা স্টুডেন্ট আইডি' : 'Roll or Student ID'}
                </label>
                <input
                  type="text"
                  placeholder={isBn ? 'রোল নং (যেমন: ১, ২)' : 'e.g. 1, 2, STD-001'}
                  value={qrQueryRoll}
                  onChange={(e) => setQrQueryRoll(e.target.value)}
                  className="w-full p-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-xl text-xs border border-slate-200 dark:border-slate-700 focus:outline-teal-400"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
 className="w-full py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  <Search size={14} />
                  <span>{isBn ? 'ফলাফল অনুসন্ধান' : 'Search Result'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Result Search Outcome */}
          {hasSearchedQr && (
            searchedStudent ? (
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-6">
                
                {/* Header with QR Token */}
                <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-slate-100 dark:border-slate-800 gap-4">
                  <div className="flex items-center gap-3">
 <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center font-bold text-xl">
                      <GraduationCap size={24} />
                    </div>
                    <div>
                      <h3 className="font-black text-lg text-slate-900 dark:text-white">
                        {isBn && searchedStudent.nameBn ? searchedStudent.nameBn : searchedStudent.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isBn ? 'শ্রেণি:' : 'Class:'} <span className="font-bold text-slate-800 dark:text-slate-100">{searchedStudent.classLevel}</span> | {isBn ? 'রোল:' : 'Roll:'} <span className="font-bold text-slate-800 dark:text-slate-100">{getStudentRoll(searchedStudent)}</span>
                      </p>
                    </div>
                  </div>

                  {/* QR Seal & Verification Hash Badge */}
                  <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
 <div className="w-16 h-16 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                      <ResultVerificationQR
                        student={searchedStudent}
                        exam={exams.find(e => e.id === qrQueryExamId) || exams[0]}
                        schoolProfile={schoolProfile}
                        size={56}
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <CheckCircle2 size={10} />
                        <span>{isBn ? 'অফিসিয়াল কিউআর ভেরিফাইড' : 'Official QR Verified'}</span>
                      </span>
                      <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-1">
                        HASH: MMS-{searchedStudent.id.slice(0, 8).toUpperCase()}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Marksheet Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                        <th className="py-2.5 px-3">{isBn ? 'বিষয়' : 'Subject'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'পূর্ণমান' : 'Full Marks'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'প্রাপ্ত নম্বর' : 'Obtained Marks'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'গ্রেড' : 'Grade'}</th>
                        <th className="py-2.5 px-3 text-center">{isBn ? 'পয়েন্ট' : 'Point'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {subjects.filter(s => !s.classLevel || s.classLevel === searchedStudent.classLevel).map(sub => {
                        const m = marks.find(mark => mark.studentId === searchedStudent.id && mark.subjectId === sub.id && mark.examId === qrQueryExamId);
                        const obt = m ? (m.obtained || 0) : 0;
                        const gradeData = calculateGrade(obt, sub.fullMarks || 100);
                        return (
                          <tr key={sub.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50/50">
                            <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-100">
                              {isBn && sub.nameBn ? sub.nameBn : sub.name}
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-500 dark:text-slate-400 font-mono">
                              {sub.fullMarks || 100}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-white font-mono">
                              {obt}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-teal-700 dark:text-teal-400">
                              {gradeData.grade}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono text-slate-600 dark:text-slate-300">
                              {gradeData.gpa.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Print and Verify Buttons */}
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsVerifyModalOpen(true)}
                    className="gap-1.5 text-xs rounded-xl"
                  >
                    <QrCode size={14} />
                    <span>{isBn ? 'ভেরিফিকেশন সার্টিফিকেট প্রিভিউ' : 'Verification Certificate'}</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => window.print()}
                    className="gap-1.5 text-xs rounded-xl bg-teal-600 hover:bg-teal-700"
                  >
                    <Printer size={14} />
                    <span>{isBn ? 'মার্কশিট প্রিন্ট করুন' : 'Print Marksheet'}</span>
                  </Button>
                </div>

              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 p-12 text-center rounded-3xl border border-slate-200 dark:border-slate-800">
                <AlertCircle size={40} className="mx-auto text-amber-500 dark:text-amber-400 mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{isBn ? 'কোনো ফলাফল পাওয়া যায়নি' : 'No result found'}</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{isBn ? 'সঠিক রোল নম্বর ও শ্রেণি নির্বাচন করে পুনরায় চেষ্টা করুন।' : 'Please verify roll number and class selection.'}</p>
              </div>
            )
          )}

          {/* Verification Modal */}
          {isVerifyModalOpen && searchedStudent && (
            <VerifiedResultModal
              student={searchedStudent}
              exam={exams.find(e => e.id === qrQueryExamId) || exams[0]}
              schoolProfile={schoolProfile}
              subjects={subjects}
              marks={marks}
              exams={exams}
              language={language}
              onClose={() => setIsVerifyModalOpen(false)}
            />
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 4: SMS ALERTS & GATEWAY HUB */}
      {/* ========================================================================= */}
      {activeSubTab === 'sms_gateway' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {smsSuccessMsg && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-2xl text-xs font-bold flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
              <span>{smsSuccessMsg}</span>
            </div>
          )}

          {smsErrorMsg && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 rounded-2xl text-xs font-bold flex items-center gap-2">
              <AlertCircle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{smsErrorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left 7 Cols: SMS Composer & Dispatcher */}
 <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm flex items-center gap-2">
                  <MessageSquare size={16} className="text-teal-600 dark:text-teal-400" />
                  <span>{isBn ? 'এসএমএস কম্পোজার ও ব্রডকাস্ট' : 'SMS Composer & Broadcast'}</span>
                </h3>
                <span className="text-[11px] font-bold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-1 rounded-full">
                  {isBanglaUnicode ? 'বাংলা ইউনিকোড (৭০ অক্ষর/পার্ট)' : 'English GSM (160 chars/part)'}
                </span>
              </div>

              {/* Target Selector */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'গ্রাহক টার্গেট' : 'Target Audience'}</label>
                  <select
                    value={smsTarget}
                    onChange={(e) => setSmsTarget(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                  >
                    <option value="class">{isBn ? 'নির্দিষ্ট শ্রেণি' : 'Specific Class'}</option>
                    <option value="all">{isBn ? 'সকল শিক্ষার্থী ও অভিভাবক' : 'All Students & Guardians'}</option>
                    <option value="absentees">{isBn ? 'আজকের অনুপস্থিত শিক্ষার্থী' : 'Today Absentees'}</option>
                    <option value="defaulters">{isBn ? 'বকেয়া ফি শিক্ষার্থী' : 'Fee Defaulters'}</option>
                  </select>
                </div>

                {smsTarget === 'class' && (
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'শ্রেণি নির্বাচন' : 'Select Class'}</label>
                    <select
                      value={smsTargetClass}
                      onChange={(e) => setSmsTargetClass(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-teal-500"
                    >
                      {classes.map(c => (
                        <option key={c.id} value={c.name}>{isBn && c.nameBn ? c.nameBn : c.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Template Tags Insertion Helper */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1.5">
                  {isBn ? 'ডাইনামিক ভ্যারিয়েবল ট্যাগ (ক্লিক করে যুক্ত করুন):' : 'Dynamic Variable Tags (Click to insert):'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    '{STUDENT_NAME}',
                    '{ROLL}',
                    '{CLASS}',
                    '{EXAM_NAME}',
                    '{GPA}',
                    '{GRADE}',
                    '{MADRASAH_NAME}'
                  ].map(tag => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleInsertTag(tag)}
                      className="px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-800 dark:text-teal-300 text-[10px] font-mono font-bold transition-all cursor-pointer border border-teal-200/60 dark:border-teal-800"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message Text Area */}
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1 text-xs">{isBn ? 'এসএমএস বার্তা' : 'Message Body'}</label>
                <textarea
                  rows={4}
                  value={smsText}
                  onChange={(e) => setSmsText(e.target.value)}
                  placeholder={isBn ? 'এসএমএস বার্তা লিখুন...' : 'Type message here...'}
                  className="w-full p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs focus:outline-teal-500 font-sans leading-relaxed"
                />
                
                {/* Character Counter & Cost Calculator */}
                <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                  <span>
                    {isBn ? 'অক্ষর সংখ্যা:' : 'Characters:'} <strong className="text-slate-800 dark:text-slate-100">{formatNumber(smsCharCount, language)}</strong> / {formatNumber(smsMaxPerPart, language)}
                  </span>
                  <span className="text-teal-700 dark:text-teal-400 font-bold">
                    {formatNumber(smsPartCount, language)} {isBn ? 'পার্ট এসএমএস' : 'Part SMS'}
                  </span>
                </div>
              </div>

              {/* Send Button */}
              <div className="pt-2 flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSendBroadcastSms}
                  disabled={isSendingSms || !smsText.trim()}
 className="bg-teal-600 hover:bg-teal-700 gap-2 text-xs rounded-xl"
                >
                  {isSendingSms ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{isBn ? 'ব্রডকাস্ট এসএমএস প্রেরণ করুন' : 'Send Broadcast SMS'}</span>
                </Button>
              </div>

            </div>

            {/* Right 5 Cols: Gateway Configuration & Recent Logs */}
            <div className="lg:col-span-5 space-y-4">
              
              {/* Gateway Settings Card */}
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <Sliders size={14} className="text-teal-600 dark:text-teal-400" />
                    <span>{isBn ? 'এসএমএস গেটওয়ে কনফিগারেশন' : 'Gateway Settings'}</span>
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="text-slate-500 dark:text-slate-400 block mb-0.5">{isBn ? 'গেটওয়ে প্রভাইডার' : 'Provider'}</label>
                    <select
                      value={smsProvider}
                      onChange={(e) => setSmsProvider(e.target.value as any)}
                      className="w-full p-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl"
                    >
                      <option value="greenweb">Greenweb BD (API V2)</option>
                      <option value="bulksmsbd">BulkSMSBD (Masking/Non-Masking)</option>
                      <option value="ssl">SSL Wireless Gateway</option>
                      <option value="alpha">Alpha SMS BD</option>
                      <option value="device_intent">Direct Mobile Web-Intent (নগদ/সরাসরি)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-500 dark:text-slate-400 block mb-0.5">{isBn ? 'সেন্ডার আইডি / মাস্কিং' : 'Sender ID'}</label>
                    <input
                      type="text"
                      value={smsSenderId}
                      onChange={(e) => setSmsSenderId(e.target.value)}
                      className="w-full p-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 dark:text-slate-400 block mb-0.5">{isBn ? 'এপিআই সিক্রেট কি' : 'API Key'}</label>
                    <input
                      type="password"
                      value={smsApiKey}
                      onChange={(e) => setSmsApiKey(e.target.value)}
                      className="w-full p-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Recent SMS History Log */}
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider block pb-2 border-b border-slate-100 dark:border-slate-800">
                  {isBn ? 'সর্বশেষ প্রেরিত এসএমএস লগ' : 'Recent Dispatch History'}
                </span>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1 custom-scrollbar text-xs">
                  {smsLogs.map(log => (
                    <div key={log.id} className="p-2.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200/60 dark:border-slate-800 space-y-1">
                      <div className="flex justify-between items-center text-[10px] text-slate-400 dark:text-slate-500">
                        <span className="font-bold text-slate-700 dark:text-slate-200">{log.recipient}</span>
                        <span>{log.time}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {log.message}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

            </div>

          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 5: RESIDENTIAL BOARDING & MESS */}
      {/* ========================================================================= */}
      {activeSubTab === 'boarding_mess' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Top Boarding Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
 <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block">{isBn ? 'মোট আবাসিক ছাত্র' : 'Residential Students'}</span>
              <span className="text-4xl font-black text-slate-900 dark:text-white mt-1 block">
                {formatNumber(boardingStats.totalResidential, language)} {isBn ? 'জন' : ''}
              </span>
            </div>
 <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block">{isBn ? 'সকালের নাস্তা' : 'Breakfast Meals'}</span>
              <span className="text-3xl font-black text-teal-600 dark:text-teal-400 mt-1 block">
                {formatNumber(boardingStats.morningMeals, language)}
              </span>
            </div>
 <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block">{isBn ? 'দুপুরের খাবার' : 'Lunch Meals'}</span>
              <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1 block">
                {formatNumber(boardingStats.noonMeals, language)}
              </span>
            </div>
 <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block">{isBn ? 'রাতের খাবার' : 'Dinner Meals'}</span>
              <span className="text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-1 block">
                {formatNumber(boardingStats.nightMeals, language)}
              </span>
            </div>
          </div>

          {/* Residential Students Mess List */}
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                {isBn ? 'আবাসিক ছাত্র ডরমিটরি, বেড ও দৈনিক ডাইনিং হাজিরা' : 'Residential Dormitory & Daily Dining Roster'}
              </span>
              <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 text-xs rounded-xl">
                <Printer size={13} />
                <span>{isBn ? 'মাসিক মেস শিট' : 'Print Mess Sheet'}</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px]">
                    <th className="py-3 px-4">{isBn ? 'শিক্ষার্থী ও শ্রেণি' : 'Student & Class'}</th>
                    <th className="py-3 px-4">{isBn ? 'কক্ষ ও বেড' : 'Room & Bed'}</th>
                    <th className="py-3 px-4">{isBn ? 'মেস স্ট্যাটাস' : 'Mess Status'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'সকাল' : 'Breakfast'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'দুপুর' : 'Lunch'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'রাত' : 'Dinner'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {residentialStudents.map(st => {
                    const cfg = boardingConfigs[st.id] || {
                      studentId: st.id,
                      roomNo: '১০১',
                      bedNo: '১',
                      messStatus: 'active',
                      breakfast: true,
                      lunch: true,
                      dinner: true
                    };

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50/50">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900 dark:text-white">{isBn && st.nameBn ? st.nameBn : st.name}</p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">{st.classLevel} • রোল: {getStudentRoll(st)}</p>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                          {cfg.roomNo} - {cfg.bedNo}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                            {isBn ? 'সক্রিয়' : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => handleToggleMeal(st.id, 'breakfast')}
                            className={`w-7 h-7 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer ${
                              cfg.breakfast ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {cfg.breakfast ? <Check size={14} /> : <X size={14} />}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => handleToggleMeal(st.id, 'lunch')}
                            className={`w-7 h-7 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer ${
                              cfg.lunch ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {cfg.lunch ? <Check size={14} /> : <X size={14} />}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => handleToggleMeal(st.id, 'dinner')}
                            className={`w-7 h-7 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer ${
                              cfg.dinner ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {cfg.dinner ? <Check size={14} /> : <X size={14} />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-TAB 6: ISLAMIC WELFARE, ZAKAT & LILLAH */}
      {/* ========================================================================= */}
      {activeSubTab === 'islamic_welfare' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Fund Balances Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
 <div className="bg-emerald-800 text-white p-5 rounded-3xl border border-emerald-700/40">
              <span className="text-xs font-bold text-emerald-200 uppercase tracking-wide block">
                {isBn ? 'যাকাত ও ফিতরা তহবিল স্থিতি' : 'Zakat & Fitra Fund'}
              </span>
              <span className="text-3xl font-black text-white mt-1 block">
                ৳{formatNumber(welfareFunds.zakatBalance, language)}
              </span>
              <p className="text-[11px] text-emerald-200/80 mt-1">
                {isBn ? 'আদায়:' : 'In:'} ৳{formatNumber(welfareFunds.zakatIncome, language)} • {isBn ? 'বণ্টন:' : 'Disbursed:'} ৳{formatNumber(welfareFunds.zakatExpense, language)}
              </p>
            </div>

 <div className="bg-indigo-800 text-white p-5 rounded-3xl border border-indigo-700/40">
              <span className="text-xs font-bold text-indigo-200 uppercase tracking-wide block">
                {isBn ? 'সাধারণ ছাত্রকল্যাণ ও উপবৃত্তি তহবিল' : 'Student Welfare & Stipend Fund'}
              </span>
              <span className="text-3xl font-black text-white mt-1 block">
                ৳{formatNumber(welfareFunds.orphanBalance, language)}
              </span>
              <p className="text-[11px] text-indigo-200/80 mt-1">
                {isBn ? 'আদায়:' : 'In:'} ৳{formatNumber(welfareFunds.orphanIncome, language)} • {isBn ? 'ব্যয়:' : 'Disbursed:'} ৳{formatNumber(welfareFunds.orphanExpense, language)}
              </p>
            </div>

 <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide block">
                  {isBn ? 'উপবৃত্তি ও সহায়তা গ্রহণকারী শিক্ষার্থী' : 'Stipend Beneficiaries'}
                </span>
                <span className="text-3xl font-black text-slate-900 dark:text-white mt-1 block">
                  {formatNumber(welfareBeneficiaries.length, language)} {isBn ? 'জন' : ''}
                </span>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsDisburseModalOpen(true)}
                className="w-full mt-3 bg-teal-600 hover:bg-teal-700 gap-1.5 text-xs rounded-xl"
              >
                <HeartHandshake size={14} />
                <span>{isBn ? 'নতুন অনুদান বা বৃত্তি বিতরণ' : 'Disburse Grant'}</span>
              </Button>
            </div>

          </div>

          {/* Welfare Beneficiaries Roster */}
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                {isBn ? 'এতিম ও দুঃস্থ শিক্ষার্থী অনুদান রেজিস্টার' : 'Welfare Beneficiaries Ledger'}
              </span>
              <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 text-xs rounded-xl">
                <Printer size={13} />
                <span>{isBn ? 'কল্যাণ খতিয়ান প্রিন্ট' : 'Print Ledger'}</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px]">
                    <th className="py-3 px-4">{isBn ? 'শিক্ষার্থী' : 'Student'}</th>
                    <th className="py-3 px-4">{isBn ? 'শ্রেণিবিভাগ' : 'Category'}</th>
                    <th className="py-3 px-4">{isBn ? 'দাতা / স্পনসর' : 'Sponsor / Donor'}</th>
                    <th className="py-3 px-4">{isBn ? 'মাসিক অনুদান' : 'Monthly Stipend'}</th>
                    <th className="py-3 px-4">{isBn ? 'অনুমোদন তারিখ' : 'Approved Date'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {welfareBeneficiaries.map(ben => {
                    const st = students.find(s => s.id === ben.studentId);
                    return (
                      <tr key={ben.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50/50">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {st ? (isBn && st.nameBn ? st.nameBn : st.name) : 'শিক্ষার্থী'}
                          <p className="text-[11px] font-normal text-slate-400 dark:text-slate-500">{st?.classLevel} • রোল: {getStudentRoll(st)}</p>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-300">
                            {ben.category === 'orphan' ? (isBn ? 'এতিম তালিব-এ ইলম' : 'Orphan') :
                             ben.category === 'needy' ? (isBn ? 'দুঃস্থ ও অসচ্ছল' : 'Needy') :
                             (isBn ? 'মেধাবী হাফেজ বৃত্তি' : 'Hifz Stipend')}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                          {ben.sponsorName || '—'}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white font-mono">
                          ৳{formatNumber(ben.monthlyStipend, language)}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          {ben.approvedDate}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Disburse Modal */}
          {isDisburseModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="font-bold text-base text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <HeartHandshake size={18} className="text-teal-600 dark:text-teal-400" />
                    <span>{isBn ? 'নতুন ছাত্রকল্যাণ ও উপবৃত্তি অনুদান বিতরণ' : 'Disburse Student Welfare / Stipend'}</span>
                  </h3>
                  <button onClick={() => setIsDisburseModalOpen(false)} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleDisburseStipend} className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'উপকারভোগী শিক্ষার্থী' : 'Beneficiary Student'}</label>
                    <select
                      value={disburseForm.studentId}
                      onChange={(e) => setDisburseForm({ ...disburseForm, studentId: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl"
                    >
                      {students.map(s => (
                        <option key={s.id} value={s.id}>{isBn && s.nameBn ? s.nameBn : s.name} ({s.classLevel})</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'তহবিল উৎস' : 'Fund Source'}</label>
                      <select
                        value={disburseForm.fund}
                        onChange={(e) => setDisburseForm({ ...disburseForm, fund: e.target.value as any })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl"
                      >
                        <option value="ZAKAT">{isBn ? 'ছাত্রকল্যাণ ও উপবৃত্তি তহবিল' : 'Student Welfare & Stipend'}</option>
                        <option value="ORPHAN_AID">{isBn ? 'মেধাবৃত্তি ও দরিদ্র সহায়তা তহবিল' : 'Merit & Need Aid'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'অনুদানের পরিমাণ (৳)' : 'Amount (BDT)'}</label>
                      <input
                        type="number"
                        value={disburseForm.amount}
                        onChange={(e) => setDisburseForm({ ...disburseForm, amount: Number(e.target.value) })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-200 block mb-1">{isBn ? 'অনুদানের বিবরণ' : 'Description / Purpose'}</label>
                    <input
                      type="text"
                      value={disburseForm.purpose}
                      onChange={(e) => setDisburseForm({ ...disburseForm, purpose: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl"
                    />
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setIsDisburseModalOpen(false)}>
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="bg-teal-600 hover:bg-teal-700">
                      {isBn ? 'ভাউচার পাস ও বিতরণ' : 'Confirm Disbursement'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </div>
      )}

    </div>
  );
};
