#!/usr/bin/env npx tsx
/**
 * verify-batch-l-2026-12-04.ts — scripted proof for Batch L (4 Dec 2026).
 * Branch: fix/batch-l-2026-12-04.
 *
 * VERIFICATION FACTS (4 Dec 2026, 10:33–10:36, fresh cloud browser,
 * bundle index-lqV94YHd.js, principal):
 *   Batch K Fix A behaviour-live: Finance reload stays on Finance
 *   (twice), Teachers reload stays on Teachers — never Dashboard.
 *   Batch K Fix B behaviour-live: FAIL — before cleanup the bin
 *   showed 2026189 TWICE (06:47:57, 06:47:39). The extras-only dedupe
 *   did not hide the second entry. Cleanup ran in the same session:
 *   both 2026189 entries permanently deleted, bin 56→54, students
 *   21→19; after the next snapshot ZERO 2026189 remain. Premise
 *   corrected: the 06:46:05 entry is ID 2026188, not 2026189 (same
 *   name TEST-Sync-1202, Play) — the test student now appears exactly
 *   once in the bin, as 2026188.
 *
 * DIAGNOSIS (read-only subagent, 4 Dec 2026) — why Fix B did not hide
 * the duplicate: root cause (a) — BOTH 2026189 entries were CONFIRMED
 * entries (main_store trashBin), and Fix B only filters *extras*.
 * The takeover loop pushes confirmed entries unconditionally, with no
 * dedupe (migrationSplit.ts:290-343: `if (known.has(idOf(d))) {
 * list.push(d); continue; }`). The write path puts both entries in
 * main_store (deleteStudent → confirmStudentDeleteCloudSync →
 * writeStudentDeleteFieldsToCloud → deriveStudentDeleteOp carries one
 * entry per student per write, but merge-by-entry-id keeps an
 * already-stacked duplicate from an earlier write). The bin UI does
 * no dedupe either (RecycleBinPanel renders trashBin directly).
 * Hypothesis (b) key mismatch RULED OUT — same entry objects, same
 * type 'student', String()-normalized ids; the check simply never ran
 * on these entries. (c) takeover not reached RULED OUT — the bin is
 * the takeover list, and Fix A passing on the same bundle proves the
 * new code runs; the fallback path would show both too.
 * Corrected data story: 06:46:05 is a DIFFERENT record (2026188);
 * after trash #1 the student was re-created with new auto-ID 2026189,
 * so the bin SHOULD show 2026188 once AND 2026189 once. 06:47:39 and
 * 06:47:57 are two entries for the SAME record 2026189 (B, then C):
 * C was minted because deleteStudent's reuse check reads the DISPLAYED
 * bin (trashBin.find, AppContext.tsx:6611), and B was not visible to
 * it at 06:47:57. Structural gap: dedupeTrashEntries is wired only
 * into the user-delete and staff-delete paths, NOT student-delete.
 * Permanent-delete orphans: the principal-run delete removed B/C
 * from main_store, but their collection docs remain (permission-
 * denied, cloudConfirm.ts:2044-2052) — hidden only because student
 * 2026189 is active again. PREDICTION to check in the 5 Dec audit:
 * with no 2026189 bin entry left, the students-list trash filter no
 * longer hides it, so TEST-Sync-1202 (2026189) has likely reappeared
 * in the Students list — check whether it explains the Dashboard-174
 * vs list-173 denominator gap.
 *
 * Fix (Batch L):
 *   1. Display collapse (must-do): dedupe the FINAL list in
 *      trashCollectionTakeoverList by (type, data.id), first-wins —
 *      reuse the existing dedupeTrashEntries([], list). Also cover
 *      the fallback branch in applyTrashTakeover (AppContext), which
 *      re-applies the confirmed list directly with no dedupe.
 *      REVIEW (4 Dec 2026, pre-push) — Critical 1: the collapse
 *      alone BREAKS restores of stacked duplicates. restoreFromTrash
 *      plans against the STATE bin (now deduped), so hidden copies
 *      are never gathered; writeTrashOpToCloud removes by entry id
 *      only, the twin stays, and the tombstone guard blocks the
 *      upsert — restore reports success, then the record vanishes
 *      on the next snapshot. Fix (same batch): the writer removes
 *      ALL stacked copies — computeTrashOpRemoval (pure helper in
 *      cloudConfirm.ts) removes by id AND by (type, data.id) of
 *      every removed entry, and the tombstone guard is computed
 *      from the REMAINING list. This also fixes permanent-delete
 *      of a stacked entry (the twin no longer reappears).
 *      Known limitation (review Minor 6, documented not fixed):
 *      the collapse does not cover the raw snapshot path — when the
 *      collection feed has not taken over, state is the raw confirmed
 *      list and the bin briefly shows duplicates until takeover
 *      lands. Restore works on both paths after the writer fix.
 *   2. Mint root cause (should-do, same batch): deleteStudent's
 *      reuse lookup reads the CONFIRMED bin
 *      (lastConfirmedRef.current['trashBin']) with String()-
 *      normalized comparison, instead of the displayed/orphan-
 *      filtered state — closes the mint hole for all visibility gaps
 *      at once.
 *      REVIEW — Important 2: the reused entry must also be CARRIED
 *      into nextTrashBin when absent from state, or
 *      deriveStudentDeleteOp (which reads ONLY nextTrashBin) never
 *      sees the id and the delete silently does nothing in the
 *      divergence case. One line, same batch.
 *
 * Checks:
 *   (1) confirmed=[A,B] same (type, data.id) → [A] (REAL function).
 *   (2) extras dedupe against each other: [A, E1, E2] same key → [A, E1].
 *   (3) mixed: confirmed=[A,B] same key + extra E same key → [A].
 *   (4) genuinely different record still shows: [A, D] → [A, D].
 *   (5) orphan still hidden: [A, D(active)] → [A].
 *   (6) Batch K extras case still holds: confirmed=[A], [A,B,C] → [A].
 *   (7) takeover returns the deduped list (statics).
 *   (8) fallback branch dedupes the confirmed list (statics).
 *   (9) deleteStudent reuse reads the confirmed bin, String()-
 *       normalized, no bare trashBin.find (statics); the reused
 *       entry is carried into nextTrashBin when absent from state.
 *   (10) restore model (REAL helper): stacked copies [A,B] + remove
 *       [A.id] → remaining has neither copy, and the record's data
 *       id is NOT blocked — the upsert passes the tombstone guard.
 *   (11) restore model: a different record's entry still blocks
 *       its own record.
 *
 * Run: npx tsx scripts/verify-batch-l-2026-12-04.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trashCollectionTakeoverList } from '../services/migrationSplit';
import { computeTrashOpRemoval } from '../services/cloudConfirm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  // Value comparison (arrays included): === would compare references.
  check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const ids = (list: any[] | null) => (list || []).map((e: any) => e.id);

// ---- Display collapse (REAL function) ----
console.log('--- Display collapse: dedupe the final list ---');
{
  const entry = (id: string, type: string, recordId: string, deletedAt: string) => ({
    id, type, data: { id: recordId }, deletedAt,
  });
  const A = entry('entry-A', 'student', 'S1', '2026-12-02T06:46:05');
  const B = entry('entry-B', 'student', 'S1', '2026-12-02T06:47:39');
  const C = entry('entry-C', 'student', 'S1', '2026-12-02T06:47:57');
  const D = entry('entry-D', 'student', 'S2', '2026-12-02T06:48:00');
  const E1 = entry('entry-E1', 'student', 'S2', '2026-12-02T06:48:00');
  const E2 = entry('entry-E2', 'student', 'S2', '2026-12-02T06:48:30');
  const F = entry('entry-F', 'teacher', 'S1', '2026-12-02T06:48:00');
  // Inactive record: not in the active set. Active record: in it.
  const inactive = { student: new Set<string>(), teacher: new Set<string>(), user: new Set<string>() };
  const s2Active = { student: new Set(['S2']), teacher: new Set<string>(), user: new Set<string>() };

  // (1) THE LIVE CASE: both duplicates are confirmed entries.
  eq('(1) confirmed=[A,B] same record → [A] only',
    ids(trashCollectionTakeoverList([A, B], [A, B], inactive)), ['entry-A']);
  // (2) Extras dedupe against each other, first-wins.
  eq('(2) extras [E1,E2] same record → [A, E1]',
    ids(trashCollectionTakeoverList([A], [A, E1, E2], inactive)), ['entry-A', 'entry-E1']);
  // (3) Mixed: confirmed duplicates + an extra with the same key.
  eq('(3) confirmed=[A,B] + extra C same record → [A]',
    ids(trashCollectionTakeoverList([A, B], [A, B, C], inactive)), ['entry-A']);
  // (4) Genuinely different record still shows (no over-deduping).
  eq('(4) genuinely-trashed extra still shows: [A,D] → [A,D]',
    ids(trashCollectionTakeoverList([A], [A, D], inactive)), ['entry-A', 'entry-D']);
  // (5) Orphan (record active again) still hidden.
  eq('(5) orphan (record active again) still hidden: [A,D] → [A]',
    ids(trashCollectionTakeoverList([A], [A, D], s2Active)), ['entry-A']);
  // (6) Batch K extras case still holds.
  eq('(6) Batch K case: confirmed=[A], [A,B,C] → [A]',
    ids(trashCollectionTakeoverList([A], [A, B, C], inactive)), ['entry-A']);
  // (6b) Same record id, different type is NOT deduped.
  eq('(6b) same record id, different type is NOT deduped: [A,F] → [A,F]',
    ids(trashCollectionTakeoverList([A], [A, F], inactive)), ['entry-A', 'entry-F']);
}

// ---- Statics: the collapse is wired in ----
console.log('--- Statics ---');
{
  const mig = readSource('services/migrationSplit.ts');
  check('(7) migrationSplit imports dedupeTrashEntries',
    mig.includes("import { dedupeTrashEntries }") || mig.includes('dedupeTrashEntries } from'),
    'must import dedupeTrashEntries from ./trashRestore');
  check('(7) takeover returns the deduped list',
    /return dedupeTrashEntries\(\[\], list\)/.test(mig),
    'trashCollectionTakeoverList must return dedupeTrashEntries([], list)');

  const ctx = readSource('context/AppContext.tsx');
  // (8) Fallback branch: the confirmed list re-applied when takeover
  // returns null must also be deduped.
  const fbStart = ctx.indexOf('if (known.length > 0) applyRemoteData');
  const fbWindow = fbStart > -1 ? ctx.slice(fbStart, fbStart + 300) : '';
  check('(8) fallback branch dedupes the confirmed list',
    fbWindow.includes('dedupeTrashEntries([], known)'),
    'the fallback applyRemoteData must pass dedupeTrashEntries([], known)');

  // (9) deleteStudent reuse lookup reads the CONFIRMED bin.
  const delStart = ctx.indexOf('const deleteStudent = async');
  const delEnd = delStart > -1 ? ctx.indexOf('const result = await confirmStudentDeleteCloudSync', delStart) : -1;
  const delBody = delStart > -1 && delEnd > delStart ? ctx.slice(delStart, delEnd) : '';
  check('(9) reuse lookup reads the confirmed bin',
    delBody.includes("lastConfirmedRef.current['trashBin']"),
    'deleteStudent must read lastConfirmedRef.current[trashBin]');
  check('(9) reuse comparison is String()-normalized',
    delBody.includes('String(t.data.id) === String(id)') || delBody.includes('String(t.data?.id) === String(id)'),
    'the reuse comparison must normalize both ids with String()');
  check('(9) no bare displayed-bin reuse lookup remains',
    !/const existingEntry = trashBin\.find\(t => t\.type === 'student'/.test(delBody),
    'the old trashBin.find reuse lookup must be gone');
  // (9b) The reused entry must be CARRIED into nextTrashBin when
  // absent from state — deriveStudentDeleteOp reads ONLY nextTrashBin.
  check('(9b) reused entry is carried into nextTrashBin when absent from state',
    delBody.includes('[existingEntry, ...trashBin]'),
    'nextTrashBin must prepend existingEntry when it is not already in state');
}

// ---- Restore model: the writer removes ALL stacked copies (REAL helper) ----
// The displayed bin is deduped, so restore names ONE copy's id. The
// writer must remove the hidden twin too, and the tombstone guard
// must not block the record's upsert.
console.log('--- Restore model: computeTrashOpRemoval ---');
{
  const entry = (id: string, type: string, recordId: string) => ({
    id, type, data: { id: recordId },
  });
  const A = entry('entry-A', 'student', 'S1');
  const B = entry('entry-B', 'student', 'S1');
  const D = entry('entry-D', 'student', 'S2');
  // (10) Stacked copies [A,B] + remove [A.id] → neither copy remains,
  // and S1 is NOT blocked (the upsert passes the tombstone guard).
  const r10 = computeTrashOpRemoval([A, B], ['entry-A']);
  eq('(10) restore removes ALL stacked copies: remaining []',
    r10.remainingTrash.map((e: any) => e.id), []);
  check('(10) restored record is NOT blocked by the tombstone guard',
    !r10.blockedDataIds.has('S1'), 'S1 must not be in blockedDataIds');
  // (11) A different record's entry still blocks its own record.
  const r11 = computeTrashOpRemoval([A, B, D], ['entry-A']);
  eq('(11) other record untouched: remaining [D]',
    r11.remainingTrash.map((e: any) => e.id), ['entry-D']);
  check('(11) other record still blocks its own restore',
    r11.blockedDataIds.has('S2'), 'S2 must stay in blockedDataIds');
  // (11b) Removing by id alone still works when there are no stacks.
  const r11b = computeTrashOpRemoval([A, D], ['entry-A']);
  eq('(11b) plain removal: remaining [D]',
    r11b.remainingTrash.map((e: any) => e.id), ['entry-D']);
  check('(11b) plain removal unblocks the removed record',
    !r11b.blockedDataIds.has('S1') && r11b.blockedDataIds.has('S2'),
    'S1 unblocked, S2 still blocked');
  // (11c) Numeric data.id (live student ids are numbers, e.g.
  // 2026189) — the helper String()-normalises, same behaviour.
  const N1 = entry('entry-N1', 'student', 2026189 as any);
  const N2 = entry('entry-N2', 'student', 2026189 as any);
  const r11c = computeTrashOpRemoval([N1, N2], ['entry-N1']);
  eq('(11c) numeric data.id: stacked copies both removed',
    r11c.remainingTrash.map((e: any) => e.id), []);
  check('(11c) numeric data.id unblocked',
    !r11c.blockedDataIds.has('2026189'), '2026189 must not be blocked');
}

// ---- Statics: the local confirmed baseline mirrors the writer ----
console.log('--- Statics: baseline mirror ---');
{
  const ctx = readSource('context/AppContext.tsx');
  // Both sites that drop removed ids from lastConfirmedRef['trashBin']
  // (confirm success + retry trashOp) must use the helper's
  // key-removal, or a stacked twin briefly reappears in the bin.
  const mirrors = (ctx.match(/lastConfirmedRef\.current\['trashBin'\] = computeTrashOpRemoval\(/g) || []).length;
  check('(12) both baseline sites mirror the writer key-removal', mirrors === 2, `found ${mirrors}, want 2`);
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
