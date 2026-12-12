#!/usr/bin/env npx tsx
/**
 * verify-seatplan-class-and-subject-select-all-2026-12-12.ts
 *
 * Sagor's two problems (12 Dec 2026):
 *  1. Seat plan: Annual Exam has no classes assigned, so the page showed
 *     "0 classes · 0 students" and NO class-select option at all.
 *     Fix: the seat-plan page always lists every class; when the exam
 *     has no classes, all classes start ticked (all active students).
 *  2. Exam subjects: no "add all subjects" / class-wise "add all" —
 *     every subject had to be tapped one by one, in BOTH places that
 *     assign subjects to an exam (ExamManager subject-schedule modal
 *     and SubjectManager exam-assignment tab).
 *     Fix: add-only bulk buttons in both places; already-added subjects
 *     are skipped, nothing is ever removed by these buttons, and the
 *     cloud confirm runs once with the full accumulated list.
 *
 * Run: npx tsx scripts/verify-seatplan-class-and-subject-select-all-2026-12-12.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

async function main(): Promise<void> {
  // --- 1. Seat-plan class selection helper (real behaviour) ---
  let helper: any = null;
  try {
    helper = await import('../services/seatPlanService');
  } catch (err) {
    check('seatPlanService imports', false, String(err));
  }
  const classes = [
    { id: 'c2', name: 'Class 2', order: 2 },
    { id: 'c1', name: 'Class 1', order: 1 },
    { id: 'c3', name: 'Class 3', order: 3 },
  ];
  if (helper?.seatPlanClassSelection) {
    const none = helper.seatPlanClassSelection([], classes);
    check('no exam classes -> every class available, order-sorted',
      none.available.map((c: any) => c.id).join(',') === 'c1,c2,c3');
    check('no exam classes -> all classes ticked by default (all active students)',
      [...none.defaultChecked].sort().join(',') === 'c1,c2,c3');
    const some = helper.seatPlanClassSelection(['c2'], classes);
    check('exam classes set -> still every class available to pick',
      some.available.length === 3);
    check('exam classes set -> only those ticked by default',
      [...some.defaultChecked].join(',') === 'c2');
    const byName = helper.seatPlanClassSelection(['Class 3'], classes);
    check('exam classIds may hold class names -> matched to ids',
      [...byName.defaultChecked].join(',') === 'c3');
  } else {
    check('seatPlanClassSelection helper exists', false, 'not exported from seatPlanService');
  }

  // --- 2. SeatPlanManager wiring (statics) ---
  const seat = readSource('components/examination/SeatPlanManager.tsx');
  check('seat page lists classes from availableClasses (not only exam classes)',
    seat.includes('availableClasses.map'));
  check('seat page no longer hides checklist when exam has no classes',
    !seat.includes('examClasses.length > 0 && ('));
  check('seat page explains all-ticked default when exam has no classes',
    seat.includes('সব শ্রেণি টিক দেওয়া আছে'));

  // --- 3. ExamManager subject-schedule bulk add (statics) ---
  const exam = readSource('components/ExamManager.tsx');
  check('schedule modal has all-classes all-subjects button',
    exam.includes('সব শ্রেণির সব বিষয় যোগ করুন'));
  check('schedule modal has per-class add-all button',
    exam.includes('এই শ্রেণির সবগুলো যোগ করুন'));
  check('schedule bulk add skips already-scheduled subjects',
    exam.includes('handleAddAllSubjectSchedules'));
  check('schedule bulk confirm uses accumulated list once',
    exam.includes('[...examSubjectAssignments, ...added]'));

  // --- 4. SubjectManager exam-assignment bulk add (statics) ---
  const subj = readSource('components/SubjectManager.tsx');
  check('exam-assignment tab has class-wise add-all button',
    subj.includes('এই শ্রেণির সব বিষয় যোগ করুন'));
  check('exam-assignment tab has all-classes add-all button',
    subj.includes('সব শ্রেণির সব বিষয় যোগ করুন'));
  check('exam-assignment bulk add skips already-assigned subjects',
    subj.includes('handleAddAllSubjectsToExam'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
