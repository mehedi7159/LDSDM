// অধ্যক্ষ ডায়েরি (15 Dec 2026): rule-based auto to-do + তথ্যভিত্তিক পরামর্শ
// from live data only. Every signal fires only on real records — an
// all-clear input must produce an empty diary, never invented counts.
import { readFileSync, existsSync } from 'node:fs';
import { buildPrincipalDiary } from '../services/principalDiary';

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
};

const TODAY = '2026-12-15'; // Tuesday
const st = (over: Record<string, unknown> = {}) => ({
  id: Math.random().toString(36).slice(2), name: 'ছাত্র', status: 'Active',
  classLevel: 'Class 6', guardianName: 'অভিভাবক', guardianPhone: '01712345678',
  admissionDate: '2026-01-05', ...over,
}) as any;
const ids = (d: any) => d.todos.map((t: any) => t.id);
const sids = (d: any) => d.suggestions.map((s: any) => s.id);

// 1. Empty / all-clear: no todos, no suggestions, no invented figures.
const empty = buildPrincipalDiary({ today: TODAY });
check('empty diary', empty.todos.length === 0 && empty.suggestions.length === 0, JSON.stringify(empty));

const clearStudents = [st({ id: 's1' }), st({ id: 's2' })];
const clear = buildPrincipalDiary({
  today: TODAY,
  students: clearStudents,
  classes: [{ id: 'c6', name: 'Class 6', nameBn: '৬ষ্ঠ শ্রেণি', order: 6 }] as any,
  attendanceRecords: clearStudents.map(s => ({
    id: `${TODAY}_${s.id}`, date: TODAY, studentId: s.id, classLevel: 'Class 6', status: 'PRESENT',
  })) as any,
  teachers: [{ id: 't1', name: 'শিক্ষক', status: 'ACTIVE', assignedClasses: ['Class 6'], assignedSubjects: ['sub1'] }] as any,
  staffLeaves: [{ id: 'l1', status: 'APPROVED' }] as any,
  admissionApplications: [{ id: 'a1', status: 'approved' }] as any,
  pendingMembers: [],
  notices: [{ id: 'n1', title: 'নোটিশ', createdAt: '2026-12-14T09:00:00' }] as any,
});
check('all-clear diary empty', clear.todos.length === 0 && clear.suggestions.length === 0, JSON.stringify(clear));

// 2. Attendance pending: class with active students but no record today.
//    Friday = weekly holiday, never pending.
const att = buildPrincipalDiary({
  today: TODAY,
  students: [st({ id: 's1' }), st({ id: 's2', classLevel: 'Class 7' })],
  classes: [
    { id: 'c6', name: 'Class 6', nameBn: '৬ষ্ঠ শ্রেণি', order: 6 },
    { id: 'c7', name: 'Class 7', nameBn: '৭ম শ্রেণি', order: 7 },
  ] as any,
  attendanceRecords: [{ id: `${TODAY}_s1`, date: TODAY, studentId: 's1', classLevel: 'Class 6', status: 'PRESENT' }] as any,
});
check('attendance pending one class', ids(att).includes('attendance-pending')
  && att.todos[0].count === 1 && att.todos[0].door === 'attendance'
  && att.todos[0].detailBn.includes('৭ম শ্রেণি'), JSON.stringify(att.todos));

const friday = buildPrincipalDiary({
  today: '2026-12-18', // Friday
  students: [st({ id: 's1' })],
  attendanceRecords: [],
});
check('friday no attendance todo', !ids(friday).includes('attendance-pending'), JSON.stringify(friday.todos));

// 3. Pending leaves / admissions / members — only pending statuses count.
const pending = buildPrincipalDiary({
  today: TODAY,
  staffLeaves: [
    { id: 'l1', status: 'PENDING', teacherName: 'ক', appliedAt: '2026-12-12' },
    { id: 'l2', status: 'APPROVED', teacherName: 'খ' },
  ] as any,
  admissionApplications: [
    { id: 'a1', status: 'pending' }, { id: 'a2', status: 'PENDING' },
    { id: 'a3', status: 'interview_called' }, { id: 'a4', status: 'admitted' },
    { id: 'a5', status: 'deleted' },
  ] as any,
  pendingMembers: [{ uid: 'u1' }, { uid: 'u2' }] as any,
});
const byId = Object.fromEntries(pending.todos.map(t => [t.id, t]));
check('leaves pending count 1', byId['leaves-pending']?.count === 1 && byId['leaves-pending'].door === 'leaves');
check('admissions pending count 3', byId['admissions-pending']?.count === 3 && byId['admissions-pending'].door === 'admissions',
  JSON.stringify(byId['admissions-pending']));
check('members pending count 2', byId['members-pending']?.count === 2 && byId['members-pending'].door === 'staff');

// Count-only admission/member inputs (coordinator may pass counts).
const countsOnly = buildPrincipalDiary({ today: TODAY, pendingAdmissionsCount: 4, pendingMembersCount: 1 });
check('count-only inputs', countsOnly.todos.find(t => t.id === 'admissions-pending')?.count === 4
  && countsOnly.todos.find(t => t.id === 'members-pending')?.count === 1);

