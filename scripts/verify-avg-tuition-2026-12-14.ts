// Average tuition fee widget (14 Dec 2026, Sagor): live average monthly
// tuition per active student, class-wise mini bars, mobile + desktop.
import { readFileSync, existsSync } from 'node:fs';
import { averageTuitionFee } from '../services/averageTuitionFee';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
};

const st = (over: Record<string, unknown>) => ({
  id: Math.random().toString(36).slice(2), status: 'Active', classLevel: 'Class 6', ...over,
}) as any;
const struct = (classLevel: string, monthlyTuition: number) => ({
  id: classLevel, classLevel, monthlyTuition, admissionFee: 0, examFee: 0, boardingFee: 0, bookFee: 0,
}) as any;

// 1. Empty input: honest zeros, no NaN, no min/max.
const empty = averageTuitionFee([], []);
check('empty average 0', empty.average === 0 && empty.countedStudents === 0 && empty.activeStudents === 0);
check('empty byClass/min/max', empty.byClass.length === 0 && empty.minClass === null && empty.maxClass === null);

// 2. Class structure fees: average over counted students only.
const fees = [struct('Class 6', 500), struct('Class 7', 700)];
const basic = averageTuitionFee([
  st({ classLevel: 'Class 6' }), st({ classLevel: 'Class 6' }), st({ classLevel: 'Class 7' }),
], fees);
check('basic counted/active', basic.countedStudents === 3 && basic.activeStudents === 3);
check('basic total', basic.totalMonthly === 1700, String(basic.totalMonthly));
check('basic average rounded', basic.average === 567, String(basic.average));
check('basic byClass', basic.byClass.length === 2
  && basic.byClass[0].classLevel === 'Class 6' && basic.byClass[0].average === 500
  && basic.byClass[1].classLevel === 'Class 7' && basic.byClass[1].average === 700);
check('basic min/max class', basic.minClass?.classLevel === 'Class 6' && basic.maxClass?.classLevel === 'Class 7');

// 3. Zero / missing fee: excluded from average, reported as unset.
const unset = averageTuitionFee([
  st({ classLevel: 'Class 6' }), st({ classLevel: 'Class 9' }), // no structure for Class 9
], fees);
check('unset excluded', unset.countedStudents === 1 && unset.average === 500 && unset.unsetStudents === 1);
check('unset class not in bars', unset.byClass.length === 1 && unset.byClass[0].classLevel === 'Class 6');

// 4. Inactive + former excluded entirely (not even in active count).
const inactive = averageTuitionFee([
  st({ classLevel: 'Class 6' }),
  st({ classLevel: 'Class 7', status: 'Inactive' }),
  st({ classLevel: 'Class 7', isFormer: true }),
  st({ classLevel: 'Class 7', status: 'active' }), // lowercase active counts
], fees);
check('inactive/former excluded', inactive.activeStudents === 2 && inactive.countedStudents === 2
  && inactive.totalMonthly === 1200, JSON.stringify(inactive));

// 5. Per-student override wins over class structure (monthlyExpectedFor).
const override = averageTuitionFee([st({ classLevel: 'Class 6', monthlyFee: 300 })], fees);
check('override wins', override.average === 300 && override.countedStudents === 1);

// 6. Full waiver: payable 0, excluded from average but counted as waived,
//    never lumped into "fee not set".
const waived = averageTuitionFee([
  st({ classLevel: 'Class 6' }),
  st({ classLevel: 'Class 6', feeDiscountType: 'full', feeBaseAmount: 500 }),
], fees);
check('waiver excluded + labelled', waived.countedStudents === 1 && waived.average === 500
  && waived.waivedStudents === 1 && waived.unsetStudents === 0, JSON.stringify(waived));

// 7. Class order follows SchoolClass.order, unknown classes last.
const ordered = averageTuitionFee([
  st({ classLevel: 'Class 10' }), st({ classLevel: 'Play' }), st({ classLevel: 'Class 6' }),
], [struct('Class 10', 900), struct('Play', 300), struct('Class 6', 500)],
  undefined,
  [{ name: 'Play', order: 1 }, { name: 'Class 6', order: 7 }, { name: 'Class 10', order: 11 }] as any);
check('class order', ordered.byClass.map(c => c.classLevel).join(',') === 'Play,Class 6,Class 10',
  ordered.byClass.map(c => c.classLevel).join(','));

// 8. Both surfaces render the shared card; bars are pure CSS accent.
const cardPath = new URL('../components/finance/AverageTuitionFeeCard.tsx', import.meta.url);
check('card component exists', existsSync(cardPath));
const card = existsSync(cardPath) ? readFileSync(cardPath, 'utf8') : '';
check('card uses helper', card.includes('averageTuitionFee'));
check('card bars accent css', card.includes('var(--color-brand)') && /width:\s*`/.test(card));
check('card no chart lib', !/recharts|chart\.js|apexcharts/i.test(card));
check('card dark parity', (card.match(/dark:/g) ?? []).length >= 4);

const mobile = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
const financeStart = mobile.indexOf("activeSubModule === 'mobile_finance'");
const financeEnd = mobile.indexOf("activeSubModule === 'mobile_notices'");
check('mobile finance page has card', financeStart >= 0 && financeEnd > financeStart
  && mobile.slice(financeStart, financeEnd).includes('AverageTuitionFeeCard'));

const overview = readFileSync(new URL('../components/finance/FinanceOverview.tsx', import.meta.url), 'utf8');
check('desktop overview has card', overview.includes('AverageTuitionFeeCard'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
