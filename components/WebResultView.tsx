import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Award, 
  Search, 
  Users, 
  User, 
  BookOpen, 
  CheckCircle2, 
  XCircle, 
  GraduationCap, 
  BarChart3, 
  Sparkles, 
  Filter,
  Eye,
  Calendar,
  Layers,
  Star,
  Trophy,
  ShieldCheck,
  AlertCircle,
  Download,
  Loader2
} from 'lucide-react';
import { calculateTotalGPA, calculateGrade, getConsolidatedMark, getAutoRemark, getStudentRoll } from '../services/utils';
import { calcPassRate } from '../services/gradingEngine';
import { studentCountedInExamResults } from '../services/examPassRate';
import { showSecondName } from '../services/displayNames';
import { classNamesMatch } from '../services/classNames';
import { toAsciiDigits } from '../services/studentService';
import { escapeHtml, exportStyledElementToPdf, sanitizePdfFilename } from '../services/examPdfExport';
import { Exam, SchoolClass, Student, Subject } from '../types';

export const WebResultView: React.FC = () => {
  const { 
    students = [], 
    classes = [], 
    exams = [], 
    subjects = [], 
    marks = [], 
    remarks = [], 
    schoolProfile, 
    language, 
    t,
    setActiveTab,
    // The exam selector is shared (AppContext): the portal follows the
    // same exam as the Dashboard and never resets to First Term on
    // navigation.
    selectedExamId,
    setSelectedExamId
  } = useApp();

  // Mode: 'student' (single student result card) or 'class' (class-wise merit & results list)
  const [viewMode, setViewMode] = useState<'student' | 'class'>('student');

  // Class Selection
  const [selectedClass, setSelectedClass] = useState<string>(() => {
    return classes.length > 0 ? classes[0].name : '';
  });

  // Student Search / Selection
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  // Class-wise filters
  const [classSearchQuery, setClassSearchQuery] = useState<string>('');
  const [classStatusFilter, setClassStatusFilter] = useState<'all' | 'pass' | 'fail' | 'gpa5'>('all');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  const selectedExam = useMemo(() => {
    return exams.find(e => e.id === selectedExamId) || exams[0];
  }, [exams, selectedExamId]);

  // Bengali numerals helper
  const toBanglaDigits = (num: number | string | undefined | null) => {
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

  // Active students in the selected class
  const classStudents = useMemo(() => {
    return (students || [])
.filter(s => (classNamesMatch(s.class, selectedClass) || classNamesMatch(s.classLevel, selectedClass)) && s.status?.toLowerCase() === 'active' && !s.isFormer)
      // Master audit F11: Number('১') is NaN — normalize first.
      .sort((a, b) => (Number(toAsciiDigits(getStudentRoll(a))) || 0) - (Number(toAsciiDigits(getStudentRoll(b))) || 0));
  }, [students, selectedClass]);

  // Subjects for the selected class & exam
  const classSubjects = useMemo(() => {
    const subsInClass = (subjects || []).filter(s => classNamesMatch(s.classLevel, selectedClass));
    if (!selectedExam) return subsInClass;
    const subsInExam = subsInClass.filter(s => s.examIds && s.examIds.includes(selectedExam.id));
    return subsInExam.length > 0 ? subsInExam : subsInClass;
  }, [subjects, selectedClass, selectedExam]);

  // Process all students in the class for class-wise view and rankings.
  // FILTER-ONLY (12 Nov 2026 exception): students with NO mark record in
  // the selected exam are not examinees — the old list counted every
  // enrolled student, so a no-marks student appeared as a failed
  // examinee (GPA 0.00, "ফেল") and the Play merit read 50% (6/12) while
  // the Dashboard ledger read 100% (6/6). Per-student GPA / grade / rank
  // calculation is untouched. Sagor 22 Dec: same filter now also drops
  // students absent in EVERY exam subject (পরীক্ষা দেয়নি) and absent
  // in 4+ subjects (বেশি অনুপস্থিত) — they are not failed examinees
  // and must not drag the class pass rate or sit on the merit list.
  const processedClassResults = useMemo(() => {
    if (!selectedExam) return [];

    const list = classStudents
      .filter(student => studentCountedInExamResults(marks, student.id, selectedExam.id, new Set(classSubjects.filter(sub => !sub.group || sub.group === 'All' || sub.group === student.group).map(sub => sub.id))))
      .map(student => {
        const stats = calculateTotalGPA(classSubjects, marks, student.id, selectedExam.id, student.group, exams);
        return {
          student,
          ...stats
        };
      });

    // Sort by Merit: Passed first, then higher GPA, then higher total marks
    list.sort((a, b) => {
      if (a.isFail && !b.isFail) return 1;
      if (!a.isFail && b.isFail) return -1;
      if (a.isFail && b.isFail) {
        if (a.failCount !== b.failCount) return a.failCount - b.failCount;
        return b.totalMarks - a.totalMarks;
      }
      if (b.gpa !== a.gpa) return b.gpa - a.gpa;
      return b.totalMarks - a.totalMarks;
    });

    // Assign Rank
    return list.map((item, index) => ({
      ...item,
      rank: index + 1
    }));
  }, [classStudents, classSubjects, marks, selectedExam, exams]);

  // Selected student details for Student-wise View
  const activeStudentResult = useMemo(() => {
    if (!selectedStudentId && classStudents.length > 0) {
      const defaultId = classStudents[0].id;
      return processedClassResults.find(r => r.student.id === defaultId) || processedClassResults[0];
    }
    return processedClassResults.find(r => r.student.id === selectedStudentId);
  }, [processedClassResults, selectedStudentId, classStudents]);

  // Detailed subject-wise breakdown for the selected student
  const studentSubjectBreakdown = useMemo(() => {
    if (!activeStudentResult || !selectedExam) return [];
    const student = activeStudentResult.student;

    return classSubjects.map(sub => {
      let markRecord = marks.find(
        m => m.studentId === student.id && m.subjectId === sub.id && m.examId === selectedExam.id
      );

      if (exams) {
        const consolidated = getConsolidatedMark(student.id, sub.id, selectedExam.id, exams, marks);
        if (consolidated) markRecord = consolidated;
      }

      const obtained = markRecord?.obtained ?? 0;
      const isAbsent = markRecord?.isAbsent ?? false;
      const cq = markRecord?.obtainedCQ;
      const mcq = markRecord?.obtainedMCQ;

      let isSubjectFail = false;
      if (isAbsent) {
        isSubjectFail = true;
      } else if (sub.hasCQ && (cq ?? 0) < (sub.cqPassMarks ?? 0)) {
        isSubjectFail = true;
      } else if (sub.hasMCQ && (mcq ?? 0) < (sub.mcqPassMarks ?? 0)) {
        isSubjectFail = true;
      } else if (!sub.hasCQ && !sub.hasMCQ && obtained < sub.passMarks) {
        isSubjectFail = true;
      }

      const { grade, gpa } = calculateGrade(obtained, sub.fullMarks);

      // Calculate class highest in this subject
      const allClassMarksInSub = marks
        .filter(m => m.subjectId === sub.id && m.examId === selectedExam.id)
        .map(m => m.obtained || 0);
      const classHighest = allClassMarksInSub.length > 0 ? Math.max(...allClassMarksInSub) : sub.fullMarks;

      return {
        subject: sub,
        obtained,
        isAbsent,
        cq,
        mcq,
        isFail: isSubjectFail,
        grade: isSubjectFail ? 'F' : grade,
        gpa: isSubjectFail ? 0.0 : gpa,
        classHighest
      };
    });
  }, [activeStudentResult, selectedExam, classSubjects, marks, exams]);

  // Custom or auto remark for selected student
  const studentRemark = useMemo(() => {
    if (!activeStudentResult || !selectedExam) return '';
    const custom = remarks.find(
      r => r.studentId === activeStudentResult.student.id && r.examId === selectedExam.id
    );
    if (custom?.remark) return custom.remark;

    return getAutoRemark(
      activeStudentResult.gpa, 
      activeStudentResult.isFail, 
      activeStudentResult.failCount, 
      language as any
    );
  }, [activeStudentResult, selectedExam, remarks, language]);

  // Overall class statistics — the shared 1-decimal rate, over the
  // evaluated students only (see the filter above).
  const classStats = useMemo(() => {
    const total = processedClassResults.length;
    const passed = processedClassResults.filter(r => !r.isFail).length;
    const failed = total - passed;
    const passRate = calcPassRate(passed, total);
    const gpa5Count = processedClassResults.filter(r => !r.isFail && r.gpa >= 5.0).length;
    const highestMarks = processedClassResults.length > 0 ? processedClassResults[0].totalMarks : 0;

    return { total, passed, failed, passRate, gpa5Count, highestMarks };
  }, [processedClassResults]);

  // Filtered class results for the table
  const filteredClassResults = useMemo(() => {
    return processedClassResults.filter(item => {
      if (classStatusFilter === 'pass' && item.isFail) return false;
      if (classStatusFilter === 'fail' && !item.isFail) return false;
      if (classStatusFilter === 'gpa5' && (item.isFail || item.gpa < 5.0)) return false;

      if (classSearchQuery.trim()) {
        const q = classSearchQuery.toLowerCase();
        const s = item.student;
        const matchName = s.name.toLowerCase().includes(q) || (s.nameBn && s.nameBn.includes(q));
        const matchId = (s.studentId || '').toLowerCase().includes(q);
        const matchRoll = getStudentRoll(s).includes(q);
        if (!matchName && !matchId && !matchRoll) return false;
      }
      return true;
    });
  }, [processedClassResults, classStatusFilter, classSearchQuery]);

  // Search filter for single student selector
  const searchedStudents = useMemo(() => {
    if (!studentSearchQuery.trim()) return classStudents;
    const q = studentSearchQuery.toLowerCase();
    return classStudents.filter(s =>
      s.name.toLowerCase().includes(q) ||
      (s.nameBn && s.nameBn.includes(q)) ||
      toAsciiDigits(s.studentId || '').toLowerCase().includes(toAsciiDigits(q)) ||
      // Master audit F11: search '1' must find roll '১'.
      toAsciiDigits(getStudentRoll(s)).includes(toAsciiDigits(q))
    );
  }, [classStudents, studentSearchQuery]);

  const handleDownloadStudentScorecardPdf = async () => {
    if (!activeStudentResult || !selectedExam || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const isBn = language === 'bn';
      const st = activeStudentResult.student;
      const schoolName = escapeHtml(isBn ? (schoolProfile.nameBn || schoolProfile.name) : schoolProfile.name);
      const schoolAddr = escapeHtml(isBn ? (schoolProfile.addressBn || schoolProfile.address) : schoolProfile.address);
      const examName = escapeHtml(isBn ? (selectedExam.nameBn || selectedExam.name) : selectedExam.name);
      const rowsHtml = studentSubjectBreakdown.map((row, idx) => `
        <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(toBanglaDigits(idx + 1))}</td>
          <td style="border:1px solid #334155;padding:5px 8px;text-align:left;font-weight:700;">${escapeHtml(isBn ? (row.subject.nameBn || row.subject.name) : row.subject.name)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(toBanglaDigits(row.subject.fullMarks))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${row.cq !== undefined ? escapeHtml(toBanglaDigits(row.cq)) : '—'}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${row.mcq !== undefined ? escapeHtml(toBanglaDigits(row.mcq)) : '—'}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;color:${row.isFail ? '#b91c1c' : '#0f172a'};">${row.isAbsent ? (isBn ? 'অনুপস্থিত' : 'ABS') : escapeHtml(toBanglaDigits(row.obtained))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(toBanglaDigits(row.classHighest))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${escapeHtml(toBanglaDigits(row.gpa.toFixed(2)))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;color:${row.grade === 'F' ? '#b91c1c' : '#065f46'};">${escapeHtml(row.grade)}</td>
        </tr>`).join('');

      const el = document.createElement('div');
      el.className = 'font-bangla';
      el.style.padding = '22px 24px';
      el.style.background = '#ffffff';
      el.style.color = '#0f172a';
      el.innerHTML = `
        <div style="border:2px solid #0d9488;border-radius:10px;padding:18px 20px;">
          <div style="text-align:center;border-bottom:2px solid #cbd5e1;padding-bottom:10px;margin-bottom:12px;">
            <div style="font-size:20px;font-weight:900;">${schoolName}</div>
            ${schoolAddr ? `<div style="font-size:11px;color:#475569;">${schoolAddr}</div>` : ''}
            <div style="display:inline-block;margin-top:8px;padding:3px 16px;background:#0d9488;color:#ffffff;border-radius:6px;font-size:12px;font-weight:800;">
              ${examName} — ${isBn ? 'ফলাফল কার্ড' : 'Result Card'}
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;margin-bottom:12px;">
            <div><strong>${isBn ? 'শিক্ষার্থীর নাম' : 'Name'}:</strong> ${escapeHtml(isBn ? (st.nameBn || st.name) : st.name)}</div>
            <div><strong>${isBn ? 'শ্রেণি' : 'Class'}:</strong> ${escapeHtml(selectedClass)}</div>
            <div><strong>${isBn ? 'আইডি' : 'ID'}:</strong> ${escapeHtml(st.studentId || '—')}</div>
            <div><strong>${isBn ? 'রোল' : 'Roll'}:</strong> ${escapeHtml(toBanglaDigits(getStudentRoll(st)))}</div>
            ${st.fatherName ? `<div><strong>${isBn ? 'পিতা' : 'Father'}:</strong> ${escapeHtml(st.fatherName)}</div>` : ''}
            <div><strong>${isBn ? 'মেধা স্থান' : 'Rank'}:</strong> #${escapeHtml(toBanglaDigits(activeStudentResult.rank))}</div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px;text-align:center;">
            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f0fdfa;">
              <div style="font-size:10px;color:#0f766e;font-weight:700;">GPA</div>
              <div style="font-size:20px;font-weight:900;color:${activeStudentResult.isFail ? '#b91c1c' : '#0f766e'};">${escapeHtml(toBanglaDigits(activeStudentResult.gpa.toFixed(2)))}</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
              <div style="font-size:10px;color:#475569;font-weight:700;">${isBn ? 'গ্রেড' : 'Grade'}</div>
              <div style="font-size:20px;font-weight:900;color:${activeStudentResult.grade === 'F' ? '#b91c1c' : '#0f172a'};">${escapeHtml(activeStudentResult.grade)}</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
              <div style="font-size:10px;color:#475569;font-weight:700;">${isBn ? 'মোট নম্বর' : 'Total'}</div>
              <div style="font-size:20px;font-weight:900;">${escapeHtml(toBanglaDigits(activeStudentResult.totalMarks))}</div>
            </div>
            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:${activeStudentResult.isFail ? '#fef2f2' : '#ecfdf5'};">
              <div style="font-size:10px;color:#475569;font-weight:700;">${isBn ? 'অবস্থা' : 'Status'}</div>
              <div style="font-size:13px;font-weight:900;margin-top:4px;color:${activeStudentResult.isFail ? '#b91c1c' : '#065f46'};">${activeStudentResult.isFail ? (isBn ? 'অনুত্তীর্ণ' : 'FAILED') : (isBn ? 'উত্তীর্ণ' : 'PASSED')}</div>
            </div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
            <thead>
              <tr style="background:#e2e8f0;font-weight:800;">
                <th style="border:1px solid #334155;padding:6px;width:36px;text-align:center;">#</th>
                <th style="border:1px solid #334155;padding:6px 8px;text-align:left;">${isBn ? 'বিষয়' : 'Subject'}</th>
                <th style="border:1px solid #334155;padding:6px;width:54px;text-align:center;">${isBn ? 'পূর্ণমান' : 'Full'}</th>
                <th style="border:1px solid #334155;padding:6px;width:48px;text-align:center;">CQ</th>
                <th style="border:1px solid #334155;padding:6px;width:48px;text-align:center;">MCQ</th>
                <th style="border:1px solid #334155;padding:6px;width:68px;text-align:center;">${isBn ? 'প্রাপ্ত' : 'Obt.'}</th>
                <th style="border:1px solid #334155;padding:6px;width:60px;text-align:center;">${isBn ? 'সর্বোচ্চ' : 'High'}</th>
                <th style="border:1px solid #334155;padding:6px;width:54px;text-align:center;">GP</th>
                <th style="border:1px solid #334155;padding:6px;width:52px;text-align:center;">${isBn ? 'গ্রেড' : 'Grade'}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${studentRemark ? `<div data-pdf-keep="1" style="margin-top:12px;padding:8px 12px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:6px;font-size:11.5px;"><strong>${isBn ? 'মন্তব্য' : 'Remark'}:</strong> ${escapeHtml(studentRemark)}</div>` : ''}
          <div data-pdf-keep="1" style="display:flex;justify-content:space-between;margin-top:40px;font-size:11px;font-weight:700;">
            <div style="width:150px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'অভিভাবক' : 'Guardian'}</div>
            <div style="width:150px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'শ্রেণি শিক্ষক' : 'Class Teacher'}</div>
            <div style="width:160px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'প্রধান শিক্ষক / সুপার' : 'Principal / Superintendent'}</div>
          </div>
        </div>
      `;

      await exportStyledElementToPdf(el, {
        filename: `Scorecard_${sanitizePdfFilename(st.studentId || st.name)}_${sanitizePdfFilename(selectedExam.name)}`,
        orientation: 'portrait',
        marginMm: 6,
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleDownloadClassMeritPdf = async () => {
    if (!selectedExam || filteredClassResults.length === 0 || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const isBn = language === 'bn';
      const schoolName = escapeHtml(isBn ? (schoolProfile.nameBn || schoolProfile.name) : schoolProfile.name);
      const schoolAddr = escapeHtml(isBn ? (schoolProfile.addressBn || schoolProfile.address) : schoolProfile.address);
      const examName = escapeHtml(isBn ? (selectedExam.nameBn || selectedExam.name) : selectedExam.name);
      const rowsHtml = filteredClassResults.map((item, idx) => `
        <tr style="background:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;">#${escapeHtml(toBanglaDigits(item.rank))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-family:'Anek Bangla',sans-serif;">${escapeHtml(item.student.studentId || '—')}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;">${escapeHtml(toBanglaDigits(getStudentRoll(item.student)))}</td>
          <td style="border:1px solid #334155;padding:5px 8px;text-align:left;font-weight:700;">${escapeHtml(isBn ? (item.student.nameBn || item.student.name) : item.student.name)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;">${escapeHtml(toBanglaDigits(item.totalMarks))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;color:${item.isFail ? '#b91c1c' : '#0f766e'};">${escapeHtml(toBanglaDigits(item.gpa.toFixed(2)))}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:800;color:${item.grade === 'F' ? '#b91c1c' : '#065f46'};">${escapeHtml(item.grade)}</td>
          <td style="border:1px solid #334155;padding:5px 6px;text-align:center;font-weight:700;color:${item.isFail ? '#b91c1c' : '#065f46'};">${item.isFail ? (isBn ? `ফেল (${toBanglaDigits(item.failCount)})` : 'Failed') : (isBn ? 'উত্তীর্ণ' : 'Passed')}</td>
        </tr>`).join('');

      const el = document.createElement('div');
      el.className = 'font-bangla';
      el.style.padding = '18px 20px';
      el.style.background = '#ffffff';
      el.style.color = '#0f172a';
      el.innerHTML = `
        <div style="text-align:center;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;">
          <div style="font-size:20px;font-weight:900;">${schoolName}</div>
          ${schoolAddr ? `<div style="font-size:11px;color:#475569;">${schoolAddr}</div>` : ''}
          <div style="display:inline-block;margin-top:8px;padding:3px 16px;border:1px solid #0f172a;background:#f1f5f9;font-size:12px;font-weight:800;">
            ${isBn ? 'শ্রেণিভিত্তিক মেধা তালিকা' : 'Class Merit List'}
          </div>
          <div style="font-size:12px;font-weight:700;margin-top:6px;">
            ${examName} &nbsp;|&nbsp; ${isBn ? 'শ্রেণি' : 'Class'}: ${escapeHtml(selectedClass)}
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
          <thead>
            <tr style="background:#e2e8f0;font-weight:800;">
              <th style="border:1px solid #334155;padding:6px;width:62px;text-align:center;">${isBn ? 'মেধা স্থান' : 'Rank'}</th>
              <th style="border:1px solid #334155;padding:6px;width:82px;text-align:center;">${isBn ? 'আইডি' : 'ID'}</th>
              <th style="border:1px solid #334155;padding:6px;width:54px;text-align:center;">${isBn ? 'রোল' : 'Roll'}</th>
              <th style="border:1px solid #334155;padding:6px 8px;text-align:left;">${isBn ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
              <th style="border:1px solid #334155;padding:6px;width:72px;text-align:center;">${isBn ? 'মোট নম্বর' : 'Total'}</th>
              <th style="border:1px solid #334155;padding:6px;width:58px;text-align:center;">GPA</th>
              <th style="border:1px solid #334155;padding:6px;width:56px;text-align:center;">${isBn ? 'গ্রেড' : 'Grade'}</th>
              <th style="border:1px solid #334155;padding:6px;width:86px;text-align:center;">${isBn ? 'অবস্থা' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div data-pdf-keep="1" style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;border:1px solid #334155;background:#f8fafc;padding:7px 12px;font-size:11px;font-weight:700;">
            <span>${isBn ? 'মোট পরীক্ষার্থী' : 'Total'}: ${escapeHtml(toBanglaDigits(classStats.total))}</span>
            <span style="color:#065f46;">${isBn ? 'উত্তীর্ণ' : 'Passed'}: ${escapeHtml(toBanglaDigits(classStats.passed))}</span>
            <span style="color:#b91c1c;">${isBn ? 'অনুত্তীর্ণ' : 'Failed'}: ${escapeHtml(toBanglaDigits(classStats.failed))}</span>
            <span>GPA 5.00: ${escapeHtml(toBanglaDigits(classStats.gpa5Count))}</span>
            <span style="color:#0f766e;">${isBn ? 'পাসের হার' : 'Pass Rate'}: ${escapeHtml(toBanglaDigits(classStats.passRate))}%</span>
          </div>
          <div style="display:flex;justify-content:space-between;margin-top:38px;font-size:11px;font-weight:700;">
            <div style="width:160px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'পরীক্ষা নিয়ন্ত্রণ কমিটি' : 'Exam Committee'}</div>
            <div style="width:160px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${isBn ? 'সুপার / প্রধান শিক্ষক' : 'Superintendent / Principal'}</div>
          </div>
        </div>
      `;

      await exportStyledElementToPdf(el, {
        filename: `Merit_List_${sanitizePdfFilename(selectedClass)}_${sanitizePdfFilename(selectedExam.name)}`,
        orientation: 'portrait',
        marginMm: 8,
        footerLeft: `${selectedClass} • ${selectedExam.name}`,
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 print:hidden select-none">
      {/* Top Universal Header Banner */}
 <div className="bg-slate-900 rounded-3xl p-6 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-indigo-500/20">
        <div>
          <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider mb-1">
            <Award size={16} className="text-amber-400" />
            <span>{language === 'bn' ? 'সার্বজনীন ডিজিটাল ফলাফল পোর্টাল' : 'Universal Online Result Portal'}</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
              {language === 'bn' ? 'সবার জন্য উন্মুক্ত' : 'Public Access'}
            </span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">
            {language === 'bn' ? 'অনলাইন ফলাফল ও মেধা তালিকা' : 'Online Results & Merit Rankings'}
          </h1>
        </div>

        {/* Protection / Web-Only Badge */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-indigo-200">
          <ShieldCheck size={16} className="text-emerald-400" />
          <span className="font-semibold">{language === 'bn' ? 'সুরক্ষিত ওয়েব ভিউ' : 'Live Digital View'}</span>
        </div>
      </div>

      {/* Primary Selection & View Mode Toolbar */}
 <div className="bg-white p-4 rounded-3xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
        {/* Exam & Class Selectors */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500 flex items-center gap-1">
              <Calendar size={14} className="text-indigo-600" />
              <span>{language === 'bn' ? 'পরীক্ষা:' : 'Exam:'}</span>
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {exams.map(e => (
                <option key={e.id} value={e.id}>
                  {language === 'bn' ? (e.nameBn || e.name) : e.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-500 flex items-center gap-1">
              <GraduationCap size={14} className="text-indigo-600" />
              <span>{language === 'bn' ? 'শ্রেণি:' : 'Class:'}</span>
            </label>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedStudentId('');
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {classes.map(c => (
                <option key={c.id} value={c.name}>
                  {language === 'bn' ? (c.nameBn || c.name) : c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tab Toggle: Single Student vs Class-wise */}
        <div className="bg-slate-100 p-1 rounded-2xl flex items-center gap-1 border border-slate-200">
          <button
            onClick={() => setViewMode('student')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
              viewMode === 'student'
 ? 'bg-white text-indigo-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <User size={15} />
            <span>{language === 'bn' ? 'একক শিক্ষার্থী ভিউ' : 'Student-wise'}</span>
          </button>

          <button
            onClick={() => setViewMode('class')}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
              viewMode === 'class'
 ? 'bg-white text-indigo-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users size={15} />
            <span>{language === 'bn' ? 'শ্রেণিভিত্তিক মেধা তালিকা' : 'Class-wise Merit'}</span>
          </button>
        </div>
      </div>

      {/* VIEW MODE 1: STUDENT-WISE ADVANCED DIGITAL SCORECARD */}
      {viewMode === 'student' && (
        <div className="space-y-6">
          {/* Student Picker Bar */}
 <div className="bg-white p-4 rounded-3xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[260px] relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={language === 'bn' ? 'শিক্ষার্থীর নাম, রোল বা আইডি দিয়ে ফিল্টার করুন...' : 'Search student by name, roll or ID...'}
                value={studentSearchQuery}
                onChange={(e) => setStudentSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-1">
              <span className="text-xs font-bold text-slate-500 shrink-0">
                {language === 'bn' ? 'শিক্ষার্থী নির্বাচন:' : 'Select:'}
              </span>
              <select
                value={activeStudentResult?.student.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-indigo-50/50 font-bold text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer max-w-[260px] truncate"
              >
                {searchedStudents.map(s => (
                  <option key={s.id} value={s.id}>
                    রোল {toBanglaDigits(getStudentRoll(s))} - {s.name} ({s.studentId})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!activeStudentResult ? (
            <div className="bg-white p-12 text-center rounded-3xl border border-slate-200/80 text-slate-400">
              <AlertCircle size={36} className="mx-auto text-slate-300 mb-2" />
              <p className="font-bold">{language === 'bn' ? 'এই শ্রেণিতে কোনো ফলাফল পাওয়া যায়নি' : 'No result found in this class'}</p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Student Header & Quick KPI Badges */}
 <div className="bg-white rounded-3xl border border-slate-200/80 p-6">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                  <div className="flex items-center gap-4">
 <div className="w-16 h-16 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black text-2xl shrink-0">
                      {activeStudentResult.student.name[0]?.toUpperCase() || 'S'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-black text-slate-900">{activeStudentResult.student.name}</h2>
                        {showSecondName(activeStudentResult.student.name, activeStudentResult.student.nameBn) && (
                          <span className="text-sm font-semibold text-slate-500">({activeStudentResult.student.nameBn})</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1 font-medium">
                        <span>{language === 'bn' ? 'রোল:' : 'Roll:'} <strong className="text-slate-800 font-mono">{toBanglaDigits(getStudentRoll(activeStudentResult.student))}</strong></span>
                        <span>•</span>
                        <span>{language === 'bn' ? 'আইডি:' : 'ID:'} <strong className="text-slate-800 font-mono">{activeStudentResult.student.studentId}</strong></span>
                        <span>•</span>
                        <span>{language === 'bn' ? 'শ্রেণি:' : 'Class:'} <strong className="text-indigo-600">{selectedClass}</strong></span>
                        {activeStudentResult.student.fatherName && (
                          <>
                            <span>•</span>
                            <span>{language === 'bn' ? 'পিতা:' : 'Father:'} {activeStudentResult.student.fatherName}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Class Rank Badge & Profile Link */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleDownloadStudentScorecardPdf}
                      disabled={isDownloadingPdf}
                      className="px-3.5 py-2 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                      title={language === 'bn' ? 'ফলাফল কার্ড সরাসরি PDF ডাউনলোড করুন' : 'Download Scorecard PDF'}
                    >
                      {isDownloadingPdf ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                      <span>{language === 'bn' ? 'PDF ডাউনলোড' : 'PDF'}</span>
                    </button>

                    <button
                      onClick={() => {
                        localStorage.setItem('mms_logged_in_student_id', activeStudentResult.student.studentId || activeStudentResult.student.id);
                        setActiveTab('student_profile');
                      }}
 className="px-3.5 py-2 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200/80 flex items-center gap-1.5 transition cursor-pointer"
                      title={language === 'bn' ? 'শিক্ষার্থীর হাজিরা, নম্বর ও রুটিন দেখুন' : 'View attendance, marks, and exam routine'}
                    >
                      <GraduationCap size={16} />
                      <span>{language === 'bn' ? 'পূর্ণাঙ্গ প্রোফাইল ও রুটিন' : 'Full Profile & Routine'}</span>
                    </button>

 <div className="px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
                      <Trophy size={20} className="text-amber-600" />
                      <div>
                        <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">{language === 'bn' ? 'শ্রেণিতে মেধা স্থান' : 'Class Rank'}</p>
                        <p className="text-lg font-black text-amber-900">
                          #{toBanglaDigits(activeStudentResult.rank)} {language === 'bn' ? 'স্থান' : ''}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* KPI Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
                  {/* GPA */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'প্রাপ্ত জিপিএ' : 'GPA'}</span>
                    <div className="flex items-baseline gap-2 mt-2">
                      <span className={`text-4xl font-black ${activeStudentResult.isFail ? 'text-rose-600' : 'text-indigo-600'}`}>
                        {toBanglaDigits(activeStudentResult.gpa.toFixed(2))}
                      </span>
                      <span className="text-xs text-slate-400 font-bold">/ ৫.০০</span>
                    </div>
                  </div>

                  {/* Letter Grade */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'লেটার গ্রেড' : 'Grade'}</span>
                    <div className="mt-2">
                      <span className={`inline-flex px-3 py-1 rounded-xl text-lg font-black border ${
                        activeStudentResult.grade === 'A+' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                        activeStudentResult.grade === 'A' || activeStudentResult.grade === 'A-' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        activeStudentResult.grade === 'F' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                        'bg-blue-50 text-blue-700 border-blue-200'
                      }`}>
                        {activeStudentResult.grade}
                      </span>
                    </div>
                  </div>

                  {/* Total Marks */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'মোট প্রাপ্ত নম্বর' : 'Total Marks'}</span>
                    <div className="mt-2">
                      <span className="text-3xl font-black text-slate-800">
                        {toBanglaDigits(activeStudentResult.totalMarks)}
                      </span>
                    </div>
                  </div>

                  {/* Result Status */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col justify-between">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'ফলাফল স্থিতি' : 'Result Status'}</span>
                    <div className="mt-2">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black border ${
                        !activeStudentResult.isFail
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        {!activeStudentResult.isFail ? (
                          <>
                            <CheckCircle2 size={14} />
                            <span>{language === 'bn' ? 'উত্তীর্ণ (PASSED)' : 'PASSED'}</span>
                          </>
                        ) : (
                          <>
                            <XCircle size={14} />
                            <span>{language === 'bn' ? `অনুত্তীর্ণ (${toBanglaDigits(activeStudentResult.failCount)} বিষয়ে)` : 'FAILED'}</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Subject Breakdown Table */}
 <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                      <BookOpen size={16} className="text-indigo-600" />
                      <span>{language === 'bn' ? 'বিষয়ভিত্তিক বিস্তারিত নম্বরপত্র' : 'Subject-wise Detailed Marks'}</span>
                    </h3>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200 text-[11px] uppercase tracking-wider">
                        <th className="py-3 px-4 text-center">#</th>
                        <th className="py-3 px-4">{language === 'bn' ? 'বিষয়ের নাম' : 'Subject'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'পূর্ণমান' : 'Full'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'লিখিত (CQ)' : 'CQ'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'নৈর্ব্যক্তিক (MCQ)' : 'MCQ'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'প্রাপ্ত নম্বর' : 'Obtained'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'ক্লাস সর্বোচ্চ' : 'Class Highest'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'গ্রেড পয়েন্ট' : 'GPA'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'গ্রেড' : 'Grade'}</th>
                        <th className="py-3 px-4 text-center">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {studentSubjectBreakdown.map((row, idx) => (
                        <tr key={row.subject.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 text-center font-mono text-slate-400">{toBanglaDigits(idx + 1)}</td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">{row.subject.name}</span>
                            {showSecondName(row.subject.name, row.subject.nameBn) && (
                              <span className="text-[10px] text-slate-400 font-normal">{row.subject.nameBn}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-slate-600">{toBanglaDigits(row.subject.fullMarks)}</td>
                          <td className="py-3 px-4 text-center font-mono text-slate-600">{row.cq !== undefined ? toBanglaDigits(row.cq) : '-'}</td>
                          <td className="py-3 px-4 text-center font-mono text-slate-600">{row.mcq !== undefined ? toBanglaDigits(row.mcq) : '-'}</td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-slate-900">
                            {row.isAbsent ? (
                              <span className="text-rose-600 font-bold">{language === 'bn' ? 'অনুপস্থিত' : 'ABS'}</span>
                            ) : (
                              toBanglaDigits(row.obtained)
                            )}
                          </td>
                          <td className="py-3 px-4 text-center font-mono text-indigo-600 font-bold">{toBanglaDigits(row.classHighest)}</td>
                          <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">{toBanglaDigits(row.gpa.toFixed(2))}</td>
                          <td className="py-3 px-4 text-center">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              row.grade === 'F' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-800'
                            }`}>
                              {row.grade}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              !row.isFail ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}>
                              {!row.isFail ? (language === 'bn' ? 'পাস' : 'Pass') : (language === 'bn' ? 'ফেল' : 'Fail')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Remark Box */}
              {studentRemark && (
                <div className="bg-indigo-50/60 rounded-2xl p-4 border border-indigo-100 flex items-start gap-3">
                  <Sparkles size={18} className="text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider">{language === 'bn' ? 'শিক্ষকের মূল্যায়ন ও মন্তব্য:' : 'Teacher Evaluation & Remark:'}</h4>
                    <p className="text-xs font-semibold text-indigo-800 mt-1">{studentRemark}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: CLASS-WISE MERIT RANKING & RESULTS LIST */}
      {viewMode === 'class' && (
        <div className="space-y-6">
          {/* Class Overview Statistics Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
 <div className="bg-white p-5 rounded-2xl border border-slate-200/80 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'মোট পরীক্ষার্থী' : 'Total Examinees'}</p>
                <h3 className="text-3xl font-black text-slate-800 mt-1">{toBanglaDigits(classStats.total)}</h3>
                <p className="text-[10px] text-slate-500 mt-0.5">{selectedClass} শ্রেণি</p>
              </div>
            </div>

 <div className="bg-white p-5 rounded-2xl border border-slate-200/80 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'পাসের হার' : 'Pass Rate'}</p>
                <h3 className="text-4xl font-black text-emerald-600 mt-1">{toBanglaDigits(classStats.passRate)}%</h3>
                <p className="text-[10px] text-emerald-600/80 mt-0.5">
                  {toBanglaDigits(classStats.passed)} {language === 'bn' ? 'জন উত্তীর্ণ' : 'passed'}
                </p>
              </div>
            </div>

 <div className="bg-white p-5 rounded-2xl border border-slate-200/80 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'জিপিএ ৫.০০ (A+)' : 'GPA 5.00'}</p>
                <h3 className="text-3xl font-black text-amber-600 mt-1">{toBanglaDigits(classStats.gpa5Count)}</h3>
                <p className="text-[10px] text-amber-600/80 mt-0.5">{language === 'bn' ? 'সর্বোচ্চ গ্রেড প্রাপ্ত' : 'Top scorers'}</p>
              </div>
            </div>

 <div className="bg-white p-5 rounded-2xl border border-slate-200/80 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{language === 'bn' ? 'অনুত্তীর্ণ শিক্ষার্থী' : 'Failed'}</p>
                <h3 className="text-3xl font-black text-rose-600 mt-1">{toBanglaDigits(classStats.failed)}</h3>
                <p className="text-[10px] text-rose-600/80 mt-0.5">{language === 'bn' ? 'পুনঃপরীক্ষার প্রয়োজন' : 'Requires improvement'}</p>
              </div>
            </div>
          </div>

          {/* Search & Filter Bar */}
 <div className="bg-white p-4 rounded-3xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[220px] relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={language === 'bn' ? 'মেধা তালিকায় নাম, রোল বা আইডি খুঁজুন...' : 'Search ranking by name, roll, ID...'}
                value={classSearchQuery}
                onChange={(e) => setClassSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setClassStatusFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  classStatusFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {language === 'bn' ? 'সবাই' : 'All'}
              </button>
              <button
                onClick={() => setClassStatusFilter('pass')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  classStatusFilter === 'pass' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                {language === 'bn' ? 'উত্তীর্ণ' : 'Passed'}
              </button>
              <button
                onClick={() => setClassStatusFilter('gpa5')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  classStatusFilter === 'gpa5' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                }`}
              >
                GPA 5.00
              </button>
              <button
                onClick={() => setClassStatusFilter('fail')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  classStatusFilter === 'fail' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                {language === 'bn' ? 'অনুত্তীর্ণ' : 'Failed'}
              </button>
              <button
                type="button"
                onClick={handleDownloadClassMeritPdf}
                disabled={isDownloadingPdf || filteredClassResults.length === 0}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white transition-all flex items-center gap-1.5 cursor-pointer"
                title={language === 'bn' ? 'মেধা তালিকা সরাসরি PDF ডাউনলোড করুন' : 'Download Merit List PDF'}
              >
                {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{language === 'bn' ? 'PDF ডাউনলোড' : 'PDF'}</span>
              </button>
            </div>
          </div>

          {/* Class Merit Table */}
 <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-500 font-bold border-b border-slate-200 text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'মেধা স্থান' : 'Rank'}</th>
                    <th className="py-3 px-4">{language === 'bn' ? 'আইডি' : 'Student ID'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'রোল' : 'Roll'}</th>
                    <th className="py-3 px-4">{language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'মোট প্রাপ্ত নম্বর' : 'Total Marks'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'জিপিএ (GPA)' : 'GPA'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'গ্রেড' : 'Grade'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-3 px-4 text-center">{language === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClassResults.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        {language === 'bn' ? 'কোনো ফলাফল পাওয়া যায়নি' : 'No results found'}
                      </td>
                    </tr>
                  ) : (
                    filteredClassResults.map((item) => (
                      <tr key={item.student.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 text-center">
                          {item.rank === 1 ? (
 <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-800 font-black text-xs border border-amber-300">
                              🥇 1
                            </span>
                          ) : item.rank === 2 ? (
 <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-black text-xs border border-slate-300">
                              🥈 2
                            </span>
                          ) : item.rank === 3 ? (
 <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-50 text-amber-900 font-black text-xs border border-amber-200">
                              🥉 3
                            </span>
                          ) : (
                            <span className="font-mono font-bold text-slate-500">
                              #{toBanglaDigits(item.rank)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-600">{item.student.studentId}</td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">{toBanglaDigits(getStudentRoll(item.student))}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {item.student.name}
                          {showSecondName(item.student.name, item.student.nameBn) && (
                            <span className="text-[10px] text-slate-400 block font-normal">{item.student.nameBn}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-black text-slate-800">{toBanglaDigits(item.totalMarks)}</td>
                        <td className="py-3 px-4 text-center font-mono font-black text-indigo-700">{toBanglaDigits(item.gpa.toFixed(2))}</td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.grade === 'A+' ? 'bg-amber-100 text-amber-800 font-black' :
                            item.grade === 'F' ? 'bg-rose-100 text-rose-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {item.grade}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            !item.isFail ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {!item.isFail ? (language === 'bn' ? 'উত্তীর্ণ' : 'Passed') : (language === 'bn' ? `ফেল (${toBanglaDigits(item.failCount)})` : 'Failed')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => {
                              setSelectedStudentId(item.student.id);
                              setViewMode('student');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition-all flex items-center gap-1 mx-auto cursor-pointer"
                            title="বিস্তারিত দেখুন"
                          >
                            <Eye size={12} />
                            <span>{language === 'bn' ? 'বিস্তারিত' : 'View'}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
