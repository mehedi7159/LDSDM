#!/usr/bin/env npx tsx
/**
 * verify-cache-first-2026-12-04.ts — scripted proof for the cache-first
 * load fix (Branch: fix/cache-first-2026-12-04).
 *
 * 3 Dec 2026 evening (principal, voice call): the red "সার্ভার ডাটা
 * পাওয়া যাচ্ছে না" panel on EVERY reload — PC (WiFi, ~30 min of
 * retries, principal account) and phone alike; mobile data loads but
 * VERY slowly. Cloud browser loads full data twice. Diagnosis:
 * the ServerDataGate hides the local copy until ALL 14 collection
 * feeds settle; a stalled feed never settles, so the 30 s backstop
 * fires the red panel. Splitting the DB (live since 1 Dec, Job 16)
 * does not help — the app still waits for ALL server data before
 * showing anything.
 *
 * 4 Dec 2026 07:09 — principal said YES ("ha baniye deo") to
 * cache-first: show the saved local copy first (dashboard in 1-2 s),
 * replace with server data when it arrives. This reverses his 1 Nov
 * server-only rule — his yes covers it.
 *
 * Diagnosis (code-read; full note:
 *   files/LDSDM-cache-first-diagnosis-2026-12-04.md):
 *   - State ALREADY boots from localStorage (per-collection lazy
 *     initializers); the gate hides it, it isn't missing.
 *   - cloudHydrated is set ONLY inside applyRemoteData, gated on
 *     allCollectionsSettled() — a last flag settling via an error
 *     callback (no further snapshot) strands the gate on the
 *     spinner until the 30 s red panel.
 *   - confirmStudentsCloudSync has NO hydration gate and
 *     lastConfirmedRef starts empty, so a pre-hydration write diffs
 *     the WHOLE cached list and a stale full record can overwrite a
 *     newer cloud record for the same id (record-level merge never
 *     deletes server-only records; the degradation guard only
 *     catches public-shaped records — neither compares updatedAt).
 *   - cloudLastSynced is in-memory only; no cache timestamp exists.
 *
 * Fix:
 *   1. New dataSource state ('cache' | 'live' | 'empty', derived
 *      from the boot lists) + persisted ldsdm_cache_saved_at.
 *   2. ServerDataGate becomes non-blocking when cache exists:
 *      children, sync dot carries the state; red panel only when
 *      there is NO cache and the 30 s backstop fired.
 *   3. maybeSetHydrated(): one shared settled-check, called from
 *      applyRemoteData AND every mark*Settled — flips hydrated (and
 *      dataSource to 'live' only if a snapshot actually arrived).
 *   4. Queue-only while cached: every confirm*CloudSync skips its
 *      cloud write until hydration (delta already queued); the
 *      hydration retry replays it. Callers return { success: true }
 *      — the save landed locally + queued, the modal stays closed.
 *      confirmUpsertSuccess is NEVER called on this path (it would
 *      clear the queue unconfirmed).
 *   5. retryPendingCloudConfirms gates on hydration; a useEffect on
 *      cloudHydrated replays the queue once the feeds hydrate.
 *
 * Deliberately NOT done: no Firestore rules change, no auth/login
 * change, no public-portal change (cache-first is the signed-in
 * main feed only), no new storage format (the per-key localStorage
 * mirrors are the boot source), no placeholder rows when there is
 * no cache (today's spinner → red panel stays).
 *
 * What must NOT change: data never lost (queue-only, never drop);
 * deletes trash-first; auto-sync stays gated on settled flags;
 * preserveQueuedPayloads / pruneQueueAgainstRemoteData semantics;
 * the Batch F orphan guard and the 28 Nov delete tombstone.
 *
 * Checks:
 *   (1) Gate renders children when cache (sync dot, no banner)
 *       exists; red panel only when no cache AND timed out.
 *   (2) ldsdm_cache_saved_at written in applyRemoteData
 *       (non-public only) and read at boot.
 *   (3) dataSource flips to 'live' only in maybeSetHydrated,
 *       gated on allCollectionsSettled() (+ hasLoadedRemoteRef).
 *   (4) maybeSetHydrated is called from applyRemoteData and from
 *       EVERY mark*Settled function.
 *   (5) queueOnlyWhileCached / queueScalarOnlyWhileCached helpers
 *       exist with the diff → queue → return shape.
 *   (6) EVERY confirm*CloudSync function gates while cached.
 *   (7) retryPendingCloudConfirms gates on hydration (Bangla
 *       manual error); a useEffect on cloudHydrated replays it.
 *   (8) dataSource + cacheSavedAt are in the context type and
 *       the provider value.
 *   (9) package.json exposes test:cache-first-2026-12-04.
 *  (10) The retry fieldWriter map covers every field the confirms
 *       queue (so a queued edit always has a path to the cloud).
 *  (11) A queued pre-hydration edit survives an older snapshot
 *       (mergeQueuedIntoList).
 *  (12) Prune: a newer remote updatedAt prunes the queued entry;
 *       an older remote updatedAt keeps it queued.
 *  (13) Tombstone: a deleted record stays hidden after the swap;
 *       a queued delete beats an older queued upsert.
 *  (14) dataSource starts 'cache' iff students/marks/classes are
 *       non-empty at boot, else 'empty'.
 *  (15) With no snapshot and no saved copy, hydration is withheld
 *       so the 30 s backstop still raises the red panel (review
 *       fix, 4 Dec 2026: empty cache + all-feeds-error must not
 *       render a blank app).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

// In-memory localStorage stand-in (same as verify-reload-race-2026-12-02.ts).
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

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

const reset = () => store.clear();

function functionBody(src: string, marker: string): string {
  const start = src.indexOf(marker);
  assert.ok(start > -1, `${marker} must exist`);
  const end = src.indexOf('\n  };', start);
  assert.ok(end > start, `${marker} body must end`);
  return src.slice(start, end + 5);
}

const appContext = readSource('context/AppContext.tsx');
const gate = readSource('components/ui/ServerDataGate.tsx');
const packageJson = readSource('package.json');

console.log('--- (1) gate: cache opens, red panel only with no cache ---');

await check("(1) gate renders children when cache exists (no big banner), red panel only after the cache branch", () => {
  const cacheBranch = gate.indexOf("dataSource === 'cache'");
  assert.ok(cacheBranch > -1, "gate must branch on dataSource === 'cache'");
  const timedOutBranch = gate.indexOf('cloudHydrationTimedOut', cacheBranch);
  assert.ok(timedOutBranch > cacheBranch, 'the cache branch must come before the timed-out branch, or the red panel still hides cached data');
  const cacheBlock = gate.slice(cacheBranch, timedOutBranch);
  assert.ok(cacheBlock.includes('{children}'), 'the cache branch must render children');
  assert.ok(!cacheBlock.includes('সংরক্ষিত তথ্য দেখানো হচ্ছে'), 'no big saved-data banner (Sagor 17 Dec) — topbar sync dot instead');
  const dot = readSource('components/ui/SyncStatusDot.tsx');
  assert.ok(dot.includes('শেষ সিঙ্ক') && dot.includes('cacheSavedAt'), 'sync dot popover must show last-sync time from cacheSavedAt');
  // Review (4 Dec 2026): hydrated with no snapshot and no cache (every
  // feed errored on a fresh device) must NOT render empty children —
  // the live branch must require 'live', not merely 'not cache'.
  const liveBranch = gate.indexOf("dataSource === 'live'");
  assert.ok(liveBranch > -1 && liveBranch < cacheBranch, "the live branch must require dataSource === 'live' and come before the cache branch");
  assert.ok(!gate.includes("dataSource !== 'cache'"), "the gate must never render children on 'not cache' — an empty hydrated state would show a blank app");
});

console.log('--- (2) cache timestamp ---');

await check("(2) ldsdm_cache_saved_at is written in applyRemoteData (non-public) and read at boot", () => {
  const applyBody = functionBody(appContext, 'const applyRemoteData = ');
  assert.ok(applyBody.includes("localStorage.setItem('ldsdm_cache_saved_at'"), 'applyRemoteData must stamp the cache age');
  const stampAt = applyBody.indexOf("localStorage.setItem('ldsdm_cache_saved_at'");
  const publicGuard = applyBody.lastIndexOf("feedKindRef.current !== 'public'", stampAt);
  assert.ok(publicGuard > -1, 'the cache stamp must be guarded to the non-public feed (the portal subset must never pose as the full cache)');
  assert.ok(appContext.includes("localStorage.getItem('ldsdm_cache_saved_at'"), 'cacheSavedAt must be read from localStorage at boot');
});

console.log('--- (3)(4) shared settled-check ---');

await check("(3) dataSource flips to 'live' only in maybeSetHydrated, gated on allCollectionsSettled()", () => {
  const body = functionBody(appContext, 'const maybeSetHydrated = ');
  assert.ok(body.includes('allCollectionsSettled()'), 'maybeSetHydrated must gate on allCollectionsSettled()');
  assert.ok(body.includes("setDataSource('live')"), "maybeSetHydrated must flip dataSource to 'live'");
  // A manual force-pull sets hasLoadedRemoteRef with no snapshot, so
  // the live flip must key on a snapshot actually being applied.
  assert.ok(body.includes('snapshotArrivedRef'), 'the live flip must key on snapshotArrivedRef (set only when a snapshot is applied)');
  assert.ok(!body.includes('hasLoadedRemoteRef'), 'maybeSetHydrated must not use hasLoadedRemoteRef (a force-pull sets it with no snapshot)');
  assert.ok(body.includes('setCloudHydrated(true)'), 'maybeSetHydrated must set hydrated');
  const liveFlips = (appContext.match(/setDataSource\('live'\)/g) || []).length;
  assert.strictEqual(liveFlips, 1, `dataSource must flip to 'live' in exactly one place (found ${liveFlips})`);
});

await check('(4) maybeSetHydrated is called from applyRemoteData and EVERY mark*Settled function', () => {
  const applyBody = functionBody(appContext, 'const applyRemoteData = ');
  assert.ok(applyBody.includes('maybeSetHydrated()'), 'applyRemoteData must call maybeSetHydrated()');
  assert.ok(!applyBody.includes("if (feedKindRef.current !== 'public' && allCollectionsSettled()) setCloudHydrated(true);"), 'the old inline hydration check must be replaced by maybeSetHydrated()');
  // Mark functions live inside startMainStoreFeed (4-space indent),
  // so their bodies end with \n    }; — not the 2-space closer.
  const markBody = (name: string): string => {
    const marker = `    const ${name} = `;
    const start = appContext.indexOf(marker);
    assert.ok(start > -1, `${name} must exist`);
    const end = appContext.indexOf('\n    };', start);
    assert.ok(end > start, `${name} body must end`);
    return appContext.slice(start, end + 7);
  };
  const markNames = [...appContext.matchAll(/const (mark\w+FeedSettled)\s*=/g)].map((m) => m[1]);
  assert.ok(markNames.length >= 13, `expected at least 13 mark*Settled functions (found ${markNames.length}: ${markNames.join(', ')})`);
  const missing = markNames.filter((name) => !markBody(name).includes('maybeSetHydrated()'));
  assert.deepStrictEqual(missing, [], `every mark*Settled must call maybeSetHydrated() (missing: ${missing.join(', ')})`);
  // The settings flag has no mark function (set inline in the settings
  // feed's snapshot + error callbacks) — both sites must call it too.
  const settingsSites = [...appContext.matchAll(/hasLoadedSettingsCollectionRef\.current = true;\n\s*maybeSetHydrated\(\);/g)];
  assert.strictEqual(settingsSites.length, 2, `both settings flag sites must call maybeSetHydrated() (found ${settingsSites.length})`);
});

console.log('--- (5)(6) queue-only while cached ---');

await check('(5) queueOnlyWhileCached / queueScalarOnlyWhileCached helpers exist with the diff → queue → return shape', () => {
  const body = functionBody(appContext, 'const queueOnlyWhileCached = ');
  assert.ok(body.includes('cloudHydratedRef.current'), 'queueOnlyWhileCached must check the hydration ref');
  assert.ok(body.includes('diffRecords('), 'queueOnlyWhileCached must diff against lastConfirmedRef');
  assert.ok(body.includes('queuePendingPayload('), 'queueOnlyWhileCached must queue the delta');
  assert.ok(body.includes('return true'), 'queueOnlyWhileCached must return true when the write is deferred');
  assert.ok(body.includes('return false'), 'queueOnlyWhileCached must return false once hydrated');
  const scalarBody = functionBody(appContext, 'const queueScalarOnlyWhileCached = ');
  assert.ok(scalarBody.includes('hasScalar: true'), 'the scalar helper must queue with hasScalar');
});

await check('(6) EVERY confirm*CloudSync function gates while cached', () => {
  const names = [...appContext.matchAll(/const (confirm\w+CloudSync)\s*=/g)].map((m) => m[1]);
  assert.ok(names.length >= 20, `expected at least 20 confirm*CloudSync functions (found ${names.length})`);
  const missing = names.filter((name) => {
    const body = functionBody(appContext, `const ${name} = `);
    return !body.includes('queueOnlyWhileCached') && !body.includes('queueScalarOnlyWhileCached') && !body.includes('cloudHydratedRef');
  });
  assert.deepStrictEqual(missing, [], `every confirm must gate while cached (missing: ${missing.join(', ')})`);
  // And none of them may call confirmUpsertSuccess on the deferred path:
  // the early return must come before the success call.
  for (const name of names) {
    const body = functionBody(appContext, `const ${name} = `);
    const gateAt = Math.min(
      body.includes('queueOnlyWhileCached') ? body.indexOf('queueOnlyWhileCached') : Infinity,
      body.includes('queueScalarOnlyWhileCached') ? body.indexOf('queueScalarOnlyWhileCached') : Infinity,
      body.includes('cloudHydratedRef') ? body.indexOf('cloudHydratedRef') : Infinity,
    );
    const successAt = body.indexOf('confirmUpsertSuccess');
    const scalarSuccessAt = body.indexOf('confirmScalarSuccess');
    const firstSuccess = successAt === -1 ? scalarSuccessAt : scalarSuccessAt === -1 ? successAt : Math.min(successAt, scalarSuccessAt);
    if (firstSuccess > -1) assert.ok(gateAt < firstSuccess, `${name}: the cached gate must come before any confirmUpsertSuccess call`);
  }
});

console.log('--- (7) retry gates on hydration ---');

await check('(7) retryPendingCloudConfirms gates on hydration (Bangla manual error); a useEffect on cloudHydrated replays the queue', () => {
  const body = functionBody(appContext, 'const retryPendingCloudConfirms = ');
  assert.ok(body.includes('cloudHydratedRef'), 'retry must check the hydration ref before replaying stored payloads');
  assert.ok(body.includes('সার্ভার তথ্য'), 'a manual retry while cached must explain in Bangla, not a code like not_hydrated');
  const effectIdx = appContext.indexOf('}, [cloudHydrated]);', appContext.indexOf('retryPendingCloudConfirms();'));
  assert.ok(effectIdx > -1, 'a useEffect on cloudHydrated must replay the queue once the feeds hydrate');
  const effectStart = appContext.lastIndexOf('useEffect(() => {', effectIdx);
  const effectBody = appContext.slice(effectStart, effectIdx);
  assert.ok(effectBody.includes('retryPendingCloudConfirms()'), 'the cloudHydrated effect must call retryPendingCloudConfirms()');
});

console.log('--- (8)(9)(10) wiring ---');

await check('(8) dataSource + cacheSavedAt are in the context type and the provider value', () => {
  assert.ok(appContext.includes('dataSource:'), 'the context type must expose dataSource');
  assert.ok(appContext.includes('cacheSavedAt:'), 'the context type must expose cacheSavedAt');
  assert.ok(appContext.includes('dataSource,'), 'the provider value must include dataSource');
  assert.ok(appContext.includes('cacheSavedAt,'), 'the provider value must include cacheSavedAt');
});

await check('(9) package.json exposes test:cache-first-2026-12-04', () => {
  assert.ok(packageJson.includes('"test:cache-first-2026-12-04": "tsx scripts/verify-cache-first-2026-12-04.ts"'), 'package.json must expose the verify script');
});

await check('(10) the retry fieldWriter map covers every field the confirms queue', () => {
  const retryBody = functionBody(appContext, 'const retryPendingCloudConfirms = ');
  const writerStart = retryBody.indexOf('const fieldWriter');
  assert.ok(writerStart > -1, 'retry must have a fieldWriter map');
  const writerBlock = retryBody.slice(writerStart, retryBody.indexOf('};', writerStart));
  const needed = ['students', 'teachers', 'users', 'notices', 'classRoutines', 'syllabusItems', 'calendarEvents', 'staffLeaves', 'transactions', 'marks', 'exams', 'examSubjectAssignments', 'classSubjectAssignments', 'teacherSubjectAssignments', 'classTeacherAssignments', 'remarks', 'classes', 'academicYears', 'sections', 'feeStructures', 'feeTypes', 'promotionHistory', 'dailyStudentAttendance', 'dailyStaffAttendance'];
  const missing = needed.filter((f) => !writerBlock.includes(`${f}:`));
  assert.deepStrictEqual(missing, [], `fieldWriter must cover every queued field (missing: ${missing.join(', ')})`);
  assert.ok(retryBody.includes("item.field === 'schoolProfile'"), 'the retry scalar branch must handle schoolProfile');
});

console.log('--- (11)(12)(13) queue swap semantics (existing machinery, pinned) ---');

await check('(11) a queued pre-hydration edit survives an older snapshot', async () => {
  reset();
  assert.strictEqual(typeof payloadQueue.queuePendingPayload, 'function', 'queuePendingPayload must exist');
  assert.strictEqual(typeof payloadQueue.mergeQueuedIntoList, 'function', 'mergeQueuedIntoList must exist');
  const oldSnapshot = [{ id: 'st-1', name: 'পুরনো নাম', updatedAt: 1000 }];
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-1', name: 'নতুন নাম', updatedAt: 2000 }], updatedBy: 'test' });
  const merged = payloadQueue.mergeQueuedIntoList(oldSnapshot, 'students');
  assert.strictEqual(merged.length, 1, 'the merged list must keep exactly one record');
  assert.strictEqual(merged[0].name, 'নতুন নাম', 'the queued (newer) edit must survive the snapshot, not be wiped by it');
});

await check('(12) prune: a newer remote updatedAt prunes the queued entry; an older one keeps it queued', async () => {
  reset();
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-1', name: 'নতুন নাম', updatedAt: 2000 }], updatedBy: 'test' });
  const pruned = payloadQueue.pruneQueueAgainstRemoteData({ students: [{ id: 'st-1', name: 'সার্ভার নাম', updatedAt: 3000 }] });
  assert.ok(pruned, 'prune must report a change when the remote is newer');
  assert.strictEqual(payloadQueue.readPendingPayloads().length, 0, 'the queued entry must be gone once the cloud holds a newer version');
  reset();
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-1', name: 'নতুন নাম', updatedAt: 2000 }], updatedBy: 'test' });
  const kept = payloadQueue.pruneQueueAgainstRemoteData({ students: [{ id: 'st-1', name: 'পুরনো নাম', updatedAt: 1000 }] });
  assert.strictEqual(kept, false, 'prune must not drop the entry when the remote is older');
  assert.strictEqual(payloadQueue.readPendingPayloads().length, 1, 'the queued entry must stay queued when the remote is older');
});

await check('(13) tombstone: a deleted record stays hidden; a queued delete beats an older queued upsert', async () => {
  reset();
  assert.strictEqual(typeof payloadQueue.markRecordsDeleted, 'function', 'markRecordsDeleted must exist');
  // A tombstone blocks a QUEUED upsert from re-adding the record
  // (the base-list trash filter lives in applyRemoteData, not here).
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-1', name: 'ফিরে আসা?', updatedAt: 2000 }], updatedBy: 'test' });
  payloadQueue.markRecordsDeleted('students', ['st-1']);
  const merged = payloadQueue.mergeQueuedIntoList([], 'students');
  assert.strictEqual(merged.length, 0, 'a tombstoned record must not be re-added by a queued upsert');
  payloadQueue.unmarkRecordsDeleted('students', ['st-1']);
  reset();
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-2', name: 'ফিরে আসা?', updatedAt: 2000 }], updatedBy: 'test' });
  payloadQueue.queuePendingPayload({ op: 'delete', removals: [{ field: 'students', ids: ['st-2'] }], trashEntries: [{ id: 't-1' }], updatedBy: 'test' });
  const merged2 = payloadQueue.mergeQueuedIntoList([{ id: 'st-2', name: 'পুরনো', updatedAt: 1000 }], 'students');
  assert.strictEqual(merged2.length, 0, 'a queued delete must beat an older queued upsert for the same key');
  reset();
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-3', name: 'একবার', updatedAt: 2000 }], updatedBy: 'test' });
  payloadQueue.queuePendingPayload({ field: 'students', op: 'upsert', records: [{ id: 'st-3', name: 'দুবার', updatedAt: 3000 }], updatedBy: 'test' });
  const items = payloadQueue.readPendingPayloads();
  assert.strictEqual(items.length, 1, 'queueing the same record twice must merge, not duplicate');
  assert.strictEqual(items[0].records[0].name, 'দুবার', 'the newest queued version must win');
});

console.log('--- (14) dataSource derivation ---');

await check("(14) dataSource starts 'cache' iff students/marks/classes are non-empty at boot, else 'empty'", () => {
  const bootRef = appContext.indexOf('const bootHasCacheRef = useRef(');
  assert.ok(bootRef > -1, 'bootHasCacheRef must exist (single source of truth for the boot-cache test)');
  const bootBlock = appContext.slice(bootRef, bootRef + 200);
  assert.ok(bootBlock.includes('students.length > 0'), 'the cache test must look at students');
  assert.ok(bootBlock.includes('marks.length > 0'), 'the cache test must look at marks');
  assert.ok(bootBlock.includes('classes.length > 0'), 'the cache test must look at classes');
  const init = appContext.indexOf("useState<'cache' | 'live' | 'empty'>");
  assert.ok(init > -1, "dataSource must be a 'cache' | 'live' | 'empty' state");
  const initBlock = appContext.slice(init, init + 300);
  assert.ok(initBlock.includes('bootHasCacheRef.current'), 'the dataSource initializer must read bootHasCacheRef');
  assert.ok(initBlock.includes("'cache'"), "a non-empty boot list must start as 'cache'");
  assert.ok(initBlock.includes("'empty'"), "an empty boot must start as 'empty'");
});

console.log('--- (15) empty cache + all-error settle ---');

await check('(15) with no snapshot and no saved copy, hydration is withheld so the 30 s backstop still raises the red panel', () => {
  const body = functionBody(appContext, 'const maybeSetHydrated = ');
  assert.ok(body.includes('!snapshotArrivedRef.current && !bootHasCacheRef.current'), 'maybeSetHydrated must withhold hydration when no snapshot arrived and no cache exists');
  assert.ok(body.includes('snapshotArrivedRef.current = true') === false, 'maybeSetHydrated must not set snapshotArrivedRef (only applyRemoteData does)');
  const applyBody = functionBody(appContext, 'const applyRemoteData = ');
  assert.ok(applyBody.includes('snapshotArrivedRef.current = true'), 'applyRemoteData must set snapshotArrivedRef when a snapshot is applied');
});

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
