// Mobile batch 2 (14 Dec 2026, Sagor): ফি/হিসাব, নোটিশ, শিক্ষক তালিকা
// + অনুমোদন — dedicated native pages, no resized desktop hub.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// 1. Native routes: directory/home doors land on dedicated pages.
for (const [from, to] of [
  ['finance', 'mobile_finance'],
  ['notice_board', 'mobile_notices'],
  ['staff', 'mobile_staff'],
  ['user_roles', 'mobile_staff'],
] as const) {
  check(`route ${from} -> ${to}`, new RegExp(`${from}:\\s*'${to}'`).test(src));
}
for (const m of ['mobile_finance', 'mobile_notices', 'mobile_staff']) {
  check(`${m} is a native module`, new RegExp(`NATIVE_MODULES = \\[[^\\]]*'${m}'`).test(src));
}
check('native labels', src.includes("mobile_finance: 'হিসাব ও ফি'")
  && src.includes("mobile_notices: 'নোটিশ বোর্ড'")
  && src.includes("mobile_staff: 'শিক্ষক ও কর্মী'"));

// Page slices (each native page block, before passthrough).
const page = (key: string) => {
  const start = src.indexOf(`activeSubModule === '${key}'`);
  const end = src.indexOf('PASSTHROUGH (shared desktop modules)');
  return start >= 0 && end > start ? src.slice(start, end) : '';
};
const finance = page('mobile_finance');
const notices = page('mobile_notices');
const staff = page('mobile_staff');

// 2. Finance home: today, month, dues, debtors, dues list, doors.
check('finance page exists', finance.length > 1500);
check('finance premium cards', (finance.match(/premiumCardCls/g) ?? []).length >= 3);
check('finance today collection', finance.includes('cashierFigures.todayIncome'));
check('finance month income/expense/net',
  finance.includes('principalMonthSummary.income')
  && finance.includes('principalMonthSummary.expense')
  && finance.includes('principalMonthSummary.net'));
check('finance total dues + debtors',
  finance.includes('allDuesSummary.totalDue') && finance.includes('debtorCount'));
check('finance dues list collect/whatsapp',
  finance.includes('agedRows') && finance.includes('handleSelectFeeStudent')
  && finance.includes('agedWhatsappLink'));
check('finance doors collect/reports',
  finance.includes("handleOpenModule('cashier_collect')")
  && finance.includes("handleOpenModule('finance_reports')"));
check('expense entry native form, existing actions',
  finance.includes('handleMobileExpenseSubmit')
  && src.includes("type: 'EXPENSE'")
  && src.includes('confirmFeeCloudSync([created, ...transactions]'));
check('expense honest failure retry',
  finance.includes('mobileExpenseFailure') && finance.includes('RETRY_LABEL'));

// 3. Notices: urgent first, detail, create via existing actions.
check('notices page exists', notices.length > 1200);
check('notices premium cards', (notices.match(/premiumCardCls/g) ?? []).length >= 2);
check('notices urgent first sort', notices.includes('urgentRank') || src.includes('sortedMobileNotices'));
check('notice detail sheet', notices.includes('selectedMobileNotice'));
check('notice create existing actions',
  src.includes('addNotice({') && src.includes('confirmNoticesCloudSync(nextNotices)'));
check('notice create honest failure',
  notices.includes('mobileNoticeFailure') && notices.includes('RETRY_LABEL'));
check('home urgent notice opens that notice',
  /urgentNotices\.map\(n =>[\s\S]{0,400}setSelectedMobileNotice\(n\)/.test(src));

// 4. Staff: cards, pending approvals, approve/reject existing actions.
check('staff page exists', staff.length > 1500);
check('staff premium cards', (staff.match(/premiumCardCls/g) ?? []).length >= 2);
check('staff cards name/designation/phone',
  staff.includes('designation') && staff.includes('tel:'));
check('staff pending approvals section',
  staff.includes('pendingMembers') && staff.includes('অনুমোদনের অপেক্ষায়'));
check('approve existing action + cloud confirm',
  src.includes('approveMember(') && src.includes('confirmStaffCloudSync('));
check('reject existing action', src.includes('rejectMember('));
check('approval honest failure', staff.includes('memberDecisionFailure'));
check('add-teacher door to existing flow',
  staff.includes("handleOpenModule('staff_add')") || staff.includes('নতুন শিক্ষক'));
check('home approvals door opens staff page',
  src.includes("handleOpenModule('user_roles')") || src.includes("handleOpenModule('mobile_staff')"));

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
