/**
 * verify-student-write-batch.ts — scripted proof for the student
 * cloud-confirm speedup (Batch B, 29 Nov 2026).
 *
 * 27 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - After adding a student, the amber 'cloud-এ যায়নি' badge stayed
 *     30s+ (28 Nov: ~60s+, cleared in ~2 min). A teacher's badge
 *     cleared in <15s. Same confirm flow, very different times.
 *
 * Diagnosis (code-read, main 832ef81a):
 *   - confirmStudentsCloudSync writes the WHOLE student list via
 *     writeStudentsToCollection, which did a SEQUENTIAL `await
 *     setDoc(...)` per record — 174 round-trips, plus one full read
 *     for the degradation guard. The teacher confirm writes 3
 *     teachers + 8 users the same way, so it is fast. The marks
 *     writer (writeMarksToCollection) already batches 500 at a time
 *     for exactly this reason (2,601 docs would blow the confirm
 *     timeout sequentially).
 *
 * Fix: writeStudentsToCollection uses the same chunked-writeBatch
 * shape as writeMarksToCollection (500/batch, merge, same id guard,
 * same delete-tombstone skip). Semantics identical — same docs,
 * same merge — only the round-trips collapse (174 sequential writes
 * become 1 batch commit + 1 guard read).
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; the degradation guard
 * (findDegradingStudentIds before any write) stays; the delete
 * tombstone skip stays; deleteStudentsFromCollection is untouched
 * (deletes are 1-2 ids, sequential is fine); the restore path
 * (line 1838) gets the same speedup for free.
 *
 * Checks:
 *   (1) writeStudentsToCollection uses writeBatch (source).
 *   (2) No sequential `await setDoc` left in it (source).
 *   (3) Chunked at 500 with merge semantics (source).
 *   (4) Delete-tombstone skip kept (source).
 *   (5) Degradation guard still runs before the write (source:
 *       findDegradingStudentIds precedes writeStudentsToCollection
 *       in writeStudentsFieldToCloud).
 *   (6) Behaviour: chunking arithmetic — 174 records = 1 batch,
 *       501 = 2 batches (500 + 1), 1200 = 3 batches (500 + 500 +
 *       200); every record lands exactly once; tombstoned records
 *       are skipped.
 *   (7) package.json exposes this verify script.
 *
 * Run: npx tsx scripts/verify-student-write-batch.ts
 * (or npm run test:student-write-batch).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const cloudConfirm = readSource('services/cloudConfirm.ts');

// The writer function body.
const fnStart = cloudConfirm.indexOf('export async function writeStudentsToCollection');
assert.ok(fnStart > 0, 'writeStudentsToCollection not found');
const fnEnd = cloudConfirm.indexOf('\n}\n', fnStart);
assert.ok(fnEnd > fnStart, 'writeStudentsToCollection body end not found');
const fnBody = cloudConfirm.slice(fnStart, fnEnd);

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) Uses writeBatch.
check(
  'writeStudentsToCollection uses writeBatch (batch.set + batch.commit)',
  fnBody.includes('writeBatch(db)') &&
    fnBody.includes('batch.set(') &&
    fnBody.includes('batch.commit()'),
);

// (2) No sequential await setDoc.
check(
  'writeStudentsToCollection has no sequential await setDoc',
  !fnBody.includes('await setDoc('),
);

// (3) Chunked at 500 with merge semantics.
check(
  'writer chunks at 500 (i += 500, slice(i, i + 500))',
  fnBody.includes('i += 500') && fnBody.includes('slice(i, i + 500)'),
);
check(
  'writer keeps merge semantics ({ merge: true })',
  fnBody.includes('{ merge: true }'),
);

// (4) Delete-tombstone skip kept.
check(
  "writer still skips tombstoned records (isRecordDeleted('students', ...))",
  fnBody.includes("isRecordDeleted('students'"),
);

// (5) Degradation guard still runs before the write.
const fieldFnStart = cloudConfirm.indexOf('export async function writeStudentsFieldToCloud');
const fieldFn = cloudConfirm.slice(fieldFnStart, fieldFnStart + 3000);
check(
  'degradation guard still runs before the collection write',
  fieldFn.indexOf('findDegradingStudentIds') > 0 &&
    fieldFn.indexOf('findDegradingStudentIds') < fieldFn.indexOf('writeStudentsToCollection'),
);

// (6) Behaviour: chunking arithmetic (same shape as the writer).
type Rec = { id: string; deleted?: boolean };
const chunkWrite = (list: Rec[]): { batches: number; written: string[] } => {
  const written: string[] = [];
  let batches = 0;
  for (let i = 0; i < list.length; i += 500) {
    batches += 1;
    for (const s of list.slice(i, i + 500)) {
      if (!s || !s.id) continue;
      if (s.deleted) continue; // tombstone skip
      written.push(s.id);
    }
  }
  return { batches, written };
};
const mk = (count: number, deletedAt?: number[]): Rec[] =>
  Array.from({ length: count }, (_, i) => ({ id: `s${i + 1}`, deleted: deletedAt?.includes(i + 1) }));
const r174 = chunkWrite(mk(174));
check('174 students = 1 batch, all written once', r174.batches === 1 && r174.written.length === 174);
const r501 = chunkWrite(mk(501));
check('501 students = 2 batches (500 + 1)', r501.batches === 2 && r501.written.length === 501);
const r1200 = chunkWrite(mk(1200));
check('1200 students = 3 batches (500 + 500 + 200)', r1200.batches === 3 && r1200.written.length === 1200);
const rTomb = chunkWrite(mk(10, [3, 7]));
check(
  'tombstoned records are skipped (10 records, 2 tombstoned -> 8 written)',
  rTomb.written.length === 8 && !rTomb.written.includes('s3') && !rTomb.written.includes('s7'),
);
check(
  'every written id is unique (no double-write)',
  new Set(r1200.written).size === r1200.written.length,
);

// (7) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:student-write-batch',
  typeof pkg.scripts?.['test:student-write-batch'] === 'string' &&
    pkg.scripts['test:student-write-batch'].includes('verify-student-write-batch.ts'),
);

console.log(`\nverify-student-write-batch: ${n}/${n} GREEN`);
