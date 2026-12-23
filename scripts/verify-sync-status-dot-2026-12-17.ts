/**
 * verify-sync-status-dot-2026-12-17.ts — Sagor: no big sync banner;
 * small topbar dot (green synced / yellow syncing / red failed),
 * tap shows last-sync detail. All roles, mobile + desktop.
 * Run: npx tsx scripts/verify-sync-status-dot-2026-12-17.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};
const src = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };

let svc: any = null;
try { svc = await import('../services/syncStatusDot'); } catch { /* RED */ }
check('syncStatusDot service exists', !!svc);

if (svc) {
  const s = svc.syncDotState;
  check('connected+live = green', s('connected', 'live', true) === 'green');
  // 23 Dec 2026: background reconcile with an empty queue is green;
  // anything still queued is yellow (verify-sync-dot-fast-2026-12-23).
  check('syncing+live+queue empty = green', s('syncing', 'live', true, 0) === 'green');
  check('queue pending = yellow', s('connected', 'live', true, 2) === 'yellow');
  check('cache (not yet live) = yellow', s('connected', 'cache', false) === 'yellow');
  check('empty/not hydrated = yellow', s('syncing', 'empty', false) === 'yellow');
  check('error = red', s('error', 'cache', false) === 'red');
  check('offline = red', s('offline', 'cache', false) === 'red');
  check('error wins over live', s('error', 'live', true) === 'red');
}

const gate = src('components/ui/ServerDataGate.tsx');
check('big saved-data banner removed from gate', !gate.includes('সংরক্ষিত তথ্য দেখানো হচ্ছে') && !gate.includes('Showing saved data'));
check('cache branch still renders children', gate.includes("dataSource === 'cache'") && gate.includes('{children}'));

const dot = src('components/ui/SyncStatusDot.tsx');
check('SyncStatusDot component exists', dot.includes('SyncStatusDot'));
check('dot colours green/yellow/red', dot.includes('emerald') && dot.includes('amber') && dot.includes('rose'));
check('yellow pulses while syncing', dot.includes('animate-pulse'));
check('tap popover shows last sync', dot.includes('শেষ সিঙ্ক') && dot.includes('cacheSavedAt'));
check('dot is a real button with aria-label', dot.includes('<button') && dot.includes('aria-label'));

const mobile = src('components/StaffMobileApp.tsx');
const mobileDots = (mobile.match(/<SyncStatusDot/g) || []).length;
check('mobile topbars carry the dot (>=4 headers)', mobileDots >= 4, `found ${mobileDots}`);

const layout = src('components/Layout.tsx');
check('desktop topbar uses SyncStatusDot', layout.includes('<SyncStatusDot'));
check('desktop old blue syncing dot gone', !layout.includes('bg-blue-500 animate-pulse'));

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
