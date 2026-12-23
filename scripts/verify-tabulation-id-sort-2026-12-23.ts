/**
 * verify-tabulation-id-sort-2026-12-23.ts — Sagor 23 Dec: ট্যাবুলেশন
 * শীটে ID অনুযায়ী sort করার option যোগ করো।
 *
 * ClassResultView already had a sort radio, but the ID option was
 * labelled রোল নং (Roll No) and used plain localeCompare, so
 * 202699 sorted after 2026102. Fix: label আইডি অনুযায়ী and reuse
 * compareStudentId (numeric-aware, same as marks entry). Default
 * stays মেধা ক্রম; print renders the same processedStudents list,
 * controls are print:hidden, so print follows the chosen sort.
 *
 * Run: npx tsx scripts/verify-tabulation-id-sort-2026-12-23.ts
 */
import { sortStudentsByStudentId } from '../services/marksEntryUx';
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

// Comparator behaviour the ID sort must have (numeric-aware ascending).
const ids = sortStudentsByStudentId([
  { studentId: '2026110' }, { studentId: '202699' },
  { studentId: '2026102' }, { studentId: '' }, { studentId: '১০০' },
]).map(s => s.studentId);
check('numeric-aware ascending, missing ID last',
  JSON.stringify(ids) === JSON.stringify(['১০০', '202699', '2026102', '2026110', '']),
  ids.join(','));

// Wiring in the tabulation sheet.
check('imports compareStudentId', /compareStudentId.*from '\.\.\/services\/marksEntryUx'/.test(view));
check('id sort uses compareStudentId', /sortBy === 'id'\) return compareStudentId\(a, b\)/.test(view));
check('no plain localeCompare on studentId', !/studentId \|\| ''\)\.localeCompare/.test(view));
check('option labelled আইডি অনুযায়ী', view.includes('আইডি অনুযায়ী'));
check('মেধা ক্রম option present', view.includes('মেধা ক্রম'));
check('default sort is merit', /useState<'merit' \| 'name' \| 'id'>\('merit'\)/.test(view));
check('controls hidden in print, rows render processedStudents',
  view.includes('print:hidden') && view.includes('processedStudents.map'));

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
