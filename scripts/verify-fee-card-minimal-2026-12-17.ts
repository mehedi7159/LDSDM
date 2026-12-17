import { readFileSync } from 'fs';
import { dueMonthChipLabel, dueCardTotals, smsReminderLink, callReminderLink } from '../services/feeDueCard';
import { buildWhatsAppLink } from '../services/guardianMessageRules';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${m}`); };

ok(dueMonthChipLabel('2026-10', 2026) === 'অক্টোবর', 'chip full month name');
ok(dueMonthChipLabel('2025-11', 2026) === 'নভেম্বর ২০২৫', 'chip year when different');
ok(dueMonthChipLabel('bad', 2026) === 'bad', 'chip bad input honest');
const t = dueCardTotals(1000, [{ month: '2026-10', due: 1000 }, { month: '2026-11', due: 400 }], 1400);
ok(t.totalFee === 2000 && t.paid === 600, 'totals total/paid');
const t2 = dueCardTotals(0, [{ month: '2026-10', due: 500 }], 500);
ok(t2.totalFee === 500 && t2.paid === 0, 'totals no expected fallback');
ok(smsReminderLink('01712345678', 'বকেয়া')?.startsWith('sms:01712345678?body=') === true, 'phone SMS app link with reminder body');
ok(smsReminderLink('', 'x') === null, 'sms no phone null');
ok(smsReminderLink('123', 'x') === null, 'sms invalid phone null');
ok(callReminderLink('+8801712345678') === 'tel:01712345678', 'call link normalized');
ok(callReminderLink('123') === null, 'call invalid phone null');
ok(buildWhatsAppLink('01712345678', 'বকেয়া')?.startsWith('https://wa.me/8801712345678?text=') === true, 'WhatsApp wa.me link');

const mob = readFileSync('components/StaffMobileApp.tsx', 'utf8');
const duesStart = mob.indexOf("activeSubModule === 'mobile_dues'");
const duesEnd = mob.indexOf('BATCH 2: NOTICES', duesStart);
const dues = mob.slice(duesStart, duesEnd);
ok(duesStart >= 0 && duesEnd > duesStart, 'mobile dues card section found');
ok(dues.includes('dueMonthChipLabel'), 'mobile month chips');
ok(dues.includes('বকেয়া মাসের মোট ফি'), 'mobile total fee row');
ok(dues.includes('callReminderLink'), 'mobile call action');
ok(dues.includes('smsReminderLink'), 'mobile phone SMS action');
ok(dues.includes('buildWhatsAppLink'), 'mobile WhatsApp action');
ok(dues.indexOf("isEn ? 'Call' : 'কল'") >= 0 && dues.indexOf("isEn ? 'Call' : 'কল'") < dues.indexOf('<span>SMS</span>') && dues.indexOf('<span>SMS</span>') < dues.indexOf('<span>WhatsApp</span>'), 'buttons ordered কল / SMS / WhatsApp');
ok(dues.includes('min-h-[56px]') && dues.includes('rounded-[18px]') && dues.includes('shadow-'), 'large rounded screenshot-style buttons');
ok(dues.includes('পেমেন্ট নাও') && dues.includes('feePaymentLinkCls') && !dues.includes('btnCls} brand-flat'), 'payment kept as small link, not a main button');
ok(dues.includes('সঠিক ফোন নম্বর নেই — কল/SMS/WhatsApp'), 'mobile honest no phone reason');
ok(dues.includes('শেষ পেমেন্ট'), 'mobile last payment date');
ok(dues.includes('মাস বকেয়া'), 'mobile due months count');
ok(dues.includes('মোট বকেয়া') && dues.includes('text-[24px]') && dues.includes('r.aging.totalAged'), 'dues card total due is the big highlight');
ok(dues.includes('মাসিক ফি') && dues.includes('r.profile?.monthlyExpected') && dues.includes('brand-soft'), 'dues card monthly fee clearly highlighted');
ok(dues.includes('চলতি মাসের বকেয়া') && dues.includes('text-[11px]') && dues.includes('r.profile?.dueThisMonth'), 'dues card current month kept small');

const section = (start: string, end: string) => {
  const a = mob.indexOf(start);
  const b = mob.indexOf(end, a);
  return a >= 0 && b > a ? mob.slice(a, b) : '';
};
const teacherDues = section('filteredDuesProfiles.map', 'TEACHER: MARKS ENTRY');
ok(teacherDues.includes('মোট বকেয়া') && teacherDues.includes('agedTotal') && teacherDues.includes('text-[20px]'), 'teacher fee card total due highlighted');
ok(teacherDues.includes('মাসিক ফি') && teacherDues.includes('p.monthlyExpected') && teacherDues.includes('brand-soft'), 'teacher fee card monthly fee highlighted');
ok(teacherDues.includes('চলতি মাসের বকেয়া') && teacherDues.includes('text-[11px]'), 'teacher fee card current month small');

const collectCard = section('Fee entry form for the selected student', 'Fee month');
ok(collectCard.includes('মোট বকেয়া') && collectCard.includes('selectedFeeAging?.totalAged') && collectCard.includes('text-[24px]'), 'collect card total due is the big highlight');
ok(collectCard.includes('মাসিক ফি') && collectCard.includes('selectedFeeProfile.monthlyExpected') && collectCard.includes('brand-soft'), 'collect card monthly fee clearly highlighted');
ok(collectCard.includes('চলতি মাসের বকেয়া') && collectCard.includes('text-[11px]') && !collectCard.includes('grid-cols-3'), 'collect card current month small, no equal three-box highlight');

const cashierList = section('feeSearchProfiles.slice(0, 60).map', 'MOBILE: STUDENTS');
ok(cashierList.includes('মোট বকেয়া') && cashierList.includes('agedTotal') && cashierList.includes('text-[18px]'), 'cashier fee card total due highlighted');
ok(cashierList.includes('মাসিক ফি') && cashierList.includes('p.monthlyExpected'), 'cashier fee card monthly fee shown clearly');
ok(cashierList.includes('চলতি মাস') && cashierList.includes('text-[11px]'), 'cashier fee card current month small');

const studentSheet = section('selectedMobileStudent &&', '<ConfirmDialog');
ok(studentSheet.includes('মোট বকেয়া') && studentSheet.includes('agingByStudent.get(st.id)?.totalAged') && studentSheet.includes('text-[24px]'), 'student sheet total due is the big highlight');
ok(studentSheet.includes('মাসিক ফি') && studentSheet.includes('due.monthlyExpected') && studentSheet.includes('brand-soft'), 'student sheet monthly fee clearly highlighted');
ok(studentSheet.includes('চলতি মাসের বকেয়া') && studentSheet.includes('text-[11px]'), 'student sheet current month small');

const desk = readFileSync('components/finance/StudentFeeCollection.tsx', 'utf8');
ok(desk.includes('dueMonthChipLabel'), 'desktop month chips');
ok(desk.includes('>মাসিক ফি<') && desk.includes('item.monthlyExpected'), 'desktop monthly fee labelled clearly');
ok(desk.includes('const dueShown = item.totalDue;') && !desk.includes('item.totalDue > 0 ? item.totalDue : item.dueThisMonth'), 'desktop total due never falls back to current month duplicate');
ok(desk.includes('+ চলতি মাস') && desk.includes('text-[10px]'), 'desktop current month kept small');

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
