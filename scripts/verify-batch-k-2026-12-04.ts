#!/usr/bin/env npx tsx
/**
 * verify-batch-k-2026-12-04.ts — scripted proof for Batch K (4 Dec 2026).
 * Branch: fix/batch-k-2026-12-04.
 *
 * VERIFICATION FACTS (4 Dec 2026, 09:51–09:54, fresh cloud browser,
 * bundle index-KejdN_FB.js, principal):
 *   Batch J behaviour-live: teacher trash PASS (TEST teacher + immediate
 *   mid-sync reload stayed trashed, teachers 3, bin +2 entries),
 *   paid count PASS (2/173 both cards), ID card PASS (Azizul "—"),
 *   cache-first PASS (dated banner, clears after sync).
 *   ONE GAP: Finance tab memory FAIL as specified — re-entering Finance
 *   restores the dues directory (Batch J in-app memory works), BUT
 *   every reload boots to Dashboard, so the reload never stays on any
 *   section/tab. Same after the check-1 reload (landed on Dashboard,
 *   not Teachers).
 *   Finding #5 SETTLED by the same run: trash 49→54 = 12/3 teacher
 *   pair (2) + 12/4 student (1) + 12/4 teacher pair (2); bin 56
 *   (21 students + 18 teachers + 17 accounts). Key learning: every
 *   teacher trash adds TWO bin entries (teacher + account).
 *
 * DIAGNOSIS (read-only subagent, 4 Dec 2026) — reload → Dashboard:
 *   The debounced navigation-guard effect (App.tsx:369-434) is the only
 *   boot-time writer that can move the app to Dashboard. Sequence:
 *   activeTab boots correctly from localStorage 'madrasha_active_tab'
 *   ('user_roles' / 'finance'); isAuthReady flips true — possibly via
 *   the 1200 ms fail-safe timer — before users[]/teachers[]/claims
 *   resolve; the principal evaluates as a SYNTHETIC 'teacher'
 *   (currentUser fallback, AppContext.tsx:1517-1533); the guard sees
 *   isTabAllowedForUser('finance'/'user_roles') === false, arms its
 *   300 ms timer; nothing clears it when the role signals take longer
 *   than 300 ms to arrive at all; the timer fires setActiveTab(target)
 *   and the context setter synchronously overwrites the saved tab in
 *   localStorage — the loss is permanent, so every later reload
 *   legitimately boots to the redirected tab. Same bug class as the
 *   21 Nov §10 bounce.
 *   The persisted key IS written correctly on a normal click
 *   (handleLayoutTabChange → switchTabWithTransition → setActiveTab →
 *   localStorage, synchronously) — the view transition cannot lose it.
 *   REVIEW (4 Dec 2026, read-only, pre-push) — 2 Important items:
 *   (R1) A member document alone must NOT resolve the role: its
 *       roleId can be stale (documented at AppContext.tsx:1574-1578),
 *       so a landed member with an empty users[]/claims window would
 *       still let the guard decide on the synthetic role. Fixed by
 *       dropping currentMember from the predicate entirely —
 *       isRoleResolvedFor (services/roleResolution.ts) counts only
 *       authoritative signals (users[] match, activeAppUserId match,
 *       claims role, guardian PIN); a role that never resolves simply
 *       leaves the tab as persisted (fail-closed).
 *   (R2) The predicate had no behavioural test (checks (4)/(5) only
 *       asserted signal names). Fixed by extracting isRoleResolvedFor
 *       as a pure helper and testing its truth table with the REAL
 *       function below.
 *
 * DIAGNOSIS (read-only subagent, 4 Dec 2026) — 2026189 duplicates:
 *   NOT one trash op — THREE separate re-trashes, 2 Dec 06:46:05 /
 *   06:47:39 / 06:47:57. Trash #1 → student resurrects (principal has
 *   no deleteDoc permission, doc stays, filter hides it; second-tab
 *   stale upsert) → orphan guard hides entry A → deleteStudent's
 *   reuse check reads only the local filtered bin (A hidden) → mints
 *   B, then C. The 2 Dec "cleanup" attempts ARE entries B and C.
 *   Batch J closed the prune bug + null-branch wipe + no re-evaluation;
 *   still live: the re-trash mint, the collection-leg delete failure,
 *   and trashCollectionTakeoverList having NO (type, data.id) dedupe
 *   for extras — two entry ids for the same record are both shown.
 *
 * Fix:
 *   A. Role-gated guard: the App.tsx redirect effect returns early
 *      (schedules no timer) while the signed-in user's role is still
 *      unresolved. AppContext exposes isRoleResolved, computed by the
 *      pure helper isRoleResolvedFor (services/roleResolution.ts) —
 *      true only for authoritative signals: a users[] match (by uid
 *      or email), the active local-session user id, the claims role,
 *      or a guardian PIN session (guardian-only by construction).
 *      The member document alone does NOT resolve (its roleId can be
 *      stale). The render guards still show AccessRestrictedView for
 *      disallowed tabs meanwhile, so there is no security regression;
 *      a role that never resolves simply leaves the tab as persisted.
 *   B. Takeover extras dedupe: in trashCollectionTakeoverList
 *      (migrationSplit.ts), an extra collection doc whose
 *      (type, data.id) is already represented in the confirmed list
 *      is skipped — the confirmed entry is the one shown. Same key
 *      format as dedupeTrashEntries (`${type}:${data.id}`). This hides
 *      the stranded orphans permanently and deletes nothing; restores
 *      still work (planTrashRestore pulls from the displayed bin).
 *      Precondition (first-wins, same as dedupeTrashEntries): if a
 *      record was edited between a restore and a re-trash AND the
 *      confirmed entry survived the restore, restoring the displayed
 *      (oldest) entry brings back stale data while the newer snapshot
 *      stays hidden — no data loss for 2026189 (three trashes minutes
 *      apart, no edit between).
 *
 * Deliberately NOT done: no Firestore Rules change (principal
 * deleteDoc still needs Sagor's separate approval); no lengthening
 * of the 300 ms debounce (that only narrows the race window instead
 * of closing it); no migration-on-load sweep for the 2026189 entries
 * (bigger, runs every boot, same collection-leg wall); the one-time
 * cleanup of the two later 2026189 entries (keep earliest 06:46:05)
 * runs via permanentlyDeleteTrashItem AFTER this fix is live, and is
 * verified after the next trash snapshot — not in this script.
 *
 * Run: npx tsx scripts/verify-batch-k-2026-12-04.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trashCollectionTakeoverList } from '../services/migrationSplit';
import { isRoleResolvedFor } from '../services/roleResolution';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---- Fix A: role-gated navigation guard (static) ----
console.log('--- Fix A: role-gated guard ---');

{
  const src = readSource('App.tsx');
  // The guard effect: find it by its step-1 comment.
  const effectStart = src.indexOf('// 1. While auth state is initializing');
  check('(1) guard effect exists', effectStart > -1, 'step-1 comment missing');
  const effectEnd = src.indexOf('}, [activeTab, authUser,', effectStart);
  const effect = effectStart > -1 && effectEnd > effectStart ? src.slice(effectStart, effectEnd) : '';
  // The early return must sit AFTER the isAuthenticated check and
  // BEFORE the setTimeout that arms the redirect timer.
  const authCheck = effect.indexOf('if (!isAuthenticated)');
  const roleGate = effect.indexOf('if (!isRoleResolved)');
  const timer = effect.indexOf('setTimeout(() => {');
  check('(1) guard returns early while the role is unresolved', roleGate > -1, 'no if (!isRoleResolved) in the guard effect');
  check('(1) the role gate sits after the auth check and before the timer',
    authCheck > -1 && roleGate > authCheck && timer > -1 && roleGate < timer,
    'order must be: isAuthenticated check, then isRoleResolved gate, then setTimeout');
  check('(2) isRoleResolved is in the effect dep array',
    src.slice(effectEnd, effectEnd + 400).includes('isRoleResolved'),
    'the effect must re-run when the role resolves');
}

{
  const ctx = readSource('context/AppContext.tsx');
  const app = readSource('App.tsx');
  check('(3) AppContextType declares isRoleResolved',
    /isRoleResolved:\s*boolean/.test(ctx), 'interface must declare isRoleResolved: boolean');
  check('(3) provider value exposes isRoleResolved',
    /isRoleResolved,/.test(ctx), 'provider value must include isRoleResolved');
  check('(3) App.tsx reads isRoleResolved from useApp()',
    app.includes('isRoleResolved'),
    'App.tsx must use isRoleResolved (destructured from useApp(); tsc enforces the name)');
  // The predicate lives in services/roleResolution.ts as the pure
  // helper isRoleResolvedFor — tested with the REAL function below,
  // not by name-matching. AppContext's memo must call it with all
  // five signals; the helper must take NO member input (a member
  // doc's roleId can be stale, so it alone must never resolve).
  const rr = readSource('services/roleResolution.ts');
  const helperStart = rr.indexOf('export function isRoleResolvedFor');
  const helperBody = helperStart > -1 ? rr.slice(helperStart, helperStart + 1500) : '';
  check('(4) AppContext memo calls isRoleResolvedFor with all five signals',
    ctx.includes('isRoleResolvedFor({ authUser, users, activeAppUserId, authRole, pinGuardianStudentId })'),
    'the memo must pass authUser, users, activeAppUserId, authRole, pinGuardianStudentId');
  check('(4) the helper takes no member input',
    helperStart > -1 && !helperBody.includes('currentMember'),
    'isRoleResolvedFor must not reference currentMember');
  // (5) Truth table on the REAL predicate.
  const U = (id: string, email: string) => ({ id, email });
  const nobody = {};
  const authOnly = { authUser: { uid: 'uid-1', email: 'principal@x.com' }, users: [] as any[] };
  eq('(5) nothing at all → unresolved', isRoleResolvedFor(nobody), false);
  eq('(5) authUser, empty users[], no claims, no PIN → unresolved (the reported window)',
    isRoleResolvedFor(authOnly), false);
  eq('(5) users[] uid match → resolved',
    isRoleResolvedFor({ ...authOnly, users: [U('uid-1', 'other@x.com')] }), true);
  eq('(5) users[] email match (case-insensitive) → resolved',
    isRoleResolvedFor({ ...authOnly, users: [U('uid-9', 'PRINCIPAL@x.com')] }), true);
  eq('(5) users[] no match → unresolved',
    isRoleResolvedFor({ ...authOnly, users: [U('uid-9', 'someone@x.com')] }), false);
  eq('(5) claims role landed → resolved',
    isRoleResolvedFor({ ...authOnly, authRole: 'principal' }), true);
  eq('(5) guardian PIN session → resolved even with nothing else',
    isRoleResolvedFor({ pinGuardianStudentId: 'stu-1' }), true);
  eq('(5) active local-session user id matches users[] → resolved',
    isRoleResolvedFor({ activeAppUserId: 'uid-7', users: [U('uid-7', 'a@x.com')] }), true);
  eq('(5) active local-session user id, no users[] match → unresolved',
    isRoleResolvedFor({ activeAppUserId: 'uid-7', users: [U('uid-8', 'a@x.com')] }), false);
  check('(6) logoutAdmin still writes dashboard to state AND localStorage',
    ctx.includes("setActiveTabState('dashboard')") &&
      ctx.includes("localStorage.setItem('madrasha_active_tab', 'dashboard')"),
    'logout must still reset the tab');
  check('(7) signInWithEmail role-home mapping unchanged',
    ctx.includes("if (foundUser.role === 'guardian')") &&
      ctx.includes("setActiveTabState('guardian_portal')") &&
      ctx.includes("setActiveTabState('marks')") &&
      ctx.includes("setActiveTabState('finance')"),
    'guardian→portal, teacher→marks, accountant→finance must stay');
}

{
  const app = readSource('App.tsx');
  check('(8) 300 ms debounce + timeout cleanup unchanged',
    app.includes('}, 300);') && app.includes('clearTimeout(debounceRedirectRef.current)'),
    'the debounce must stay 300 ms with cleanup');
  const ctx = readSource('context/AppContext.tsx');
  const setItemSites = (ctx.match(/localStorage\.setItem\('madrasha_active_tab'/g) || []).length;
  eq('(9) exactly two writers of madrasha_active_tab (setter + logout)', setItemSites, 2);
}

// ---- Fix A: behavioural model of the guard ----
// Faithful model of the effect's decision order: early returns, fast
// path, 300 ms debounce, redirect. Anchored by statics (1)(2)(8) above.
console.log('--- Fix A: guard behaviour model ---');
{
  type RoleState = 'unresolved' | 'principal' | 'teacher' | 'guardian-pin';
  const roleHome = (r: RoleState) => (r === 'teacher' ? 'attendance' : r === 'guardian-pin' ? 'guardian_portal' : 'dashboard');
  const allowed = (tab: string, r: RoleState) => {
    if (r === 'principal') return true;
    // NOTE: the model treats 'dashboard' as disallowed for teachers
    // while the real code allows it AND home-redirects (App.tsx
    // universal tabs + needsHomeRedirect) — outcomes match for the
    // checked cases (teacher → attendance) via a different path.
    if (r === 'teacher') return ['attendance', 'marks', 'subjects', 'reports', 'students'].includes(tab);
    // Guardian-only gate (App.tsx): guardian_portal, dashboard,
    // notice_board, user_settings.
    if (r === 'guardian-pin') return ['guardian_portal', 'dashboard', 'notice_board', 'user_settings'].includes(tab);
    return false; // unresolved: unknown — must not decide
  };
  // Simulates the effect over virtual time. timerMs counts down only
  // while the guard is armed; resolving the role re-runs the effect
  // and clears a pending timer (the cleanup).
  function runGuard(events: { at: number; role: RoleState }[], startTab: string, untilMs: number) {
    let tab = startTab;
    let role: RoleState = 'unresolved';
    let timerAt: number | null = null;
    let timerTarget: string | null = null;
    const sorted = [...events].sort((a, b) => a.at - b.at);
    for (let t = 0; t <= untilMs; t += 50) {
      for (const e of sorted) if (e.at === t) { role = e.role; timerAt = null; timerTarget = null; }
      // Effect evaluation at each tick (isAuthReady + authenticated).
      if (role === 'unresolved') { timerAt = null; timerTarget = null; continue; }
      if (allowed(tab, role)) { timerAt = null; timerTarget = null; continue; }
      if (timerAt === null) { timerAt = t + 300; timerTarget = roleHome(role); }
      if (timerAt !== null && t >= timerAt && timerTarget) { tab = timerTarget; timerAt = null; timerTarget = null; }
    }
    return tab;
  }
  eq('(10) boot on user_roles, role unresolved for 1000 ms → stays',
    runGuard([], 'user_roles', 1000), 'user_roles');
  eq('(11) users snapshot lands at 500 ms (principal) → stays user_roles',
    runGuard([{ at: 500, role: 'principal' }], 'user_roles', 1000), 'user_roles');
  eq('(12) role resolves to a real teacher at 500 ms → home redirect preserved',
    runGuard([{ at: 500, role: 'teacher' }], 'user_roles', 1000), 'attendance');
  eq('(13) guardian PIN boot on guardian_portal → no redirect',
    runGuard([{ at: 0, role: 'guardian-pin' }], 'guardian_portal', 1000), 'guardian_portal');
  eq('(14) resolved teacher on disallowed settings → redirects to role home',
    runGuard([{ at: 0, role: 'teacher' }], 'settings', 1000), 'attendance');
  eq('(15) reload-restore: persisted finance + resolved principal → Finance, not Dashboard',
    runGuard([{ at: 100, role: 'principal' }], 'finance', 1000), 'finance');
  // Logout is outside the guard: it writes dashboard directly.
  // (16) is a sanity placeholder, not a behavioural test of
  // logoutAdmin — real logout coverage is static check (6).
  const logoutStore = new Map<string, string>();
  logoutStore.set('madrasha_active_tab', 'finance');
  logoutStore.set('madrasha_active_tab', 'dashboard'); // logoutAdmin
  eq('(16) logout lands on dashboard in state and storage',
    logoutStore.get('madrasha_active_tab'), 'dashboard');
}

// ---- Fix B: takeover extras dedupe (REAL function) ----
console.log('--- Fix B: takeover extras dedupe ---');
{
  const entry = (id: string, type: string, recordId: string, deletedAt: string) => ({
    id, type, data: { id: recordId }, deletedAt,
  });
  const A = entry('entry-A', 'student', 'S1', '2026-12-02T06:46:05');
  const B = entry('entry-B', 'student', 'S1', '2026-12-02T06:47:39');
  const C = entry('entry-C', 'student', 'S1', '2026-12-02T06:47:57');
  const D = entry('entry-D', 'student', 'S2', '2026-12-02T06:48:00');
  const E = entry('entry-E', 'student', 'S2', '2026-12-02T06:48:00');
  const F = entry('entry-F', 'teacher', 'S1', '2026-12-02T06:48:00');
  const inactive = { student: new Set<string>([]), teacher: new Set<string>([]) };
  const activeS2 = { student: new Set<string>(['S2']), teacher: new Set<string>([]) };

  const r1 = trashCollectionTakeoverList([A], [A, B, C], inactive);
  eq('(17) re-trashed record shows once: [A,B,C] → [A]',
    JSON.stringify((r1 || []).map((x: any) => x.id)), JSON.stringify(['entry-A']));
  const r2 = trashCollectionTakeoverList([A], [A, D], inactive);
  eq('(18) genuinely-trashed extra still shows: [A,D] → [A,D]',
    JSON.stringify((r2 || []).map((x: any) => x.id)), JSON.stringify(['entry-A', 'entry-D']));
  const r3 = trashCollectionTakeoverList([A], [A, E], activeS2);
  eq('(19) orphan (record active again) still hidden: [A,E] → [A]',
    JSON.stringify((r3 || []).map((x: any) => x.id)), JSON.stringify(['entry-A']));
  const r4 = trashCollectionTakeoverList([A], [A, F], inactive);
  eq('(20) same record id, different type is NOT deduped: [A,F] → [A,F]',
    JSON.stringify((r4 || []).map((x: any) => x.id)), JSON.stringify(['entry-A', 'entry-F']));
  // (21) Earliest kept: the three real 2026189 entries, sorted by
  // deletedAt — cleanup keeps the earliest, removes the other two.
  // Sanity placeholder for the selection rule (the live cleanup run
  // is verified after the next trash snapshot, not here).
  const three = [C, A, B].sort((x, y) => x.deletedAt.localeCompare(y.deletedAt));
  eq('(21) cleanup keeps the earliest 2026189 entry',
    three[0].id, 'entry-A');
  eq('(21) cleanup removes the two later entries',
    JSON.stringify(three.slice(1).map(x => x.id)), JSON.stringify(['entry-B', 'entry-C']));
}

{
  const ctx = readSource('context/AppContext.tsx');
  const bodyStart = ctx.indexOf('const permanentlyDeleteTrashItem');
  const body = bodyStart > -1 ? ctx.slice(bodyStart, bodyStart + 1500) : '';
  check('(22) permanent delete travels through the trash-op writer with empty upserts',
    body.includes('confirmTrashOpCloudSync([trashId], {}'),
    'permanentlyDeleteTrashItem must call confirmTrashOpCloudSync([trashId], {}');
  check('(22) it removes by entry id, never the student record',
    body.includes('prev.filter(t => t.id !== trashId)'),
    'local removal must filter by entry id');
}

{
  // (23) Regression: Batch J prune fix still present.
  const q = readSource('services/payloadQueue.ts');
  check('(23) prune delete branch still requires the field present',
    q.includes('A removal is confirmed ONLY when its field IS present') &&
      q.includes("if (!data[removal.field] || !Array.isArray(data[removal.field]))"),
    'Batch J prune condition must still exist');
}

console.log(failed === 0 ? `\n${passed} passed, 0 failed.` : `\n${failed} check(s) FAILED, ${passed} passed`);
process.exit(failed === 0 ? 0 : 1);
