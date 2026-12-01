/**
 * Job 15 step 5 (teachers + users split) — self-check (30 Nov 2026, base commit 4a6f06d).
 *
 * Follows the scripts/verify-job8-step5-leaves.ts pattern: node:assert
 * + tsx, no test framework. Run: npx tsx scripts/verify-job15-step5-staff.ts
 * (or npm run test:job15-step5-staff).
 *
 * Step 5 (LDSDM-database-split-plan-2026-11-07.md §5 step 5) stops the
 * OLD main_store teachers/users write after the dual-write soak:
 *  - writeStaffFieldsToCloud writes the new collections ONLY — the
 *    writeFieldsToCloud({ teachers, users }, ...) main_store leg is gone.
 *  - main_store.teachers / main_store.users are NOT deleted — they
 *    stay as a frozen copy.
 *  - The collection writes stay wired everywhere they were:
 *    pushDiffToCloud auto-sync, the queued-payload replay, and
 *    confirmStaffCloudSync.
 *  - The login-gate fallback is KEPT (plan §6 Job 15): when BOTH
 *    collections are empty, gate (A) still reads main_store, so
 *    nobody is locked out mid-way. This is a data/process fallback,
 *    not a write — it does not keep main_store live.
 *  - Passwords are still stripped before any collection write.
 *  - Delete + restore still prune/union main_store (tombstones +
 *    best-effort collection deletes + main_store prune on delete,
 *    unmark + collection write + main_store union on restore), so
 *    the frozen copy can never resurrect a deleted teacher/login.
 *
 * Context: Job 15 steps 1–3 merged 30 Nov 2026 (PR #83, main
 * 4a6f06d). Step 5 is part of the owner's 30 Nov freeze order —
 * the collections have been the source since the read-switch, and
 * the soak is only a waiting period before cutting the old write.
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

const staffWriterBody = () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeStaffFieldsToCloud');
  assert.ok(start > -1, 'writeStaffFieldsToCloud must exist');
  return src.slice(start, src.indexOf('\n}', start) + 2);
};

console.log('--- Step 5: old main_store upsert leg stopped ---');

check('writeStaffFieldsToCloud still writes the new collections', () => {
  const body = staffWriterBody();
  assert.ok(body.includes('writeTeachersToCollection(safeTeachers)'), 'must still write the teachers collection');
  assert.ok(body.includes('writeUsersToCollection(safeUsers)'), 'must still write the users collection');
  assert.ok(body.includes('assertUpsertRecords'), 'must still reuse assertUpsertRecords');
  assert.ok(body.includes('stripStaffPassword'), 'must still strip passwords before writing');
  assert.ok(body.includes('withTimeout'), 'must stay inside the confirm timeout');
});

check('writeStaffFieldsToCloud no longer writes main_store teachers/users', () => {
  const body = staffWriterBody();
  assert.ok(!body.includes('writeFieldsToCloud({ teachers:'), 'the old main_store leg must be gone');
  assert.ok(!body.includes('writeFieldsToCloud'), 'no main_store write path may remain in the staff writer');
  assert.ok(!body.includes("writeFieldToCloud('teachers'"), 'no per-field main_store write may remain either');
  assert.ok(!body.includes("writeFieldToCloud('users'"), 'no per-field main_store write may remain either');
});

check('no other main_store staff upsert remains in cloudConfirm', () => {
  const src = readSource('services/cloudConfirm.ts');
  assert.ok(!src.includes('writeFieldsToCloud({ teachers:'), 'no writeFieldsToCloud({ teachers: ... }) call may remain anywhere');
});

console.log('--- Collection write stays wired everywhere ---');

check('pushDiffToCloud still routes staff through writeStaffFieldsToCloud', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const pushDiffToCloud');
  assert.ok(at > -1, 'pushDiffToCloud must exist');
  const body = src.slice(at, at + 9000);
  assert.ok(body.includes('await writeStaffFieldsToCloud(tDelta, uDelta, actor)'), 'auto-sync must still carry teachers/users (now collection-only)');
});

check('queued-payload replay still routes staff through writeStaffFieldsToCloud', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const retryPendingCloudConfirms');
  assert.ok(at > -1, 'retryPendingCloudConfirms must exist');
  const body = src.slice(at, at + 9000);
  assert.ok(body.includes("teachers: (recs, actor) => writeStaffFieldsToCloud(recs, [], actor)"), 'replay must still carry teachers (now collection-only)');
  assert.ok(body.includes("users: (recs, actor) => writeStaffFieldsToCloud([], recs, actor)"), 'replay must still carry users (now collection-only)');
});

check('confirmStaffCloudSync still uses writeStaffFieldsToCloud', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const confirmStaffCloudSync');
  assert.ok(at > -1, 'confirmStaffCloudSync must exist');
  const body = src.slice(at, at + 2500);
  assert.ok(body.includes('writeStaffFieldsToCloud(teacherList, userList, confirmActorName())'), 'staff save confirm must still call the staff writer');
});

console.log('--- Login-gate fallback KEPT (collections first, main_store when both empty) ---');

check('login gate (A) still falls back to main_store when both collections are empty', () => {
  const src = readSource('context/AppContext.tsx');
  const at = src.indexOf('const signInWithEmail');
  assert.ok(at > -1, 'signInWithEmail must exist');
  const body = src.slice(at, at + 12000);
  assert.ok(body.includes('if (cloudTeachers.length === 0 && cloudUsers.length === 0)'), 'gate must check both collections are empty before falling back');
  assert.ok(body.includes("const snap = await getDoc(doc(db, 'institution', 'main_store'))"), 'gate fallback must still read main_store when both collections are empty');
  assert.ok(body.includes('cloudUsers = Array.isArray(data?.users) ? data.users : []'), 'gate fallback must still take users from main_store');
  assert.ok(body.includes('cloudTeachers = Array.isArray(data?.teachers) ? data.teachers : []'), 'gate fallback must still take teachers from main_store');
});

console.log('--- Frozen copy stays consistent (delete + restore still prune/union main_store) ---');

check('staff deletes still tombstone + delete collection docs + prune main_store', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeDeleteFieldsToCloud');
  assert.ok(start > -1, 'writeDeleteFieldsToCloud must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.ok(body.includes("markRecordsDeleted('teachers', removal.ids)"), 'delete must still tombstone teachers');
  assert.ok(body.includes("markRecordsDeleted('users', removal.ids)"), 'delete must still tombstone users');
  assert.ok(body.includes('deleteSplitDocsBestEffort(() => deleteTeachersFromCollection(removal.ids))'), 'delete must still delete the teachers collection docs');
  assert.ok(body.includes('deleteSplitDocsBestEffort(() => deleteUsersFromCollection(removal.ids))'), 'delete must still delete the users collection docs');
  assert.ok(body.includes("doc(db, 'institution', 'main_store')"), 'delete must still prune main_store (so the frozen copy never resurrects a deleted teacher/login)');
});

check('staff restores still unmark + write the collections + union main_store', () => {
  const src = readSource('services/cloudConfirm.ts');
  const start = src.indexOf('export async function writeTrashOpToCloud');
  assert.ok(start > -1, 'writeTrashOpToCloud must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.ok(body.includes("unmarkRecordsDeleted('teachers'"), 'restore must still unmark teachers before writing them back');
  assert.ok(body.includes("unmarkRecordsDeleted('users'"), 'restore must still unmark users before writing them back');
  assert.ok(body.includes('writeTeachersToCollection(liveRecords as AcademicTeacher[])'), 'restore must still write the teacher back to the new collection');
  assert.ok(body.includes('writeUsersToCollection(liveRecords as AppUser[])'), 'restore must still write the login back to the new collection');
  assert.ok(body.includes('payload[field] = mergeRecordsByKey'), 'restore must still union the restored records into main_store');
});

console.log('--- Frozen copy is kept, never deleted ---');

check('no main_store delete anywhere', () => {
  const appSrc = readSource('context/AppContext.tsx');
  const ccSrc = readSource('services/cloudConfirm.ts');
  assert.ok(!appSrc.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'main_store must never be deleted');
  assert.ok(!ccSrc.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'main_store must never be deleted');
  assert.ok(!ccSrc.includes('deleteField'), 'the frozen teachers/users fields must never be deleted from main_store');
});

console.log('--- npm script ---');

check('package.json exposes the verify script', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts['test:job15-step5-staff'], 'tsx scripts/verify-job15-step5-staff.ts', 'npm run test:job15-step5-staff must run this script');
});

console.log(`\n--- ${passed} passed, ${failed} failed ---`);
if (failed > 0) {
  console.error('FAIL: Job 15 step 5 self-check has failing checks.');
  process.exitCode = 1;
} else {
  console.log('--- ALL CHECKS PASSED ---');
}
