// হাজিরা পেজে ক্লাস বাছলে শুধু ওই ক্লাসের ছাত্রই আসবে (অধ্যক্ষসহ সবার জন্য)।
import { readFileSync } from 'node:fs';
import { studentsInSelectedClass } from '../services/selectedClassStudents';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}`); };

// Fixture: মোট ১৭৩ জনের মতো — Class 10-এ ৮ জন, বাকিরা অন্য ক্লাসে।
const mk = (id: string, classLevel: string, extra: any = {}) => ({ id, classLevel, status: 'Active', isFormer: false, ...extra });
const students: any[] = [
  ...Array.from({ length: 8 }, (_, i) => mk(`c10-${i}`, 'Class 10')),
  ...Array.from({ length: 165 }, (_, i) => mk(`other-${i}`, i % 2 ? 'Class 9' : 'Class 5')),
  mk('inactive-10', 'Class 10', { status: 'Inactive' }),
  mk('former-10', 'Class 10', { isFormer: true }),
];

const class10 = studentsInSelectedClass(students, 'Class 10');
check('Class 10 বাছলে ঠিক ৮ জন', class10.length === 8);
check('সবাই Class 10-এর', class10.every(s => s.classLevel === 'Class 10'));
check('নিষ্ক্রিয়/সাবেক বাদ', !class10.some(s => s.id === 'inactive-10' || s.id === 'former-10'));
check('ক্লাস বাছা না থাকলে খালি তালিকা (সবাই নয়)', studentsInSelectedClass(students, '').length === 0);
check('অন্য ক্লাস বাছলে ওই ক্লাসই', studentsInSelectedClass(students, 'Class 9').every(s => s.classLevel === 'Class 9'));

// Wiring: হাজিরা ও নম্বর এন্ট্রি selectedClassStudents ব্যবহার করে, classStudents নয়।
const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
check('selectedClassStudents helper দিয়ে তৈরি', /const selectedClassStudents = useMemo\(\(\) => studentsInSelectedClass\(students, selectedClass\)/.test(src));
check('হাজিরার হিসাব selected class দিয়ে', /const total = selectedClassStudents\.length/.test(src));
check('হাজিরা সংরক্ষণ selected class দিয়ে', /const records: DailyStudentAttendanceRecord\[\] = selectedClassStudents\.map/.test(src));
check('রোল কল তালিকা selected class দিয়ে', /if \(!term\) return selectedClassStudents/.test(src));
check('নম্বর এন্ট্রি তালিকা selected class দিয়ে', /\{selectedClassStudents\.map\(st => \{/.test(src));
check('হাজিরা পেজে মোট সংখ্যা selected class-এর', /\{toBn\(selectedClassStudents\.length\)\} \{isEn \? 'students'/.test(src));

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
