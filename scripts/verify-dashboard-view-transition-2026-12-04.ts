#!/usr/bin/env npx tsx
/**
 * verify-dashboard-view-transition-2026-12-04.ts — scripted proof for the
 * Dashboard view-transition (Branch: ui/dashboard-view-transition-2026-12-04).
 *
 * Sagor asked (4 Dec 2026, main chat) whether his system can have the
 * smooth circular-wipe page transitions from a finance-dashboard reel
 * (React + View Transition API). Answer: yes — same stack, platform API,
 * no new dependency. Dashboard first, one page at a time, per his rule.
 *
 * Change (smallest complete):
 *   - services/viewTransition.ts (new): switchTabWithTransition wraps a
 *     tab switch in document.startViewTransition with a ~250ms
 *     clip-path circle wipe from the clicked tab; instant fallback
 *     when the API is missing or prefers-reduced-motion is set.
 *   - App.tsx: handleLayoutTabChange goes through the helper (scroll-
 *     to-top runs inside the update, so the new snapshot is at top).
 *   - components/Layout.tsx: handleTabClick passes the clicked tab's
 *     centre as the wipe origin (13 onClick sites; 3 onSelect sites
 *     have no event, so they fall back to screen centre).
 *   - index.html: default cross-fade off on ::view-transition-old/
 *     new(root), so the old page stays put under the wipe.
 *
 * Deliberately NOT done: firestore.rules, main_store, auth/login,
 * public portal, result/marksheet files, fee/marks logic — all
 * untouched. StaffMobileApp keeps its own instant switching (its
 * tabs never go through App.tsx's handler). Sub-tabs inside
 * managers and programmatic setActiveTab calls stay instant.
 *
 * Follow-up (4 Dec 2026, same day): Dashboard return landed ~600px
 * down. Root cause — the desktop app scrolls inside Layout's
 * <main className="flex-1 overflow-auto">, not the window (the
 * shell is h-screen overflow-hidden), so window.scrollTo(0, 0)
 * never moved the real scroll position, and <main> keeps its
 * scrollTop across tab switches. Fix: id="ldsdm-main" on Layout's
 * <main>; App.tsx scrolls that container AND the window (mobile
 * scrolls the window — StaffMobileApp's window.scrollTo calls
 * stay load-bearing, so the window call must not be dropped).
 *
 * Checks:
 *   (1) Supported browser: update runs inside startViewTransition.
 *   (2) Wipe starts at the clicked origin, ~250ms, ease-out, on
 *       ::view-transition-new(root).
 *   (3) End radius covers the farthest corner.
 *   (4) No origin: wipe starts at the screen centre.
 *   (5) No startViewTransition: update runs at once, no transition.
 *   (6) prefers-reduced-motion: update runs at once, no transition.
 *   (7) App.tsx wires the Layout tab handler through the helper.
 *   (8) Layout passes the clicked tab's centre as the wipe origin.
 *   (9) index.html disables the default cross-fade on old/new(root).
 *   (10) package.json exposes test:dashboard-view-transition.
 *   (11) Layout's <main> carries id="ldsdm-main" (the real scroll
 *       container on desktop).
 *   (12) App.tsx scrolls #ldsdm-main on tab change, from both call
 *       sites (transition update + activeTab effect).
 *   (13) App.tsx still scrolls the window too (mobile path kept).
 *
 * Run: npx tsx scripts/verify-dashboard-view-transition-2026-12-04.ts
 * (or npm run test:dashboard-view-transition).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { switchTabWithTransition } from '../services/viewTransition';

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
    console.log(`FAIL - ${name}: ${e?.message ?? e}`);
  }
}

// Minimal DOM stand-in: the helper only touches document, window,
// matchMedia, startViewTransition, ready and documentElement.animate.
function stubDom(opts: { hasApi: boolean; reducedMotion: boolean }) {
  const animateCalls: any[][] = [];
  let transitionStarted = false;
  (globalThis as any).window = {
    innerWidth: 1000,
    innerHeight: 800,
    matchMedia: (q: string) => ({ matches: opts.reducedMotion, media: q }),
  };
  (globalThis as any).document = {
    documentElement: {
      animate: (...args: any[]) => {
        animateCalls.push(args);
        return {};
      },
    },
    ...(opts.hasApi
      ? {
          startViewTransition: (cb: () => void) => {
            transitionStarted = true;
            cb();
            return { ready: Promise.resolve() };
          },
        }
      : {}),
  };
  return { animateCalls, isTransitionStarted: () => transitionStarted };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

console.log('--- wipe behaviour (stubbed DOM) ---');

await check('(1) supported browser: update runs inside startViewTransition', async () => {
  const dom = stubDom({ hasApi: true, reducedMotion: false });
  let ran = 0;
  switchTabWithTransition(() => { ran++; }, { x: 100, y: 100 });
  await tick();
  assert.strictEqual(ran, 1, 'the update must run exactly once');
  assert.ok(dom.isTransitionStarted(), 'startViewTransition must be used when available');
});

await check('(2) wipe starts at the clicked origin, ~250ms, ease-out, on ::view-transition-new(root)', async () => {
  const dom = stubDom({ hasApi: true, reducedMotion: false });
  switchTabWithTransition(() => {}, { x: 100, y: 100 });
  await tick();
  assert.strictEqual(dom.animateCalls.length, 1, 'one clip-path animation must be started');
  const [keyframes, options] = dom.animateCalls[0];
  assert.deepStrictEqual(keyframes.clipPath[0], 'circle(0px at 100px 100px)', 'wipe must start as a point at the clicked tab');
  assert.strictEqual(options.duration, 250, 'wipe must be ~250ms');
  assert.strictEqual(options.easing, 'ease-out', 'wipe must ease out');
  assert.strictEqual(options.pseudoElement, '::view-transition-new(root)', 'wipe must animate the new snapshot');
});

await check('(3) end radius covers the farthest corner', async () => {
  const dom = stubDom({ hasApi: true, reducedMotion: false });
  switchTabWithTransition(() => {}, { x: 100, y: 100 });
  await tick();
  const endFrame: string = dom.animateCalls[0][0].clipPath[1];
  const m = endFrame.match(/^circle\(([\d.]+)px at 100px 100px\)$/);
  assert.ok(m, `end frame must be a circle at the origin, got ${endFrame}`);
  const expected = Math.hypot(Math.max(100, 900), Math.max(100, 700));
  assert.ok(Math.abs(Number(m![1]) - expected) < 0.01, `end radius must reach the farthest corner (${expected}), got ${m![1]}`);
});

await check('(4) no origin: wipe starts at the screen centre', async () => {
  const dom = stubDom({ hasApi: true, reducedMotion: false });
  switchTabWithTransition(() => {});
  await tick();
  assert.strictEqual(dom.animateCalls.length, 1, 'one clip-path animation must be started');
  assert.deepStrictEqual(dom.animateCalls[0][0].clipPath[0], 'circle(0px at 500px 400px)', 'no origin must mean screen centre (1000x800)');
});

await check('(5) no startViewTransition: update runs at once, no transition', async () => {
  const dom = stubDom({ hasApi: false, reducedMotion: false });
  let ran = 0;
  switchTabWithTransition(() => { ran++; }, { x: 100, y: 100 });
  await tick();
  assert.strictEqual(ran, 1, 'the update must still run');
  assert.ok(!dom.isTransitionStarted(), 'no transition must start without the API');
  assert.strictEqual(dom.animateCalls.length, 0, 'no animation must start without the API');
});

await check('(6) prefers-reduced-motion: update runs at once, no transition', async () => {
  const dom = stubDom({ hasApi: true, reducedMotion: true });
  let ran = 0;
  switchTabWithTransition(() => { ran++; }, { x: 100, y: 100 });
  await tick();
  assert.strictEqual(ran, 1, 'the update must still run');
  assert.ok(!dom.isTransitionStarted(), 'no transition must start with reduced motion');
  assert.strictEqual(dom.animateCalls.length, 0, 'no animation must start with reduced motion');
});

console.log('--- wiring ---');

await check('(7) App.tsx wires the Layout tab handler through the helper', () => {
  const src = readSource('App.tsx');
  assert.ok(src.includes("import { switchTabWithTransition, type ViewTransitionOrigin } from './services/viewTransition';"), 'App.tsx must import the helper');
  assert.ok(src.includes('const handleLayoutTabChange = (tab: string, origin?: ViewTransitionOrigin) => {'), 'the handler must accept the wipe origin');
  assert.ok(src.includes('switchTabWithTransition(() => {'), 'the handler must go through the helper');
  assert.ok(src.includes('scrollPageToTop();'), 'scroll-to-top must run inside the update, so the new snapshot is at top');
});

await check('(8) Layout passes the clicked tab centre as the wipe origin', () => {
  const src = readSource('components/Layout.tsx');
  assert.ok(src.includes('setActiveTab: (tab: string, origin?: ViewTransitionOrigin) => void;'), 'the prop type must carry the origin');
  assert.ok(src.includes('const handleTabClick = (itemId: string, event?: React.MouseEvent) => {'), 'the click handler must take the event');
  assert.ok(src.includes('event?.currentTarget.getBoundingClientRect()'), 'the origin must come from the clicked tab element');
  assert.ok(src.includes('onClick={(e) => handleTabClick('), 'onClick sites must pass the event through');
  const onSelectKept = (src.match(/onSelect: \(\) => handleTabClick\(/g) ?? []).length;
  assert.strictEqual(onSelectKept, 3, 'the 3 onSelect sites (no event) must stay as-is');
});

await check('(9) index.html disables the default cross-fade on old/new(root)', () => {
  const src = readSource('index.html');
  assert.ok(src.includes('::view-transition-old(root),'), 'old(root) rule must exist');
  assert.ok(src.includes('::view-transition-new(root) {'), 'new(root) rule must exist');
  assert.ok(src.includes('animation: none;'), 'the default cross-fade must be off');
});

await check('(10) package.json exposes test:dashboard-view-transition', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.strictEqual(pkg.scripts?.['test:dashboard-view-transition'], 'tsx scripts/verify-dashboard-view-transition-2026-12-04.ts');
});

console.log('--- Dashboard-return scroll (4 Dec follow-up) ---');

await check('(11) Layout\'s <main> carries id="ldsdm-main"', () => {
  const src = readSource('components/Layout.tsx');
  assert.ok(src.includes('<main id="ldsdm-main"'), 'Layout\'s <main> must carry the scroll-target id');
});

await check('(12) App.tsx scrolls #ldsdm-main from both tab-change sites', () => {
  const src = readSource('App.tsx');
  assert.ok(src.includes("document.getElementById('ldsdm-main')?.scrollTo(0, 0);"), 'the helper must scroll the Layout main container');
  const calls = (src.match(/scrollPageToTop\(\);/g) ?? []).length;
  assert.strictEqual(calls, 2, `scrollPageToTop() must be called from both sites (transition update + activeTab effect), got ${calls}`);
});

await check('(13) App.tsx still scrolls the window too (mobile path)', () => {
  const src = readSource('App.tsx');
  const wins = (src.match(/window\.scrollTo\(0, 0\);/g) ?? []).length;
  assert.strictEqual(wins, 1, `exactly one window.scrollTo must remain (inside the helper, for mobile), got ${wins}`);
});

if (failed > 0) {
  console.log(`\n${failed} check(s) FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`\nAll ${passed} checks passed.`);
