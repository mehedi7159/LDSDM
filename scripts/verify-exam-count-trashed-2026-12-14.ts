#!/usr/bin/env npx tsx
/**
 * verify-exam-count-trashed-2026-12-14.ts
 *
 * 14 Dec 2026 audit: Annual Exam card says 109 scheduled subjects,
 * live subjects are 106. The 3 deleted Class 9 science subjects are
 * gone from the subjects list (trash-filtered), but their ACTIVE
 * examSubjectAssignments still count in scheduledExamSubjectIds()
 * (PR #102 union). Assignment data must NOT be deleted — restoring
 * a subject should bring its assignment (and the count) back.
 *
 * Fix: count only subjects present (and not INACTIVE) in the live
 * subjects list. Same orphan class in finalize validation: an
 * assignment whose subject is gone must not demand marks / block
 * finalization.
 *
 * Run: npx tsx scripts/verify-exam-count-trashed-2026-12-14.ts
 */
import { scheduledExamSubjectIds } from '../services/examService';
import { validateExamFinalization } from '../services/examValidation';

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};

const live = (id: string, examIds: string[] = []) =>
  ({ id, status: 'ACTIVE', examIds } as any);

// 106 live subjects + 3 trashed science subjects (absent from list),
// all 109 with ACTIVE annual assignments.
const subjects106 = Array.from({ length: 106 }, (_, i) => live(`s${i}`));
const assignments109 = [
  ...subjects106.map(s => ({ examId: 'annual', subjectId: s.id, status: 'ACTIVE' } as any)),
  { examId: 'annual', subjectId: 'sci-physics', status: 'ACTIVE' } as any,
  { examId: 'annual', subjectId: 'sci-chemistry', status: 'ACTIVE' } as any,
  { examId: 'annual', subjectId: 'sci-biology', status: 'ACTIVE' } as any,
];

const annual = scheduledExamSubjectIds('annual', assignments109, subjects106);
check('annual counts 106, orphan assignments excluded', annual.size === 106, `got ${annual.size}`);
check('trashed science ids not in set',
  !annual.has('sci-physics') && !annual.has('sci-chemistry') && !annual.has('sci-biology'));

// Restore: subjects return to the live list -> count back to 109,
// assignment data untouched.
const restored = scheduledExamSubjectIds('annual', assignments109, [
  ...subjects106, live('sci-physics'), live('sci-chemistry'), live('sci-biology'),
]);
check('restore re-counts to 109', restored.size === 109, `got ${restored.size}`);

// INACTIVE subject with ACTIVE assignment excluded too.
const inactive = scheduledExamSubjectIds('annual',
  [{ examId: 'annual', subjectId: 'x', status: 'ACTIVE' } as any],
  [{ id: 'x', status: 'INACTIVE', examIds: ['annual'] } as any]);
check('inactive subject excluded even with assignment', inactive.size === 0, `got ${inactive.size}`);

// Older-list union intact (PR #102): term exam via subject.examIds.
const term = scheduledExamSubjectIds('term2', [], [live('a', ['term2']), live('b', [])]);
check('older examIds union intact', term.size === 1 && term.has('a'));

// Archived assignment still excluded; live subject counted once.
const mixed = scheduledExamSubjectIds('annual', [
  { examId: 'annual', subjectId: 'a', status: 'ACTIVE' } as any,
  { examId: 'annual', subjectId: 'b', status: 'ARCHIVED' } as any,
], [live('a', ['annual']), live('b')]);
check('archived excluded, no double count', mixed.size === 1 && mixed.has('a'));

// Finalize: orphan assignment must not demand marks or block.
const exam = { id: 'annual', status: 'SCHEDULED' } as any;
const students = [{ id: 'st1', status: 'Active', classLevel: 'Class 9' } as any];
const finSubjects = [{ id: 's0', status: 'ACTIVE', classLevel: 'Class 9' } as any];
const finAssignments = [
  { examId: 'annual', subjectId: 's0', classId: 'Class 9', status: 'ACTIVE', fullMarks: 100 } as any,
  { examId: 'annual', subjectId: 'sci-physics', classId: 'Class 9', status: 'ACTIVE', fullMarks: 50 } as any,
];
const marks = [{ examId: 'annual', studentId: 'st1', subjectId: 's0', obtained: 80, fullMarks: 100 } as any];
const fin = validateExamFinalization(exam, finAssignments, marks, students, finSubjects);
check('finalize not blocked by orphan assignment', fin.isValid, JSON.stringify(fin.errors));

// Finalize with ONLY orphan assignments = no subjects scheduled.
const finOnly = validateExamFinalization(exam, [finAssignments[1]], [], students, finSubjects);
check('finalize with only orphans reports no subjects',
  !finOnly.isValid && !!finOnly.errors.noSubjects, JSON.stringify(finOnly.errors));

// Finalize still blocks on genuinely missing marks for live subject.
const finMissing = validateExamFinalization(exam, finAssignments, [], students, finSubjects);
check('finalize still blocks missing live-subject marks',
  !finMissing.isValid && !!finMissing.errors.incompleteMarks, JSON.stringify(finMissing.errors));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
