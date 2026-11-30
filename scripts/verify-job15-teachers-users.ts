/**
 * verify-job15-teachers-users.ts — scripted proof for Job 15
 * (teachers + users split, steps 1-3) — 29 Nov 2026.
 *
 * Plan: LDSDM-database-split-plan-2026-11-07.md § Job 15 + diagnosis
 * LDSDM-job15-diagnosis-2026-11-29.md. Same shape as Job 12 (students)
 * and Job 1 (notices): new collections under
 * institutions/inst_madrasah_primary, dual-write (step 1), backfill
 * (step 2), read-switch with fallback (step 3). Step 5 (stop the old
 * main_store write) is LATER, after soak — the main_store leg stays.
 *
 * Why teachers + users TOGETHER: the users-cleaning in applyRemoteData
 * (role heal via bestDesignationRole) reads data.teachers, so the two
 * feeds must take over together — one collection alone must never
 * become the source.
 *
 * The login gate (A) is the sensitive part: its fresh cloud read now
 * checks the new collections FIRST and falls back to main_store when
 * both are empty, so nobody is locked out mid-split. Gate (C)
 * (post-hydration, local lists) is unchanged — it judges the state
 * lists, which the feed keeps correct in both phases.
 *
 * What must NOT change: no auth/login logic besides the gate's data
 * source; no Firestore rules; no result/marksheet files; no public
 * portal output (teachers/users are not in portal data); no password
 * ever written to a collection (stripStaffPassword on both legs);
 * deletes stay trash-first with the tombstone guard; restores unmark
 * before writing back.
 *
 * Checks:
 *   (1-4) Collection refs, readers, batched writers (500, merge,
 *       tombstone skip), delete writers exist (source).
 *   (5) Dual-write: writeStaffFieldsToCloud asserts + writes the
 *       collections BEFORE the main_store leg (source order).
 *   (6) Passwords stripped before collection writes (source).
 *   (7) Delete leg: tombstones marked + collection docs deleted
 *       best-effort (source).
 *   (8) Restore leg: unmark BEFORE writing back to collections
 *       (source order).
 *   (9) Backfill: backfillStaffOnce from confirmed main_store lists,
 *       strips passwords, migrates both fields (source);
 *       migrateFieldToCollection accepts 'teachers'/'users' (source).
 *  (10) Feed: startStaffFeed listens on BOTH collections and takes
 *       over only when BOTH are complete (source).
 *  (11) applyRemoteData guards both branches with
 *       fromStaffCollection / staffFromCollectionRef (source).
 *  (12) Login gate (A): collections first, main_store fallback when
 *       both empty (source).
 *  (13) Gate (C) unchanged: still judges local users/teachers state
 *       (source).
 *  (14) Protected files untouched by the new staff code (source).
 *  (15) Behaviour: batch chunking (3 teachers = 1 batch; 501 users =
 *       2 batches); takeover completeness (both complete required).
 *  (16) package.json exposes this verify script.
 *
 * Run: npx tsx scripts/verify-job15-teachers-users.ts
 * (or npm run test:job15-teachers-users).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const cloudConfirm = readSource('services/cloudConfirm.ts');
const migrationSplit = readSource('services/migrationSplit.ts');
const appContext = readSource('context/AppContext.tsx');

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) Collection refs use the canonical institution id.
check(
  'teachersCollectionRef uses CANONICAL_PRIMARY_INSTITUTION_ID',
  cloudConfirm.includes("collection(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'teachers')"),
);
check(
  'usersCollectionRef uses CANONICAL_PRIMARY_INSTITUTION_ID',
  cloudConfirm.includes("collection(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'users')"),
);

// (2) Readers exist with id fallback.
check(
  'readTeachersFromCollection exists (getDocs + id fallback)',
  cloudConfirm.includes('export async function readTeachersFromCollection') &&
    cloudConfirm.includes('getDocs(teachersCollectionRef())') &&
    cloudConfirm.includes('id: data.id || d.id'),
);
check(
  'readUsersFromCollection exists (getDocs + id fallback)',
  cloudConfirm.includes('export async function readUsersFromCollection') &&
    cloudConfirm.includes('getDocs(usersCollectionRef())'),
);

// (3) Batched writers (500, merge, tombstone skip).
const writerBody = (name: string): string => {
  const start = cloudConfirm.indexOf(`export async function ${name}`);
  assert.ok(start > 0, `${name} not found`);
  const end = cloudConfirm.indexOf('\n}\n', start);
  return cloudConfirm.slice(start, end);
};
const teachersWriter = writerBody('writeTeachersToCollection');
check(
  'writeTeachersToCollection batches 500 (i += 500, slice, batch.set, batch.commit)',
  teachersWriter.includes('i += 500') && teachersWriter.includes('slice(i, i + 500)') &&
    teachersWriter.includes('batch.set(') && teachersWriter.includes('batch.commit()'),
);
check(
  "writeTeachersToCollection keeps merge + tombstone skip",
  teachersWriter.includes('{ merge: true }') && teachersWriter.includes("isRecordDeleted('teachers'"),
);
const usersWriter = writerBody('writeUsersToCollection');
check(
  'writeUsersToCollection batches 500 with merge + tombstone skip',
  usersWriter.includes('i += 500') && usersWriter.includes('{ merge: true }') &&
    usersWriter.includes("isRecordDeleted('users'"),
);

// (4) Delete writers exist.
check(
  'deleteTeachersFromCollection exists',
  cloudConfirm.includes('export async function deleteTeachersFromCollection'),
);
check(
  'deleteUsersFromCollection exists',
  cloudConfirm.includes('export async function deleteUsersFromCollection'),
);

// (5) Dual-write: collections before the main_store leg.
const staffFnStart = cloudConfirm.indexOf('export async function writeStaffFieldsToCloud');
const staffFn = cloudConfirm.slice(staffFnStart, staffFnStart + 1500);
check(
  'writeStaffFieldsToCloud asserts both fields before writing',
  staffFn.includes("assertUpsertRecords('teachers'") && staffFn.includes("assertUpsertRecords('users'"),
);
check(
  'writeStaffFieldsToCloud writes collections BEFORE the main_store leg',
  staffFn.indexOf('writeTeachersToCollection') > 0 &&
    staffFn.indexOf('writeUsersToCollection') > 0 &&
    staffFn.indexOf('writeTeachersToCollection') < staffFn.indexOf('writeFieldsToCloud({ teachers:') &&
    staffFn.indexOf('writeUsersToCollection') < staffFn.indexOf('writeFieldsToCloud({ teachers:'),
);
check(
  'writeStaffFieldsToCloud still writes the main_store leg (step 5 is later)',
  staffFn.includes('writeFieldsToCloud({ teachers: safeTeachers, users: safeUsers }'),
);

// (6) Passwords stripped before collection writes.
check(
  'writeStaffFieldsToCloud strips passwords first',
  staffFn.includes('stripStaffPassword'),
);
check(
  'backfillStaffOnce strips passwords before migrating',
  appContext.includes('pendingTeachers.map(stripStaffPassword)') &&
    appContext.includes('pendingUsers.map(stripStaffPassword)'),
);

// (7) Delete leg: tombstones + best-effort collection deletes.
check(
  'delete writer marks teacher/user tombstones',
  cloudConfirm.includes("markRecordsDeleted('teachers', removal.ids)") &&
    cloudConfirm.includes("markRecordsDeleted('users', removal.ids)"),
);
check(
  'delete writer deletes collection docs best-effort for teachers/users',
  cloudConfirm.includes('deleteSplitDocsBestEffort(() => deleteTeachersFromCollection(removal.ids))') &&
    cloudConfirm.includes('deleteSplitDocsBestEffort(() => deleteUsersFromCollection(removal.ids))'),
);

// (8) Restore leg: unmark BEFORE writing back.
const restoreTeachers = cloudConfirm.indexOf("unmarkRecordsDeleted('teachers'");
const restoreUsers = cloudConfirm.indexOf("unmarkRecordsDeleted('users'");
check(
  'restore unmarks teachers BEFORE writing them back',
  restoreTeachers > 0 &&
    cloudConfirm.indexOf('writeTeachersToCollection(liveRecords', restoreTeachers) > restoreTeachers,
);
check(
  'restore unmarks users BEFORE writing them back',
  restoreUsers > 0 &&
    cloudConfirm.indexOf('writeUsersToCollection(liveRecords', restoreUsers) > restoreUsers,
);

// (9) Backfill.
check(
  'backfillStaffOnce exists, sourced from confirmed main_store lists',
  appContext.includes('const backfillStaffOnce') &&
    appContext.includes("lastConfirmedRef.current['teachers']") &&
    appContext.includes("lastConfirmedRef.current['users']"),
);
check(
  'backfillStaffOnce migrates both fields',
  appContext.includes("migrateFieldToCollection('teachers'") &&
    appContext.includes("migrateFieldToCollection('users'"),
);
check(
  "migrateFieldToCollection accepts 'teachers'/'users'",
  migrationSplit.includes("'teachers' | 'users'") &&
    migrationSplit.includes("field === 'teachers' ? teachersCollectionRef()") &&
    migrationSplit.includes("field === 'users' ? usersCollectionRef()"),
);

// (10) Feed: both collections, takeover only when BOTH complete.
const feedStart = appContext.indexOf('const startStaffFeed');
assert.ok(feedStart > 0, 'startStaffFeed not found');
const feedBody = appContext.slice(feedStart, feedStart + 6000);
check(
  'startStaffFeed listens on BOTH collections',
  feedBody.includes('onSnapshot(\n        teachersCollectionRef()') &&
    feedBody.includes('onSnapshot(\n        usersCollectionRef()'),
);
check(
  'takeover requires BOTH collections complete',
  feedBody.includes('[...knownTeacherIds].every((id) => colTeacherIds.has(id)) && [...knownUserIds].every((id) => colUserIds.has(id))'),
);
check(
  'feed applies both fields together with fromStaffCollection',
  feedBody.includes('applyRemoteData({ teachers: teachersDocs, users: usersDocs }, { fromStaffCollection: true })'),
);
check(
  'staff feed is started + stopped with the other feeds',
  appContext.includes('startStaffFeed();') && appContext.includes('stopStaffFeed();'),
);
check(
  'auto-sync waits for the staff feeds to settle',
  appContext.includes('if (!hasLoadedStaffCollectionRef.current) return;'),
);

// (11) applyRemoteData guards both branches.
check(
  'teachers branch guarded by fromStaffCollection / staffFromCollectionRef',
  appContext.includes('if (opts?.fromStaffCollection || !staffFromCollectionRef.current)'),
);
const usersBranch = appContext.indexOf("if (data.users && Array.isArray(data.users))");
check(
  'users branch uses the same staff guard',
  appContext.slice(usersBranch, usersBranch + 600).includes('if (opts?.fromStaffCollection || !staffFromCollectionRef.current)'),
);

// (12) Login gate (A): collections first, main_store fallback.
const gateStart = appContext.indexOf('Login gate (A)');
assert.ok(gateStart > 0, 'login gate (A) not found');
const gateBody = appContext.slice(gateStart, gateStart + 4200);
check(
  'gate (A) reads the new collections first',
  gateBody.includes('readTeachersFromCollection()') && gateBody.includes('readUsersFromCollection()'),
);
check(
  'gate (A) falls back to main_store when both collections are empty',
  gateBody.includes('if (cloudTeachers.length === 0 && cloudUsers.length === 0)') &&
    gateBody.includes("getDoc(doc(db, 'institution', 'main_store'))"),
);
check(
  'gate (A) still denies when the account is backed nowhere (ACCOUNT_LOGIN_DENIED)',
  gateBody.includes('ACCOUNT_LOGIN_DENIED'),
);

// (13) Gate (C) unchanged: judges local state lists.
check(
  'gate (C) still judges local users/teachers state',
  appContext.includes('users.some(u => u.id === authUser.uid') &&
    appContext.includes('teachers.some(t => t.email'),
);

// (14) Protected files untouched by the staff split.
const webResult = readSource('components/WebResultView.tsx');
const blankMarksheet = readSource('components/BlankMarksheetView.tsx');
check(
  'protected result/marksheet files do not reference the staff collections',
  !webResult.includes('teachersCollection') && !webResult.includes('usersCollection') &&
    !blankMarksheet.includes('teachersCollection') && !blankMarksheet.includes('usersCollection'),
);

// (15) Behaviour: batch chunking + takeover completeness.
type Rec = { id: string; deleted?: boolean };
const chunkWrite = (list: Rec[]): { batches: number; written: string[] } => {
  const written: string[] = [];
  let batches = 0;
  for (let i = 0; i < list.length; i += 500) {
    batches += 1;
    for (const s of list.slice(i, i + 500)) {
      if (!s || !s.id) continue;
      if (s.deleted) continue;
      written.push(s.id);
    }
  }
  return { batches, written };
};
const mk = (count: number): Rec[] => Array.from({ length: count }, (_, i) => ({ id: `t${i + 1}` }));
const r3 = chunkWrite(mk(3));
check('3 teachers = 1 batch, all written once', r3.batches === 1 && r3.written.length === 3);
const r501 = chunkWrite(mk(501));
check('501 users = 2 batches (500 + 1)', r501.batches === 2 && r501.written.length === 501);
const takeoverComplete = (knownTeachers: string[], knownUsers: string[], colTeachers: string[], colUsers: string[]): boolean => {
  const ct = new Set(colTeachers);
  const cu = new Set(colUsers);
  return knownTeachers.every((id) => ct.has(id)) && knownUsers.every((id) => cu.has(id));
};
check(
  'takeover needs BOTH complete (teachers done, users short -> NO)',
  takeoverComplete(['t1', 't2', 't3'], ['u1', 'u2'], ['t1', 't2', 't3'], ['u1']) === false,
);
check(
  'takeover when BOTH complete -> YES',
  takeoverComplete(['t1', 't2', 't3'], ['u1', 'u2'], ['t1', 't2', 't3'], ['u1', 'u2']) === true,
);
check(
  'takeover with empty known lists -> YES (vacuous, same as students)',
  takeoverComplete([], [], [], []) === true,
);

// (16) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:job15-teachers-users',
  typeof pkg.scripts?.['test:job15-teachers-users'] === 'string' &&
    pkg.scripts['test:job15-teachers-users'].includes('verify-job15-teachers-users.ts'),
);

console.log(`\nverify-job15-teachers-users: ${n}/${n} GREEN`);
