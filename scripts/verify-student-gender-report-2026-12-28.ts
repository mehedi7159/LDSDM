import * as fs from 'fs';
// Sagor 28 Dec: তালিকার ওপরে শ্রেণিভিত্তিক ছাত্র-ছাত্রী chip-গুলো বাজে
// দেখায়; হিসাবটা রিপোর্ট আকারে সুন্দর format-এ থাকুক, এখানে নয়।
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };
const sm = fs.readFileSync('components/StudentManager.tsx', 'utf8');
ok('chip আকারে শ্রেণি হিসাব নেই', !sm.includes('{r.classLevel}: ছাত্র'));
ok('রিপোর্ট টেবিল আছে', sm.includes('শ্রেণিভিত্তিক ছাত্র-ছাত্রী হিসাব') && sm.includes('<th'));
ok('রিপোর্ট বন্ধ অবস্থায় শুরু', sm.includes('useState(false)') && sm.includes('showClassGenderReport'));
ok('মোট সারি আছে', sm.includes('সর্বমোট'));
console.log(`\n${pass} pass, ${fail} fail`); if (fail) process.exit(1);
