import * as fs from 'fs';
// @ts-ignore — RED first: function may not exist yet
import { sortStudentsByStudentId } from '../services/marksEntryUx';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const ids = (list: any[]) => list.map(s => s.studentId ?? s.id).join(',');

// numeric-aware: 2026102 before 2026110, and 99 before 100
ok('সংখ্যা অনুযায়ী ID ক্রম', ids(sortStudentsByStudentId([
  { studentId: '2026110' }, { studentId: '2026102' }, { studentId: '2026101' },
])) === '2026101,2026102,2026110');
ok('99 আগে, 100 পরে (lexical নয়)', ids(sortStudentsByStudentId([
  { studentId: '100' }, { studentId: '99' }, { studentId: '9' },
])) === '9,99,100');
// Bangla digits normalized
ok('বাংলা অঙ্কের ID', ids(sortStudentsByStudentId([
  { studentId: '২০২৬১১০' }, { studentId: '2026102' },
])) === '2026102,২০২৬১১০');
// mixed formats stable natural order
ok('মিশ্র ফরম্যাট (prefix-সংখ্যা)', ids(sortStudentsByStudentId([
  { studentId: 'STD-10' }, { studentId: 'STD-2' }, { studentId: 'STD-1' },
])) === 'STD-1,STD-2,STD-10');
// missing ID goes last, ties stable by name
ok('ID নেই শেষে', ids(sortStudentsByStudentId([
  { studentId: '', name: 'B' }, { studentId: '2026101', name: 'A' },
])) === '2026101,');
ok('একই ID হলে নামে স্থির', sortStudentsByStudentId([
  { studentId: '5', name: 'Zara' }, { studentId: '5', name: 'Abul' },
]).map((s: any) => s.name).join(',') === 'Abul,Zara');
// original array untouched
const orig = [{ studentId: '3' }, { studentId: '1' }];
sortStudentsByStudentId(orig);
ok('আসল তালিকা বদলায় না', orig[0].studentId === '3');

// wiring: desktop default id + comparator; mobile uses same sorter
const desktop = fs.readFileSync('components/MarksEntry.tsx', 'utf8');
ok('desktop default sort id', /useState<'name' \| 'id' \| 'roll'>\('id'\)/.test(desktop));
ok('desktop id sort comparator ব্যবহার', desktop.includes('compareStudentId(a, b)'));
const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
ok('mobile একই sorter ব্যবহার', mobile.includes('sortStudentsByStudentId(selectedClassStudents)'));
ok('mobile marks তালিকায় roll sort নেই', !mobile.includes("Number(String(a.rollNumber ?? a.roll ?? '').replace(/[^0-9]/g, ''))"));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
