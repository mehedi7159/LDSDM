/**
 * verify-exam-year-filter-2026-12-31.ts — Sagor 31 Dec 2026 (voice):
 * result/tabulation pages must ask academic year BEFORE exam, so old
 * and new years' results never mix in one exam list.
 *
 * Run: npx tsx scripts/verify-exam-year-filter-2026-12-31.ts
 */
import {
  examYears,
  examsForYear,
  defaultExamYear,
  resolveExamSelection,
} from '../services/examYearFilter';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}

const exams: any[] = [
  { id: 'e26-first', academicYear: '2026', name: 'First Term' },
  { id: 'e26-annual', academicYear: '2026', name: 'Annual Exam' },
  { id: 'e27-first', academicYear: '2027', name: 'First Term' },
  { id: 'e-old', academicYear: '', name: 'Legacy Exam' },
];

check('years listed newest first, blank year kept as its own bucket',
  examYears(exams).join(',') === '2027,2026,', examYears(exams).join(','));
check('2026 shows only 2026 exams',
  examsForYear(exams, '2026').map((e: any) => e.id).join(',') === 'e26-first,e26-annual');
check('2027 shows only 2027 exams',
  examsForYear(exams, '2027').map((e: any) => e.id).join(',') === 'e27-first');
check('exam with no year is not lost',
  examsForYear(exams, '').map((e: any) => e.id).join(',') === 'e-old');

check('default is current year when it has exams',
  defaultExamYear(exams, '2027') === '2027');
check('default falls back to latest year with exams',
  defaultExamYear(exams, '2028') === '2027');
check('default with no current year is latest year',
  defaultExamYear(exams, undefined) === '2027');
check('no exams means no default year',
  defaultExamYear([], '2027') === '');

// Year change must not leave a wrong-year exam selected.
const switched = resolveExamSelection(exams, '2026', 'e27-first', '2027');
check('switching year moves exam into that year',
  switched.year === '2026' && switched.examId === 'e26-first', JSON.stringify(switched));
const kept = resolveExamSelection(exams, '2026', 'e26-annual', '2027');
check('exam already in chosen year stays selected',
  kept.year === '2026' && kept.examId === 'e26-annual', JSON.stringify(kept));
const initial = resolveExamSelection(exams, null, '', '2026');
check('empty selection defaults to current year first exam',
  initial.year === '2026' && initial.examId === 'e26-first', JSON.stringify(initial));
const staleYear = resolveExamSelection(exams, '2025', 'e26-annual', '2027');
check('year with no exams falls back instead of empty page',
  staleYear.year === '2027' && staleYear.examId === 'e27-first', JSON.stringify(staleYear));

const noYearBucket = resolveExamSelection(exams, '', '', '2026');
check('no-year bucket stays selectable when chosen',
  noYearBucket.year === '' && noYearBucket.examId === 'e-old', JSON.stringify(noYearBucket));

// Wiring: desktop result manager and mobile result pages both use it,
// year filter before exam selector; protected files untouched by us.
const here = path.dirname(fileURLToPath(import.meta.url));
const manager = fs.readFileSync(path.join(here, '../components/examination/ExamResultsManager.tsx'), 'utf8');
check('desktop manager uses exam year filter', manager.includes('examYearFilter'));
check('desktop year filter labelled শিক্ষাবর্ষ', manager.includes('শিক্ষাবর্ষ'));
const mobile = fs.readFileSync(path.join(here, '../components/mobile/Batch5Results.tsx'), 'utf8');
check('mobile result pages use exam year filter', mobile.includes('examYearFilter'));
check('mobile year filter labelled শিক্ষাবর্ষ', mobile.includes('শিক্ষাবর্ষ বাছুন'));

console.log(`\n${checks - failures}/${checks} pass`);
if (failures > 0) process.exit(1);
