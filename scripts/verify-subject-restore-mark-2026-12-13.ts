#!/usr/bin/env npx tsx
/**
 * verify-subject-restore-mark-2026-12-13.ts
 *
 * Live TEST 13 Dec 2026: subject delete now sticks, but restore from
 * Recycle Bin did not persist — success toast, bin 85→84, subject
 * never reappeared, reload bin back to 85.
 *
 * Root cause: principal cannot deleteDoc the trash-collection doc
 * (Rules: super admin only), so the entry survives as an orphan; on
 * reload the empty-baseline seeding re-adds it to the bin, and the
 * academic trash filter (PR #103) hides the restored subject.
 * Pre-existing hole, exposed by PR #103.
 *
 * Fix: mark removed trash docs (removedAt) instead of deleting —
 * update is allowed for authenticated users. Takeover/collect ignore
 * marked docs; re-trash clears the mark; prune never strips a queued
 * restore for its own bin entry; confirm success re-runs takeover.
 *
 * Run: npx tsx scripts/verify-subject-restore-mark-2026-12-13.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

async function main(): Promise<void> {
  const { trashCollectionTakeoverList } = await import('../services/migrationSplit');
  const marked = { id: 't1', type: 'subject', data: { id: 'sub1' }, removedAt: '2026-12-13T04:28:00.000Z' };
  const live = { id: 't2', type: 'subject', data: { id: 'sub2' } };
  const seeded = trashCollectionTakeoverList([], [marked, live], {});
  check('empty-baseline seeding excludes marked orphan',
    !!seeded && seeded.length === 1 && seeded[0].id === 't2');
  const withBase = trashCollectionTakeoverList([live], [marked, live], {});
  check('marked orphan excluded with baseline too',
    !!withBase && withBase.length === 1 && withBase[0].id === 't2');

  const { collectTrashedIds } = await import('../services/trashRestore');
  const ids = collectTrashedIds([marked, live] as any[]);
  check('collectTrashedIds ignores marked entry',
    !ids.has('sub1') && ids.has('sub2'));

  // Prune guard: queued restore keeps upsert when remote bin holds
  // only its own entry.
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const pq = await import('../services/payloadQueue');
  pq.queuePendingPayload({
    op: 'trashOp', removeTrashIds: ['t1'],
    upserts: { subjects: [{ id: 'sub1', name: 'Physics' }] },
  } as any);
  pq.pruneQueueAgainstRemoteData({ trashBin: [{ id: 't1', type: 'subject', data: { id: 'sub1' } }] });
  const items = pq.readPendingPayloads();
  check('prune keeps queued restore for its own bin entry',
    items.length === 1 && (items[0].upserts?.subjects?.length === 1));

  const cc = readSource('services/cloudConfirm.ts');
  check('trash-op writer marks docs instead of only deleting',
    cc.includes('markTrashRecordsRemovedInCollection'));
  check('writer marks stacked twins too (all removed entries)',
    cc.includes('markTrashRecordsRemovedInCollection(removedIds)'));
  check('re-trash write clears the mark',
    cc.includes('removedAt: null'));

  const ctx = readSource('context/AppContext.tsx');
  const confirmFn = ctx.slice(ctx.indexOf('const confirmTrashOpCloudSync'),
    ctx.indexOf('const confirmAttendanceCloudSync'));
  check('confirm success re-runs trash takeover (heal in-session)',
    confirmFn.includes('applyTrashTakeover(lastCollectionTrashRef.current)'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
