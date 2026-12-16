// Scroll smoothness + dashboard report diversity (16 Dec 2026, Sagor
// video + voice): cards overlapped/ghosted while scrolling; dashboard
// was mostly finance reports — varied real-data reports wanted.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// A. Scroll: no transform entrance on home/module lists (late-mounting
// sections re-ran fadeUp mid-scroll = overlap/ghosting in the video).
check('no translateY entrance keyframe', !src.includes('translateY(10px)'));
check('no anim-stagger on mains', !/className="flex-1[^"]*anim-stagger/.test(src));
check('no backdrop-blur-xl chrome', !src.includes('backdrop-blur-xl'));
check('reduced-motion respected', src.includes('prefers-reduced-motion'));

// B. Varied reports on principal home, each once.
const home = src.slice(src.indexOf('HOME DASHBOARD'));
for (const marker of ['attendanceTrend', 'peopleToday', 'seatAim', 'presentReports']) {
  check(`section ${marker} once`, (home.match(new RegExp(`data-dashboard-section="${marker}"`, 'g')) ?? []).length === 1);
}
check('7-day attendance trend from records', src.includes('principalReportExtras') && src.includes('trend7'));
check('staff present/leave today', src.includes('staffPresentToday'));
check('routine classes today count', src.includes('routineTodayCount'));
check('admission trend this month', src.includes('admissionsThisMonth'));
check('merit top + at-risk from marks', src.includes('meritTop') && src.includes('atRiskCount'));
check('seat aim 30 per class bars', home.includes('seatAim') && src.includes('aim: 30') && home.includes('আসন পূরণ'));
check('seat totals filled/empty/over/below', src.includes('seatFilled') && src.includes('seatEmpty') && src.includes('seatOver') && src.includes('seatBelowAim'));
check('seat door classes page', home.includes("handleOpenModule('mobile_classes')"));
check('no future projections', !src.includes('nextYearEstimate') && !src.includes('collectionProjected') && !home.includes('সামনের দিকে') && !home.includes('(ধারণা)'));
check('present reports kept', home.includes('chronicAbsentees') && home.includes('gpaDelta') && home.includes('dataHealth'));
check('lower cards brand bars not fixed teal', !home.includes('bg-teal-500'));
// Finance compact: today's report no longer leads with money trio.
const todayCard = home.slice(home.indexOf('data-dashboard-section="attendance"'), home.indexOf('data-dashboard-section="finance"'));
check('today card not money-led', !todayCard.includes('todayIncome') && !todayCard.includes('cashierNet'));
check('today card shows people picture', todayCard.includes('staffPresentToday') || todayCard.includes('principalReportExtras'));
// Doors from new cards.
check('trend door attendance reports', home.includes("handleOpenModule('attendance_reports')"));
check('people door staff', home.includes("handleOpenModule('staff')") || home.includes("handleOpenModule('mobile_staff')"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
