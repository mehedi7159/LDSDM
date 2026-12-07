/**
 * Blank marksheet — PDF round 2 (7 Dec 2026, Mehedi's emergency fix).
 *
 * Round 1 (19feec1d) did NOT work on the real print — his photos
 * (7 Dec 17:37, বার্ষিক পরীক্ষা ২০২৬, শিশু, ৫ বিষয়) prove it:
 *  1. The black "নম্বর ফর্দ" badge is still a black blob ON the
 *     "বার্ষিক পরীক্ষা ২০২৬" line in the printed PDF (html2canvas
 *     renders the filled badge over the year line; the round-1
 *     flex/leading fix did not survive the real PDF path).
 *  2. Forms are CUT at the page edges — the page element is taller
 *     than the fixed html2canvas height (1123px), so the canvas crops
 *     it, and the image is placed full-bleed (0, 0, 210, 297) so the
 *     printer clips the edges too.
 *  3. Big empty gap between the table and the signature line —
 *     `min-h-[960px]` / `min-h-[490px]` slips + `justify-between`
 *     stretch the form and push the footer away from the table.
 *  4. "A4 Page #N of M" and "(… গ্রিড নম্বর ফর্ম)" annotations leak
 *     into the PDF — `print:hidden` does nothing for html2canvas
 *     (screen render), so they must be removed from the clone.
 *  5. শ্রেণি + বিষয় + পূর্ণমান are on 3 grid rows — he wants them on
 *     ONE line (শ্রেণি: শিশু · বিষয়: বাংলা · পূর্ণমান: ১০০).
 *
 * Follows the scripts/verify-*.ts pattern: node:assert + tsx, no test
 * framework. Run: npx tsx scripts/verify-marksheet-pdf-round2-2026-12-07.ts
 * (or npm run test:marksheet-pdf-round2).
 * The real-PDF render check is separate (scripts/__pdf_round2_render*,
 * headless Chromium + the same html2canvas/jsPDF path) — this script
 * only asserts the source-level mechanisms.
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// NFD: the source writes য় as single codepoint U+09DF, typed literals
// come out as য + nukta — normalize so includes() matches.
const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'components', 'BlankMarksheetView.tsx'),
  'utf8',
).normalize('NFD');

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (e: any) {
    failed++;
    console.error(`✗ ${name}\n  ${e.message.split('\n')[0]}`);
  }
}

// The slip info block: between the info comment and the table comment
// (the comment was reworded in round 2 — try the new marker first).
const infoStart = (() => {
  const n = src.indexOf('on ONE line');
  if (n >= 0) return src.lastIndexOf('{/*', n);
  return src.indexOf('Class, Subject, Full Marks Info');
})();
const infoEnd = src.indexOf('Student Marks Table');
const infoBlock = infoStart >= 0 && infoEnd > infoStart ? src.slice(infoStart, infoEnd) : '';

// The download function body.
const dlStart = src.indexOf('handleDownloadPDF');
const dlEnd = src.indexOf('Render a Single Subject Marksheet Slip');
const dlBody = dlStart >= 0 && dlEnd > dlStart ? src.slice(dlStart, dlEnd) : '';

// --- 1. Badge: label stays, filled background goes ---
check('badge label "নম্বর ফর্দ" still present (plain text)', () => {
  assert.ok(src.includes('নম্বর ফর্দ'), 'badge text missing');
});
check('badge has NO filled background anywhere (no bg-black)', () => {
  assert.ok(!src.includes('bg-black'), 'bg-black still in source — html2canvas turns it into a black blob');
});
check('badge span is not a filled chip (no bg- color on the label)', () => {
  const i = src.indexOf('নম্বর ফর্দ');
  const window = src.slice(Math.max(0, i - 400), i + 40);
  assert.ok(!/bg-[a-z]/.test(window), 'badge still carries a bg-* class');
});

// --- 2. Page annotations: screen only, never in the PDF ---
check('page annotations marked pdf-exclude (both layouts)', () => {
  const marks = (src.match(/pdf-exclude/g) || []).length;
  assert.ok(marks >= 2, `expected >= 2 pdf-exclude markers, found ${marks}`);
});
check('annotations still print:hidden (browser print)', () => {
  assert.ok(src.includes('print:hidden'), 'print:hidden missing');
});
check('clone strips pdf-exclude before html2canvas', () => {
  assert.ok(dlBody.includes('.pdf-exclude'), 'download fn never mentions .pdf-exclude');
  assert.ok(/querySelectorAll\(['"]\.pdf-exclude['"]\)/.test(dlBody), 'no querySelectorAll(.pdf-exclude) in download fn');
  assert.ok(dlBody.includes('.remove()'), 'no .remove() on excluded nodes');
});

// --- 3. One line: শ্রেণি · বিষয় · পূর্ণমান ---
check('info block has শ্রেণি + বিষয় + পূর্ণমান on one line', () => {
  assert.ok(infoBlock.includes('শ্রেণি'), 'শ্রেণি missing from info block');
  assert.ok(infoBlock.includes('বিষয়'), 'বিষয় missing from info block');
  assert.ok(infoBlock.includes('পূর্ণমান'), 'পূর্ণমান missing from info block');
  assert.ok(infoBlock.includes('·'), 'expected · separators in the one-line header');
});
check('info block is a flex row, not a 2-col grid', () => {
  assert.ok(/flex/.test(infoBlock), 'info block is not flex');
  assert.ok(!infoBlock.includes('grid grid-cols-2'), 'info block still uses grid grid-cols-2');
});
check('CQ/MCQ marks still shown inline (no data lost)', () => {
  assert.ok(infoBlock.includes('CQ:'), 'CQ marks dropped from info line');
  assert.ok(infoBlock.includes('MCQ:'), 'MCQ marks dropped from info line');
});

// --- 4. No stretch: footer follows the table ---
check('no min-h-[960px] slip stretch (2-per-page)', () => {
  assert.ok(!src.includes('min-h-[960px]'), 'min-h-[960px] still stretches the slip');
});
check('no min-h-[490px] slip stretch (compact)', () => {
  assert.ok(!src.includes('min-h-[490px]'), 'min-h-[490px] still stretches the slip');
});
check('no min-h-[1050px] page stretch', () => {
  assert.ok(!src.includes('min-h-[1050px]'), 'min-h-[1050px] still stretches the page');
});
check('slip is not justify-between (footer must follow the table)', () => {
  const i = src.indexOf('w-[48.5%] flex flex-col');
  assert.ok(i >= 0, 'slip outer div not found');
  const cls = src.slice(i, i + 220);
  assert.ok(!cls.includes('justify-between'), `slip still justify-between: ${cls.slice(0, 120)}`);
});

// --- 5. PDF geometry: measured height + safe printer margins ---
check('no fixed html2canvas height: 1123 (crops taller pages)', () => {
  assert.ok(!dlBody.includes('height: 1123'), 'fixed height: 1123 still crops pages taller than 1123px');
});
check('canvas height is measured from the clone', () => {
  assert.ok(/offsetHeight|scrollHeight/.test(dlBody), 'no measured height (offsetHeight/scrollHeight) in download fn');
});
check('no full-bleed addImage (0, 0, 210, 297) — printer clips edges', () => {
  assert.ok(!/addImage\(imgData, 'JPEG', 0, 0, 210, 297\)/.test(dlBody), 'full-bleed addImage call still present');
});
check('image placed with safe margins (variables, not literals)', () => {
  assert.ok(/pdf\.addImage\(imgData, 'JPEG', [a-zA-Z]/.test(dlBody), 'addImage still uses literal placement');
  assert.ok(/MARGIN|margin/i.test(dlBody), 'no margin constant in download fn');
});

// --- 6. Top margin + cut-line spacing tight (Mehedi, 7 Dec 17:45) ---
// "পাতার ওপরে আর কাটার দাগের জায়গায় বেশ ভালো ফাঁকা থাকে — জায়গার
// সমস্যা হলে এখান থেকে কমানো যায়।" So the page padding and the
// spacing around the cut lines are cut to give the forms room.
// The sheets section only (from the container comment — the earlier
// 'a4-sheet-page' also matches the querySelectorAll in the download
// fn, which would pull in the controls + slip footer).
const sheetsSection = src.slice(src.indexOf('Marksheet Sheets Container'));
check('page padding tight: p-2 on both A4 layouts (was p-3 / p-4)', () => {
  assert.ok(!src.includes('p-3 mb-8'), '4-per-page still p-3');
  assert.ok(!src.includes('p-4 mb-8'), '2-per-page still p-4');
  const n = (src.match(/p-2 mb-8/g) || []).length;
  assert.ok(n >= 2, `expected p-2 mb-8 on both layouts, found ${n}`);
});
check('horizontal cut line tight: no my-0.5, py-0.5 + px-2', () => {
  assert.ok(!src.includes('my-0.5'), 'horizontal cut line still has my-0.5');
  assert.ok(src.includes('px-2 py-0.5'), 'horizontal cut line not px-2 py-0.5');
});
check('vertical cut lines tight: py-1 x2 (4-per-page), py-2 x1 (2-per-page)', () => {
  assert.ok(!src.includes('py-4 text-gray-400'), '2-per-page cut column still py-4');
  const n1 = (src.match(/py-1 text-gray-400/g) || []).length;
  const n2 = (src.match(/py-2 text-gray-400/g) || []).length;
  assert.ok(n1 === 2, `expected 2 py-1 cut columns, found ${n1}`);
  assert.ok(n2 === 1, `expected 1 py-2 cut column (2-per-page), found ${n2}`);
});
check('sheet rows use gap-1, not gap-2 (slips get the width)', () => {
  assert.ok(!sheetsSection.includes('gap-2'), 'sheet rows still gap-2');
  const n = (sheetsSection.match(/gap-1/g) || []).length;
  assert.ok(n >= 3, `expected gap-1 on sheet rows, found ${n}`);
});
check('2-per-page cut column narrowed w-4 -> w-3', () => {
  assert.ok(!sheetsSection.includes('w-4'), '2-per-page cut column still w-4');
});
check('slip footer margin tight: mt-1 (was mt-2)', () => {
  assert.ok(!src.includes('mt-2 pt-1.5'), 'slip footer still mt-2');
  assert.ok(src.includes('mt-1 pt-1.5'), 'slip footer not mt-1 pt-1.5');
});

// --- 7. Guards: round-1 All-Classes behaviour untouched ---
check('All-Classes pooling still present', () => {
  assert.ok(src.includes('ALL_CLASSES'), 'ALL_CLASSES gone');
  assert.ok(src.includes('orderedClasses.flatMap'), 'pooled renderItems gone');
  assert.ok(src.includes('chunkSize'), 'chunkSize paging gone');
});
check('PDF filename logic unchanged', () => {
  assert.ok(src.includes('Marksheet_'), 'Marksheet_ filename gone');
  assert.ok(src.includes('AllClasses'), 'AllClasses filename part gone');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
