#!/usr/bin/env npx tsx
/**
 * verify-retry-updates-last-synced.ts
 *
 * Batch G (2 Dec 2026) — the 1 Dec morning audit found the "last cloud
 * sync" time stays frozen after a successful manual Retry (stuck at
 * 07:30:24 even though the retry cleared the queue).
 *
 * Code cause (main 826a1601, proven): retryPendingCloudConfirms
 * (context/AppContext.tsx) writes the queued records and clears them
 * by ID, updates lastConfirmedRef — but never calls setCloudLastSynced.
 * Its sibling confirmUpsertSuccess DOES call setCloudLastSynced on
 * success, so a normal confirm moves the time while a retry does not.
 *
 * The fix: in the retry's success branch (the `else` after
 * `if (lastError)`, right before `return { success: !lastError }`),
 * call setCloudLastSynced(new Date().toLocaleTimeString()).
 *
 * Usage: npx tsx scripts/verify-retry-updates-last-synced.ts
 * (package.json: test:retry-updates-last-synced)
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

const app = readSource('context/AppContext.tsx');

// The retry function body: from its definition to the useEffect call
// that follows it (the effect that replays the queue on boot).
const retryStart = app.indexOf('const retryPendingCloudConfirms');
check('retryPendingCloudConfirms exists in AppContext.tsx', retryStart >= 0);
const fnEnd = app.indexOf('retryPendingCloudConfirms();', retryStart);
check('the boot useEffect that follows the retry function is found', fnEnd > retryStart);
const retryBody = app.slice(retryStart, fnEnd);

// (1) The retry's success branch (the `else` after the final
// `if (lastError)`, just before the final `return { success: ... }`)
// updates the last-synced time.
const finalReturn = retryBody.indexOf('return {\n        success: !lastError');
check('retry function ends with `return { success: !lastError }`', finalReturn > 0);
const tail = retryBody.slice(Math.max(0, finalReturn - 700), finalReturn);
const elseIdx = tail.lastIndexOf('} else {');
check('the final if/else (lastError vs success) is found before the return', elseIdx >= 0);
const successBranch = tail.slice(elseIdx);
check(
  'retry success branch calls setCloudLastSynced (time moves after a successful Retry)',
  successBranch.includes('setCloudLastSynced(')
);

// (2) The time is NOT updated in the error branch — a failed retry
// must not pretend it synced.
const errorBranch = tail.slice(0, elseIdx);
check(
  'retry error branch does NOT call setCloudLastSynced',
  !errorBranch.includes('setCloudLastSynced(')
);

// (3) Regression guard: the normal confirm path still updates the
// time on success (confirmUpsertSuccess).
const confirmStart = app.indexOf('const confirmUpsertSuccess');
check('confirmUpsertSuccess exists', confirmStart >= 0);
const confirmBody = app.slice(confirmStart, confirmStart + 1200);
check(
  'confirmUpsertSuccess still calls setCloudLastSynced',
  confirmBody.includes('setCloudLastSynced(')
);

console.log(`\n${passed}/${total} checks passed.`);
