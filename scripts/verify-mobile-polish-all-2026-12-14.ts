// Same mobile design system for every role (14 Dec 2026, Sagor):
// principal polish must not leave teacher/cashier/staff/guardian on the
// old topbar/hero/cards. Static checks over StaffMobileApp + RosterCard.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
const roster = readFileSync(new URL('../components/attendance/RosterCard.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

const slice = (from: string, to: string) => {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a);
  return a < 0 || b < 0 ? '' : src.slice(a, b);
};

// Topbar: madrasa name only for every role; palette + bell stay.
const topbar = slice('{/* Top bar — sticky with soft blur */}', '<main');
check('topbar block found', topbar.length > 0);
check('topbar has no role branch', !topbar.includes("userRole === 'principal'"));
check('topbar shows madrasa name as profile door',
  topbar.includes('schoolProfile.nameBn || schoolProfile.name') && topbar.includes('setShowProfile(true)'));
check('topbar has no avatar/display name/role chip/greeting',
  !/displayName|roleTitleBengali|todayGreeting/.test(topbar)); // initialLetter = profile button (15 Dec)
check('topbar keeps palette + profile, no bell', topbar.includes('<Palette') && topbar.includes('initialLetter') && !topbar.includes('<Bell'));

// Hero: one accent banner for every role, role-appropriate summary.
const hero = slice('data-dashboard-section="hero"', '{/* Quick-action tiles');
check('hero block found', hero.length > 0);
check('hero has no role branch', !hero.includes("userRole === 'principal' ? ("));
check('hero is accent banner with greeting headline',
  hero.includes('brand-flat') && hero.includes('todayGreeting.greeting') && hero.includes('todayGreeting.fullDateText'));
check('hero has no repeated madrasa name/portal title/badges',
  !/schoolProfile\.nameBn|roleTitleBengali|roleBadges\.map/.test(hero));
check('hero summary is role-appropriate',
  hero.includes('heroSummaryLine')
  && src.includes("userRole === 'teacher'")
  && src.includes('classStudents.length')
  && src.includes('cashierFigures.todayIncome')
  && src.includes('guardianChildren'));
check('guardian summary stays child-scoped (own children only)',
  /guardianChildren[^;]*nameBn|guardianChildren[^;]*classLevel/.test(src));
check('role switcher integrated on banner (white/15 track)', hero.includes('bg-white/15'));

// Quick actions + stats: premium for every role, accent icons.
const qa = slice('{/* Quick-action tiles', '{/* PRINCIPAL needs-attention');
check('quick actions premium card + accent icon for all roles',
  qa.includes('premiumCardCls') && qa.includes('premiumIconChipCls')
  && qa.includes('text-[var(--color-brand)]')
  && !qa.includes("userRole === 'principal'")
  && !qa.includes('text-teal-600'));
const stats = slice('data-dashboard-section="mobileStats"', "{/* PRINCIPAL today's tasks");
check('stat cards premium + centred wide card for all roles',
  stats.includes('premiumCardCls') && stats.includes('premiumNumberCls')
  && stats.includes('premiumSectionLabelCls')
  && stats.includes('col-span-2') && stats.includes('text-center')
  && !stats.includes("userRole === 'principal'") && !stats.includes('cardCls'));

// Page/card tokens: no old blue-grey surfaces left in the mobile app.
check('no old page background anywhere in StaffMobileApp',
  !src.includes('bg-[#f4f6fb] dark:bg-[#0e1220]'));
check('cardCls unified with premium card token',
  /const cardCls = premiumCardCls;/.test(src));
check('attendance card unified with premium card',
  roster.includes("dark:bg-[#161d1a]") && roster.includes('rounded-[20px]')
  && !roster.includes('dark:bg-[#161c2e]'));

// Shared chrome consistency.
check('bottom nav premium pill', src.includes('premium-nav-pill'));
check('directory premium page + header',
  slice('ALL MODULES DIRECTORY', 'PROFILE SCREEN').includes('premiumPageCls'));
check('module header premium + module label',
  slice('SUB-MODULE SCREENS', 'TEACHER: DAILY ATTENDANCE').includes('premiumHeaderCls')
  && src.includes('activeModuleLabel'));

// Guardian doors unchanged: only portal/profile module keys.
const parentActions = slice("} else if (userRole === 'parent') {\n      // All three data actions", "if (userRole === 'principal') {");
check('guardian quick actions stay child-scoped doors',
  parentActions.length > 0
  && (parentActions.match(/moduleKey: 'guardian_portal'/g) || []).length === 3
  && parentActions.includes("moduleKey: 'student_profile'")
  && !/moduleKey: '(results|attendance|finance|students)'/.test(parentActions));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
