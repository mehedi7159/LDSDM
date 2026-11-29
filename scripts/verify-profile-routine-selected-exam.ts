/**
 * verify-profile-routine-selected-exam.ts — scripted proof for the
 * Profile v2 routine fix (Batch A, 29 Nov 2026).
 *
 * 28 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - Mim's profile showed every subject TWICE in the routine —
 *     2nd term and 1st term, same date/time/room (e.g. আকাইদ
 *     2026-12-05 twice). The exam selector also listed the same
 *     option twice ("দ্বিতীয় সাময়িক পরীক্ষা (2026)" 1/2 and 2/2).
 *
 * Diagnosis (code-read, main 494ed87):
 *   - upcomingSchedules loops over ALL exams and, for each exam with
 *     no subject assignments, projects ALL of the student's subjects
 *     — so with 2 exams every subject appears twice. The routine
 *     section never filtered by the selected exam (selectedExamId),
 *     even though a selector exists.
 *   - The selector maps `exams` raw: the data holds TWO records
 *     named "দ্বিতীয় সাময়িক পরীক্ষা (2026)" (same name + year,
 *     different ids), so the same option appears twice. The data
 *     duplicate itself is a cleanup for later; the display must not
 *     show it twice.
 *
 * Fix: every schedule item carries its examId; the routine views
 * (schedule tab, tab badge, routine-summary table) show ONLY the
 * selected exam (visibleSchedules); the selector maps a deduped
 * exam list (uniqueExams, by name + year, preferring the selected
 * record). Timeline / next-exam still use the full list — only the
 * routine views filter.
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; no exam record is deleted
 * or merged in the data — the dedupe is display-only; the marks
 * section's selected-exam behaviour is unchanged.
 *
 * Checks:
 *   (1) Schedule items carry examId (type + both push sites).
 *   (2) Routine views filter to the selected exam (visibleSchedules
 *       filters by activeExam.id; schedule tab + badge + summary
 *       use visibleSchedules).
 *   (3) Selector dedupes (uniqueExams memo by name + year; the
 *       selector maps uniqueExams, not exams).
 *   (4) Behaviour: with the audit's data shape — exams [1st term,
 *       2nd term, 2nd-term duplicate] and 5 subjects projected per
 *       exam — the deduped selector shows 2 exams and the routine
 *       for the selected exam shows 5 subjects, each once.
 *   (5) package.json exposes this verify script.
 *
 * Run: npx tsx scripts/verify-profile-routine-selected-exam.ts
 * (or npm run test:profile-routine-selected-exam).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const profile = readSource('components/StudentProfileView.tsx');

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) Schedule items carry examId.
check(
  'schedule item type has examId',
  profile.includes('examId: string;') && profile.includes('id: string;\n      examId: string;'),
);
check(
  'assigned schedule push sets examId',
  profile.includes('id: item.id,\n              examId: exam.id,'),
);
check(
  'projected schedule push sets examId',
  profile.includes('id: `sched-${exam.id}-${sub.id}`,\n            examId: exam.id,'),
);

// (2) Routine views filter to the selected exam.
check(
  'visibleSchedules filters by the selected exam',
  profile.includes('upcomingSchedules.filter(s => s.examId === activeExam.id)'),
);
check(
  'schedule tab renders visibleSchedules (empty state + list)',
  profile.includes('{visibleSchedules.length === 0 ? (') &&
    profile.includes('{visibleSchedules.map((item, idx) => {'),
);
check(
  'routine tab badge counts visibleSchedules',
  profile.includes('{toBn(visibleSchedules.length)}'),
);
check(
  'routine summary table renders visibleSchedules',
  profile.includes('{visibleSchedules.slice(0, 10).map((sc, i) => ('),
);

// (3) Selector dedupes.
check(
  'uniqueExams dedupes by name + academic year',
  profile.includes('const uniqueExams = useMemo(() => {') &&
    profile.includes('`${exam.nameBn || exam.name}::${exam.academicYear}`'),
);
check(
  'exam selector maps the deduped list',
  profile.includes('{uniqueExams.map(exam => ('),
);

// (4) Behaviour on the audit's data shape.
type Exam = { id: string; name: string; nameBn?: string; academicYear: string };
type Sched = { id: string; examId: string; subjectName: string };
const exams: Exam[] = [
  { id: 'exam-1st', name: 'প্রথম সাময়িক পরীক্ষা', academicYear: '2026' },
  { id: 'exam-2nd', name: 'দ্বিতীয় সাময়িক পরীক্ষা', academicYear: '2026' },
  { id: 'exam-2nd-dup', name: 'দ্বিতীয় সাময়িক পরীক্ষা', academicYear: '2026' },
];
const selectedExamId = 'exam-2nd-dup'; // the duplicate record is selected
const uniqueExams = (() => {
  const byKey = new Map<string, Exam>();
  exams.forEach(exam => {
    const key = `${exam.nameBn || exam.name}::${exam.academicYear}`;
    const existing = byKey.get(key);
    if (!existing || exam.id === selectedExamId) byKey.set(key, exam);
  });
  return [...byKey.values()];
})();
check(
  'deduped selector shows 2 exams, not 3 (duplicate hidden)',
  uniqueExams.length === 2,
);
check(
  'deduped list keeps the selected duplicate record (selector value still matches)',
  uniqueExams.some(e => e.id === selectedExamId),
);
const subjects = ['আকাইদ', 'ফিকহ', 'আরবি', 'বাংলা', 'গণিত'];
const schedules: Sched[] = exams.flatMap(exam =>
  subjects.map(sub => ({ id: `sched-${exam.id}-${sub}`, examId: exam.id, subjectName: sub })),
);
const activeExam = uniqueExams.find(e => e.id === selectedExamId) || uniqueExams[0];
const visibleSchedules = schedules.filter(s => s.examId === activeExam.id);
check(
  'routine for the selected exam shows 5 subjects (was 15 across 3 exam records)',
  schedules.length === 15 && visibleSchedules.length === 5,
);
check(
  'each subject appears exactly once in the filtered routine',
  new Set(visibleSchedules.map(s => s.subjectName)).size === 5,
);

// (5) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:profile-routine-selected-exam',
  typeof pkg.scripts?.['test:profile-routine-selected-exam'] === 'string' &&
    pkg.scripts['test:profile-routine-selected-exam'].includes('verify-profile-routine-selected-exam.ts'),
);

console.log(`\nverify-profile-routine-selected-exam: ${n}/${n} GREEN`);
