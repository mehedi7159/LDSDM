/**
 * অধ্যক্ষ ডায়েরি (15 Dec 2026) — rule-based auto to-do + তথ্যভিত্তিক
 * পরামর্শ from live data. NOT AI: every item is a plain count over the
 * records passed in, labelled as such in the UI. A signal fires only
 * when the underlying data was actually passed and shows a real gap —
 * missing input stays silent, never an invented figure (house rule:
 * unrecorded data shows as nothing, not a made-up number).
 *
 * Pure: no React, no storage, no network. The coordinator (mobile
 * shell) passes context arrays straight in and maps `door` keys to
 * its own navigation.
 */
import type {
  AcademicTeacher, ClassFeeStructure, ClassTeacherAssignment, Exam,
  ExamSubjectAssignment, FinanceTransaction, MarkRecord, NoticeItem,
  SchoolClass, StaffLeaveRecord, Student, Subject,
} from '../types';
import type { SeatPlanRecord } from '../types/seatPlan';
import type { DailyStudentAttendanceRecord } from './dailyAttendanceService';
import type { FeeTypeDef } from './feeTypes';
import {
  calculateTotalDues, localMonthStr, type TotalDuesSummary,
} from './studentDuesService';
import { toBengali } from './utils';
import { upcomingItems, holidayOnDate, bnDateLong } from './academicCalendarGrid';
import type { AcademicCalendarEvent } from '../types/academic';

/** Navigation keys the coordinator maps to mobile modules. */
export type PrincipalDiaryDoor =
  | 'attendance' | 'leaves' | 'admissions' | 'staff' | 'exams'
  | 'marks' | 'dues' | 'finance' | 'students' | 'teachers'
  | 'seatplan' | 'notices' | 'routine' | 'evaluation' | 'calendar';

export type PrincipalDiaryPriority = 'urgent' | 'high' | 'normal' | 'low';

export interface PrincipalDiaryTodo {
  id: string;
  priority: PrincipalDiaryPriority;
  titleBn: string;
  detailBn: string;
  /** Real record count behind the item, when countable. */
  count?: number;
  door: PrincipalDiaryDoor;
}

export interface PrincipalDiarySuggestion {
  id: string;
  titleBn: string;
  detailBn: string;
  door: PrincipalDiaryDoor;
}

export interface PrincipalDiary {
  /** Priority-ordered: urgent → high → normal → low. */
  todos: PrincipalDiaryTodo[];
  suggestions: PrincipalDiarySuggestion[];
}

export interface PrincipalDiaryInput {
  /** Local today, YYYY-MM-DD (caller passes device-local date). */
  today: string;
  students?: Student[];
  teachers?: AcademicTeacher[];
  classes?: SchoolClass[];
  attendanceRecords?: DailyStudentAttendanceRecord[];
  staffLeaves?: StaffLeaveRecord[];
  /** Unified/office/online admission rows — only `status` is read.
   *  Pending = pending / PENDING / interview_called. */
  admissionApplications?: { status?: string }[];
  /** Use when the list itself is not at hand (count wins over list). */
  pendingAdmissionsCount?: number;
  /** AppContext pendingMembers (only length is read). */
  pendingMembers?: unknown[];
  pendingMembersCount?: number;
  exams?: Exam[];
  subjects?: Subject[];
  marks?: MarkRecord[];
  examSubjectAssignments?: ExamSubjectAssignment[];
  classTeacherAssignments?: ClassTeacherAssignment[];
  /** undefined = seat-plan data unknown → signal stays silent.
   *  Pass [] when known that no plan is saved. */
  seatPlans?: SeatPlanRecord[];
  /** undefined = notices not loaded → staleness stays silent. */
  notices?: NoticeItem[];
  /** Precomputed shared dues total (e.g. mobile shell's
   *  allDuesSummary). When absent, computed from the fee data below
   *  via the same calculateTotalDues — one figure everywhere. */
  duesSummary?: TotalDuesSummary;
  feeStructures?: ClassFeeStructure[];
  transactions?: FinanceTransaction[];
  feeTypes?: FeeTypeDef[];
  agingFallbackStartMonth?: string;
  /** শিক্ষক মূল্যায়ন রেকর্ড — চুক্তি নবায়নের মনে করানো। undefined = নীরব। */
  teacherEvaluations?: { teacherId: string; contractEnd?: string; academicYear?: string }[];
  /** Academic calendar events — approaching exam/holiday/event todos. */
  calendarEvents?: AcademicCalendarEvent[];
}

