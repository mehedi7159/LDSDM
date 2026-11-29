/**
 * verify-fee-list-roll-fallback.ts — scripted proof for the fee-list
 * roll fallback fix (Batch B, 29 Nov 2026).
 *
 * 27 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - Many students showed ID '---' in the fee list — including
 *     আজিজুল (Play) and সুমাইয়া (Class 10), who have no ID at all.
 *
 * Diagnosis (code-read, main 832ef81a):
 *   - The fee list renders `{s.studentId || s.rollNo || '---'}` — but
 *     the Student type has NO `rollNo` field (only legacy `roll` and
 *     standardized `rollNumber`). The `rollNo` fallback is dead: any
 *     student with a roll but no studentId still showed '---'. The
 *     same dead field was used in the fee-select option
 *     (`(রোল: ${s.rollNo})`) and in the dues print modal.
 *   - The shared helper getStudentRoll (services/utils.ts) is the
 *     one true roll reader: legacy `roll` wins, then `rollNumber`,
 *     '' when missing, and '0'/'০' is not a roll. Every display is
 *     supposed to read through it.
 *
 * Fix: all three fee render sites use getStudentRoll(s) instead of
 * the dead s.rollNo (fee directory ID cell, fee-select option,
 * dues print modal ID cell). The print modal's row interface gains
 * the truthful roll/rollNumber fields (runtime rows are Students).
 * Students with neither ID nor roll still show '---' honestly —
 * that is a data gap (Sagor's data job, never invented).
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; no fee arithmetic touched
 * (display only); no studentId is invented or backfilled here.
 *
 * Checks:
 *   (1) No dead s.rollNo render left in the fee files (source).
 *   (2) All three sites use getStudentRoll (source).
 *   (3) Behaviour (real getStudentRoll): ID wins when present;
 *       roll shows when ID is missing; rollNumber works; '0'/'০'
 *       is not a roll (falls to '---'); nothing -> '---'.
 *   (4) Print modal row interface carries roll/rollNumber (source).
 *   (5) package.json exposes this verify script.
 *
 * Run: npx tsx scripts/verify-fee-list-roll-fallback.ts
 * (or npm run test:fee-list-roll-fallback).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const feeCollection = readSource('components/finance/StudentFeeCollection.tsx');
const duesPrint = readSource('components/finance/DuesPrintModal.tsx');

// The real helper (pure — no Firebase).
const { getStudentRoll } = await import('../services/utils');

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) No dead s.rollNo render left.
check(
  'fee collection has no s.rollNo render left',
  !feeCollection.includes('s.rollNo'),
);
check(
  'dues print modal has no s.rollNo render left',
  !duesPrint.includes('s.rollNo'),
);

// (2) All three sites use getStudentRoll.
check(
  'fee directory ID cell uses getStudentRoll',
  feeCollection.includes("{s.studentId || getStudentRoll(s) || '---'}"),
);
check(
  'fee-select option uses getStudentRoll',
  feeCollection.includes("getStudentRoll(s) ? `(রোল: ${getStudentRoll(s)})` : ''"),
);
check(
  'dues print modal ID cell uses getStudentRoll',
  duesPrint.includes("{s.studentId || getStudentRoll(s) || '---'}"),
);

// (3) Behaviour through the render expression: studentId || getStudentRoll(s) || '---'.
const displayId = (s: { studentId?: string; roll?: string | number | null; rollNumber?: string | number | null }): string =>
  s.studentId || getStudentRoll(s) || '---';
check("ID wins when present ('2026175', roll 3 -> '2026175')", displayId({ studentId: '2026175', roll: '3' }) === '2026175');
check("roll shows when ID is missing (roll 5 -> '5')", displayId({ roll: '5' }) === '5');
check("rollNumber works when roll is missing (rollNumber 7 -> '7')", displayId({ rollNumber: '7' }) === '7');
check("legacy roll wins over rollNumber (roll 3, rollNumber 7 -> '3')", displayId({ roll: '3', rollNumber: '7' }) === '3');
check("'0' is not a roll (roll '0' -> '---')", displayId({ roll: '0' }) === '---');
check("'০' is not a roll (roll '০' -> '---')", displayId({ roll: '০' }) === '---');
check("nothing at all -> '---' (honest, data gap)", displayId({}) === '---');
check('Bengali roll digits pass through (roll ৫ -> ৫)', displayId({ roll: '৫' }) === '৫');

// (4) Print modal row interface carries the real roll fields.
check(
  'dues print modal row interface has roll/rollNumber',
  duesPrint.includes('roll?: string;') && duesPrint.includes('rollNumber?: string;'),
);

// (5) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:fee-list-roll-fallback',
  typeof pkg.scripts?.['test:fee-list-roll-fallback'] === 'string' &&
    pkg.scripts['test:fee-list-roll-fallback'].includes('verify-fee-list-roll-fallback.ts'),
);

console.log(`\nverify-fee-list-roll-fallback: ${n}/${n} GREEN`);
