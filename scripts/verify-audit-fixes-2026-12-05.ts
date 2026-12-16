#!/usr/bin/env npx tsx
/**
 * verify-audit-fixes-2026-12-05.ts — scripted proof for the 5 Dec 2026
 * morning-audit Problems 1–4 (trash resurrection + Flow 1 admit).
 *
 * PROBLEM 1 — Trashed records resurrected (two mechanisms):
 *   (a) Permanent delete removed ONLY the trash marker, never the
 *       underlying split-collection doc (the principal's doc-delete is
 *       denied by the rules, and deleteSplitDocsBestEffort swallows
 *       it) — so permanently deleting a bin entry un-hid the record
 *       (2026189, 5 Dec audit). Fix: the trash-op writer deletes the
 *       underlying doc too on a pure removal, STRICTLY (a denial
 *       throws, the markers stay, the caller surfaces it); the
 *       Recycle Bin UI blocks permanent delete for non-super-admins
 *       ("only the super admin can permanently delete") and awaits
 *       the confirm instead of claiming success at once.
 *   (b) Fresh-profile gate deadlock: trashCollectionTakeoverList
 *       returned null when the confirmed baseline was empty, and a
 *       trash snapshot arriving after the list snapshots never
 *       re-filtered the displayed lists (MDR-T019 + the transient
 *       ~20s 9–10 teacher count). Fix: seed the baseline from the
 *       trash collection itself when confirmed is empty, and
 *       re-apply the loaded collection lists through the new bin.
 *   (c) deleteTeacher, unlike deleteStudent, did not restore on a
 *       failed trash confirm — the record looked deleted locally
 *       while the cloud still held it live. Fix: mirror
 *       deleteStudent's failure pattern (restore teachers+users,
 *       drop the minted trash entries + queued delete, unmark
 *       tombstones, loud failure message).
 * PROBLEM 2 — Tracker instant-create: handleAdmitApplicant minted
 *   STD- ids and created the student with no confirmation, no
 *   approval gate, no double-tap guard. Fix: the button is replaced
 *   by the same prefill flow the office screen uses — gated on
 *   approved, confirmed in a dialog, threaded through App.tsx to
 *   StudentManager's handleAdmitApplication; the STD- mint is gone.
 * PROBLEM 3 — No delete for applications (the stuck TEST application
 *   could not be removed). Fix: service-level delete that marks the
 *   record 'deleted' (top status precedence, so no merge — legacy
 *   re-absorption, cloud-feed absorb, or a stale save — can ever
 *   resurrect it) + a delete button in the tracker and the office
 *   form. A plain doc-delete would silently fail for the principal
 *   (super-admin-only by the rules), so the tombstone is the delete.
 * PROBLEM 4 — No "ভর্তির আবেদন" link on the login view / loading
 *   screen (the landing page already had it). Fix: the link on
 *   AuthPage's login view + the auth-loading screen in App.tsx.
 *
 * Checks marked REAL call the code; checks marked STATICS assert the
 * wiring text (AppContext / React components cannot run under tsx).
 *
 * Run: npx tsx scripts/verify-audit-fixes-2026-12-05.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trashCollectionTakeoverList } from '../services/migrationSplit';
import * as cloudConfirm from '../services/cloudConfirm';
import * as admissionSvc from '../services/admissionApplicationsService';
import {
  fromOnlineApplication,
  toOfficeApplication,
  toOnlineApplication,
} from '../services/admissionApplicationsService';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// In-memory localStorage for the admission store (Node has none;
// the service reads it only inside functions, so installing the stub
// here — before the first service call — is enough).
const lsStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsStore.has(k) ? lsStore.get(k)! : null),
  setItem: (k: string, v: string) => { lsStore.set(k, String(v)); },
  removeItem: (k: string) => { lsStore.delete(k); },
  clear: () => { lsStore.clear(); },
  key: (i: number) => [...lsStore.keys()][i] ?? null,
  get length() { return lsStore.size; },
};

// ---- Problem 1a: trash entries -> split-collection deletes (REAL) ----
console.log('--- Problem 1a: permanent delete also deletes the doc ---');
{
  const fn = (cloudConfirm as any).trashEntriesToSplitDeletes;
  check('(1) trashEntriesToSplitDeletes exists', typeof fn === 'function');
  if (typeof fn === 'function') {
    const out = fn([
      { id: 't1', type: 'student', data: { id: '2026189' } },
      { id: 't2', type: 'teacher', data: { id: 'MDR-T019' } },
      { id: 't3', type: 'user', data: { id: 'MDR-T019' } },
    ]);
    const byField = new Map(out.map((r: any) => [r.field, [...r.ids].sort()]));
    eq('(1) student+teacher+user group by split field',
      [...byField.entries()].sort(), [['students', ['2026189']], ['teachers', ['MDR-T019']], ['users', ['MDR-T019']]]);
    eq('(2) member_application / id-less / unknown type skipped',
      fn([
        { id: 't4', type: 'member_application', data: { id: 'app-9' } },
        { id: 't5', type: 'student', data: {} },
        { id: 't6', type: 'mystery', data: { id: 'x' } },
      ]), []);
    eq('(3) stacked duplicates of one record collapse to one id',
      fn([
        { id: 't7', type: 'student', data: { id: 2026189 } },
        { id: 't8', type: 'student', data: { id: '2026189' } },
      ]), [{ field: 'students', ids: ['2026189'] }]);
  }
}

// ---- Problem 1b: fresh-profile baseline seed (REAL) ----
console.log('--- Problem 1b: trash takeover baseline seed ---');
{
  const docs = [
    { id: 't1', type: 'student', data: { id: '2026189' } },
    { id: 't2', type: 'teacher', data: { id: 'MDR-T019' } },
  ];
  const empty = { student: new Set<string>(), teacher: new Set<string>(), user: new Set<string>() };
  const seeded = trashCollectionTakeoverList([], docs, empty);
  check('(4) confirmed empty + collection docs -> seeded baseline, not null',
    Array.isArray(seeded) && seeded.length === 2, `got ${JSON.stringify(seeded)}`);
  const seededEmpty = trashCollectionTakeoverList([], [], empty);
  check('(5) confirmed empty + no docs -> empty list, not null',
    Array.isArray(seededEmpty) && seededEmpty.length === 0, `got ${JSON.stringify(seededEmpty)}`);
  check('(6) confirmed non-empty + a confirmed id missing -> null (unchanged)',
    trashCollectionTakeoverList([{ id: 't1', type: 'student', data: { id: '2026189' } }], [{ id: 't2', type: 'teacher', data: { id: 'MDR-T019' } }], empty) === null);
  const withOrphan = trashCollectionTakeoverList(
    [{ id: 't1', type: 'student', data: { id: '2026189' } }],
    [
      { id: 't1', type: 'student', data: { id: '2026189' } },
      { id: 't3', type: 'student', data: { id: '2026001' } },
    ],
    { student: new Set(['2026001']), teacher: new Set(), user: new Set() }
  );
  eq('(7) orphan whose record is active stays hidden (unchanged)',
    (withOrphan || []).map((t: any) => t.id), ['t1']);
  const stacked = trashCollectionTakeoverList(
    [
      { id: 't1', type: 'student', data: { id: '2026189' } },
      { id: 't1b', type: 'student', data: { id: '2026189' } },
    ],
    [
      { id: 't1', type: 'student', data: { id: '2026189' } },
      { id: 't1b', type: 'student', data: { id: '2026189' } },
    ],
    empty
  );
  check('(8) stacked duplicates collapse to one entry (unchanged)',
    Array.isArray(stacked) && stacked.length === 1, `got ${JSON.stringify(stacked)}`);
}

// ---- Problem 3: application delete (REAL, via the public store API) ----
console.log('--- Problem 3: application delete (tombstone) ---');
{
  const del = (admissionSvc as any).deleteAdmissionApplication;
  check('(9) deleteAdmissionApplication exists', typeof del === 'function');
  const reset = (admissionSvc as any).resetAdmissionApplicationsCacheForTests;
  check('(9b) test-only cache reset exists', typeof reset === 'function');
  if (typeof del === 'function' && typeof reset === 'function') {
    const testApp = {
      id: 'app-test-1', applicantName: 'TEST Audit', desiredClass: 'Play',
      fatherName: 'Karim', guardianPhone: '01711111111', appliedDate: '2026-12-05',
      gender: 'male', status: 'admitted', source: 'online',
    };
    // Canonical copy (as the tracker holds it) + a legacy copy with a
    // DIFFERENT id but the same dedupe key (phone+name+class+date) —
    // the pre-unification online ledger still holds it.
    lsStore.set('mms_admission_applications_v1', JSON.stringify([testApp]));
    lsStore.set('mms_online_admissions_v1', JSON.stringify([{ ...testApp, id: 'app-test-1-legacy', phone: '01711111111' }]));
    reset();
    const before = (admissionSvc as any).getAdmissionApplications();
    check('(10) admitted TEST application is listed before delete',
      before.some((r: any) => r.id === 'app-test-1' && r.status === 'admitted'));
    check('(10) delete returns true', del('app-test-1') === true);
    const after = (admissionSvc as any).getAdmissionApplications();
    check('(10) deleted record stays as a tombstone, status deleted',
      after.some((r: any) => r.id === 'app-test-1' && r.status === 'deleted'),
      JSON.stringify(after.map((r: any) => [r.id, r.status])));
    check('(10) the screen filter (status !== deleted) hides it',
      !after.filter((r: any) => r.status !== 'deleted').some((r: any) => r.id === 'app-test-1'));
    check('(10) deleting again returns false', del('app-test-1') === false);
    // Fresh session: the cache is empty, so the legacy absorption runs
    // again — the legacy copy must merge INTO the tombstone, never
    // resurrect the application.
    reset();
    const fresh = (admissionSvc as any).getAdmissionApplications();
    const freshRec = fresh.find((r: any) => r.id === 'app-test-1');
    check('(11) legacy re-absorption after a fresh load keeps it deleted',
      freshRec?.status === 'deleted', JSON.stringify(freshRec));
    check('(11) no live copy of the application survives the fresh load',
      !fresh.filter((r: any) => r.status !== 'deleted').some((r: any) => r.applicantName === 'TEST Audit'));
    // A stale screen holding a pre-delete 'admitted' copy saves it
    // back — the tombstone's precedence must win.
    (admissionSvc as any).saveAdmissionApplications([{ ...testApp, status: 'admitted' }]);
    const afterStaleSave = (admissionSvc as any).getAdmissionApplications();
    check('(12) a stale admitted save cannot resurrect the tombstone',
      afterStaleSave.find((r: any) => r.id === 'app-test-1')?.status === 'deleted',
      JSON.stringify(afterStaleSave.map((r: any) => [r.id, r.status])));
    // Status can never move out of 'deleted'.
    (admissionSvc as any).updateAdmissionApplicationStatus('app-test-1', 'approved');
    check('(13) updateStatus cannot move a deleted record back',
      (admissionSvc as any).getAdmissionApplications().find((r: any) => r.id === 'app-test-1')?.status === 'deleted');
    // Defensive adapter mappings (callers filter deleted first; these
    // must never surface a deleted record as a live status).
    eq('(14) toOfficeApplication maps deleted -> REJECTED (defensive)',
      (admissionSvc as any).toOfficeApplication({ ...(admissionSvc as any).getAdmissionApplications().find((r: any) => r.id === 'app-test-1'), status: 'deleted' }).status, 'REJECTED');
    eq('(14) toOnlineApplication maps deleted -> rejected (defensive)',
      (admissionSvc as any).toOnlineApplication({ ...(admissionSvc as any).getAdmissionApplications().find((r: any) => r.id === 'app-test-1'), status: 'deleted' }).status, 'rejected');
  }
}

// ---- Problem 2: tracker admit conversion (REAL guard) ----
console.log('--- Problem 2: tracker admit goes through the prefill ---');
{
  const online = {
    id: 'app-2', applicantName: 'Rahim', applicantNameBn: 'রহিম',
    fatherName: 'Karim', motherName: 'Salma', phone: '01722222222',
    desiredClass: 'Six', previousSchool: '', dateOfBirth: '2014-01-01',
    gender: 'male', isResidential: false, status: 'approved',
    appliedDate: '2026-12-05', notes: '',
  };
  const office = toOfficeApplication(fromOnlineApplication(online as any));
  eq('(15) online->office conversion keeps name/phone/class, approved->APPROVED',
    [office.applicantName, office.guardianPhone, office.desiredClass, office.status],
    ['Rahim', '01722222222', 'Six', 'APPROVED']);
  check('(15) no STD- id is minted anywhere in the conversion',
    !JSON.stringify(office).includes('STD-'));
  void toOnlineApplication;
}

// ---- Statics: wiring that cannot run under tsx ----
console.log('--- Statics ---');
{
  const cc = readSource('services/cloudConfirm.ts');
  check('(16) trash-op writer deletes the underlying docs on a pure removal, strictly',
    cc.includes('deleteSplitDocsForField(del.field, del.ids)') && cc.includes('if (ids.length > 0 && upsertFields.length === 0) {'),
    'strict delete call + pure-removal guard missing');
  check('(17) delete writer shares the same dispatcher (best-effort there)',
    cc.includes('deleteSplitDocsBestEffort(() => deleteSplitDocsForField(removal.field, removal.ids))'));
  const panel = readSource('components/RecycleBinPanel.tsx');
  const disabledCount = (panel.match(/disabled=\{!isSuperAdmin\}/g) || []).length;
  check('(18) Recycle Bin gates permanent delete on the super admin',
    panel.includes('isSuperAdmin') && disabledCount >= 2 && panel.includes('স্থায়ীভাবে মুছতে সুপার অ্যাডমিন লগইন প্রয়োজন'),
    `disabled count ${disabledCount}`);
  check('(19) panel awaits the permanent-delete / empty confirm and shows failure',
    panel.includes('await permanentlyDeleteTrashItem(') && panel.includes('await emptyTrash('));
  const ctx = readSource('context/AppContext.tsx');
  check('(20) permanent delete / empty await the confirm and return it (interface + impl)',
    ctx.includes('await confirmTrashOpCloudSync([trashId], {}, TRASH_CLOUD_FAILURE_MESSAGE);')
    && ctx.includes('await confirmTrashOpCloudSync(allTrashIds, {}, TRASH_CLOUD_FAILURE_MESSAGE);')
    && ctx.includes('permanentlyDeleteTrashItem: (trashId: string) => Promise<CloudConfirmResult>;')
    && ctx.includes('emptyTrash: () => Promise<CloudConfirmResult>;'));
  check('(21) trash takeover re-filters the loaded lists through the new bin',
    ctx.includes('lastCollectionStudentsRef.current.length > 0')
    && ctx.includes('fromStudentsCollection: true')
    && ctx.includes('lastCollectionTeachersRef.current.length > 0')
    && ctx.includes('fromStaffCollection: true'));
  check('(22) deleteTeacher restores visibly on a failed confirm',
    ctx.includes('setTeachers(prev => [...prev, ...removedTeachers.filter(t => !prev.some(p => p.id === t.id))]);')
    && ctx.includes("removePendingDeletePayload('teachers', removedTeacherIds);")
    && ctx.includes("unmarkRecordsDeleted('teachers', removedTeacherIds);"));
  const tracker = readSource('components/portals/PortalsServicesManager.tsx');
  check('(23) tracker: no STD- mint, admit gated on approved, prefill via prop + confirm',
    !tracker.includes('STD-${')
    && !tracker.includes('handleAdmitApplicant')
    && tracker.includes("app.status === 'approved' && (")
    && tracker.includes('onAdmitApplication?: (app: AdmissionApplication) => void;')
    && tracker.includes('confirmAdmitApp')
    && tracker.includes('onAdmitApplication(app)'));
  const app = readSource('App.tsx');
  check('(24) App threads the tracker admit to StudentManager prefill',
    app.includes('pendingAdmitApplication')
    && app.includes("setActiveTab('admission_applications')")
    && app.includes('admitApplication={pendingAdmitApplication}')
    && app.includes('onAdmitApplication={handleTrackerAdmitApplication}'));
  const sm = readSource('components/StudentManager.tsx');
  check('(24b) StudentManager opens the prefill for a tracker admit, then consumes it',
    sm.includes('admitApplication?: AdmissionApplication | null;')
    && sm.includes('handleAdmitApplication(admitApplication)')
    && sm.includes('onAdmitApplicationConsumed?.();'));
  const office = readSource('components/students/AdmissionApplicationManager.tsx');
  check('(25) tracker + office have a delete button and filter deleted records',
    tracker.includes('deleteAdmissionApplication(')
    && tracker.includes('confirmDeleteApp')
    && tracker.includes(".filter(r => r.status !== 'deleted')")
    && office.includes('deleteAdmissionApplication(')
    && office.includes('confirmDeleteApp')
    && office.includes(".filter(r => r.status !== 'deleted')"));
  const authPage = readSource('components/AuthPage.tsx');
  check('(26) AuthPage login view links to the admission form (loading splash buttons removed 16 Dec evening; online admission paused same evening, handler only when ONLINE_ADMISSION_ENABLED)',
    authPage.includes('onAdmissionApply')
    && authPage.includes('ভর্তির আবেদন করতে চান?')
    && app.includes("onAdmissionApply={ONLINE_ADMISSION_ENABLED ? () => setUnauthScreen('admission') : undefined}"));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
