#!/usr/bin/env npx tsx
/**
 * verify-admission-scope-2026-12-07.ts — scripted proof for the
 * 7 Dec Problem 1 OAuth scope bug (public admission form never
 * submits: 6 consecutive failures, red banner every time).
 *
 * ROOT CAUSE: server/firebaseRestAuth.ts minted the service-account
 * access token with ONLY the identitytoolkit scope, but the admission
 * handler (server/admissionApi.ts) and the guardian transport
 * (server/guardianTransportApi.ts) use that token for Firestore REST
 * calls, which need the datastore scope. The list call got 403 →
 * 500 ADMISSION_APPLY_FAILED → the public form's generic banner on
 * every attempt. The /api/admin endpoints use the token only for
 * Identity Toolkit calls, so they keep working — the fix must keep
 * the identitytoolkit scope in the same (shared, cached) token.
 *
 * Checks (REAL, stubbed fetch + throwaway RSA key, no network):
 *   (1) the JWT assertion minted for the token exchange carries the
 *       datastore scope (FAILS before the fix).
 *   (2) the same assertion still carries the identitytoolkit scope
 *       (admin endpoints keep working).
 *   (3) the token is returned and cached: two calls → one token
 *       exchange (shared cache intact).
 *   (4) admission + guardian transport handlers both obtain their
 *       token via getServiceAccountAccessToken (statics — the one
 *       fix reaches both broken endpoints).
 *   (5) both handlers call firestore.googleapis.com (statics — why
 *       the datastore scope is needed at all).
 *
 * Run: npx tsx scripts/verify-admission-scope-2026-12-07.ts
 */
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getServiceAccountAccessToken } from '../server/firebaseRestAuth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

const IDENTITYTOOLKIT_SCOPE = 'https://www.googleapis.com/auth/identitytoolkit';
const DATASTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';

async function main(): Promise<void> {
  // Fake service account (throwaway key — only used to sign the JWT
  // the stubbed token endpoint never verifies).
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const cred = {
    client_email: 'scope-test@ldsdmms.iam.gserviceaccount.com',
    private_key: pem,
    project_id: 'ldsdmms',
  };

  // Stub fetch: capture the JWT assertion sent to the token endpoint,
  // answer with a fake access token. Nothing here touches the network.
  let tokenExchangeCalls = 0;
  let capturedAssertion = '';
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: any, opts: any = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) {
      tokenExchangeCalls++;
      capturedAssertion = new URLSearchParams(String(opts?.body || '')).get('assertion') || '';
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'stub-token', expires_in: 3600 }),
        text: async () => '',
      };
    }
    throw new Error(`unexpected fetch: ${u}`);
  };

  console.log('--- Token scope (stubbed fetch, throwaway key) ---');
  const token1 = await getServiceAccountAccessToken(cred);
  const token2 = await getServiceAccountAccessToken(cred);
  const scopes: string[] = (() => {
    const parts = capturedAssertion.split('.');
    if (parts.length !== 3) return [];
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      return typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
    } catch {
      return [];
    }
  })();
  check('(1) minted JWT carries the datastore scope (Firestore REST)', scopes.includes(DATASTORE_SCOPE), `scopes: ${scopes.join(' ')}`);
  check('(2) minted JWT still carries the identitytoolkit scope (admin endpoints)', scopes.includes(IDENTITYTOOLKIT_SCOPE), `scopes: ${scopes.join(' ')}`);
  check('(3) token returned and cached: two calls → one token exchange', token1 === 'stub-token' && token2 === 'stub-token' && tokenExchangeCalls === 1, `calls: ${tokenExchangeCalls}`);

  (globalThis as any).fetch = realFetch;

  console.log('--- One fix reaches both broken endpoints (statics) ---');
  const admission = readSource('server/admissionApi.ts');
  const transport = readSource('server/guardianTransportApi.ts');
  check('(4) admission handler mints its token via getServiceAccountAccessToken', admission.includes('getServiceAccountAccessToken'));
  check('(4) guardian transport mints its token via getServiceAccountAccessToken', transport.includes('getServiceAccountAccessToken'));
  check('(5) admission handler calls firestore.googleapis.com', admission.includes('firestore.googleapis.com'));
  check('(5) guardian transport calls firestore.googleapis.com', transport.includes('firestore.googleapis.com'));

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
