#!/usr/bin/env npx tsx
/**
 * verify-exam-subject-cq-marks-2026-12-12.ts
 *
 * Sagor (12 Dec 2026): saving some subjects into an exam shows
 * "Invalid CQ full marks".
 *
 * Root cause: the subject form defaults cqMarks=70 / mcqMarks=30 /
 * practicalMarks=25 even when the CQ/MCQ/Practical toggles are OFF.
 * ExamManager copied those stored numbers into the exam-subject
 * assignment unconditionally, so a 50-mark subject with CQ off was
 * scheduled with cqFullMarks=70 > fullMarks=50 -> validation refused
 * it. Same for the component-sum check (70+30+25=125 vs 100).
 *
 * Fix: only enabled components are copied (examSubjectComponentMarks);
 * disabled components are omitted entirely. A subject whose enabled
 * components are themselves inconsistent still fails validation —
 * that is real data Sagor must correct, and the bulk-add error now
 * names the class + subject so he can find it.
 *
 * Run: npx tsx scripts/verify-exam-subject-cq-marks-2026-12-12.ts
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

  if (svc?.examSubjectComponentMarks) {
    // The reported case: 50-mark subject, all toggles off, stale defaults stored.
    const off = svc.examSubjectComponentMarks({
      fullMarks: 50, hasCQ: false, cqMarks: 70, cqPassMarks: 23,
      hasMCQ: false, mcqMarks: 30, mcqPassMarks: 10,
      hasPractical: false, practicalMarks: 25, practicalPassMarks: 8,
    });
    check('toggles off -> no component marks copied',
      off.cqFullMarks === undefined && off.mcqFullMarks === undefined &&
      off.practicalFullMarks === undefined);

    const cqOnly = svc.examSubjectComponentMarks({
      fullMarks: 100, hasCQ: true, cqMarks: 70, cqPassMarks: 23,
      hasMCQ: true, mcqMarks: 30, mcqPassMarks: 10,
      hasPractical: false, practicalMarks: 25, practicalPassMarks: 8,
    });
    check('enabled components copied, disabled omitted',
      cqOnly.cqFullMarks === 70 && cqOnly.mcqFullMarks === 30 &&
      cqOnly.practicalFullMarks === undefined);

    // End to end through the real builder: the 50-mark subject must schedule.
    const subject: any = {
      id: 'sub1', name: 'Bangla', classLevel: 'Play', status: 'ACTIVE',
      fullMarks: 50, passMarks: 17, hasCQ: false, cqMarks: 70, cqPassMarks: 23,
      hasMCQ: false, mcqMarks: 30, mcqPassMarks: 10,
      hasPractical: false, practicalMarks: 25, practicalPassMarks: 8,
    };
    const built = svc.buildCreateExamSubjectPayload(
      {
        examId: 'ex1', academicYearId: 'y1', classId: 'Play', subjectId: 'sub1',
        fullMarks: subject.fullMarks, passMarks: subject.passMarks,
        ...svc.examSubjectComponentMarks(subject), status: 'ACTIVE',
      },
      'inst_madrasah_primary', undefined, [],
      [{ id: 'ex1', name: 'Annual', status: 'SCHEDULED' } as any],
      [subject],
      [{ id: 'Play', name: 'Play', status: 'ACTIVE' } as any],
      [], [{ id: 'y1', name: '2026' } as any], [],
    );
    check('50-mark CQ-off subject schedules without Invalid CQ error',
      !!built.assignment && !built.error, built.error);
  } else {
    check('examSubjectComponentMarks helper exists', false, 'not exported from examService');
  }

  const exam = readSource('components/ExamManager.tsx');
  check('ExamManager single + bulk both use the helper',
    (exam.match(/examSubjectComponentMarks\(sub\)/g) || []).length >= 2);
  check('ExamManager no longer copies cqMarks unconditionally',
    !exam.includes('cqFullMarks: sub.cqMarks'));
  check('bulk-add error names the class and subject',
    exam.includes('যোগ হয়নি'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
