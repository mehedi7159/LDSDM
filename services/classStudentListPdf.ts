/**
 * Class student list PDF for the attendance register (Sagor,
 * 31 Dec 2026): promoted students downloaded as a clean office
 * sheet — roll, ID, name, father, mother, mobile, birth date.
 * Plain register look, system font (Anek Bangla via .font-bangla),
 * one flat teal touch, no decoration. Missing data stays blank;
 * nothing is invented. Capture/download reuses examPdfExport so
 * Bengali shaping and the repeating table head come for free.
 */
import type { Student } from '../types/student';
import type { PromotionHistoryRecord } from '../types/promotion';
import { escapeHtml, exportStyledElementToPdf, sanitizePdfFilename } from './examPdfExport';
import { parseSortNumber } from './sortableList';
import { getStudentRoll } from './utils';

export type ClassListScope = 'all' | 'promoted';

export interface ClassListRow {
  roll: string;
  id: string;
  name: string;
  father: string;
  mother: string;
  mobile: string;
  birthDate: string;
}

export const CLASS_LIST_COLUMNS: Array<{
  key: keyof ClassListRow;
  bn: string;
  en: string;
  width: number;
  align: 'center' | 'left';
}> = [
  { key: 'roll', bn: 'রোল', en: 'Roll', width: 44, align: 'center' },
  { key: 'id', bn: 'আইডি', en: 'ID', width: 74, align: 'center' },
  { key: 'name', bn: 'শিক্ষার্থীর নাম', en: 'Student Name', width: 158, align: 'left' },
  { key: 'father', bn: 'বাবার নাম', en: "Father's Name", width: 138, align: 'left' },
  { key: 'mother', bn: 'মায়ের নাম', en: "Mother's Name", width: 138, align: 'left' },
  { key: 'mobile', bn: 'মোবাইল নম্বর', en: 'Mobile', width: 108, align: 'center' },
  { key: 'birthDate', bn: 'জন্ম তারিখ', en: 'Birth Date', width: 86, align: 'center' },
];

const clean = (v?: string | null) => String(v ?? '').trim();

/**
 * Rows for one class in roll order. 'all' = everyone currently in
 * the class (promoted-in + retained — the register list);
 * 'promoted' = only students promoted into this class for the
 * chosen academic year, per promotion history. Former/inactive
 * students never appear; blank rolls go last.
 */
export function buildClassListRows(
  students: Student[],
  promotionHistory: PromotionHistoryRecord[],
  opts: { classLevel: string; academicYear: string; scope: ClassListScope },
): ClassListRow[] {
  const promotedIds = new Set<string>();
  if (opts.scope === 'promoted') {
    for (const rec of promotionHistory || []) {
      if (rec.targetClass !== opts.classLevel) continue;
      if (String(rec.targetAcademicYear) !== String(opts.academicYear)) continue;
      for (const row of rec.students || []) {
        if (row.action === 'PROMOTE') promotedIds.add(row.studentId);
      }
    }
  }

  const inClass = (students || []).filter((s) =>
    (s.classLevel === opts.classLevel || s.classId === opts.classLevel) &&
    !s.isFormer && s.status !== 'Former' && s.status !== 'inactive' && s.status !== 'Inactive',
  );
  const picked = opts.scope === 'promoted'
    ? inClass.filter((s) => promotedIds.has(s.id))
    : inClass;

  const rows = picked.map((s) => ({
    roll: clean(getStudentRoll(s)),
    id: clean(s.studentId || s.studentCode),
    name: clean(s.nameBn || s.name),
    father: clean(s.fatherNameBn || s.fatherName),
    mother: clean(s.motherNameBn || s.motherName),
    mobile: clean(s.guardianPhone),
    birthDate: clean(s.dateOfBirth),
  }));

  rows.sort((a, b) => {
    const ra = parseSortNumber(a.roll);
    const rb = parseSortNumber(b.roll);
    if (ra === null && rb === null) return a.name.localeCompare(b.name);
    if (ra === null) return 1;
    if (rb === null) return -1;
    return ra - rb || a.name.localeCompare(b.name);
  });
  return rows;
}

