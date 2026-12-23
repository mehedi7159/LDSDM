/**
 * verify-marks-entry-fluent-2026-12-24.ts — Sagor (24 Dec 00:21):
 * marks entry hangs — every save goes to cloud at once and input
 * becomes hard to use. Causes pinned:
 * 1. Mobile render scanned ALL marks (~4,182) per student three
 *    times per keystroke (entered count, unsaved count, row badge)
 *    via latestMarkFor — ~376k iterations per keystroke for a
 *    30-student class. Now one index pass per marks change.
 * 2. Every confirmed save rebuilt the public portal: build +
 *    setDoc of a ~1.1MB doc, competing with entry on slow net.
 *    Now debounced — one rebuild after 6s of quiet; force push
 *    still rebuilds immediately; pagehide flushes.
 * 3. Every marks state change synchronously JSON-stringified all
 *    marks (~1MB) into localStorage, twice on snapshot echo
 *    (apply + effect). Now debounced 1s + pagehide flush; the
 *    pending-payload queue (data safety) still writes synchronously.
 * 4. Desktop autosaved 350ms after each typing pause, firing the
 *    whole save chain between students. Now 2s; Save button,
 *    subject change and unmount still flush immediately.
 * Run: npx tsx scripts/verify-marks-entry-fluent-2026-12-24.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};
const src = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };

const exam = src('services/examService.ts');
const mobile = src('components/StaffMobileApp.tsx');
const desktop = src('components/MarksEntry.tsx');
const ctx = src('context/AppContext.tsx');

// 1. index helper exists and entry screens use it, not per-row scans
check('latestMarksByStudent exported', /export function latestMarksByStudent/.test(exam));
check('mobile builds one marks index (useMemo)', /const marksIndex = useMemo\(\(\) => latestMarksByStudent\(marks, selectedSubjectId, selectedExamId\)/.test(mobile));
check('mobile render has no latestMarkFor scan', !/latestMarkFor\(marks, st\.id/.test(mobile.split('সংরক্ষণ বাকি')[1] || ''));
check('mobile entered count uses index', /marksIndex\.has\(st\.id\)/.test(mobile));
check('desktop init/flush use index', (desktop.match(/latestMarksByStudent\(marks,/g) || []).length >= 2);

// index equivalence: duplicates -> latest updatedAt, cleared skipped
async function equivalence() {
  const { latestMarkFor, latestMarksByStudent } = await import('../services/examService');
  const mk = (id: string, studentId: string, obtained: number, updatedAt: string, extra: any = {}) =>
    ({ id, studentId, subjectId: 's1', examId: 'e1', obtained, updatedAt, ...extra } as any);
  const marks = [
    mk('a', 'st1', 40, '2026-12-20T10:00:00Z'),
    mk('b', 'st1', 55, '2026-12-23T10:00:00Z'),
    mk('c', 'st2', 0, '2026-12-23T11:00:00Z', { status: 'CLEARED' }),
    mk('d', 'st3', 0, '2026-12-23T11:00:00Z', { isAbsent: true }),
    mk('e', 'st1', 99, '2026-12-23T12:00:00Z', { subjectId: 'other' }),
  ];
  const idx = latestMarksByStudent(marks, 's1', 'e1');
  check('index picks latest duplicate', idx.get('st1')?.id === 'b' && idx.get('st1')?.id === latestMarkFor(marks, 'st1', 's1', 'e1')?.id);
  check('index skips cleared', !idx.has('st2'));
  check('index keeps absent', idx.get('st3')?.isAbsent === true);
  check('index ignores other subject', idx.size === 2);
}

// 2. portal rebuild debounced, force push immediate
check('schedulePortalRebuild exists with 6s quiet', /const schedulePortalRebuild = \(\) => \{[\s\S]{0,400}?\}, 6000\)/.test(ctx));
check('confirm success schedules, not rebuilds at once', /const confirmUpsertSuccess[\s\S]{0,600}?schedulePortalRebuild\(\)/.test(ctx));
check('only schedule+flush call rebuild directly', (ctx.match(/void rebuildPublicPortalFromCloud\(\);/g) || []).length === 2);
check('force push still awaits immediate rebuild', /await rebuildPublicPortalFromCloud\(\);/.test(ctx));
check('pagehide flushes pending portal rebuild', /pagehide[\s\S]{0,300}?portalRebuildTimerRef/.test(ctx));

// 3. marks localStorage debounced, queue untouched
check('marks localStorage write debounced', /marksCacheTimerRef[\s\S]{0,500}?\}, 1000\)/.test(ctx));
check('snapshot apply no longer writes marks cache synchronously', !/localStorage\.setItem\('marks', JSON\.stringify\(visibleMarks\(cleanMarks\)\)\)/.test(ctx));
check('pending queue still synchronous', /localStorage\.setItem\('ldsdm_pending_cloud_payloads'/.test(ctx));

// 4. desktop autosave calmer
check('desktop autosave delay 2000ms', /const delay = field === 'isAbsent' \? 350 : 2000;/.test(desktop));

equivalence().then(() => {
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
});
