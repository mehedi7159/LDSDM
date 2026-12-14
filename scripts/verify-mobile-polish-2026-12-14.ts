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
const topbarEnd = src.indexOf('{showNotifications && (', topbarStart);
const topbar = src.slice(topbarStart, topbarEnd);
check('topbar block found', topbar.length > 0);
check('principal topbar shows madrasa name', topbar.includes('schoolProfile.nameBn || schoolProfile.name'));
check('principal topbar has no role chip / greeting / display name',
  topbar.includes("userRole === 'principal' ? (")
  && !topbar.slice(topbar.indexOf("userRole === 'principal' ? ("), topbar.indexOf(') : (', topbar.indexOf("userRole === 'principal' ? (")))
    .match(/roleTitleBengali|todayGreeting|displayName/));
check('profile door kept (small avatar button)', topbar.includes('setShowProfile(true)') && topbar.includes('initialLetter'));
check('palette + bell kept', topbar.includes('<Palette') && topbar.includes('<Bell'));

// Hero block.
const heroStart = src.indexOf('data-dashboard-section="hero"');
const heroEnd = src.indexOf('{/* Quick-action tiles', heroStart);
const hero = src.slice(heroStart, heroEnd);
check('hero block found', hero.length > 0);
const principalHero = hero.slice(
  hero.indexOf("userRole === 'principal' ? ("),
  hero.indexOf('\n        ) : (', hero.indexOf("userRole === 'principal' ? (")));
check('principal hero: greeting headline, no repeated madrasa name / portal title',
  principalHero.includes('todayGreeting.greeting')
  && !principalHero.includes('schoolProfile.nameBn')
  && !principalHero.includes('roleTitleBengali'));
check('principal hero: no repeating roleBadges chips',
  !principalHero.includes('roleBadges.map'));
check('principal hero: meaningful summary line (students + attendance state)',
  hero.includes('জন শিক্ষার্থী') && hero.includes('principalTodayAttendance'));
check('hero keeps accent banner colour', hero.includes('brand-flat'));
check('hero decorative flat shapes, no gradient', hero.includes('rounded-full bg-white/10') && !/gradient/.test(hero));
check('role switcher integrated on banner (white/15 track)', hero.includes('bg-white/15'));

// Quick-action icons follow accent for principal, not fixed teal.
const qaStart = src.indexOf('{/* Quick-action tiles');
const qa = src.slice(qaStart, qaStart + 2600);
check('principal quick-action icon uses accent colour',
  qa.includes("userRole === 'principal' ? 'text-[var(--color-brand)]'"));

// Stat cards: spanning dues card centred for principal.
const statsStart = src.indexOf('data-dashboard-section="mobileStats"');
const stats = src.slice(statsStart, statsStart + 1400);
check('spanning stat card centred', stats.includes('col-span-2') && stats.includes('text-center'));
check('stat value/label centred on spanning card', /col-span-2[^']*text-center|text-center[^']*col-span-2/.test(stats));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
