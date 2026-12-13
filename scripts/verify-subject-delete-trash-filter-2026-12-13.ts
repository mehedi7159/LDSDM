#!/usr/bin/env npx tsx
/**
 * verify-subject-delete-trash-filter-2026-12-13.ts
 *
 * Sagor (13 Dec 2026): Class 9 science subjects (physics, chemistry…)
 * deleted, then come back after a while.
 *
 * Root cause: subject delete is trash-first and correct, but the
 * principal cannot deleteDoc the split-collection doc (Rules: super
 * admin only), so the doc survives behind the trash filter — and the
 * academic feed apply (applyAcademicFieldFromRemote) never had that
 * filter. Students/teachers/users all filter by trashedIds; subjects,
 * exams and assignments did not, so the next feed snapshot brought
 * the deleted subject back. Same hole in applyTrashTakeover's
 * re-filter (academic lists missing).
 *
 * Fix: academic apply filters by trashedIds (incl. straggler rescue),
 * takeover re-filter includes academic lists.
 *
 * Run: npx tsx scripts/verify-subject-delete-trash-filter-2026-12-13.ts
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
  // Behaviour: the trash-id set hides a deleted subject's surviving doc.
  const { collectTrashedIds } = await import('../services/trashRestore');
  const bin = [{ id: 'trash1', type: 'subject', data: { id: 'sub-physics-9' } }] as any[];
  const trashed = collectTrashedIds(bin);
  const feed = [{ id: 'sub-physics-9' }, { id: 'sub-bangla-9' }];
  const visible = feed.filter((r) => !trashed.has(String(r.id)));
  check('trashed subject hidden, live subject kept',
    visible.length === 1 && visible[0].id === 'sub-bangla-9');
  const restored = collectTrashedIds([]);
  check('restored subject (bin entry gone) visible again',
    feed.filter((r) => !restored.has(String(r.id))).length === 2);

  const ctx = readSource('context/AppContext.tsx');
  const applyFn = ctx.slice(ctx.indexOf('const applyAcademicFieldFromRemote'),
    ctx.indexOf('// Job 5 one-time backfill'));
  check('academic apply filters by trashedIds',
    applyFn.includes('trashedIds.has(String(r.id))') ||
    applyFn.includes('trashedIds.has(String(s.id))'));
  check('straggler rescue excludes trashed records',
    /stragglers[\s\S]{0,200}trashedIds/.test(applyFn));
  check('all academic callers pass trashedIds',
    (ctx.match(/applyAcademicFieldFromRemote\('[^']+', data\.[^,]+, opts, snapshotApplied, trashedIds\)/g) || []).length === 6);

  const takeover = ctx.slice(ctx.indexOf('const applyTrashTakeover'),
    ctx.indexOf('// One-time startup sweep'));
  check('trash takeover re-filter includes subjects',
    takeover.includes('lastCollectionAcademicRef.current[f]') && takeover.includes("'subjects'" ));
  check('trash takeover re-filter marks academic collection source',
    takeover.includes('fromAcademicCollection: true'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
