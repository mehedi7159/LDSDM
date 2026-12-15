// Mobile routing audit batch 1 (14 Dec 2026, Sagor videos): every
// principal/admin door must land on its dedicated page, not a generic
// hub. Leave applications get a native page; attendance goes native;
// topbar is premium; only the dashboard hero keeps its colour.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// 1. Native routes: doors with dedicated mobile pages never open the
// resized desktop hub.
for (const [from, to] of [
  ['students', 'mobile_students'],
  ['staff_leaves', 'mobile_leaves'],
  ['attendance', 'teacher_attendance'],
] as const) {
  check(`route ${from} -> ${to}`, new RegExp(`${from}:\\s*'${to}'`).test(src));
}
check('mobile_leaves is a native module', /NATIVE_MODULES = \[[^\]]*'mobile_leaves'/.test(src));
check('mobile_leaves label', src.includes("mobile_leaves: 'ছুটির আবেদন'"));

// 2. Dedicated leave page: pending first, approve/reject via existing
// decideStaffLeave + confirmLeavesCloudSync, honest failure retry.
const leavePage = src.slice(
  src.indexOf("activeSubModule === 'mobile_leaves'"),
  src.indexOf('PASSTHROUGH (shared desktop modules)'),
);
check('leave page exists', leavePage.length > 800);
check('leave page premium cards', (leavePage.match(/premiumCardCls/g) ?? []).length >= 2);
check('leave pending section', leavePage.includes('PENDING') && leavePage.includes('অনুমোদনের অপেক্ষায়'));
check('leave approve action', leavePage.includes("handleLeaveDecisionMobile") && src.includes('decideStaffLeave('));
check('leave confirm sync', src.includes('confirmLeavesCloudSync(next)'));
check('leave applicant/dates/reason shown',
  leavePage.includes('teacherName') && leavePage.includes('startDate') && leavePage.includes('reason'));
// 15 Dec: reject now confirms first (pendingReject), so the literal
// 'REJECTED' moved to the confirm handler; history shows decided rows.
check('leave decided history shown', leavePage.includes('APPROVED') && leavePage.includes('বাতিল') && src.includes("handleLeaveDecisionMobile(r.id, 'REJECTED')"));
check('leave unconfirmed badge', leavePage.includes("isRecordUnconfirmed('staffLeaves'"));

// 3. Attendance native for principal: all classes available, not the
// teacher-scoped empty state.
check('principal attendance all classes',
  /userRole === 'principal'[\s\S]{0,300}classes\.filter/.test(src) || src.includes('attendanceClasses'));

// 4. Topbar premium: madrasa name + role chip in topbar, consistent
// header token, 44px targets, no old blue-grey palette in home header.
const homeHeader = src.slice(src.indexOf('Top bar — sticky'), src.indexOf('<main', src.indexOf('Top bar — sticky')));
check('home topbar found', homeHeader.length > 500);
check('topbar madrasa name', homeHeader.includes('schoolProfile.nameBn'));
check('topbar name only, no role chip (all roles)', !homeHeader.includes('roleTitleBengali') && !homeHeader.includes('displayName'));
check('topbar premium header token', homeHeader.includes('premiumHeaderCls'));
check('topbar no old palette', !homeHeader.includes('#161c2e') && !homeHeader.includes('#e8ecf4'));
check('topbar 44px targets', homeHeader.includes('w-11 h-11'));

// 5. Hero: brand colour banner (previous colour), white text; rest of
// home stays premium calm.
const hero = src.slice(src.indexOf('data-dashboard-section="hero"'), src.indexOf('Quick-action tiles'));
check('hero brand colour', hero.includes('brand-flat'));
check('hero white text', hero.includes('text-white'));
check('hero not premium white card', !hero.includes('premiumCardCls'));

// 6. Audit-found broken doors.
check('profile door passes student id', src.includes('onOpenStudentProfile(String(id))'));
check('fee door preselects student', src.includes('allDuesSummary.profiles.find(x => x.student.id === st.id)'));
check('dashboard tile goes mobile home', src.includes("item.tab === 'dashboard' ? goHome()"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
