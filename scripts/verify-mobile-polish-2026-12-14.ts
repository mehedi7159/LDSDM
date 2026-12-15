// Mobile home polish (14 Dec 2026, Sagor screenshot): topbar = madrasa
// name only, hero without repeated info, dues card centred, quick-action
// icons in the accent family (not fixed teal on accent tint).
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// Home topbar block (between the home header comment and notifications panel).
const topbarStart = src.indexOf('{/* Top bar — sticky with soft blur */}');
const topbarEnd = src.indexOf('<main', topbarStart);
const topbar = src.slice(topbarStart, topbarEnd);
check('topbar block found', topbar.length > 0);
check('principal topbar shows madrasa name', topbar.includes('schoolProfile.nameBn || schoolProfile.name'));
check('topbar has no role chip / greeting / display name (all roles)',
  !/roleTitleBengali|todayGreeting|displayName/.test(topbar)); // initialLetter = profile button (15 Dec)
check('profile door kept (madrasa name button)', topbar.includes('setShowProfile(true)'));
check('palette + profile kept, no bell', topbar.includes('<Palette') && topbar.includes('initialLetter') && !topbar.includes('<Bell'));

// Hero block.
const heroStart = src.indexOf('data-dashboard-section="hero"');
const heroEnd = src.indexOf('{/* Quick-action tiles', heroStart);
const hero = src.slice(heroStart, heroEnd);
check('hero block found', hero.length > 0);
check('hero: greeting headline, no repeated madrasa name / portal title (all roles)',
  hero.includes('todayGreeting.greeting')
  && !hero.includes('schoolProfile.nameBn')
  && !hero.includes('roleTitleBengali'));
check('hero: no repeating roleBadges chips',
  !hero.includes('roleBadges.map'));
check('hero: meaningful role summary line',
  hero.includes('heroSummaryLine') && src.includes('principalTodayAttendance'));
check('hero keeps accent banner colour', hero.includes('brand-flat'));
check('hero decorative flat shapes, no gradient', hero.includes('rounded-full bg-white/10') && !/gradient/.test(hero));
check('role switcher integrated on banner (white/15 track)', hero.includes('bg-white/15'));

// Quick-action icons follow accent for principal, not fixed teal.
const qaStart = src.indexOf('{/* Quick-action tiles');
const qa = src.slice(qaStart, qaStart + 2600);
check('quick-action icon uses accent colour (all roles)',
  qa.includes('text-[var(--color-brand)]') && !qa.includes('text-teal-600'));

// Stat cards: spanning dues card centred for principal.
const statsStart = src.indexOf('data-dashboard-section="mobileStats"');
const stats = src.slice(statsStart, statsStart + 1400);
check('spanning stat card centred', stats.includes('col-span-2') && stats.includes('text-center'));
check('stat value/label centred on spanning card', /col-span-2[^']*text-center|text-center[^']*col-span-2/.test(stats));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
