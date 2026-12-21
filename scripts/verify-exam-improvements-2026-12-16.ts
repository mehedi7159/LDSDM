/**
 * verify-exam-improvements-2026-12-16.ts — EduSine-video audit gaps:
 * (1) mobile component marks, (2) exam pending %, (3) weight settings.
 * Run: npx tsx scripts/verify-exam-improvements-2026-12-16.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};

let svc: any = null;
try { svc = await import('../services/examProgress'); } catch { /* RED */ }
check('examProgress service exists', !!svc);
if (svc) {
  const subject = { id: 's1', name: 'Bangla', nameBn: 'বাংলা', classLevel: 'Class 6', fullMarks: 100, passMarks: 33, isOptional: false, order: 1, hasCQ: true, cqMarks: 70, hasMCQ: true, mcqMarks: 30, hasPractical: false, practicalMarks: 25 };
  const specs = svc.componentSpecs(subject, undefined);
  check('component specs CQ70+MCQ30, no practical', specs.length === 2 && specs[0].full === 70 && specs[1].full === 30, JSON.stringify(specs));
  // 21 Dec 2026: subject record is the truth — a stale assignment copy
  // (60/40) must not override the subject's current 70/30.
  const specs2 = svc.componentSpecs(subject, { cqFullMarks: 60, mcqFullMarks: 40 });
  check('subject overrides stale assignment component full', specs2[0].full === 70 && specs2[1].full === 30);
  check('no components -> empty specs (total box)', svc.componentSpecs({ ...subject, hasCQ: false, hasMCQ: false }, undefined).length === 0);
  check('valid components sum', svc.componentTotal({ cq: '50', mcq: '20' }, specs).total === 70);
  check('over-full component rejected', !!svc.componentTotal({ cq: '80', mcq: '20' }, specs).error);
  check('blank component = incomplete, not zero-saved', svc.componentTotal({ cq: '50', mcq: '' }, specs).incomplete === true);
  check('all blank = untouched', svc.componentTotal({ cq: '', mcq: '' }, specs).untouched === true);

  const exam = { id: 'e1', name: 'Annual', status: 'SCHEDULED' };
  const students = [
    { id: 'a', classLevel: 'Class 6', status: 'ACTIVE' },
    { id: 'b', classLevel: 'Class 6', status: 'ACTIVE' },
    { id: 'c', classLevel: 'Class 7', status: 'ACTIVE' },
    { id: 'd', classLevel: 'Class 6', status: 'INACTIVE' },
  ];
  const marks = [{ id: 'm1', studentId: 'a', subjectId: 's1', examId: 'e1', obtained: 70 }];
  const teachers = [{ id: 't1', nameBn: 'শিক্ষক এক', assignedClasses: ['Class 6'], assignedSubjects: ['বাংলা'] }];
  const prog = svc.examMarksProgress(exam, [{ examId: 'e1', subjectId: 's1', status: 'ACTIVE' }], [subject], students, marks, teachers);
  check('pending: expected 2 entered 1 pending 1 = 50%', prog.expected === 2 && prog.entered === 1 && prog.pending === 1 && prog.pendingPct === 50, JSON.stringify(prog));
  check('status চলমান while pending', prog.statusLabel === 'চলমান');
  check('subject row teacher named', prog.rows[0].teacherNames.includes('শিক্ষক এক'), JSON.stringify(prog.rows));
  const done = svc.examMarksProgress(exam, [{ examId: 'e1', subjectId: 's1', status: 'ACTIVE' }], [subject], students,
    [...marks, { id: 'm2', studentId: 'b', subjectId: 's1', examId: 'e1', obtained: 60 }], teachers);
  check('status তৈরি when complete', done.statusLabel === 'তৈরি' && done.pendingPct === 0);
  const pub = svc.examMarksProgress({ ...exam, status: 'FINALIZED' }, [], [subject], students, marks, teachers);
  check('status প্রকাশিত when finalized', pub.statusLabel === 'প্রকাশিত');

  check('weights sum 100 ok', svc.validateExamWeights([{ examId: 'x', percentage: 20 }, { examId: 'y', percentage: 30 }]).ok === true);
  check('weights over 100 rejected', svc.validateExamWeights([{ examId: 'x', percentage: 70 }, { examId: 'y', percentage: 40 }]).ok === false);
  check('own weight is remainder', svc.validateExamWeights([{ examId: 'x', percentage: 20 }]).ownWeight === 80);
  check('empty weights = off, valid', svc.validateExamWeights([]).ok === true);
}

const mobile = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
check('mobile component boxes wired', mobile.includes('componentSpecs') && mobile.includes('obtainedCQ'));
check('mobile পরের button + unsaved count', mobile.includes('পরের') && mobile.includes('সংরক্ষণ বাকি'));
check('mobile own subjects first', mobile.includes('নিজের বিষয়'));
check('mobile exam card pending %', mobile.includes('নম্বর বাকি') && mobile.includes('examMarksProgress'));
const desktop = readFileSync(new URL('../components/ExamManager.tsx', import.meta.url), 'utf8');
check('desktop exam card pending % + status', desktop.includes('examMarksProgress') && desktop.includes('নম্বর বাকি'));
check('desktop weight settings UI', desktop.includes('ওজন সেটিংস') && desktop.includes('enableContributions'));
check('weight default off note', desktop.includes('বন্ধ আছে'));

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
