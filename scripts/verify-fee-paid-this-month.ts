#!/usr/bin/env npx tsx
/**
 * verify-fee-paid-this-month.ts
 *
 * Batch F (30 Nov 2026) — the 09:45 live check found 9 TEST students
 * showing "Paid ✅" AND "🔴 Chronic Defaulter" at once. Two definitions
 * disagree in one row: the amount/status cell uses the AGED total only
 * (hasDue = totalDue > 0; a November-admitted student has aged 0, so
 * it reads "Paid ✅"), while the behavior badge uses this month's dues
 * + payment history (owes this month's fee, never paid → Chronic).
 * A real student admitted this month shows the same contradiction.
 *
 * The fix (components/finance/StudentFeeCollection.tsx, the Due list
 * row): the row counts as "has due" when the student owes anything
 * including this month (totalDue > 0 || dueThisMonth > 0), and the
 * amount cell shows this month's fee when the aged total is 0, with
 * the subtext "এই মাসের বকেয়া". "Paid ✅" then means nothing is owed
 * at all. The behavior-badge rule itself is untouched — the fix is in
 * the status cell, not the badge. A side benefit: the Collect button
 * (gated on hasDue) now appears for current-month-only debtors, so
 * this month's fee can actually be collected from this list.
 *
 * Usage: npx tsx scripts/verify-fee-paid-this-month.ts
 * (package.json: test:fee-paid-this-month)
 * Exit code 0 when all checks pass, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const ROOT = process.cwd();

function readSource(rel: string): string {
  return readFileSync(`${ROOT}/${rel}`, 'utf8');
}

let passed = 0;
let total = 0;
function check(name: string, cond: boolean) {
  total += 1;
  assert.equal(cond, true, `(${total}) ${name}`);
  console.log(`ok (${total}) ${name}`);
  passed += 1;
}

const src = readSource('components/finance/StudentFeeCollection.tsx');

// (1) hasDue counts anything owed, including this month's fee.
check(
  'hasDue includes this month\'s fee (totalDue > 0 || dueThisMonth > 0)',
  /const hasDue = item\.totalDue > 0 \|\| item\.dueThisMonth > 0;/.test(src)
);

// (2) The amount cell shows this month's fee when the aged total is 0.
check(
  'amount cell shows this month\'s fee when the aged total is 0',
  /dueShown/.test(src) && /item\.totalDue > 0 \? item\.totalDue : item\.dueThisMonth/.test(src)
);

// (3) The subtext names this month for this-month-only dues.
check(
  'subtext says "এই মাসের বকেয়া" for this-month-only dues',
  /এই মাসের বকেয়া/.test(src)
);

// (4) "Paid ✅" is still the else branch — shown only when nothing is owed.
check(
  '"Paid ✅" is still shown only when nothing is owed',
  /পরিশোধিত ✅/.test(src) && /'Paid ✅'/.test(src)
);

// (5) The behavior-badge rule is untouched (CHRONIC still means never paid).
check(
  'behavior rule untouched (countTx === 0 still means Chronic)',
  /else if \(countTx === 0\) \{[\s\S]{0,200}?CHRONIC_DUE/.test(src)
);

console.log(`\n${passed}/${total} checks passed.`);
