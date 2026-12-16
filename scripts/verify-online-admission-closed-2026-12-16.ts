// Online admission paused (16 Dec 2026 evening): Sagor is not running
// the online admission system for now — keep it inactive, delete
// nothing. One flag (ONLINE_ADMISSION_ENABLED) gates every public
// entry point + the server endpoint; flipping it re-enables all.
// Office admission / applications office pages / guardian flows stay.
// Run: npx tsx scripts/verify-online-admission-closed-2026-12-16.ts
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};

// --- single flag, import-free (server-safe), currently off ---
check('flag module exists', existsSync(join(root, 'services/onlineAdmission.ts')));
const flag = existsSync(join(root, 'services/onlineAdmission.ts'))
  ? read('services/onlineAdmission.ts') : '';
check('ONLINE_ADMISSION_ENABLED = false', /export const ONLINE_ADMISSION_ENABLED\s*=\s*false/.test(flag));
check('flag module has no imports (server-safe)', !/^\s*import\s/m.test(flag));
check('Bengali comment explains re-enable', flag.includes('অনলাইন ভর্তি') && flag.includes('true'));

// --- App.tsx: entry points only wired when enabled ---
const app = read('App.tsx');
check('App imports the flag', app.includes("from './services/onlineAdmission'"));
check('App passes onAdmissionApply only when enabled',
  (app.match(/onAdmissionApply=\{ONLINE_ADMISSION_ENABLED \? \(\) => setUnauthScreen\('admission'\) : undefined\}/g) || []).length >= 3);
check('App never passes admission handler unconditionally',
  !app.includes("onAdmissionApply={() => setUnauthScreen('admission')}"));
check('admission screen still routed (closed page, not deleted)',
  app.includes("unauthScreen === 'admission'") && app.includes('PublicAdmissionForm'));

// --- Landing: admission card hidden without handler ---
const landing = read('components/LandingView.tsx');
check('landing admission card conditional on handler',
  /CARD 4: ADMISSION[\s\S]{0,400}\{onAdmissionApply && \(/.test(landing));

// --- AuthPage: link already conditional on handler (unchanged) ---
const auth = read('components/AuthPage.tsx');
check('login admission link conditional on handler', auth.includes('{onAdmissionApply && ('));

// --- Public form: honest closed page when disabled, form code kept ---
const form = read('components/PublicAdmissionForm.tsx');
check('form imports the flag', form.includes("from '../services/onlineAdmission'"));
check('closed page text', form.includes('অনলাইন ভর্তি আপাতত বন্ধ আছে'));
check('closed page gated on flag', /if \(!ONLINE_ADMISSION_ENABLED\)/.test(form));
check('form code kept for re-enable', form.includes("fetch('/api/admission/apply'"));

// --- Server: endpoint rejects while closed, logic kept ---
const srv = read('server/admissionApi.ts');
check('server imports the flag', srv.includes("from '../services/onlineAdmission.js'"));
check('server rejects when closed', srv.includes('ONLINE_ADMISSION_CLOSED') && /if \(!ONLINE_ADMISSION_ENABLED\)/.test(srv));
check('server write logic kept', srv.includes('writeAdmissionApplication'));

// --- office / guardian untouched ---
const office = read('components/students/AdmissionApplicationManager.tsx');
check('office applications page intact', office.includes('deleteAdmissionApplication('));
check('mobile admissions tile intact', read('components/StaffMobileApp.tsx').includes('mobile_admissions'));

// --- real handler behaviour: POST is rejected while closed ---
const { handleAdmissionApplyApi } = await import('../server/admissionApi');
let status = 0; let payload: any = null;
const mockRes: any = {
  statusCode: 0,
  setHeader() {},
  end(body: string) { status = this.statusCode; payload = JSON.parse(body); },
};
await handleAdmissionApplyApi({ method: 'POST', on() {} } as any, mockRes);
check('POST /api/admission/apply → 403 ONLINE_ADMISSION_CLOSED',
  status === 403 && payload?.success === false && payload?.code === 'ONLINE_ADMISSION_CLOSED',
  `got ${status} ${JSON.stringify(payload)}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