const PRIORITY_RANK: Record<PrincipalDiaryPriority, number> = {
  urgent: 0, high: 1, normal: 2, low: 3,
};

const bn = (n: number | string) => toBengali(n);
const taka = (n: number) => `৳${bn(Math.round(n).toLocaleString('en-IN'))}`;
const isActiveStudent = (s: Student) =>
  (s.status === 'Active' || s.status === 'active') && !s.isFormer;

/** Civil-date weekday (never UTC midnight — timezone cannot shift it).
 *  Friday is the madrasa weekly holiday: no attendance is ever due. */
function isFriday(dateStr: string): boolean {
  const p = dateStr.split('-').map(Number);
  if (p.length !== 3 || p.some(n => !Number.isFinite(n))) return false;
  return new Date(p[0], p[1] - 1, p[2]).getDay() === 5;
}

function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function buildPrincipalDiary(input: PrincipalDiaryInput): PrincipalDiary {
  const today = String(input.today || '').slice(0, 10);
  const students = (input.students || []).filter(isActiveStudent);
  const classes = input.classes || [];
  const todos: PrincipalDiaryTodo[] = [];
  const suggestions: PrincipalDiarySuggestion[] = [];

  const classLabel = (classLevel: string) => {
    const cls = classes.find(c => c.name === classLevel);
    return cls?.nameBn || cls?.name || classLevel;
  };

  // --- আজকের হাজিরা বাকি -------------------------------------------
  const todayRecords = (input.attendanceRecords || []).filter(r => r.date === today);
  if (input.attendanceRecords && students.length > 0 && !isFriday(today) && !holidayOnDate(input.calendarEvents || [], input.notices || [], today)) {
    const recordedClasses = new Set(todayRecords.map(r => r.classLevel));
    const classLevels = [...new Set(students.map(s => s.classLevel).filter(Boolean))];
    const pendingClasses = classLevels.filter(cl => !recordedClasses.has(cl));
    if (pendingClasses.length > 0) {
      const names = pendingClasses.slice(0, 4).map(classLabel).join(', ');
      const more = pendingClasses.length > 4
        ? ` সহ আরও ${bn(pendingClasses.length - 4)}টি শ্রেণি` : '';
      todos.push({
        id: 'attendance-pending', priority: 'urgent', door: 'attendance',
        count: pendingClasses.length,
        titleBn: 'আজকের হাজিরা বাকি',
        detailBn: `${bn(pendingClasses.length)}টি শ্রেণির হাজিরা এখনো নেওয়া হয়নি: ${names}${more}।`,
      });
    }
    // Absent spike — recorded rows only, never an assumed rate.
    if (todayRecords.length >= 10) {
      const absent = todayRecords.filter(r => r.status === 'ABSENT').length;
      const pct = Math.round((absent / todayRecords.length) * 100);
      if (pct >= 20) {
        suggestions.push({
          id: 'attendance-absent-spike', door: 'attendance',
          titleBn: 'আজ অনুপস্থিত বেশি',
          detailBn: `আজ রেকর্ড হওয়া ${bn(todayRecords.length)} জনের মধ্যে ${bn(absent)} জন (${bn(pct)}%) অনুপস্থিত। অভিভাবকদের জানিয়ে কারণ জেনে নেওয়া যেতে পারে।`,
        });
      }
    }
  }

  // --- ছুটির আবেদন --------------------------------------------------
  const pendingLeaves = (input.staffLeaves || []).filter(l => l.status === 'PENDING');
  if (pendingLeaves.length > 0) {
    const waits = pendingLeaves
      .map(l => (l.appliedAt ? daysBetween(l.appliedAt, today) : null))
      .filter((d): d is number => d !== null && d >= 0);
    const oldest = waits.length ? Math.max(...waits) : null;
    todos.push({
      id: 'leaves-pending', priority: 'high', door: 'leaves',
      count: pendingLeaves.length,
      titleBn: 'ছুটির আবেদন অনুমোদন বাকি',
      detailBn: `${bn(pendingLeaves.length)}টি ছুটির আবেদন সিদ্ধান্তের অপেক্ষায়${oldest !== null && oldest > 0 ? ` — সবচেয়ে পুরনোটি ${bn(oldest)} দিন ধরে` : ''}।`,
    });
  }

  // --- ভর্তির আবেদন --------------------------------------------------
  const pendingAdmissions = input.pendingAdmissionsCount
    ?? (input.admissionApplications || []).filter(a =>
      ['pending', 'interview_called'].includes(String(a.status || '').toLowerCase())).length;
  if (pendingAdmissions > 0) {
    todos.push({
      id: 'admissions-pending', priority: 'high', door: 'admissions',
      count: pendingAdmissions,
      titleBn: 'ভর্তির আবেদন বাকি',
      detailBn: `${bn(pendingAdmissions)}টি ভর্তির আবেদন সিদ্ধান্তের অপেক্ষায়।`,
    });
  }

  // --- নতুন সদস্য অনুমোদন --------------------------------------------
  const pendingMembers = input.pendingMembersCount ?? (input.pendingMembers || []).length;
  if (pendingMembers > 0) {
    todos.push({
      id: 'members-pending', priority: 'high', door: 'staff',
      count: pendingMembers,
      titleBn: 'নতুন সদস্য অনুমোদন বাকি',
      detailBn: `${bn(pendingMembers)} জন নতুন সদস্য অনুমোদনের অপেক্ষায় — অনুমোদন না পেলে তারা লগইন করতে পারবেন না।`,
    });
  }

  // --- পরীক্ষা: সিট প্ল্যান + নম্বর এন্ট্রি ------------------------------
  const liveExams = (input.exams || []).filter(e =>
    e.status !== 'FINALIZED' && e.status !== 'ARCHIVED' && e.status !== 'DRAFT');
  const examName = (e: Exam) => e.nameBn || e.name;

  for (const exam of liveExams) {
    const startsIn = exam.startDate ? daysBetween(today, exam.startDate) : null;
    const endedAgo = exam.endDate ? daysBetween(exam.endDate, today) : null;
    const running = (exam.startDate && exam.endDate)
      ? exam.startDate <= today && today <= exam.endDate
      : exam.status === 'SCHEDULED' || exam.status === 'MARKS_ENTRY';

    // Seat plan: running exam, or starting within 14 days.
    if (input.seatPlans && (running || (startsIn !== null && startsIn >= 0 && startsIn <= 14))) {
      const plan = input.seatPlans.find(p => p.examId === exam.id);
      const unseated = plan?.unseatedStudentIds?.length ?? 0;
      if (!plan || (plan.assignments?.length ?? 0) === 0) {
        todos.push({
          id: `seatplan-missing-${exam.id}`, priority: 'high', door: 'seatplan',
          titleBn: 'সিট প্ল্যান করা হয়নি',
          detailBn: `${examName(exam)}${running ? ' চলছে' : ` ${bn(startsIn ?? 0)} দিন পর শুরু`} — এখনো কোনো সিট প্ল্যান সেভ হয়নি।`,
        });
      } else if (unseated > 0) {
        todos.push({
          id: `seatplan-unseated-${exam.id}`, priority: 'high', door: 'seatplan',
          count: unseated,
          titleBn: 'সিট প্ল্যানে আসন বাকি',
          detailBn: `${examName(exam)}-এর সিট প্ল্যানে ${bn(unseated)} জন শিক্ষার্থী আসন পায়নি।`,
        });
      }
    }

    // Marks: running, in marks-entry, or ended within 14 days.
    const marksRelevant = running || exam.status === 'MARKS_ENTRY'
      || (endedAgo !== null && endedAgo >= 0 && endedAgo <= 14);
    if (marksRelevant && input.subjects && input.marks) {
      // Scheduled subjects — same rule as examService
      // .scheduledExamSubjectIds (assignments ∪ subject.examIds,
      // inactive subjects excluded), inlined to keep this pure.
      const liveSubjects = input.subjects.filter(s => s.status !== 'INACTIVE');
      const scheduledIds = new Set<string>();
      for (const a of input.examSubjectAssignments || []) {
        if (a.examId === exam.id && a.status === 'ACTIVE'
          && liveSubjects.some(s => s.id === a.subjectId)) scheduledIds.add(a.subjectId);
      }
      for (const s of liveSubjects) {
        if (s.examIds?.includes(exam.id)) scheduledIds.add(s.id);
      }
      // shortcut: expected cells = scheduled subjects × active students
      // of that class (group subjects only count matching/unknown group).
      // Upgrade if per-student subject enrolment ever lands.
      let expected = 0;
      for (const s of liveSubjects) {
        if (!scheduledIds.has(s.id)) continue;
        expected += students.filter(st =>
          st.classLevel === s.classLevel
          && (!s.group || s.group === 'All' || !st.group || st.group === s.group)).length;
      }
      if (expected > 0) {
        const enteredCells = new Set(
          input.marks
            .filter(m => m.examId === exam.id && scheduledIds.has(m.subjectId))
            .map(m => `${m.studentId}|${m.subjectId}`));
        const missing = expected - enteredCells.size;
        if (missing > 0) {
          const ended = endedAgo !== null && endedAgo >= 0;
          todos.push({
            id: `marks-incomplete-${exam.id}`,
            priority: ended ? 'high' : 'normal', door: 'marks',
            count: missing,
            titleBn: 'নম্বর এন্ট্রি বাকি',
            detailBn: `${examName(exam)}: ${bn(expected)}টি নম্বরের মধ্যে ${bn(enteredCells.size)}টি এন্ট্রি হয়েছে, ${bn(missing)}টি বাকি।`,
          });
        }
      }
    }
  }

  // --- বকেয়া: দীর্ঘমেয়াদি + আদায়ের গতি -------------------------------
  let dues = input.duesSummary;
  if (!dues && input.feeStructures && input.transactions && students.length > 0) {
    dues = calculateTotalDues(
      students, input.feeStructures, input.transactions,
      today.slice(0, 7) || localMonthStr(), input.feeTypes,
      input.agingFallbackStartMonth);
  }
  if (dues) {
    const chronic = dues.entries.filter(e => e.dueMonthCount >= 3 && e.totalDue > 0);
    if (chronic.length > 0) {
      const amount = chronic.reduce((sum, e) => sum + e.totalDue, 0);
      const byClass = new Map<string, { n: number; amount: number }>();
      for (const e of chronic) {
        const row = byClass.get(e.profile.classLevel) || { n: 0, amount: 0 };
        row.n++; row.amount += e.totalDue;
        byClass.set(e.profile.classLevel, row);
      }
      const [topClass, top] = [...byClass.entries()]
        .sort((a, b) => b[1].n - a[1].n || b[1].amount - a[1].amount)[0];
      todos.push({
        id: 'dues-chronic', priority: 'high', door: 'dues',
        count: chronic.length,
        titleBn: 'দীর্ঘমেয়াদি বকেয়া আদায়',
        detailBn: `${bn(chronic.length)} জন শিক্ষার্থীর ৩ মাস বা তার বেশি বকেয়া — মোট ${taka(amount)}। সবচেয়ে বেশি ${classLabel(topClass)}-তে: ${bn(top.n)} জন, ${taka(top.amount)}।`,
      });
      if (byClass.size > 1 && top.n >= Math.ceil(chronic.length / 2)) {
        suggestions.push({
          id: 'dues-chronic-focus', door: 'dues',
          titleBn: `${classLabel(topClass)}-তে বকেয়া জমে আছে`,
          detailBn: `দীর্ঘমেয়াদি বকেয়ার অর্ধেকের বেশি এই এক শ্রেণিতেই (${bn(top.n)} জন, ${taka(top.amount)})। শ্রেণি শিক্ষকের মাধ্যমে এই শ্রেণিতে আগে যোগাযোগ করলে আদায় দ্রুত হতে পারে।`,
        });
      }
    }
    // Collection pace this month vs the month's elapsed share.
    const day = Number(today.slice(8, 10));
    const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
    if (dues.totalExpected > 0 && day >= 7) {
      const pct = dues.totalPaid / dues.totalExpected;
      if (pct < day / daysInMonth - 0.25) {
        suggestions.push({
          id: 'collection-low', door: 'finance',
          titleBn: 'এই মাসের ফি আদায় ধীর',
          detailBn: `মাসের ${bn(day)} তারিখ পর্যন্ত প্রত্যাশিত ${taka(dues.totalExpected)}-এর মধ্যে আদায় হয়েছে ${taka(dues.totalPaid)} (${bn(Math.round(pct * 100))}%)। অভিভাবকদের ফি-রিমাইন্ডার পাঠানো যেতে পারে।`,
        });
      }
    }
    // Debtors the office cannot even phone.
    const unreachableDebtors = dues.entries.filter(e =>
      e.totalDue > 0 && !String(e.profile.student.guardianPhone || '').replace(/\D/g, '').slice(5));
    if (unreachableDebtors.length > 0) {
      suggestions.push({
        id: 'dues-unreachable', door: 'students',
        titleBn: 'বকেয়া আছে, ফোন নম্বর নেই',
        detailBn: `বকেয়া থাকা ${bn(unreachableDebtors.length)} জন শিক্ষার্থীর অভিভাবকের ফোন নম্বর রেকর্ডে নেই — তাদের কাছে রিমাইন্ডার পাঠানো যাচ্ছে না।`,
      });
    }
  }

  // --- শিক্ষার্থীর অভিভাবক তথ্য ঘাটতি ---------------------------------
  const missingGuardian = students.filter(s =>
    !String(s.guardianPhone || '').replace(/\D/g, '').slice(5)
    || (!String(s.guardianName || '').trim() && !String(s.fatherName || '').trim() && !String(s.fatherNameBn || '').trim()));
  if (missingGuardian.length > 0) {
    const noPhone = students.filter(s => !String(s.guardianPhone || '').replace(/\D/g, '').slice(5)).length;
    todos.push({
      id: 'students-missing-guardian', priority: 'normal', door: 'students',
      count: missingGuardian.length,
      titleBn: 'অভিভাবকের তথ্য অসম্পূর্ণ',
      detailBn: `${bn(missingGuardian.length)} জন শিক্ষার্থীর অভিভাবকের তথ্য অসম্পূর্ণ${noPhone > 0 ? ` — ${bn(noPhone)} জনের ফোন নম্বরই নেই` : ''}।`,
    });
  }

  // --- শিক্ষক বণ্টন ঘাটতি ---------------------------------------------
  const nonTeaching = /অধ্যক্ষ|principal|head|হিসাব|accountant|cashier|অফিস|office|কেরানি|clerk/i;
  const unassignedTeachers = (input.teachers || []).filter(t =>
    t.status === 'ACTIVE'
    && !nonTeaching.test(t.designation || '')
    && !(t.assignedClasses?.length) && !(t.assignedSubjects?.length));
  if (unassignedTeachers.length > 0) {
    todos.push({
      id: 'teachers-unassigned', priority: 'normal', door: 'teachers',
      count: unassignedTeachers.length,
      titleBn: 'শিক্ষকের ক্লাস/বিষয় বণ্টন বাকি',
      detailBn: `${bn(unassignedTeachers.length)} জন শিক্ষকের কোনো ক্লাস বা বিষয় বণ্টন করা হয়নি: ${unassignedTeachers.slice(0, 3).map(t => t.nameBn || t.name).join(', ')}${unassignedTeachers.length > 3 ? ' সহ আরও' : ''}।`,
    });
  }
  if (input.classTeacherAssignments) {
    const covered = new Set(input.classTeacherAssignments
      .filter(a => a.status === 'ACTIVE').map(a => a.classId));
    const uncovered = classes.filter(c =>
      c.status !== 'INACTIVE' && !covered.has(c.id)
      && students.some(s => s.classLevel === c.name));
    if (uncovered.length > 0) {
      suggestions.push({
        id: 'class-teacher-missing', door: 'teachers',
        titleBn: 'শ্রেণি শিক্ষক নেই এমন শ্রেণি',
        detailBn: `${bn(uncovered.length)}টি শ্রেণিতে শিক্ষার্থী থাকলেও শ্রেণি শিক্ষক বণ্টন করা হয়নি: ${uncovered.slice(0, 4).map(c => c.nameBn || c.name).join(', ')}।`,
      });
    }
  }

  // --- নোটিশের ধারাবাহিকতা (শুধু ডাটা এলে) ------------------------------
  if (input.notices) {
    const latest = input.notices
      .map(n => String(n.createdAt || n.date || '').slice(0, 10))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .pop();
    const age = latest ? daysBetween(latest, today) : null;
    if (!latest || (age !== null && age > 14)) {
      suggestions.push({
        id: 'notice-stale', door: 'notices',
        titleBn: latest ? 'অনেকদিন নতুন নোটিশ নেই' : 'কোনো নোটিশ নেই',
        detailBn: latest
          ? `শেষ নোটিশ দেওয়া হয়েছে ${bn(age ?? 0)} দিন আগে। পরীক্ষা/ছুটি/ফি নিয়ে একটি হালনাগাদ নোটিশ দেওয়া যেতে পারে।`
          : 'এখনো কোনো নোটিশ দেওয়া হয়নি। অভিভাবকদের জন্য একটি নোটিশ দিয়ে শুরু করা যেতে পারে।',
      });
    }
  }

  // --- ক্যালেন্ডার: সামনে আসা পরীক্ষা/ছুটি/অনুষ্ঠান (৭ দিন) ----------
  if (input.calendarEvents || input.exams) {
    for (const item of upcomingItems(input.calendarEvents || [], input.exams || [], input.notices || [], today, 7).slice(0, 3)) {
      const when = item.daysLeft === 0 ? 'আজ' : item.daysLeft === 1 ? 'আগামীকাল' : `${bn(item.daysLeft)} দিন পর`;
      todos.push({
        id: `calendar-${item.id}`, priority: item.daysLeft <= 1 ? 'high' : 'normal', door: 'calendar',
        titleBn: `${item.title} — ${when}`,
        detailBn: `${bnDateLong(item.startDate)}${item.startDate !== item.endDate ? ` থেকে ${bnDateLong(item.endDate)}` : ''}। প্রস্তুতি ও নোটিশ ঠিক আছে কিনা দেখে নিন।`,
      });
    }
  }

  // --- শিক্ষকের চুক্তি নবায়ন (৬০ দিনের মধ্যে / মেয়াদ শেষ) ----------
  if (input.teacherEvaluations) {
    // contractRenewalsDue-এর একই নিয়ম (teacherEvaluation.ts) — diary
    // pure রাখতে এখানে হিসাবটা সরাসরি (firebase import এড়াতে)।
    const latestEnd = new Map<string, string>();
    for (const r of input.teacherEvaluations) {
      if (!r?.teacherId || !r.contractEnd) continue;
      const prev = latestEnd.get(r.teacherId);
      if (!prev || r.contractEnd > prev) latestEnd.set(r.teacherId, r.contractEnd);
    }
    const due = [...latestEnd.entries()]
      .map(([teacherId, contractEnd]) => ({ teacherId, contractEnd, daysLeft: daysBetween(today, contractEnd) }))
      .filter((d): d is { teacherId: string; contractEnd: string; daysLeft: number } =>
        d.daysLeft !== null && d.daysLeft <= 60)
      .sort((a, b) => a.daysLeft - b.daysLeft);
    if (due.length > 0) {
      const nameOf = (id: string) => {
        const t = (input.teachers || []).find(x => x.id === id);
        return t?.nameBn || t?.name || 'শিক্ষক';
      };
      const expired = due.filter(d => d.daysLeft < 0).length;
      todos.push({
        id: 'teacher-contract-renewal',
        priority: expired > 0 ? 'urgent' : 'high',
        door: 'evaluation',
        count: due.length,
        titleBn: 'শিক্ষকের চুক্তি নবায়ন বাকি',
        detailBn: due.slice(0, 3).map(d =>
          `${nameOf(d.teacherId)} — ${d.daysLeft < 0 ? `মেয়াদ শেষ ${bn(-d.daysLeft)} দিন আগে` : `${bn(d.daysLeft)} দিন বাকি`}`,
        ).join(' · ') + (due.length > 3 ? ` সহ মোট ${bn(due.length)} জন` : '') + '।',
      });
    }
  }

  todos.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  return { todos, suggestions: suggestions.slice(0, 4) };
}
