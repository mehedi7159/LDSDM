/**
 * Read-reduce batch 2 (13 Dec 2026): boot/reload reads.
 * Static checks:
 * 1. Firestore persistent local cache enabled (multi-tab) — repeat
 *    loads serve listeners from IndexedDB, server reads only changed
 *    docs instead of ~3,500 docs per reload.
 * 2. Public feed: no duplicate getDoc beside the onSnapshot listener
 *    (was 2 reads of public_portal per public load).
 * 3. rbac getAllInstitutionMembers dedupes concurrent calls.
 * 4. No server list-all collection reads remain.
 */
import { readFileSync, readdirSync } from 'fs';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('  ok', name); }
  else { fail++; console.log('  FAIL', name); }
};

const firebase = readFileSync('services/firebase.ts', 'utf8');
check('persistentLocalCache imported', /persistentLocalCache/.test(firebase));
check('persistentMultipleTabManager used', /persistentMultipleTabManager/.test(firebase));
check('localCache passed to initializeFirestore', /localCache\s*:/.test(firebase));
check('long polling kept', /experimentalForceLongPolling/.test(firebase));

const app = readFileSync('context/AppContext.tsx', 'utf8');
const publicFeed = app.slice(app.indexOf('const startPublicFeed'), app.indexOf('const hasLocalAppSession'));
check('public feed found', publicFeed.length > 0);
check('public feed has no duplicate getDoc', !/getDoc\(publicDocRef\)/.test(publicFeed));
check('public feed listener remains', /onSnapshot\(/.test(publicFeed));
check('public feed missing-doc fallback remains', /fallbackToMainStore\(\)/.test(publicFeed));

const rbac = readFileSync('services/rbac.ts', 'utf8');
check('rbac in-flight dedupe present', /membersInFlight/.test(rbac));

const serverFiles = readdirSync('server').filter(f => f.endsWith('.ts'));
const serverSrc = serverFiles.map(f => readFileSync(`server/${f}`, 'utf8')).join('\n');
check('no server list-all collection GET', !/documents\?pageSize|listCollectionIds/.test(serverSrc));

console.log(`\nread-reduce2: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
