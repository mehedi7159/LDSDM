import * as fs from 'fs';

// Sagor 28 Dec 2026 ছবি: ডেস্কটপে ছাত্র প্রাক্তন/নিষ্ক্রিয় করলে
// প্রতিটায় "cloud-এ যায়নি" ব্যাজ থেকে যায়। কারণ: StudentManager-এর
// status পথগুলো updateStudent (শুধু queue) ডাকত, cloud confirm
// ডাকত না — queue ছাড়ত কেবল reload/tab বদলে। মোবাইল toggle-এ
// confirm ছিল, ডেস্কটপে ছিল না।
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const sm = fs.readFileSync('components/StudentManager.tsx', 'utf8');

// প্রতিটা status পথের অংশ কেটে দেখা: updateStudent-এর পর
// confirmStatusChangeInBackground থাকতেই হবে।
const slice = (from: string, to: string) => sm.slice(sm.indexOf(from), sm.indexOf(to, sm.indexOf(from)));
ok('প্রাক্তন করা cloud-এ যায়', slice('const confirmMoveToFormer', 'const promptRestore').includes('confirmStatusChangeInBackground'));
ok('ফিরিয়ে আনা cloud-এ যায়', slice('const confirmRestore', 'const toggleActiveInactive').includes('confirmStatusChangeInBackground'));
ok('নিষ্ক্রিয়/সক্রিয় cloud-এ যায়', slice('const toggleActiveInactive', 'const handleTcIssued').includes('confirmStatusChangeInBackground'));
ok('TC-তে প্রাক্তন cloud-এ যায়', slice('const handleTcIssued', 'const handleExportCSV').includes('confirmStatusChangeInBackground'));
// helper নিজে আসল confirm ডাকে, ব্যর্থ হলে banner-এর pending বসায়।
const helper = slice('const confirmStatusChangeInBackground', 'const promptMoveToFormer');
ok('helper cloud confirm ডাকে', helper.includes('confirmStudentsCloudSync'));
ok('ব্যর্থ হলে pending banner বসে', helper.includes('setPendingStudentSave') && helper.includes('setPendingStudentId'));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
