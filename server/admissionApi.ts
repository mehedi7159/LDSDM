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

// Lists EVERY application doc. Follows nextPageToken until the list
// is complete — a single pageSize=500 fetch silently truncated the
// list past 500 docs, and the dedupe / 5-per-day / numbering decisions
// below are all computed from this list (review Important 2).
async function listAdmissionApplications(
  projectId: string,
  accessToken: string
): Promise<Record<string, any>[]> {
  const all: Record<string, any>[] = [];
  let pageToken: string | undefined;
  do {
    const url = `${firestoreDocPath(projectId)}?pageSize=500${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Firestore list failed: ${res.status}`);
    }
    const data: any = await res.json();
    for (const d of data.documents || []) {
      const rec = fromFirestoreFields(d.fields || {});
      const name = String(d.name || '');
      const docId = name.split('/').pop() || '';
      all.push({ ...rec, id: (rec as any).id || docId });
    }
    pageToken = data.nextPageToken as string | undefined;
  } while (pageToken);
  return all;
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

      const existing = await listAdmissionApplications(projectId, accessToken);

      // One pure decision over the full list (dedupe → 429 → number) —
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
