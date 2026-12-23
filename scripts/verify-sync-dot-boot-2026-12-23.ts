/**
 * verify-sync-dot-boot-2026-12-23.ts — Sagor (23 Dec night, again):
 * phone app open 30s+, dot still yellow, popover shows a last-sync
 * time. That stamp is written by ANY single feed snapshot applying
 * (even from the persistent cache), so it never proved all 14 feed
 * groups settled — and green required exactly that (cloudHydrated
 * + dataSource 'live'). On a phone the last feed (big marks /
 * attendance applies, empty collections waiting on the server, 28
 * listeners competing) can take far longer than the data the user
 * is already looking at from cache.
 *
 * Fix pinned here: green at boot = saved copy on screen + proven
 * server contact (one getDocFromServer probe; permission-denied
 * also proves the server answered) + queue empty. Background
 * reconcile keeps running and the popover says so, naming the
 * feed groups still settling. Queue non-empty is ALWAYS yellow,
 * error/offline red, a fresh phone with no saved copy stays
 * yellow until hydrated. The write gate is untouched: hydration
 * still requires every feed settled before any cloud write.
 * Run: npx tsx scripts/verify-sync-dot-boot-2026-12-23.ts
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
check('syncStatusDot service loads', !!svc);

if (svc) {
  const s = svc.syncDotState;
  const boot = { hasCache: true, serverContact: true };
  // --- boot green, honestly ---
  check('boot: cache + server contact + queue0, not hydrated = green',
    s('syncing', 'cache', false, 0, boot) === 'green');
  check('boot: cache but NO server contact yet = yellow',
    s('syncing', 'cache', false, 0, { hasCache: true, serverContact: false }) === 'yellow');
  check('fresh phone: no cache, server contact, not hydrated = yellow',
    s('syncing', 'empty', false, 0, { hasCache: false, serverContact: true }) === 'yellow');
  check('boot: queue pending = yellow even with cache + contact (never false green)',
    s('connected', 'cache', false, 2, boot) === 'yellow');
  check('boot: error = red even with cache + contact',
    s('error', 'cache', false, 0, boot) === 'red');
  check('boot: offline = red even with cache + contact',
    s('offline', 'cache', false, 0, boot) === 'red');
  check('no boot opts = old behaviour (cache not hydrated = yellow)',
    s('connected', 'cache', false, 0) === 'yellow');
  // --- regressions from PR #167 ---
  check('hydrated + live + queue0 = green', s('connected', 'live', true, 0) === 'green');
  check('hydrated + live + queue = yellow', s('connected', 'live', true, 1) === 'yellow');

  // --- unsettled feed naming ---
  check('feed groups exported (14 groups)', Array.isArray(svc.SYNC_FEED_GROUPS) && svc.SYNC_FEED_GROUPS.length === 14,
    `found ${svc.SYNC_FEED_GROUPS?.length}`);
  check('every feed group has a Bangla label',
    (svc.SYNC_FEED_GROUPS || []).every((g: any) => g.key && /[ঀ-৿]/.test(g.bn || '')));
  if (typeof svc.unsettledFeedKeys === 'function') {
    const allTrue = Object.fromEntries(svc.SYNC_FEED_GROUPS.map((g: any) => [g.key, true]));
    check('all settled = no unsettled keys', svc.unsettledFeedKeys(allTrue).length === 0);
    check('one unsettled feed is named',
      JSON.stringify(svc.unsettledFeedKeys({ ...allTrue, marks: false })) === '["marks"]');
    check('missing flag counts as unsettled',
      svc.unsettledFeedKeys({}).length === 14);
  } else {
    check('unsettledFeedKeys exported', false);
  }
}

// --- wiring ---
const ctx = src('context/AppContext.tsx');
check('server-contact probe uses getDocFromServer (cache cannot fake it)',
  ctx.includes('getDocFromServer'));
check('permission-denied counts as server answering',
  /permission-denied/.test(ctx) && ctx.includes('setServerContact'));
check('context exposes serverContact + unsettledFeeds',
  ctx.includes('serverContact') && ctx.includes('unsettledFeeds'));
check('unsettled list refreshed from the settled flags',
  ctx.includes('unsettledFeedKeys'));
check('write gate untouched: queue-only while not hydrated',
  /queueOnlyWhileCached[\s\S]{0,200}cloudHydratedRef\.current/.test(ctx));
check('hydration still requires every feed settled',
  /maybeSetHydrated[\s\S]{0,400}allCollectionsSettled\(\)/.test(ctx));
check('no meritOrder import snuck in', !ctx.includes('meritOrder'));

const dot = src('components/ui/SyncStatusDot.tsx');
check('dot passes serverContact + cache presence to syncDotState',
  /syncDotState\([\s\S]{0,200}serverContact/.test(dot) && dot.includes('hasCache'));
check('popover says background reconcile is still running',
  dot.includes('মিলিয়ে নেওয়া চলছে'));
check('popover names feeds still settling',
  dot.includes('unsettledFeeds') && dot.includes('মিলিয়ে নেওয়া বাকি'));

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
