import { shouldAutoAdvance, parsePasteColumn, matchesMarksSearch, marksDraftKey } from '../services/marksEntryUx';
import { componentSpecs } from '../services/examProgress';
import * as fs from 'fs';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

// বিষয়ের অংশ যেমন আছে তেমনই
ok('CQ+MCQ আলাদা', componentSpecs({ hasCQ: true, cqMarks: 70, hasMCQ: true, mcqMarks: 30 } as any, null).length === 2);
ok('অংশ না থাকলে এক ঘর (খালি specs)', componentSpecs({ fullMarks: 100 } as any, null).length === 0);
ok('শুধু CQ থাকলে এক অংশ', componentSpecs({ hasCQ: true, cqMarks: 50 } as any, null).length === 1);

// auto-advance
ok('70-এ 7 লিখলে অপেক্ষা (70 হতে পারে)', !shouldAutoAdvance('7', 70));
ok('70-এ 8 লিখলে পরের ঘর', shouldAutoAdvance('8', 70));
ok('70-এ 65 লিখলে পরের ঘর', shouldAutoAdvance('65', 70));
ok('30-এ 3 অপেক্ষা, 4 পরের', !shouldAutoAdvance('3', 30) && shouldAutoAdvance('4', 30));
ok('100-এ 10 অপেক্ষা (100 হতে পারে)', !shouldAutoAdvance('10', 100));
ok('পূর্ণমানের বেশি হলে advance নয়', !shouldAutoAdvance('80', 70));
ok('খালি/দশমিকে advance নয়', !shouldAutoAdvance('', 70) && !shouldAutoAdvance('7.', 70));

// paste column
const col = parsePasteColumn('45\n৩৮\nA\n\n50\t60');
ok('paste কলাম', JSON.stringify(col) === JSON.stringify(['45', '38', 'ABSENT', null, '50']));

// search
ok('রোল দিয়ে খোঁজা', matchesMarksSearch({ name: 'Rahim', roll: 5 }, '5'));
ok('নাম দিয়ে খোঁজা', matchesMarksSearch({ name: 'Rahim Uddin', nameBn: 'রহিম' }, 'রহি'));
ok('খালি খোঁজে সবাই', matchesMarksSearch({ name: 'x' }, ''));
ok('draft key আলাদা পরীক্ষা/বিষয়ে', marksDraftKey('e1', 's1') !== marksDraftKey('e1', 's2'));

// wiring
const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
const desktop = fs.readFileSync('components/MarksEntry.tsx', 'utf8');
ok('মোবাইলে অনুপস্থিত toggle + draft + search + progress',
  mobile.includes('marksAbsentMap') && mobile.includes('marksDraftKey') && mobile.includes('matchesMarksSearch') && mobile.includes('নম্বর ওঠা'));
ok('ডেস্কটপে paste + search + auto-advance',
  desktop.includes('handleMarksPaste') && desktop.includes('matchesMarksSearch') && desktop.includes('shouldAutoAdvance'));

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
