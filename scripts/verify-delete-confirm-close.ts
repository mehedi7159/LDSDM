/**
 * verify-delete-confirm-close.ts — scripted proof for the delete-confirm
 * dialog fix (Batch C, 29 Nov 2026).
 *
 * 29 Nov 2026 morning audit (principal, fresh profile, desktop):
 *   - Deleting a student (and editing, already fixed in Batch A) left
 *     the confirm dialog on "প্রক্রিয়াধীন..." for 30+ seconds, although
 *     the record was already gone from the list behind it. The user had
 *     to wait for the whole cloud confirm before the dialog closed.
 *
 * Diagnosis (code-read, main f71ecdcb):
 *   - StudentManager's delete ConfirmDialog onConfirm awaited the full
 *     deleteStudent() — local trash applies synchronously, but the
 *     awaited confirmStudentDeleteCloudSync (main_store read-modify-
 *     write + collection deletes + trash write) takes 30s+ — before
 *     closing the dialog. ConfirmDialog shows "প্রক্রিয়াধীন..." while
 *     isLoading (components/ui/ConfirmDialog.tsx:118).
 *   - StaffManager's handleDeleteStaff has the same await pattern:
 *     `await deleteTeacher(...)` with isDeletingStaff ("মোছা হচ্ছে...")
 *     gating the custom dialog's confirm button.
 *
 * Fix (same class as Batch A's edit-modal fix): the dialog closes AT
 * ONCE once the local trash applies — deleteStudent/deleteTeacher
 * apply setTrashBin/setStudents synchronously before their first
 * await — and the cloud confirm runs in the background. On confirm
 * failure the student record is restored visibly by deleteStudent, so
 * the dialog re-opens with the honest error and its Retry button;
 * the teacher failure keeps the existing toast (the record stays out
 * of the list and the queue retries it, as deleteTeacher already does).
 * No success message appears before the cloud confirms: closing the
 * dialog is not a success claim, and a failed delete re-opens it.
 *
 * What must NOT change: trash-first stays; the queue's Discard path
 * is untouched; PR #79's delete tombstone + PR #78's edit reload-race
 * fix stay; no auth/login, no Firestore rules, no result/marksheet
 * files, no real data; the ConfirmDialog component itself is untouched
 * (its "প্রক্রিয়াধীন..." label still exists for any dialog that
 * genuinely waits).
 *
 * Checks (source-level; the dialogs cannot run in node):
 *   (1) Student delete dialog never awaits the cloud confirm.
 *   (2) Student delete dialog closes at once (setStudentToDelete(null)
 *       in the onConfirm handler).
 *   (3) The delete still runs (deleteStudent( called).
 *   (4) Confirm failure re-opens the dialog with the error
 *       (setDeleteError(result.message ...)).
 *   (5) The isStudentDeleting gate is gone (no "প্রক্রিয়াধীন..." wait
 *       left for a delete).
 *   (6) Staff delete never awaits the cloud confirm.
 *   (7) Staff delete closes at once (setStaffToDelete(null)) and still
 *       runs deleteTeacher( + reports via showToast.
 *   (8) The isDeletingStaff gate is gone.
 *   (9) ConfirmDialog's "প্রক্রিয়াধীন..." label is untouched.
 *   (10) package.json exposes this script.
 *
 * Run: npx tsx scripts/verify-delete-confirm-close.ts
 * (or npm run test:delete-confirm-close).
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

const manager = readSource('components/StudentManager.tsx');
const staff = readSource('components/staff/StaffManager.tsx');

// The student delete dialog: from its comment to the next modal.
const dlgStart = manager.indexOf('{/* Delete Confirmation Dialog */}');
assert.ok(dlgStart > 0, 'student delete dialog not found');
const dlgEnd = manager.indexOf('{/* Student Profile Detail Modal */}', dlgStart);
assert.ok(dlgEnd > dlgStart, 'student profile modal marker not found after delete dialog');
const dlg = manager.slice(dlgStart, dlgEnd);

// The staff delete handler: from its declaration to the attendance comment.
const hStart = staff.indexOf('const handleDeleteStaff');
assert.ok(hStart > 0, 'handleDeleteStaff not found');
const hEnd = staff.indexOf("// Today's staff attendance data", hStart);
assert.ok(hEnd > hStart, 'staff attendance marker not found after handleDeleteStaff');
const handler = staff.slice(hStart, hEnd);

let n = 0;
const check = (name: string, ok: boolean) => {
  n += 1;
  assert.ok(ok, `(${n}) ${name}`);
  console.log(`ok (${n}) ${name}`);
};

// (1) Student delete dialog never awaits the cloud confirm.
check(
  'student delete dialog has no awaited deleteStudent (dialog never blocked)',
  !dlg.includes('await deleteStudent'),
);

// (2) Student delete dialog closes at once.
check(
  'student delete dialog closes at once (setStudentToDelete(null) in onConfirm)',
  dlg.includes('setStudentToDelete(null)'),
);

// (3) The delete still runs.
check(
  'student delete still runs (deleteStudent( called)',
  dlg.includes('deleteStudent('),
);

// (4) Confirm failure re-opens the dialog with the honest error.
check(
  'student delete failure re-opens the dialog with the error (setDeleteError(result.message',
  dlg.includes('setDeleteError(result.message'),
);

// (5) The isStudentDeleting gate is gone.
check(
  'no isStudentDeleting gate remains in StudentManager',
  !manager.includes('isStudentDeleting'),
);

// (6) Staff delete never awaits the cloud confirm.
check(
  'staff delete handler has no awaited deleteTeacher (dialog never blocked)',
  !handler.includes('await deleteTeacher'),
);

// (7) Staff delete closes at once, still runs, still reports.
check(
  'staff delete closes at once (setStaffToDelete(null) in handler)',
  handler.includes('setStaffToDelete(null)'),
);
check(
  'staff delete still runs (deleteTeacher( called)',
  handler.includes('deleteTeacher('),
);
check(
  'staff delete still reports the outcome (showToast in handler)',
  handler.includes('showToast('),
);

// (8) The isDeletingStaff gate is gone.
check(
  'no isDeletingStaff gate remains in StaffManager',
  !staff.includes('isDeletingStaff'),
);

// (9) ConfirmDialog component untouched. The label is spelled with য়
// (U+09DF) in the file — match it exactly, not the look-alike য (U+09AF).
const confirmDlg = readSource('components/ui/ConfirmDialog.tsx');
check(
  'ConfirmDialog still shows "প্রক্রিয়াধীন..." while isLoading (component untouched)',
  confirmDlg.includes('প্রক্রিয়াধীন...'),
);

// (10) package.json exposes this script.
const pkg = JSON.parse(readSource('package.json'));
check(
  'package.json exposes test:delete-confirm-close',
  typeof pkg.scripts?.['test:delete-confirm-close'] === 'string' &&
    pkg.scripts['test:delete-confirm-close'].includes('verify-delete-confirm-close.ts'),
);

console.log(`\nverify-delete-confirm-close: ${n}/${n} GREEN`);