// 4. Running exam: marks incomplete + seat plan not seated.
//    seatPlans undefined = unknown -> no seat-plan signal (never invented).
const examStudents = [st({ id: 's1' }), st({ id: 's2' })];
const examInput = {
  today: TODAY,
  students: examStudents,
  attendanceRecords: examStudents.map(s => ({
    id: `${TODAY}_${s.id}`, date: TODAY, studentId: s.id, classLevel: 'Class 6', status: 'PRESENT',
  })) as any,
  exams: [{
    id: 'ex1', name: 'Annual Exam 2026', nameBn: 'বার্ষিক পরীক্ষা ২০২৬',
    startDate: '2026-12-08', endDate: '2026-12-23', status: 'SCHEDULED',
  }] as any,
  subjects: [
    { id: 'sub1', name: 'Math', nameBn: 'গণিত', classLevel: 'Class 6', examIds: ['ex1'], status: 'ACTIVE' },
    { id: 'sub2', name: 'Bangla', nameBn: 'বাংলা', classLevel: 'Class 6', examIds: ['ex1'], status: 'ACTIVE' },
    { id: 'sub3', name: 'Old', classLevel: 'Class 6', examIds: ['ex1'], status: 'INACTIVE' },
  ] as any,
  marks: [{ id: 'm1', studentId: 's1', subjectId: 'sub1', examId: 'ex1', obtained: 80, total: 100 }] as any,
};
const examDiary = buildPrincipalDiary(examInput as any);
const marksTodo = examDiary.todos.find(t => t.id.startsWith('marks-incomplete'));
check('marks incomplete 3 of 4', !!marksTodo && marksTodo.count === 3 && marksTodo.door === 'marks',
  JSON.stringify(examDiary.todos));
check('seatplan unknown -> silent', !ids(examDiary).some((i: string) => i.startsWith('seatplan')));

const noPlan = buildPrincipalDiary({ ...examInput, seatPlans: [] } as any);
check('seatplan missing fires', noPlan.todos.some(t => t.id.startsWith('seatplan') && t.door === 'seatplan'),
  JSON.stringify(noPlan.todos));

const seated = buildPrincipalDiary({
  ...examInput,
  seatPlans: [{ id: 'ex1', examId: 'ex1', assignments: [{ studentId: 's1' }, { studentId: 's2' }], unseatedStudentIds: [] }],
} as any);
check('seatplan seated -> silent', !ids(seated).some((i: string) => i.startsWith('seatplan')));

const unseated = buildPrincipalDiary({
  ...examInput,
  seatPlans: [{ id: 'ex1', examId: 'ex1', assignments: [{ studentId: 's1' }], unseatedStudentIds: ['s2'] }],
} as any);
check('seatplan unseated count 1', unseated.todos.find(t => t.id.startsWith('seatplan'))?.count === 1);

// Finalized exam: no marks/seatplan signals.
const finalized = buildPrincipalDiary({
  ...examInput, seatPlans: [],
  exams: [{ ...examInput.exams[0], status: 'FINALIZED' }],
} as any);
check('finalized exam silent', !ids(finalized).some((i: string) => i.startsWith('marks') || i.startsWith('seatplan')));

// 5. Dues via fee data: chronic 3+ finished months + top class +
//    collection-low suggestion. Fee 500/mo from Jan, nothing paid ->
//    finished months Jan..Nov owed (current month never dues).
const feeStruct = [{ id: 'f6', classLevel: 'Class 6', monthlyTuition: 500, admissionFee: 0, examFee: 0, boardingFee: 0, bookFee: 0 }] as any;
const duesDiary = buildPrincipalDiary({
  today: TODAY,
  students: [st({ id: 's1' }), st({ id: 's2' })],
  attendanceRecords: ['s1', 's2'].map(id => ({
    id: `${TODAY}_${id}`, date: TODAY, studentId: id, classLevel: 'Class 6', status: 'PRESENT',
  })) as any,
  feeStructures: feeStruct,
  transactions: [],
});
const chronic = duesDiary.todos.find(t => t.id === 'dues-chronic');
check('chronic dues fires', !!chronic && chronic.count === 2 && chronic.door === 'dues', JSON.stringify(duesDiary));
check('chronic detail names class+amount', !!chronic && chronic.detailBn.includes('Class 6') && chronic.detailBn.includes('১১,০০০'),
  chronic?.detailBn);
check('collection-low suggestion', sids(duesDiary).includes('collection-low'), JSON.stringify(duesDiary.suggestions));

// Paid-up students: no chronic, no collection suggestion.
const paidTx = ['s1', 's2'].flatMap(studentId =>
  Array.from({ length: 12 }, (_, i) => ({
    id: `${studentId}-${i}`, type: 'INCOME', category: 'STUDENT_TUITION', amount: 500,
    date: `2026-${String(i + 1).padStart(2, '0')}-05`, feeMonth: `2026-${String(i + 1).padStart(2, '0')}`,
    studentId, voucherNo: 'MR', fundType: 'GENERAL', paymentMethod: 'CASH', payerOrPayee: 'x', createdAt: '',
  }))) as any;
