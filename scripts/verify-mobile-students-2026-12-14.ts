// Dedicated mobile Students page (14 Dec 2026, Sagor video): directory
// doors with native mobile screens must not open resized desktop pages;
// students page is premium, accent-consistent, no transition ghosting.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// 1. Native routing map for directory tiles with mobile equivalents.
check('native route map exists', src.includes('DIRECTORY_NATIVE_ROUTES'));
// Only students has a true all-students native equivalent. Teacher
// screens (marks/notices/routine/reports) are class-scoped or
// read-only — routing principal there would hide options.
for (const [from, to] of [
  ['students', 'mobile_students'],
] as const) {
  check(`directory ${from} -> ${to}`, new RegExp(`${from}:\\s*'${to}'`).test(src));
}
check('handleOpenModule applies native routes', /DIRECTORY_NATIVE_ROUTES\[rawModuleKey\]/.test(src));

// 2. Students page: premium, dues badge, detail sheet, doors.
const page = src.slice(src.indexOf("activeSubModule === 'mobile_students'"), src.indexOf('PASSTHROUGH (shared desktop modules)'));
check('students page found', page.length > 1000);
check('premium cards on students page', (page.match(/premiumCardCls/g) ?? []).length >= 3);
check('no rainbow chip on students page', !/#dbeafe|blue-500/.test(page));
check('dues badge from due profile', page.includes('dueThisMonth') && page.includes('বকেয়া'));
check('student ID shown', page.includes('studentId'));
check('tap opens detail sheet', page.includes('setSelectedMobileStudent'));
check('detail sheet rendered', src.includes('selectedMobileStudent &&'));
check('WhatsApp door in detail', src.includes('wa.me'));
check('profile door in detail', src.includes("handleOpenModule('student_profile')"));
check('fee collect door in detail', src.includes("handleOpenModule('cashier_collect')"));
check('class chips wrap, no sideways scroll', page.includes('flex flex-wrap') && !page.includes('overflow-x-auto'));

// 3. Accent consistency: premium chip/nav/search follow chosen accent.
const chipDef = src.match(/const premiumIconChipCls = '([^']+)'/)?.[1] ?? '';
check('premium chip follows accent var', chipDef.includes('--color-brand'));
check('nav pill follows accent var', /premium-nav-pill[^"]*--color-brand/.test(src));
check('directory search ring follows accent', !src.includes('focus:border-[#0d9488]'));

// 4. Transition ghosting: sub-module main remounts clean, no stagger.
check('sub-module main keyed by module', /<main key=\{activeSubModule\}/.test(src));
const subMain = src.match(/<main key=\{activeSubModule\}[^>]*>/)?.[0] ?? '';
check('sub-module main has no stagger animation', subMain.length > 0 && !subMain.includes('anim-stagger'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
