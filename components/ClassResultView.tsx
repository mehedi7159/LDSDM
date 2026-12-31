import React, { useRef, useState } from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Exam } from '../types';
import { calculateTotalGPA, formatNumber, getConsolidatedMark, shortenSubjectName, toBengali } from '../services/utils';
import { studentAbsentSubjectCount, studentAppearedInExam, studentCountedInExamResults } from '../services/examPassRate';
import { compareStudentId } from '../services/marksEntryUx';
import { compareMeritOrder } from '../services/meritOrder';
import { selectTabulationStudents } from '../services/tabulationStudents';
import {
  BENGALI_CAPTURE_CSS,
  captureElementToCanvas,
  computeSafeCanvasScale,
  prepareCloneForCanvas,
  printElementAsVectorPdf,
  sanitizePdfFilename,
  waitForAssetsAndFonts,
} from '../services/examPdfExport';

interface Props {
  exam: Exam;
  classLevel: string;
}

export const ClassResultView: React.FC<Props> = ({ exam, classLevel }) => {
  const { schoolProfile, students, subjects, marks, t, language, exams } = useApp();
  const [sortBy, setSortBy] = useState<'merit' | 'name' | 'id'>('merit');
  const sheetRef = useRef<HTMLDivElement>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // PDF download (Sagor 23 Dec): preview ঠিক, PDF ভাঙা — capturing
  // the live element in place reflowed it (windowWidth) and
  // html2canvas sank/clipped Bengali text under the preview's tight
  // line-height and inline summary boxes. Use the repo's proven
  // stage pattern (ResultView/BlankMarksheetView): clone the sheet
  // to an offscreen fixed landscape-A4 stage, wait for fonts, and
  // capture with capture-only CSS (generous line-height, inline-flex
  // boxes). Screen preview is untouched; chosen sort/title/summary/
  // signatures ride along in the clone.
  // Native vector landscape-A4 PDF via hidden print iframe (HarfBuzz Bengali shaping).
  const handleVectorPrint = async () => {
    if (!sheetRef.current) return;
    const title = `Tabulation_${sanitizePdfFilename(exam.name)}_${sanitizePdfFilename(classLevel)}_${sortBy}`;
    const ok = await printElementAsVectorPdf(sheetRef.current, {
      title,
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
  };

  // PDF download (enhanced): clone onto offscreen landscape-A4 stage, wait for
  // fonts + images, apply Bengali capture CSS, capture at high DPI (PNG), and
  // slice cleanly at row boundaries with repeated <thead> headers on page 2+.
  const handleDownloadPdf = async () => {
    if (!sheetRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPdfError(null);
    const stage = document.createElement('div');
    try {
      const [{ jsPDF }] = await Promise.all([
        import('jspdf'),
        import('html2canvas').catch(() => null),
      ]);
      const STAGE_W = 1123; // 297mm landscape A4 at 96 DPI
      if ((document as any).fonts) {
        await (document as any).fonts.ready.catch(() => {});
      }
      stage.style.position = 'absolute';
      stage.style.left = '-9999px';
      stage.style.top = '0';
      stage.style.width = '1123px'; // 297mm landscape A4 at 96 DPI
      stage.style.backgroundColor = '#ffffff';
      stage.style.margin = '0';
      stage.style.padding = '0';
      stage.style.overflow = 'visible';
      stage.style.boxSizing = 'border-box';

      const clone = sheetRef.current.cloneNode(true) as HTMLElement;
      clone.style.width = '1123px';
      clone.style.margin = '0';
      clone.style.padding = '16px 18px';
      clone.style.boxShadow = 'none';
      clone.style.backgroundColor = '#ffffff';
      // Sort/PDF controls must not reach the PDF.
      clone.querySelectorAll('[data-html2canvas-ignore]').forEach(el => el.remove());
      prepareCloneForCanvas(clone);

      // Capture-only fixes: html2canvas places Bengali glyphs by
      // line-height, so tight preview leading clips header labels
      // and sinks inline box text below its border. Allow long student
      // names to wrap so wide classes never clip Total/GPA/Grade/Result.
      const captureCss = document.createElement('style');
      captureCss.textContent = `
        ${BENGALI_CAPTURE_CSS}
        #tabulation-sheet-inner { line-height: 1.55 !important; width: 100% !important; min-width: 1123px !important; }
        #tabulation-sheet-inner h1 { line-height: 1.4 !important; }
        #tabulation-sheet-inner table { line-height: 1.55 !important; width: 100% !important; }
        #tabulation-sheet-inner th, #tabulation-sheet-inner td {
          vertical-align: middle !important; line-height: 1.55 !important;
          padding-top: 5px !important; padding-bottom: 5px !important;
        }
        #tabulation-sheet-inner th div { line-height: 1.5 !important; }
        #tabulation-sheet-inner div { overflow: visible !important; }
        #tabulation-sheet-inner td {
          overflow: visible !important; text-overflow: clip !important;
        }
        #tabulation-sheet-inner td:not(:nth-child(3)) {
          white-space: nowrap !important;
        }
        #tabulation-sheet-inner td:nth-child(3) {
          white-space: normal !important;
          word-break: break-word !important;
          min-width: 130px !important;
          max-width: 210px !important;
        }
        #tabulation-sheet-inner td span { line-height: 1.5 !important; }
        [data-tabulation-title] {
          display: inline-flex !important; align-items: center !important;
          justify-content: center !important; padding: 6px 22px !important;
          min-height: 34px !important; line-height: 1.55 !important;
          box-sizing: border-box !important; border-radius: 4px !important;
        }
        [data-tabulation-summary] { line-height: 1.55 !important; padding: 10px 12px !important; }
        [data-tabulation-summary] span {
          display: inline-flex !important; align-items: center !important;
          line-height: 1.55 !important;
        }
        [data-tabulation-summary] span.font-mono {
          justify-content: center !important; min-height: 26px !important;
          padding: 2px 10px !important; box-sizing: border-box !important;
        }
      `;
      clone.appendChild(captureCss);
      stage.appendChild(clone);
      document.body.appendChild(stage);
      await waitForAssetsAndFonts(clone);
      await new Promise(r => setTimeout(r, 180));

      // Prevent right-hand column clipping on wide classes (10–16 subjects):
      // expand the capture stage to fit the full table scrollWidth and scale
      // uniformly onto landscape A4.
      const tableEl = clone.querySelector('table') as HTMLElement | null;
      const measuredTableW = tableEl ? Math.ceil(tableEl.scrollWidth) + 38 : STAGE_W;
      const captureW = Math.max(STAGE_W, measuredTableW);
      if (captureW > STAGE_W) {
        stage.style.width = `${captureW}px`;
        clone.style.width = `${captureW}px`;
        await new Promise(r => setTimeout(r, 80));
      }

      // Measure clean row & footer boundaries in CSS px relative to clone top.
      const cloneRect = clone.getBoundingClientRect();
      const theadEl = clone.querySelector('thead') as HTMLElement | null;
      const bodyRows = Array.from(clone.querySelectorAll<HTMLElement>('tbody tr'));
      const summaryEl = clone.querySelector('[data-tabulation-summary]') as HTMLElement | null;
      const sigEl = clone.querySelector('[data-tabulation-signatures]') as HTMLElement | null;
      const totalH = Math.max(clone.offsetHeight, clone.scrollHeight);

      const relTop = (el: HTMLElement) => Math.max(0, Math.round(el.getBoundingClientRect().top - cloneRect.top));
      const relBottom = (el: HTMLElement) => Math.min(totalH, Math.round(el.getBoundingClientRect().bottom - cloneRect.top));

      const theadTop = theadEl ? relTop(theadEl) : 0;
      const theadBottom = theadEl ? relBottom(theadEl) : 0;
      const theadH = Math.max(0, theadBottom - theadTop);

      const breakPoints: number[] = [];
      for (const tr of bodyRows) breakPoints.push(relBottom(tr));
      if (summaryEl) breakPoints.push(relTop(summaryEl));
      if (sigEl && !summaryEl) breakPoints.push(relTop(sigEl));

      const SCALE = computeSafeCanvasScale(captureW, totalH, 2.2);
      const captureWFinal = 1123 === captureW ? 1123 : captureW;
      let canvas: HTMLCanvasElement;
      try {
        canvas = await captureElementToCanvas(stage, {
          width: captureWFinal,
          height: totalH,
          scale: SCALE,
          backgroundColor: '#ffffff',
        });
      } catch {
        const { default: html2canvas } = await import('html2canvas');
        canvas = await html2canvas(stage, {
          width: captureWFinal,
          height: totalH,
          scale: SCALE,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
        });
      }

      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
      const PDF_MARGIN = 6;
      const FOOTER_MM = 4;
      const pdfWidth = 297 - PDF_MARGIN * 2;
      const usablePageHeightMm = 210 - PDF_MARGIN * 2 - FOOTER_MM;
      const pxPerMm = canvas.width / pdfWidth; // canvas px per mm on paper
      const cssPerMm = captureW / pdfWidth;
      const maxSliceCssPx = usablePageHeightMm * cssPerMm;

      // Pre-compute row-aligned CSS pixel slices so no row or footer block is cut in half.
      const slices: Array<{ startCss: number; endCss: number; repeatHeader: boolean }> = [];
      let cursor = 0;
      let heightLeft = totalH;
      const summaryTop = summaryEl ? relTop(summaryEl) : totalH;
      while (heightLeft > 2) {
        const isFirst = slices.length === 0;
        const repeatHeader = !isFirst && theadH > 0 && theadH < maxSliceCssPx * 0.4 && cursor < summaryTop;
        const budgetCss = maxSliceCssPx - (repeatHeader ? theadH : 0);
        let end = cursor + budgetCss;
        if (end >= totalH - 2) {
          end = totalH;
        } else {
          // Snap backward to the last safe row/summary boundary inside this page.
          const safeBreak = [...breakPoints].reverse().find(bp => bp > cursor + 40 && bp <= end);
          if (safeBreak) end = safeBreak;
        }
        slices.push({ startCss: cursor, endCss: end, repeatHeader });
        cursor = end;
        heightLeft = totalH - cursor;
      }

      const cssToCanvasY = (cssY: number) => Math.round(cssY * (canvas.height / totalH));
      const theadSrcY = cssToCanvasY(theadTop);
      const theadSrcH = Math.max(0, cssToCanvasY(theadBottom) - theadSrcY);

      for (let i = 0; i < slices.length; i++) {
        const slice = slices[i];
        const srcY = cssToCanvasY(slice.startCss);
        const srcEnd = cssToCanvasY(slice.endCss);
        const bodySrcH = Math.max(1, srcEnd - srcY);
        const extraHeadH = slice.repeatHeader ? theadSrcH : 0;

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = bodySrcH + extraHeadH;
        const ctx = pageCanvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        if (slice.repeatHeader && theadSrcH > 0) {
          ctx.drawImage(canvas, 0, theadSrcY, canvas.width, theadSrcH, 0, 0, canvas.width, theadSrcH);
        }
        ctx.drawImage(canvas, 0, srcY, canvas.width, bodySrcH, 0, extraHeadH, canvas.width, bodySrcH);

        const imgData = pageCanvas.toDataURL('image/png');
        if (i > 0) pdf.addPage();
        const drawH = pageCanvas.height / pxPerMm;
        pdf.addImage(imgData, 'PNG', PDF_MARGIN, PDF_MARGIN, pdfWidth, drawH, undefined, 'FAST');

        if (slices.length > 1) {
          pdf.setFontSize(8);
          pdf.setTextColor(100, 116, 139);
          pdf.text(`Page ${i + 1} / ${slices.length}`, 297 - PDF_MARGIN, 210 - 3, { align: 'right' });
        }
      }

      const safe = (s: string) => sanitizePdfFilename(s, 'sheet');
      pdf.save(`Tabulation_${safe(exam.name)}_${safe(classLevel)}_${sortBy}.pdf`);
    } catch (err) {
      console.error('Tabulation PDF error:', err);
      window.print();
      setPdfError(language === 'bn' ? 'PDF তৈরিতে সমস্যা—প্রিন্ট থেকে Save as PDF করুন।' : 'PDF failed—choose Save as PDF.');
    } finally {
      if (document.body.contains(stage)) {
        document.body.removeChild(stage);
      }
      setIsDownloadingPdf(false);
    }
  };

  // Past-year exam: rows are that exam's examinees (promotion has
  // moved them up; current class would read zero — Sagor 31 Dec).
  const classStudents = selectTabulationStudents(
    students, marks, subjects, exam, classLevel, schoolProfile.academicYear);
  
  const classSubjectsInThisClass = subjects.filter(s => s.classLevel === classLevel);
  const subjectsAssignedToThisExam = classSubjectsInThisClass.filter(s => s.examIds && s.examIds.includes(exam.id));
  const anySubjectAssignedToThisExam = subjectsAssignedToThisExam.length > 0;

  const classSubjects = classSubjectsInThisClass
    .filter(s => {
        if (anySubjectAssignedToThisExam) {
            return s.examIds && s.examIds.includes(exam.id);
        }
        return true;
    })
    .sort((a, b) => a.order - b.order);

  const calculateStats = (studentId: string, studentGroup?: string) => {
    return calculateTotalGPA(classSubjects, marks, studentId, exam.id, studentGroup, exams);
  };

  const processedStudents = classStudents.map(student => {
    const stats = calculateStats(student.id, student.group);
    // Sagor 22 Dec: zero appeared = পরীক্ষা দেয়নি, absent in 4+
    // subjects = বেশি অনুপস্থিত — neither is ফেল, both off the lists.
    const gradedIds = new Set<string>(classSubjects
      .filter(sub => !sub.group || sub.group === 'All' || sub.group === student.group)
      .map(sub => sub.id));
    const appeared = studentAppearedInExam(marks, student.id, exam.id, gradedIds);
    const counted = studentCountedInExamResults(marks, student.id, exam.id, gradedIds);
    const absentSubjects = studentAbsentSubjectCount(marks, student.id, exam.id, gradedIds);
    // One classification for BOTH the row label and the summary counts
    // (audit 22 Dec: summary said অনুপস্থিত ১, rows showed ৫ — the 4
    // extra rows were no-marks students labelled পরীক্ষা দেয়নি).
    // No absent records = নম্বর ওঠেনি, never claimed absent.
    const excludedKind: 'absent' | 'noMarks' | null = counted
      ? null
      : absentSubjects > 0 ? 'absent' : 'noMarks';
    return { ...student, ...stats, appeared, counted, absentSubjects, excludedKind };
  }).sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    // ID অনুযায়ী (Sagor 23 Dec): numeric-aware, same order as marks entry.
    if (sortBy === 'id') return compareStudentId(a, b);

    // Default: Merit (passers first; Play–Class 5 by total, Class 6–10 by GPA — Sagor 23 Dec);
    // পরীক্ষা দেয়নি/বেশি অনুপস্থিত students sit after counted ones.
    if (a.counted && !b.counted) return -1;
    if (!a.counted && b.counted) return 1;
    return compareMeritOrder(a, b, classLevel);
  });

  // Calculate Class Statistics — pass rate over counted students only
  // (sat >= 1 subject, absent in at most 3); পরীক্ষা দেয়নি/বেশি
  // অনুপস্থিত is counted separately, never as failed (Sagor 22 Dec).
  // No-marks students are claimed as neither.
  const appearedStudents = processedStudents.filter(s => s.counted).length;
  // Same excludedKind the rows render — summary and rows cannot disagree.
  const notAppearedStudents = processedStudents.filter(s => s.excludedKind === 'absent').length;
  const noMarksStudents = processedStudents.filter(s => s.excludedKind === 'noMarks').length;
  const passedStudents = processedStudents.filter(s => s.counted && !s.isFail).length;
  const failedStudents = appearedStudents - passedStudents;
  const gpa5Count = processedStudents.filter(s => s.counted && !s.isFail && s.gpa >= 5.0).length;
  const passRate = appearedStudents > 0 ? ((passedStudents / appearedStudents) * 100).toFixed(2) : '0.00';

  const studentCount = processedStudents.length;
  const fontClass = language === 'bn' ? 'font-bangla' : '';
  const rowPaddingClass = studentCount <= 12 
    ? 'py-3 px-1.5' 
    : studentCount <= 18 
      ? 'py-2 px-1' 
      : studentCount <= 26 
        ? 'py-1.5 px-0.5' 
        : 'py-1 px-0.5';

  const baseTableFontSize = classSubjects.length > 12 
    ? 'text-[11px]' 
    : classSubjects.length > 8 
      ? 'text-[11.5px]' 
      : 'text-[12px]';

  return (
    <div
      ref={sheetRef}
      id="tabulation-sheet-inner"
      className={`bg-white text-black print:border-none print:shadow-none p-3 sm:p-4 w-full ${fontClass}`}
      style={{ boxSizing: 'border-box' }}
    >
        {/* Official Header */}
        <div className="text-center mb-3 pb-2 border-b-2 border-black">
             <div className="text-[12px] font-bold text-[#001f3f] tracking-wider mb-0.5">
               بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
             </div>
             <h1 className="text-2xl sm:text-3xl font-black tracking-tight font-serif uppercase leading-tight text-black">
               {language === 'bn' ? (schoolProfile.nameBn || schoolProfile.name) : schoolProfile.name}
             </h1>
             <p className="text-[11.5px] text-gray-800 font-semibold leading-normal mt-0.5">
               {language === 'bn' ? (schoolProfile.addressBn || schoolProfile.address) : schoolProfile.address}
               {schoolProfile.phone && ` | ${language === 'bn' ? 'ফোন' : 'Phone'}: ${formatNumber(schoolProfile.phone, language)}`}
               {schoolProfile.established && ` | ${language === 'bn' ? 'স্থাপিত' : 'Estd'}: ${formatNumber(schoolProfile.established, language)}`}
             </p>
             <div data-tabulation-title className="inline-block border border-black px-4 py-0.5 my-1.5 bg-gray-100 font-black text-[13px] tracking-wider uppercase">
               {language === 'bn' ? 'টেবুলেশন শীট' : 'TABULATION SHEET'}
             </div>
             <p className="text-[12.5px] font-bold text-gray-900">
               {language === 'bn' ? (exam.nameBn || exam.name) : exam.name} 
               {' — '} 
               {language === 'bn' ? (t(`cls_${classLevel.replace(' ', '')}` as any) || classLevel) : classLevel} 
               {' ('}
               {t('academicYear')}: {formatNumber(exam.academicYear || schoolProfile.academicYear, language)}
               {')'}
             </p>
             
             {/* Controls (Hidden in Print & PDF) */}
             <div className="mt-2 flex flex-wrap justify-center items-center gap-x-4 gap-y-2 print:hidden" data-html2canvas-ignore="true">
                <span className="text-xs font-semibold text-gray-600">বাছাই (Sort By):</span>
                <label className="flex items-center gap-1 text-xs cursor-pointer font-medium">
                    <input type="radio" name="sortBy" value="merit" checked={sortBy === 'merit'} onChange={() => setSortBy('merit')} /> মেধা ক্রম (Merit)
                </label>
                <label className="flex items-center gap-1 text-xs cursor-pointer font-medium">
                    <input type="radio" name="sortBy" value="id" checked={sortBy === 'id'} onChange={() => setSortBy('id')} /> আইডি অনুযায়ী (ID)
                </label>
                <label className="flex items-center gap-1 text-xs cursor-pointer font-medium">
                    <input type="radio" name="sortBy" value="name" checked={sortBy === 'name'} onChange={() => setSortBy('name')} /> নাম (Name)
                </label>
                <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={isDownloadingPdf}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0d9488] hover:bg-[#0f766e] disabled:opacity-60 text-white transition-all flex items-center gap-1.5 cursor-pointer"
                >
                    {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>{language === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}</span>
                </button>
                <button
                    type="button"
                    onClick={handleVectorPrint}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white transition-all flex items-center gap-1.5 cursor-pointer"
                    title={language === 'bn' ? 'একদম পরিষ্কার ভেক্টর PDF সেভ বা প্রিন্ট করুন' : 'Print / Save crisp Vector PDF'}
                >
                    <Printer size={14} />
                    <span>{language === 'bn' ? 'ভেক্টর PDF / প্রিন্ট' : 'Vector PDF / Print'}</span>
                </button>
             </div>
             {pdfError && (
               <div className="mt-2 mx-auto max-w-xl rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 print:hidden" data-html2canvas-ignore="true">
                 {pdfError}
               </div>
             )}
        </div>

        {/* Master Tabulation Table */}
        <div className="w-full overflow-x-auto print:overflow-visible">
          <table className={`w-full border-collapse border-2 border-black text-black leading-tight table-auto ${baseTableFontSize}`}>
              <thead>
                  <tr className="bg-gray-200 text-black font-extrabold border-b border-black">
                      <th className="border border-black px-1.5 py-2.5 text-center align-middle w-9" rowSpan={2}>
                          {language === 'bn' ? 'ক্রম' : 'SL'}
                      </th>
                      <th className="border border-black px-1.5 py-2.5 text-center align-middle w-14" rowSpan={2}>
                          {language === 'bn' ? 'রোল' : 'Roll'}
                      </th>
                      <th className="border border-black px-3 py-2.5 text-left align-middle min-w-[130px]" rowSpan={2}>
                          {language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}
                      </th>
                      {classSubjects.map(sub => {
                          const rawName = language === 'bn' ? (sub.nameBn || sub.name) : sub.name;
                          const shortName = shortenSubjectName(rawName);
                          const subColumns = (sub.hasCQ ? 1 : 0) + (sub.hasMCQ ? 1 : 0) + 1;
                          return (
                              <th 
                                key={sub.id} 
                                className="border border-black px-1 py-2 text-center font-bold align-middle bg-gray-100" 
                                colSpan={subColumns}
                              >
                                  <div className="text-[11px] font-extrabold leading-snug px-0.5 text-center break-words whitespace-normal max-w-[75px] mx-auto">
                                      {shortName}
                                  </div>
                              </th>
                          );
                      })}
                      <th className="border border-black px-1.5 py-2.5 bg-gray-200 text-center align-middle w-12" rowSpan={2}>
                          {language === 'bn' ? 'মোট' : 'Total'}
                      </th>
                      <th className="border border-black px-1.5 py-2.5 bg-gray-200 text-center align-middle w-12" rowSpan={2}>
                          {language === 'bn' ? 'জিপিএ' : 'GPA'}
                      </th>
                      <th className="border border-black px-1.5 py-2.5 bg-gray-200 text-center align-middle w-11" rowSpan={2}>
                          {language === 'bn' ? 'গ্রেড' : 'Grade'}
                      </th>
                      <th className="border border-black px-1.5 py-2.5 bg-gray-200 text-center align-middle w-14" rowSpan={2}>
                          {language === 'bn' ? 'ফলাফল' : 'Result'}
                      </th>
                  </tr>
                  <tr className="bg-gray-100 text-black">
                      {classSubjects.map(sub => (
                          <React.Fragment key={`sub-header-${sub.id}`}>
                              {sub.hasCQ && <th className="border border-black px-0.5 py-1 text-[9.5px] text-gray-800 font-bold text-center align-middle min-w-[28px]">{t('cq') || 'CQ'}</th>}
                              {sub.hasMCQ && <th className="border border-black px-0.5 py-1 text-[9.5px] text-gray-800 font-bold text-center align-middle min-w-[28px]">{t('mcq') || 'MCQ'}</th>}
                              <th className="border border-black px-0.5 py-1 text-[10px] font-black text-center align-middle min-w-[32px]">{t('tot') || 'মোট'}</th>
                          </React.Fragment>
                      ))}
                  </tr>
              </thead>
              <tbody>
                  {processedStudents.map((student, idx) => {
                      const isPassing = !student.isFail;
                      return (
                          <tr 
                            key={student.id} 
                            className={`border-b border-black/70 hover:bg-yellow-50/40 ${idx % 2 === 1 ? 'bg-gray-50/60' : 'bg-white'}`}
                          >
                              {/* Position / SL */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono font-bold text-black`}>
                                  {formatNumber(idx + 1, language)}
                              </td>
                              {/* Roll No */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono font-bold text-black`}>
                                  {student.studentId ? formatNumber(student.studentId, language) : '—'}
                              </td>
                              {/* Student Name */}
                              <td className={`border border-black ${rowPaddingClass} px-2.5 font-bold text-black text-left align-middle whitespace-nowrap overflow-hidden text-ellipsis`}>
                                  <span className="text-[12px]">{language === 'bn' ? (student.nameBn || student.name) : student.name}</span>
                                  {student.group && (
                                    <span className="ml-1 text-[9.5px] font-normal text-gray-600">
                                      ({student.group === 'Science' ? 'বিজ্ঞান' : student.group === 'General' ? 'সাধারণ' : student.group})
                                    </span>
                                  )}
                              </td>
                              {/* Subject Marks */}
                              {classSubjects.map(sub => {
                                  const isApplicable = !sub.group || sub.group === 'All' || sub.group === student.group;
                                  if (!isApplicable) {
                                      return (
                                          <React.Fragment key={`sub-cell-${sub.id}-${student.id}`}>
                                              {sub.hasCQ && <td className={`border border-black ${rowPaddingClass} text-center align-middle text-gray-400 font-mono`}>—</td>}
                                              {sub.hasMCQ && <td className={`border border-black ${rowPaddingClass} text-center align-middle text-gray-400 font-mono`}>—</td>}
                                              <td className={`border border-black ${rowPaddingClass} text-center align-middle text-gray-400 font-mono`}>—</td>
                                          </React.Fragment>
                                      );
                                  }

                                  // Same consolidated mark the row GPA/total
                                  // already use — a contribution-weighted
                                  // exam must show its weighted value in
                                  // the cell, not the raw mark.
                                  const mark = getConsolidatedMark(student.id, sub.id, exam.id, exams, marks);
                                  const val = mark ? mark.obtained : 0;
                                  const isTotalFail = mark ? (mark.isAbsent || val < sub.passMarks) : (sub.passMarks > 0);
                                  
                                  const isCQFail = !mark?.isAbsent && sub.hasCQ && (mark?.obtainedCQ ?? 0) < (sub.cqPassMarks ?? 0);
                                  const isMCQFail = !mark?.isAbsent && sub.hasMCQ && (mark?.obtainedMCQ ?? 0) < (sub.mcqPassMarks ?? 0);
                                  const specificFail = isCQFail || isMCQFail || isTotalFail;

                                  return (
                                      <React.Fragment key={`sub-cell-${sub.id}-${student.id}`}>
                                          {sub.hasCQ && (
                                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono ${isCQFail || mark?.isAbsent ? 'text-red-700 font-bold bg-red-50/30' : 'text-gray-800'}`}>
                                                  {mark?.isAbsent ? 'অনুপ' : (mark?.obtainedCQ !== undefined ? formatNumber(mark.obtainedCQ, language) : '—')}
                                              </td>
                                          )}
                                          {sub.hasMCQ && (
                                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono ${isCQFail || mark?.isAbsent ? 'text-red-700 font-bold bg-red-50/30' : 'text-gray-800'}`}>
                                                  {mark?.isAbsent ? 'অনুপ' : (mark?.obtainedMCQ !== undefined ? formatNumber(mark.obtainedMCQ, language) : '—')}
                                              </td>
                                          )}
                                          <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono font-bold ${specificFail ? 'text-red-700 font-black bg-red-50/40' : 'text-black'}`}>
                                              {mark ? (mark.isAbsent ? (language === 'bn' ? 'অনুপ' : 'Abs') : formatNumber(val, language)) : '—'}
                                          </td>
                                      </React.Fragment>
                                  );
                              })}
                              {/* Total Marks */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono font-black bg-gray-50 text-black`}>
                                  {formatNumber(student.totalMarks, language)}
                              </td>
                              {/* GPA */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-mono font-black bg-gray-50 ${isPassing ? 'text-black' : 'text-red-700'}`}>
                                  {student.counted ? formatNumber(student.gpa.toFixed(2), language) : '—'}
                              </td>
                              {/* Letter Grade */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-black bg-gray-50 ${isPassing ? (student.grade === 'A+' ? 'text-emerald-800' : 'text-black') : 'text-red-700'}`}>
                                  {student.counted ? student.grade : '—'}
                              </td>
                              {/* Status */}
                              <td className={`border border-black ${rowPaddingClass} text-center align-middle font-bold text-[10.5px] whitespace-nowrap`}>
                                  {student.excludedKind === 'absent' ? (
                                    <span className="text-gray-600 font-extrabold">{language === 'bn' ? (student.appeared ? 'বেশি অনুপস্থিত' : 'পরীক্ষা দেয়নি') : (student.appeared ? 'Absent 4+' : 'Did not sit')}</span>
                                  ) : student.excludedKind === 'noMarks' ? (
                                    <span className="text-gray-600 font-extrabold">{language === 'bn' ? 'নম্বর ওঠেনি' : 'No marks yet'}</span>
                                  ) : isPassing ? (
                                    <span className="text-emerald-800 font-extrabold">{language === 'bn' ? 'উত্তীর্ণ' : 'Passed'}</span>
                                  ) : (
                                    <span className="text-red-700 font-extrabold">{language === 'bn' ? 'অনুত্তীর্ণ' : 'Failed'}</span>
                                  )}
                              </td>
                          </tr>
                      );
                  })}
              </tbody>
          </table>
        </div>
        
        {/* Statistical Summary Bar */}
        <div data-tabulation-summary className="mt-3 border-2 border-black bg-gray-100 p-2 text-[11px] font-bold text-black flex flex-wrap justify-between items-center gap-2">
            <div className="flex items-center gap-1.5">
                <span>{language === 'bn' ? 'মোট পরীক্ষার্থী:' : 'Total Candidates:'}</span>
                <span className="font-mono font-black bg-white px-2 py-0.5 border border-black">{formatNumber(appearedStudents, language)}</span>
            </div>
            <div className="flex items-center gap-1.5">
                <span className="text-emerald-900">{language === 'bn' ? 'কৃতকার্য (উত্তীর্ণ):' : 'Passed:'}</span>
                <span className="font-mono font-black bg-white text-emerald-800 px-2 py-0.5 border border-black">{formatNumber(passedStudents, language) || (language === 'bn' ? '০' : '0')}</span>
            </div>
            <div className="flex items-center gap-1.5">
                <span className="text-red-900">{language === 'bn' ? 'অকৃতকার্য (অনুত্তীর্ণ):' : 'Failed:'}</span>
                <span className="font-mono font-black bg-white text-red-700 px-2 py-0.5 border border-black">{formatNumber(failedStudents, language)}</span>
            </div>
            {notAppearedStudents > 0 && (
            <div className="flex items-center gap-1.5">
                <span className="text-gray-700">{language === 'bn' ? 'পরীক্ষা দেয়নি/বেশি অনুপস্থিত:' : 'Did not sit/absent 4+:'}</span>
                <span className="font-mono font-black bg-white text-gray-700 px-2 py-0.5 border border-black">{formatNumber(notAppearedStudents, language)}</span>
            </div>
            )}
            {noMarksStudents > 0 && (
            <div className="flex items-center gap-1.5">
                <span className="text-gray-700">{language === 'bn' ? 'নম্বর ওঠেনি:' : 'No marks yet:'}</span>
                <span className="font-mono font-black bg-white text-gray-700 px-2 py-0.5 border border-black">{formatNumber(noMarksStudents, language)}</span>
            </div>
            )}
            <div className="flex items-center gap-1.5">
                <span>{language === 'bn' ? 'জিপিএ ৫.০০:' : 'GPA 5.00:'}</span>
                <span className="font-mono font-black bg-white px-2 py-0.5 border border-black">{formatNumber(gpa5Count, language)}</span>
            </div>
            <div className="flex items-center gap-1.5">
                <span className="text-[#001f3f]">{language === 'bn' ? 'পাসের হার:' : 'Pass Rate:'}</span>
                <span className="font-mono font-black bg-white text-[#001f3f] px-2 py-0.5 border border-black">{formatNumber(passRate, language)}%</span>
            </div>
        </div>

        {/* Official 3-Column Signatures with guaranteed solid lines */}
        <div data-tabulation-signatures className="mt-6 flex justify-between items-end text-[11px] pt-2 break-inside-avoid">
             <div className="w-52 text-center flex flex-col items-center">
                 <div className="h-8 w-full" />
                 <div className="w-40 h-[1.5px] bg-black my-1" />
                 <div className="font-bold text-black uppercase">
                     {language === 'bn' ? 'প্রস্তুতকারী' : 'Prepared By'}
                 </div>
                 <div className="text-[9.5px] text-gray-700 font-semibold">
                     {language === 'bn' ? 'সহকারী শিক্ষক' : 'Assistant Teacher'}
                 </div>
             </div>
             <div className="w-52 text-center flex flex-col items-center">
                 <div className="h-8 w-full" />
                 <div className="w-40 h-[1.5px] bg-black my-1" />
                 <div className="font-bold text-black uppercase">
                     {language === 'bn' ? 'যাচাইকারী' : 'Verified By'}
                 </div>
                 <div className="text-[9.5px] text-gray-700 font-semibold">
                     {language === 'bn' ? 'পরীক্ষা নিয়ন্ত্রণ কমিটি' : 'Exam Committee'}
                 </div>
             </div>
             <div className="w-60 text-center flex flex-col items-center">
                 <div className="h-8 flex items-center justify-center">
                     {schoolProfile.signatureUrl && (
                         <img src={schoolProfile.signatureUrl} className="h-7 object-contain" alt="Signature" referrerPolicy="no-referrer" />
                     )}
                 </div>
                 <div className="w-44 h-[1.5px] bg-black my-1" />
                 <div className="font-bold text-black uppercase">
                     {language === 'bn' ? (schoolProfile.headMasterNameBn || schoolProfile.headMasterName || 'সুপার / প্রধান শিক্ষক') : (schoolProfile.headMasterName || 'Headmaster')}
                 </div>
                 <div className="text-[9.5px] text-gray-700 font-semibold uppercase">
                     {language === 'bn' ? 'সুপার / অধ্যক্ষ' : 'Superintendent / Principal'}
                 </div>
             </div>
        </div>
    </div>
  );
};
