/**
 * verify-sync-dot-fast-2026-12-23.ts — Sagor (23 Dec night): phone
 * yellow dot stays 30s-1min after save, PC is fast. Causes pinned:
 * 1. Dot ignored the pending queue and stayed yellow while the
 *    background auto-sync merely reconciled (cloudStatus 'syncing'),
 *    long after the save itself was confirmed and the queue empty.
 *    Green now = hydrated + live + queue empty + no error/offline.
 *    Queue non-empty is ALWAYS yellow (never false green), error red.
 * 2. Remote snapshot echoes re-ran the full auto-sync diff on slow
 *    phones: isRemoteUpdateRef cleared on a 400ms timer, but the
 *    render+effect on a phone lands after that. The flag is now
 *    consumed by the auto-sync effect itself, and a pending local
 *    push cancelled by the effect cleanup is rescheduled, not lost.
 * 3. diffChangedRecords stable-stringified every record of every
 *    field on every auto-sync (marks alone ~3.5k). Identical object
 *    reference = identical record, skip the stringify.
 * Run: npx tsx scripts/verify-sync-dot-fast-2026-12-23.ts
 */
import { readFileSync } from 'node:fs';
import { syncDotState } from '../services/syncStatusDot';
import { diffChangedRecords } from '../services/deltaRecords';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};
const src = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };

// --- dot honesty ---
check('connected+live+hydrated+queue0 = green', syncDotState('connected', 'live', true, 0) === 'green');
check('background reconcile (syncing)+live+hydrated+queue0 = green', syncDotState('syncing', 'live', true, 0) === 'green');
check('queue pending = yellow even when connected', syncDotState('connected', 'live', true, 2) === 'yellow');
check('queue pending = yellow while syncing', syncDotState('syncing', 'live', true, 1) === 'yellow');
check('not hydrated yet = yellow (initial load honest)', syncDotState('syncing', 'cache', false, 0) === 'yellow');
check('cache source = yellow even if hydrated flag set', syncDotState('connected', 'cache', true, 0) === 'yellow');
check('error = red, queue or not', syncDotState('error', 'live', true, 0) === 'red' && syncDotState('error', 'live', true, 3) === 'red');
check('offline = red', syncDotState('offline', 'live', true, 0) === 'red');

// --- diff fast path keeps exact behaviour ---
const a = { id: '1', marks: 40, nested: { cq: 30, mcq: 10 } };
const b = { id: '2', marks: 55 };
const key = (r: any) => String(r.id);
check('same references = no delta', diffChangedRecords([a, b], [a, b], key).length === 0);
check('same array reference = no delta', diffChangedRecords([a, b], [a, b], key).length === 0);
check('new ref, same content = no delta', diffChangedRecords([a], [{ ...a, nested: { ...a.nested } }], key).length === 0);
check('new ref, changed content = delta', diffChangedRecords([a], [{ ...a, marks: 41 }], key).length === 1);
check('brand-new record = delta', diffChangedRecords([a], [a, { id: '3', marks: 1 }], key).length === 1);
check('trashed record never diffs back', diffChangedRecords([], [a], key, new Set(['1'])).length === 0);

// --- wiring ---
const dot = src('components/ui/SyncStatusDot.tsx');
check('dot reads pendingSyncCount from context', dot.includes('pendingSyncCount'));
check('dot passes queue count to syncDotState', /syncDotState\([^)]*pendingSyncCount/.test(dot));
check('popover says how many are still to go', dot.includes('cloud-এ যাওয়া বাকি'));

const ctx = src('context/AppContext.tsx');
check('remote flag no longer cleared on 400ms timer', !/isRemoteUpdateRef\.current = false;\s*\}, 400\)/.test(ctx));
check('auto-sync effect consumes the remote flag', /if \(isRemoteUpdateRef\.current\) \{\s*isRemoteUpdateRef\.current = false;/.test(ctx));
check('pending local push survives a remote echo (dirty ref)', ctx.includes('localSyncDirtyRef'));
check('no meritOrder import snuck in', !ctx.includes('meritOrder') && !dot.includes('meritOrder'));

console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
