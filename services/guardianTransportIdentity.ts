/**
 * Guardian transport identity — pure helpers for the /api transport
 * (5 Dec 2026). NO IMPORTS AT ALL, so the Vercel server functions
 * (server/guardianTransportApi.ts) can import this module: server
 * code must not import client services (see server/admissionApi.ts
 * header — import.meta / Firebase client SDK at load is a CJS
 * SyntaxError on Vercel).
 *
 * The three rules here MIRROR client rules and must never drift:
 *   - resolveGuardianPin === services/guardianPin.getStudentPin
 *     (stored 4-digit PIN wins, else last 4 of the student ID, else
 *     '7890'). The verify script cross-checks both on the same
 *     fixtures.
 *   - normalizeTrxIdValue / isDuplicateTrxIdForTransport ===
 *     services/guardianMessageRules.normalizeTrxId /
 *     isDuplicateTrxId (trim + uppercase; pending/confirmed claims
 *     + confirmed BKASH/NAGAD transactions count, cancelled frees
 *     the ID). Cross-checked the same way.
 *
 * SECURITY NOTE (honest limit): the PIN is light gating, not a
 * security boundary. The public portal already shows results/fees
 * by student ID with NO login (by design), and the same notices
 * reach guardians by WhatsApp/SMS — the PIN keeps the inbox scoped
 * to the right child and stops casual browsing, nothing more.
 *
 * Server-side brute-force lock added 17 Dec 2026 (security step 3,
 * Sagor's yes): 5 wrong tries lock the student ID for 15 minutes,
 * counted in a server-only record (guardianPinAttempts) written with
 * the service account — no Firestore Rules publish needed. The pure
 * lock decisions live below; the record IO lives in
 * server/guardianTransportApi.ts.
 */

/** The shape the server needs from a student doc — plain data, no Student import. */
export interface TransportStudentRef {
  id: string;
  studentId: string;
  guardianPin?: string;
  name?: string;
  nameBn?: string;
  classLevel?: string;
  guardianName?: string;
  guardianPhone?: string;
}

export const GUARDIAN_TRANSPORT_PIN_LENGTH = 4;
export const GUARDIAN_TRANSPORT_PIN_FALLBACK = '7890';

/** Digits only, at most 4. Non-string input is coerced, never throws. */
export function normalizeGuardianPinValue(raw: unknown): string {
  return String(raw || '').replace(/\D/g, '').slice(0, GUARDIAN_TRANSPORT_PIN_LENGTH);
}

/**
 * The PIN for one student: the stored 4-digit PIN when the admin set
 * one, otherwise the last 4 digits of the student ID, otherwise
 * '7890'. Mirrors getStudentPin — keep them in sync (verified by
 * cross-check in scripts/verify-guardian-transport-2026-12-05.ts).
 */
export function resolveGuardianPin(studentId: unknown, guardianPin?: unknown): string {
  const stored = normalizeGuardianPinValue(guardianPin || '');
  if (stored.length === GUARDIAN_TRANSPORT_PIN_LENGTH) return stored;
  const id = String(studentId || '').trim();
  if (id.length >= GUARDIAN_TRANSPORT_PIN_LENGTH) return id.slice(-GUARDIAN_TRANSPORT_PIN_LENGTH);
  return GUARDIAN_TRANSPORT_PIN_FALLBACK;
}

/** True only when the PIN matches the student's resolved PIN. */
export function verifyGuardianPinForTransport(
  studentId: unknown,
  pin: unknown,
  student: TransportStudentRef
): boolean {
  if (!student) return false;
  if (String(student.studentId || '').trim().toLowerCase() !== String(studentId || '').trim().toLowerCase()) return false;
  const clean = normalizeGuardianPinValue(pin);
  if (clean.length !== GUARDIAN_TRANSPORT_PIN_LENGTH) return false;
  return clean === resolveGuardianPin(student.studentId, student.guardianPin);
}

/** Server PIN lock rule: 5 wrong tries -> 15 minutes (mirrors the client lock). */
export const PIN_LOCK_MAX_FAILURES = 5;
export const PIN_LOCK_MINUTES = 15;

export interface PinAttemptState {
  failCount: number;
  lockedUntil: string; // ISO, '' when not locked
  updatedAt: string;
}

/** Is this ID locked right now, and for how much longer (honest seconds)? */
export function evaluatePinAttemptLock(
  state: PinAttemptState | null | undefined,
  nowMs: number
): { locked: boolean; retryAfterSeconds: number } {
  const until = state?.lockedUntil ? Date.parse(state.lockedUntil) : NaN;
  if (!Number.isFinite(until) || until <= nowMs) return { locked: false, retryAfterSeconds: 0 };
  return { locked: true, retryAfterSeconds: Math.ceil((until - nowMs) / 1000) };
}

/**
 * Next attempt state after one try. Success clears everything (null =
 * delete the record). The 5th wrong try sets the 15-minute lock and
 * resets the counter, so after the lock expires counting starts fresh.
 * A wrong try after an expired lock also starts from zero.
 */
