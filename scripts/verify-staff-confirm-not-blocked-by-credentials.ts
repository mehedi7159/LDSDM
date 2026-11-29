#!/usr/bin/env npx tsx
/**
 * verify-staff-confirm-not-blocked-by-credentials.ts
 *
 * Batch D (29 Nov 2026) — the teacher amber badge did NOT clear on its
 * own live (TEST teacher 10:29: badge still there at 15/60/120s;
 * cleared only after a manual Retry ~10:32). Root cause: the staff
 * cloud confirm could not START until the login-credential work
 * finished — addTeacher awaited provisionStaffFirebaseUser (a network
 * Auth call with no timeout) before returning, and StaffManager only
 * called confirmStaffCloudSync after addTeacher resolved. Same
 * serialization in updateTeacher (awaited syncStaffCredentialToFirebase).
 *
 * The fix: addTeacher / updateTeacher return the credential work as a
 * promise (provisioningPromise / credentialPromise) and return
 * immediately after the local apply; StaffManager starts the confirm
 * AT ONCE and awaits the credential promise only for the toast, so the
 * toast still never claims the login account was created before
 * provisioning actually succeeds (25 Oct 2026 truthfulness rule).
 *
 * Usage: npx tsx scripts/verify-staff-confirm-not-blocked-by-credentials.ts
 * (package.json: test:staff-confirm-not-blocked-by-credentials)
 * Exit code 0 when all checks pass, 1 otherwise.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const ROOT = process.cwd();

function readSource(rel: string): string {
  return readFileSync(`${ROOT}/${rel}`, 'utf8');
}

let passed = 0;
let total = 0;
function check(name: string, cond: boolean) {
  total += 1;
  assert.equal(cond, true, `(${total}) ${name}`);
  console.log(`ok (${total}) ${name}`);
  passed += 1;
}

const appContext = readSource('context/AppContext.tsx');
const staffManager = readSource('components/staff/StaffManager.tsx');
const mobileApp = readSource('components/StaffMobileApp.tsx');
const pkg = JSON.parse(readSource('package.json'));

// Slice out the addTeacher / updateTeacher function bodies (top-level
// const ... = async ... up to the next top-level const at column 0).
function sliceFn(src: string, name: string): string {
  const start = src.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `${name} not found`);
  const rest = src.slice(start);
  const next = rest.indexOf('\n  const ', 1);
  return next >= 0 ? rest.slice(0, next) : rest;
}

const addTeacher = sliceFn(appContext, 'addTeacher');
const updateTeacher = sliceFn(appContext, 'updateTeacher');

// (1) addTeacher returns the provisioning as a promise, and does NOT
// await it before returning the next lists.
check(
  'addTeacher returns provisioningPromise (credential work as a promise)',
  addTeacher.includes('provisioningPromise'),
);
check(
  'addTeacher does not await provisionStaffFirebaseUser before returning',
  !addTeacher.includes('await provisionStaffFirebaseUser'),
);
check(
  'addTeacher return type carries provisioningPromise, not a provisioning string',
  /provisioningPromise:\s*Promise<'synced' \| 'skipped' \| 'failed'>/.test(appContext),
);

// (2) updateTeacher returns the credential sync as a promise.
check(
  'updateTeacher returns credentialPromise (credential work as a promise)',
  updateTeacher.includes('credentialPromise'),
);
check(
  'updateTeacher return type carries credentialPromise',
  /credentialPromise:\s*Promise<StaffCredentialSyncStatus>/.test(appContext),
);

// (3) StaffManager add handler: the confirm starts at once with the
// next lists; the provisioning promise is awaited only for the toast.
check(
  'staff add handler starts confirmStaffCloudSync with the next lists',
  staffManager.includes('confirmStaffCloudSync(addRes.nextTeachers, addRes.nextUsers)'),
);
check(
  'staff add handler awaits provisioningPromise (for the toast only)',
  staffManager.includes('addRes.provisioningPromise'),
);
check(
  'staff add handler no longer reads addRes.provisioning as a string',
  !staffManager.includes('addRes.provisioning ==='),
);

// (4) StaffManager edit handler: same decoupling for the credential sync.
check(
  'staff edit handler starts confirmStaffCloudSync with the next lists',
  staffManager.includes('confirmStaffCloudSync(sync.nextTeachers, sync.nextUsers)'),
);
check(
  'staff edit handler awaits credentialPromise (for the toast only)',
  staffManager.includes('sync.credentialPromise'),
);
check(
  'staff edit handler no longer reads sync.status as the awaited result',
  !staffManager.includes('sync.status ==='),
);

// (5) Toast truthfulness kept: the provisioning outcome still decides
// the login-account clause of the toast.
check(
  'add toast still derives its login-account clause from the provisioning outcome',
  staffManager.includes("provisioning === 'synced'"),
);

// (6) Other callers unaffected: they use only nextTeachers / nextUsers /
// error, never the credential outcome.
check(
  'mobile profile edit still confirms with res.nextTeachers/res.nextUsers',
  mobileApp.includes('confirmStaffCloudSync(res.nextTeachers, res.nextUsers)'),
);
check(
  'quick-approve still uses updateResult.nextTeachers/nextUsers/error',
  staffManager.includes('updateResult.nextTeachers') &&
    staffManager.includes('updateResult.nextUsers') &&
    staffManager.includes('updateResult.error'),
);

// (7) The script is registered.
check(
  'package.json exposes test:staff-confirm-not-blocked-by-credentials',
  typeof pkg.scripts?.['test:staff-confirm-not-blocked-by-credentials'] === 'string',
);

console.log(`\nverify-staff-confirm-not-blocked-by-credentials: ${passed}/${total} GREEN`);
