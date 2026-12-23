// হাজিরা/নম্বর/ফি সংরক্ষণ instant: শুধু বদলানো record, এক batch commit-এ।
import { readFileSync } from 'node:fs';
import { diffChangedRecords, batchCommitCount } from '../services/deltaRecords';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}`); };
const key = (r: any) => String(r.id || '');

// Simulation: ৫,০০০ পুরনো হাজিরা record, আজ Class 7-এর ১৪ জন বদলেছে।
const history = Array.from({ length: 5000 }, (_, i) => ({ id: `d${i}`, status: 'PRESENT', updatedAt: 't0' }));
const today = Array.from({ length: 14 }, (_, i) => ({ id: `today-${i}`, status: i < 8 ? 'PRESENT' : 'ABSENT', updatedAt: 't1' }));
const delta = diffChangedRecords(history, [...history, ...today], key);
check('৫,০১৪ record-এর মধ্যে delta শুধু আজকের ১৪টা', delta.length === 14);
check('১৪টা record = ১টা batch commit (আগে ৫,০১৪টা sequential write)', batchCommitCount(delta.length) === 1);
check('কিছু না বদলালে delta খালি (কোনো write নয়)', diffChangedRecords(history, history, key).length === 0);
const edited = history.map((r, i) => i === 42 ? { ...r, status: 'LATE' } : r);
check('একটা edit = delta ১টা', diffChangedRecords(history, edited, key).length === 1);
check('undefined ঘর থাকলেও false delta নয়', diffChangedRecords([{ id: 'a', x: 1 }], [{ id: 'a', x: 1, y: undefined }], key).length === 0);
check('trash-এ থাকা record delta-তে আসে না', diffChangedRecords([], [{ id: 'gone' }], key, new Set(['gone'])).length === 0);
check('২,৬০১ নম্বরও batch-এ ৬ commit (sequential নয়)', batchCommitCount(2601) === 6);
check('baseline না থাকলে সবই delta, তবু batch', diffChangedRecords(undefined, history, key).length === 5000 && batchCommitCount(5000) === 10);

const cloud = readFileSync(new URL('../services/cloudConfirm.ts', import.meta.url), 'utf8');
const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
const mobile = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
const bodyOf = (src: string, start: string) => { const i = src.indexOf(start); return i < 0 ? '' : src.slice(i, i + 3400); };

check('attendance writer batch ব্যবহার করে', /writeAttendanceRecordsToCollection[\s\S]{0,400}writeBatch|writeRecordsBatched/.test(cloud) && !/writeAttendanceRecordsToCollection[\s\S]{0,300}await setDoc\(doc\(col/.test(cloud));
check('transactions writer batch ব্যবহার করে', !/writeTransactionsToCollection[\s\S]{0,300}await setDoc\(doc\(col/.test(cloud));
for (const [label, fn, field] of [
  ['হাজিরা', 'const confirmAttendanceCloudSync', 'dailyStudentAttendance'],
  ['স্টাফ হাজিরা', 'const confirmStaffAttendanceCloudSync', 'dailyStaffAttendance'],
  ['ফি', 'const confirmFeeCloudSync', 'transactions'],
  ['নম্বর', 'const confirmMarksCloudSync', 'marks'],
] as const) {
  const b = bodyOf(ctx, fn);
  check(`${label}: শুধু delta লেখে`, b.includes(`diffRecords('${field}'`) && /write\w+FieldToCloud\(delta/.test(b));
  check(`${label}: delta আগে queue হয় (reload-এ হারায় না)`, b.indexOf('queuePendingPayload') > -1 && b.indexOf('queuePendingPayload') < b.lastIndexOf('confirmCloudWrite'));
}
check('হাজিরা বাটন cloud-এর জন্য আটকে থাকে না', !/setAttendanceSaving\(true\)/.test(mobile));
check('স্টাফ হাজিরা বাটনও আটকে থাকে না', !/setStaffSaving\(true\)/.test(mobile));
check('নম্বর বাটনও আটকে থাকে না', !/setMarksSaving\(true\)/.test(mobile));
check('ডিভাইসে সংরক্ষিত notice instant থাকে', mobile.includes('হাজিরা এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…'));

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
