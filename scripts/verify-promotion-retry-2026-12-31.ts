// Sagor, 31 Dec 2026 morning: after last night's promotion the amber
// "cloud-এ যায়নি" banner stayed and the "আবার চেষ্টা করুন" button
// looked dead — no progress, same generic message, and after closing
// the modal / reloading the banner never came back even though the
// data was still queued on the phone. Root causes proven in code:
//  1. pending promotion state lived only in modal useState;
//  2. retry label never changed during 40–90s confirms;
//  3. only timeouts got a real reason, everything else generic;
//  4. queue-only (cached) confirms returned success:true, so retry
//     could "succeed" while data was still only queued.
import { readFileSync } from 'fs';
import {
  pendingPromotionSync,
  cloudFailureReasonMessage,
  promotionRetryOutcome,
} from '../services/promotionSync';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}`); };

const item = (field: string, n: number): any => ({
  id: `${field}-${n}`, op: 'upsert', field,
  records: Array.from({ length: n }, (_, i) => ({ id: `${field}${i}` })),
  createdAt: '2026-12-30T22:04:00.000Z',
});

// Reload survival: the queue alone (no modal state) must reveal the
// stuck promotion — history + students payloads both count.
const stuck = pendingPromotionSync([item('promotionHistory', 1), item('students', 39), item('marks', 5)]);
ok('queued promotion detected from queue alone', stuck.pending === true);
ok('pending record count = history + students', stuck.recordCount === 40);
ok('unrelated marks queue is not promotion pending', pendingPromotionSync([item('marks', 5)]).pending === false);
ok('empty queue = nothing pending', pendingPromotionSync([]).pending === false && pendingPromotionSync([]).recordCount === 0);
ok('students-only queue still pending (history landed, students stuck)',
  pendingPromotionSync([item('students', 3)]).pending === true);

// Real reason in simple Bangla, never only the generic line.
ok('permission-denied → অনুমতি নেই', cloudFailureReasonMessage('FirebaseError: Missing or insufficient permissions.', 'bn').includes('অনুমতি'));
ok('offline/unavailable → ইন্টারনেট', cloudFailureReasonMessage('unavailable: The service is currently unavailable', 'bn').includes('ইন্টারনেট'));
ok('timeout → সময় শেষ', cloudFailureReasonMessage('students cloud confirm timed out', 'bn').includes('সময় শেষ'));
ok('unauthenticated → লগইন', cloudFailureReasonMessage('unauthenticated', 'bn').includes('লগইন'));
ok('unknown error still says retry keeps data', cloudFailureReasonMessage('weird boom', 'bn').includes('আবার চেষ্টা'));

// Outcome truth: success ONLY when queue no longer holds the records.
ok('retry success + queue empty = confirmed',
  promotionRetryOutcome({ retrySuccess: true, remaining: pendingPromotionSync([]) }) === 'confirmed');
ok('retry success but queue still holds records = NOT confirmed',
  promotionRetryOutcome({ retrySuccess: true, remaining: stuck }) === 'still-pending');
ok('retry failure = still pending',
  promotionRetryOutcome({ retrySuccess: false, remaining: stuck }) === 'still-pending');

// Wiring: modal banner derives from the queue (survives reload),
// retry shows progress, success strip exists, queue replay is used
// (never re-runs promotion), history confirm no longer fakes success.
const modal = readFileSync('components/ClassPromotionModal.tsx', 'utf8');
ok('modal reads pendingPayloads from context', modal.includes('pendingPayloads'));
ok('modal banner derives from pendingPromotionSync', modal.includes('pendingPromotionSync(pendingPayloads)'));
ok('retry replays queue via retryPendingCloudConfirms', modal.includes('retryPendingCloudConfirms({ isManual: true })'));
ok('retry button shows progress label', modal.includes('cloud-এ পাঠানো হচ্ছে'));
ok('success strip shown after confirm', modal.includes('প্রমোশনের তথ্য cloud-এ গেছে'));
ok('failure shows mapped reason', modal.includes('cloudFailureReasonMessage'));
ok('retry never re-executes promotion', !/retryPromotionSave[\s\S]{0,600}executeClassPromotion/.test(modal));

const ctx = readFileSync('context/AppContext.tsx', 'utf8');
const histConfirm = ctx.slice(ctx.indexOf('const confirmPromotionHistoryCloudSync'), ctx.indexOf('const confirmRemarksCloudSync'));
ok('history queue-only is not fake success', histConfirm.includes('queued: true') && !histConfirm.includes('return { success: true }'));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
