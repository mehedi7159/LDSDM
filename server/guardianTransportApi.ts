/**
 * Vercel Serverless Functions: POST /api/guardian/inbox and
 * POST /api/guardian/submit-trx
 *
 * Guardian /api transport (5 Dec 2026, Sagor's yes 07:13): a PIN
 * guardian has no Firebase Auth, so the portal inbox and the TrxID
 * form cannot reach the guardian's own phone — the inbox sync runs
 * only in signed-in staff sessions. These two endpoints are the
 * transport: the portal's PIN session calls them with the student
 * ID + the 4-digit PIN, and the server reads/writes the split
 * collections with the service account.
 *
 * Same pattern as server/admissionApi.ts (FIREBASE_SERVICE_ACCOUNT
 * via Firestore REST, no admin SDK, no client-service imports):
 * the request logic lives here and is shared unchanged between the
 * Vite dev middleware, server.ts and Vercel. The pure decisions
 * (PIN resolution/verify, TrxID normalize/duplicate, payload
 * validation, record building, scoping) live in the import-free
 * services/guardianTransportIdentity.ts and are tested for real in
 * scripts/verify-guardian-transport-2026-12-05.ts.
 *
 * AUTH: student ID + 4-digit PIN (L7). The PIN is resolved from
 * the authoritative student doc (stored PIN, else last 4 of the
 * student ID, else '7890') — never from client input. Wrong ID and
 * wrong PIN give the SAME generic 401 (no leak about which part
 * was wrong). The PIN is light gating, not a security boundary:
 * the public portal already shows results/fees by ID with no login
 * (by design). Server-side brute-force lock since 17 Dec 2026
 * (security step 3): 5 wrong tries lock the ID for 15 minutes,
 * counted in the server-only guardianPinAttempts collection
 * (service-account writes, no Rules publish). The lock is keyed by
 * the typed student ID whether or not it exists, so a locked answer
 * leaks nothing about which IDs are real.
 *
 * MONEY SAFETY: the submit endpoint writes ONLY to the
 * trxSubmissions collection. A pending claim never creates a money
 * transaction, never reduces dues, never appears as income
 * until the office confirms it in the staff app. Duplicate TrxID
 * is rejected server-side (pending/confirmed claims + confirmed
 * BKASH/NAGAD transactions, case-insensitive; cancelled frees the
 * ID) — the pre-check plus the atomic create-only document id
 * (the normalized TrxID IS the doc id) close the cross-device
 * double-submit hole, including two simultaneous submits.
 *
 * Required environment variable (set in the Vercel project settings):
 *   FIREBASE_SERVICE_ACCOUNT — the full service-account JSON (single line)
 *   for the Firebase project.
 */
import type { IncomingMessage, ServerResponse } from 'http';
import {
  getServiceAccountCredential,
  resolveProjectId,
  getServiceAccountAccessToken,
} from './firebaseRestAuth.js';
import {
  toFirestoreFields,
  fromFirestoreFields,
  queryCollectionDocs,
} from './admissionApi.js';
import {
  verifyGuardianPinForTransport,
  validateTrxSubmitPayload,
  normalizeTrxIdValue,
  isDuplicateTrxIdForTransport,
  buildTrxSubmissionRecord,
  messagesForStudent,
  submissionsForStudent,
  evaluatePinAttemptLock,
  nextPinAttemptState,
  type PinAttemptState,
  type TransportStudentRef,
} from '../services/guardianTransportIdentity.js';

// Mirrors CANONICAL_PRIMARY_INSTITUTION_ID
// (services/academicCoreService.ts) — server code must not import
// client services (see header note).
const PRIMARY_INSTITUTION_ID = 'inst_madrasah_primary';

// ---------------------------------------------------------------------------
// Firestore REST helpers (one collection at a time, paginated)
// ---------------------------------------------------------------------------

