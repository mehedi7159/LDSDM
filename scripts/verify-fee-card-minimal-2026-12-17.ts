import { readFileSync } from 'fs';
import { dueMonthChipLabel, dueCardTotals, smsReminderLink } from '../services/feeDueCard';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${m}`); };

ok(dueMonthChipLabel('2026-10', 2026) === 'অক্টোবর', 'chip full month name');
ok(dueMonthChipLabel('2025-11', 2026) === 'নভেম্বর ২০২৫', 'chip year when different');
ok(dueMonthChipLabel('bad', 2026) === 'bad', 'chip bad input honest');
const t = dueCardTotals(1000, [{ month: '2026-10', due: 1000 }, { month: '2026-11', due: 400 }], 1400);
ok(t.totalFee === 2000 && t.paid === 600, 'totals total/paid');
const t2 = dueCardTotals(0, [{ month: '2026-10', due: 500 }], 500);
ok(t2.totalFee === 500 && t2.paid === 0, 'totals no expected fallback');
ok(smsReminderLink('01712345678', 'বকেয়া')?.startsWith('sms:01712345678?&body=') === true, 'sms link');
ok(smsReminderLink('', 'x') === null, 'sms no phone null');

const mob = readFileSync('components/StaffMobileApp.tsx', 'utf8');
ok(mob.includes('পেমেন্ট নাও'), 'mobile পেমেন্ট নাও button');
ok(mob.includes('dueMonthChipLabel'), 'mobile month chips');
ok(mob.includes('বকেয়া মাসের মোট ফি'), 'mobile total fee row');
ok(mob.includes('smsReminderLink'), 'mobile SMS action');
ok(mob.includes('ফোন নম্বর নেই'), 'mobile honest no phone');
ok(mob.includes('শেষ পেমেন্ট'), 'mobile last payment date');
ok(mob.includes('মাস বকেয়া'), 'mobile due months count');
ok(mob.includes('tel:'), 'mobile call action kept');
const desk = readFileSync('components/finance/StudentFeeCollection.tsx', 'utf8');
ok(desk.includes('dueMonthChipLabel'), 'desktop month chips');

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
