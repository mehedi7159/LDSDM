#!/usr/bin/env npx tsx
/**
 * verify-trash-takeover-superset.ts
 *
 * Batch F (30 Nov 2026) — the 30 Nov morning audit found the trash
 * counter stuck at 27 after 2 records were trashed: the teacher's 2
 * trash entries were LOST from main_store by two concurrent deletes
 * (read-modify-write, last-write-wins), and the 09:45 live check
 * confirmed they are TRULY missing from the bin (0 entries for
 * MDR-T013). The entries DO reach the trash collection (setDoc merge
 * by id, no race), so the collection holds 31 docs vs main_store's 29
 * — and the Job 13 exact-match gate (trashCollectionComplete) refuses
 * takeover forever, so the UI stays on the stale main_store list.
 *
 * The new rule (trashCollectionTakeoverList, services/migrationSplit.ts):
 * take over when every confirmed main_store id is present in the
 * collection, and show the collection's extra docs ONLY when they are
 * genuinely-trashed records — i.e. their record id is NOT in the
 * matching active list. An extra doc whose record IS active is an
 * orphan (a principal's restore whose collection deleteDoc failed
 * with permission-denied) and stays hidden, so a restored record is
 * never shown as trashed again — the protection the exact-match gate
 * existed for, kept with a finer check instead of a blanket refusal.
 * An extra doc whose type cannot be mapped to an active list, or
 * which has no record id, is also left out (unverifiable).
 * Takeover stays refused when a confirmed id is missing from the
 * collection (backfill pending). 5 Dec 2026 (audit fix, Problem 1b):
 * an EMPTY confirmed list no longer refuses takeover — a fresh
 * profile has no baseline at all (main_store is never read since
 * Job 16), so the baseline is seeded from the collection docs
 * themselves (deduped). Orphan trade, documented: a restored
 * record's trash doc survives in the collection, so it looks trashed
 * and shows in the bin (where it can be restored again) — recoverable,
 * far safer than showing a trashed record live. The orphan filter
 * below still applies whenever a baseline exists.
 *
 * Usage: npx tsx scripts/verify-trash-takeover-superset.ts
 * (package.json: test:trash-takeover-superset)
 * Exit code 0 when all checks pass, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as migrationSplit from '../services/migrationSplit';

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

const T1 = { id: 't1', type: 'student', data: { id: 's1' } };
const T2 = { id: 't2', type: 'teacher', data: { id: 'tch1' } };
const T3 = { id: 't3', type: 'user', data: { id: 'u1' } };

// Active lists: s1 is NOT active (genuinely trashed); nothing else active.
const activeGenuine: Record<string, Set<string>> = {
  student: new Set(['s9']),
  teacher: new Set([]),
  user: new Set([]),
};
// Same, but the teacher record IS active again (restored) — T2 is an orphan.
const activeOrphan: Record<string, Set<string>> = {
  student: new Set(['s9']),
  teacher: new Set(['tch1']),
  user: new Set([]),
};

const fn = (migrationSplit as any).trashCollectionTakeoverList;
check('trashCollectionTakeoverList is exported from migrationSplit', typeof fn === 'function');

// (1) Exact match — takeover with the collection list.
check('exact match takes over with the collection list', (() => {
  const list = fn([T1, T2], [T2, T1], activeGenuine);
  return Array.isArray(list) && list.length === 2;
})());

// (2) Genuine extra — the lost MDR-T013 case: collection is a superset,
// the extra record is NOT active, so it is INCLUDED and the bin heals.
check('genuine extra (record not active) is included in the takeover list', (() => {
  const list = fn([T1], [T1, T2], activeGenuine);
  return Array.isArray(list) && list.length === 2 && list.some((d: any) => d.id === 't2');
})());

// (3) Orphan extra — the record IS active again (restored): the extra
// is EXCLUDED, but takeover still happens for the rest.
check('orphan extra (record active again) is excluded, takeover still happens', (() => {
  const list = fn([T1], [T1, T2], activeOrphan);
  return Array.isArray(list) && list.length === 1 && list[0].id === 't1';
})());

// (4) A confirmed id missing from the collection — backfill pending: no takeover.
check('missing confirmed id refuses takeover', fn([T1, T2], [T1], activeGenuine) === null);

// (5) Empty collection with confirmed entries — no takeover.
check('empty collection with confirmed entries refuses takeover', fn([T1], [], activeGenuine) === null);

// (6) Empty confirmed list with collection docs — 5 Dec 2026 (audit
// fix, Problem 1b): the baseline is SEEDED from the collection docs
// (a fresh profile has no baseline at all); no longer a refusal.
check('empty confirmed list seeds the baseline from the collection docs', (() => {
  const list = fn([], [T1], activeGenuine);
  return Array.isArray(list) && list.length === 1 && list[0].id === 't1';
})());
check('empty confirmed list with no docs seeds an empty list', (() => {
  const list = fn([], [], activeGenuine);
  return Array.isArray(list) && list.length === 0;
})());

// (7) Unmapped extra (unknown type / no record id) — excluded, takeover continues.
check('unmapped extra is excluded, takeover continues', (() => {
  const weird = { id: 't9', type: 'notice', data: {} };
  const list = fn([T1], [T1, T2, weird], activeGenuine);
  return Array.isArray(list) && list.length === 2 && !list.some((d: any) => d.id === 't9');
})());

// (8) The trash feed uses the new takeover (not the old exact-match gate).
// The feed calls applyTrashTakeover, which runs trashCollectionTakeoverList
// — the takeover function itself is not named in the feed body (the
// old static asserted the name directly and failed on main).
const appContext = readSource('context/AppContext.tsx');
const at = appContext.indexOf('const startTrashFeed');
const feedBody = appContext.slice(at, appContext.indexOf('\n    };', at) + 6);
check(
  'trash feed uses the trash takeover (via applyTrashTakeover)',
  feedBody.includes('applyTrashTakeover(')
);
check(
  'trash feed no longer uses the exact-match gate call',
  !feedBody.includes("trashCollectionComplete(lastConfirmedRef.current['trashBin']")
);

console.log(`\n${passed}/${total} checks passed.`);