function collectionUrl(projectId: string, collection: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/institutions/${PRIMARY_INSTITUTION_ID}/${collection}`;
}

async function writeTrxSubmissionDoc(
  projectId: string,
  accessToken: string,
  id: string,
  record: Record<string, any>
): Promise<void> {
  const res = await fetch(`${collectionUrl(projectId, 'trxSubmissions')}?documentId=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(record) }),
  });
  if (!res.ok) {
    // Firestore REST create fails 409 ALREADY_EXISTS when the doc
    // id is taken — the atomic backstop for a simultaneous
    // double-submit (see the submit handler). Surface it typed so
    // the handler can answer 409 instead of 500.
    const err: any = new Error(`Firestore write failed (trxSubmissions): ${res.status}`);
    if (res.status === 409) err.code = 'ALREADY_EXISTS';
    throw err;
  }
}

/** Reads one TrxID claim by document id (the normalized TrxID). Null when missing. */
async function readTrxSubmissionDoc(
  projectId: string,
  accessToken: string,
  id: string
): Promise<Record<string, any> | null> {
  const res = await fetch(`${collectionUrl(projectId, 'trxSubmissions')}/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (trxSubmissions/${id}): ${res.status}`);
  }
  const data: any = await res.json();
  return { ...fromFirestoreFields(data.fields || {}), id };
}

/** Deletes one TrxID claim by document id. A missing doc is already gone. */
async function deleteTrxSubmissionDoc(
  projectId: string,
  accessToken: string,
  id: string
): Promise<void> {
  const res = await fetch(`${collectionUrl(projectId, 'trxSubmissions')}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Firestore delete failed (trxSubmissions/${id}): ${res.status}`);
  }
}

// ---------------------------------------------------------------------------
// Response shaping — explicit allow-lists only, never echo a raw doc.
// ---------------------------------------------------------------------------

function publicMessage(rec: Record<string, any>): Record<string, any> {
  return {
    id: String(rec.id || ''),
    studentId: String(rec.studentId || ''),
    studentName: String(rec.studentName || ''),
    kind: String(rec.kind || ''),
    title: String(rec.title || ''),
    body: String(rec.body || ''),
    date: String(rec.date || ''),
    sentAt: String(rec.sentAt || ''),
    sentBy: String(rec.sentBy || ''),
    sourceId: String(rec.sourceId || ''),
    channel: 'portal_inbox',
    dueAmount: typeof rec.dueAmount === 'number' ? rec.dueAmount : undefined,
    sourceNoticeId: rec.sourceNoticeId ? String(rec.sourceNoticeId) : undefined,
  };
}

