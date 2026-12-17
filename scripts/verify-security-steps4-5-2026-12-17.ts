/**
 * Security steps 4-5 verify (17 Dec 2026): rules text + role registry logic.
 * No emulator in this repo — this asserts the rules file carries every
 * intended gate and the pure role-doc builder behaves. Live publish +
 * TEST-account checks remain Sagor-gated (see plan).
 */
import { readFileSync } from 'node:fs';
import { buildStaffRoleDoc, staffRoleDocId, TEACHER_WRITE_COLLECTIONS, CASHIER_WRITE_COLLECTIONS } from '../services/staffRoles';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); };

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const has = (s: string) => rules.includes(s);

// Step 4
ok('main_store not world-readable', !/main_store \{[^}]*allow read: if true/.test(rules));
ok('main_store principal/owner', has('match /institution/main_store') && /main_store \{[^}]*isPrincipalOrOwner\(\)/.test(rules));
ok('public_portal read public, write principal/owner', /public_portal \{[^}]*allow read: if true;[^}]*allow create, update: if isPrincipalOrOwner\(\)/.test(rules));
ok('snapshot delete owner only', /cloud_snapshots\/\{snapshotId\} \{[^}]*allow delete: if isSuperAdmin\(\)/.test(rules));
ok('no authenticated delete anywhere', !rules.includes('allow delete: if isAuthenticated'));

// Step 5
ok('principal email recognised', has("authEmail() == 'ldsdm.2003@gmail.com'"));
ok('owner email recognised', has("authEmail() == 'mehedihasansagor26@gmail.com'"));
ok('staffRoles registry match', has('match /institutions/{institutionId}/staffRoles/{email}'));
ok('staffRoles write principal/owner only', /staffRoles\/\{email\} \{[^}]*allow create, update: if isPrincipalOrOwner\(\)/.test(rules));
ok('role lookup via get()', has('exists(path)') && has("get(path).data.get('roles', [])"));
ok('collection write gate', has('allow create, update: if canWriteCollection(institutionId, collectionName)'));
ok('read stays authenticated', /collectionName\}\/\{docId\} \{\s*allow read: if isAuthenticated\(\)/.test(rules));
for (const c of TEACHER_WRITE_COLLECTIONS) ok(`teacher can write ${c}`, rules.includes(`'${c}'`));
for (const c of CASHIER_WRITE_COLLECTIONS) ok(`cashier can write ${c}`, rules.includes(`'${c}'`));
ok('teacher list excludes transactions', !TEACHER_WRITE_COLLECTIONS.includes('transactions' as never));
ok('cashier list excludes marks', !CASHIER_WRITE_COLLECTIONS.includes('marks' as never));
ok('default deny tail', has('match /{document=**}') && has('allow read, create, update, delete: if false'));

// Role doc builder
ok('doc id lowercases', staffRoleDocId('  Teacher@Example.COM ') === 'teacher@example.com');
ok('teacher doc', JSON.stringify(buildStaffRoleDoc({ email: 'T@x.com', role: 'teacher', status: 'active' } as never)) === JSON.stringify({ email: 't@x.com', roles: ['teacher'] }));
ok('multi-role union', (buildStaffRoleDoc({ email: 'a@x.com', role: 'accountant', additionalRoles: ['teacher'], status: 'active' } as never)?.roles || []).join(',') === 'accountant,teacher');
ok('guardian excluded', buildStaffRoleDoc({ email: 'g@x.com', role: 'guardian', status: 'active' } as never) === null);
ok('inactive excluded', buildStaffRoleDoc({ email: 't@x.com', role: 'teacher', status: 'blocked' } as never) === null);
ok('no email excluded', buildStaffRoleDoc({ role: 'teacher', status: 'active' } as never) === null);

// Wiring
const cc = readFileSync(new URL('../services/cloudConfirm.ts', import.meta.url), 'utf8');
ok('staff save syncs role docs', cc.includes('await syncStaffRoleDocs(safeUsers)'));
const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
ok('principal backfill wired', ctx.includes('staffRolesBackfilledRef') && ctx.includes('syncStaffRoleDocs(users)'));

console.log(`\nsecurity-steps4-5: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
