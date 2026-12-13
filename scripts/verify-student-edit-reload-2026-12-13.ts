#!/usr/bin/env npx tsx
/**
 * verify-student-edit-reload-2026-12-13.ts
 *
 * 13 Dec 2026 audit: TEST student edited, immediate reload, old name
 * back — cloud old copy overwrote the unpushed edit. Passed 4/11 Dec,
 * failed today: intermittent.
 *
 * Root causes closed here:
 * 1. updateStudent never queued the edit (addStudent does) — durability
 *    depended on confirmStudentsCloudSync's diff creating a queue entry.
 * 2. StudentManager confirm-failure path reverted the edit AND dropped
 *    its durable queue entry; retry state was memory-only, so a reload
 *    lost the edit permanently.
 * 3. retryPendingCloudConfirms cleared queue items by id, dropping a
 *    newer edit merged into the same item mid-retry.
 *
 * Fix: updateStudent queues optimistically like addStudent; failure
 * path keeps the queue (amber badge + auto-retry, never false success,
 * edit can no longer vanish on reload); retry clears content-aware.
 *
 * Run: npx tsx scripts/verify-student-edit-reload-2026-12-13.ts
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
  const ctx = readSource('context/AppContext.tsx');
  const updateFn = ctx.slice(ctx.indexOf('const updateStudent'),
    ctx.indexOf('// Truthful-save Step 2-বাকি'));
  check('updateStudent queues edited record optimistically',
    updateFn.includes("queuePendingPayload({ field: 'students', op: 'upsert', records: [finalStudent]"));

  const sm = readSource('components/StudentManager.tsx');
  check('edit-failure path no longer drops durable queue',
    !sm.includes("removePendingPayloadRecords('students'"));

  const retryFn = ctx.slice(ctx.indexOf('for (const item of readPendingPayloads())'),
    ctx.indexOf("} else if (item.op === 'delete'"));
  check('retry upsert branch clears content-aware',
    retryFn.includes('clearConfirmedUpsertRecords(item.field'));

  // Behaviour: queued edit survives an old-name snapshot (reload chain).
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const pq = await import('../services/payloadQueue');
  const oldRec = { id: 'st1', name: 'Old Name', updatedAt: '2026-12-01T00:00:00.000Z' };
  const newRec = { id: 'st1', name: 'New Name', updatedAt: '2026-12-13T04:00:00.000Z' };
  pq.queuePendingPayload({ field: 'students', op: 'upsert', records: [newRec] } as any);
  pq.pruneQueueAgainstRemoteData({ students: [oldRec] } as any);
  const merged = pq.mergeQueuedIntoList([oldRec], 'students');
  check('queued edit survives old snapshot after reload',
    merged.length === 1 && merged[0].name === 'New Name');

  // Behaviour: newer edit merged mid-retry is not dropped by clear.
  const edit2 = { id: 'st1', name: 'Newer Name', updatedAt: '2026-12-13T05:00:00.000Z' };
  pq.queuePendingPayload({ field: 'students', op: 'upsert', records: [edit2] } as any);
  pq.clearConfirmedUpsertRecords('students', [newRec] as any);
  const still = pq.readPendingPayloads()
    .flatMap((i: any) => i.records || [])
    .filter((r: any) => r.id === 'st1');
  check('newer edit merged mid-retry stays queued',
    still.length === 1 && still[0].name === 'Newer Name');
  pq.clearConfirmedUpsertRecords('students', [edit2] as any);
  check('confirmed record clears (badge clears)',
    pq.readPendingPayloads().length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
