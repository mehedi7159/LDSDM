#!/usr/bin/env npx tsx
/**
 * verify-reload-race-2026-12-02.ts — scripted proof for the 2 Dec 2026
 * reload-race fix (Branch: fix/reload-race-2026-12-02).
 *
 * 2 Dec 2026 morning audit (principal, fresh profile, desktop):
 *   - A name EDIT + immediate reload reverts the name (TEST-Audit-1202
 *     edited → TEST-Audit-1202), silently, no warning. Recurrence:
 *     the 26 Nov edit fix (PR #78) only fixed the queue-wipe variant.
 *   - A teacher DELETE + reload resurrects the teacher, with no
 *     recycle-bin entries. A 60s wait before reload holds.
 *   - Fee header says "paid 3/174" while the list shows 2 paid rows;
 *     "Chronic 172" vs 171 debtors; a 1-month-due student is "chronic".
 *
 * Diagnosis (code-read; full note:
 *   files/LDSDM-audit-2026-12-02-reload-race-diagnosis.md):
 *   Bug 1 — ADD then EDIT sends two concurrent full-list
 *   confirmStudentsCloudSync writes with no lock; last-write-wins,
 *   the stale ADD write can commit after the EDIT write, and the
 *   queue is already empty, so the edit is silently lost.
 *   Bug 2 — confirmDeleteRecordsCloudSync only queues on failure
 *   (never pre-queues, unlike the student-delete path), so a reload
 *   mid-confirm leaves nothing to retry. (The collection deleteDoc
 *   can never succeed for the principal — rules allow delete only
 *   for the super admin — so the delete holds only by the trash
 *   filter; that permission question stays OPEN for Sagor and is
 *   deliberately NOT changed here. firestore.rules untouched.)
 *   Bug 4 — paid count is an arithmetic residual (total − debtors),
 *   not a row count; "chronic" fires on zero recorded transactions
 *   with no months-owed requirement.
 *
 * Fix (diagnosis section E):
 *   E.1 — per-field promise chain (serializeFieldConfirm, built on
 *   the createWriteChain pattern from Batch F) in
 *   confirmStudentsCloudSync / confirmStaffCloudSync, so same-field
 *   writes commit in call order and the newest list wins.
 *   E.2(i) — pre-queue the generic delete before the write, exactly
 *   like confirmStudentDeleteCloudSync, so a reload mid-confirm
 *   leaves a queue entry for the boot retry to replay.
 *   E.4 — paid header counts profiles with totalDue === 0 &&
 *   dueThisMonth === 0; chronic requires countTx === 0 &&
 *   totalDue > 0 (a current-month-only never-payer is DELAYED).
 *
 * Deliberately NOT done: firestore.rules unchanged (E.2(ii) Rules
 * option stays open for Sagor); the E.2(ii) code-only trash-feed
 * rework is left out — re-pointing the orphan guard's input at the
 * frozen main_store lists risks reopening the hole Batch F closed,
 * and it is not clearly safe and minimal. No "chronic = 3+ months"
 * definition invented — that is Sagor's decision, still open.
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; trash-first stays; the
 * queue's Discard path is untouched; the Batch F orphan guard and
 * the 28 Nov delete tombstone stay as they are.
 *
 * Checks:
 *   E.1 (1) serializeFieldConfirm is exported from cloudConfirm.
 *   E.1 (2) Two writes on the same field run one at a time, in
 *       call order, even when the second is faster; each caller
 *       gets its own return value.
 *   E.1 (3) Different fields run concurrently (per-field chains
 *       are independent, not one global lock).
 *   E.1 (4) A failing write still releases the chain; the failing
 *       caller still sees its own error.
 *   E.1 (5) confirmStudentsCloudSync wraps its write in
 *       serializeFieldConfirm('students', ...).
 *   E.1 (6) confirmStaffCloudSync wraps its write in
 *       serializeFieldConfirm('staff', ...).
 *   E.1 (7) Both confirms still queue their delta synchronously
 *       BEFORE the write starts.
 *   E.2 (8) A pre-queued delete op survives in the queue (a reload
 *       mid-confirm leaves something for the boot retry to replay).
 *   E.2 (9) The success-path clears drop a pre-queued delete op
 *       fully (per-field clears + trashBin clear).
 *   E.2 (10) Pre-queue + failure-path re-queue merge (no duplicate
 *       delete items).
 *   E.2 (11) confirmDeleteRecordsCloudSync pre-queues before the
 *       write and clears the trashBin part on success.
 *   E.4 (12) Paid header counts profiles with totalDue === 0 &&
 *       dueThisMonth === 0 (not the duesSummary residual).
 *   E.4 (13) Chronic requires countTx === 0 && totalDue > 0.
 *   E.4 (14) The behavior-rule order is preserved (full → partial
 *       → chronic → delayed).
 *   (15) package.json exposes test:reload-race-2026-12-02.
 *
 * Run: npx tsx scripts/verify-reload-race-2026-12-02.ts
 * (or npm run test:reload-race-2026-12-02).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

// In-memory localStorage stand-in (same as verify-student-edit-reload-race.ts).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const cloudConfirm: any = await import('../services/cloudConfirm').catch(() => ({}));
const payloadQueue: any = await import('../services/payloadQueue').catch(() => ({}));

let passed = 0;
let failed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`FAIL - ${name}: ${e?.message || e}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reset = () => store.clear();
const findDeleteOp = () => payloadQueue.readPendingPayloads().find((i: any) => i.op === 'delete');

function functionBody(src: string, marker: string): string {
  const start = src.indexOf(marker);
  assert.ok(start > -1, `${marker} must exist`);
  const end = src.indexOf('\n  };', start);
  assert.ok(end > start, `${marker} body must end`);
  return src.slice(start, end + 5);
}

console.log('--- E.1 per-field confirm chain ---');

await check('(1) serializeFieldConfirm is exported from cloudConfirm', () => {
  assert.strictEqual(typeof cloudConfirm.serializeFieldConfirm, 'function', 'serializeFieldConfirm must exist');
});

await check('(2) same-field writes run one at a time, in call order', async () => {
  assert.strictEqual(typeof cloudConfirm.serializeFieldConfirm, 'function', 'serializeFieldConfirm must exist');
  const order: string[] = [];
  const p1 = cloudConfirm.serializeFieldConfirm('students', async () => {
    order.push('1-start');
    await sleep(30);
    order.push('1-end');
    return 'one';
  });
  const p2 = cloudConfirm.serializeFieldConfirm('students', async () => {
    order.push('2-start');
    await sleep(10);
    order.push('2-end');
    return 'two';
  });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepStrictEqual(order, ['1-start', '1-end', '2-start', '2-end'], 'the stale first write must finish before the newer write starts');
  assert.strictEqual(r1, 'one', 'first caller gets its own return value');
  assert.strictEqual(r2, 'two', 'second caller gets its own return value');
});

await check('(3) different fields run concurrently (per-field, not one global lock)', async () => {
  assert.strictEqual(typeof cloudConfirm.serializeFieldConfirm, 'function', 'serializeFieldConfirm must exist');
  const order: string[] = [];
  const p1 = cloudConfirm.serializeFieldConfirm('students', async () => {
    order.push('students-start');
    await sleep(30);
    order.push('students-end');
  });
  const p2 = cloudConfirm.serializeFieldConfirm('staff', async () => {
    order.push('staff-start');
    await sleep(5);
    order.push('staff-end');
  });
  await Promise.all([p1, p2]);
  assert.deepStrictEqual(order, ['students-start', 'staff-start', 'staff-end', 'students-end'], 'another field must not wait behind students');
});

await check('(4) a failing write still releases the chain', async () => {
  assert.strictEqual(typeof cloudConfirm.serializeFieldConfirm, 'function', 'serializeFieldConfirm must exist');
  const order: string[] = [];
  const p1 = cloudConfirm.serializeFieldConfirm('students', async () => {
    order.push('1-start');
    await sleep(10);
    throw new Error('boom');
  });
  const p2 = cloudConfirm.serializeFieldConfirm('students', async () => {
    order.push('2-start');
    order.push('2-end');
    return 'two';
  });
  let firstError: any = null;
  try {
    await p1;
  } catch (e) {
    firstError = e;
  }
  const r2 = await p2;
  assert.deepStrictEqual(order, ['1-start', '2-start', '2-end'], 'the next caller must run after a failure');
  assert.strictEqual(r2, 'two', 'the next caller still gets its value');
  assert.ok(firstError instanceof Error && firstError.message === 'boom', 'the failing caller still sees its own error');
});

await check('(5) confirmStudentsCloudSync wraps its write in the students chain', () => {
  const src = readSource('context/AppContext.tsx');
  const body = functionBody(src, 'const confirmStudentsCloudSync = async (');
  assert.ok(body.includes("serializeFieldConfirm('students',"), 'the students confirm must run through the students chain');
  assert.ok(body.includes('confirmCloudWrite('), 'the confirm must still use confirmCloudWrite');
});

await check('(6) confirmStaffCloudSync wraps its write in the staff chain', () => {
  const src = readSource('context/AppContext.tsx');
  const body = functionBody(src, 'const confirmStaffCloudSync = async (');
  assert.ok(body.includes("serializeFieldConfirm('staff',"), 'the staff confirm must run through the staff chain');
  assert.ok(body.includes('confirmCloudWrite('), 'the confirm must still use confirmCloudWrite');
});

await check('(7) both confirms still queue their delta BEFORE the write starts', () => {
  const src = readSource('context/AppContext.tsx');
  const students = functionBody(src, 'const confirmStudentsCloudSync = async (');
  assert.ok(
    students.indexOf('queuePendingPayload(') > -1 &&
    students.indexOf('queuePendingPayload(') < students.indexOf("serializeFieldConfirm('students',"),
    'the students delta must be queued before the chained write'
  );
  const staff = functionBody(src, 'const confirmStaffCloudSync = async (');
  assert.ok(
    staff.indexOf('queuePendingPayload(') > -1 &&
    staff.indexOf('queuePendingPayload(') < staff.indexOf("serializeFieldConfirm('staff',"),
    'the staff delta must be queued before the chained write'
  );
});

console.log('--- E.2(i) pre-queue the generic delete ---');

await check('(8) a pre-queued delete op survives in the queue (reload mid-confirm leaves a retry)', () => {
  reset();
  payloadQueue.queuePendingPayload({ op: 'delete', removals: [{ field: 'teachers', ids: ['t1'] }, { field: 'users', ids: ['u1'] }], trashEntries: [{ id: 'te1' }, { id: 'te2' }] });
  const op = findDeleteOp();
  assert.ok(op, 'the delete op must be queued before the write');
  assert.deepStrictEqual((op.removals || []).map((r: any) => r.field).sort(), ['teachers', 'users'], 'both removal fields must be queued');
  assert.strictEqual((op.trashEntries || []).length, 2, 'both trash entries must be queued');
});

await check('(9) the success-path clears drop a pre-queued delete op fully', () => {
  reset();
  payloadQueue.queuePendingPayload({ op: 'delete', removals: [{ field: 'teachers', ids: ['t1'] }, { field: 'users', ids: ['u1'] }], trashEntries: [{ id: 'te1' }, { id: 'te2' }] });
  // Mirror of confirmDeleteRecordsCloudSync success path: per-field
  // clears, then the trashBin clear for the trash entries.
  payloadQueue.clearPendingPayloadsForField('teachers');
  payloadQueue.clearPendingPayloadsForField('users');
  payloadQueue.clearPendingPayloadsForField('trashBin');
  assert.strictEqual(findDeleteOp(), undefined, 'no delete op must remain after a confirmed delete');
  assert.strictEqual(payloadQueue.readPendingPayloads().length, 0, 'the queue must be empty after a confirmed delete');
});

await check('(10) pre-queue + failure-path re-queue merge (no duplicate delete items)', () => {
  reset();
  payloadQueue.queuePendingPayload({ op: 'delete', removals: [{ field: 'teachers', ids: ['t1'] }], trashEntries: [{ id: 'te1' }] });
  payloadQueue.queuePendingPayload({ op: 'delete', removals: [{ field: 'teachers', ids: ['t1'] }], trashEntries: [{ id: 'te1' }] });
  const items = payloadQueue.readPendingPayloads().filter((i: any) => i.op === 'delete');
  assert.strictEqual(items.length, 1, 'one delete item, not two');
  assert.deepStrictEqual(items[0].removals, [{ field: 'teachers', ids: ['t1'] }], 'ids must merge, not duplicate');
});

await check('(11) confirmDeleteRecordsCloudSync pre-queues before the write and clears trashBin on success', () => {
  const src = readSource('context/AppContext.tsx');
  const body = functionBody(src, 'const confirmDeleteRecordsCloudSync = async (');
  const queuePos = body.indexOf('queuePendingPayload(');
  const writePos = body.indexOf('confirmCloudWrite(');
  assert.ok(queuePos > -1 && queuePos < writePos, 'the delete must be queued BEFORE the cloud write starts');
  assert.ok(body.includes("op: 'delete'"), 'the pre-queued op must be a delete op');
  const successStart = body.indexOf('if (result.success) {');
  assert.ok(successStart > -1, 'the success branch must exist');
  const successBody = body.slice(successStart);
  assert.ok(successBody.includes("clearPendingPayloadsForField('trashBin')"), 'the success path must clear the queued trash entries too');
});

console.log('--- E.4 paid / chronic counting ---');

await check('(12) paid header counts profiles with nothing owed (not the residual)', () => {
  const src = readSource('components/finance/StudentFeeCollection.tsx');
  const start = src.indexOf('const aggregateMetrics = useMemo(() => {');
  assert.ok(start > -1, 'aggregateMetrics must exist');
  const body = src.slice(start, src.indexOf('}, [duesSummary, studentFeeProfiles, activeStudents]);', start));
  assert.ok(!body.includes('totalPaidStudentsCount: duesSummary.paidStudentsCount'), 'the paid header must not use the arithmetic residual anymore');
  assert.ok(body.includes('totalDue === 0 && p.dueThisMonth === 0'), 'paid must count profiles with totalDue 0 and dueThisMonth 0');
});

await check('(13) chronic requires aged dues (countTx === 0 && totalDue > 0)', () => {
  const src = readSource('components/finance/StudentFeeCollection.tsx');
  assert.ok(src.includes('} else if (countTx === 0 && totalDue > 0) {'), 'the chronic rule must require totalDue > 0');
  assert.ok(!src.includes('} else if (countTx === 0) {'), 'the bare countTx === 0 chronic rule must be gone');
});

await check('(14) the behavior-rule order is preserved (full → partial → chronic → delayed)', () => {
  const src = readSource('components/finance/StudentFeeCollection.tsx');
  const full = src.indexOf('if (hasPaidFull) {');
  const partial = src.indexOf('} else if (hasPaidPartial) {');
  const chronic = src.indexOf('} else if (countTx === 0 && totalDue > 0) {');
  const delayed = src.indexOf("} else {\n        behavior = 'DELAYED';");
  assert.ok(full > -1 && partial > full && chronic > partial && delayed > chronic, 'the rule order must stay full, partial, chronic, delayed');
});

await check('(15) package.json exposes test:reload-race-2026-12-02', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts?.['test:reload-race-2026-12-02'], 'tsx scripts/verify-reload-race-2026-12-02.ts');
});

if (failed > 0) {
  console.log(`\n${failed} check(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`\nAll ${passed} checks passed.`);
