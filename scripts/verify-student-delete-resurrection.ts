/**
 * verify-student-delete-resurrection.ts — scripted proof for the
 * student DELETE resurrection fix (Branch:
 * fix/student-delete-resurrection-2026-11-28, 28 Nov 2026).
 *
 * 28 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - A TEST student sent to trash and confirmed came back into the
 *     list (total 174); doing the same delete a second time worked.
 *     Real data untouched (173 students).
 *   - The student amber badge was slow (>60 s), i.e. the ADD's
 *     confirm was still running when the delete landed.
 *
 * Diagnosis (code-read, main 2f4d47e):
 *   The students upsert path is not delete-aware — a stale upsert
 *   captured before a delete re-creates the deleted record after
 *   the delete, through three channels with one root cause:
 *   (1) IN-FLIGHT WRITE: confirmStudentsCloudSync captures the full
 *       list (with the TEST student) and writeStudentsToCollection
 *       setDocs it one by one (~174 docs, 10-60 s). The delete
 *       removes the doc mid-loop, but the loop's setDoc for the
 *       TEST student — last in the list — lands after the delete
 *       and re-creates it. The next snapshot shows 174 again.
 *   (2) REPLAY: if the ADD's confirm then fails (90 s timeout),
 *       confirmUpsertFailure re-queues the stale delta and the
 *       mount/visible/online retry replays it — same re-creation.
 *   (3) SNAPSHOT MERGE: mergeQueuedIntoList applies queued items
 *       newest-first, so the queued delete filters the student out
 *       and the older queued upsert then merges it straight back
 *       into the local list. The second delete works because by
 *       then no stale upsert is in flight or queued.
 *
 * Fix (PR #78 style — queue-before-write / content-aware):
 *   Delete tombstones in services/payloadQueue.ts: the delete
 *   writer marks student ids it removes; the students collection
 *   writer skips tombstoned ids per record (live check, so a
 *   delete landing mid-loop is honoured); a restore unmarks its
 *   ids before writing them back; a delete that failed and
 *   restored the record visibly unmarks them too. And
 *   mergeQueuedIntoList is order-aware: the newest item to touch
 *   a key decides it, so a newer delete beats an older upsert
 *   (and a newer restore beats an older delete).
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; trash-first stays; the
 * delete success path's queue handling stays; restores still work;
 * the delete's own confirm (queue-before-write, PR #73) stays.
 *
 * Checks:
 *   (1) markRecordsDeleted / isRecordDeleted round-trip, scoped
 *       by field and key.
 *   (2) unmarkRecordsDeleted clears the mark; unmarking an
 *       unmarked key is a no-op.
 *   (3) deletedRecordKeys returns the marked keys with a
 *       timestamp.
 *   (4) AUDIT CASE: queued [delete (newer), upsert (older)] over
 *       a snapshot holding the student → the student stays out.
 *   (5) A tombstoned id is skipped by the snapshot merge even
 *       when only a stale upsert is queued (re-queue case).
 *   (6) A newer restore beats an older delete in the merge.
 *   (6b) A stale restore (created before the tombstone mark) stays
 *       blocked.
 *   (6c) A fresh restore (created after the tombstone mark) is
 *       allowed through.
 *   (7) Normal case, no delete: a queued upsert still merges.
 *   (8) Delete-only: the snapshot merge still removes the id
 *       (existing behaviour).
 *   (9) writeStudentsToCollection skips tombstoned ids (source).
 *   (10) writeDeleteFieldsToCloud marks student deletions (source).
 *   (11) writeTrashOpToCloud unmarks restored students (source).
 *   (12) deleteStudent's failure path clears the tombstone (source).
 *   (13) package.json exposes test:student-delete-resurrection.
 *
 * Run: npx tsx scripts/verify-student-delete-resurrection.ts
 * (or npm run test:student-delete-resurrection).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const payloadQueue: any = await import('../services/payloadQueue').catch(() => ({}));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

// In-memory localStorage stand-in (same as verify-dashboard-layout.ts).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`FAIL - ${name}: ${e?.message || e}`);
  }
}

const iso = (ms: number) => new Date(ms).toISOString();
const now = Date.now();

console.log('--- delete tombstones ---');

check('(1) mark / isRecordDeleted round-trip, scoped by field and key', () => {
  assert.strictEqual(typeof payloadQueue.markRecordsDeleted, 'function', 'markRecordsDeleted must exist');
  assert.strictEqual(typeof payloadQueue.isRecordDeleted, 'function', 'isRecordDeleted must exist');
  payloadQueue.markRecordsDeleted('students', ['s-h1']);
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-h1'), true, 'the marked id must read deleted');
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-other'), false, 'another id must not read deleted');
  assert.strictEqual(payloadQueue.isRecordDeleted('teachers', 's-h1'), false, 'another field must not read deleted');
  payloadQueue.unmarkRecordsDeleted('students', ['s-h1']);
});

check('(2) unmark clears the mark; unmarking an unmarked key is a no-op', () => {
  assert.strictEqual(typeof payloadQueue.unmarkRecordsDeleted, 'function', 'unmarkRecordsDeleted must exist');
  payloadQueue.markRecordsDeleted('students', ['s-h2']);
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-h2'), true, 'marked first');
  payloadQueue.unmarkRecordsDeleted('students', ['s-h2']);
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-h2'), false, 'unmarked afterwards');
  payloadQueue.unmarkRecordsDeleted('students', ['s-never-marked']);
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-never-marked'), false, 'never-marked stays clear');
});

check('(3) deletedRecordKeys returns the marked keys with a timestamp', () => {
  assert.strictEqual(typeof payloadQueue.deletedRecordKeys, 'function', 'deletedRecordKeys must exist');
  payloadQueue.markRecordsDeleted('students', ['s-h3']);
  const keys = payloadQueue.deletedRecordKeys('students');
  assert.ok(keys instanceof Map, 'must return a Map');
  assert.strictEqual(typeof keys.get('s-h3'), 'number', 'each marked key must carry a numeric mark time');
  assert.ok(keys.get('s-h3')! <= Date.now(), 'the mark time must not be in the future');
  payloadQueue.unmarkRecordsDeleted('students', ['s-h3']);
});

console.log('--- snapshot merge is order-aware ---');

const student = (id: string, name: string) => ({ id, name, roll: 1 });
const upsertItem = (id: string, records: any[], createdAt: string) => ({
  id, op: 'upsert', field: 'students', records, createdAt,
});
const deleteItem = (id: string, ids: string[], createdAt: string) => ({
  id, op: 'delete', removals: [{ field: 'students', ids }], trashEntries: [{ id: 't-x' }], createdAt,
});
const restoreItem = (id: string, records: any[], createdAt: string) => ({
  id, op: 'trashOp', removeTrashIds: ['t-x'], upserts: { students: records }, createdAt,
});

check('(4) AUDIT CASE: newer delete beats older upsert in the merge', () => {
  assert.strictEqual(typeof payloadQueue.mergeQueuedIntoList, 'function', 'mergeQueuedIntoList must exist');
  const merged = payloadQueue.mergeQueuedIntoList(
    [student('s-test4', 'TEST'), student('s-mim', 'Mim')],
    'students',
    [
      deleteItem('pp-d4', ['s-test4'], iso(now)),
      upsertItem('pp-u4', [student('s-test4', 'TEST')], iso(now - 60000)),
    ]
  );
  assert.ok(!merged.some((r: any) => r.id === 's-test4'), 'the deleted TEST student must stay out of the merged list');
  assert.ok(merged.some((r: any) => r.id === 's-mim'), 'the other student must stay');
});

check('(5) a tombstoned id is skipped even when only a stale upsert is queued', () => {
  payloadQueue.markRecordsDeleted('students', ['s-test5']);
  assert.strictEqual(payloadQueue.isRecordDeleted('students', 's-test5'), true, 'tombstone must be set for the test');
  const merged = payloadQueue.mergeQueuedIntoList(
    [],
    'students',
    [upsertItem('pp-u5', [student('s-test5', 'TEST')], iso(now))]
  );
  assert.ok(!merged.some((r: any) => r.id === 's-test5'), 'the re-queued stale upsert must not revive the student');
  payloadQueue.unmarkRecordsDeleted('students', ['s-test5']);
});

check('(6) a newer restore beats an older delete in the merge', () => {
  const merged = payloadQueue.mergeQueuedIntoList(
    [student('s-mim', 'Mim')],
    'students',
    [
      restoreItem('pp-r6', [student('s-test6', 'TEST')], iso(now)),
      deleteItem('pp-d6', ['s-test6'], iso(now - 60000)),
    ]
  );
  assert.ok(merged.some((r: any) => r.id === 's-test6'), 'the newer restore must bring the student back');
});

check('(6b) a stale restore (created before the tombstone mark) stays blocked', () => {
  payloadQueue.markRecordsDeleted('students', ['s-test6b']);
  const merged = payloadQueue.mergeQueuedIntoList(
    [student('s-mim', 'Mim')],
    'students',
    [restoreItem('pp-r6b', [student('s-test6b', 'TEST')], iso(now - 3600000))]
  );
  assert.ok(!merged.some((r: any) => r.id === 's-test6b'), 'a restore older than the delete mark must not revive the student');
  payloadQueue.unmarkRecordsDeleted('students', ['s-test6b']);
});

check('(6c) a fresh restore (created after the tombstone mark) is allowed through', () => {
  payloadQueue.markRecordsDeleted('students', ['s-test6c']);
  const merged = payloadQueue.mergeQueuedIntoList(
    [student('s-mim', 'Mim')],
    'students',
    [restoreItem('pp-r6c', [student('s-test6c', 'TEST')], iso(Date.now() + 1000))]
  );
  assert.ok(merged.some((r: any) => r.id === 's-test6c'), 'a restore newer than the delete mark must bring the student back');
  payloadQueue.unmarkRecordsDeleted('students', ['s-test6c']);
});

check('(7) normal case, no delete: a queued upsert still merges', () => {
  const merged = payloadQueue.mergeQueuedIntoList(
    [],
    'students',
    [upsertItem('pp-u7', [student('s-mim', 'Mim')], iso(now))]
  );
  assert.ok(merged.some((r: any) => r.id === 's-mim'), 'the unconfirmed record must survive the snapshot merge');
});

check('(8) delete-only: the snapshot merge still removes the id', () => {
  const merged = payloadQueue.mergeQueuedIntoList(
    [student('s-test8', 'TEST'), student('s-mim', 'Mim')],
    'students',
    [deleteItem('pp-d8', ['s-test8'], iso(now))]
  );
  assert.ok(!merged.some((r: any) => r.id === 's-test8'), 'the deleted id must be filtered out');
  assert.ok(merged.some((r: any) => r.id === 's-mim'), 'the other student must stay');
});

console.log('--- wiring ---');

check('(9) writeStudentsToCollection skips tombstoned ids', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeStudentsToCollection(');
  assert.ok(start > -1, 'writeStudentsToCollection must exist');
  const body = src.slice(start, start + 1200);
  assert.ok(body.includes("isRecordDeleted('students'"), 'the write loop must skip tombstoned student ids');
});

check('(10) writeDeleteFieldsToCloud marks student deletions', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeDeleteFieldsToCloud(');
  assert.ok(start > -1, 'writeDeleteFieldsToCloud must exist');
  const body = src.slice(start, start + 5000);
  assert.ok(body.includes("markRecordsDeleted('students'"), 'the delete writer must mark the removed student ids');
});

check('(11) writeTrashOpToCloud unmarks restored students before writing them back', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeTrashOpToCloud(');
  assert.ok(start > -1, 'writeTrashOpToCloud must exist');
  const body = src.slice(start, start + 9000);
  assert.ok(body.includes("unmarkRecordsDeleted('students'"), 'the restore writer must unmark the restored student ids');
  const unmarkPos = body.indexOf("unmarkRecordsDeleted('students'");
  const writePos = body.indexOf('writeStudentsToCollection(liveRecords');
  assert.ok(unmarkPos > -1 && writePos > -1 && unmarkPos < writePos, 'the unmark must happen BEFORE the restore write');
});

check('(12) deleteStudent failure path clears the tombstone', () => {
  const src = readSource('context/AppContext.tsx');
  const anchor = src.indexOf("removePendingDeletePayload('students', [id])");
  assert.ok(anchor > -1, 'deleteStudent failure path must exist');
  const window = src.slice(anchor, anchor + 400);
  assert.ok(window.includes("unmarkRecordsDeleted('students', [id])"), 'the failure path must unmark the id it restores');
});

check('(13) package.json exposes test:student-delete-resurrection', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts?.['test:student-delete-resurrection'], 'tsx scripts/verify-student-delete-resurrection.ts');
});

if (failed > 0) {
  console.log(`\n${failed} check(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`\nAll ${passed} checks passed.`);
