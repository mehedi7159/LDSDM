/**
 * Vercel Serverless Function: POST /api/admission/apply
 *
 * Guardian automation Flow 1 (online admission, 4 Dec 2026): the
 * public (login-free) application form posts here. The deployed
 * Firestore rules deny unauthenticated writes to `institutions/**`
 * (firestore.rules — create/update only if isAuthenticated()), so
 * the form cannot write to Firestore directly. This handler
 * validates, dedupes, assigns the application number and writes
 * via the Firestore REST API with the service-account access token
 * (server/firebaseRestAuth.ts — the same FIREBASE_SERVICE_ACCOUNT env
 * var the /api/admin endpoints already use). No rules change, no
 * auth change.
 *
 * Production counterpart of the Vite dev middleware / standalone
 * server route. The request handling logic lives here and is shared
 * unchanged between all three environments (Vite dev, server.ts,
 * Vercel) — same pattern as server/adminApi.ts.
 *
 * Required environment variable (set in the Vercel project settings):
 *   FIREBASE_SERVICE_ACCOUNT — the full service-account JSON (single line)
 *   for the Firebase project.
 *
 * NOTE: this handler must NOT import client services (services/* other
 * than the import-free identity module). Client services touch
 * import.meta / the Firebase client SDK, which is a load-time
 * SyntaxError when Vercel compiles these functions to CommonJS
 * (the 12 Nov /api/admin 500 fix). The pure helpers live in
 * services/admissionApplicationIdentity.ts, which has no imports.
 * firebase-admin is NOT used here either (it crashes on Vercel CJS —
 * jwks-rsa requires the ESM-only jose package); Firestore writes go
 * through the REST API with a service-account access token instead.
 */
import type { IncomingMessage, ServerResponse } from 'http';
import {
  getServiceAccountCredential,
  resolveProjectId,
  getServiceAccountAccessToken,
} from './firebaseRestAuth.js';
import {
  decideAdmissionApply,
  validateAdmissionPayload,
} from '../services/admissionApplicationIdentity.js';
import { ONLINE_ADMISSION_ENABLED } from '../services/onlineAdmission.js';

// Mirrors CANONICAL_PRIMARY_INSTITUTION_ID
// (services/academicCoreService.ts) — server code must not import
// client services (see header note).
const PRIMARY_INSTITUTION_ID = 'inst_madrasah_primary';

// ---------------------------------------------------------------------------
// Firestore REST field conversion (flat string/boolean records only)
// ---------------------------------------------------------------------------

export function toFirestoreFields(record: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record || {})) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else if (typeof v === 'number') fields[k] = { integerValue: String(Math.trunc(v)) };
    else fields[k] = { stringValue: String(v) };
  }
  return fields;
}

export function fromFirestoreFields(fields: Record<string, any>): Record<string, any> {
  const record: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields || {})) {
    if (!v || typeof v !== 'object') continue;
    if ('stringValue' in v) record[k] = v.stringValue;
    else if ('booleanValue' in v) record[k] = v.booleanValue;
    else if ('integerValue' in v) record[k] = Number(v.integerValue);
    else if ('doubleValue' in v) record[k] = Number(v.doubleValue);
  }
  return record;
}

