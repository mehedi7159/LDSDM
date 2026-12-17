// Dues page + topbar profile + no home logout (15 Dec 2026, Sagor):
// topbar bell -> profile button (notices door moves into profile),
// dashboard-bottom logout removed (profile keeps it), home dues =
// report summary only, সব দেখুন -> dedicated বকেয়া আদায় page.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// 1. Topbar: palette + profile button, no bell / notifications dropdown.
const topbarStart = src.indexOf('{/* Top bar — sticky with soft blur */}');
const topbar = src.slice(topbarStart, src.indexOf('<main', topbarStart));
check('topbar found', topbar.length > 500);
check('topbar keeps palette', topbar.includes('<Palette'));
check('topbar has profile button', topbar.includes('setShowProfile(true)') && topbar.includes('initialLetter'));
check('topbar has no bell', !topbar.includes('<Bell'));
check('no notifications dropdown state', !src.includes('showNotifications'));

// Notices stay reachable: door inside profile page.
const profile = src.slice(src.indexOf('PROFILE SCREEN'), src.indexOf('STAFF LEAVE REQUEST'));
check('profile page found', profile.length > 1000);
check('notices door inside profile', profile.includes('সর্বশেষ নোটিশ') && profile.includes('mobile_notices'));

// 2. Logout: gone from home bottom, still inside profile.
const home = src.slice(src.indexOf('HOME DASHBOARD'));
check('no logout on home', !home.includes('লগআউট'));
check('logout inside profile', profile.includes('লগআউট / একাউন্ট পরিবর্তন') && profile.includes('logoutAdmin'));

// 3. Home dues = report summary only (principal + cashier), no rows.
check('no top-dues student list on home', !home.includes('topDueProfiles') && !home.includes('সর্বোচ্চ বকেয়া'));
check('no aged rows sliced on home', !/agedRows\.slice\(0, 5\)/.test(home));
check('home buckets kept', home.includes('চলতি মাস') && home.includes('১ মাস আগের') && home.includes('২+ মাস আগের'));
check('home সব দেখুন -> dues page', (home.match(/handleOpenModule\('mobile_dues'\)/g) ?? []).length >= 2);

// 4. Dedicated বকেয়া আদায় page.
check('dues page native module', /NATIVE_MODULES = \[[^\]]*'mobile_dues'/.test(src));
check('dues page label', src.includes("mobile_dues: 'বকেয়া আদায়'"));
const duesPage = src.slice(
  src.indexOf("activeSubModule === 'mobile_dues'"),
  src.indexOf("activeSubModule === 'mobile_notices'")
);
check('dues page rendered', duesPage.length > 1000);
check('dues search', duesPage.includes('duesPageSearch'));
check('dues class chips', duesPage.includes('duesPageClass'));
check('dues sort amount/oldest', duesPage.includes('duesPageSort') && duesPage.includes('সবচেয়ে পুরনো আগে'));
check('dues cards: oldest month + amount', duesPage.includes('সবচেয়ে পুরনো') && duesPage.includes('totalAged'));
check('collect preselected existing flow', duesPage.includes('handleSelectFeeStudent') && duesPage.includes("handleOpenModule('cashier_collect')"));
check('call + SMS + WhatsApp on dues cards', duesPage.includes('callReminderLink') && duesPage.includes('smsReminderLink') && duesPage.includes('buildWhatsAppLink'));
check('dues premium + dark parity', duesPage.includes('premiumCardCls') && duesPage.includes('dark:'));

// 5. Finance page dues door routes to the dues page, no inline list.
const finance = src.slice(
  src.indexOf("activeSubModule === 'mobile_finance'"),
  src.indexOf("activeSubModule === 'mobile_dues'")
);
check('finance page found before dues page', finance.length > 500);
check('finance dues door -> mobile_dues', finance.includes("handleOpenModule('mobile_dues')"));
check('finance has no inline dues list', !finance.includes('agedRows.slice(0, 10)'));

// 6. Dashboard report audit (15 Dec): each report once, none missing.
// Desktop registry sections all represented on mobile home; consciously
// door-only: reports (full MadrasaReports), academic merit/at-risk detail.
const sectionKeys = [...src.matchAll(/data-dashboard-section="([^"]+)"/g)].map(m => m[1]);
check('no duplicate dashboard section keys', new Set(sectionKeys).size === sectionKeys.length);
const registry = ['hero','mobileStats','notices','approvals','tasks','academic','finance','attendance','incomeExpense','feeCollection','reports','doors'];
check('all desktop sections represented', registry.every(k => sectionKeys.includes(k)));
const order = registry.slice(0, 2).concat(['approvals','notices','tasks','attendance','finance','incomeExpense','feeCollection','academic','reports','doors']);
const homeOrder = sectionKeys.filter(k => registry.includes(k));
check('logical order সিদ্ধান্ত→হাজিরা→বকেয়া→মাস→একাডেমিক→দরজা',
  JSON.stringify(homeOrder) === JSON.stringify(['hero','approvals','notices','mobileStats','tasks','attendance','finance','incomeExpense','feeCollection','academic','reports','doors']));
check('marks-entry task present', home.includes('নম্বর এন্ট্রি চলছে'));
check('class-wise attendance present', home.includes('শ্রেণি অনুযায়ী আজকের হাজিরা'));
check('attendance door not finance', !home.includes("আজকের প্রতিবেদন") || home.includes("handleOpenModule('attendance_reports')"));
check('month accounts always visible on mobile', home.includes('এই মাসের হিসাব'));
const feeBlock = home.slice(home.indexOf('data-dashboard-section="feeCollection"'), home.indexOf('data-dashboard-section="academic"'));
check('fee collection: no আজকের আদায় repeat', !feeBlock.includes('আজকের আদায়'));
check('doors: no duplicate প্রাতিষ্ঠানিক tile', !home.includes('প্রাতিষ্ঠানিক রিপোর্ট'));
check('merit + at-risk doors in academic', home.includes('মেধা তালিকা') && home.includes('নজর দেওয়ার তালিকা'));
check('no dead principal diary card', !home.includes('অধ্যক্ষের ডায়েরি'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
