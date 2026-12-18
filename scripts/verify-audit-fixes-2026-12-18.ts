import { readFileSync } from 'fs';
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const read = (p: string) => readFileSync(p, 'utf8');
const fin = read('components/FinanceManager.tsx');
const exam = read('components/ExamManager.tsx');
const fee = read('components/finance/StudentFeeCollection.tsx');
const mobile = read('components/StaffMobileApp.tsx');
// 1 deshi commas top fee cards
check('finance top cards grouped', !/৳\{formatNumber\(kpis\./.test(fin) && (fin.match(/formatGroupedNumber\(kpis\./g) || []).length >= 5);
check('grouped 2125200', (2125200).toLocaleString('en-IN') === '21,25,200');
// 2 exam single truth
check('exam button uses effective entryOpen', /entryOpen \? 'মার্ক এন্ট্রি: খোলা'/.test(exam) || /entryOpen \? \(language/.test(exam));
check('exam closed badge effective', /\{!entryOpen && \(/.test(exam));
check('exam toggle opens global too', /handleToggleMarkEntry[\s\S]{0,900}setMarkEntryEnabled\(true\)/.test(exam));
// 3 call button
check('mobile fee call', /href=\{call\}/.test(mobile));
check('desktop fee row call', /href=\{`tel:\$\{s\.guardianPhone\}`\}/.test(fee));
console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
