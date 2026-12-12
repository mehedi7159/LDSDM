import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Subject, AcademicTeacher, ClassSubjectAssignment, TeacherSubjectAssignment, ClassTeacherAssignment } from '../types';
import { Button } from './ui/Button';
import {
  Plus,
  Trash2,
  Edit2,
  X,
  FileText,
  Search,
  BookOpen,
  UserCheck,
  Layers,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Archive,
  Users,
  GraduationCap,
  Calendar
} from 'lucide-react';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { UnconfirmedBadge } from './ui/UnconfirmedBadge';
import { SUBJECTS_CLOUD_FAILURE_MESSAGE, RETRY_LABEL } from '../services/cloudConfirm';
import { BlankMarksheetView } from './BlankMarksheetView';
import { getTeacherSubjects, getTeacherClasses } from '../services/academicCoreService';

export type ManagerTab = 'directory' | 'class_assignment' | 'teacher_assignment' | 'exam_assignment' | 'blank_marksheet';

interface SubjectManagerProps {
  initialTab?: ManagerTab;
}

export const SubjectManager: React.FC<SubjectManagerProps> = ({ initialTab = 'directory' }) => {
  const { 
    subjects,
    addSubject,
    updateSubject,
    archiveSubject,
    deleteSubject,
    confirmSubjectsCloudSync,
    isRecordUnconfirmed,
    classes, 
    sections,
    academicYears,
    teachers,
    addTeacher,
    updateTeacher,
    classSubjectAssignments,
    assignSubjectToClass,
    updateClassSubjectAssignment,
    archiveClassSubjectAssignment,
    teacherSubjectAssignments,
    assignTeacherToSubject,
    archiveTeacherSubjectAssignment,
    classTeacherAssignments,
    assignClassTeacher,
    archiveClassTeacherAssignment,
    exams, 
    t, 
    language 
  } = useApp();

  const [tab, setTab] = useState<ManagerTab>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);
  const [selectedClass, setSelectedClass] = useState<string>(classes[0]?.name || '');
  const [selectedYearId, setSelectedYearId] = useState<string>(academicYears.find(y => y.isCurrent)?.id || academicYears[0]?.id || '');
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || '');
  const [focusedSubjectId, setFocusedSubjectId] = useState<string>('ALL');
  
  // Search & Filter state for Directory
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Teacher Assignment View Mode: Teacher-Centric vs Class-Centric
  const [teacherViewMode, setTeacherViewMode] = useState<'by_teacher' | 'by_class'>('by_class');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(teachers[0]?.id || '');
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);

  // Subject Form Editing State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [subjectToDelete, setSubjectToDelete] = useState<Subject | null>(null);

  // 7 Nov 2026 Job 2 (instant save): background-confirm state. The
  // pending list is what Retry re-confirms; the banner hides once
  // isRecordUnconfirmed turns false for the saved record.
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);
  const [pendingSubjectSave, setPendingSubjectSave] = useState<Subject[] | null>(null);
  const [pendingSubjectId, setPendingSubjectId] = useState<string | null>(null);
  const [pendingSubjectError, setPendingSubjectError] = useState<string | null>(null);
  const [isRetryingSubject, setIsRetryingSubject] = useState(false);
  const [subjectSaveNote, setSubjectSaveNote] = useState(false);
  
  const [newSubject, setNewSubject] = useState<Omit<Subject, 'id'>>({
    name: '',
    nameBn: '',
    code: '',
    category: 'General',
    type: 'Core',
    classLevel: selectedClass,
    examIds: [],
    fullMarks: 100,
    passMarks: 33,
    isOptional: false,
    isFourthSubject: false,
    order: 0,
    hasCQ: false,
    cqMarks: 70,
    cqPassMarks: 23,
    hasMCQ: false,
    mcqMarks: 30,
    mcqPassMarks: 10,
    hasPractical: false,
    practicalMarks: 25,
    practicalPassMarks: 8,
    status: 'ACTIVE',
    group: ''
  });

  // Quick Teacher Form State
  const [newTeacherData, setNewTeacherData] = useState<Omit<AcademicTeacher, 'id'>>({
    name: '',
    nameBn: '',
    employeeCode: '',
    designation: 'Assistant Teacher',
    email: '',
    phone: '',
    status: 'ACTIVE'
  });

  // Keep selectedClass synchronized
  useEffect(() => {
    if (classes.length > 0 && !classes.some(c => c.name === selectedClass || c.id === selectedClass)) {
      setSelectedClass(classes[0].name);
    }
  }, [classes]);

  useEffect(() => {
    setNewSubject(prev => ({ ...prev, classLevel: selectedClass }));
  }, [selectedClass]);

  // Auto-calculate full marks and pass marks when components change
  useEffect(() => {
    if (newSubject.hasCQ || newSubject.hasMCQ || newSubject.hasPractical) {
      let totalFull = 0;
      let totalPass = 0;
      if (newSubject.hasCQ) {
        totalFull += (newSubject.cqMarks || 0);
        totalPass += (newSubject.cqPassMarks || 0);
      }
      if (newSubject.hasMCQ) {
        totalFull += (newSubject.mcqMarks || 0);
        totalPass += (newSubject.mcqPassMarks || 0);
      }
      if (newSubject.hasPractical) {
        totalFull += (newSubject.practicalMarks || 0);
        totalPass += (newSubject.practicalPassMarks || 0);
      }
      setNewSubject(prev => ({ ...prev, fullMarks: totalFull, passMarks: totalPass }));
    }
  }, [
    newSubject.hasCQ, 
    newSubject.cqMarks, 
    newSubject.cqPassMarks, 
    newSubject.hasMCQ, 
    newSubject.mcqMarks, 
    newSubject.mcqPassMarks,
    newSubject.hasPractical,
    newSubject.practicalMarks,
    newSubject.practicalPassMarks
  ]);

  // Filtered directory subjects
  const filteredSubjects = subjects
    .filter(s => {
      const matchClass = selectedClass === 'ALL' || !selectedClass || s.classLevel === selectedClass;
      const matchStatus = statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? s.status !== 'INACTIVE' : s.status === 'INACTIVE');
      const matchCategory = categoryFilter === 'ALL' || s.category === categoryFilter;
      const matchSearch = !searchQuery || 
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.nameBn && s.nameBn.includes(searchQuery)) ||
        (s.code && s.code.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchClass && matchStatus && matchCategory && matchSearch;
    })
    .sort((a, b) => a.order - b.order);

  const handleSubmitSubject = (e: React.FormEvent) => {
    e.preventDefault();
    setSubjectFormError(null);
    // 7 Nov 2026 Job 2: the handler used to have NO validation check at
    // all — an empty name sailed into the builder and the raw fallback
    // saved it. Validate here (same bounds the builder enforces); the
    // builder's own refusal (e.g. duplicate name/code) is shown below.
    if (!newSubject.name?.trim()) {
      setSubjectFormError(language === 'bn' ? 'বিষয়ের নাম আবশ্যক — নাম না দিলে সংরক্ষণ হবে না।' : 'Subject name is required.');
      return;
    }
    const fullMarks = Number(newSubject.fullMarks);
    const passMarks = Number(newSubject.passMarks);
    if (isNaN(fullMarks) || fullMarks < 1 || fullMarks > 1000) {
      setSubjectFormError(language === 'bn' ? 'পূর্ণমান ১ থেকে ১০০০ এর মধ্যে হতে হবে।' : 'Full marks must be between 1 and 1000.');
      return;
    }
    if (isNaN(passMarks) || passMarks < 0 || passMarks > fullMarks) {
      setSubjectFormError(language === 'bn' ? 'পাস মার্ক ০ থেকে পূর্ণমানের মধ্যে হতে হবে।' : 'Pass marks must be between 0 and full marks.');
      return;
    }

    // Job 2 (instant save, Job 0 pattern): the local mutation applies
    // and the form resets at once; the cloud confirm runs in the
    // BACKGROUND via confirmSubjectsCloudSync. On failure the payload is
    // queued, the subject shows the amber 'cloud-এ যায়নি' badge, and
    // the banner below offers Retry. A builder refusal saves nothing
    // and keeps the form open with the real reason.
    let saved: { subject: Subject | null; subjects: Subject[]; error?: string };
    if (editingId) {
      saved = updateSubject({ ...newSubject, id: editingId });
    } else {
      saved = addSubject({ ...newSubject, classLevel: selectedClass, order: filteredSubjects.length + 1 });
    }
    if (saved.error || !saved.subject) {
      setSubjectFormError(saved.error || SUBJECTS_CLOUD_FAILURE_MESSAGE);
      return;
    }
    const savedSubjectId = saved.subject.id;
    const nextSubjects = saved.subjects;
    setEditingId(null);

    setNewSubject({
      name: '',
      nameBn: '',
      code: '',
      category: 'General',
      type: 'Core',
      classLevel: selectedClass,
      examIds: [],
      fullMarks: 100,
      passMarks: 33,
      isOptional: false,
      isFourthSubject: false,
      order: 0,
      hasCQ: false,
      cqMarks: 70,
      cqPassMarks: 23,
      hasMCQ: false,
      mcqMarks: 30,
      mcqPassMarks: 10,
      hasPractical: false,
      practicalMarks: 25,
      practicalPassMarks: 8,
      status: 'ACTIVE',
      group: ''
    });
    setSubjectSaveNote(true);
    setTimeout(() => setSubjectSaveNote(false), 2000);
    confirmSubjectsInBackground(nextSubjects, savedSubjectId);
  };

  // Plain-language confirm failure: a timeout (slow connection) says so
  // explicitly instead of the generic cloud message.
  const subjectConfirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (language === 'bn' ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || SUBJECTS_CLOUD_FAILURE_MESSAGE));

  const confirmSubjectsInBackground = (nextSubjects: Subject[], savedSubjectId: string) => {
    void confirmSubjectsCloudSync(nextSubjects).then((confirmResult) => {
      if (!confirmResult.success) {
        setPendingSubjectSave(nextSubjects);
        setPendingSubjectId(savedSubjectId);
        setPendingSubjectError(subjectConfirmErrorMessage(confirmResult));
      }
    }).catch((err) => {
      console.error('Background subject cloud confirm failed:', err);
      setPendingSubjectSave(nextSubjects);
      setPendingSubjectId(savedSubjectId);
      setPendingSubjectError(SUBJECTS_CLOUD_FAILURE_MESSAGE);
    });
  };

  // Retry re-confirms the still-local save (no re-save needed). The
  // Diagnostics queue Retry covers the same payload, so whichever path
  // lands first clears the badge.
  const retrySubjectSave = async () => {
    if (!pendingSubjectSave || isRetryingSubject) return;
    setIsRetryingSubject(true);
    try {
      const result = await confirmSubjectsCloudSync(pendingSubjectSave);
      if (result.success) {
        setPendingSubjectSave(null);
        setPendingSubjectId(null);
        setPendingSubjectError(null);
      } else {
        setPendingSubjectError(subjectConfirmErrorMessage(result));
      }
    } finally {
      setIsRetryingSubject(false);
    }
  };

  const handleEditSubject = (subject: Subject) => {
    setNewSubject(subject);
    setEditingId(subject.id);
    setSelectedClass(subject.classLevel);
  };

  const handleCancelSubject = () => {
    setEditingId(null);
    setNewSubject({
      name: '',
      nameBn: '',
      code: '',
      category: 'General',
      type: 'Core',
      classLevel: selectedClass,
      examIds: [],
      fullMarks: 100,
      passMarks: 33,
      isOptional: false,
      isFourthSubject: false,
      order: 0,
      hasCQ: false,
      cqMarks: 70,
      cqPassMarks: 23,
      hasMCQ: false,
      mcqMarks: 30,
      mcqPassMarks: 10,
      hasPractical: false,
      practicalMarks: 25,
      practicalPassMarks: 8,
      status: 'ACTIVE',
      group: ''
    });
  };

  const handleAddTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacherData.name.trim()) return;
    addTeacher(newTeacherData);
    setNewTeacherData({
      name: '',
      nameBn: '',
      employeeCode: '',
      designation: 'Assistant Teacher',
      email: '',
      phone: '',
      status: 'ACTIVE'
    });
    setIsTeacherModalOpen(false);
  };

  const toggleSubjectExam = (subject: Subject) => {
    const currentExamIds = subject.examIds || [];
    const isAssigned = currentExamIds.includes(selectedExamId);
    let newExamIds;
    if (isAssigned) {
      newExamIds = currentExamIds.filter(id => id !== selectedExamId);
    } else {
      newExamIds = [...currentExamIds, selectedExamId];
    }
    // Job 2: the exam toggle is a subject edit too — a refused update
    // shows its reason instead of flipping silently, and a successful
    // one gets the same background cloud confirm as the form save.
    const saved = updateSubject({ ...subject, examIds: newExamIds });
    if (saved.error || !saved.subject) {
      setSubjectFormError(saved.error || SUBJECTS_CLOUD_FAILURE_MESSAGE);
      return;
    }
    setSubjectFormError(null);
    confirmSubjectsInBackground(saved.subjects, saved.subject.id);
  };

  // সব বিষয় একসাথে যোগ (12 Dec 2026, সাগরের নির্দেশ): এই শ্রেণির
  // সব বিষয়, বা সব শ্রেণির সব বিষয় — এক চাপে। শুধু যোগ হয়: যেগুলো
  // আগেই পরীক্ষায় আছে সেগুলো বাদ (skip), কিছু মুছে না। Cloud confirm
  // একবারই, পুরো জমা তালিকা দিয়ে।
  const handleAddAllSubjectsToExam = (scope: 'class' | 'all') => {
    if (!selectedExamId) return;
    const targets = subjects.filter(
      (sub) => sub.status !== 'INACTIVE' &&
        (scope === 'all' || sub.classLevel === selectedClass) &&
        !(sub.examIds || []).includes(selectedExamId),
    );
    let nextSubjects = subjects;
    let lastSavedId = '';
    let firstError = '';
    for (const sub of targets) {
      const saved = updateSubject({
        ...sub,
        examIds: [...(sub.examIds || []), selectedExamId],
      });
      if (saved.error || !saved.subject) {
        if (!firstError) firstError = saved.error || SUBJECTS_CLOUD_FAILURE_MESSAGE;
      } else {
        const savedSubject = saved.subject;
        nextSubjects = nextSubjects.map((x) => (x.id === savedSubject.id ? savedSubject : x));
        lastSavedId = savedSubject.id;
      }
    }
    if (lastSavedId) confirmSubjectsInBackground(nextSubjects, lastSavedId);
    setSubjectFormError(firstError || null);
  };

  // Find class sections
  const currentClassObj = classes.find(c => c.name === selectedClass || c.id === selectedClass);
  const classSections = currentClassObj ? sections.filter(s => s.classId === currentClassObj.id || s.classId === currentClassObj.name) : [];

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-gray-100 dark:border-slate-800">
        <div>
          <h2 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <BookOpen className="text-[var(--color-brand)] dark:text-teal-300" size={26} />
            {language === 'bn' ? 'একাডেমিক বিষয় ও শিক্ষক বণ্টন' : 'Academic Subjects & Teacher Assignment'}
          </h2>
        </div>

        <div className="bg-gray-100 dark:bg-slate-800 p-1.5 rounded-xl flex flex-wrap gap-1 w-full md:w-auto">
          <button 
            onClick={() => { setTab('directory'); setFocusedSubjectId('ALL'); }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer ${tab === 'directory' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white'}`}
          >
            <BookOpen size={16} />
            {language === 'bn' ? 'বিষয় তালিকা' : 'Subject Catalog'}
          </button>
          <button 
            onClick={() => { setTab('class_assignment'); setFocusedSubjectId('ALL'); }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer ${tab === 'class_assignment' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white'}`}
          >
            <Layers size={16} />
            {language === 'bn' ? 'শ্রেণীভিত্তিক নির্ধারণ' : 'Class Assignment'}
          </button>
          <button 
            onClick={() => { setTab('teacher_assignment'); setFocusedSubjectId('ALL'); }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer ${tab === 'teacher_assignment' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white'}`}
          >
            <UserCheck size={16} />
            {language === 'bn' ? 'শিক্ষক দায়িত্ব বণ্টন' : 'Teacher Assignment'}
          </button>
          <button 
            onClick={() => { setTab('exam_assignment'); setFocusedSubjectId('ALL'); }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer ${tab === 'exam_assignment' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white'}`}
          >
            <Calendar size={16} />
            {language === 'bn' ? 'পরীক্ষায় নির্ধারণ' : 'Exam Setup'}
          </button>
          <button 
            onClick={() => { setTab('blank_marksheet'); setFocusedSubjectId('ALL'); }}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer ${tab === 'blank_marksheet' ? 'bg-emerald-600 text-white' : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'}`}
          >
            <FileText size={16} />
            {language === 'bn' ? 'নম্বর ফর্দ' : 'Blank Mark Sheet'}
          </button>
        </div>
      </div>

      {/* Job 2 (instant save): a builder refusal shows its reason here;
          a failed background cloud confirm leaves the subject queued
          with its amber badge — Retry re-confirms the still-local save.
          The banners hide once the payload lands. */}
      {subjectFormError && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-xs sm:text-sm font-semibold flex items-start gap-2">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span className="flex-1 min-w-0">{subjectFormError}</span>
          <button type="button" onClick={() => setSubjectFormError(null)} className="shrink-0 text-rose-500 hover:text-rose-700 cursor-pointer" aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
      {pendingSubjectSave && pendingSubjectId && isRecordUnconfirmed('subjects', pendingSubjectId) && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl text-xs sm:text-sm flex items-start gap-2.5">
          <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 leading-relaxed">
            <p className="font-semibold">{pendingSubjectError || SUBJECTS_CLOUD_FAILURE_MESSAGE}</p>
            <p className="text-amber-800 dark:text-amber-300">{language === 'bn' ? 'তথ্যটি এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'The record is saved on this device — it has not reached the cloud yet.'}</p>
          </div>
          <button type="button" onClick={retrySubjectSave} disabled={isRetryingSubject} className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed">{RETRY_LABEL}</button>
        </div>
      )}
      {subjectSaveNote && !pendingSubjectSave && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{language === 'bn' ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 1: SUBJECT DIRECTORY & CATALOG                            */}
      {/* ------------------------------------------------------------- */}
      {tab === 'directory' && (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-gray-100 dark:border-slate-800 flex flex-wrap gap-4 items-center justify-between">
            <div className="flex flex-wrap gap-3 items-center flex-1 min-w-[280px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 text-gray-400 dark:text-slate-500" size={16} />
                <input
                  type="text"
                  placeholder={language === 'bn' ? 'বিষয় খুঁজুন (নাম বা কোড)...' : 'Search subjects by name or code...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-gray-200 dark:border-slate-700 rounded-lg text-sm bg-gray-50 dark:bg-slate-800/60 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[var(--color-brand-ring)] transition-colors"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('selectClass')}:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={selectedClass}
                  onChange={(e) => {
                    setSelectedClass(e.target.value);
                    handleCancelSubject();
                  }}
                >
                  <option value="ALL">{language === 'bn' ? 'সকল শ্রেণী (All Classes)' : 'All Classes'}</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.name}>{language === 'bn' ? (c.displayName || c.nameBn || c.name) : c.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">স্ট্যাটাস:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                >
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">সক্রিয় (Active)</option>
                  <option value="INACTIVE">নিষ্ক্রিয় (Inactive)</option>
                </select>
              </div>
            </div>

            <div className="text-xs font-bold text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-lg border border-gray-100 dark:border-slate-800">
              {language === 'bn' ? `মোট বিষয়: ${filteredSubjects.length}` : `Total: ${filteredSubjects.length} subjects`}
            </div>
          </div>

          {/* Catalog Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Subjects Table */}
            <div className="lg:col-span-2 space-y-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-gray-100 dark:border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 dark:bg-slate-800/60 border-b border-gray-200 dark:border-slate-700">
                    <tr>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200 w-12">{t('order')}</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200">{t('subjectName')}</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200">শ্রেণী</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200 text-center">{t('fullMarks')}</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200 text-center">{t('passMarks')}</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200 text-center">{t('type')}</th>
                      <th className="px-4 py-3 font-semibold text-gray-700 dark:text-slate-200 text-right">{t('actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {filteredSubjects.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-gray-400 dark:text-slate-500">
                          {language === 'bn' ? 'কোন বিষয় পাওয়া যায়নি।' : 'No subjects found.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSubjects.map((sub) => {
                        const isInactive = sub.status === 'INACTIVE';
                        return (
                          <tr key={sub.id} className={`${editingId === sub.id ? 'bg-[var(--color-brand-light)] dark:bg-teal-950/50' : 'hover:bg-gray-50/70 dark:hover:bg-slate-800/60/70'} ${isInactive ? 'opacity-60 bg-gray-50 dark:bg-slate-800/60' : ''}`}>
                            <td className="px-4 py-3 font-mono text-xs text-gray-500 dark:text-slate-400">{sub.order}</td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-gray-900 dark:text-white font-bangla flex items-center gap-1.5">
                                {sub.code && (
                                  <span className="text-[10px] font-mono bg-[var(--color-brand-light)] dark:bg-teal-950/50 text-[var(--color-brand)] dark:text-teal-300 px-1.5 py-0.5 rounded font-bold">
                                    {sub.code}
                                  </span>
                                )}
                                {language === 'bn' ? (sub.nameBn || sub.name) : sub.name}
                                {sub.group && <span className="text-[10px] bg-purple-100 dark:bg-purple-900/50 text-purple-800 dark:text-purple-300 px-1.5 py-0.2 rounded font-bold uppercase">{sub.group}</span>}
                              </div>
                              {/* Job 2: background cloud confirm failed — local-only until retry. */}
                              {isRecordUnconfirmed('subjects', sub.id) && (
                                <UnconfirmedBadge isBn={language === 'bn'} />
                              )}
                              <div className="text-[11px] text-gray-400 dark:text-slate-500 flex flex-wrap gap-2 mt-0.5">
                                {sub.hasCQ && <span>CQ: {sub.cqMarks} ({sub.cqPassMarks})</span>}
                                {sub.hasMCQ && <span>MCQ: {sub.mcqMarks} ({sub.mcqPassMarks})</span>}
                                {sub.hasPractical && <span>ব্যবহারিক: {sub.practicalMarks} ({sub.practicalPassMarks})</span>}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-gray-600 dark:text-slate-300">{sub.classLevel || 'General'}</td>
                            <td className="px-4 py-3 text-center font-bold text-gray-800 dark:text-slate-100">{sub.fullMarks}</td>
                            <td className="px-4 py-3 text-center font-bold text-emerald-700 dark:text-emerald-400">{sub.passMarks}</td>
                            <td className="px-4 py-3 text-center">
                              {sub.isOptional ? (
                                <span className="text-[11px] bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-400 px-2 py-0.5 rounded-full font-bold">ঐচ্ছিক</span>
                              ) : (
                                <span className="text-[11px] bg-[var(--color-brand-light)] dark:bg-teal-950/50 text-[var(--color-brand)] dark:text-teal-300 px-2 py-0.5 rounded-full font-bold">আবশ্যিক</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button 
                                  onClick={() => {
                                    setSelectedClass(sub.classLevel);
                                    setFocusedSubjectId(sub.id);
                                    setTab('blank_marksheet');
                                  }}
                                  className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 p-1 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded cursor-pointer transition-colors"
                                  title={language === 'bn' ? 'নম্বর ফর্দ দেখুন' : 'View Marksheet'}
                                >
                                  <FileText size={15} />
                                </button>
                                <button 
                                  onClick={() => handleEditSubject(sub)} 
                                  className="text-[var(--color-brand)] dark:text-teal-300 hover:text-[var(--color-brand)] dark:hover:text-teal-300 p-1 hover:bg-[var(--color-brand-light)] dark:hover:bg-teal-950/50 rounded cursor-pointer transition-colors" 
                                  title="Edit"
                                >
                                  <Edit2 size={15} />
                                </button>
                                <button 
                                  onClick={() => archiveSubject(sub.id)} 
                                  className="text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 p-1 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded cursor-pointer transition-colors" 
                                  title={isInactive ? 'Activate' : 'Deactivate / Archive'}
                                >
                                  <Archive size={15} />
                                </button>
                                <button 
                                  onClick={() => setSubjectToDelete(sub)} 
                                  className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-400 p-1 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer transition-colors" 
                                  title="Delete to trash"
                                >
                                  <Trash2 size={15} />
                                </button>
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

            {/* Create / Edit Subject Form */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-gray-100 dark:border-slate-800 h-fit">
              <div className="flex justify-between items-center mb-4 pb-2 border-b border-gray-100 dark:border-slate-800">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  {editingId ? <Edit2 size={16} className="text-[var(--color-brand)] dark:text-teal-300" /> : <Plus size={16} className="text-[var(--color-brand)] dark:text-teal-300" />}
                  {editingId ? t('update') : (language === 'bn' ? 'নতুন বিষয় তৈরি' : 'Add New Subject')}
                </h3>
                {editingId && (
                  <button onClick={handleCancelSubject} className="text-xs text-red-500 dark:text-red-400 flex items-center hover:underline cursor-pointer">
                    <X size={13} className="mr-0.5"/> Cancel
                  </button>
                )}
              </div>

              <form onSubmit={handleSubmitSubject} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">{t('subjectName')} (English / Standard) *</label>
                  <input 
                    required 
                    type="text" 
                    className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-[var(--color-brand-ring)]" 
                    value={newSubject.name} 
                    onChange={e => setNewSubject({...newSubject, name: e.target.value})} 
                    placeholder="e.g. Mathematics / Hadith Sharif"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">{t('subjectName')} (বাংলা নাম)</label>
                  <input 
                    type="text" 
                    className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white font-bangla focus:ring-2 focus:ring-[var(--color-brand-ring)]" 
                    value={newSubject.nameBn || ''} 
                    onChange={e => setNewSubject({...newSubject, nameBn: e.target.value})} 
                    placeholder="যেমন: গণিত / হাদিস শরীফ"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">বিষয় কোড (Code)</label>
                    <input 
                      type="text" 
                      className="w-full border rounded-lg p-2 text-sm font-mono bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-[var(--color-brand-ring)] uppercase" 
                      value={newSubject.code || ''} 
                      onChange={e => setNewSubject({...newSubject, code: e.target.value.toUpperCase()})} 
                      placeholder="e.g. 109 / AR-101"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">ক্যাটাগরি</label>
                    <select 
                      className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                      value={newSubject.category || 'General'}
                      onChange={e => setNewSubject({...newSubject, category: e.target.value as any})}
                    >
                      <option value="General">সাধারণ (General)</option>
                      <option value="Islamic">ইসলামিক / মাদ্রাসা (Islamic)</option>
                      <option value="Science">বিজ্ঞান (Science)</option>
                      <option value="Language">ভাষা ও সাহিত্য (Language)</option>
                      <option value="Commerce">ব্যবসায় শিক্ষা (Commerce)</option>
                      <option value="Vocational">ভোকেশনাল (Vocational)</option>
                    </select>
                  </div>
                </div>

                {/* Mark Components Checkboxes */}
                <div className="bg-gray-50 dark:bg-slate-800/60 p-3 rounded-lg border border-gray-100 dark:border-slate-800 space-y-2">
                  <span className="text-xs font-bold text-gray-700 dark:text-slate-200 block">নম্বর উপাদান (Mark Components):</span>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={newSubject.hasCQ} 
                        onChange={e => setNewSubject({...newSubject, hasCQ: e.target.checked})}
                        className="rounded text-[var(--color-brand)] dark:text-teal-300 focus:ring-[var(--color-brand-ring)]"
                      />
                      CQ (সৃজনশীল)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={newSubject.hasMCQ} 
                        onChange={e => setNewSubject({...newSubject, hasMCQ: e.target.checked})}
                        className="rounded text-[var(--color-brand)] dark:text-teal-300 focus:ring-[var(--color-brand-ring)]"
                      />
                      MCQ (নৈর্ব্যক্তিক)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={newSubject.hasPractical} 
                        onChange={e => setNewSubject({...newSubject, hasPractical: e.target.checked})}
                        className="rounded text-[var(--color-brand)] dark:text-teal-300 focus:ring-[var(--color-brand-ring)]"
                      />
                      ব্যবহারিক (Practical)
                    </label>
                  </div>

                  {newSubject.hasCQ && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 dark:border-slate-700">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">CQ পূর্ণমান</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.cqMarks ?? 70} 
                          onChange={e => setNewSubject({...newSubject, cqMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">CQ পাস মার্ক</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.cqPassMarks ?? 23} 
                          onChange={e => setNewSubject({...newSubject, cqPassMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                    </div>
                  )}

                  {newSubject.hasMCQ && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 dark:border-slate-700">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">MCQ পূর্ণমান</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.mcqMarks ?? 30} 
                          onChange={e => setNewSubject({...newSubject, mcqMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">MCQ পাস মার্ক</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.mcqPassMarks ?? 10} 
                          onChange={e => setNewSubject({...newSubject, mcqPassMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                    </div>
                  )}

                  {newSubject.hasPractical && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 dark:border-slate-700">
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">ব্যবহারিক পূর্ণমান</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.practicalMarks ?? 25} 
                          onChange={e => setNewSubject({...newSubject, practicalMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-slate-300">ব্যবহারিক পাস</label>
                        <input 
                          type="number" 
                          className="w-full border rounded p-1.5 text-xs bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                          value={newSubject.practicalPassMarks ?? 8} 
                          onChange={e => setNewSubject({...newSubject, practicalPassMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">{t('fullMarks')} *</label>
                    <input 
                      type="number" 
                      className="w-full border rounded-lg p-2 text-sm bg-gray-50 dark:bg-slate-800/60 text-gray-900 dark:text-white font-bold" 
                      value={newSubject.fullMarks ?? 100} 
                      readOnly={newSubject.hasCQ || newSubject.hasMCQ || newSubject.hasPractical}
                      onChange={e => setNewSubject({...newSubject, fullMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">{t('passMarks')} *</label>
                    <input 
                      type="number" 
                      className="w-full border rounded-lg p-2 text-sm bg-gray-50 dark:bg-slate-800/60 text-gray-900 dark:text-white font-bold" 
                      value={newSubject.passMarks ?? 33}
                      readOnly={newSubject.hasCQ || newSubject.hasMCQ || newSubject.hasPractical}
                      onChange={e => setNewSubject({...newSubject, passMarks: e.target.value === '' ? 0 : parseInt(e.target.value)})} 
                    />
                  </div>
                </div>

                <div className="flex items-center gap-4 py-1">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-slate-200 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={newSubject.isOptional} 
                      onChange={e => setNewSubject({...newSubject, isOptional: e.target.checked})}
                      className="rounded text-[var(--color-brand)] dark:text-teal-300"
                    />
                    ঐচ্ছিক বিষয় (Optional)
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-slate-200 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={newSubject.isFourthSubject} 
                      onChange={e => setNewSubject({...newSubject, isFourthSubject: e.target.checked})}
                      className="rounded text-[var(--color-brand)] dark:text-teal-300"
                    />
                    ৪র্থ বিষয় (4th Subject)
                  </label>
                </div>

                <Button type="submit" className="w-full py-2.5 font-bold">
                  {editingId ? <Edit2 size={16} className="mr-2" /> : <Plus size={16} className="mr-2" />} 
                  {editingId ? t('update') : (language === 'bn' ? 'বিষয় সংরক্ষণ করুন' : 'Save Subject')}
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 2: CLASS-SUBJECT ASSIGNMENT                               */}
      {/* ------------------------------------------------------------- */}
      {tab === 'class_assignment' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-gray-100 dark:border-slate-800 space-y-6">
          <div className="flex flex-wrap gap-4 items-center justify-between pb-4 border-b border-gray-100 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Layers className="text-[var(--color-brand)] dark:text-teal-300" size={20} />
                {language === 'bn' ? 'শ্রেণীতে বিষয় নির্ধারণ' : 'Class-Subject Assignment'}
              </h3>
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">শিক্ষাবর্ষ:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={selectedYearId}
                  onChange={(e) => setSelectedYearId(e.target.value)}
                >
                  {academicYears.map(y => (
                    <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('selectClass')}:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.name}>{language === 'bn' ? (c.displayName || c.nameBn || c.name) : c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Assignment Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {subjects.filter(s => s.status !== 'INACTIVE').map(subject => {
              const currentClassObj = classes.find(c => c.name === selectedClass || c.id === selectedClass);
              const targetClassId = currentClassObj?.id || selectedClass;
              const assignment = classSubjectAssignments.find(
                a => a.subjectId === subject.id && 
                     (a.classId === targetClassId || a.classId === selectedClass) &&
                     (!selectedYearId || a.academicYearId === selectedYearId) &&
                     a.status === 'ACTIVE'
              );
              const isAssigned = !!assignment || (classSubjectAssignments.length === 0 && subject.classLevel === selectedClass);

              return (
                <div 
                  key={subject.id}
                  onClick={() => {
                    if (assignment) {
                      archiveClassSubjectAssignment(assignment.id);
                    } else {
                      assignSubjectToClass({
                        academicYearId: selectedYearId || 'ay_default',
                        classId: targetClassId,
                        subjectId: subject.id,
                        status: 'ACTIVE',
                        order: subject.order
                      });
                    }
                  }}
                  className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                    isAssigned 
                      ? 'bg-[var(--color-brand-light)]/70 dark:bg-teal-950/50/70 border-[var(--color-brand)]'
                      : 'bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-700 hover:border-gray-300 dark:hover:border-slate-600 opacity-75'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-900 dark:text-white text-sm font-bangla">
                        {language === 'bn' ? (subject.nameBn || subject.name) : subject.name}
                      </span>
                      {subject.code && (
                        <span className="text-[10px] font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300">
                          {subject.code}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-slate-400 flex gap-2">
                      <span>পূর্ণমান: {subject.fullMarks}</span>
                      <span>•</span>
                      <span>{subject.isOptional ? 'ঐচ্ছিক' : 'আবশ্যিক'}</span>
                    </div>
                  </div>

                  <div>
                    {isAssigned ? (
                      <CheckCircle2 className="text-[var(--color-brand)] dark:text-teal-300" size={22} />
                    ) : (
                      <div className="w-5 h-5 rounded-full border-2 border-gray-300 dark:border-slate-600"></div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 3: TEACHER ACADEMIC ASSIGNMENT                            */}
      {/* ------------------------------------------------------------- */}
      {tab === 'teacher_assignment' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-gray-100 dark:border-slate-800 flex flex-wrap gap-4 items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <UserCheck className="text-[var(--color-brand)] dark:text-teal-300" size={20} />
                {language === 'bn' ? 'শিক্ষক দায়িত্ব ও শ্রেণী শিক্ষক বণ্টন' : 'Teacher Academic Assignment'}
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <div className="bg-gray-100 dark:bg-slate-800 p-1 rounded-lg flex text-xs font-bold">
                <button
                  onClick={() => setTeacherViewMode('by_class')}
                  className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${teacherViewMode === 'by_class' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300'}`}
                >
                  শ্রেণীভিত্তিক ভিউ (By Class)
                </button>
                <button
                  onClick={() => setTeacherViewMode('by_teacher')}
                  className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${teacherViewMode === 'by_teacher' ? 'bg-white dark:bg-slate-900 text-[var(--color-brand)] dark:text-teal-300' : 'text-gray-600 dark:text-slate-300'}`}
                >
                  শিক্ষকভিত্তিক ভিউ (By Teacher)
                </button>
              </div>

              <Button onClick={() => setIsTeacherModalOpen(true)} className="text-xs font-bold py-1.5">
                <Plus size={14} className="mr-1" />
                {language === 'bn' ? 'শিক্ষক যুক্ত করুন' : 'Add Teacher'}
              </Button>
            </div>
          </div>

          {/* CLASS CENTRIC VIEW */}
          {teacherViewMode === 'by_class' && (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-gray-100 dark:border-slate-800 space-y-6">
              <div className="flex flex-wrap gap-4 items-center pb-4 border-b border-gray-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('selectClass')}:</label>
                  <select 
                    className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                    value={selectedClass}
                    onChange={(e) => setSelectedClass(e.target.value)}
                  >
                    {classes.map(c => (
                      <option key={c.id} value={c.name}>{language === 'bn' ? (c.displayName || c.nameBn || c.name) : c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2">
                  <GraduationCap size={18} className="text-[var(--color-brand)] dark:text-teal-300" />
                  {language === 'bn' ? `${selectedClass} - বিষয়ভিত্তিক শিক্ষক তালিকা` : `${selectedClass} - Subject Teachers`}
                </h4>

                <div className="divide-y divide-gray-100 dark:divide-slate-800 border border-gray-100 dark:border-slate-800 rounded-xl overflow-hidden">
                  {subjects.filter(s => s.classLevel === selectedClass && s.status !== 'INACTIVE').map(subject => {
                    const currentClassObj = classes.find(c => c.name === selectedClass || c.id === selectedClass);
                    const targetClassId = currentClassObj?.id || selectedClass;
                    const assignment = teacherSubjectAssignments.find(
                      a => a.subjectId === subject.id && 
                           (a.classId === targetClassId || a.classId === selectedClass) &&
                           a.status === 'ACTIVE'
                    );
                    const assignedTeacher = assignment ? teachers.find(t => t.id === assignment.teacherId) : null;

                    return (
                      <div key={subject.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-gray-50/50 dark:hover:bg-slate-800/60/50">
                        <div>
                          <div className="font-bold text-gray-900 dark:text-white font-bangla text-sm">
                            {language === 'bn' ? (subject.nameBn || subject.name) : subject.name}
                            {subject.code && <span className="ml-2 text-xs font-mono text-gray-500 dark:text-slate-400">[{subject.code}]</span>}
                          </div>
                          <div className="text-xs text-gray-400 dark:text-slate-500 mt-0.5">
                            {subject.isOptional ? 'ঐচ্ছিক বিষয়' : 'আবশ্যিক বিষয়'} • পূর্ণমান: {subject.fullMarks}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <select 
                            className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 text-gray-900 dark:text-white min-w-[180px]"
                            value={assignment?.teacherId || ''}
                            onChange={(e) => {
                              const tId = e.target.value;
                              if (assignment) {
                                archiveTeacherSubjectAssignment(assignment.id);
                              }
                              if (tId) {
                                assignTeacherToSubject({
                                  academicYearId: selectedYearId || 'ay_default',
                                  classId: targetClassId,
                                  subjectId: subject.id,
                                  teacherId: tId,
                                  status: 'ACTIVE'
                                });
                              }
                            }}
                          >
                            <option value="">{language === 'bn' ? '-- শিক্ষক নির্বাচন করুন --' : '-- Assign Teacher --'}</option>
                            {teachers.filter(t => t.status === 'ACTIVE').map(t => (
                              <option key={t.id} value={t.id}>{t.name} ({t.designation})</option>
                            ))}
                          </select>

                          {assignedTeacher && (
                            <span className="text-xs font-bold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 px-2.5 py-1 rounded-full border border-[var(--color-brand-ring)] dark:border-teal-800">
                              দায়িত্বপ্রাপ্ত
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TEACHER CENTRIC VIEW */}
          {teacherViewMode === 'by_teacher' && (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-gray-100 dark:border-slate-800 space-y-6">
              <div className="flex flex-wrap gap-4 items-center pb-4 border-b border-gray-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-gray-600 dark:text-slate-300">শিক্ষক নির্বাচন:</label>
                  <select 
                    className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white min-w-[200px]"
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                  >
                    {teachers.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.designation})</option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedTeacherId ? (
                <div className="space-y-4">
                  {(() => {
                    const currentTeacher = teachers.find(t => t.id === selectedTeacherId);
                    const teacherAssignments = teacherSubjectAssignments.filter(a => a.teacherId === selectedTeacherId && a.status === 'ACTIVE');
                    
                    return (
                      <div>
                        <div className="bg-gray-50 dark:bg-slate-800/60 p-4 rounded-xl border border-gray-200/80 dark:border-slate-700 mb-4 flex justify-between items-center">
                          <div>
                            <h4 className="font-bold text-gray-900 dark:text-white text-base">{currentTeacher?.name}</h4>
                            <p className="text-xs text-gray-500 dark:text-slate-400">{currentTeacher?.designation} • {currentTeacher?.email || 'No email'}</p>
                          </div>
                          <div className="text-xs font-bold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 px-3 py-1 rounded-lg">
                            মোট দায়িত্ব: {teacherAssignments.length} টি বিষয়
                          </div>
                        </div>

                        <div className="divide-y divide-gray-100 dark:divide-slate-800 border border-gray-100 dark:border-slate-800 rounded-xl overflow-hidden">
                          {teacherAssignments.length === 0 ? (
                            <div className="p-8 text-center text-gray-400 dark:text-slate-500 text-xs">
                              এই শিক্ষকের জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি।
                            </div>
                          ) : (
                            teacherAssignments.map(a => {
                              const sub = subjects.find(s => s.id === a.subjectId);
                              const cls = classes.find(c => c.id === a.classId || c.name === a.classId);
                              return (
                                <div key={a.id} className="p-4 flex items-center justify-between bg-white dark:bg-slate-900">
                                  <div>
                                    <div className="font-bold text-gray-900 dark:text-white text-sm">
                                      {sub ? (language === 'bn' ? (sub.nameBn || sub.name) : sub.name) : a.subjectId}
                                    </div>
                                    <div className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                                      শ্রেণী: {cls?.name || a.classId}
                                    </div>
                                  </div>

                                  <button 
                                    onClick={() => archiveTeacherSubjectAssignment(a.id)}
                                    className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-400 text-xs font-bold p-1.5 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                                  >
                                    দায়িত্ব প্রত্যাহার
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400 dark:text-slate-500 text-sm">
                  কোনো শিক্ষক পাওয়া যায়নি।
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 4: EXAM ASSIGNMENT (BACKWARD COMPATIBILITY)               */}
      {/* ------------------------------------------------------------- */}
      {tab === 'exam_assignment' && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-gray-100 dark:border-slate-800 space-y-6">
          <div className="flex flex-wrap gap-4 items-center justify-between pb-4 border-b border-gray-100 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Calendar className="text-[var(--color-brand)] dark:text-teal-300" size={20} />
                {language === 'bn' ? 'পরীক্ষায় বিষয় নির্ধারণ' : 'Assign Subjects to Exam'}
              </h3>
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('exam')}:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                >
                  {exams.map(e => (
                    <option key={e.id} value={e.id}>{language === 'bn' ? (e.nameBn || e.name) : e.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('selectClass')}:</label>
                <select 
                  className="border border-gray-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-gray-900 dark:text-white"
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                >
                  {classes.map(c => (
                    <option key={c.id} value={c.name}>{language === 'bn' ? (c.displayName || c.nameBn || c.name) : c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleAddAllSubjectsToExam('class')}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all cursor-pointer"
            >
              {language === 'bn' ? 'এই শ্রেণির সব বিষয় যোগ করুন' : 'Add all subjects of this class'}
            </button>
            <button
              type="button"
              onClick={() => handleAddAllSubjectsToExam('all')}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition-all cursor-pointer"
            >
              {language === 'bn' ? 'সব শ্রেণির সব বিষয় যোগ করুন' : 'Add all subjects of all classes'}
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredSubjects.map(sub => {
              const isAssigned = (sub.examIds || []).includes(selectedExamId);
              return (
                <div 
                  key={sub.id}
                  onClick={() => toggleSubjectExam(sub)}
                  className={`cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center justify-center text-center transition-all ${isAssigned ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300' : 'bg-gray-50 dark:bg-slate-800/60 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800'}`}
                >
                  <span className="font-bold text-sm font-bangla">{language === 'bn' ? (sub.nameBn || sub.name) : sub.name}</span>
                  {sub.group && <span className="text-xs mt-1 opacity-80 uppercase font-bold">{sub.group}</span>}
                  <span className="text-[11px] mt-1 font-medium">{isAssigned ? '✓ অন্তর্ভুক্ত' : '+ অন্তর্ভুক্ত নয়'}</span>
                  {/* Job 2: this subject's background cloud confirm failed — local-only until retry. */}
                  {isRecordUnconfirmed('subjects', sub.id) && (
                    <UnconfirmedBadge isBn={language === 'bn'} />
                  )}
                </div>
              );
            })}
            {filteredSubjects.length === 0 && (
              <div className="col-span-full text-center py-8 text-gray-400 dark:text-slate-500">
                এই শ্রেণীর জন্য কোনো বিষয় পাওয়া যায়নি।
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* TAB 5: BLANK MARK SHEET                                       */}
      {/* ------------------------------------------------------------- */}
      {tab === 'blank_marksheet' && (
        <BlankMarksheetView 
          initialClass={selectedClass} 
          initialSubjectId={focusedSubjectId} 
          onBack={() => setTab('directory')} 
        />
      )}

      {/* Quick Add Teacher Modal */}
      {isTeacherModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100 dark:border-slate-800">
              <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Users size={18} className="text-[var(--color-brand)] dark:text-teal-300" />
                {language === 'bn' ? 'নতুন শিক্ষক যুক্ত করুন' : 'Add Academic Teacher'}
              </h3>
              <button onClick={() => setIsTeacherModalOpen(false)} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddTeacher} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">শিক্ষকের নাম (Full Name) *</label>
                <input 
                  required 
                  type="text" 
                  className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                  value={newTeacherData.name} 
                  onChange={e => setNewTeacherData({...newTeacherData, name: e.target.value})} 
                  placeholder="e.g. Maulana Abdur Rahman"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">পদবী (Designation)</label>
                <input 
                  type="text" 
                  className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                  value={newTeacherData.designation || ''} 
                  onChange={e => setNewTeacherData({...newTeacherData, designation: e.target.value})} 
                  placeholder="e.g. Senior Teacher / Assistant Maulana"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">কোড (Code)</label>
                  <input 
                    type="text" 
                    className="w-full border rounded-lg p-2 text-sm font-mono uppercase bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                    value={newTeacherData.employeeCode || ''} 
                    onChange={e => setNewTeacherData({...newTeacherData, employeeCode: e.target.value.toUpperCase()})} 
                    placeholder="T-101"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-200 mb-1">মোবাইল</label>
                  <input 
                    type="tel" 
                    className="w-full border rounded-lg p-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-white" 
                    value={newTeacherData.phone || ''} 
                    onChange={e => setNewTeacherData({...newTeacherData, phone: e.target.value})} 
                    placeholder="017xxxxxxxx"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setIsTeacherModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">
                  সংরক্ষণ করুন
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!subjectToDelete}
        onClose={() => setSubjectToDelete(null)}
        onConfirm={() => {
          if (subjectToDelete) {
            deleteSubject(subjectToDelete.id);
            setSubjectToDelete(null);
          }
        }}
        title={language === 'bn' ? 'বিষয় ডিলিট নিশ্চিতকরণ' : 'Confirm Subject Deletion'}
        message={language === 'bn' 
          ? 'আপনি কি নিশ্চিত যে এই বিষয়টি ডিলিট করতে চান? (এটি ট্র্যাশ বিনে জমা হবে এবং প্রয়োজনে পরে রিস্টোর করা যাবে)' 
          : 'Are you sure you want to delete this subject? (It will be moved to the Trash Bin)'}
        highlightText={subjectToDelete ? `${language === 'bn' ? (subjectToDelete.nameBn || subjectToDelete.name) : subjectToDelete.name} • ${subjectToDelete.classLevel}` : undefined}
        confirmLabel={language === 'bn' ? 'হ্যাঁ, ডিলিট করুন' : 'Yes, Delete'}
        cancelLabel={language === 'bn' ? 'বাতিল' : 'Cancel'}
        variant="danger"
      />
    </div>
  );
};
