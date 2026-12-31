/**
 * Promotion cloud-sync state (31 Dec 2026).
 *
 * A promotion writes two fields: students (new class/roll/ID) and
 * promotionHistory. When either confirm fails, the delta payloads
 * stay in the localStorage payload queue — that queue, not modal
 * state, is the durable truth. Deriving "promotion still pending"
 * from the queue means the banner + retry survive closing the modal
 * and reloading the page, and data already stuck on a phone from an
 * older build is found and can be sent with one tap.
 *
 * Retry replays the stored queue payloads only. It never re-runs the
 * promotion, so no duplicate promotion or history record can appear
 * (writers are setDoc-merge by id — replay is idempotent).
 */
import type { PendingPayloadItem } from './payloadQueue';

export interface PendingPromotionSync {
  pending: boolean;
  /** Queued student + history records still waiting for the cloud. */
  recordCount: number;
  studentRecords: number;
  historyRecords: number;
}

export function pendingPromotionSync(
  items: PendingPayloadItem[] | null | undefined
): PendingPromotionSync {
  let studentRecords = 0;
  let historyRecords = 0;
  for (const item of items || []) {
    if (item.op !== 'upsert' || !item.records?.length) continue;
    if (item.field === 'students') studentRecords += item.records.length;
    else if (item.field === 'promotionHistory') historyRecords += item.records.length;
  }
  const recordCount = studentRecords + historyRecords;
  return { pending: recordCount > 0, recordCount, studentRecords, historyRecords };
}

/**
 * 'confirmed' only when the retry reported success AND the queue no
 * longer holds promotion records. A queue-only/cached confirm that
 * returns success while payloads remain queued must never read as
 * cloud success.
 */
export function promotionRetryOutcome(args: {
  retrySuccess: boolean;
  remaining: PendingPromotionSync;
}): 'confirmed' | 'still-pending' {
  return args.retrySuccess && !args.remaining.pending ? 'confirmed' : 'still-pending';
}

/** Plain-language reason for a failed cloud confirm. */
export function cloudFailureReasonMessage(
  raw: string | null | undefined,
  language: 'bn' | 'en'
): string {
  const text = (raw || '').toLowerCase();
  const bn = language === 'bn';
  if (text.includes('timed out') || text.includes('timeout') || text.includes('deadline')) {
    return bn
      ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, পাঠানো শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।'
      : 'Timed out — slow internet, sending did not finish. Try again on a better connection.';
  }
  if (
    text.includes('permission') ||
    text.includes('insufficient permissions') ||
    text.includes('permission-denied')
  ) {
    return bn
      ? 'লগইন অনুমতি নেই — প্রিন্সিপাল/অ্যাডমিন অ্যাকাউন্টে লগইন করে আবার চেষ্টা করুন। তথ্য এই ডিভাইসেই নিরাপদ আছে।'
      : 'No permission — sign in with the principal/admin account and try again. The data is safe on this device.';
  }
  if (text.includes('unauthenticated') || text.includes('no authenticated session') || text.includes('লগইন সেশন')) {
    return bn
      ? 'লগইন করা নেই — লগইন করে আবার চেষ্টা করুন। তথ্য এই ডিভাইসেই নিরাপদ আছে।'
      : 'Not signed in — sign in and try again. The data is safe on this device.';
  }
  if (
    text.includes('unavailable') ||
    text.includes('offline') ||
    text.includes('network') ||
    text.includes('failed to fetch') ||
    text.includes('সার্ভার তথ্য এখনো আসেনি')
  ) {
    return bn
      ? 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না — নেট ঠিক হলে আবার চেষ্টা করুন। তথ্য এই ডিভাইসেই নিরাপদ আছে।'
      : 'No internet connection — try again when the network is back. The data is safe on this device.';
  }
  if (text.includes('quota') || text.includes('resource-exhausted')) {
    return bn
      ? 'আজকের cloud সীমা শেষ — কিছুক্ষণ পরে আবার চেষ্টা করুন। তথ্য এই ডিভাইসেই নিরাপদ আছে।'
      : 'Cloud quota reached — try again later. The data is safe on this device.';
  }
  return bn
    ? 'cloud-এ পাঠানো যায়নি — ইন্টারনেট/লগইন যাচাই করে আবার চেষ্টা করুন। তথ্য এই ডিভাইসেই নিরাপদ আছে।'
    : 'Could not send to the cloud — check internet/sign-in and try again. The data is safe on this device.';
}
