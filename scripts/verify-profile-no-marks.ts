/**
 * verify-profile-no-marks.ts — scripted proof for the no-marks profile
 * fix (Batch C, 29 Nov 2026).
 *
 * 29 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - A brand-new student with NO marks at all showed "Fail, 0/450,
 *     GPA 0.00" on its profile — an invented result. A student who has
 *     never been marked has no result at all, not a fail.
 *
 * Diagnosis (code-read, main f71ecdcb):
 *   - StudentProfileView's examResultsData maps every subject with
 *     `getConsolidatedMark(...)`; a missing record gives obtained 0,
 *     and `obtained < pass` marks the subject Fail, grade F, GPA 0.0 —
 *     so a zero-marks student reads as failed in every subject, total
 *     0/450, GPA 0.00. The memo has no "no marks at all" concept, and
 *     the on-screen summary (2.2), the subject table (2.3) and the
 *     print marks summary all render the fabricated Fail.
 *
 * Fix: the memo now carries `hasAnyMark` (true when at least one
 * subject has a mark record for this student + exam). When it is
 * false, the profile shows a plain no-marks card ("এই পরীক্ষায় এখনো
 * কোনো নম্বর দেওয়া হয়নি।") instead of the summary, the subject
 * table and the print marks summary. A student with SOME marks is
 * unchanged (a missing subject still fails, as the app already rules
 * it); a genuinely absent student (isAbsent) still fails — only a
 * missing record is "no data", never a fail.
 *
 * What must NOT change: no mark calculation changes (calculateTotalGPA
 * untouched); no result/marksheet files touched (BlankMarksheetView /
 * WebResultView untouched — this is the profile's own view); no data
 * invented anywhere; the no-exam empty state ("এখনো কোনো পরীক্ষা
 * নির্ধারিত নেই।") stays for when no exam is selected; no auth/login,
 * no Firestore rules, no real data.
 *
 * Checks (source-level; the profile cannot run in node):
 *   (1) examResultsData carries hasAnyMark, computed from mark
 *       records (not from obtained totals).
 *   (2) The on-screen summary card (2.2) renders only when hasAnyMark.
 *   (3) The subject-wise table (2.3) renders only when hasAnyMark.
 *   (4) The print marks summary renders only when hasAnyMark.
 *   (5) A no-marks card renders when the exam exists but has no marks.
 *   (6) The no-exam empty state is intact.
 *   (7) A genuinely absent student still fails (isAbsent → F).
 *   (8) package.json exposes this script.
 *
 * Run: npx tsx scripts/verify-profile-no-marks.ts
 * (or npm run test:profile-no-marks).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const profile = readSource('components/StudentProfileView.tsx');

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) hasAnyMark exists and comes from mark records.
check(
  'examResultsData carries hasAnyMark',
  profile.includes('hasAnyMark'),
);
check(
  'hasAnyMark is computed from mark records (hasMark on the breakdown)',
  profile.includes('hasMark'),
);

// (2)-(4) The three result blocks render only when hasAnyMark.
const gatedBlocks = (profile.match(/\{examResultsData && examResultsData\.hasAnyMark && \(/g) || []).length;
check(
  'summary card, subject table and print marks summary all gated on hasAnyMark (3 blocks)',
  gatedBlocks === 3,
);

// (5) A no-marks card renders when the exam exists but has no marks.
check(
  'no-marks card renders when examResultsData exists but hasAnyMark is false',
  profile.includes('examResultsData && !examResultsData.hasAnyMark') &&
    profile.includes('কোনো নম্বর দেওয়া হয়নি'),
);

// (6) The no-exam empty state is intact.
check(
  'no-exam empty state intact ("এখনো কোনো পরীক্ষা নির্ধারিত নেই।")',
  profile.includes('এখনো কোনো পরীক্ষা নির্ধারিত নেই।'),
);

// (7) A genuinely absent student still fails.
check(
  'absent student still fails (isAbsent forces F)',
  profile.includes('isAbsent ? { grade: \'F\', gpa: 0.0 }'),
);

// (8) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:profile-no-marks',
  typeof pkg.scripts?.['test:profile-no-marks'] === 'string' &&
    pkg.scripts['test:profile-no-marks'].includes('verify-profile-no-marks.ts'),
);

console.log(`\nverify-profile-no-marks: ${n}/${n} GREEN`);
