/**
 * Blank marksheet — All Classes in one PDF + header badge alignment
 * (7 Dec 2026, Mehedi's emergency fix; base 44ed80d).
 *
 * Problem (his screenshots, 7 Dec 12:35, বার্ষিক পরীক্ষা ২০২৬, শিশু):
 *  1. Class dropdown has no "সব শ্রেণি" option — he wants one click to
 *     download ALL classes' marksheet forms in ONE PDF.
 *  2. Today 5 subjects of one class = 3 A4 pages, the last page half
 *     empty (মাসয়ালা alone, right half a dashed "খালি পৃষ্ঠা" box) —
 *     page wasted. Forms must flow continuously: pooled across classes,
 *     2 per page, no page break at a class boundary, no half-empty
 *     trailing page.
 *  3. In the PDF the black "নম্বর ফর্দ" badge climbs onto the
 *     "বার্ষিক পরীক্ষা ২০২৬ - ২০২৬" line (pages 2-3). Root cause: the
 *     badge is an `inline-block` with `leading-none` — html2canvas
 *     misplaces inline-block line boxes. Fix: block-level flex wrapper
 *     + `leading-normal`, so the badge can never overlap the line above.
 *
 * Follows the scripts/verify-*.ts pattern: node:assert + tsx, no test
 * framework. Run: npx tsx scripts/verify-marksheet-all-classes-2026-12-07.ts
 * (or npm run test:marksheet-all-classes).
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const lookup: any = await import('../services/blankMarksheetLookup').catch(() => ({}));
const classNames: any = await import('../services/classNames').catch(() => ({}));
const { getBlankMarksheetSubjects } = lookup;
const { classNamesMatch } = classNames;

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (e: any) {
    failed++;
    console.error(`✗ ${name}\n  ${e.message.split('\n')[0]}`);
  }
}

// --- Sample data mirroring the screenshot case (real shapes) ---
const mkSubject = (id: string, name: string, classLevel: string, examIds: string[] = [], order = 1) => ({
  id, name, classLevel, examIds, fullMarks: 100, passMarks: 33, isOptional: false, order,
});
const mkStudent = (id: string, studentId: string, classLevel: string, status = 'Active') => ({
  id, studentId, classLevel, status, isFormer: false, name: `Student ${id}`, rollNumber: 1,
});

// শিশু (Play): 5 subjects, 11 active students — the screenshot case.
const playSubjects = [
  mkSubject('sub-play-bn', 'Bangla', 'শিশু', [], 1),
  mkSubject('sub-play-en', 'English', 'শিশু', [], 2),
  mkSubject('sub-play-math', 'Math', 'শিশু', [], 3),
  mkSubject('sub-play-ar', 'Arabic', 'শিশু', [], 4),
  mkSubject('sub-play-masala', 'Masala', 'শিশু', [], 5),
];
const playStudents = Array.from({ length: 11 }, (_, i) => mkStudent(`st-play-${i + 1}`, `260000${i + 1}`, 'শিশু'));

// Class 1: 5 subjects, 8 active students.
const class1Subjects = Array.from({ length: 5 }, (_, i) =>
  mkSubject(`sub-c1-${i + 1}`, `Subject ${i + 1}`, 'Class 1', [], i + 1));
const class1Students = Array.from({ length: 8 }, (_, i) => mkStudent(`st-c1-${i + 1}`, `260100${i + 1}`, 'Class 1'));

// Class 2: 6 subjects, 12 active students + 1 inactive (must not count).
const class2Subjects = Array.from({ length: 6 }, (_, i) =>
  mkSubject(`sub-c2-${i + 1}`, `Subject ${i + 1}`, 'Class 2', [], i + 1));
const class2Students = [
  ...Array.from({ length: 12 }, (_, i) => mkStudent(`st-c2-${i + 1}`, `260200${i + 1}`, 'Class 2')),
  mkStudent('st-c2-x', '2602999', 'Class 2', 'Inactive'),
];

const EXAM_ID = 'exam-annual-2026';
const CLASSES = [
  { name: 'Play', order: 1 },
  { name: 'Class 1', order: 2 },
  { name: 'Class 2', order: 3 },
];
const ALL_SUBJECTS = [...playSubjects, ...class1Subjects, ...class2Subjects];
const ALL_STUDENTS = [...playStudents, ...class1Students, ...class2Students];

// Mirror of the component's pooling: one flat (class, subject) list,
// classes in `order`, subjects in `order` — then chunk into pages of 2.
type Item = { className: string; subject: any };
function poolItems(subjects: any[], classes: { name: string; order: number }[], examId: string): Item[] {
  const ordered = [...classes].sort((a, b) => a.order - b.order);
  const items: Item[] = [];
  for (const cls of ordered) {
    for (const s of getBlankMarksheetSubjects(subjects, cls.name, examId)) {
      items.push({ className: cls.name, subject: s });
    }
  }
  return items;
}
function chunk<T>(arr: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < arr.length; i += size) pages.push(arr.slice(i, i + size));
  return pages;
}
function activeStudentsForClass(students: any[], className: string): any[] {
  return students.filter((s: any) => classNamesMatch(s.classLevel, className) && s.status === 'Active' && !s.isFormer);
}

console.log('--- pooling + page math (real lookup) ---');

check('per-class lookup returns 5 / 5 / 6 subjects', () => {
  assert.strictEqual(getBlankMarksheetSubjects(ALL_SUBJECTS, 'Play', EXAM_ID).length, 5);
  assert.strictEqual(getBlankMarksheetSubjects(ALL_SUBJECTS, 'Class 1', EXAM_ID).length, 5);
  assert.strictEqual(getBlankMarksheetSubjects(ALL_SUBJECTS, 'Class 2', EXAM_ID).length, 6);
});

check('pooled list is 16 items, classes in order, subjects in order', () => {
  const items = poolItems(ALL_SUBJECTS, CLASSES, EXAM_ID);
  assert.strictEqual(items.length, 16);
  assert.deepStrictEqual(items.slice(0, 5).map(i => i.className), ['Play', 'Play', 'Play', 'Play', 'Play']);
  assert.strictEqual(items[0].subject.name, 'Bangla');
  assert.strictEqual(items[5].className, 'Class 1');
  assert.strictEqual(items[10].className, 'Class 2');
  assert.strictEqual(items[15].subject.name, 'Subject 6');
});

check('pooled 16 items = 8 pages; per-class chunking would be 3+3+3 = 9 (saves 1 page)', () => {
  const items = poolItems(ALL_SUBJECTS, CLASSES, EXAM_ID);
  assert.strictEqual(chunk(items, 2).length, 8);
  const perClass = [5, 5, 6].reduce((sum, n) => sum + Math.ceil(n / 2), 0);
  assert.strictEqual(perClass, 9);
});

check('no page break at a class boundary: page 3 holds last Play + first Class 1', () => {
  const pages = chunk(poolItems(ALL_SUBJECTS, CLASSES, EXAM_ID), 2);
  assert.strictEqual(pages[2][0].subject.name, 'Masala');
  assert.strictEqual(pages[2][0].className, 'Play');
  assert.strictEqual(pages[2][1].subject.name, 'Subject 1');
  assert.strictEqual(pages[2][1].className, 'Class 1');
});

check('odd pooled total (9 items) = 5 pages, last page exactly 1 item, no placeholder', () => {
  const four = class1Subjects.slice(0, 4);
  const items = poolItems([...playSubjects, ...four], CLASSES.slice(0, 2), EXAM_ID);
  assert.strictEqual(items.length, 9);
  const pages = chunk(items, 2);
  assert.strictEqual(pages.length, 5);
  assert.strictEqual(pages[4].length, 1);
});

check('even total 10 items = 5 pages, last page full (2 items)', () => {
  const items = poolItems([...playSubjects, ...class1Subjects], CLASSES.slice(0, 2), EXAM_ID);
  assert.strictEqual(items.length, 10);
  const pages = chunk(items, 2);
  assert.strictEqual(pages.length, 5);
  assert.strictEqual(pages[4].length, 2);
});

check('screenshot case alone: শিশু 5 subjects = 3 pages (2+2+1)', () => {
  const items = poolItems(playSubjects, [{ name: 'Play', order: 1 }], EXAM_ID);
  assert.strictEqual(chunk(items, 2).length, 3);
});

check('combined totals: 31 students, 16 forms, 8 pages', () => {
  const items = poolItems(ALL_SUBJECTS, CLASSES, EXAM_ID);
  const included = [...new Set(items.map(i => i.className))];
  const totalStudents = included.reduce((sum, cn) => sum + activeStudentsForClass(ALL_STUDENTS, cn).length, 0);
  assert.strictEqual(totalStudents, 31); // 11 + 8 + 12 (inactive excluded)
  assert.strictEqual(items.length, 16);
  assert.strictEqual(chunk(items, 2).length, 8);
});

console.log('--- component source (BlankMarksheetView.tsx) ---');
const src = readFileSync(join(process.cwd(), 'components', 'BlankMarksheetView.tsx'), 'utf8');

check('class dropdown has a সব শ্রেণি (ALL_CLASSES) option', () => {
  assert.ok(src.includes('ALL_CLASSES'), 'ALL_CLASSES constant missing');
  assert.ok(src.includes('সব শ্রেণি'), 'সব শ্রেণি label missing');
});

check('render items are class-aware (className travels with each subject)', () => {
  assert.ok(src.includes('MarksheetRenderItem'), 'MarksheetRenderItem type missing');
  assert.ok(src.includes('getStudentsForClass'), 'per-class student helper missing');
});

check('pages are chunked from one pooled flat list (itemPages)', () => {
  assert.ok(src.includes('itemPages'), 'itemPages missing');
  assert.ok(!src.includes('subjectPages'), 'old per-class subjectPages still present');
});

check('header badge is a block flex item with leading-normal (no inline-block + leading-none)', () => {
  assert.ok(!src.includes('leading-none'), 'leading-none still in file (badge overlap risk)');
  assert.ok(src.includes('flex justify-center'), 'badge flex wrapper missing');
  assert.ok(src.includes('leading-normal'), 'leading-normal missing on badge');
});

check('no dashed "খালি পৃষ্ঠা (Blank)" placeholder is rendered', () => {
  assert.ok(!src.includes('খালি পৃষ্ঠা'), 'খালি পৃষ্ঠা placeholder still present');
  assert.ok(!src.includes('border-gray-200'), '4-per-page dashed empty slot still present');
  assert.ok(!src.includes('border-gray-300'), '2-per-page dashed empty slot still present');
});

check('PDF filename covers All Classes', () => {
  assert.ok(src.includes('AllClasses'), 'AllClasses PDF filename missing');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
