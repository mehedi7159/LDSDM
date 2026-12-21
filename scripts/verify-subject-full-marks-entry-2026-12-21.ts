import * as fs from 'fs';
import { resolveEffectiveSubject, buildUpsertMarkPayload } from '../services/examService';
import { validateMarkRecord } from '../services/examValidation';
import { componentSpecs, componentTotal } from '../services/examProgress';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

// Sagor 21 Dec: subject list-এ মাসয়ালা পূর্ণমান 50 → 100 করা হয়েছে,
// কিন্তু পরীক্ষায় বসানোর সময়ের পুরনো কপি (assignment) 50-ই রয়ে গেছে।
// নম্বর এন্ট্রি বিষয়ের তালিকার বর্তমান মানই পড়বে।
const subject: any = {
  id: 'sub-masala', name: 'Masala', nameBn: 'মাসয়ালা', classLevel: 'Class 10',
  fullMarks: 100, passMarks: 33,
};
const staleAssignment: any = {
  id: 'exs-1', examId: 'annual', subjectId: 'sub-masala', classId: 'Class 10',
  fullMarks: 50, passMarks: 17, status: 'ACTIVE',
};

const eff = resolveEffectiveSubject(subject, staleAssignment);
ok('effective পূর্ণমান বিষয়ের বর্তমান 100', eff?.fullMarks === 100);
ok('effective পাস নম্বর বিষয়ের বর্তমান', eff?.passMarks === 33);

ok('80 বসানো যায়', validateMarkRecord(
  { studentId: 's1', subjectId: 'sub-masala', examId: 'annual', obtained: 80 },
  subject, staleAssignment,
).isValid);
ok('101 বাতিল', !validateMarkRecord(
  { studentId: 's1', subjectId: 'sub-masala', examId: 'annual', obtained: 101 },
  subject, staleAssignment,
).isValid);

const built = buildUpsertMarkPayload(
  { studentId: 's1', subjectId: 'sub-masala', examId: 'annual', obtained: 80 },
  undefined, subject, staleAssignment,
);
ok('সেভ হওয়া রেকর্ডে পূর্ণমান 100', built.mark?.fullMarks === 100 && built.mark?.total === 100);
ok('সেভ হওয়া নম্বর অপরিবর্তিত 80', built.mark?.obtained === 80);

// অংশভিত্তিক: বিষয়ে CQ 70 + MCQ 30 = 100, পুরনো কপিতে CQ 35 + MCQ 15 = 50
const compSubject: any = {
  ...subject, hasCQ: true, cqMarks: 70, cqPassMarks: 23,
  hasMCQ: true, mcqMarks: 30, mcqPassMarks: 10,
};
const staleComp: any = { ...staleAssignment, cqFullMarks: 35, mcqFullMarks: 15 };
const specs = componentSpecs(compSubject, staleComp);
ok('অংশের পূর্ণমান বিষয়ের বর্তমান (70+30)', specs.map(s => s.full).join('+') === '70+30');
ok('অংশের যোগফল পূর্ণমানের সমান', specs.reduce((a, s) => a + s.full, 0) === compSubject.fullMarks);
ok('CQ 60 বসানো যায়', !componentTotal({ cq: '60', mcq: '20' }, specs).error);
ok('CQ 71 বাতিল', !!componentTotal({ cq: '71', mcq: '20' }, specs).error);
ok('validate CQ 60 ঠিক', validateMarkRecord(
  { studentId: 's1', subjectId: 'sub-masala', examId: 'annual', obtained: 80, obtainedCQ: 60, obtainedMCQ: 20 },
  compSubject, staleComp,
).isValid);
const effComp = resolveEffectiveSubject(compSubject, staleComp);
ok('effective অংশ বিষয়ের বর্তমান', effComp?.cqMarks === 70 && effComp?.mcqMarks === 30);

// বিষয় না থাকলে পুরনো কপিই শেষ ভরসা (আচরণ আগের মতো)
ok('বিষয় ছাড়া assignment fallback', validateMarkRecord(
  { studentId: 's1', subjectId: 'x', examId: 'annual', obtained: 40 },
  undefined, staleAssignment,
).isValid);

// wiring: মোবাইল এন্ট্রি বিষয়ের মান আগে পড়ে
const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
ok('মোবাইল পূর্ণমান বিষয় আগে', mobile.includes(
  'const selectedFullMarks = selectedSubject?.fullMarks ?? selectedSubjectAssignment?.fullMarks ?? 100;'));
ok('মোবাইল পাস নম্বর বিষয় আগে', mobile.includes(
  'const selectedPassMarks = selectedSubject?.passMarks ?? selectedSubjectAssignment?.passMarks ?? 33;'));

console.log(`\n${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
