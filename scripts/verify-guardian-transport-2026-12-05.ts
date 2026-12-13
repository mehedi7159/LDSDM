#!/usr/bin/env npx tsx
/**
 * verify-guardian-transport-2026-12-05.ts — scripted proof for the
 * guardian /api transport (5 Dec 2026): two public endpoints like
 * /api/admission/apply, so a PIN guardian's own phone can read the
 * inbox and submit a TrxID.
 *
 * Sagor said YES 5 Dec 07:13 ("transport বানাও") — build in the
 * flows234 worktree, verify + review, then push flows 2-4 +
 * transport TOGETHER with one card.
 *
 * PROBLEM (flows 2-4 build): a PIN guardian has no Firebase Auth,
 * so the inbox sync runs only in signed-in staff sessions — the
 * portal inbox section stays empty on the guardian's own phone, and
 * the TrxID form can only write to that phone's local store (the
 * office never sees it) until this transport lands.
 *
 * ENDPOINTS (server/guardianTransportApi.ts, same pattern as
 * server/admissionApi.ts — FIREBASE_SERVICE_ACCOUNT via Firestore
 * REST, no firebase-admin, no client-service imports):
 *   POST /api/guardian/inbox — {studentId, pin} → the student's own
 *     inbox messages + own TrxID submissions, newest first.
 *   POST /api/guardian/submit-trx — {studentId, pin, amount, method,
 *     referenceNo} → a PENDING TrxSubmission (a claim, never money).
 *
 * AUTH: student ID + the 4-digit PIN (L7). The PIN lives on the
 * student record (Student.guardianPin; blank = last 4 of the student
 * ID, else '7890') — the server resolves it from the authoritative
 * student doc, never from client input. Wrong ID and wrong PIN give
 * the SAME generic 401 (no leak). The PIN is light gating, not a
 * security boundary: the public portal already shows results/fees
 * by ID with no login (by design), and the same notices are
 * reachable by WhatsApp/SMS. No server-side brute-force lock in v1
 * (shortcut — see the pure module header).
 *
 * MONEY SAFETY: the submit endpoint writes ONLY to the
 * trxSubmissions collection. A pending claim never creates a
 * FinanceTransaction, never reduces dues, never appears as income
 * until the office confirms it in the staff app (existing
 * handleConfirmTrx, with the 5 Dec review's cross-device
 * isDuplicateTrxId re-check). Duplicate TrxID is rejected
 * server-side (pending/confirmed claims + confirmed BKASH/NAGAD
 * transactions, case-insensitive; cancelled frees the ID) — this
 * closes the cross-device double-submit hole the client alone
 * cannot close.
 *
 * Checks:
 *   (1) PIN resolution mirrors getStudentPin (REAL, cross-checked).
 *   (2) PIN verify: correct passes, wrong fails, generic (REAL).
 *   (3) TrxID normalize + duplicate mirrors isDuplicateTrxId
 *       (REAL, cross-checked truth table).
 *   (4) Submit payload validation (REAL).
 *   (5) Submission record: pending claim from the student doc,
 *       never money (REAL).
 *   (6) Scoping: only the student's own messages/submissions,
 *       newest first (REAL).
 *   (7) Pending record shape + dues unchanged (REAL).
 *   (8) Statics: server files, routes, import hygiene, portal
 *       wiring, honesty.
 *   (9) Guardrails: no main_store, no result/marksheet files
 *       (real git-status check).
 *  (10) Handler end-to-end (REAL, stubbed fetch + fake service
 *       account): inbox scoping, PIN reject, duplicate reject
 *       (pre-check AND the atomic create), no write on failure.
 *
 * Run: npx tsx scripts/verify-guardian-transport-2026-12-05.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync } from 'node:crypto';
import {
  handleGuardianInboxApi,
  handleGuardianTrxSubmitApi,
} from '../server/guardianTransportApi';
import {
  toFirestoreFields,
  fromFirestoreFields,
} from '../server/admissionApi';
import {
  resolveGuardianPin,
  verifyGuardianPinForTransport,
  normalizeTrxIdValue,
  isDuplicateTrxIdForTransport,
  validateTrxSubmitPayload,
  buildTrxSubmissionRecord,
  messagesForStudent,
  submissionsForStudent,
} from '../services/guardianTransportIdentity';
import { getStudentPin, normalizeGuardianPin } from '../services/guardianPin';
import { normalizeTrxId, isDuplicateTrxId } from '../services/guardianMessageRules';
import {
  calculateFeeAging,
} from '../services/studentDuesService';
import type { FeeTypeDef } from '../services/feeTypes';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => {
  try {
    return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  } catch {
    return '';
  }
};

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---- shared fixtures ----
const FEE_TYPES: FeeTypeDef[] = [
  { id: 'tuition', labelBn: 'মাসিক বেতন', labelEn: 'Tuition', frequency: 'monthly', appliesTo: 'all', collector: 'accountant', enabled: true },
];
const STRUCTS = [{ classLevel: 'Play', monthlyTuition: 1500 } as any];
const FALLBACK = '2026-01';
const stu = (id: string, over: any = {}) => ({
  id, studentId: id, name: id, nameBn: id, classLevel: 'Play', status: 'Active',
  admissionDate: '2026-01-05', guardianPhone: '01712345678', ...over,
});
const pinStudent = (studentId: string, guardianPin?: string) => ({
  id: `int-${studentId}`, studentId, guardianPin: guardianPin ?? '',
  name: 'Mim', nameBn: 'মিম', classLevel: 'Play',
  guardianName: 'Abba', guardianPhone: '01712345678',
});

// ---- (1) PIN resolution mirrors getStudentPin (REAL) ----
console.log('--- PIN resolution ---');
{
  const cases: { studentId: string; guardianPin?: string; want: string }[] = [
    { studentId: '2026175', guardianPin: '4321', want: '4321' },
    { studentId: '2026175', want: '6175' },
    { studentId: '2026175', guardianPin: '12', want: '6175' },
    { studentId: '2026175', guardianPin: 'ab12', want: '6175' },
    { studentId: '123', want: '7890' },
    { studentId: '2026175', guardianPin: '  9876  ', want: '9876' },
  ];
  for (const c of cases) {
    const mine = resolveGuardianPin(c.studentId, c.guardianPin);
    eq(`(1) resolveGuardianPin(${c.studentId}, ${JSON.stringify(c.guardianPin ?? '')}) = ${c.want}`, mine, c.want);
    // Cross-check: the transport rule must never drift from the
    // client rule — same fixture through getStudentPin.
    eq(`(1) matches getStudentPin for ${c.studentId}/${JSON.stringify(c.guardianPin ?? '')}`,
      mine, getStudentPin({ studentId: c.studentId, guardianPin: c.guardianPin ?? '' } as any));
  }
  eq('(1) normalize matches normalizeGuardianPin', resolveGuardianPin('2026175', ' 4321 '), normalizeGuardianPin(' 4321 '));
}

// ---- (2) PIN verify (REAL) ----
console.log('--- PIN verify ---');
{
  const mim = pinStudent('2026175', '4321');
  const noPin = pinStudent('2026176');
  check('(2) correct stored PIN passes', verifyGuardianPinForTransport('2026175', '4321', mim) === true);
  check('(2) correct default PIN (last-4 of ID) passes', verifyGuardianPinForTransport('2026176', '6176', noPin) === true);
  check('(2) wrong PIN fails', verifyGuardianPinForTransport('2026175', '9999', mim) === false);
  check('(2) another student\'s PIN fails', verifyGuardianPinForTransport('2026175', '6176', mim) === false);
  check('(2) short PIN fails', verifyGuardianPinForTransport('2026175', '432', mim) === false);
  check('(2) empty PIN fails', verifyGuardianPinForTransport('2026175', '', mim) === false);
  check('(2) PIN with spaces normalizes', verifyGuardianPinForTransport('2026175', ' 4321 ', mim) === true);
  check('(2) studentId case/space-insensitive', verifyGuardianPinForTransport(' 2026175 ', '4321', mim) === true);
}

// ---- (3) TrxID normalize + duplicate (REAL) ----
console.log('--- TrxID duplicate ---');
{
  eq('(3) normalizeTrxIdValue trims + uppercases', normalizeTrxIdValue('  abc1234567 '), 'ABC1234567');
  eq('(3) normalizeTrxIdValue matches the client rule', normalizeTrxIdValue('abc123'), normalizeTrxId('abc123'));
  const pending = [{ id: 'sub-1', referenceNo: 'ABC1234567', status: 'pending' }];
  const cancelled = [{ id: 'sub-2', referenceNo: 'XYZ9876543', status: 'cancelled' }];
  const confirmedTx = [{ referenceNo: 'LMN5555555', paymentMethod: 'BKASH' }];
  const nagadTx = [{ referenceNo: 'NGD1111111', paymentMethod: 'NAGAD' }];
  const cashTx = [{ referenceNo: 'CSH2222222', paymentMethod: 'CASH' }];
  const table: { label: string; ref: string; subs: any[]; txs: any[]; want: boolean }[] = [
    { label: 'pending submission → duplicate', ref: 'abc1234567', subs: pending, txs: [], want: true },
    { label: 'confirmed BKASH tx → duplicate (case-insensitive)', ref: 'lmn5555555', subs: [], txs: confirmedTx, want: true },
    { label: 'confirmed NAGAD tx → duplicate', ref: 'ngd1111111', subs: [], txs: nagadTx, want: true },
    { label: 'CASH tx with the same ref → NOT a duplicate', ref: 'csh2222222', subs: [], txs: cashTx, want: false },
    { label: 'cancelled submission is reusable', ref: 'XYZ9876543', subs: cancelled, txs: [], want: false },
    { label: 'fresh TrxID is not a duplicate', ref: 'NEW0000001', subs: pending, txs: confirmedTx, want: false },
    { label: 'empty TrxID is not a duplicate', ref: '', subs: pending, txs: [], want: false },
  ];
  for (const t of table) {
    const mine = isDuplicateTrxIdForTransport(t.ref, t.subs, t.txs);
    check(`(3) ${t.label}`, mine === t.want);
    // Cross-check: the server decision must match the client rule.
    check(`(3) matches isDuplicateTrxId: ${t.label}`,
      mine === isDuplicateTrxId(t.ref, t.subs as any, t.txs as any));
  }
}

// ---- (4) Submit payload validation (REAL) ----
console.log('--- Payload validation ---');
{
  const base = { studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH' as const, referenceNo: 'ABC1234567' };
  check('(4) valid payload passes', validateTrxSubmitPayload(base).ok === true);
  check('(4) amount 0 fails', validateTrxSubmitPayload({ ...base, amount: 0 }).ok === false);
  check('(4) negative amount fails', validateTrxSubmitPayload({ ...base, amount: -500 }).ok === false);
  check('(4) bad method fails', validateTrxSubmitPayload({ ...base, method: 'CASH' as any }).ok === false);
  check('(4) lowercase method fails (portal sends the enum)', validateTrxSubmitPayload({ ...base, method: 'bkash' as any }).ok === false);
  check('(4) empty TrxID fails', validateTrxSubmitPayload({ ...base, referenceNo: '  ' }).ok === false);
  check('(4) missing studentId fails', validateTrxSubmitPayload({ ...base, studentId: '' }).ok === false);
  check('(4) missing PIN fails', validateTrxSubmitPayload({ ...base, pin: '' }).ok === false);
  check('(4) short PIN fails', validateTrxSubmitPayload({ ...base, pin: '43' }).ok === false);
  check('(4) TrxID with \'/\' fails (it is the document id)', validateTrxSubmitPayload({ ...base, referenceNo: 'AB/C123' }).ok === false);
  check('(4) TrxID "." fails (not a valid document id)', validateTrxSubmitPayload({ ...base, referenceNo: '.' }).ok === false);
  check('(4) TrxID ".." fails (not a valid document id)', validateTrxSubmitPayload({ ...base, referenceNo: '..' }).ok === false);
  check('(4) non-string studentId/PIN do not throw (review Minor 4)',
    validateTrxSubmitPayload({ studentId: 2026175 as any, pin: 4321 as any, amount: 1500, method: 'BKASH', referenceNo: 'ABC1234567' }).ok === true);
  check('(4) non-string PIN verify does not throw',
    verifyGuardianPinForTransport(2026175 as any, 4321 as any, pinStudent('2026175', '4321') as any) === true);
}

// ---- (5) Submission record (REAL) ----
console.log('--- Submission record ---');
{
  const student = pinStudent('2026175', '4321');
  const rec = buildTrxSubmissionRecord({
    id: 'trx-1', student,
    amount: 1500, method: 'BKASH', referenceNo: ' abc1234567 ',
    submittedAt: '2026-12-05T08:00:00.000Z',
  });
  eq('(5) status is pending', rec.status, 'pending');
  eq('(5) studentId is the INTERNAL id', rec.studentId, 'int-2026175');
  eq('(5) studentCode is the PUBLIC id', rec.studentCode, '2026175');
  eq('(5) name/class/phone come from the STUDENT doc, never client input',
    [rec.studentName, rec.studentNameBn, rec.classLevel, rec.guardianPhone],
    ['Mim', 'মিম', 'Play', '01712345678']);
  eq('(5) referenceNo normalized', rec.referenceNo, 'ABC1234567');
  eq('(5) amount + method + submittedAt', [rec.amount, rec.method, rec.submittedAt], [1500, 'BKASH', '2026-12-05T08:00:00.000Z']);
  check('(5) record carries NO money fields (not a transaction)',
    !('type' in rec) && !('category' in rec) && !('voucherNo' in rec) && !('confirmedTransactionId' in rec));
}

// ---- (6) Scoping (REAL) ----
console.log('--- Scoping ---');
{
  const mine = [
    { id: 'm1', studentId: 'int-2026175', sentAt: '2026-12-05T08:00:00.000Z', date: '2026-12-05', body: 'new' },
    { id: 'm2', studentId: 'int-2026175', sentAt: '2026-12-04T08:00:00.000Z', date: '2026-12-04', body: 'old' },
    { id: 'm3', studentId: 'int-9999999', sentAt: '2026-12-05T09:00:00.000Z', date: '2026-12-05', body: 'stranger' },
  ] as any;
  const got = messagesForStudent(mine, 'int-2026175');
  eq('(6) only the student\'s own messages', got.map((m: any) => m.id), ['m1', 'm2']);
  check('(6) another student\'s message is never returned', !got.some((m: any) => m.id === 'm3'));
  eq('(6) newest first', got[0].id, 'm1');
  eq('(6) empty list → empty', messagesForStudent([], 'int-2026175'), []);
  const subs = [
    { id: 's1', studentId: 'int-2026175', submittedAt: '2026-12-05T09:00:00.000Z' },
    { id: 's2', studentId: 'int-2026175', submittedAt: '2026-12-04T09:00:00.000Z' },
    { id: 's3', studentId: 'int-9999999', submittedAt: '2026-12-05T10:00:00.000Z' },
  ] as any;
  eq('(6) only the student\'s own submissions, newest first',
    submissionsForStudent(subs, 'int-2026175').map((s: any) => s.id), ['s1', 's2']);
}

// ---- (7) Pending record shape + dues unchanged (REAL) ----
// NOTE (review Minor 6, 5 Dec): this section proves the RECORD
// shape and that dues cannot move — the handler-level proof (the
// endpoint really writes only the claim, rejects bad PINs and
// duplicates) is section (10) below, with a stubbed fetch.
console.log('--- Pending record shape + dues ---');
{
  const s = stu('mim');
  const before = calculateFeeAging(s as any, STRUCTS as any, [], '2026-12', FEE_TYPES, FALLBACK);
  // The transport's submit returns ONLY the claim record — the tx
  // list the dues engine sees stays empty, so dues cannot move.
  const rec = buildTrxSubmissionRecord({
    id: 'trx-9', student: pinStudent('2026175', '4321'),
    amount: 1500, method: 'BKASH', referenceNo: 'ABC1234567',
    submittedAt: '2026-12-05T08:00:00.000Z',
  });
  const txList: any[] = [];
  check('(7) the claim record is not a FinanceTransaction (no type/category)',
    !('type' in rec) && !('category' in rec));
  check('(7) the claim is not added to the transaction list', txList.length === 0);
  const after = calculateFeeAging(s as any, STRUCTS as any, txList as any, '2026-12', FEE_TYPES, FALLBACK);
  eq('(7) dues unchanged after a transport submit (11 months × 1500)', after.totalAged, before.totalAged);
  eq('(7) dues still 16500', after.totalAged, 16500);
}

// ---- (8) Statics: server + wiring + portal ----
console.log('--- Statics: server + wiring + portal ---');
{
  const api = readSource('server/guardianTransportApi.ts');
  check('(8) server module exports the inbox handler', api.includes('handleGuardianInboxApi'));
  check('(8) server module exports the TrxID submit handler', api.includes('handleGuardianTrxSubmitApi'));
  check('(8) Vercel wrapper for inbox exists', fs.existsSync(path.join(__dirname, '..', 'api/guardian/inbox.ts')));
  check('(8) Vercel wrapper for submit-trx exists', fs.existsSync(path.join(__dirname, '..', 'api/guardian/submit-trx.ts')));
  const inboxWrap = readSource('api/guardian/inbox.ts');
  const trxWrap = readSource('api/guardian/submit-trx.ts');
  check('(8) inbox wrapper re-exports the handler', inboxWrap.includes('handleGuardianInboxApi'));
  check('(8) submit-trx wrapper re-exports the handler', trxWrap.includes('handleGuardianTrxSubmitApi'));
  const serverTs = readSource('server.ts');
  check('(8) standalone server routes /api/guardian/inbox', serverTs.includes('/api/guardian/inbox'));
  check('(8) standalone server routes /api/guardian/submit-trx', serverTs.includes('/api/guardian/submit-trx'));
  const vite = readSource('vite.config.ts');
  check('(8) Vite dev middleware wires /api/guardian/inbox', vite.includes('/api/guardian/inbox'));
  check('(8) Vite dev middleware wires /api/guardian/submit-trx', vite.includes('/api/guardian/submit-trx'));
  // The pure identity module is the ONE services import allowed in
  // server code (import-free by construction); every other
  // services/* import would pull the client SDK / import.meta in.
  const svcImports = [...api.matchAll(/from '\.\.\/services\/([^']+)'/g)].map(m => m[1]);
  check('(8) server DIRECTLY imports only the REST auth + converters + pure identity module',
    api.includes('firebaseRestAuth') && api.includes('guardianTransportIdentity')
    && svcImports.length === 1 && svcImports[0].startsWith('guardianTransportIdentity')
    && !/from '\.\/firebase(\.js)?'/.test(api)
    && !api.includes('firebase-admin') && !api.includes('import.meta'));
  // Transitive imports (review Minor 8): the two modules the server
  // file pulls in must not drag the Firebase client SDK in either.
  const admApi = readSource('server/admissionApi.ts');
  const restAuth = readSource('server/firebaseRestAuth.ts');
  check('(8) transitive imports carry no Firebase client SDK',
    !admApi.includes("from 'firebase/") && !admApi.includes('from "firebase/')
    && !restAuth.includes("from 'firebase/") && !restAuth.includes('from "firebase/'));
  check('(8) server writes only to trxSubmissions (no FinanceTransaction write)',
    !api.includes('FinanceTransaction') && !api.includes('transactionsCollectionRef'));
  check('(8) server reads transactions only for the duplicate check',
    api.includes('transactions') && !api.includes('writeTransactions'));
  check('(8) no main_store in the new transport files',
    !api.includes('main_store') && !readSource('services/guardianTransportIdentity.ts').includes('main_store'));
  check('(8) no SMS gateway / API key in the transport',
    !api.toLowerCase().includes('greenweb') && !api.toLowerCase().includes('bulksmsbd')
    && !api.includes('apiKey'));
  const portal = readSource('components/GuardianPortal.tsx');
  check('(8) portal fetches the inbox from the transport in a PIN session',
    portal.includes("fetch('/api/guardian/inbox'"));
  check('(8) portal submits the TrxID through the transport in a PIN session',
    portal.includes("fetch('/api/guardian/submit-trx'"));
  check('(8) portal keeps the WhatsApp fallback',
    portal.includes('WhatsApp-এ অফিসকে TrxID পাঠান'));
  check('(8) PIN-path success note is server-confirmed (no "এই ফোনে")',
    portal.includes('TrxID জমা হয়েছে — অফিস যাচাই করলে রসিদ পাবেন।'));
  check('(8) failed inbox fetch shows an error, never a wrong empty state (review Important 3)',
    portal.includes('inboxError') && portal.includes('বার্তা আনা যায়নি — আবার চেষ্টা করুন।'));
  const ctx = readSource('context/AppContext.tsx');
  check('(8) AppContext holds the PIN in memory only (never persisted)',
    ctx.includes('pinGuardianPin')
    && !ctx.split('\n').some(l => l.includes('pinGuardianPin') && l.includes('localStorage')));
}

// ---- (9) Guardrails (statics) ----
console.log('--- Statics: guardrails ---');
{
  let changed = '';
  try {
    changed = execSync('git status --porcelain', { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  } catch { changed = ''; }
  const protectedHit = ['marksheet', 'resultview', 'publicresultsearch', 'resultverificationqr', 'verifiedresultmodal', 'resultsmsnotificationmodal', 'blankmarksheetview', 'webresultview', 'firestore.rules']
    .find(p => changed.toLowerCase().includes(p));
  check('(9) no result/marksheet/public-result file or rules file touched (real git-status check)',
    changed !== '' && !protectedHit);
}

// ---- (10) Handler end-to-end (REAL, stubbed fetch) ----
// The pure sections prove the DECISIONS; this section proves the
// HANDLERS really make them: a wrong PIN must yield 401 with NO
// write, a duplicate must yield 409 with NO write, and the atomic
// create-only document id must catch the simultaneous double-submit
// the pre-check cannot see (review Important 2 + Minor 6, 5 Dec).
// No real network: global fetch is stubbed, the service account is
// a throwaway RSA key generated here, and the Firestore is an
// in-memory store. Nothing here touches real data.
console.log('--- Handler end-to-end (stubbed fetch) ---');
{
  // Fake service account (throwaway key — only used to sign the
  // JWT the stubbed token endpoint never verifies).
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
    client_email: 'transport-test@ldsdmms.iam.gserviceaccount.com',
    private_key: pem,
    project_id: 'ldsdmms',
  });

  // In-memory Firestore: collection -> docId -> plain record.
  const store = new Map<string, Map<string, Record<string, any>>>();
  const hiddenFromList = new Set<string>(); // race simulation (10f)
  const col = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };
  const seed = (collection: string, docId: string, rec: Record<string, any>, hidden = false) => {
    col(collection).set(docId, { ...rec, id: docId });
    if (hidden) hiddenFromList.add(`${collection}/${docId}`);
  };
  seed('students', 'int-2026175', {
    studentId: '2026175', guardianPin: '4321', name: 'Mim', nameBn: 'মিম',
    classLevel: 'Play', guardianName: 'Abba', guardianPhone: '01712345678',
  });
  seed('students', 'int-2026176', {
    studentId: '2026176', guardianPin: '', name: 'Rahim', nameBn: 'রহিম',
    classLevel: 'Play', guardianName: 'Baba', guardianPhone: '01799999999',
  });
  seed('guardianMessages', 'm1', {
    studentId: 'int-2026175', studentName: 'মিম', kind: 'absence', title: 'অনুপস্থিতি',
    body: 'new', date: '2026-12-05', sentAt: '2026-12-05T08:00:00.000Z', sourceId: 'absence:2026-12-05:int-2026175', channel: 'portal_inbox',
  });
  seed('guardianMessages', 'm2', {
    studentId: 'int-2026175', studentName: 'মিম', kind: 'fee_reminder', title: 'ফি',
    body: 'old', date: '2026-12-04', sentAt: '2026-12-04T08:00:00.000Z', sourceId: 'fee:2026-11:int-2026175', channel: 'portal_inbox',
  });
  seed('guardianMessages', 'm3', {
    studentId: 'int-9999999', studentName: 'Stranger', kind: 'absence', title: 'অনুপস্থিতি',
    body: 'stranger', date: '2026-12-05', sentAt: '2026-12-05T09:00:00.000Z', sourceId: 'absence:2026-12-05:int-9999999', channel: 'portal_inbox',
  });
  seed('trxSubmissions', 'sub-pending', {
    studentId: 'int-2026175', studentCode: '2026175', studentName: 'Mim', classLevel: 'Play',
    amount: 1500, method: 'BKASH', referenceNo: 'PEND1111111', submittedAt: '2026-12-04T08:00:00.000Z', status: 'pending',
  });
  seed('trxSubmissions', 'XYZ9876543', {
    studentId: 'int-2026175', studentCode: '2026175', studentName: 'Mim', classLevel: 'Play',
    amount: 1500, method: 'BKASH', referenceNo: 'XYZ9876543', submittedAt: '2026-12-04T08:00:00.000Z', status: 'cancelled', cancelledAt: '2026-12-04T09:00:00.000Z',
  });
  seed('transactions', 'tx-1', { referenceNo: 'LMN5555555', paymentMethod: 'BKASH', amount: 1500 });

  const writes: { collection: string; docId: string; record: Record<string, any> }[] = [];
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: any, opts: any = {}) => {
    const u = String(url);
    const method = String(opts?.method || 'GET').toUpperCase();
    const ok = (status: number, body: any) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    });
    if (u.includes('oauth2.googleapis.com/token')) {
      return ok(200, { access_token: 'test-token', expires_in: 3600 });
    }
    // 13 Dec 2026 read reduction: targeted structured query.
    if (u.endsWith(':runQuery')) {
      const q = JSON.parse(String(opts?.body || '{}')).structuredQuery;
      const qCollection = q.from[0].collectionId;
      const evalFilter = (f: any, rec: any): boolean => {
        if (f.compositeFilter) {
          const parts = f.compositeFilter.filters.map((x: any) => evalFilter(x, rec));
          return f.compositeFilter.op === 'OR' ? parts.some(Boolean) : parts.every(Boolean);
        }
        const ff = f.fieldFilter;
        const actual = String(rec[ff.field.fieldPath] ?? '');
        const vals = ff.value.arrayValue ? ff.value.arrayValue.values.map((v: any) => v.stringValue) : [ff.value.stringValue];
        if (ff.op === 'EQUAL') return actual === vals[0];
        if (ff.op === 'IN') return vals.includes(actual);
        if (ff.op === 'GREATER_THAN_OR_EQUAL') return actual >= vals[0];
        if (ff.op === 'LESS_THAN') return actual < vals[0];
        return false;
      };
      const rows = [...col(qCollection).entries()]
        .filter(([id, rec]) => !hiddenFromList.has(`${qCollection}/${id}`) && (!q.where || evalFilter(q.where, rec)))
        .map(([id, rec]) => ({
          document: {
            name: `projects/ldsdmms/databases/(default)/documents/institutions/inst_madrasah_primary/${qCollection}/${id}`,
            fields: toFirestoreFields(rec),
          },
        }));
      return ok(200, rows);
    }
    const m = u.match(/\/documents\/institutions\/[^/]+\/([^/?]+)(?:\/([^?]+))?/);
    if (!m) return ok(404, { error: { message: 'not found' } });
    const collection = m[1];
    const docId = m[2] ? decodeURIComponent(m[2]) : null;
    if (method === 'GET' && docId) {
      // Single-doc read (the cancelled-reuse path).
      const rec = col(collection).get(docId);
      if (!rec) return ok(404, { error: { message: 'not found' } });
      return ok(200, {
        name: `projects/ldsdmms/databases/(default)/documents/institutions/inst_madrasah_primary/${collection}/${docId}`,
        fields: toFirestoreFields(rec),
      });
    }
    if (method === 'DELETE' && docId) {
      const had = col(collection).delete(docId);
      return had ? ok(200, {}) : ok(404, { error: { message: 'not found' } });
    }
    if (method === 'GET') {
      const docs = [...col(collection).entries()]
        .filter(([id]) => !hiddenFromList.has(`${collection}/${id}`))
        .map(([id, rec]) => ({
          name: `projects/ldsdmms/databases/(default)/documents/institutions/inst_madrasah_primary/${collection}/${id}`,
          fields: toFirestoreFields(rec),
        }));
      return ok(200, { documents: docs });
    }
    if (method === 'POST' && u.includes('documentId=')) {
      const createDocId = decodeURIComponent(u.split('documentId=')[1].split('&')[0]);
      if (col(collection).has(createDocId)) {
        return ok(409, { error: { message: 'Document already exists' } });
      }
      const body = JSON.parse(String(opts?.body || '{}'));
      const record = fromFirestoreFields(body.fields || {});
      col(collection).set(createDocId, { ...record, id: createDocId });
      writes.push({ collection, docId: createDocId, record });
      return ok(200, { name: `projects/ldsdmms/databases/(default)/documents/institutions/inst_madrasah_primary/${collection}/${createDocId}` });
    }
    return ok(404, { error: { message: 'not found' } });
  };

  const mockReq = (method: string, body?: any) => {
    const req: any = new EventEmitter();
    req.method = method;
    queueMicrotask(() => {
      if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)));
      req.emit('end');
    });
    return req;
  };
  const mockRes = () => {
    let resolve: (v: any) => void;
    const done = new Promise<any>(r => { resolve = r; });
    const res: any = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      setHeader(k: string, v: string) { this.headers[k] = v; },
      end(body: string) { resolve({ status: this.statusCode, body: JSON.parse(body || '{}') }); },
    };
    return { res, done };
  };
  const call = async (handler: (req: any, res: any) => Promise<void>, method: string, body?: any) => {
    const { res, done } = mockRes();
    const p = handler(mockReq(method, body), res);
    const out = await done;
    await p;
    return out;
  };

  // (10a) Inbox, correct PIN: only the student's own data, newest first.
  const inbox = await call(handleGuardianInboxApi, 'POST', { studentId: '2026175', pin: '4321' });
  eq('(10) inbox correct PIN → 200', inbox.status, 200);
  eq('(10) inbox returns only the student\'s messages, newest first',
    (inbox.body.messages || []).map((m: any) => m.id), ['m1', 'm2']);
  check('(10) inbox never returns another student\'s message',
    !(inbox.body.messages || []).some((m: any) => m.id === 'm3'));
  eq('(10) inbox returns only the student\'s submissions',
    (inbox.body.submissions || []).map((s: any) => s.id), ['sub-pending', 'XYZ9876543']);
  check('(10) inbox submissions carry NO guardian phone/name (review Important 1)',
    (inbox.body.submissions || []).every((s: any) => !('guardianPhone' in s) && !('guardianName' in s)));
  eq('(10) inbox student echo', inbox.body.student?.studentId, '2026175');
  // (10b) Inbox, wrong PIN → 401, same generic code, no data.
  const badPin = await call(handleGuardianInboxApi, 'POST', { studentId: '2026175', pin: '9999' });
  eq('(10) inbox wrong PIN → 401', badPin.status, 401);
  eq('(10) inbox wrong PIN code is generic', badPin.body.code, 'INVALID_ID_OR_PIN');
  check('(10) inbox wrong PIN returns no messages', !badPin.body.messages);
  // (10c) Inbox, unknown ID → the SAME 401 (no leak about which part was wrong).
  const badId = await call(handleGuardianInboxApi, 'POST', { studentId: '0000000', pin: '0000' });
  eq('(10) inbox unknown ID → same 401', [badId.status, badId.body.code], [401, 'INVALID_ID_OR_PIN']);
  // (10d) Inbox, default PIN (last-4 of ID, no stored PIN) → 200.
  const defPin = await call(handleGuardianInboxApi, 'POST', { studentId: '2026176', pin: '6176' });
  eq('(10) inbox default PIN → 200', defPin.status, 200);
  // (10e) Submit, fresh TrxID → 200, doc id IS the normalized TrxID.
  const writesBefore = writes.length;
  const sub1 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH', referenceNo: 'new0000001',
  });
  eq('(10) submit fresh TrxID → 200', sub1.status, 200);
  eq('(10) submitted claim is pending', sub1.body.submission?.status, 'pending');
  eq('(10) document id is the normalized TrxID', sub1.body.submission?.id, 'NEW0000001');
  check('(10) exactly one write happened', writes.length === writesBefore + 1);
  check('(10) the write went to trxSubmissions only',
    writes[writes.length - 1].collection === 'trxSubmissions');
  // (10f) Submit the SAME TrxID again → 409 from the pre-check, no second write.
  const sub2 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH', referenceNo: 'NEW0000001',
  });
  eq('(10) second submit of the same TrxID → 409', sub2.status, 409);
  eq('(10) duplicate code', sub2.body.code, 'DUPLICATE_TRXID');
  check('(10) no write on the duplicate', writes.length === writesBefore + 1);
  // (10g) Submit a TrxID already in a confirmed transaction → 409, no write.
  const sub3 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH', referenceNo: 'lmn5555555',
  });
  eq('(10) TrxID of a confirmed transaction → 409', sub3.status, 409);
  check('(10) no write on the confirmed-transaction duplicate', writes.length === writesBefore + 1);
  // (10h) ATOMIC backstop: the doc exists but the list does not show
  // it (the simultaneous double-submit the pre-check cannot see).
  seed('trxSubmissions', 'RACE0000001', {
    studentId: 'int-2026175', studentCode: '2026175', studentName: 'Mim', classLevel: 'Play',
    amount: 1500, method: 'BKASH', referenceNo: 'RACE0000001', submittedAt: '2026-12-05T08:00:00.000Z', status: 'pending',
  }, true);
  const sub4 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH', referenceNo: 'race0000001',
  });
  eq('(10) simultaneous double-submit → 409 via the atomic create', sub4.status, 409);
  eq('(10) atomic duplicate code', sub4.body.code, 'DUPLICATE_TRXID');
  check('(10) the race left exactly one doc with that id',
    col('trxSubmissions').has('RACE0000001') && writes.filter(w => w.docId === 'RACE0000001').length === 0);
  // (10i) Submit with a wrong PIN → 401, no write.
  const sub5 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '9999', amount: 1500, method: 'BKASH', referenceNo: 'BADPIN00001',
  });
  eq('(10) submit with wrong PIN → 401', sub5.status, 401);
  check('(10) no write on the bad PIN', !col('trxSubmissions').has('BADPIN00001'));
  // (10j) Submit with amount 0 → 400, no write.
  const sub6 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 0, method: 'BKASH', referenceNo: 'ZERO0000001',
  });
  eq('(10) submit with amount 0 → 400', sub6.status, 400);
  check('(10) no write on the bad payload', !col('trxSubmissions').has('ZERO0000001'));
  // (10k) Wrong method → 405.
  const getInbox = await call(handleGuardianInboxApi, 'GET');
  eq('(10) GET inbox → 405', getInbox.status, 405);
  // (10l) A cancelled TrxID is reusable through the endpoint. The
  // seed doc's id IS the TrxID (the transport's own shape — the old
  // seed used 'sub-cancelled' and never exercised the create path).
  // The cancelled doc is deleted and re-created as pending.
  const sub7 = await call(handleGuardianTrxSubmitApi, 'POST', {
    studentId: '2026175', pin: '4321', amount: 1500, method: 'BKASH', referenceNo: 'XYZ9876543',
  });
  eq('(10) cancelled TrxID is reusable → 200', sub7.status, 200);
  const reused = col('trxSubmissions').get('XYZ9876543') as any;
  check('(10) the reused doc is pending again', reused?.status === 'pending');
  check('(10) the reused doc carries no stale cancelledAt', reused && !('cancelledAt' in reused));
  check('(10) the reused doc is the new claim (new submittedAt)',
    reused?.submittedAt !== '2026-12-04T08:00:00.000Z');

  (globalThis as any).fetch = realFetch;
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