function publicSubmission(rec: Record<string, any>): Record<string, any> {
  // NOTE (review Important 1, 5 Dec): guardianName/guardianPhone
  // are DELIBERATELY absent — the portal never shows them, and the
  // default PIN is derivable from the public student ID, so echoing
  // them here would hand the guardian's phone number to anyone who
  // knows a student ID. The office reads them from the stored doc.
  return {
    id: String(rec.id || ''),
    studentId: String(rec.studentId || ''),
    studentCode: String(rec.studentCode || ''),
    studentName: String(rec.studentName || ''),
    studentNameBn: String(rec.studentNameBn || ''),
    classLevel: String(rec.classLevel || ''),
    amount: Number(rec.amount) || 0,
    method: String(rec.method || ''),
    referenceNo: String(rec.referenceNo || ''),
    submittedAt: String(rec.submittedAt || ''),
    status: String(rec.status || ''),
    confirmedTransactionId: rec.confirmedTransactionId ? String(rec.confirmedTransactionId) : undefined,
    confirmedVoucherNo: rec.confirmedVoucherNo ? String(rec.confirmedVoucherNo) : undefined,
    cancelledAt: rec.cancelledAt ? String(rec.cancelledAt) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Shared request handling
// ---------------------------------------------------------------------------

function sendJson(res: ServerResponse, status: number, body: Record<string, any>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

async function getAccessToken(): Promise<{ projectId: string; accessToken: string } | null> {
  const cred = getServiceAccountCredential();
  if (!cred) return null;
  const projectId = resolveProjectId(cred);
  const accessToken = await getServiceAccountAccessToken(cred);
  return { projectId, accessToken };
}

function toStudentRef(rec: Record<string, any>): TransportStudentRef {
  return {
    id: String(rec.id || ''),
    studentId: String(rec.studentId || ''),
    guardianPin: rec.guardianPin ? String(rec.guardianPin) : '',
    name: String(rec.name || ''),
    nameBn: String(rec.nameBn || ''),
    classLevel: String(rec.classLevel || ''),
    guardianName: String(rec.guardianName || ''),
    guardianPhone: String(rec.guardianPhone || ''),
  };
}

// ---------------------------------------------------------------------------
// PIN attempt lock record (security step 3) — server-only collection,
// written with the service account, so no Firestore Rules publish is
// needed and no client can read or reset another ID's counter.
// shortcut: read-modify-write is not atomic; two simultaneous wrong
// tries can undercount by one. Acceptable for a 5-try lock; upgrade
// to a REST commit precondition if exact counting ever matters.
// Lock-store failures fail OPEN (logged): a Firestore hiccup must not
// lock every guardian out of the inbox — the PIN still gates access.
// ---------------------------------------------------------------------------

function pinAttemptDocId(studentIdInput: unknown): string {
  // Keyed by the typed ID (exists or not) so lock answers leak nothing.
  return String(studentIdInput || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || '_empty';
}

async function readPinAttemptState(
  projectId: string,
  accessToken: string,
  docId: string
): Promise<PinAttemptState | null> {
  const res = await fetch(`${collectionUrl(projectId, 'guardianPinAttempts')}/${encodeURIComponent(docId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read failed (guardianPinAttempts): ${res.status}`);
  const data: any = await res.json();
  const rec = fromFirestoreFields(data.fields || {});
  return {
    failCount: Number(rec.failCount) || 0,
    lockedUntil: String(rec.lockedUntil || ''),
    updatedAt: String(rec.updatedAt || ''),
  };
}

async function writePinAttemptState(
  projectId: string,
  accessToken: string,
  docId: string,
  state: PinAttemptState | null
): Promise<void> {
  const url = `${collectionUrl(projectId, 'guardianPinAttempts')}/${encodeURIComponent(docId)}`;
  if (!state) {
    const res = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok && res.status !== 404) throw new Error(`Firestore delete failed (guardianPinAttempts): ${res.status}`);
    return;
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestoreFields(state as any) }),
  });
  if (!res.ok) throw new Error(`Firestore write failed (guardianPinAttempts): ${res.status}`);
}

type GuardianAuthResult =
  | { ok: true; student: TransportStudentRef }
  | { ok: false; locked: true; retryAfterSeconds: number }
  | { ok: false; locked: false };

/**
 * Finds the student by PUBLIC student ID and verifies the PIN, under
 * the server lock. Wrong ID and wrong PIN are indistinguishable to
 * the caller (same generic 401) — the PIN and lock rules themselves
 * live in the pure module.
 */
async function authenticateGuardian(
  projectId: string,
  accessToken: string,
  studentIdInput: unknown,
  pinInput: unknown
): Promise<GuardianAuthResult> {
  const docId = pinAttemptDocId(studentIdInput);
  let attemptState: PinAttemptState | null = null;
  try {
    attemptState = await readPinAttemptState(projectId, accessToken, docId);
    const lock = evaluatePinAttemptLock(attemptState, Date.now());
    if (lock.locked) return { ok: false, locked: true, retryAfterSeconds: lock.retryAfterSeconds };
  } catch (err: any) {
    console.error('PIN lock read failed (fail-open):', err?.message || err);
  }
  const recordOutcome = async (success: boolean) => {
    try {
      await writePinAttemptState(projectId, accessToken, docId, nextPinAttemptState(attemptState, success, Date.now()));
    } catch (err: any) {
      console.error('PIN lock write failed (fail-open):', err?.message || err);
    }
  };
  // Targeted lookup (read reduction 13 Dec 2026): was list-all
  // students per call. Case variants cover the case-insensitive
  // match below; student IDs are numeric in practice.
  const rawId = String(studentIdInput || '').trim();
  const idVariants = [...new Set([rawId, rawId.toUpperCase(), rawId.toLowerCase()])].filter(Boolean);
  const students = idVariants.length
    ? await queryCollectionDocs(projectId, accessToken, 'students', [
        { field: 'studentId', op: 'IN', values: idVariants },
      ])
    : [];
  const cleanId = rawId.toLowerCase();
  const found = students.find(s => (String(s.studentId || '').trim().toLowerCase()) === cleanId);
  const student = found ? toStudentRef(found) : null;
  if (!student || !verifyGuardianPinForTransport(studentIdInput, pinInput, student)) {
    await recordOutcome(false);
    // The try that trips the lock answers locked, honestly, right away.
    const lock = evaluatePinAttemptLock(nextPinAttemptState(attemptState, false, Date.now()), Date.now());
    if (lock.locked) return { ok: false, locked: true, retryAfterSeconds: lock.retryAfterSeconds };
    return { ok: false, locked: false };
  }
  await recordOutcome(true);
  return { ok: true, student };
}

