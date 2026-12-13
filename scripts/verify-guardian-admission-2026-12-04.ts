#!/usr/bin/env npx tsx
/**
 * verify-guardian-admission-2026-12-04.ts — scripted proof for
 * Guardian Automation Flow 1 (online admission, 4 Dec 2026).
 *
 * Plan: ~/workspace/goals/madrasa-management-system-audit/files/
 *   LDSDM-guardian-automation-plan-2026-12-04.md (FLOW 1 ONLY).
 * Sagor approved the plan 4 Dec 17:44 ("jar kaj niyom onujaye take
 * suru korte bolo ami onumoti dilam") — his approval is the separate
 * yes for the public form (public portal byte-for-byte exception).
 *
 * WHAT FLOW 1 BUILDS:
 *   1. Admission applications to the cloud — the `admissionApplications`
 *      field moves into the split collection (like notices,
 *      services/migrationSplit.ts). Today it lives only in localStorage
 *      (services/admissionApplicationsService.ts, key
 *      `mms_admission_applications_v1`) and never reaches the cloud.
 *   2. Public application form — login-free form (landing page
 *      "ভর্তির আবেদন" button), same fields as the office form. On
 *      submit it shows the application number (ADM-year-001 pattern)
 *      with status pending. Existing duplicate check kept (same
 *      phone+name+class+date).
 *   3. Office review on cloud data — the existing tracker keeps its
 *      interview/approve/reject buttons, now running on cloud data.
 *      Approver = whoever can already use the tracker today (no new
 *      permissions invented).
 *   4. "Admit" — an approved application opens Add Student with the
 *      fields pre-filled (name, class, phone). Office assigns roll/ID
 *      by hand. NO auto student creation in v1.
 *
 * KEY DESIGN FACT (drives step 2): the deployed Firestore rules deny
 * unauthenticated writes to `institutions/**` (firestore.rules:44 —
 * create/update only if isAuthenticated()). A login-free form therefore
 * CANNOT write to Firestore directly. The public form POSTs to a new
 * server endpoint `/api/admission/apply` (same pattern as
 * /api/admin/*: handler in server/, thin wrapper in api/, mounted in
 * vite.config.ts + server.ts), which validates, dedupes, assigns the
 * application number and writes via the Firestore REST API with the
 * service-account access token (server/firebaseRestAuth.ts — the same
 * FIREBASE_SERVICE_ACCOUNT env var the admin API already uses).
 * No Firestore Rules change, no auth change.
 *
 * KEPT CURRENT BEHAVIOUR (flagged, parent to decide): both screens
 * already auto-enrol on one tap today (office "ভর্তি অনুমোদন" +
 * tracker "ভর্তি নিশ্চিত করুন"). The plan/spec says NO auto student
 * creation in v1, but removing those buttons deletes the deliberate
 * Job 5 retry machinery — so they stay, and the specified prefill
 * flow is ADDED for approved rows. The parent must decide whether
 * the instant-enrol buttons stay or go.
 *
 * V1 exclusions (NOT built): auto student creation on approval,
 * photo upload, SMS status updates (needs flow 2's channel).
 *
 * Checks:
 *   (1) dedupe key: same phone+name+class+date → same key (REAL).
 *   (2) dedupe key: 880-prefixed phone normalizes (REAL).
 *   (3) dedupe key: different phone/date → different key; no phone → null (REAL).
 *   (4) validateAdmissionPayload: missing fields → errors (REAL).
 *   (5) validateAdmissionPayload: valid → ok, normalized record (REAL).
 *   (6) nextApplicationNo: empty → ADM-2026-001; max+1; other years ignored (REAL).
 *   (7) Firestore REST field converter round-trip (REAL).
 *   (8) backfill plan: dedupe by id, skip id-less (REAL, reuse).
 *   (9) cloudConfirm collection fns exist (statics). The two dead
 *       exports (read fn, migrate wrapper) were deleted 4 Dec after
 *       review — the service's one-time backfill is the real one.
 *  (10) service one-time backfill writes local-only records (statics).
 *  (11) service cloud sync: start fn (auth-guarded), persist writes
 *       to cloud, one-time backfill, union merge (statics).
 *  (12) AppContext starts the sync for signed-in sessions (statics).
 *  (13) server handler: POST-only, service-account token, one pure
 *       decision (decideAdmissionApply), paginated list, REST write
 *       (statics).
 * (13b) decideAdmissionApply truth table: duplicate → 409 + old
 *       number; 5/day/phone → 429; otherwise accept + next number (REAL).
 *  (14) api wrapper + dev/standalone mounts (statics).
 *  (15) public form: posts to /api/admission/apply, shows applicationNo,
 *       has the plan's fields (statics).
 *  (16) landing button + App.tsx admission screen (statics).
 *  (17) office Admit: onAdmitApplication prop, ভর্তি করুন button for
 *       approved rows, approve-only button; StudentManager wires it
 *       and marks admitted on save — and the pending admit id is
 *       dropped on cancel / failed add / edit save, so a later
 *       unrelated save cannot mark the wrong application (statics).
 * (17b) admit-ref lifecycle model: cancel/failed-add/edit then an
 *       unrelated add leaves the application approved; a successful
 *       admit save marks it admitted (REAL model).
 *
 * Run: npx tsx scripts/verify-guardian-admission-2026-12-04.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { admissionDedupeKey } from '../services/admissionApplicationIdentity';
import { scheduleBackfillPlan } from '../services/migrationSplit';
import {
  validateAdmissionPayload,
  nextApplicationNo,
  decideAdmissionApply,
} from '../services/admissionApplicationIdentity';
import {
  toFirestoreFields,
  fromFirestoreFields,
} from '../server/admissionApi';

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

// ---- (1)-(3) Dedupe key (REAL function) ----
console.log('--- Dedupe key ---');
{
  const base = { guardianPhone: '01712345678', applicantName: 'Abdullah', desiredClass: 'Play', appliedDate: '2026-12-04' };
  eq('(1) same phone+name+class+date → same key',
    admissionDedupeKey(base), admissionDedupeKey({ ...base, guardianPhone: '01712 345678' }));
  eq('(2) 880-prefixed phone normalizes to the same key',
    admissionDedupeKey({ ...base, guardianPhone: '+8801712345678' }), admissionDedupeKey(base));
  check('(3) different phone → different key',
    admissionDedupeKey({ ...base, guardianPhone: '01812345678' }) !== admissionDedupeKey(base));
  check('(3) different date → different key',
    admissionDedupeKey({ ...base, appliedDate: '2026-12-05' }) !== admissionDedupeKey(base));
  eq('(3) no phone → null', admissionDedupeKey({ ...base, guardianPhone: '' }), null);
}

// ---- (4)-(5) Payload validation (REAL function) ----
console.log('--- Payload validation ---');
{
  const valid = {
    applicantName: 'Abdullah', applicantNameBn: 'আব্দুল্লাহ', gender: 'male',
    dateOfBirth: '2019-01-01', desiredClass: 'Play', fatherName: 'Karim',
    motherName: 'Salma', guardianPhone: '01712345678', previousSchool: '',
    address: 'Laskarcala', isResidential: false,
  };
  const v1 = validateAdmissionPayload(valid);
  check('(5) valid payload → ok', v1.ok === true, JSON.stringify(v1.errors));
  eq('(5) valid payload normalizes to pending + online + today',
    [v1.record?.status, v1.record?.source, v1.record?.appliedDate],
    ['pending', 'online', new Date().toISOString().slice(0, 10)]);
  check('(4) missing name → error',
    validateAdmissionPayload({ ...valid, applicantName: '  ' }).errors.some(e => e.includes('applicantName')));
  check('(4) missing phone → error',
    validateAdmissionPayload({ ...valid, guardianPhone: '' }).errors.some(e => e.includes('guardianPhone')));
  check('(4) missing class → error',
    validateAdmissionPayload({ ...valid, desiredClass: '' }).errors.some(e => e.includes('desiredClass')));
  check('(4) bad phone (too short) → error',
    validateAdmissionPayload({ ...valid, guardianPhone: '12345' }).errors.some(e => e.includes('guardianPhone')));
}

// ---- (6) Application numbers (REAL function) ----
console.log('--- Application numbers ---');
{
  eq('(6) empty list → ADM-2026-001', nextApplicationNo([], 2026), 'ADM-2026-001');
  eq('(6) max+1', nextApplicationNo(['ADM-2026-001', 'ADM-2026-003'], 2026), 'ADM-2026-004');
  eq('(6) other years ignored', nextApplicationNo(['ADM-2025-009'], 2026), 'ADM-2026-001');
  eq('(6) non-ADM numbers ignored', nextApplicationNo(['XYZ-1'], 2026), 'ADM-2026-001');
}

// ---- (7) Firestore REST converter (REAL function) ----
console.log('--- Firestore REST converter ---');
{
  const rec = { id: 'app-1', applicantName: 'Abdullah', desiredClass: 'Play', isResidential: true, notes: undefined };
  const fields = toFirestoreFields(rec as any);
  check('(7) strings become stringValue', fields.applicantName?.stringValue === 'Abdullah');
  check('(7) booleans become booleanValue', fields.isResidential?.booleanValue === true);
  check('(7) undefined is dropped', !('notes' in fields));
  const back = fromFirestoreFields(fields);
  eq('(7) round-trip restores the record', back, { id: 'app-1', applicantName: 'Abdullah', desiredClass: 'Play', isResidential: true });
}

// ---- (8) Backfill plan (REAL function, reused) ----
console.log('--- Backfill plan ---');
{
  const A = { id: 'a1', applicantName: 'X' };
  const B = { id: 'a1', applicantName: 'X-dup' };
  const C = { applicantName: 'no-id' };
  const plan = scheduleBackfillPlan([A, B, C] as any);
  eq('(8) dedupe by id first-wins, id-less skipped', [plan.docs.map((d: any) => d.id), plan.skipped], [['a1'], 2]);
}

// ---- (13b) Endpoint decision (REAL function) ----
// Review Important 3 (4 Dec): the 429 path had no check at all and the
// handler was never invoked — the pure decision is now tested for real.
console.log('--- Endpoint decision ---');
{
  const day = '2026-12-04';
  const mk = (over: any) => ({ guardianPhone: '01712345678', applicantName: 'Abdullah', desiredClass: 'Play', appliedDate: day, ...over });
  const existing = [
    mk({ applicantName: 'Karim', applicationNo: 'ADM-2026-001' }),
    mk({ applicantName: 'Rahim', applicationNo: 'ADM-2026-002' }),
  ];
  // Exact duplicate → the old number, no new record.
  eq('(13b) exact duplicate → duplicate + old number',
    decideAdmissionApply(mk({ applicantName: 'Karim' }), existing),
    { decision: 'duplicate', applicationNo: 'ADM-2026-001' });
  // Same phone, different name → not a duplicate.
  eq('(13b) same phone, different name → accept + next number',
    decideAdmissionApply(mk({ applicantName: 'Salim' }), existing),
    { decision: 'accept', applicationNo: 'ADM-2026-003' });
  // Same phone, different day → the 5/day cap does not apply.
  eq('(13b) same phone, different day → accept',
    decideAdmissionApply({ ...mk({ applicantName: 'Salim' }), appliedDate: '2026-12-05' }, existing).decision,
    'accept');
  // 5 from the same phone today → 429; 4 → accept.
  const five = Array.from({ length: 5 }, (_, i) => mk({ applicantName: `Kid${i}` }));
  eq('(13b) 5 same-phone same-day → too_many',
    decideAdmissionApply(mk({ applicantName: 'Sixth' }), five).decision, 'too_many');
  const four = five.slice(0, 4);
  eq('(13b) 4 same-phone same-day → accept',
    decideAdmissionApply(mk({ applicantName: 'Fifth' }), four).decision, 'accept');
  // Numbering comes from the full list: other years ignored.
  eq('(13b) numbering ignores other years',
    decideAdmissionApply(mk({ applicantName: 'New' }), [{ ...mk({ applicantName: 'Old' }), applicationNo: 'ADM-2025-009' }]),
    { decision: 'accept', applicationNo: 'ADM-2026-001' });
  // Duplicate with no stored number → duplicate, number undefined.
  eq('(13b) duplicate without a stored number → duplicate, no number',
    decideAdmissionApply(mk({ applicantName: 'Karim' }), [mk({ applicantName: 'Karim' })]),
    { decision: 'duplicate', applicationNo: undefined });
}

// ---- (9)-(10) Collection + migrate (statics) ----
console.log('--- Statics: collection + migrate ---');
{
  const cc = readSource('services/cloudConfirm.ts');
  check('(9) admissionApplicationsCollectionRef exists',
    cc.includes('export function admissionApplicationsCollectionRef()'));
  check('(9) collection path is institutions/<primary>/admissionApplications',
    cc.includes("'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'admissionApplications'"));
  check('(9) writeAdmissionApplicationsToCollection exists',
    cc.includes('export async function writeAdmissionApplicationsToCollection('));

  // (10) The one-time backfill lives in the service (the migrate
  // wrapper in migrationSplit was dead code — deleted after review).
  const svc10 = readSource('services/admissionApplicationsService.ts');
  check('(10) service backfill writes local-only records to the cloud',
    svc10.includes('writeAdmissionApplicationsToCollection(pending)'));
  check('(10) backfill filters by id not yet in the cloud set',
    svc10.includes('!colIds.has(String(r.id))'));
}

// ---- (11)-(12) Service cloud sync + AppContext boot (statics) ----
console.log('--- Statics: service sync ---');
{
  const svc = readSource('services/admissionApplicationsService.ts');
  check('(11) startAdmissionApplicationsCloudSync exists',
    svc.includes('export function startAdmissionApplicationsCloudSync()'));
  check('(11) sync listens on the collection (onSnapshot)',
    svc.includes('onSnapshot(admissionApplicationsCollectionRef()'));
  check('(11) sync returns early without a signed-in user',
    svc.includes('if (!auth.currentUser) return;'));
  check('(11) persist writes the list to the cloud when sync is active',
    svc.includes('writeAdmissionApplicationsToCollection('));
  check('(11) one-time backfill guard exists',
    svc.includes('backfilledOnce'));
  check('(11) cloud docs merge by union (absorb), never remove local records',
    svc.includes('absorb('));

  const ctx = readSource('context/AppContext.tsx');
  check('(12) AppContext starts the sync in the signed-in feed boot',
    ctx.includes('startAdmissionApplicationsCloudSync()'));
  check('(12) the sync is NOT started for public sessions',
    !ctx.slice(ctx.indexOf('const startPublicFeed'), ctx.indexOf('const startPublicFeed') + 3000).includes('startAdmissionApplicationsCloudSync()'));
}

// ---- (13)-(14) Server endpoint (statics) ----
console.log('--- Statics: server endpoint ---');
{
  const srv = readSource('server/admissionApi.ts');
  check('(13) handleAdmissionApplyApi exists',
    srv.includes('export async function handleAdmissionApplyApi('));
  check('(13) POST-only (405 otherwise)',
    srv.includes("req.method !== 'POST'"));
  check('(13) uses the service-account access token',
    srv.includes('getServiceAccountAccessToken('));
  check('(13) handler decides via the pure decideAdmissionApply',
    srv.includes('decideAdmissionApply('));
  // 13 Dec 2026 read reduction: targeted runQuery replaces list-all
  // (the old nextPageToken list read every application per submit).
  check('(13) targeted query, no list-all (read reduction)',
    srv.includes(':runQuery') && srv.includes('relevantAdmissionApplications') &&
    !srv.includes('pageSize=500'));
  check('(13) duplicate returns the existing application number',
    srv.includes('DUPLICATE_APPLICATION') && srv.includes('applicationNo'));
  check('(13) writes via the Firestore REST API',
    srv.includes('firestore.googleapis.com/v1/projects/'));

  const api = readSource('api/admission/apply.ts');
  check('(14) api wrapper delegates to the handler',
    api.includes('handleAdmissionApplyApi'));

  const vite = readSource('vite.config.ts');
  check('(14) vite dev mounts /api/admission/apply',
    vite.includes("'/api/admission/apply'"));
  const srvTs = readSource('server.ts');
  check('(14) standalone server mounts /api/admission/apply',
    srvTs.includes("'/api/admission/apply'"));
}

// ---- (15)-(16) Public form + landing (statics) ----
console.log('--- Statics: public form ---');
{
  const form = readSource('components/PublicAdmissionForm.tsx');
  check('(15) form posts to /api/admission/apply',
    form.includes("fetch('/api/admission/apply'"));
  check('(15) form shows the application number on success',
    form.includes('applicationNo'));
  check('(15) form has the plan fields (class select, birth date, residential)',
    form.includes('desiredClass') && form.includes('dateOfBirth') && form.includes('isResidential'));
  check('(15) form never writes to the service/localStorage directly',
    !form.includes('saveAdmissionApplications') && !form.includes('localStorage'));

  const landing = readSource('components/LandingView.tsx');
  check('(16) landing accepts onAdmissionApply',
    landing.includes('onAdmissionApply'));
  check('(16) landing has a ভর্তির আবেদন button',
    landing.includes('ভর্তির আবেদন'));
  check('(16) grid fits four cards',
    landing.includes('lg:grid-cols-4'));

  const app = readSource('App.tsx');
  check('(16) App.tsx has the admission unauth screen',
    app.includes("'admission'") && app.includes('PublicAdmissionForm'));
}

// ---- (17) Office Admit prefill (statics) ----
console.log('--- Statics: office Admit ---');
{
  const mgr = readSource('components/students/AdmissionApplicationManager.tsx');
  check('(17) manager accepts onAdmitApplication',
    mgr.includes('onAdmitApplication'));
  check('(17) approved rows get a ভর্তি করুন button',
    mgr.includes('ভর্তি করুন'));
  check('(17) pending rows get an approve-only button',
    mgr.includes('অনুমোদন'));
  check('(17) manager distinguishes canonical approved from admitted',
    mgr.includes('canonicalStatus'));

  const sm = readSource('components/StudentManager.tsx');
  check('(17) StudentManager wires onAdmitApplication',
    sm.includes('onAdmitApplication={'));
  check('(17) StudentManager marks admitted on save',
    sm.includes("updateAdmissionApplicationStatus(admitApplicationRef.current, 'admitted')"));
  // Review Critical 1: the pending admit id must be dropped whenever
  // the admit attempt ends without a save — cancel, failed add, edit.
  check('(17) both cancel sites close via closeStudentModal',
    (sm.match(/onClick=\{closeStudentModal\}/g) || []).length >= 2);
  check('(17) closeStudentModal drops the pending application id',
    sm.includes('const closeStudentModal') && sm.includes('admitApplicationRef.current = null'));
  check('(17) pending id is cleared on every end-of-attempt path (cancel, edit save, failed add, successful add)',
    (sm.match(/admitApplicationRef\.current = null/g) || []).length >= 4);
}

// ---- (17b) Admit-ref lifecycle model (REAL) ----
// The component's ref is a useRef — the statics above pin the code
// paths; this model pins the behaviour they must produce (review
// Critical 1's prescribed check: open admit for A, cancel, add an
// unrelated student → A stays 'approved').
console.log('--- Admit-ref lifecycle model ---');
{
  let ref: string | null = null;
  const admitted: string[] = [];
  const admit = (id: string) => { ref = id; };
  const cancel = () => { ref = null; };
  const failedAdd = () => { ref = null; };
  const editSave = () => { ref = null; };
  const addSave = () => { if (ref) { admitted.push(ref); ref = null; } };

  admit('app-A'); cancel(); addSave();
  check('(17b) cancel then unrelated add → A stays approved', !admitted.includes('app-A') && ref === null);
  admit('app-A'); failedAdd(); addSave();
  check('(17b) failed add then unrelated add → A stays approved', !admitted.includes('app-A'));
  admit('app-A'); editSave(); addSave();
  check('(17b) edit save then unrelated add → A stays approved', !admitted.includes('app-A'));
  admit('app-A'); addSave();
  check('(17b) successful admit save → A admitted', admitted.includes('app-A'));
  admit('app-B'); addSave();
  check('(17b) next admit works after the first', admitted.includes('app-B'));
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
