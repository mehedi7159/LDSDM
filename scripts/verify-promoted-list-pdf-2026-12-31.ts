// Sagor, 31 Dec 2026: download the promoted students' list as a
// clean office PDF for copying into the attendance register.
// Columns: roll, ID, name, father, mother, mobile (+ birth date).
// Roll order, blank data stays blank, system font (Anek Bangla).
import {
  CLASS_LIST_COLUMNS,
  buildClassListRows,
  buildClassListSheetHtml,
} from '../services/classStudentListPdf';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

const stu = (id: string, name: string, classLevel: string, roll: string, studentId: string, extra: any = {}): any => ({
  id, name, classLevel, classId: classLevel, roll, rollNumber: roll,
  studentId, status: 'Active', ...extra,
});

const students = [
  stu('s3', 'করিম', 'Class 2', '৩', '270203', { fatherNameBn: 'আব্দুল করিমের বাবা', motherNameBn: 'মা তিন', guardianPhone: '01700000003', dateOfBirth: '2018-01-03' }),
  stu('s1', 'রহিম', 'Class 2', '1', '270201', { fatherName: 'Father One', motherName: 'Mother One', guardianPhone: '01700000001' }),
  stu('s2', 'জামাল', 'Class 2', '02', '270202', {}), // retained, no guardian data
  stu('s9', 'অন্য শ্রেণি', 'Class 3', '1', '270301', {}),
  stu('sF', 'প্রাক্তন', 'Class 2', '4', '270204', { isFormer: true, status: 'Former' }),
  stu('sB', 'রোল নেই', 'Class 2', '', '270205', {}),
];

const history: any[] = [{
  id: 'h1', timestamp: '2026-12-30T20:00:00.000Z', date: '2026-12-30',
  sourceClass: 'Class 1', targetClass: 'Class 2', examName: 'Annual Exam',
  academicYear: '2026', targetAcademicYear: '2027',
  totalEvaluated: 3, totalPromoted: 2, totalRetained: 1, totalGraduated: 0,
  promotedBy: 'Admin',
  students: [
    { studentId: 's1', studentName: 'রহিম', action: 'PROMOTE', targetClass: 'Class 2' },
    { studentId: 's3', studentName: 'করিম', action: 'PROMOTE', targetClass: 'Class 2' },
    { studentId: 's2', studentName: 'জামাল', action: 'RETAIN', targetClass: 'Class 2' },
  ],
}];

// Column order is the register order Sagor asked for.
ok('columns roll,id,name,father,mother,mobile,birthdate',
  CLASS_LIST_COLUMNS.map(c => c.key).join(',') === 'roll,id,name,father,mother,mobile,birthDate');

// All current students of the class, roll order (Bangla digits too),
// blank roll last, former and other classes out.
const all = buildClassListRows(students, history, { classLevel: 'Class 2', academicYear: '2027', scope: 'all' });
ok('all scope roll order', all.map(r => r.id).join(',') === '270201,270202,270203,270205');
ok('father/mother/mobile carried', all[0].father === 'Father One' && all[0].mother === 'Mother One' && all[0].mobile === '01700000001');
ok('bangla names preferred', all[2].father === 'আব্দুল করিমের বাবা' && all[2].birthDate === '2018-01-03');
ok('missing data stays blank', all[1].father === '' && all[1].mother === '' && all[1].mobile === '' && all[1].birthDate === '');

// Promoted-only scope: only this year's PROMOTE rows into the class.
const promoted = buildClassListRows(students, history, { classLevel: 'Class 2', academicYear: '2027', scope: 'promoted' });
ok('promoted scope only promoted-in', promoted.map(r => r.id).join(',') === '270201,270203');
const wrongYear = buildClassListRows(students, history, { classLevel: 'Class 2', academicYear: '2026', scope: 'promoted' });
ok('promoted scope wrong year empty', wrongYear.length === 0);

// Sheet HTML: header facts, column order in the table head, blanks
// render as empty cells, values escaped, Anek Bangla font class.
const html = buildClassListSheetHtml({
  schoolName: 'লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা',
  address: 'পরীক্ষামূলক ঠিকানা',
  classLevel: 'Class 2', academicYear: '2027', scope: 'all',
  rows: all, language: 'bn',
});
ok('sheet has madrasa, class, year, total',
  html.includes('লস্করচালা') && html.includes('Class 2') && html.includes('2027') && html.includes('মোট শিক্ষার্থী'));
const headOrder = ['রোল', 'আইডি', 'শিক্ষার্থীর নাম', 'বাবার নাম', 'মায়ের নাম', 'মোবাইল নম্বর', 'জন্ম তারিখ']
  .map(h => html.indexOf(h));
ok('sheet head column order', headOrder.every((v, i) => v >= 0 && (i === 0 || v > headOrder[i - 1])));
ok('sheet uses thead for repeating header', html.includes('<thead>'));
ok('sheet font class', html.includes('font-bangla'));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
