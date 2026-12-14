#!/usr/bin/env npx tsx
/**
 * verify-guardian-gate-2026-12-13.ts — guardian dashboard gate fix.
 *
 * Sagor (13 Dec): clicking around the guardian page opened his full
 * dashboard. That was his principal session's office preview, but the
 * audit found a real gap: 'dashboard' was in the guardian-only allowed
 * tabs, renderContent had no role guard on case 'dashboard', unknown
 * tabs defaulted to Dashboard, and the mobile bounce target stayed
 * 'dashboard'. A guardian session landing on activeTab='dashboard'
 * (persisted tab / bounce / desync) would render the full Dashboard
 * inside the mobile shell.
 *
 * Static checks: gate list, bounce target, render guards, office
 * preview label. Run: npx tsx scripts/verify-guardian-gate-2026-12-13.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

const app = read('App.tsx');
const portals = read('components/portals/PortalsServicesManager.tsx');

// 1. Guardian-only allowed tabs must not include dashboard.
const gateMatch = app.match(/if \(isGuardianOnlySession\) \{\s*return ([^;]+);/);
check('guardian-only gate found', !!gateMatch);
check('guardian-only gate excludes dashboard', !!gateMatch && !gateMatch[1].includes("'dashboard'"), gateMatch?.[1]);
check('guardian-only gate keeps guardian_portal', !!gateMatch && gateMatch[1].includes("'guardian_portal'"));
check('guardian-only gate keeps notice_board + user_settings',
  !!gateMatch && gateMatch[1].includes("'notice_board'") && gateMatch[1].includes("'user_settings'"));
check('guardian-only gate keeps student_profile (own-child tile)',
  !!gateMatch && gateMatch[1].includes("'student_profile'"));

// 2. Bounce target is homeTab at all widths (no desktop-width condition).
check('bounce target not gated on desktop width',
  !/const target = \(isNonAdminRole && isDesktopWidth\(\)/.test(app));
check('bounce target uses homeTab when allowed',
  /const target = \(isNonAdminRole && homeTab !== 'dashboard' && isTabAllowedForUser\(homeTab\)\)/.test(app));
check('home redirect not gated on desktop width',
  !/needsHomeRedirect = isNonAdminRole && activeTab === 'dashboard' && homeTab !== 'dashboard' && isDesktopWidth\(\)/.test(app));

// 3. Render guards: dashboard case + unknown-tab default.
check('dashboard case guarded for guardian self view',
  /case 'dashboard':\s*return isGuardianSelfView \? <GuardianPortal \/> : <Dashboard \/>;/.test(app));
check('unknown-tab default is restricted, not Dashboard',
  !/default: return <Dashboard \/>;/.test(app) && /default:\s*return <AccessRestrictedView/.test(app));

// 4. Office preview label on the guardian preview surface.
check('office preview label present', portals.includes('অফিস প্রিভিউ — অভিভাবক এটা দেখে না'));

console.log(`\n${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
