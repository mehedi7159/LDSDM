/**
 * verify-tabulation-pdf-download-2026-12-23.ts — Sagor 23 Dec:
 * ট্যাবুলেশন PDF download-এর অপশন আনো।
 *
 * Reuse the repo's existing PDF pattern (DuesPrintModal etc.):
 * html2canvas + jsPDF, both already dependencies — no new dep.
 * Button lives inside ClassResultView's controls row (print:hidden +
 * data-html2canvas-ignore), so the capture of #tabulation-sheet-inner
 * automatically carries the chosen sort (ID/merit), class/exam title,
 * summary bar and signatures. Landscape A4 (tabulation is wide),
 * multi-page slicing like DuesPrintModal, print fallback on error.
 *
 * Run: npx tsx scripts/verify-tabulation-pdf-download-2026-12-23.ts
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
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

check('jspdf + html2canvas already dependencies (no new dep)',
  !!pkg.dependencies?.jspdf && !!pkg.dependencies?.html2canvas);
check('PDF button labelled PDF ডাউনলোড', view.includes('PDF ডাউনলোড'));
check('button wired to download handler', /onClick=\{handleDownloadPdf\}/.test(view));
check('handler captures the tabulation sheet element',
  /tabulation-sheet-inner/.test(view) && /html2canvas\(/.test(view));
check('lazy dynamic imports (no bundle bloat on page load)',
  /import\('html2canvas'\)/.test(view) && /import\('jspdf'\)/.test(view) &&
  !/^import .* from '(html2canvas|jspdf)'/m.test(view));
check('landscape A4 jsPDF', /orientation: 'landscape'/.test(view) && /format: 'a4'/.test(view));
check('multi-page slicing loop', /while \(heightLeft > /.test(view) && /pdf\.addPage\(\)/.test(view));
check('saves a .pdf file', /pdf\.save\(`Tabulation_/.test(view));
check('filename carries class + sort', /classLevel/.test(view.split('pdf.save')[1]?.slice(0, 200) || '') &&
  /sortBy/.test(view.split('pdf.save')[1]?.slice(0, 200) || ''));
check('controls hidden from print and canvas capture',
  view.includes('print:hidden') && view.includes('data-html2canvas-ignore="true"'));
check('busy state disables repeat taps', /disabled=\{isDownloadingPdf\}/.test(view));
check('error falls back to window.print (existing pattern)',
  /catch[\s\S]{0,200}window\.print\(\)/.test(view));
check('sort options untouched (merit default, ID option)',
  /useState<'merit' \| 'name' \| 'id'>\('merit'\)/.test(view) && view.includes('আইডি অনুযায়ী'));
check('summary bar inside captured sheet', view.includes('পাসের হার') &&
  view.indexOf('id="tabulation-sheet-inner"') < view.indexOf('পাসের হার'));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
