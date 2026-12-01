/**
 * Job 16 (freeze main_store) — self-check (30 Nov 2026, base commit 4a6f06d).
 *
 * Follows the scripts/verify-job8-step5-leaves.ts pattern: node:assert
 * + tsx, no test framework. Run: npx tsx scripts/verify-job16-freeze-main-store.ts
 * (or npm run test:job16-freeze-main-store).
 *
 * Job 16 (LDSDM-database-split-plan-2026-11-07.md §6 Job 16): once
 * every field is split (Jobs 1–15) and has run a while, the app no
 * longer READS main_store:
 *  - startMainStoreFeed: the 15 collection feeds stay; the main_store
 *    getDoc + onSnapshot are gone.
 *  - forcePullFromCloud: no main_store read (the collection feeds
 *    deliver live data continuously; the callers ignore the return).
 *  - rebuildPublicPortalFromCloud: every portal field comes from its
 *    collection (incl. classes, which used to come from main_store);
 *    on a collection read failure the field falls back to the CURRENT
 *    public_portal doc (the last good build), never to a blank — so a
 *    transient failure can never wipe portal data. The old
 *    "collection wins only when it has docs / marks only on exact
 *    id-set match" guards are gone: an empty collection is now the
 *    truth, not "backfill not run yet".
 *  - services/firebase.ts testConnection: reads settings/main now.
 *  - The settled signal is rewired, NOT deleted: hasLoadedMainStoreRef
 *    was the "remote truth has loaded" signal the sync architecture
 *    hung on (auto-sync clobber guard, fire-time re-validation,
 *    forcePush refusal, gate (C) verdict, the three joint takeovers,
 *    cloudHydrated). A naive freeze would leave auto-sync dead,
 *    forcePush refusing, gate (C) never judging, and the 30 s backstop
 *    showing the server-unavailable panel on every boot. The new
 *    signal is allCollectionsSettled() — every collection feed
 *    delivered its first snapshot (or errored), the same 14 flags the
 *    auto-sync effect already gates on (notices has no settled flag,
 *    same as before). cloudHydrated is set from applyRemoteData when
 *    all collections settle (main sessions only — public sessions
 *    never set it).
 *  - main_store itself is NEVER deleted — it stays as a frozen backup
 *    (plan: at least 30 days, separate decision). services/
 *    mainStorePayload.ts and services/mainStoreWrite.ts are NOT
 *    deleted either (plan: separate small job).
 *  - The delete/restore writers still prune/union main_store, so the
 *    frozen copy can never resurrect a deleted record.
 *  - The login-gate (A) fallback is KEPT (plan §6 Job 15): the ONLY
 *    remaining main_store read in AppContext. When both collections
 *    are empty, the gate still reads main_store.
 *  - NOT part of this freeze (intentionally left): restore/snapshot
 *    main_store reads in services/multiStorePersistence.ts (the
 *    frozen backup is the restore source by design), the attendance
 *    cleanup service (the owner's ordered record deletion is a
 *    separate step, owner Firestore access), mainStorePayload.ts /
 *    mainStoreWrite.ts (separate small job).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const exists = (rel: string) => fs.existsSync(path.join(__dirname, '..', rel));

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

const appSrc = () => readSource('context/AppContext.tsx');

console.log('--- Precondition: every main_store field has a split collection (Jobs 1–15) ---');

// MainStoreSlices (services/mainStorePayload.ts) is the frozen doc's
// field list. Each field must map to a collection feed that
// startMainStoreFeed starts; any field without one BLOCKS the freeze.
const FIELD_TO_FEED: Record<string, string> = {
  notices: 'startNoticesFeed',
  classRoutines: 'startScheduleFeeds',
  syllabusItems: 'startScheduleFeeds',
  calendarEvents: 'startScheduleFeeds',
  classes: 'startClassesFeeds',
  sections: 'startClassesFeeds',
  academicYears: 'startClassesFeeds',
  subjects: 'startAcademicFeeds',
  exams: 'startAcademicFeeds',
  examSubjectAssignments: 'startAcademicFeeds',
  classSubjectAssignments: 'startAcademicFeeds',
  teacherSubjectAssignments: 'startAcademicFeeds',
  classTeacherAssignments: 'startAcademicFeeds',
  feeTypes: 'startFeesFeeds',
  feeStructures: 'startFeesFeeds',
  remarks: 'startRemarksFeed',
  promotionHistory: 'startPromotionHistoryFeed',
  staffLeaves: 'startLeavesFeed',
  dailyStudentAttendance: 'startAttendanceFeeds',
  dailyStaffAttendance: 'startAttendanceFeeds',
  transactions: 'startTransactionsFeed',
  marks: 'startMarksFeed',
  students: 'startStudentsFeed',
  trashBin: 'startTrashFeed',
  schoolProfile: 'startSettingsFeed',
  markEntryEnabled: 'startSettingsFeed',
  teachers: 'startStaffFeed',
  users: 'startStaffFeed',
};

check('MainStoreSlices lists exactly the 28 fields, all mapped to a split collection', () => {
  const src = readSource('services/mainStorePayload.ts');
  const start = src.indexOf('export interface MainStoreSlices');
  assert.ok(start > -1, 'MainStoreSlices must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  const fields = [...body.matchAll(/^\s*(\w+): any;/gm)].map((m) => m[1]);
  assert.strictEqual(fields.length, 28, `MainStoreSlices must list 28 fields, found ${fields.length}: ${fields.join(', ')}`);
  for (const f of fields) {
    assert.ok(FIELD_TO_FEED[f], `field ${f} has NO split collection mapped — freeze is BLOCKED for this field`);
  }
  for (const f of Object.keys(FIELD_TO_FEED)) {
    assert.ok(fields.includes(f), `mapping lists ${f} but MainStoreSlices does not — mapping is stale`);
  }
});

check('every mapped feed exists and is started by startMainStoreFeed', () => {
  const src = appSrc();
  const feeds = [...new Set(Object.values(FIELD_TO_FEED))];
  assert.strictEqual(feeds.length, 15, `must be exactly 15 collection feeds, found ${feeds.length}`);
  for (const feed of feeds) {
    assert.ok(src.includes(`const ${feed}`), `feed ${feed} must exist`);
  }
  const start = src.indexOf('const startMainStoreFeed');
  assert.ok(start > -1, 'startMainStoreFeed must exist');
  const end = src.indexOf('const startPublicFeed', start);
  const body = src.slice(start, end > -1 ? end : start + 8000);
  for (const feed of feeds) {
    assert.ok(body.includes(`${feed}()`), `startMainStoreFeed must still start ${feed}`);
  }
});

console.log('--- The four main_store reads are gone ---');

check('startMainStoreFeed no longer reads main_store', () => {
  const src = appSrc();
  const start = src.indexOf('const startMainStoreFeed');
  const end = src.indexOf('const startPublicFeed', start);
  const body = src.slice(start, end > -1 ? end : start + 8000);
  assert.ok(!body.includes("doc(db, 'institution', 'main_store')"), 'startMainStoreFeed must not reference the main_store doc at all');
  assert.ok(!body.includes('hasLoadedMainStoreRef'), 'startMainStoreFeed must not set the old main_store-hydrated flag');
  assert.ok(!body.includes('setCloudHydrated(true)'), 'startMainStoreFeed must not set hydrated from main_store (applyRemoteData owns that now)');
});

check('forcePullFromCloud no longer reads main_store', () => {
  const src = appSrc();
  const start = src.indexOf('const forcePullFromCloud');
  assert.ok(start > -1, 'forcePullFromCloud must exist');
  const end = src.indexOf('// Mode switching', start);
  const body = src.slice(start, end > -1 ? end : start + 2000);
  assert.ok(!body.includes("doc(db, 'institution', 'main_store')"), 'forcePullFromCloud must not read main_store');
  assert.ok(!body.includes('hasLoadedMainStoreRef'), 'forcePullFromCloud must not set the old main_store-hydrated flag');
  assert.ok(body.includes('hasLoadedRemoteRef.current = true'), 'forcePull must still mark remote as loaded (the feeds deliver the data)');
  assert.ok(body.includes("setCloudStatus('connected')"), 'forcePull must still report connected');
});

check('rebuildPublicPortalFromCloud no longer reads main_store', () => {
  const src = appSrc();
  const start = src.indexOf('const rebuildPublicPortalFromCloud');
  assert.ok(start > -1, 'rebuildPublicPortalFromCloud must exist');
  const end = src.indexOf('const forcePullFromCloud', start);
  const body = src.slice(start, end > -1 ? end : start + 12000);
  assert.ok(!body.includes("doc(db, 'institution', 'main_store')"), 'portal rebuild must not read main_store');
  assert.ok(!body.includes('mainMarkIds'), 'portal rebuild must not compare marks against main_store ids anymore');
  assert.ok(body.includes('buildPublicPortalData'), 'portal rebuild must still build the portal doc the same way');
  assert.ok(body.includes("getDoc(doc(db, 'institution', 'public_portal'))"), 'portal rebuild must fall back to the current public_portal doc (last good build) on a collection read failure');
});

check('portal rebuild reads every portal field from its collection', () => {
  const src = appSrc();
  const start = src.indexOf('const rebuildPublicPortalFromCloud');
  const end = src.indexOf('const forcePullFromCloud', start);
  const body = src.slice(start, end > -1 ? end : start + 12000);
  for (const reader of [
    'readNoticesFromCollection',
    "readAcademicFieldFromCollection('subjects')",
    "readAcademicFieldFromCollection('exams')",
    "readAcademicFieldFromCollection('examSubjectAssignments')",
    "readClassesFieldFromCollection('classes')",
    'readRemarksFromCollection',
    'readMarksFromCollection',
    'readStudentsFromCollection',
    'readSettingsFromCollection',
  ]) {
    assert.ok(body.includes(reader), `portal rebuild must read ${reader}`);
  }
  assert.ok(!body.includes('if (colNotices.length > 0)'), 'an empty notices collection is now the truth, not "backfill not run yet"');
  assert.ok(!body.includes('if (colStudents.length > 0)'), 'an empty students collection is now the truth, not "backfill not run yet"');
});

check('testConnection reads settings/main instead of main_store', () => {
  const src = readSource('services/firebase.ts');
  const start = src.indexOf('export async function testConnection');
  assert.ok(start > -1, 'testConnection must exist');
  const body = src.slice(start, src.indexOf('\n}', start) + 2);
  assert.ok(!body.includes("'main_store'"), 'testConnection must not read main_store');
  assert.ok(body.includes("doc(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'settings', 'main')"), 'testConnection must probe the real settings doc (institutions/{id}/settings/main — the plan shorthand "settings/main" is NOT a top-level path; rules deny it)');
  assert.ok(body.includes('CANONICAL_PRIMARY_INSTITUTION_ID'), 'testConnection must build the path from the constant, never hardcode the institution id');
});

console.log('--- Settled signal rewired (not deleted) ---');

const SETTLED_FLAGS = [
  'hasLoadedScheduleCollectionsRef',
  'hasLoadedAcademicCollectionsRef',
  'hasLoadedStudentsCollectionRef',
  'hasLoadedClassesCollectionsRef',
  'hasLoadedFeesCollectionsRef',
  'hasLoadedRemarksCollectionRef',
  'hasLoadedPromotionHistoryCollectionRef',
  'hasLoadedLeavesCollectionRef',
  'hasLoadedTransactionsCollectionRef',
  'hasLoadedMarksCollectionRef',
  'hasLoadedTrashCollectionRef',
  'hasLoadedSettingsCollectionRef',
  'hasLoadedAttendanceCollectionsRef',
  'hasLoadedStaffCollectionRef',
];

check('allCollectionsSettled() exists and covers the same 14 flags the auto-sync effect gates on', () => {
  const src = appSrc();
  const start = src.indexOf('const allCollectionsSettled');
  assert.ok(start > -1, 'allCollectionsSettled must exist');
  const body = src.slice(start, src.indexOf('\n  };', start) + 5);
  for (const flag of SETTLED_FLAGS) {
    assert.ok(body.includes(`${flag}.current`), `allCollectionsSettled must check ${flag}`);
  }
});

check('applyRemoteData sets cloudHydrated once all collections settle (main sessions only)', () => {
  const src = appSrc();
  const start = src.indexOf('const applyRemoteData');
  assert.ok(start > -1, 'applyRemoteData must exist');
  const body = src.slice(start, start + 30000);
  assert.ok(body.includes('allCollectionsSettled()'), 'applyRemoteData must consult allCollectionsSettled');
  assert.ok(body.includes('setCloudHydrated(true)'), 'applyRemoteData must set cloudHydrated when all collections settle');
  assert.ok(body.includes("feedKindRef.current !== 'public'"), 'public sessions must never set cloudHydrated from portal data');
});

check('the old main_store-hydrated ref is gone entirely', () => {
  const src = appSrc();
  assert.ok(!src.includes('hasLoadedMainStoreRef'), 'no code may read or set hasLoadedMainStoreRef anymore (auto-sync guard, fire-time re-validation, forcePush, gate (C), takeovers, feed — all rewired)');
});

check('forcePush refuses only until the collections settle', () => {
  const src = appSrc();
  const start = src.indexOf('const forcePushToCloud');
  assert.ok(start > -1, 'forcePushToCloud must exist');
  const body = src.slice(start, start + 1500);
  assert.ok(body.includes('if (!allCollectionsSettled())'), 'forcePush must refuse before the collections settle (same clobber-guard role as before)');
  assert.ok(body.includes('মূল ডাটা এখনও লোড হয়নি'), 'forcePush must keep the same refusal message');
});

check('gate (C) verdict waits on the staff collections, not main_store', () => {
  const src = appSrc();
  const at = src.indexOf('// Deliberately UNGUARDED by uid');
  assert.ok(at > -1, 'gate (C) verdict effect must exist');
  const body = src.slice(at, at + 6000);
  assert.ok(body.includes('if (!hasLoadedStaffCollectionRef.current) return;'), 'the verdict must wait for the staff collections (users/teachers live there now)');
  assert.ok(body.includes('ACCOUNT_LOGIN_DENIED'), 'the verdict must still deny unbacked accounts the same way');
});

console.log('--- Frozen copy kept, never deleted ---');

check('main_store is never deleted and the payload/write helpers still exist', () => {
  const app = appSrc();
  const cc = readSource('services/cloudConfirm.ts');
  const fb = readSource('services/firebase.ts');
  assert.ok(!app.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'AppContext must never delete main_store');
  assert.ok(!cc.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'cloudConfirm must never delete main_store');
  assert.ok(!fb.includes("deleteDoc(doc(db, 'institution', 'main_store')"), 'firebase.ts must never delete main_store');
  assert.ok(exists('services/mainStorePayload.ts'), 'mainStorePayload.ts must NOT be deleted (separate small job)');
  assert.ok(exists('services/mainStoreWrite.ts'), 'mainStoreWrite.ts must NOT be deleted (separate small job)');
});

check('delete + restore writers still prune/union main_store (frozen copy can never resurrect a delete)', () => {
  const src = readSource('services/cloudConfirm.ts');
  const delStart = src.indexOf('export async function writeDeleteFieldsToCloud');
  assert.ok(delStart > -1, 'writeDeleteFieldsToCloud must exist');
  const delBody = src.slice(delStart, src.indexOf('\n}', delStart) + 2);
  assert.ok(delBody.includes("doc(db, 'institution', 'main_store')"), 'delete writer must still prune main_store');
  const resStart = src.indexOf('export async function writeTrashOpToCloud');
  assert.ok(resStart > -1, 'writeTrashOpToCloud must exist');
  const resBody = src.slice(resStart, src.indexOf('\n}', resStart) + 2);
  assert.ok(resBody.includes("doc(db, 'institution', 'main_store')"), 'restore writer must still union main_store');
});

console.log('--- The ONE remaining main_store read is the login-gate fallback ---');

check('AppContext reads main_store exactly once: the login-gate (A) fallback', () => {
  const src = appSrc();
  const hits = src.match(/doc\(db, 'institution', 'main_store'\)/g) || [];
  assert.strictEqual(hits.length, 1, `AppContext must read main_store exactly once (the gate fallback), found ${hits.length}`);
  const at = src.indexOf('const signInWithEmail');
  assert.ok(at > -1, 'signInWithEmail must exist');
  const body = src.slice(at, at + 12000);
  assert.ok(body.includes('if (cloudTeachers.length === 0 && cloudUsers.length === 0)'), 'the one remaining read must be the gate fallback (both collections empty)');
  assert.ok(body.includes("const snap = await getDoc(doc(db, 'institution', 'main_store'))"), 'the gate fallback must still read main_store');
});

console.log('--- npm script ---');

check('package.json exposes the verify script', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts['test:job16-freeze-main-store'], 'tsx scripts/verify-job16-freeze-main-store.ts', 'npm run test:job16-freeze-main-store must run this script');
});

console.log(`\n--- ${passed} passed, ${failed} failed ---`);
if (failed > 0) {
  console.error('FAIL: Job 16 freeze self-check has failing checks.');
  process.exitCode = 1;
} else {
  console.log('--- ALL CHECKS PASSED ---');
}
