/**
 * verify-profile-roll-gender-2026-11-28.ts — scripted proof for the
 * 28 Nov 2026 morning-audit small fixes #1 and #2 (Branch:
 * fix/profile-roll-gender-2026-11-28).
 *
 * Audit cases (28 Nov 2026, 07:37, Test and audit chat):
 *   (1) Mim's roll showed four ways — blank on the ID card, '০' in the
 *       dues list, '-' in the student list, '১' in the new profile.
 *       Root cause (code-read, main 2f4d47e): StudentProfileView.tsx
 *       had `currentStudent.rollNumber || currentStudent.roll || '1'`
 *       in 3 places (lines 2169, 2599, 3082). Mim's stored roll is 0,
 *       which is falsy, so the fallback invented '1'. getStudentRoll()
 *       (services/utils.ts:237) already handles this correctly — 0
 *       is not a roll, missing stays missing — but these 3 sites did
 *       not use it. Fix: all 3 sites now use
 *       `getStudentRoll(currentStudent) || '—'`.
 *   (2) Quick profile showed Mim's gender as 'ছাত্র' (wrong) and her
 *       father's name twice. Root cause: StudentProfileModal.tsx:225
 *       showed 'ছাত্র' for anything that is not exactly 'female' —
 *       empty, 'Female', 'মহিলা' all became 'ছাত্র'. And fatherNameBn
 *       was shown under fatherName even when identical. Fix: a
 *       normalised gender map (male/female/other, else '—', never a
 *       default) and the Bn name only when it differs from the main
 *       name (same guard as the guardian line; applied to mother too).
 *
 * What must NOT change: no data, no numbers, no GPA, no PDF/print
 * behaviour, no protected result/marksheet files, no auth/login.
 * These are display-only fixes; Mim's real roll (Class 10, rolls 1–8)
 * is data work for Sagor and is NOT invented here.
 *
 * Checks:
 *   (1) getStudentRoll: roll 0 / '0' / '০' -> '' (never '1').
 *   (2) getStudentRoll: a real roll passes through unchanged.
 *   (3) getStudentRoll: missing roll -> ''.
 *   (4) StudentProfileView: no `|| '1'` roll fallback remains.
 *   (5) StudentProfileView: all 3 roll sites use getStudentRoll.
 *   (6) StudentProfileModal: no default-male gender ternary remains.
 *   (7) StudentProfileModal: genderLabel maps male/female/other/else.
 *   (8) StudentProfileModal: fatherNameBn shown only when different.
 *   (9) StudentProfileModal: motherNameBn shown only when different.
 *   (10) package.json exposes test:profile-roll-gender.
 *
 * Run: npx tsx scripts/verify-profile-roll-gender-2026-11-28.ts
 * (or npm run test:profile-roll-gender).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStudentRoll } from '../services/utils';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
};

console.log('--- getStudentRoll (the shared single source) ---');

check('(1) roll 0 / "0" / "০" is not a roll', () => {
  assert.strictEqual(getStudentRoll({ roll: 0 }), '');
  assert.strictEqual(getStudentRoll({ rollNumber: '0' }), '');
  assert.strictEqual(getStudentRoll({ roll: '০' }), '');
  assert.strictEqual(getStudentRoll({ roll: 0, rollNumber: '5' }), '5');
});

check('(2) a real roll passes through unchanged', () => {
  assert.strictEqual(getStudentRoll({ roll: '7' }), '7');
  assert.strictEqual(getStudentRoll({ rollNumber: '০৭' }), '০৭');
});

check('(3) missing roll stays missing', () => {
  assert.strictEqual(getStudentRoll({}), '');
  assert.strictEqual(getStudentRoll(null), '');
  assert.strictEqual(getStudentRoll(undefined), '');
});

console.log('--- StudentProfileView (roll display) ---');

check('(4) no invented-roll fallback remains', () => {
  const src = readSource('components/StudentProfileView.tsx');
  assert.ok(!src.includes("|| '1'"), 'no || \'1\' fallback may remain in the profile view');
  assert.ok(!src.includes('rollNumber || currentStudent.roll'), 'no raw rollNumber || roll fallback may remain');
});

check('(5) all 3 roll sites use getStudentRoll with a "—" fallback', () => {
  const src = readSource('components/StudentProfileView.tsx');
  const hits = src.split("getStudentRoll(currentStudent) || '—'").length - 1;
  assert.strictEqual(hits, 3, `expected 3 roll sites using getStudentRoll, found ${hits}`);
});

console.log('--- StudentProfileModal (gender + parent names) ---');

check('(6) no default-male gender ternary remains', () => {
  const src = readSource('components/StudentProfileModal.tsx');
  assert.ok(!src.includes("gender === 'female' ?"), 'the old female-or-male ternary must be gone');
});

check('(7) genderLabel maps male/female/other and defaults to "—"', () => {
  const src = readSource('components/StudentProfileModal.tsx');
  assert.ok(src.includes('const genderLabel'), 'genderLabel must exist');
  assert.ok(src.includes("['male', 'm', 'ছাত্র', 'পুরুষ']"), 'male spellings must map to ছাত্র');
  assert.ok(src.includes("['female', 'f', 'ছাত্রী', 'মহিলা']"), 'female spellings must map to ছাত্রী');
  assert.ok(src.includes("['other', 'অন্যান্য']"), 'other must map to অন্যান্য');
  assert.ok(src.includes("return '—';"), 'unrecognised/empty gender must show —');
  assert.ok(src.includes('{genderLabel}'), 'the gender cell must render genderLabel');
});

check('(8) fatherNameBn shown only when it differs from fatherName', () => {
  const src = readSource('components/StudentProfileModal.tsx');
  assert.ok(
    src.includes('student.fatherNameBn && student.fatherNameBn !== student.fatherName'),
    'fatherNameBn needs the differs-from-fatherName guard'
  );
});

check('(9) motherNameBn shown only when it differs from motherName', () => {
  const src = readSource('components/StudentProfileModal.tsx');
  assert.ok(
    src.includes('student.motherNameBn && student.motherNameBn !== student.motherName'),
    'motherNameBn needs the differs-from-motherName guard'
  );
});

check('(10) package.json exposes test:profile-roll-gender', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(
    pkg.scripts?.['test:profile-roll-gender'],
    'tsx scripts/verify-profile-roll-gender-2026-11-28.ts'
  );
});

if (failed > 0) {
  console.log(`\n${failed} check(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`\nAll ${passed} checks passed.`);
