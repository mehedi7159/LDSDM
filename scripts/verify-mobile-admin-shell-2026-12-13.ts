#!/usr/bin/env npx tsx
/**
 * verify-mobile-admin-shell-2026-12-13.ts — Batch 1 mobile parity.
 *
 * Sagor (13 Dec): principal AND admin mobile view must contain
 * everything desktop has, mobile-compatible, no redirect.
 * Static coverage check (cloud browser is 1919px; mobile <768px
 * cannot render there): every desktop Layout associatedTab must have
 * a mobile door in StaffMobileApp (directory tile / bottom nav /
 * more sheet / header), plain admin must enter the mobile shell,
 * superadmin_audit must be super-admin gated, directory must search.
 *
 * Run: npx tsx scripts/verify-mobile-admin-shell-2026-12-13.ts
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

const layout = read('components/Layout.tsx');
const mobile = read('components/StaffMobileApp.tsx');
const app = read('App.tsx');

// Desktop tabs: every associatedTabs entry in Layout mainMenuItems.
const desktopTabs = new Set<string>();
for (const m of layout.matchAll(/associatedTabs:\s*\[([\s\S]*?)\]/g)) {
  for (const t of m[1].matchAll(/'([a-z_]+)'/g)) desktopTabs.add(t[1]);
}
check('desktop tabs parsed', desktopTabs.size >= 50, `got ${desktopTabs.size}`);

// Mobile doors: directory tiles, more-sheet moduleKeys, bottom-nav targets.
const doors = new Set<string>();
for (const m of mobile.matchAll(/(?:tab|moduleKey|targetModule):\s*'([a-z_]+)'/g)) doors.add(m[1]);
// Aliases / indirect doors that reach the same screen as desktop:
// staff directory = user_roles/staff_roles; backup opens Settings>Backup.
if (doors.has('staff')) { doors.add('user_roles'); doors.add('staff_roles'); }
if (/onOpenSettingsSubTab\?\.\('backup'\)|onOpenSettingsSubTab\('backup'\)/.test(mobile)) doors.add('backup_recovery');

const missing = [...desktopTabs].filter(t => !doors.has(t));
check('every desktop tab has a mobile door', missing.length === 0, `missing: ${missing.join(', ')}`);
check('student_profile door', doors.has('student_profile'));
check('dashboard door', doors.has('dashboard'));
check('user_settings door', doors.has('user_settings'));

// Plain admin enters the admin-tier mobile shell; desktop unchanged.
check('admin-tier mobile condition includes isAdmin', /isAdminTierMobile[\s\S]{0,400}isAdmin/.test(app));
check('shell renders for admin-tier', /isNonAdminRole \|\| isAdminTierMobile/.test(app));
check('desktop Layout kept for admin-tier', /isNonAdminRole && !isAdminTierMobile/.test(app));
check('mobile home maps admin to principal home', /'admin'[\s\S]{0,80}return 'principal'|isAdmin[\s\S]{0,40}return 'principal'/.test(mobile));

// superadmin_audit: tile exists but only behind isSuperAdmin.
const auditIdx = mobile.indexOf("tab: 'superadmin_audit'");
check('superadmin_audit tile exists', auditIdx > -1);
check('superadmin_audit gated by isSuperAdmin',
  auditIdx > -1 && /isSuperAdmin/.test(mobile.slice(Math.max(0, auditIdx - 400), auditIdx)));

// Bottom nav: সব মডিউল opens directory directly for principal/admin.
check('bottom nav has সব মডিউল item', /id: 'all_modules', label: 'সব মডিউল'/.test(mobile));
check('bottom nav all_modules opens directory', /nav\.id === 'all_modules'[\s\S]{0,300}setShowAllModules\(true\)/.test(mobile));

// Directory search filters tiles.
check('directory search state', /moduleSearch/.test(mobile));
check('directory search filters items', /moduleSearch[\s\S]{0,200}\.filter\(/.test(mobile));

// Module header shows module name, not role title.
check('module header shows module label', /activeModuleLabel/.test(mobile));

// Backup tile routes via settings sub-tab (no principal bounce).
check('backup routes via settings sub-tab', /onOpenSettingsSubTab/.test(mobile) && /'backup'/.test(mobile));
check('App passes onOpenSettingsSubTab to StaffMobileApp', /<StaffMobileApp[\s\S]{0,400}onOpenSettingsSubTab/.test(app));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