const paidDiary = buildPrincipalDiary({
  today: TODAY, students: [st({ id: 's1' }), st({ id: 's2' })],
  attendanceRecords: ['s1', 's2'].map(id => ({
    id: `${TODAY}_${id}`, date: TODAY, studentId: id, classLevel: 'Class 6', status: 'PRESENT',
  })) as any,
  feeStructures: feeStruct, transactions: paidTx,
});
check('paid-up: no dues signals', !ids(paidDiary).includes('dues-chronic')
  && !sids(paidDiary).includes('collection-low'), JSON.stringify(paidDiary));

// 6. Missing guardian phone + teacher without class/subject.
const gaps = buildPrincipalDiary({
  today: TODAY,
  students: [st({ id: 's1', guardianPhone: '' }), st({ id: 's2', guardianPhone: '01712345678', guardianName: '', fatherName: '' })],
  attendanceRecords: ['s1', 's2'].map(id => ({
    id: `${TODAY}_${id}`, date: TODAY, studentId: id, classLevel: 'Class 6', status: 'PRESENT',
  })) as any,
  teachers: [
    { id: 't1', name: 'অধ্যক্ষ', designation: 'অধ্যক্ষ', status: 'ACTIVE', assignedClasses: [], assignedSubjects: [] },
    { id: 't2', name: 'নতুন শিক্ষক', designation: 'সহকারী শিক্ষক', status: 'ACTIVE', assignedClasses: [], assignedSubjects: [] },
    { id: 't3', name: 'হিসাবরক্ষক', designation: 'হিসাবরক্ষক', status: 'ACTIVE', assignedClasses: [], assignedSubjects: [] },
    { id: 't4', name: 'ব্যস্ত শিক্ষক', status: 'ACTIVE', assignedClasses: ['Class 6'], assignedSubjects: [] },
  ] as any,
});
check('missing guardian info count 2', gaps.todos.find(t => t.id === 'students-missing-guardian')?.count === 2,
  JSON.stringify(gaps.todos));
check('unassigned teacher count 1 (principal/accountant excluded)',
  gaps.todos.find(t => t.id === 'teachers-unassigned')?.count === 1, JSON.stringify(gaps.todos));

// 7. Notice staleness only when notices data is passed.
const stale = buildPrincipalDiary({
  today: TODAY,
  notices: [{ id: 'n1', title: 'পুরনো', createdAt: '2026-11-20T09:00:00' }] as any,
});
check('stale notice suggestion', sids(stale).includes('notice-stale'), JSON.stringify(stale.suggestions));
const noNotices = buildPrincipalDiary({ today: TODAY });
check('notices not passed -> silent', !sids(noNotices).includes('notice-stale'));
const zeroNotices = buildPrincipalDiary({ today: TODAY, notices: [] });
check('zero notices suggestion', sids(zeroNotices).includes('notice-stale'));

// 8. Absent spike suggestion from today's recorded attendance only.
const spikeStudents = Array.from({ length: 10 }, (_, i) => st({ id: `s${i}` }));
const spike = buildPrincipalDiary({
  today: TODAY, students: spikeStudents,
  attendanceRecords: spikeStudents.map((s, i) => ({
    id: `${TODAY}_${s.id}`, date: TODAY, studentId: s.id, classLevel: 'Class 6',
    status: i < 3 ? 'ABSENT' : 'PRESENT',
  })) as any,
});
check('absent spike suggestion', sids(spike).includes('attendance-absent-spike'), JSON.stringify(spike.suggestions));

// 9. Priority order: urgent (attendance) before high before normal.
const mixed = buildPrincipalDiary({
  today: TODAY,
  students: [st({ id: 's1', guardianPhone: '' })],
  attendanceRecords: [],
  staffLeaves: [{ id: 'l1', status: 'PENDING', teacherName: 'ক' }] as any,
});
const rank = { urgent: 0, high: 1, normal: 2, low: 3 } as Record<string, number>;
const ranks = mixed.todos.map(t => rank[t.priority]);
check('priority ordered', ranks.every((r, i) => i === 0 || ranks[i - 1] <= r)
  && mixed.todos[0].id === 'attendance-pending', JSON.stringify(mixed.todos.map(t => [t.id, t.priority])));

// 10. Component file exists with honest labelling + empty state.
const compPath = new URL('../components/mobile/PrincipalDiary.tsx', import.meta.url).pathname;
check('component exists', existsSync(compPath));
if (existsSync(compPath)) {
  const src = readFileSync(compPath, 'utf8');
  check('component labels তথ্যভিত্তিক পরামর্শ', src.includes('তথ্যভিত্তিক পরামর্শ'));
  check('component empty state সব কাজ শেষ', src.includes('সব কাজ শেষ'));
  check('component uses brand accent + dark parity', src.includes('var(--color-brand)') && src.includes('dark:bg-[#161d1a]'));
  check('component does not claim AI', !/AI পরামর্শ|কৃত্রিম বুদ্ধিমত্তা/.test(src));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