export function nextPinAttemptState(
  state: PinAttemptState | null | undefined,
  success: boolean,
  nowMs: number
): PinAttemptState | null {
  if (success) return null;
  const wasLocked = !!state?.lockedUntil && Date.parse(state.lockedUntil) > nowMs;
  const expired = !!state?.lockedUntil && !wasLocked;
  const failCount = (expired ? 0 : Number(state?.failCount) || 0) + 1;
  const nowIso = new Date(nowMs).toISOString();
  if (failCount >= PIN_LOCK_MAX_FAILURES) {
    return {
      failCount: 0,
      lockedUntil: new Date(nowMs + PIN_LOCK_MINUTES * 60_000).toISOString(),
      updatedAt: nowIso,
    };
  }
  return { failCount, lockedUntil: '', updatedAt: nowIso };
}

/** TrxIDs are compared trimmed + uppercased (bKash/Nagad TrxIDs are case-free). Non-string input is coerced, never throws. */
export function normalizeTrxIdValue(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

/**
 * Server-side duplicate decision. Mirrors isDuplicateTrxId — keep
 * them in sync (cross-checked in the verify script).
 */
export function isDuplicateTrxIdForTransport(
  trxId: string,
  submissions: { referenceNo?: string; status?: string }[],
  transactions: { referenceNo?: string; paymentMethod?: string }[]
): boolean {
  const key = normalizeTrxIdValue(trxId);
  if (!key) return false;
  for (const s of submissions || []) {
    if (s.status === 'cancelled') continue;
    if (normalizeTrxIdValue(s.referenceNo) === key) return true;
  }
  for (const t of transactions || []) {
    const m = String((t as any).paymentMethod || '').toUpperCase();
    if (m !== 'BKASH' && m !== 'NAGAD') continue;
    if (normalizeTrxIdValue((t as any).referenceNo) === key) return true;
  }
  return false;
}

export interface TrxSubmitPayload {
  studentId?: string;
  pin?: string;
  amount?: number | string;
  method?: string;
  referenceNo?: string;
}

/** Server-side validation for POST /api/guardian/submit-trx. */
export function validateTrxSubmitPayload(data: TrxSubmitPayload): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!String(data.studentId || '').trim()) errors.push('studentId');
  const pin = normalizeGuardianPinValue(data.pin || '');
  if (pin.length !== GUARDIAN_TRANSPORT_PIN_LENGTH) errors.push('pin');
  const amount = Number(data.amount) || 0;
  if (amount <= 0) errors.push('amount');
  if (data.method !== 'BKASH' && data.method !== 'NAGAD') errors.push('method');
  const referenceNo = normalizeTrxIdValue(data.referenceNo || '');
  if (!referenceNo) errors.push('referenceNo');
  // The normalized TrxID IS the Firestore document id (atomic
  // create-only duplicate guard) — '/' cannot appear in a doc id,
  // and neither can '.' or '..' on their own.
  if (referenceNo.includes('/')) errors.push('referenceNo');
  if (referenceNo === '.' || referenceNo === '..') errors.push('referenceNo');
  return { ok: errors.length === 0, errors };
}

export interface TrxSubmissionRecord {
  id: string;
  studentId: string;
  studentCode?: string;
  studentName: string;
  studentNameBn?: string;
  classLevel: string;
  guardianName?: string;
  guardianPhone?: string;
  amount: number;
  method: 'BKASH' | 'NAGAD';
  referenceNo: string;
  submittedAt: string;
  status: 'pending';
}

/**
 * The claim record the submit endpoint writes. Student fields come
 * from the AUTHORITATIVE student doc, never from client input — a
 * caller cannot submit a claim under another child's name. The
 * record is a claim only: status 'pending', no money fields.
 */
export function buildTrxSubmissionRecord(args: {
  id: string;
  student: TransportStudentRef;
  amount: number;
  method: 'BKASH' | 'NAGAD';
  referenceNo: string;
  submittedAt: string;
}): TrxSubmissionRecord {
  return {
    id: args.id,
    studentId: args.student.id,
    studentCode: args.student.studentId,
    studentName: args.student.name || '',
    studentNameBn: args.student.nameBn || '',
    classLevel: args.student.classLevel || '',
    guardianName: args.student.guardianName || '',
    guardianPhone: args.student.guardianPhone || '',
    amount: Number(args.amount) || 0,
    method: args.method,
    referenceNo: normalizeTrxIdValue(args.referenceNo),
    submittedAt: args.submittedAt,
    status: 'pending',
  };
}

/** One student's inbox messages, newest first. */
export function messagesForStudent<T extends { id?: string; studentId: string; sentAt?: string; date?: string }>(
  messages: T[],
  internalStudentId: string
): T[] {
  return (messages || [])
    .filter(m => m && m.studentId === internalStudentId)
    .sort((a, b) => String(b.sentAt || b.date).localeCompare(String(a.sentAt || a.date)));
}

/** One student's TrxID submissions, newest first. */
export function submissionsForStudent<T extends { id?: string; studentId: string; submittedAt?: string }>(
  submissions: T[],
  internalStudentId: string
): T[] {
  return (submissions || [])
    .filter(s => s && s.studentId === internalStudentId)
    .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
}