export interface ClassListSheetOptions {
  schoolName: string;
  address?: string;
  classLevel: string;
  academicYear: string;
  scope: ClassListScope;
  rows: ClassListRow[];
  language: 'bn' | 'en';
}

/** The printable sheet as HTML — same inline-style pattern as the
 *  marks sheet in MarksEntry, so capture matches everywhere. */
export function buildClassListSheetHtml(opts: ClassListSheetOptions): string {
  const bn = opts.language === 'bn';
  const title = opts.scope === 'promoted'
    ? (bn ? 'উত্তীর্ণ শিক্ষার্থীদের তালিকা' : 'Promoted Students List')
    : (bn ? 'শিক্ষার্থীদের তালিকা' : 'Student List');
  const head = CLASS_LIST_COLUMNS.map((c) =>
    `<th style="border:1px solid #99f6e4;padding:6px 5px;width:${c.width}px;text-align:${c.align};font-weight:700;">${bn ? c.bn : c.en}</th>`,
  ).join('');
  const body = opts.rows.map((r, i) =>
    `<tr style="background:${i % 2 ? '#f0fdfa' : '#ffffff'};">` +
    CLASS_LIST_COLUMNS.map((c) =>
      `<td style="border:1px solid #cbd5e1;padding:5px;text-align:${c.align};${c.key === 'name' ? 'font-weight:600;' : ''}">${escapeHtml(r[c.key])}</td>`,
    ).join('') +
    '</tr>',
  ).join('');

  return `
  <div class="font-bangla">
    <div style="text-align:center;border-bottom:2px solid #0d9488;padding-bottom:10px;margin-bottom:12px;">
      <div style="font-size:20px;font-weight:800;line-height:1.3;color:#0f172a;">${escapeHtml(opts.schoolName)}</div>
      ${opts.address ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(opts.address)}</div>` : ''}
      <div style="display:inline-block;margin-top:8px;padding:3px 16px;border:1px solid #0d9488;background:#f0fdfa;color:#115e59;font-size:12px;font-weight:700;">${title}</div>
      <div style="font-size:12px;font-weight:700;margin-top:6px;color:#0f172a;">
        ${bn ? 'শ্রেণি' : 'Class'}: ${escapeHtml(opts.classLevel)} &nbsp;|&nbsp; ${bn ? 'শিক্ষাবর্ষ' : 'Academic Year'}: ${escapeHtml(opts.academicYear)} &nbsp;|&nbsp; ${bn ? 'মোট শিক্ষার্থী' : 'Total Students'}: ${opts.rows.length}
      </div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:11.5px;color:#0f172a;">
      <thead>
        <tr style="background:#0d9488;color:#ffffff;">${head}</tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
    <div data-pdf-keep="1" style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:42px;font-size:11px;font-weight:700;color:#0f172a;">
      <div style="width:180px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${bn ? 'শ্রেণি শিক্ষকের স্বাক্ষর' : 'Class Teacher'}</div>
      <div style="width:180px;text-align:center;border-top:1.5px solid #0f172a;padding-top:4px;">${bn ? 'অধ্যক্ষ / সুপার' : 'Principal / Superintendent'}</div>
    </div>
  </div>
  `;
}

/** Build the sheet offscreen and download it as an A4 PDF. */
export async function downloadClassStudentListPdf(
  opts: ClassListSheetOptions,
): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const sheet = document.createElement('div');
  sheet.className = 'font-bangla';
  sheet.style.padding = '18px 20px';
  sheet.style.background = '#ffffff';
  sheet.style.color = '#0f172a';
  sheet.innerHTML = buildClassListSheetHtml(opts);
  const fname = `Student_List_${sanitizePdfFilename(opts.classLevel)}_${sanitizePdfFilename(opts.academicYear)}${opts.scope === 'promoted' ? '_Promoted' : ''}`;
  return exportStyledElementToPdf(sheet, {
    filename: fname,
    orientation: 'portrait',
    marginMm: 8,
    desiredScale: 2.1,
    footerLeft: `${opts.classLevel} • ${opts.academicYear}`,
  });
}
