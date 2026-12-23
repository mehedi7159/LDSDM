import * as fs from 'fs';

// Sagor 23 Dec রাত ৮:৩১ ছবি: (১) নম্বর থাকলেও "অনুপস্থিত" ব্যাজ,
// নম্বর না উঠলেও 0/F/অনুপস্থিত; (২) সফল লেখা এলেও প্রতিটা কার্ডে
// "cloud-এ যায়নি" ব্যাজ; (৩) সেভ বাটন নিচের মেনুর নিচে অর্ধেক ঢাকা।
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
const ctx = fs.readFileSync('context/AppContext.tsx', 'utf8');
const cloudConfirm = fs.readFileSync('services/cloudConfirm.ts', 'utf8');

// ১. অনুপস্থিত বাটন অবস্থা বোঝাবে: চালু হলে "অনুপস্থিত ✓",
// বন্ধ হলে "অনুপস্থিত করুন" — নম্বর থাকা ছাত্রকে অনুপস্থিত মনে হবে না।
ok('অনুপস্থিত চালু হলে ✓সহ লেখা', mobile.includes('অনুপস্থিত ✓'));
ok('অনুপস্থিত বন্ধ হলে "অনুপস্থিত করুন"', mobile.includes('অনুপস্থিত করুন'));
// অনুপস্থিত রেকর্ডের 0 ঘরে বসবে না (ফাঁকা), গ্রেড F নয় '—'।
ok('অনুপস্থিত রেকর্ডে ঘর ফাঁকা (0 নয়)', /existing\.isAbsent \? ''/.test(mobile));
ok('অনুপস্থিত হলে গ্রেড —', /marksAbsentMap\[st\.id\] \? '—'/.test(mobile));

// ২. cloud ব্যাজ: delta শূন্য হলেও পুরনো queue পরিষ্কার/আবার পাঠানো,
// queue-only (hydration বাকি) অবস্থায় মিথ্যা ✓ সফল নয়।
ok('CloudConfirmResult-এ queued পতাকা', cloudConfirm.includes('queued?: boolean'));
const confirmMarks = ctx.slice(ctx.indexOf('const confirmMarksCloudSync'), ctx.indexOf('const confirmStudentsCloudSync'));
ok('delta শূন্য হলে queue মেলানো হয়', confirmMarks.includes('clearConfirmedUpsertRecords'));
ok('আটকে থাকা queue আবার পাঠানো হয়', confirmMarks.includes('queuedMarksRecords') || confirmMarks.includes('readPendingPayloads'));
ok('hydration বাকি থাকলে queued ফেরত, সফল নয়', confirmMarks.includes('queued: true'));
ok('মোবাইল queued অবস্থায় ✓ সফল দেখায় না', mobile.includes('result.queued'));

// ৩. সেভ বাটন মেনুর ওপরে পুরো: সেভ সারিতে বাড়তি নিচের ফাঁক।
ok('সেভ সারিতে বাড়তি নিচের ফাঁক (pb-)', /data-marks-save-row/.test(mobile) && /pb-1[246]/.test(mobile.slice(mobile.indexOf('data-marks-save-row') - 200, mobile.indexOf('data-marks-save-row') + 200)));

console.log(`\n${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
