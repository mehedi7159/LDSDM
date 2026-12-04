#!/usr/bin/env npx tsx
/**
 * verify-batch-j-2026-12-04.ts — scripted proof for Batch J (4 Dec 2026
 * morning audit findings #1–#4). Branch: fix/batch-j-2026-12-04.
 *
 * AUDIT FACTS (4 Dec 2026, 07:23–07:38, bundle index-DhPDAz0-.js):
 *   (1) 🔴 Teacher trash resurrects on mid-sync reload — TEST teacher
 *       trashed + immediate reload while syncing → teacher back (4).
 *       First trash left NO bin entry at all. Second trash + wait held.
 *       Edit fix works; trash fix does not (for teachers).
 *   (2) 🟡 Finance tab memory not working — Fees > dues directory →
 *       reload → back to summary tab. Batch I fix not working live.
 *   (3) 🟡 Paid count differs by tab — summary 3/174, fee card 2/174.
 *       Real paid rows = 2 (Masfiya, Nurun Nahar). Summary still uses
 *       the old total−debtors residual, counting a TEST student (only
 *       current-month ৳700) as paid.
 *   (4) 🟡 ID card fallback half — Azizul expiry "December 2026" works,
 *       but the ID field is still blank, no "—". (Code already has the
 *       fallback in all 3 cards + live chunk ×3 — so the audit saw a
 *       stale chunk, or studentId is whitespace-only. The trim fix
 *       covers the whitespace case; the live chunk is already right.)
 *   (5) Trash 49→54 (+5), only 3 identifiable — the +2 is the first
 *       trash's pair, hidden by the orphan guard (diagnosis §5).
 *
 * DIAGNOSIS (files/LDSDM-audit-2026-12-04-four-problems-diagnosis.md):
 *   (1a) pruneQueueAgainstRemoteData delete branch
 *       (payloadQueue.ts:673-688): allRemovalsConfirmed starts TRUE and
 *       only flips FALSE when the field EXISTS and an id is still
 *       present — a snapshot WITHOUT the field (every single-field
 *       feed snapshot, e.g. the trash feed's {trashBin: ...}) drops
 *       the queued delete as "confirmed", before the boot retry can
 *       replay it. The upsert branch keeps the item when its field is
 *       absent — that is why edit held and trash did not.
 *   (1b) Trash-feed orphan guard (AppContext.tsx:4624,
 *       migrationSplit.ts:290): on a boot snapshot the takeover
 *       evaluates to null (confirmed empty = "not yet known"), and
 *       the else-branch re-applies the confirmed list — [] on boot —
 *       wiping the bin. No re-evaluation happens until the next
 *       trash-collection change.
 *   (2) FinanceManager ref effect forces initialTab on every App-tab
 *       switch (App.tsx:470/474/622 pass overview/reports/fee-settings
 *       for the SAME instance), and the write effect persists the
 *       forced value, wiping the user's saved tab.
 *   (3) Summary still uses calculateTotalDues' residual
 *       (studentDuesService.ts:504: total − debtors); the directory
 *       uses the profile-based count (StudentFeeCollection.tsx:438).
 *   (4) studentId || '—' misses a whitespace-only studentId.
 *
 * Fix:
 *   1. Prune delete branch: a removal is confirmed ONLY when its
 *      field IS present in the snapshot AND none of its ids remain.
 *      An absent field is no evidence — keep the item.
 *   2. Null-branch: an empty confirmed list means "not yet known",
 *      not "empty bin" — never wipe the bin on it (only re-apply
 *      when the confirmed list is non-empty).
 *   3. Re-evaluation: the takeover evaluation becomes one shared
 *      helper (applyTrashTakeover), called from the trash-feed
 *      callback AND after confirm/retry filter lastConfirmedRef, so
 *      hidden entries surface without waiting for the next snapshot.
 *   4. Finance tab: only the user's own clicks persist (handleTabChange
 *      + persist flag); a prop-driven change never persists; returning
 *      to 'overview' restores the user's saved tab; mount respects a
 *      non-'overview' initialTab (explicit navigation).
 *   5. Paid count: calculateTotalDues counts paid from the entries
 *      (totalDue === 0 AND dueThisMonth === 0) — the same definition
 *      the directory already uses. This also fixes StaffMobileApp,
 *      which reads the same summary field.
 *   6. ID fallback: (student.studentId || '').trim() || '—' at the
 *      3 ID-card sites + the StudentManager badge.
 *
 * Deliberately NOT done: no Firestore Rules change (principal
 * deleteDoc still needs Sagor's separate approval — the phantom doc
 * stays in the collection, filtered, until then); no trash-feed
 * rewrite beyond the shared helper + re-evaluation; no change to the
 * docs.length === 0 branch (genuinely empty collection); no invented
 * student IDs (Sumaiya still has none — a data decision for Sagor).
 *
 * REVIEW (4 Dec 2026, read-only, pre-push) — 3 Important items, all fixed:
 *   (R1) Rebase onto main 067d469 (PR #91 view-transition landed
 *       while this branch was built): keep BOTH package.json test
 *       entries, re-run tsc + build + this script after the rebase.
 *   (R2) Stale persist flag: a click on the already-active tab armed
 *       the flag without changing state, so the NEXT prop-driven
 *       change persisted by mistake. handleTabChange now returns
 *       early when tab === activeTab; check (7h) models the flag
 *       machine (no-op click → prop change must not persist).
 *   (R3) StaffMobileApp's paid count is month-scoped BY DESIGN
 *       (calculateClassDuesSummary: dueThisMonth === 0 for the
 *       selected month — a different question from the fee page's
 *       all-clear count). Accepted explicitly, documented at the
 *       viewDuesSummary site; check (8f) pins both definitions.
 *       Applying the all-clear rule inside calculateClassDuesSummary
 *       would be wrong: that function is a month ledger with no
 *       aged-dues concept at all.
 * Minor (noted, not changed): an empty trash collection still wipes
 * the bin to [] while a delete is queued (self-heals when the retry
 * replays — prune fix guarantees the replay); the retry loop may do
 * one redundant idempotent replay (benign).
 *
 * Run: npx tsx scripts/verify-batch-j-2026-12-04.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateTotalDues, calculateClassDuesSummary } from '../services/studentDuesService';
import type { Student } from '../types/student';
import type { ClassFeeStructure, FinanceTransaction } from '../types';
import type { FeeTypeDef } from '../services/feeTypes';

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
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---- (1–4) Prune behaviour on the REAL queue helpers ----
const queueDelete = () => {
  store.clear();
  payloadQueue.queuePendingPayload({
    op: 'delete',
    removals: [
      { field: 'teachers', ids: ['T1'] },
      { field: 'users', ids: ['U1'] },
    ],
    trashEntries: [{ id: 'trash-1' }],
    updatedBy: 'test',
  });
  return payloadQueue.readPendingPayloads();
};

{
  // (1) A partial snapshot (trash feed's {trashBin: ...} — no
  // teachers/users field) must NOT drop the queued delete. This is
  // the 4 Dec audit's first trash: it vanished with no bin entry.
  const before = queueDelete();
  eq('(1) setup: one queued delete', before.length, 1);
  payloadQueue.pruneQueueAgainstRemoteData({ trashBin: [{ id: 'trash-1', data: { id: 'T1' } }] });
  const after = payloadQueue.readPendingPayloads();
  eq('(1) partial snapshot (no teachers/users field) keeps the queued delete', after.length, 1);
  eq('(1) kept item is still the delete op', after[0]?.op, 'delete');
}

{
  // (2) A full snapshot where the removed ids are GONE confirms the
  // delete — the item may be dropped.
  queueDelete();
  payloadQueue.pruneQueueAgainstRemoteData({ teachers: [], users: [] });
  eq('(2) full snapshot, ids gone → queued delete is pruned', payloadQueue.readPendingPayloads().length, 0);
}

{
  // (3) A full snapshot where a removed id is STILL present keeps it.
  queueDelete();
  payloadQueue.pruneQueueAgainstRemoteData({ teachers: [{ id: 'T1' }], users: [] });
  eq('(3) full snapshot, teacher id still present → queued delete kept', payloadQueue.readPendingPayloads().length, 1);
}

{
  // (4) trashOp branch: no trashBin in the snapshot must keep the item
  // (no regression from the delete-branch fix).
  store.clear();
  payloadQueue.queuePendingPayload({
    op: 'trashOp',
    removeTrashIds: ['trash-9'],
    upserts: { students: [{ id: 'S1' }] },
    updatedBy: 'test',
  });
  payloadQueue.pruneQueueAgainstRemoteData({});
  eq('(4) trashOp kept when the snapshot has no trashBin field', payloadQueue.readPendingPayloads().length, 1);
}

// ---- (5–6) Trash takeover: null-branch + re-evaluation (static) ----
const appCtx = readSource('context/AppContext.tsx');
{
  // (5) The else-branch must only re-apply the confirmed list when it
  // is NON-empty — an empty confirmed list is "not yet known".
  // 4 Dec 2026 (Batch L): the re-applied list is deduped first
  // (dedupeTrashEntries([], known)) — the guard is what this check
  // protects; the deduped form is equally accepted.
  const knownIdx = appCtx.indexOf("const known = lastConfirmedRef.current['trashBin'] || [];");
  const knownBlock = knownIdx >= 0 ? appCtx.slice(knownIdx, knownIdx + 700) : '';
  check('(5) null-branch: confirmed list re-applied only when non-empty (known.length > 0 guard)',
    knownBlock.includes('known.length > 0') &&
    (knownBlock.includes('applyRemoteData({ trashBin: known })') ||
     knownBlock.includes('applyRemoteData({ trashBin: dedupeTrashEntries([], known) })')));
}
{
  // (6) One shared takeover helper, called from the feed callback AND
  // after confirm/retry filter lastConfirmedRef.
  check('(6) shared applyTrashTakeover helper is defined once',
    (appCtx.match(/const applyTrashTakeover = /g) || []).length === 1);
  check('(6) trash-feed callback uses the shared helper',
    appCtx.includes('applyTrashTakeover(docs)'));
  const reevalCalls = (appCtx.match(/applyTrashTakeover\(lastCollectionTrashRef\.current\)/g) || []).length;
  check('(6) confirm + retry re-evaluate the takeover after filtering lastConfirmedRef (2 call sites)',
    reevalCalls === 2, `found ${reevalCalls}`);
}

// ---- (7) Finance tab memory: only the user's clicks persist (static) ----
const finMgr = readSource('components/FinanceManager.tsx');
{
  check('(7a) user-driven tab setter exists (handleTabChange + persist flag)',
    finMgr.includes('const handleTabChange') && finMgr.includes('persistTabRef.current = true'));
  check('(7b) tab bar click + child navigation both go through the user setter',
    finMgr.includes('handleTabChange(tab.id)') && (finMgr.match(/handleTabChange\(t as FinanceTab\)/g) || []).length === 2);
  check('(7c) write effect is gated on the user flag (prop-forced tabs never persist)',
    finMgr.includes('if (!persistTabRef.current) return;'));
  const refEffectStart = finMgr.indexOf('initialTabRef = useRef(initialTab)');
  const writeEffectStart = finMgr.indexOf('localStorage.setItem(FINANCE_TAB_KEY, activeTab)');
  const refEffectBlock = refEffectStart >= 0 && writeEffectStart > refEffectStart
    ? finMgr.slice(refEffectStart, writeEffectStart) : '';
  check('(7d) ref effect never marks a persist (prop change does not write the saved tab)',
    refEffectBlock.length > 0 && !refEffectBlock.includes('persistTabRef.current = true'));
  check('(7e) mount respects a non-overview initialTab (explicit navigation wins)',
    finMgr.includes("initialTab !== 'overview' ? initialTab : (readSavedFinanceTab() ?? initialTab)"));
  check('(7f) returning to overview restores the saved user tab',
    finMgr.includes("setActiveTab(readSavedFinanceTab() ?? 'overview')"));
  check('(7g) click on the already-active tab does not arm the persist flag (review R2)',
    finMgr.includes('if (tab === activeTab) return;'));
  {
    // (7h) Behavioural model of the persist-flag machine, mirroring
    // the component: handleTabChange arms the flag only on a real
    // change; the write effect writes only when armed, then disarms;
    // the ref effect changes the tab without arming. The audit's exact
    // sequence must leave the saved tab untouched.
    let activeTab = 'student-fee';
    let persistFlag = false;
    const writes: string[] = [];
    const handleTabChange = (tab: string) => {
      if (tab === activeTab) return;
      persistFlag = true;
      activeTab = tab;
    };
    const writeEffect = () => {
      if (!persistFlag) return;
      persistFlag = false;
      writes.push(activeTab);
    };
    const refEffectPropChange = (tab: string) => { activeTab = tab; };
    // No-op click on the active tab, then a prop-driven switch:
    handleTabChange('student-fee');
    refEffectPropChange('reports');
    writeEffect();
    eq('(7h) no-op click + prop change writes nothing', writes.length, 0);
    // A real user click persists once, then the flag is consumed:
    handleTabChange('overview');
    writeEffect();
    eq('(7h) real click persists the new tab', writes.join(','), 'overview');
    refEffectPropChange('reports');
    writeEffect();
    eq('(7h) prop change after a real click writes nothing more', writes.length, 1);
    // The audit's sequence: dues directory → Reports → Finance → reload.
    activeTab = 'student-fee';
    persistFlag = false;
    writes.length = 0;
    refEffectPropChange('reports');
    writeEffect();
    refEffectPropChange('student-fee'); // overview branch restores the saved tab
    writeEffect();
    eq('(7h) audit sequence: no write happens on prop-driven switches', writes.length, 0);
    eq('(7h) audit sequence: Finance shows the saved dues directory', activeTab, 'student-fee');
  }
}

// ---- (8) Paid count: summary uses the directory's definition (behavioral + static) ----
const AS_OF = '2026-11';
const FALLBACK = '2026-01';
const FEE_TYPES: FeeTypeDef[] = [
  { id: 'tuition', labelBn: 'মাসিক বেতন', labelEn: 'Tuition', frequency: 'monthly', appliesTo: 'all', collector: 'accountant', enabled: true },
];
const STRUCTS: ClassFeeStructure[] = [
  { classLevel: 'Play', monthlyTuition: 1500 } as ClassFeeStructure,
];
const stu = (id: string, admissionDate?: string): Student =>
  ({ id, studentId: id, name: id, nameBn: id, classLevel: 'Play', status: 'Active', admissionDate } as unknown as Student);
const tx = (studentId: string, feeMonth: string, amount: number): FinanceTransaction =>
  ({ id: `tx-${studentId}-${feeMonth}`, type: 'INCOME', category: 'STUDENT_TUITION', studentId, feeMonth, date: `${feeMonth}-05`, amount } as unknown as FinanceTransaction);
const summaryFor = (students: Student[], transactions: FinanceTransaction[] = []) =>
  calculateTotalDues(students, STRUCTS, transactions, AS_OF, FEE_TYPES, FALLBACK);

{
  // The audit's TEST student: admitted this month, never paid — only
  // the current month's ৳700/৳1,500 is payable, nothing is aged dues.
  // The old residual counted them as paid (total 1 − debtors 0 = 1).
  const s = summaryFor([stu('nov', '2026-11-05')]);
  eq('(8a) current-month-only debtor: totalDue (aged) is 0', s.entries[0]?.totalDue, 0);
  eq('(8a) current-month-only debtor: dueThisMonth is 1,500', s.entries[0]?.profile?.dueThisMonth, 1500);
  eq('(8a) current-month-only debtor is NOT counted as paid', s.paidStudentsCount, 0);
}
{
  // Fully paid control: every month Jan–Nov paid in full.
  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
  const s = summaryFor([stu('paid', '2026-01-01')], months.map((m) => tx('paid', `2026-${m}`, 1500)));
  eq('(8b) fully paid student: totalDue is 0', s.entries[0]?.totalDue, 0);
  eq('(8b) fully paid student: dueThisMonth is 0', s.entries[0]?.profile?.dueThisMonth, 0);
  eq('(8b) fully paid student IS counted as paid', s.paidStudentsCount, 1);
}
{
  // Mixed: the audit's live figures — 2 paid of 174.
  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
  const s = summaryFor(
    [stu('nov', '2026-11-05'), stu('paid', '2026-01-01')],
    months.map((m) => tx('paid', `2026-${m}`, 1500)),
  );
  eq('(8c) mixed: paid is 1 of 2 (not 2 of 2)', s.paidStudentsCount, 1);
}
{
  const dues = readSource('services/studentDuesService.ts');
  check('(8d) residual formula (total − debtors) is gone from calculateTotalDues',
    !dues.includes('paidStudentsCount: summary.totalStudents - dueStudentsCount'));
  check('(8e) paid count comes from the entries (totalDue 0 AND dueThisMonth 0)',
    dues.includes('paidStudentsCount: entries.filter((e) => e.totalDue === 0 && e.profile.dueThisMonth === 0).length'));
}
{
  // (8f) The two paid definitions, pinned (review R3): the fee page's
  // all-clear count vs the staff app's month-scoped count. A student
  // who paid THIS month (Nov) but still owes Jan–Oct is paid for the
  // month, but NOT all-clear.
  const debtor = stu('debtor', '2026-01-01');
  const novOnly = [tx('debtor', '2026-11', 1500)];
  const monthSummary = calculateClassDuesSummary([debtor], STRUCTS, novOnly, AS_OF, FEE_TYPES);
  eq('(8f) month ledger: Nov paid, old months owed → paid for the month', monthSummary.paidStudentsCount, 1);
  const totalSummary = summaryFor([debtor], novOnly);
  eq('(8f) all-clear: same student is NOT counted as paid', totalSummary.paidStudentsCount, 0);
  eq('(8f) all-clear: same student still owes 15,000 (Jan–Oct)', totalSummary.entries[0]?.totalDue, 15000);
}
{
  // (8g) The month-scoped definition is accepted explicitly, in code.
  const mob = readSource('components/StaffMobileApp.tsx');
  check('(8g) staff app documents the month-scoped paid definition as by design',
    mob.includes('month-scoped') && mob.includes('BY DESIGN') && mob.includes('Different\n    // question, different figure'));
}

// ---- (9) ID fallback is whitespace-proof (static) ----
const idCard = readSource('components/StudentIDCardGenerator.tsx');
{
  const trimFallbacks = (idCard.match(/\(student\.studentId \|\| ''\)\.trim\(\) \|\| '—'/g) || []).length;
  eq('(9a) all 3 ID-card sites use the whitespace-proof fallback', trimFallbacks, 3);
}
const stuMgr = readSource('components/StudentManager.tsx');
check('(9b) StudentManager ID badge uses the whitespace-proof fallback',
  stuMgr.includes("(student.studentId || '').trim() || '—'"));

// ---- (10) package.json test script ----
const pkg = JSON.parse(readSource('package.json'));
check('(10) package.json exposes test:batch-j-2026-12-04',
  typeof pkg.scripts?.['test:batch-j-2026-12-04'] === 'string' &&
  pkg.scripts['test:batch-j-2026-12-04'].includes('verify-batch-j-2026-12-04'));

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
