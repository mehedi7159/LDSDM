#!/usr/bin/env npx tsx
/**
 * verify-exam-scheduled-count-2026-12-13.ts
 *
 * Sagor (13 Dec 2026, photo): first/second term exams show
 * "নির্ধারিত বিষয়: 0 টি" though student results exist and are correct.
 *
 * Root cause: two subject lists. Marks/results run on the older
 * subject.examIds list; the ExamManager card count and schedule modal
 * read only the newer examSubjectAssignments list. Term exams were
 * never migrated, so they counted 0.
 *
 * Fix: scheduledExamSubjectIds() unions both lists. Card count and
 * modal ticks use it. No data is written; results untouched. Pressing
 * add-all still migrates subjects into the new list as before.
 *
 * Run: npx tsx scripts/verify-exam-scheduled-count-2026-12-13.ts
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
  let svc: any = null;
  try {
    svc = await import('../services/examService');
  } catch (err) {
    check('examService imports', false, String(err));
  }

  if (svc?.scheduledExamSubjectIds) {
    const subjects = [
      { id: 's1', status: 'ACTIVE', examIds: ['term1'] },
      { id: 's2', status: 'ACTIVE', examIds: ['term1', 'annual'] },
      { id: 's3', status: 'ACTIVE', examIds: [] },
      { id: 's4', status: 'INACTIVE', examIds: ['term1'] },
      { id: 's5', status: 'ACTIVE' },
    ];
    const assignments = [
      { examId: 'annual', subjectId: 's3', status: 'ACTIVE' },
      { examId: 'annual', subjectId: 's2', status: 'ACTIVE' },
      { examId: 'annual', subjectId: 's5', status: 'ARCHIVED' },
    ];
    const term = svc.scheduledExamSubjectIds('term1', assignments, subjects);
    check('term exam counts older examIds list (not 0)',
      term.size === 2 && term.has('s1') && term.has('s2'));
    const annual = svc.scheduledExamSubjectIds('annual', assignments, subjects);
    check('annual unions both lists without double count',
      annual.size === 2 && annual.has('s2') && annual.has('s3'));
    check('archived assignment and inactive subject excluded',
      !annual.has('s5') && !term.has('s4'));
  } else {
    check('scheduledExamSubjectIds helper exists', false, 'not exported from examService');
  }

  const exam = readSource('components/ExamManager.tsx');
  check('card count uses union helper',
    exam.includes('scheduledExamSubjectIds(exam.id'));
  check('modal tick uses union (examIds subjects show ticked)',
    exam.includes('scheduledExamSubjectIds(schedulingExam.id'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
