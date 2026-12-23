/**
 * verify-pwa-update-check-fast-2026-12-23.ts — Sagor 23 Dec:
 * "Je button er maddome notun update ase. Oita late kore ase"
 * (the new-update button appears late).
 *
 * Root cause: index.tsx only asked the registration to check for an
 * update on visibilitychange/focus and on a 30-minute timer — never
 * on load — so a deploy made while the app sat open could wait up to
 * 30 minutes before the button showed. The updatefound watcher also
 * attached via a one-shot getRegistration() that could resolve
 * before the plugin's registration existed, missing the event.
 *
 * Fix: check on load (serviceWorker.ready), on visibility/focus
 * (kept), and every 60 s while visible; watcher attaches through
 * serviceWorker.ready so it can never miss the registration; a
 * waiting worker found by any check announces the button. Still no
 * auto-reload: registerType stays 'prompt', reload only on tap.
 *
 * Run: npx tsx scripts/verify-pwa-update-check-fast-2026-12-23.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail?: string) {
  checks++;
  if (cond) console.log(`  PASS: ${name}`);
  else { failures++; console.log(`  FAIL: ${name}${detail ? ` — ${detail}` : ''}`); }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const boot = fs.readFileSync(path.join(root, 'index.tsx'), 'utf8');
const vite = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');

// Fast periodic check, not 30 minutes.
check('update-check interval is 60s', /PWA_UPDATE_CHECK_INTERVAL_MS\s*=\s*60_?000/.test(boot));
check('old 30-minute interval gone', !/30\s*\*\s*60_?000/.test(boot));
check('interval timer runs the check', /setInterval\(/.test(boot) && boot.includes('PWA_UPDATE_CHECK_INTERVAL_MS'));

// Check on load + foreground returns (kept).
check('check on load via serviceWorker.ready', /serviceWorker\.ready/.test(boot));
check('visibilitychange check kept', boot.includes("addEventListener('visibilitychange'"));
check('focus check kept', boot.includes("addEventListener('focus'"));
check('check calls registration.update()', /\.update\(\)/.test(boot));

// Watcher cannot miss the registration / waiting worker.
check('updatefound watcher kept', boot.includes("addEventListener('updatefound'"));
check('waiting worker announces button', /registration\.waiting/.test(boot) && boot.includes('notifyUpdateReady'));

// No auto-reload regression: prompt mode, reload only via button tap.
check("registerType still 'prompt'", vite.includes("registerType: 'prompt'"));
check('no skipWaiting in PWA config', !/skipWaiting\s*:\s*true/.test(vite));
check('controllerchange reload still stamp-guarded', boot.includes('PWA_RELOAD_STAMP_KEY'));

console.log(failures === 0 ? `\nALL ${checks} PWA-UPDATE-CHECK CHECKS PASS` : `\n${failures}/${checks} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
