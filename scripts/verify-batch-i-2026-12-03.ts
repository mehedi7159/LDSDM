#!/usr/bin/env npx tsx
/**
 * verify-batch-i-2026-12-03.ts — scripted proof for the 3 Dec 2026
 * morning-audit problems 1–3 (Batch I, branch fix/batch-i-2026-12-03).
 *
 * Diagnosis (code-read; full note:
 *   files/LDSDM-audit-2026-12-03-three-problems-diagnosis.md):
 *   Bug 1 — the header "নতুন নোটিশ" button did not vanish: it lives
 *     only on Reports pages and PageHeader renders children
 *     unconditionally. The page was scrolled down and there is no
 *     scroll-to-top on tab change anywhere in App.tsx / Layout.tsx /
 *     ReportsSettingsManager.tsx (scrollTo exists only in
 *     StaffMobileApp.tsx), so native scroll restoration left the hero
 *     + button above the viewport after reload/navigation.
 *   Bug 2 — fee badges + filter row never failed to load: the dues
 *     directory sits behind two tab states that reset on every load
 *     (StudentFeeCollection activeSubTab defaults 'collect',
 *     FinanceManager activeTab defaults 'overview'). A fresh load
 *     always lands on Finance overview; the directory needs two
 *     clicks. StudentCard has no fee badge at all, by construction —
 *     that is a separate feature needing Sagor's yes, NOT built here.
 *   Bug 3 — ID-card expiry is one page-level state shared by every
 *     card; the default can never return blank. The only path to a
 *     blank মেয়াদ is the editable free-text input being cleared by
 *     hand. Azizul's blank ID is real: the card prints
 *     student.studentId raw with no fallback (ID card :269, admit
 *     :325, testimonial :373). Assigning missing IDs is a data job
 *     needing Sagor's per-item decision — never invented here.
 *
 * Fix:
 *   1 — scrollPageToTop() in the existing [activeTab] effect
 *       (PR #92 helper: window.scrollTo alone was a no-op — desktop
 *       scroll lives on Layout <main> — so both call sites use the
 *       helper; exactly one literal window.scrollTo lives inside it).
 *   2 — remember the last Finance tab + fee sub-tab in localStorage
 *       (keys ldsdm-finance-tab / ldsdm-fee-subtab, same ldsdm-
 *       prefix as the existing UI prefs) and restore on mount; the
 *       FinanceManager initialTab sync must not overwrite the
 *       restored tab on mount — it applies only when initialTab
 *       actually changes (Finance ↔ Financial Reports switch).
 *   3 — render student.studentId || '—' at the three card sites and
 *       validUntil || defaultIdCardValidity(academicYears) for the
 *       expiry; the মেয়াদ input restores the default on blur when
 *       left empty, so the field is non-blankable.
 *
 * Deliberately NOT done: no StudentCard fee badge (needs Sagor's
 * yes); no IDs invented or assigned; no auth/login, no Firestore
 * rules, no result/marksheet files touched; no new component.
 *
 * Checks:
 *   (1) App.tsx scrolls to top in the [activeTab] effect.
 *   (2) Both tab-switch scrolls call scrollPageToTop() — the
 *       [activeTab] effect AND the transition handler; exactly one
 *       literal window.scrollTo may appear, inside the helper.
 *   (3) FinanceManager restores the saved tab on mount.
 *   (4) FinanceManager persists the tab on change.
 *   (5) FinanceManager initialTab sync does not overwrite on mount.
 *   (6) StudentFeeCollection restores the saved sub-tab on mount.
 *   (7) StudentFeeCollection persists the sub-tab on change.
 *   (8) Saved tab values are validated against the known unions.
 *   (9) All three ID render sites show '—' when the ID is missing.
 *   (10) Expiry render falls back to the computed default.
 *   (11) The মেয়াদ input restores the default on blur when empty.
 *   (12) package.json exposes test:batch-i-2026-12-03.
 *
 * Run: npx tsx scripts/verify-batch-i-2026-12-03.ts
 * (or npm run test:batch-i-2026-12-03).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e: any) {
    failed++;
    console.log(`FAIL - ${name}: ${e?.message || e}`);
  }
}

console.log('--- Fix 1: scroll to top on tab change ---');

await check('(1) App.tsx scrolls to top in the [activeTab] effect', () => {
  const src = readSource('App.tsx');
  const start = src.indexOf('useEffect(() => {');
  assert.ok(start > -1, 'an effect must exist');
  // The profile-id cleanup effect is the one keyed on [activeTab].
  const effectStart = src.indexOf("if (activeTab !== 'student_profile')");
  assert.ok(effectStart > -1, 'the [activeTab] effect must exist');
  const effectEnd = src.indexOf('}, [activeTab]);', effectStart);
  assert.ok(effectEnd > effectStart, 'the [activeTab] effect must close');
  const body = src.slice(effectStart, effectEnd);
  // 4 Dec 2026 (PR #92): both call sites now use the scrollPageToTop()
  // helper (window.scrollTo alone was a no-op — desktop scroll lives
  // on Layout <main>). The effect must call the helper.
  assert.ok(body.includes('scrollPageToTop()'), 'the [activeTab] effect must scroll to top');
});

await check('(2) both tab-switch scrolls use the helper; one window.scrollTo inside it', () => {
  const src = readSource('App.tsx');
  const count = (src.match(/window\.scrollTo\(0, 0\)/g) || []).length;
  // 4 Dec 2026 (PR #92): the two tab-switch scrolls (the [activeTab]
  // effect + handleLayoutTabChange's switchTabWithTransition callback)
  // both call scrollPageToTop(); exactly one literal window.scrollTo
  // may exist, inside that helper. No other scrollTo may appear.
  assert.strictEqual(count, 1, 'exactly one window.scrollTo(0, 0) must exist in App.tsx (inside scrollPageToTop)');
  // The definition is `const scrollPageToTop = () => {` (no parens
  // after the name), so the call count is the two call sites only.
  const helperCalls = (src.match(/scrollPageToTop\(\)/g) || []).length;
  assert.ok(helperCalls >= 2, `scrollPageToTop() must be called at both tab-switch sites, found ${helperCalls}`);
  assert.ok(src.includes('const scrollPageToTop ='), 'the scrollPageToTop helper must exist');
  assert.ok(src.includes('switchTabWithTransition(() => {'), 'the transition tab-switch handler must exist');
});

console.log('--- Fix 2: remember the last Finance tab + sub-tab ---');

await check('(3) FinanceManager restores the saved tab on mount', () => {
  const src = readSource('components/FinanceManager.tsx');
  assert.ok(src.includes('ldsdm-finance-tab'), 'the finance tab key must exist');
  const init = src.indexOf('useState<FinanceTab>(');
  assert.ok(init > -1, 'activeTab state must exist');
  const initBody = src.slice(init, src.indexOf('\n', init) + 400);
  assert.ok(
    initBody.includes('localStorage') || src.slice(init, init + 600).includes('readSavedFinanceTab'),
    'activeTab must initialise from localStorage',
  );
  assert.ok(src.includes('?? initialTab') || src.includes('|| initialTab'), 'a missing saved tab must fall back to initialTab');
});

await check('(4) FinanceManager persists the tab on change', () => {
  const src = readSource('components/FinanceManager.tsx');
  const persist = src.indexOf('localStorage.setItem(FINANCE_TAB_KEY, activeTab)');
  assert.ok(persist > -1, 'activeTab must be saved to localStorage under the finance tab key');
  const effectStart = src.lastIndexOf('useEffect(() => {', persist);
  assert.ok(effectStart > -1 && effectStart < persist, 'the save must live in an effect');
  const effectEnd = src.indexOf('}, [activeTab]);', persist);
  assert.ok(effectEnd > persist, 'the save effect must depend on activeTab');
});

await check('(5) FinanceManager initialTab sync does not overwrite on mount', () => {
  const src = readSource('components/FinanceManager.tsx');
  const syncStart = src.indexOf('setActiveTab(initialTab)');
  assert.ok(syncStart > -1, 'the initialTab sync must still exist');
  const guard = src.slice(Math.max(0, syncStart - 400), syncStart);
  assert.ok(
    guard.includes('initialTabRef') || guard.includes('prevInitialTab') || guard.includes('!== initialTab'),
    'the sync must be guarded so it only applies when initialTab actually changes',
  );
});

await check('(6) StudentFeeCollection restores the saved sub-tab on mount', () => {
  const src = readSource('components/finance/StudentFeeCollection.tsx');
  assert.ok(src.includes('ldsdm-fee-subtab'), 'the fee sub-tab key must exist');
  const init = src.indexOf('useState<');
  assert.ok(init > -1, 'activeSubTab state must exist');
  const initBody = src.slice(init, init + 600);
  assert.ok(
    initBody.includes('localStorage') || initBody.includes('readSavedFeeSubTab'),
    'activeSubTab must initialise from localStorage',
  );
  assert.ok(initBody.includes("'collect'"), 'a missing saved sub-tab must fall back to collect');
});

await check('(7) StudentFeeCollection persists the sub-tab on change', () => {
  const src = readSource('components/finance/StudentFeeCollection.tsx');
  const persist = src.indexOf('localStorage.setItem(FEE_SUBTAB_KEY, activeSubTab)');
  assert.ok(persist > -1, 'activeSubTab must be saved to localStorage under the fee sub-tab key');
  const effectEnd = src.indexOf('}, [activeSubTab]);', persist);
  assert.ok(effectEnd > persist, 'the save effect must depend on activeSubTab');
});

await check('(8) saved tab values are validated against the known unions', () => {
  const fm = readSource('components/FinanceManager.tsx');
  assert.ok(
    fm.includes("'overview'") && fm.includes("'student-fee'") && fm.includes("'reports'"),
    'FinanceManager must list the valid finance tabs for validation',
  );
  const sfc = readSource('components/finance/StudentFeeCollection.tsx');
  assert.ok(
    sfc.includes("'dues'") && sfc.includes("'salary-bridge'") && sfc.includes("'class-breakdown'") && sfc.includes("'history'"),
    'StudentFeeCollection must list the valid sub-tabs for validation',
  );
});

console.log('--- Fix 3: ID card fallbacks ---');

await check("(9) all three ID render sites show '—' when the ID is missing", () => {
  const src = readSource('components/StudentIDCardGenerator.tsx');
  // 4 Dec 2026 (Batch J): the fallback is now whitespace-proof —
  // (student.studentId || '').trim() || '—' — count both forms.
  const fallbackCount = (src.match(/student\.studentId \|\| '—'/g) || []).length
    + (src.match(/\(student\.studentId \|\| ''\)\.trim\(\) \|\| '—'/g) || []).length;
  assert.ok(fallbackCount >= 3, `at least 3 studentId fallbacks must exist, found ${fallbackCount}`);
  assert.ok(!src.includes('{student.studentId}</strong>'), 'no bare {student.studentId} render must remain');
});

await check('(10) expiry render falls back to the computed default', () => {
  const src = readSource('components/StudentIDCardGenerator.tsx');
  assert.ok(
    src.includes('{validUntil || defaultIdCardValidity(academicYears)}'),
    'the expiry must render validUntil || defaultIdCardValidity(academicYears)',
  );
});

await check('(11) the মেয়াদ input restores the default on blur when empty', () => {
  const src = readSource('components/StudentIDCardGenerator.tsx');
  const inputStart = src.indexOf('value={validUntil}');
  assert.ok(inputStart > -1, 'the মেয়াদ input must exist');
  const inputBlock = src.slice(inputStart, inputStart + 500);
  assert.ok(inputBlock.includes('onBlur'), 'the মেয়াদ input must have an onBlur handler');
  assert.ok(inputBlock.includes('defaultIdCardValidity(academicYears)'), 'onBlur must restore the computed default');
});

await check('(12) package.json exposes test:batch-i-2026-12-03', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts?.['test:batch-i-2026-12-03'], 'tsx scripts/verify-batch-i-2026-12-03.ts');
});

if (failed > 0) {
  console.log(`\n${failed} check(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`\nAll ${passed} checks passed.`);