/** Shared 401/429 answer for both guardian endpoints. */
function sendGuardianAuthFailure(res: ServerResponse, auth: GuardianAuthResult): void {
  const retryAfterSeconds = 'locked' in auth && auth.locked ? auth.retryAfterSeconds : 0;
  if (retryAfterSeconds > 0) {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    sendJson(res, 429, {
      success: false,
      code: 'PIN_LOCKED',
      message: `অনেকবার ভুল PIN দেওয়া হয়েছে। ${minutes} মিনিট পর আবার চেষ্টা করুন।`,
      retryAfterSeconds,
    });
    return;
  }
  sendJson(res, 401, {
    success: false,
    code: 'INVALID_ID_OR_PIN',
    message: 'ভুল আইডি বা PIN। আবার চেষ্টা করুন।',
  });
}

export async function handleGuardianInboxApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }
  const data = await readBody(req);
  try {
    const auth = await getAccessToken();
    if (!auth) {
      sendJson(res, 400, {
        success: false,
        code: 'SERVICE_ACCOUNT_REQUIRED',
        message: 'Firebase Service Account is not configured on the server environment.',
      });
      return;
    }
    const guardianAuth = await authenticateGuardian(auth.projectId, auth.accessToken, data.studentId, data.pin);
    if (!guardianAuth.ok) {
      sendGuardianAuthFailure(res, guardianAuth);
      return;
    }
    const student = guardianAuth.student;
    const [messages, submissions] = await Promise.all([
      queryCollectionDocs(auth.projectId, auth.accessToken, 'guardianMessages', [
        { field: 'studentId', op: 'EQUAL', values: [student.id] },
      ]),
      queryCollectionDocs(auth.projectId, auth.accessToken, 'trxSubmissions', [
        { field: 'studentId', op: 'EQUAL', values: [student.id] },
      ]),
    ]);
    sendJson(res, 200, {
      success: true,
      student: {
        id: student.id,
        studentId: student.studentId,
        name: student.name,
        nameBn: student.nameBn,
        classLevel: student.classLevel,
      },
      messages: messagesForStudent(messages as any, student.id).map(publicMessage),
      submissions: submissionsForStudent(submissions as any, student.id).map(publicSubmission),
    });
  } catch (err: any) {
    console.error('Guardian inbox failed:', err?.message || err);
    sendJson(res, 500, {
      success: false,
      code: 'GUARDIAN_INBOX_FAILED',
      message: 'বার্তা আনা যায়নি — আবার চেষ্টা করুন।',
    });
  }
}

export async function handleGuardianTrxSubmitApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }
  const data = await readBody(req);
  try {
    const auth = await getAccessToken();
    if (!auth) {
      sendJson(res, 400, {
        success: false,
        code: 'SERVICE_ACCOUNT_REQUIRED',
        message: 'Firebase Service Account is not configured on the server environment.',
      });
      return;
    }
    const validation = validateTrxSubmitPayload(data);
    if (!validation.ok) {
      sendJson(res, 400, {
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'TrxID-এর তথ্য অসম্পূর্ণ।',
        errors: validation.errors,
      });
      return;
    }
    const guardianAuth = await authenticateGuardian(auth.projectId, auth.accessToken, data.studentId, data.pin);
    if (!guardianAuth.ok) {
      sendGuardianAuthFailure(res, guardianAuth);
      return;
    }
    const student = guardianAuth.student;
    // Server-side duplicate check: the client alone cannot see
    // another device's claim. Cancelled frees the ID. This is the
    // fast path for the common sequential case; the atomic backstop
    // is the document id below (create-only — a simultaneous
    // double-submit collides on the same doc id and gets 409).
    // Duplicate check by referenceNo query instead of listing both
    // collections. Stored claim referenceNos are normalized
    // (uppercase); office transaction referenceNos are as typed, so
    // query case variants. shortcut: a mixed-case office referenceNo
    // (e.g. AbC123) can slip this pre-check — the atomic TrxID doc id
    // still guards claim-vs-claim; normalize referenceNo at office
    // entry to close it fully.
    const refVariants = [...new Set([
      normalizeTrxIdValue(data.referenceNo),
      String(data.referenceNo || '').trim(),
      String(data.referenceNo || '').trim().toLowerCase(),
    ])].filter(Boolean);
    const [submissions, transactions] = await Promise.all([
      queryCollectionDocs(auth.projectId, auth.accessToken, 'trxSubmissions', [
        { field: 'referenceNo', op: 'IN', values: refVariants },
      ]),
      queryCollectionDocs(auth.projectId, auth.accessToken, 'transactions', [
        { field: 'referenceNo', op: 'IN', values: refVariants },
      ]),
    ]);
    if (isDuplicateTrxIdForTransport(data.referenceNo, submissions as any, transactions as any)) {
      sendJson(res, 409, {
        success: false,
        code: 'DUPLICATE_TRXID',
        message: 'এই TrxID ইতিমধ্যে ব্যবহার করা হয়েছে।',
      });
      return;
    }
    // ATOMIC create-only: the document id IS the normalized TrxID,
    // so two simultaneous submits of one TrxID cannot both land —
    // Firestore REST create fails 409 ALREADY_EXISTS when the doc
    // id is taken. (The validator rejects '/' in the TrxID, which
    // cannot appear in a document id.)
    const docId = normalizeTrxIdValue(data.referenceNo);
    const record = buildTrxSubmissionRecord({
      id: docId,
      student,
      amount: Number(data.amount) || 0,
      method: data.method,
      referenceNo: data.referenceNo,
      submittedAt: new Date().toISOString(),
    });
    // The record is a PENDING claim only — no money moves here.
    try {
      await writeTrxSubmissionDoc(auth.projectId, auth.accessToken, docId, record as any);
    } catch (err: any) {
      if (err?.code !== 'ALREADY_EXISTS') throw err;
      // The id is taken. Reuse is allowed ONLY when the existing
      // claim was cancelled — cancelled frees the ID, the same rule
      // as the client (re-review Important, 5 Dec). A live claim
      // holding the id is a real duplicate. A cancelled doc is
      // deleted first so the new pending claim carries no stale
      // fields (cancelledAt and the like).
      const existing = await readTrxSubmissionDoc(auth.projectId, auth.accessToken, docId);
      if (!existing || existing.status !== 'cancelled') {
        sendJson(res, 409, {
          success: false,
          code: 'DUPLICATE_TRXID',
          message: 'এই TrxID ইতিমধ্যে ব্যবহার করা হয়েছে।',
        });
        return;
      }
      await deleteTrxSubmissionDoc(auth.projectId, auth.accessToken, docId);
      try {
        await writeTrxSubmissionDoc(auth.projectId, auth.accessToken, docId, record as any);
      } catch (err2: any) {
        if (err2?.code === 'ALREADY_EXISTS') {
          sendJson(res, 409, {
            success: false,
            code: 'DUPLICATE_TRXID',
            message: 'এই TrxID ইতিমধ্যে ব্যবহার করা হয়েছে।',
          });
          return;
        }
        throw err2;
      }
    }
    sendJson(res, 200, {
      success: true,
      submission: publicSubmission(record as any),
    });
  } catch (err: any) {
    console.error('Guardian TrxID submit failed:', err?.message || err);
    sendJson(res, 500, {
      success: false,
      code: 'GUARDIAN_TRX_SUBMIT_FAILED',
      message: 'TrxID জমা দেওয়া যায়নি — আবার চেষ্টা করুন।',
    });
  }
}
