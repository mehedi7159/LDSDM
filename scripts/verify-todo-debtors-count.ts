#!/usr/bin/env npx tsx
/**
 * verify-todo-debtors-count.ts
 *
 * Batch E (30 Nov 2026) — the 30 Nov morning audit found the debtor
 * count disagrees: "আজকের করণীয়" shows 172, the fee report shows 171.
 * Code cause (main 4a6f06d, proven): the two numbers count two different
 * definitions.
 *  - Dashboard "বকেয়া ফি অনুসরণ" row: count = dueProfiles.length,
 *    where dueProfiles = profiles with dueThisMonth > 0 (THIS month's
 *    dues, 172) — components/Dashboard.tsx:919-920.
 *  - Fee report: totalDueStudentsCount = duesSummary.dueStudentsCount,
 *    where dueStudentsCount counts aged totalDue > 0 (dues for FINISHED
 *    months, 171) — services/studentDuesService.ts.
 * Worse, the same Dashboard row shows the AGED amount
 * (duesSummary.totalDue, ৳17,78,000) next to the current-month count —
 * one row, two definitions.
 *
 * The fix: the row's count uses actionData.duesSummary.dueStudentsCount
 * (aged, 171), matching the amount on the same row. The dueProfiles
 * list itself (the follow-up list) stays current-month — only the
 * row's count changes.
 *
 * Usage: npx tsx scripts/verify-todo-debtors-count.ts
 * (package.json: test:todo-debtors-count)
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

const dashboard = readSource('components/Dashboard.tsx');
const feeCollection = readSource('components/finance/StudentFeeCollection.tsx');

// (1) The "বকেয়া ফি অনুসরণ" row's count is the AGED debtor count,
// matching the AGED amount on the same row.
const row = dashboard.match(/বকেয়া ফি অনুসরণ[\s\S]{0,600}?count=\{([^}]+)\}/);
check(
  '"বকেয়া ফি অনুসরণ" row count uses the aged debtor count (duesSummary.dueStudentsCount)',
  !!row && row[1].trim() === 'actionData.duesSummary.dueStudentsCount'
);

// (2) The row's amount is still the aged total — same definition as
// the count now.
check(
  'row amount still shows the aged total (duesSummary.totalDue)',
  /বকেয়া ফি অনুসরণ[\s\S]{0,600}?actionData\.duesSummary\.totalDue/.test(dashboard)
);

// (3) The dueProfiles list itself is unchanged (current-month filter)
// — only the row's count changed, not the follow-up list.
check(
  'dueProfiles list still filters by dueThisMonth > 0 (follow-up list unchanged)',
  /const dueProfiles = \(duesSummary\.profiles \|\| \[\]\)\s*\n\s*\.filter\(p => p\.dueThisMonth > 0\)/.test(dashboard)
);

// (4) The fee report still uses the same shared definition.
check(
  'fee report still counts dueStudentsCount from duesSummary',
  /totalDueStudentsCount: duesSummary\.dueStudentsCount/.test(feeCollection)
);

console.log(`\n${passed}/${total} checks passed.`);
