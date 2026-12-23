import * as fs from 'fs';
import { applyBuiltMarks, latestMarkFor, buildUpsertMarkPayload } from '../services/examService';
import { diffChangedRecords } from '../services/deltaRecords';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

// Sagor 23 Dec সন্ধ্যা: অষ্টম শ্রেণির ICT ও ইংরেজি ২য়-এর নম্বর যতই
// সংশোধন করা হোক, আগেরটায় ফিরে আসে। একই ছাত্র+বিষয়+পরীক্ষার দুটো
// রেকর্ড (আলাদা id) ক্লাউডে থাকলে: এন্ট্রি পেজ find-প্রথম (পুরনো id,
// স্ন্যাপশটে id ক্রমে আগে) দেখায়, bulk সেভ map-শেষ (নতুন id) লেখে,
// delta শুধু ওই এক id যায়, পরের স্ন্যাপশটে পুরনো রেকর্ড ফিরে আসে।
const subject: any = { id: 'sub-ict-8', name: 'ICT', nameBn: 'তথ্যপ্রযুক্তি', classLevel: 'Class 8', fullMarks: 50, passMarks: 17 };
const oldRec: any = {
  id: 'mrk_aaa_old', studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual',
  obtained: 20, total: 50, fullMarks: 50, passMarks: 17, isAbsent: false,
  grade: 'C', gradePoint: 2, status: 'SUBMITTED',
  createdAt: '2026-12-23T10:00:00.000Z', updatedAt: '2026-12-23T10:00:00.000Z',
};
const dupRec: any = {
  ...oldRec, id: 'mrk_bbb_dup', obtained: 25,
  createdAt: '2026-12-23T11:00:00.000Z', updatedAt: '2026-12-23T11:00:00.000Z',
};
const cloud = [oldRec, dupRec]; // স্ন্যাপশটের id-ক্রম: পুরনোটা আগে

// এন্ট্রি পেজ সবচেয়ে নতুন সংশোধনটাই দেখাবে, প্রথমটা নয়।
ok('latestMarkFor নতুন রেকর্ড (25) দেয়', latestMarkFor(cloud, 'st1', 'sub-ict-8', 'annual')?.obtained === 25);
ok('latestMarkFor না থাকলে undefined', latestMarkFor(cloud, 'stX', 'sub-ict-8', 'annual') === undefined);

// সংশোধন 25 → 40 সেভ: দুটো id-তেই 40 যাবে, কোনো পুরনো কপি থাকবে না।
const { mark: built } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 40, total: 50, fullMarks: 50, passMarks: 17 } as any,
  dupRec, subject, undefined, undefined,
);
ok('built নম্বর 40', built?.obtained === 40);
const merged = applyBuiltMarks(cloud, built ? [built] : []);
ok('merged-এ দুটো রেকর্ডই আছে (কিছু মোছা হয়নি)', merged.length === 2);
ok('merged-এর সব কপিতে 40', merged.every(m => m.obtained === 40));
ok('find-প্রথমও এখন 40 দেখায়', merged.find(m => m.studentId === 'st1')?.obtained === 40);

// delta দুটো id-ই ক্লাউডে পাঠাবে — পুরনো কপি ক্লাউডে রয়ে যাবে না।
const delta = diffChangedRecords(cloud, merged, (r: any) => String(r.id));
ok('delta-তে দুটো id-ই আছে', delta.length === 2 && delta.every((m: any) => m.obtained === 40));

// ডুপ্লিকেট না থাকলে আগের আচরণই: এক রেকর্ড বদল, নতুন হলে যোগ।
const single = applyBuiltMarks([oldRec], built ? [built] : []);
ok('এক রেকর্ড থাকলে একটাই থাকে, মান 40', single.length === 1 && single[0].obtained === 40);
const fresh = applyBuiltMarks([], built ? [built] : []);
ok('রেকর্ড না থাকলে নতুন যোগ হয়', fresh.length === 1 && fresh[0].obtained === 40);
const other: any = { ...oldRec, id: 'mrk_ccc', studentId: 'st2', obtained: 30 };
const untouched = applyBuiltMarks([oldRec, other], built ? [built] : []);
ok('অন্য ছাত্রের রেকর্ড অপরিবর্তিত', untouched.find(m => m.studentId === 'st2')?.obtained === 30);

// সেভের পথ সত্যিই এই helper ব্যবহার করে কিনা (source pin)।
const ctx = fs.readFileSync('context/AppContext.tsx', 'utf8');
ok('AppContext bulk সেভে applyBuiltMarks', ctx.includes('applyBuiltMarks('));
const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
ok('মোবাইল এন্ট্রি latestMarkFor পড়ে', mobile.includes('latestMarkFor('));
ok('মোবাইল unsaved edit স্ন্যাপশটে মুছে যায় না (dirty guard)', mobile.includes('marksDirtyRef'));
const desktop = fs.readFileSync('components/MarksEntry.tsx', 'utf8');
ok('ডেস্কটপ এন্ট্রি latestMarkFor পড়ে', desktop.includes('latestMarkFor('));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