function firestoreDocPath(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/institutions/${PRIMARY_INSTITUTION_ID}/admissionApplications`;
}

// ---------------------------------------------------------------------------
// Targeted structured query (read reduction, 13 Dec 2026)
//
// Spark quota is 50k reads/day; listing a whole collection per public
// request burned it by morning. runQuery with a field filter reads
// only matching docs. Shared with server/guardianTransportApi.ts.
// Single-field filters need no composite index (Firestore maintains
// single-field indexes automatically); AND of range filters on the
// SAME field is also index-free.
// ---------------------------------------------------------------------------

export interface FirestoreFieldFilter {
  field: string;
  op: 'EQUAL' | 'IN' | 'GREATER_THAN_OR_EQUAL' | 'LESS_THAN';
  values: string[];
}

export async function queryCollectionDocs(
  projectId: string,
  accessToken: string,
  collection: string,
  filters: FirestoreFieldFilter[],
  limit?: number
): Promise<Record<string, any>[]> {
  const fieldFilter = (f: FirestoreFieldFilter) => ({
    fieldFilter: {
      field: { fieldPath: f.field },
      op: f.op,
      value: f.op === 'IN'
        ? { arrayValue: { values: f.values.map((v) => ({ stringValue: v })) } }
        : { stringValue: f.values[0] },
    },
  });
  const structuredQuery: Record<string, any> = {
    from: [{ collectionId: collection }],
  };
  if (filters.length === 1) structuredQuery.where = fieldFilter(filters[0]);
  else if (filters.length > 1) {
    structuredQuery.where = { compositeFilter: { op: 'AND', filters: filters.map(fieldFilter) } };
  }
  if (limit) structuredQuery.limit = limit;
  const parent = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/institutions/${PRIMARY_INSTITUTION_ID}`;
  const res = await fetch(`${parent}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!res.ok) {
    throw new Error(`Firestore query failed (${collection}): ${res.status}`);
  }
  const data: any = await res.json();
  const rows: Record<string, any>[] = [];
  for (const entry of Array.isArray(data) ? data : []) {
    const d = entry?.document;
    if (!d) continue;
    const rec = fromFirestoreFields(d.fields || {});
    const docId = String(d.name || '').split('/').pop() || '';
    rows.push({ ...rec, id: (rec as any).id || docId });
  }
  return rows;
}

/**
 * Only the applications the decision can touch: same guardian phone
 * (dedupe + 5-per-day) in every stored shape, plus this year's
 * application numbers (numbering). Office rows may store the phone
 * as +880…/880… or under `phone`, so query all shapes — still a
 * handful of reads instead of the whole collection.
 */
async function relevantAdmissionApplications(
  projectId: string,
  accessToken: string,
  phone: string,
  year: number
): Promise<Record<string, any>[]> {
  const local = phone.startsWith('0') ? phone.slice(1) : phone;
  const variants = [...new Set([phone, `+880${local}`, `880${local}`, local])];
  const [byGuardianPhone, byPhone, byYear] = await Promise.all([
    queryCollectionDocs(projectId, accessToken, 'admissionApplications', [
      { field: 'guardianPhone', op: 'IN', values: variants },
    ]),
    queryCollectionDocs(projectId, accessToken, 'admissionApplications', [
      { field: 'phone', op: 'IN', values: variants },
    ]),
    queryCollectionDocs(projectId, accessToken, 'admissionApplications', [
      { field: 'applicationNo', op: 'GREATER_THAN_OR_EQUAL', values: [`ADM-${year}-`] },
      { field: 'applicationNo', op: 'LESS_THAN', values: [`ADM-${year + 1}-`] },
    ]),
  ]);
  const byId = new Map<string, Record<string, any>>();
  for (const r of [...byGuardianPhone, ...byPhone, ...byYear]) byId.set(String(r.id), r);
  // decideAdmissionApply reads guardianPhone; office rows may carry it
  // under `phone` only — normalize the shape it sees.
  return [...byId.values()].map((r) => ({ ...r, guardianPhone: r.guardianPhone || r.phone || '' }));
}

async function writeAdmissionApplication(
  projectId: string,
  accessToken: string,
  id: string,
  record: Record<string, any>
): Promise<void> {
  const res = await fetch(`${firestoreDocPath(projectId)}?documentId=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(record) }),
  });
  if (!res.ok) {
    throw new Error(`Firestore write failed: ${res.status}`);
  }
}

function sendJson(res: ServerResponse, status: number, body: Record<string, any>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

export async function handleAdmissionApplyApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed' });
    return;
  }

  // অনলাইন ভর্তি আপাতত বন্ধ (16 Dec 2026) — ফর্ম লুকানো থাকলেও
  // সরাসরি API ডাকলে আবেদন জমা হবে না। চালু করতে
  // services/onlineAdmission.ts-এ ONLINE_ADMISSION_ENABLED = true।
  if (!ONLINE_ADMISSION_ENABLED) {
    sendJson(res, 403, {
      success: false,
      code: 'ONLINE_ADMISSION_CLOSED',
      message: 'অনলাইন ভর্তি আপাতত বন্ধ আছে। ভর্তির জন্য মাদ্রাসার অফিসে যোগাযোগ করুন।',
    });
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });

  req.on('end', async () => {
    try {
      const data = body ? JSON.parse(body) : {};

      const cred = getServiceAccountCredential();
      if (!cred) {
        sendJson(res, 400, {
          success: false,
          code: 'SERVICE_ACCOUNT_REQUIRED',
          message: 'Firebase Service Account is not configured on the server environment.',
        });
        return;
      }
      const projectId = resolveProjectId(cred);
      const accessToken = await getServiceAccountAccessToken(cred);

      const validation = validateAdmissionPayload(data);
      if (!validation.ok || !validation.record) {
        sendJson(res, 400, {
          success: false,
          code: 'VALIDATION_ERROR',
          message: 'Application data is incomplete.',
          errors: validation.errors,
        });
        return;
      }
      const record = validation.record;

      const year = Number(String(record.appliedDate).slice(0, 4)) || new Date().getFullYear();
      const existing = await relevantAdmissionApplications(
        projectId, accessToken, String(record.guardianPhone || ''), year
      );

      // One pure decision over the relevant rows (dedupe → 429 → number) —
      // tested for real in scripts/verify-guardian-admission-2026-12-04.ts.
      const decided = decideAdmissionApply(record as any, existing as any);
      if (decided.decision === 'duplicate') {
        sendJson(res, 409, {
          success: false,
          code: 'DUPLICATE_APPLICATION',
          message: 'This application was already submitted.',
          applicationNo: decided.applicationNo,
        });
        return;
      }
      if (decided.decision === 'too_many') {
        sendJson(res, 429, {
          success: false,
          code: 'TOO_MANY_APPLICATIONS',
          message: 'Too many applications from this phone number today.',
        });
        return;
      }

      const applicationNo = decided.applicationNo;
      const id = `app-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const fullRecord = { ...record, id, applicationNo };
      await writeAdmissionApplication(projectId, accessToken, id, fullRecord);

      sendJson(res, 200, {
        success: true,
        id,
        applicationNo,
        status: 'pending',
      });
    } catch (err: any) {
      console.error('Admission apply failed:', err?.message || err);
      sendJson(res, 500, {
        success: false,
        code: 'ADMISSION_APPLY_FAILED',
        message: 'Could not submit the application — please try again.',
      });
    }
  });
}
