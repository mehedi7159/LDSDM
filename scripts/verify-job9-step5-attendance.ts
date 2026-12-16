/**
 * Job 9 step 5 (attendance split) — self-check (30 Nov 2026, base commit 4a6f06d).
 *
 * Follows the scripts/verify-job8-step5-leaves.ts pattern: node:assert
 * + tsx, no test framework. Run: npx tsx scripts/verify-job9-step5-attendance.ts
 * (or npm run test:job9-step5-attendance).
 *
 * Step 5 (LDSDM-database-split-plan-2026-11-07.md §5 step 5) stops the
 * OLD main_store attendance writes after the dual-write soak:
 *  - writeAttendanceFieldToCloud / writeStaffAttendanceFieldToCloud
 *    write the new collections ONLY — the
 *    writeFieldToCloud('dailyStudentAttendance'/'dailyStaffAttendance')
 *    main_store leg is gone.
 *  - main_store.dailyStudentAttendance / dailyStaffAttendance are NOT
 *    deleted — they stay as a frozen copy.
 *  - The collection writes stay wired everywhere they were:
 *    pushDiffToCloud auto-sync, the queued-payload replay, and
 *    confirmAttendanceCloudSync / confirmStaffAttendanceCloudSync.
 *  - Merge-hydrate is UNCHANGED (plan §6 Job 9, bold): attendance
 *    hydrates by merge, never replace — a teacher's phone-local
 *    backlog survives a cloud snapshot that lacks it.
 *  - Delete + restore still prune/union main_store (generic writers),
 *    so the frozen copy can never resurrect a deleted record.
 *  - No attendance records are deleted by this job — the owner's
 *    30 Nov order to delete all old attendance records is a separate
 *    step (owner Firestore access), not code.
 *
 * Context: dual-write went live 21 Nov 2026 (PR #42) and ran to
 * 30 Nov. The Job 9 blocker (teachers' phone backlogs) was lifted by
 * the owner on a 30 Nov voice call: no backlogs exist — everything
 * taken so far was test/demo to see how the system works.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (e: any) {
    failed++;
    console.error(`✗ ${name}\n  ${e.message.split('\n')[0]}`);
  }
}

const writerBody = (fn: string) => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf(`export async function ${fn}`);
  assert.ok(start > -1, `${fn} must exist`);
  return src.slice(start, src.indexOf('\n}', start) + 2);
};

console.log('--- Step 5: old main_store upsert leg stopped ---');

for (const [fn, field] of [
  ['writeAttendanceFieldToCloud', 'dailyStudentAttendance'],
  ['writeStaffAttendanceFieldToCloud', 'dailyStaffAttendance'],
] as const) {
  check(`${fn} still writes the new collection`, () => {
    const body = writerBody(fn);
    assert.ok(body.includes('writeAttendanceRecordsToCollection'), 'must still write the new collection');
    assert.ok(body.includes('assertUpsertRecords'), 'must still reuse assertUpsertRecords');
    assert.ok(body.includes('withTimeout'), 'must stay inside the confirm timeout');
  });

  check(`${fn} no longer writes main_store ${field}`, () => {
    const body = writerBody(fn);
    assert.ok(!body.includes(`writeFieldToCloud('${field}'`), 'the old main_store leg must be gone');
    assert.ok(!body.includes('writeFieldsToCloud'), 'no main_store write path may remain in the attendance writer');
  });
}

check('no other main_store attendance upsert remains in cloudConfirm', () => {
  const src = readSource('services/cloudConfirm.ts');
  assert.ok(!src.includes("writeFieldToCloud('dailyStudentAttendance'"), 'no writeFieldToCloud(dailyStudentAttendance) call may remain anywhere');
  assert.ok(!src.includes("writeFieldToCloud('dailyStaffAttendance'"), 'no writeFieldToCloud(dailyStaffAttendance) call may remain anywhere');
});

console.log('--- Collection write stays wired everywhere ---');

check('pushDiffToCloud still routes attendance through the attendance writers', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const pushDiffToCloud');
  assert.ok(at > -1, 'pushDiffToCloud must exist');
  const body = src.slice(at, at + 9000);
  assert.ok(body.includes('dailyStudentAttendance: writeAttendanceFieldToCloud'), 'auto-sync must still carry dailyStudentAttendance (now collection-only)');
  assert.ok(body.includes('dailyStaffAttendance: writeStaffAttendanceFieldToCloud'), 'auto-sync must still carry dailyStaffAttendance (now collection-only)');
});

check('queued-payload replay still routes attendance through the attendance writers', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const retryPendingCloudConfirms');
  assert.ok(at > -1, 'retryPendingCloudConfirms must exist');
  const body = src.slice(at, at + 9000);
  assert.ok(body.includes('dailyStudentAttendance: writeAttendanceFieldToCloud'), 'replay must still carry dailyStudentAttendance (now collection-only)');
  assert.ok(body.includes('dailyStaffAttendance: writeStaffAttendanceFieldToCloud'), 'replay must still carry dailyStaffAttendance (now collection-only)');
});

check('confirmAttendanceCloudSync still uses writeAttendanceFieldToCloud', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const confirmAttendanceCloudSync');
  assert.ok(at > -1, 'confirmAttendanceCloudSync must exist');
  const body = src.slice(at, at + 1200);
  assert.ok(body.includes('writeAttendanceFieldToCloud(delta as any, confirmActorName())'), 'student attendance save confirm must still call the attendance writer');
});

check('confirmStaffAttendanceCloudSync still uses writeStaffAttendanceFieldToCloud', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const confirmStaffAttendanceCloudSync');
  assert.ok(at > -1, 'confirmStaffAttendanceCloudSync must exist');
  const body = src.slice(at, at + 1200);
  assert.ok(body.includes('writeStaffAttendanceFieldToCloud(delta as any, confirmActorName())'), 'staff attendance save confirm must still call the staff attendance writer');
});

console.log('--- Merge-hydrate unchanged (merge, NEVER replace) ---');

check('applyRemoteData still hydrates attendance by merge, never replace', () => {
  const src = readSource('context/AppContext.tsx');
  assert.ok(src.includes("applyAttendanceFieldFromRemote('dailyStudentAttendance'"), 'student attendance must still hydrate through applyAttendanceFieldFromRemote');
  assert.ok(src.includes("applyAttendanceFieldFromRemote('dailyStaffAttendance'"), 'staff attendance must still hydrate through applyAttendanceFieldFromRemote');
  assert.ok(src.includes('dailyAttendanceService.mergeStudentRecords(records)'), 'student attendance hydrate must still merge (phone-local backlog survives)');
  assert.ok(src.includes('dailyAttendanceService.mergeStaffRecords(records)'), 'staff attendance hydrate must still merge');
});

console.log('--- Frozen copy stays consistent (delete + restore still prune/union main_store) ---');

check('attendance deletes still prune main_store (generic delete writer)', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeDeleteFieldsToCloud');
  assert.ok(start > -1, 'writeDeleteFieldsToCloud must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.ok(body.includes("payload[removal.field] = (existing || []).filter((r) => !ids.has(keyFn(r)))"), 'delete writer must still prune the named field from main_store (attendance included, generic path)');
  assert.ok(body.includes("doc(db, 'institution', 'main_store')"), 'delete must still write the pruned main_store payload');
  assert.ok(body.includes('setDoc(ref, payload, { merge: true })'), 'delete must still write the pruned main_store payload with merge');
});

check('attendance restores still union main_store (generic trash-op writer)', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeTrashOpToCloud');
  assert.ok(start > -1, 'writeTrashOpToCloud must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.ok(body.includes('payload[field] = mergeRecordsByKey'), 'restore must still union the restored records into main_store');
  assert.ok(body.includes("doc(db, 'institution', 'main_store')"), 'restore must still write the unioned main_store payload');
});

console.log('--- Frozen copy is kept, never deleted ---');

check('no main_store delete anywhere', () => {
  const appSrc = readSource('context/AppContext.tsx');
  const ccSrc = readSource('services/cloudConfirm.ts');
  assert.ok(!appSrc.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'main_store must never be deleted');
  assert.ok(!ccSrc.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'main_store must never be deleted');
  assert.ok(!ccSrc.includes('deleteField'), 'the frozen attendance fields must never be deleted from main_store');
});

console.log('--- npm script ---');

check('package.json exposes the verify script', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts['test:job9-step5-attendance'], 'tsx scripts/verify-job9-step5-attendance.ts', 'npm run test:job9-step5-attendance must run this script');
});

console.log(`\n--- ${passed} passed, ${failed} failed ---`);
if (failed > 0) {
  console.error('FAIL: Job 9 step 5 self-check has failing checks.');
  process.exitCode = 1;
} else {
  console.log('--- ALL CHECKS PASSED ---');
}
