import * as fs from 'fs';
// @ts-ignore — helper আসার আগে লাল দেখার জন্য
import { normalizeMarkInput } from '../services/marksEntryUx';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

// সাগর 23 Dec সন্ধ্যা: কম্পিউটারে নম্বর এন্ট্রিতে কিছুই লেখা যাচ্ছে না।
// ডেস্কটপ ঘর type="number" — বাংলা কিবোর্ডের অঙ্ক (০-৯) ব্রাউজার
// নীরবে বাতিল করে, মান ফাঁকাই থাকে। ফোনে সংখ্যার কিপ্যাড ইংরেজি
// অঙ্ক দেয় বলে সেখানে চলে। ঠিক: ঘর text + বাংলা অঙ্ক রূপান্তর।
ok('বাংলা অঙ্ক ৪৫ → 45', normalizeMarkInput?.('৪৫') === '45');
ok('মিশ্র ৪5 → 45', normalizeMarkInput?.('৪5') === '45');
ok('দশমিক ৪৫.৫ → 45.5', normalizeMarkInput?.('৪৫.৫') === '45.5');
ok('ইংরেজি 45 অপরিবর্তিত', normalizeMarkInput?.('45') === '45');
ok('ফাঁকা ফাঁকাই', normalizeMarkInput?.('') === '');
ok('অক্ষর বাদ', normalizeMarkInput?.('a4b5') === '45');
ok('দুই দশমিক একটা হয়', normalizeMarkInput?.('4.5.5') === '4.55');
ok('শুধু দশমিক থাকে (টাইপ চলছে)', normalizeMarkInput?.('.') === '.');

const desktop = fs.readFileSync('components/MarksEntry.tsx', 'utf8');
const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
const desktopInputs = desktop.match(/data-desktop-marks-input="1" onPaste/g) || [];
ok('ডেস্কটপে ৪টা নম্বরের ঘর আছে', desktopInputs.length === 4);
ok('ডেস্কটপ নম্বরের ঘরে type="number" নেই (বাংলা অঙ্ক আটকায়)', !/type="number"[^>]*data-desktop-marks-input|data-desktop-marks-input[^>]*type="number"/.test(desktop.replace(/\n/g, ' ')) && !desktop.includes('type="number"'));
ok('ডেস্কটপ onChange normalize করে', desktop.includes('normalizeMarkInput'));
ok('মোবাইল নম্বরের ঘরেও normalize', mobile.includes('normalizeMarkInput'));
ok('মোবাইল নম্বরের ঘরে type="number" নেই', !/type="number"[^>]*data-marks-input|data-marks-input[^>]*type="number"/.test(mobile.replace(/\n/g, ' ')));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
