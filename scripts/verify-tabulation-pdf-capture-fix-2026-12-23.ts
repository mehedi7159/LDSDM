/**
 * verify-tabulation-pdf-capture-fix-2026-12-23.ts — Sagor 23 Dec:
 * preview ঠিক, PDF download-এ অনেক কিছু ভাঙা (header সারি কাটা,
 * সারাংশের সংখ্যার বাক্স সরে গেছে/কাটা, শিরোনাম বাক্স ছোট)।
 *
 * Root cause: live element captured in place with windowWidth reflow;
 * html2canvas misplaces Bengali text under tight line-height and
 * inline summary boxes. Fix = repo's proven stage pattern
 * (ResultView/BlankMarksheetView): clone to offscreen fixed-width
 * landscape-A4 stage, fonts.ready, settle, capture-only CSS with
 * generous line-height + inline-flex summary/title boxes, safe
 * 5mm PDF margins. Screen preview untouched.
 *
 * Run: npx tsx scripts/verify-tabulation-pdf-capture-fix-2026-12-23.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (cond) console.log(`  PASS: ${name}`);
  else { failures++; console.log(`  FAIL: ${name}${detail ? ` — ${detail}` : ''}`); }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const view = fs.readFileSync(path.join(root, 'components/ClassResultView.tsx'), 'utf8');
const handler = view.slice(view.indexOf('handleDownloadPdf'), view.indexOf('const classStudents'));

check('captures a clone on an offscreen stage, not the live element',
  /cloneNode\(true\)/.test(handler) && /-9999px/.test(handler) &&
  !/html2canvas\(element/.test(handler));
check('stage is fixed landscape-A4 width (1123px = 297mm @96dpi)',
  /1123px/.test(handler) && /width: 1123/.test(handler));
check('waits for fonts before capture', /fonts\.ready/.test(handler));
check('controls stripped from clone', /data-html2canvas-ignore/.test(handler) && /\.remove\(\)/.test(handler));
check('capture CSS: generous table line-height (Bengali header not clipped)',
  /line-height:\s*1\.[5-9]/.test(handler));
check('capture CSS: summary value boxes inline-flex centred',
  /data-tabulation-summary/.test(view) && /inline-flex/.test(handler));
check('capture CSS: title box padded inline-flex (not shrunk/clipped)',
  /data-tabulation-title/.test(view) && /data-tabulation-title/.test(handler));
check('capture CSS: table wrapper overflow visible in clone',
  /overflow:\s*visible/.test(handler));
check('stage removed after capture (finally)', /finally[\s\S]{0,300}removeChild\(stage\)/.test(handler));
check('safe PDF margins, not full-bleed 0,0,297',
  /PDF_MARGIN/.test(handler) && !/addImage\(imgData, 'JPEG', 0,/.test(handler));
check('still landscape A4, multi-page, .pdf save, print fallback',
  /orientation: 'landscape'/.test(handler) && /addPage\(\)/.test(handler) &&
  /pdf\.save\(`Tabulation_/.test(handler) && /window\.print\(\)/.test(handler));
check('screen markup/classes otherwise untouched (leading-tight preview kept)',
  view.includes('leading-tight table-auto'));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
