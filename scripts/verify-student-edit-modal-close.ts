/**
 * verify-student-edit-modal-close.ts — scripted proof for the student
 * EDIT modal fix (Batch A, 29 Nov 2026).
 *
 * 28 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - Editing a student and pressing Save left the modal open with the
 *     Save button disabled — the user had to press × to close it.
 *     The name itself changed correctly.
 *
 * Diagnosis (code-read, main 494ed87):
 *   - handleSave's edit branch awaited confirmStudentsCloudSync (a
 *     full-list collection write that takes 60-120s) BEFORE closing
 *     the modal, so the modal sat open with Save disabled (isSaving)
 *     for the whole confirm. The add path already closes at once and
 *     confirms in the background.
 *
 * Fix: the edit branch closes the modal at once once the local edit
 * applies ("saved on this device, syncing") and runs the confirm in
 * the background, like the add path. On confirm failure the local
 * edit is reverted, its queued upsert is dropped, and the list banner
 * offers Retry — never a false cloud-success; the amber badge shows
 * the real cloud state until the retry lands.
 *
 * What must NOT change: no auth/login, no Firestore rules, no
 * result/marksheet files, no real data; trash-first stays; the
 * queue's Discard path is untouched; PR #78's edit reload-race fix
 * (content-aware queue clear) stays; the stayInModal ("save & add
 * another") path still keeps the modal open by design.
 *
 * Checks (source-level; the modal cannot run in node):
 *   (1) The edit branch has NO awaited cloud confirm (no
 *       `await confirmStudentsCloudSync` anywhere in handleSave's
 *       edit branch) — the modal is never blocked on the confirm.
 *   (2) The edit branch closes the modal at once:
 *       `setIsModalOpen(false)` appears in the edit branch.
 *   (3) The confirm still runs, in the background:
 *       `void confirmStudentsCloudSync(nextStudents)` in the edit
 *       branch.
 *   (4) Confirm failure still reverts + offers retry:
 *       `bulkUpdateStudents(prevStudents)`,
 *       `removePendingPayloadRecords('students', [savedStudentId])`
 *       and `setPendingStudentSave(nextStudents)` in the edit branch.
 *   (5) stayInModal still respected: `if (stayInModal)` in the edit
 *       branch (reset + focus, modal stays open).
 *   (6) The add path is untouched: it still closes at once and
 *       confirms in the background.
 *   (7) package.json exposes this verify script.
 *
 * Run: npx tsx scripts/verify-student-edit-modal-close.ts
 * (or npm run test:student-edit-modal-close).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const manager = readSource('components/StudentManager.tsx');

// The edit branch: from `if (editingId) {` inside handleSave to the
// `// Add path — unchanged` comment that follows it.
const editStart = manager.indexOf('if (editingId) {', manager.indexOf('const handleSave'));
assert.ok(editStart > 0, 'edit branch not found in handleSave');
const addPathMarker = manager.indexOf('// Add path — unchanged', editStart);
assert.ok(addPathMarker > editStart, 'add-path marker not found after edit branch');
const editBranch = manager.slice(editStart, addPathMarker);
const addPath = manager.slice(addPathMarker, manager.indexOf('const retryStudentSave', addPathMarker));

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) No awaited cloud confirm in the edit branch.
check(
  'edit branch has no awaited confirmStudentsCloudSync (modal never blocked)',
  !editBranch.includes('await confirmStudentsCloudSync'),
);

// (2) Modal closes at once in the edit branch.
check(
  'edit branch closes the modal at once (setIsModalOpen(false))',
  editBranch.includes('setIsModalOpen(false)'),
);

// (3) Confirm still runs in the background.
check(
  'edit branch runs the confirm in the background (void confirmStudentsCloudSync)',
  editBranch.includes('void confirmStudentsCloudSync(nextStudents)'),
);

// (4) Confirm failure reverts + offers retry.
check(
  'edit confirm failure reverts the local edit (bulkUpdateStudents(prevStudents))',
  editBranch.includes('bulkUpdateStudents(prevStudents)'),
);
check(
  "edit confirm failure drops the queued upsert (removePendingPayloadRecords('students', [savedStudentId]))",
  editBranch.includes("removePendingPayloadRecords('students', [savedStudentId])"),
);
check(
  'edit confirm failure offers retry (setPendingStudentSave(nextStudents))',
  editBranch.includes('setPendingStudentSave(nextStudents)'),
);

// (5) stayInModal still respected.
check(
  'edit branch still honours stayInModal (reset + focus, modal stays open)',
  editBranch.includes('if (stayInModal)') && editBranch.includes('resetForm(currentClass)'),
);

// (6) Add path untouched.
check(
  'add path still closes at once and confirms in the background',
  addPath.includes('setIsModalOpen(false)') &&
    addPath.includes('void confirmStudentsCloudSync(nextStudents)'),
);

// (7) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:student-edit-modal-close',
  typeof pkg.scripts?.['test:student-edit-modal-close'] === 'string' &&
    pkg.scripts['test:student-edit-modal-close'].includes('verify-student-edit-modal-close.ts'),
);

console.log(`\nverify-student-edit-modal-close: ${n}/${n} GREEN`);
