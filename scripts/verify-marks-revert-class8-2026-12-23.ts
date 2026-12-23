import * as fs from 'fs';
import { applyBuiltMarks, latestMarkFor, buildUpsertMarkPayload, visibleMarks, isClearedMark } from '../services/examService';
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
ok('মোবাইল এন্ট্রি latestMarksByStudent index পড়ে (24 Dec fluent; same latest-copy rule)', mobile.includes('latestMarksByStudent('));
ok('মোবাইল unsaved edit স্ন্যাপশটে মুছে যায় না (dirty guard)', mobile.includes('marksDirtyRef'));
const desktop = fs.readFileSync('components/MarksEntry.tsx', 'utf8');
ok('ডেস্কটপ এন্ট্রি latestMarksByStudent index পড়ে (24 Dec fluent; same latest-copy rule)', desktop.includes('latestMarksByStudent('));

// কেটে আবার এন্ট্রি (সাগর, 23 Dec সন্ধ্যা): ঘর ফাঁকা করে সেভ করলে
// রেকর্ডটা CLEARED চিহ্ন পাবে — পুরনো মান ফিরবে না, শূন্য-ফেলও হবে
// না, ফলাফলে নম্বর-ওঠেনি হিসেবে থাকবে। ডুপ্লিকেটের সব কপিতে যাবে।
const { mark: cleared } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 0, isAbsent: false, status: 'CLEARED', total: 50, fullMarks: 50, passMarks: 17 } as any,
  dupRec, subject, undefined, undefined,
);
ok('কাটা রেকর্ড CLEARED চিহ্ন পায়', !!cleared && isClearedMark(cleared));
ok('কাটা রেকর্ডে গ্রেড/পয়েন্ট নেই (ফেল নয়)', !!cleared && cleared.grade === undefined && cleared.gradePoint === undefined);
const clearedMerged = applyBuiltMarks(cloud, cleared ? [cleared] : []);
ok('কাটা ডুপ্লিকেটের সব কপিতে যায়', clearedMerged.length === 2 && clearedMerged.every(m => isClearedMark(m)));
ok('কাটার পর এন্ট্রি পেজ ফাঁকা দেখে (latestMarkFor undefined)', latestMarkFor(clearedMerged, 'st1', 'sub-ict-8', 'annual') === undefined);
ok('visibleMarks কাটা রেকর্ড বাদ দেয়', visibleMarks(clearedMerged).length === 0);
const clearedDelta = diffChangedRecords(cloud, clearedMerged, (r: any) => String(r.id));
ok('কাটার delta দুটো id-ই ক্লাউডে পাঠায়', clearedDelta.length === 2);

// কাটার পর আবার এন্ট্রি: নতুন নম্বর থাকে, কাটা চিহ্ন থাকে না।
const { mark: reentered } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 33, total: 50, fullMarks: 50, passMarks: 17 } as any,
  undefined, subject, undefined, undefined,
);
ok('আবার এন্ট্রিতে status SUBMITTED', reentered?.status === 'SUBMITTED' && reentered?.obtained === 33);
const reMerged = applyBuiltMarks(clearedMerged, reentered ? [reentered] : []);
ok('আবার এন্ট্রির পর সব কপিতে নতুন নম্বর', reMerged.every(m => m.obtained === 33 && !isClearedMark(m)));
ok('আবার এন্ট্রির পর latestMarkFor নতুনটা দেয়', latestMarkFor(reMerged, 'st1', 'sub-ict-8', 'annual')?.obtained === 33);

// অনুপস্থিত ↔ নম্বর: দুই দিকেই চিহ্ন ঠিকমতো বদলায়।
const { mark: absentMark } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 0, isAbsent: true, total: 50, fullMarks: 50, passMarks: 17 } as any,
  dupRec, subject, undefined, undefined,
);
ok('নম্বর থেকে অনুপস্থিত হয়', absentMark?.isAbsent === true && absentMark?.obtained === 0);
const { mark: backToMark } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 28, isAbsent: false, total: 50, fullMarks: 50, passMarks: 17 } as any,
  absentMark || undefined, subject, undefined, undefined,
);
ok('অনুপস্থিত থেকে নম্বরে ফেরে', backToMark?.isAbsent === false && backToMark?.obtained === 28);

// অংশভিত্তিক: এক অংশ কেটে বাকিটা থাকলে মোট বাকি অংশেরই হয়,
// কাটা অংশ undefined (পুরনো অংশ ফেরে না)।
const compSubject: any = { ...subject, hasCQ: true, hasMCQ: true, cqMarks: 30, mcqMarks: 20 };
const compExisting: any = { ...dupRec, obtained: 40, obtainedCQ: 25, obtainedMCQ: 15 };
const { mark: compCut } = buildUpsertMarkPayload(
  { studentId: 'st1', subjectId: 'sub-ict-8', examId: 'annual', obtained: 15, obtainedMCQ: 15, total: 50, fullMarks: 50, passMarks: 17 } as any,
  compExisting, compSubject, undefined, undefined,
);
ok('এক অংশ কাটলে সেই অংশ ফাঁকা, মোট বাকিটার', compCut?.obtainedCQ === undefined && compCut?.obtained === 15);

// সেভের পথগুলো কাটা পাঠায় কিনা (source pin)।
ok('মোবাইল ফাঁকা ঘরে CLEARED পাঠায়', mobile.includes("status: 'CLEARED'"));
ok('ডেস্কটপ ফাঁকা ঘরে CLEARED পাঠায়', desktop.includes("status: 'CLEARED'"));
ok('AppContext state-এ visibleMarks ছাঁকে', ctx.includes('visibleMarks('));

// সেভ বাটন নীরব নয় (সাগর, 23 Dec সন্ধ্যা): সফল বার্তা বাটনের
// কাছেও দেখাবে (আগে শুধু পেজের ওপরে ছিল, তালিকার শেষে বাটন
// চাপলে কিছুই দেখা যেত না), সব ঘর ফাঁকা হলে কারণ দেখাবে, আর
// সেভ চলাকালে বাটন 'সংরক্ষণ হচ্ছে…' দেখাবে।
ok('সেভের ফল বাটনের কাছে দেখায়', mobile.includes('data-marks-save-result'));
ok('সব ঘর ফাঁকা হলে নীরব নয়, কারণ দেখায়', mobile.includes('কোনো ঘরে নম্বর নেই'));
ok('সেভ বাটন cloud-এর জন্য আটকে থাকে না (instant)', !mobile.includes('setMarksSaving(true)'));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
