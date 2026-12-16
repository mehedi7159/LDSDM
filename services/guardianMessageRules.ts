/**
 * Guardian message rules — pure helpers shared by Flows 2, 3, 4
 * (absence alerts, fee reminders, holiday notices).
 *
 * The channel decision (Sagor, 5 Dec 2026): NO SMS-gateway provider.
 * WhatsApp + the phone's own SMS (wa.me / sms: links — the sender taps
 * Send from their own phone). The portal inbox is the system of record
 * + the guardian view in the portal. Honest logging: inbox =
 * "ইনবক্সে পৌঁছেছে" (proven: written to the cloud inbox); WhatsApp/SMS
 * = "অ্যাপে খোলা হয়েছে" (the app opened — the sender still has to tap
 * Send; NEVER logged as sent).
 *
 * This module is the single source of truth for message identity
 * (sourceId dedupe), share links, reminder/holiday text and TrxID
 * rules — the same pattern as Flow 1's admissionApplicationIdentity:
 * pure functions the verify script tests for real.
 */

import {
  isValidMobileNumber,
  normalizePhoneNumber,
} from './smsNotificationService';
import type { FinanceTransaction, Student } from '../types';

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

export type GuardianMessageKind = 'absence' | 'fee_reminder' | 'holiday_notice';

export interface GuardianMessage {
  id: string;
  studentId: string;
  studentName?: string;
  kind: GuardianMessageKind;
  title: string;
  body: string;
  /** YYYY-MM-DD — the day the message refers to (absence date, reminder month's send date, notice date). */
  date: string;
  /** ISO timestamp of the send. */
  sentAt: string;
  sentBy?: string;
  /** Dedupe key — absence:<date>:<studentId> | fee:<YYYY-MM>:<studentId> | holiday:<noticeId>:<studentId>. */
  sourceId: string;
  channel: 'portal_inbox';
  /** Fee reminders only. */
  dueAmount?: number;
  /** Holiday notices only. */
  sourceNoticeId?: string;
}

export type TrxSubmissionStatus = 'pending' | 'confirmed' | 'cancelled';

export interface TrxSubmission {
  id: string;
  studentId: string;
  studentCode?: string;
  studentName: string;
  studentNameBn?: string;
  classLevel: string;
  guardianName?: string;
  guardianPhone?: string;
  amount: number;
  method: 'BKASH' | 'NAGAD';
  /** Normalized TrxID (trimmed, uppercased). */
  referenceNo: string;
  submittedAt: string;
  status: TrxSubmissionStatus;
  confirmedTransactionId?: string;
  confirmedVoucherNo?: string;
  cancelledAt?: string;
}

export interface TrxSubmissionInput {
  studentId: string;
  studentCode?: string;
  studentName: string;
  studentNameBn?: string;
  classLevel: string;
  guardianName?: string;
  guardianPhone?: string;
  amount: number;
  method: 'BKASH' | 'NAGAD';
  referenceNo: string;
}

// ---------------------------------------------------------------------------
// SourceIds — the no-double-send keys
// ---------------------------------------------------------------------------

export function absenceAlertSourceId(date: string, studentId: string): string {
  return `absence:${String(date || '').slice(0, 10)}:${studentId}`;
}

export function feeReminderSourceId(month: string, studentId: string): string {
  return `fee:${String(month || '').slice(0, 7)}:${studentId}`;
}

export function holidayNoticeSourceId(noticeId: string, studentId: string): string {
  // Per-student key: one notice goes to N guardians, so the dedupe key
  // MUST carry the student — a notice-only key would send to the first
  // guardian and skip the other 172 as "duplicates" (review, 5 Dec).
  return `holiday:${noticeId}:${studentId}`;
}

/**
 * The inbox send decision over the messages already sent: a candidate
 * whose sourceId is already present (or repeats inside this batch) is
 * skipped — the same student never gets a second absence alert the
 * same day, the same notice never goes twice, the same fee reminder
 * never repeats in a month. Pure, so the verify script tests it for
 * real with a truth table.
 */
export function planInboxSend(
  existing: GuardianMessage[],
  candidates: GuardianMessage[]
): { toSend: GuardianMessage[]; skipped: GuardianMessage[] } {
  const seen = new Set((existing || []).map(m => m.sourceId).filter(Boolean));
  const toSend: GuardianMessage[] = [];
  const skipped: GuardianMessage[] = [];
  for (const c of candidates || []) {
    if (c.sourceId && seen.has(c.sourceId)) {
      skipped.push(c);
      continue;
    }
    if (c.sourceId) seen.add(c.sourceId);
    toSend.push(c);
  }
  return { toSend, skipped };
}

/**
 * Union merge for inbox messages (cloud snapshot → local list): by id,
 * first-wins. Messages are immutable once sent — nothing ever edits
 * one — so an incoming duplicate can never wipe or shrink the stored
 * list. New ids append.
 */
export function mergeGuardianMessages(
  list: GuardianMessage[],
  incoming: GuardianMessage[]
): GuardianMessage[] {
  const seen = new Set((list || []).map(m => m.id));
  const next = [...(list || [])];
  for (const rec of incoming || []) {
    if (!rec || !rec.id || seen.has(rec.id)) continue;
    seen.add(rec.id);
    next.push(rec);
  }
  return next;
}

// ---------------------------------------------------------------------------
// WhatsApp / SMS share links — the sender's own phone sends, never a gateway
// ---------------------------------------------------------------------------

/** A phone can be shared to only when it is a valid BD mobile — invalid numbers are skipped, never sent. */
export function canShareViaPhone(phone?: string): boolean {
  return isValidMobileNumber(phone);
}

/** wa.me link to one guardian (null when the phone is missing/invalid — never an invented number). */
export function buildWhatsAppLink(phone: string | undefined, text: string): string | null {
  if (!canShareViaPhone(phone)) return null;
  const digits = normalizePhoneNumber(phone);
  const intl = `880${digits.slice(1)}`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

/** sms: link to one guardian (null when the phone is missing/invalid). Opens the phone's SMS app. */
export function buildSmsLink(phone: string | undefined, text: string): string | null {
  if (!canShareViaPhone(phone)) return null;
  return `sms:${normalizePhoneNumber(phone)}?body=${encodeURIComponent(text)}`;
}

/** WhatsApp share without a phone — opens WhatsApp so the sender picks the chat/group. */
export function buildWhatsAppShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** SMS share without a phone — opens the SMS app so the sender picks the recipient. */
export function buildSmsShareLink(text: string): string {
  return `sms:?body=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------------------
// Message bodies
// ---------------------------------------------------------------------------

const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

/** Latin digits → Bengali digits (the year in the months line). */
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const toBnDigits = (s: string) => String(s).replace(/[0-9]/g, d => BN_DIGITS[Number(d)]);

/** '2026-01' → 'জানুয়ারি ২০২৬'; unknown shapes pass through unchanged. */
export function formatDueMonths(months: string[]): string {
  return (months || [])
    .map(m => {
      const mm = /^(\d{4})-(\d{2})$/.exec(String(m || '').trim());
      if (!mm) return String(m || '');
      const idx = Number(mm[2]) - 1;
      return idx >= 0 && idx < 12 ? `${BN_MONTHS[idx]} ${toBnDigits(mm[1])}` : String(m);
    })
    .filter(Boolean)
    .join(', ');
}

/**
 * Fee reminder body: the existing getDueReminderMessage + the due
 * months + the payment numbers. A payment number appears ONLY when
 * the office entered a valid one — empty or invalid numbers are
 * omitted, never invented; then the guardian is told to ask the
 * office for the number.
 */
export function buildFeeReminderBody(args: {
  studentName: string;
  classLevel: string;
  dueAmount: number;
  dueMonths: string[];
  bkashNumber?: string;
  nagadNumber?: string;
  institutionName: string;
}): string {
  // The amount is the TOTAL of finished months, not this month's fee —
  // so the first line must say so. The shared getDueReminderMessage
  // says "চলতি মাসের ফি বাবদ", which is only true for one month's
  // payable (StaffMobileApp passes dueThisMonth there); for a total
  // it misleads. Same honest wording as StaffMobileApp's aged
  // reminder ("পুরনো মাসসহ মোট ৳X বকেয়া রয়েছে").
  const base = `আসসালামু আলাইকুম। ${args.institutionName}-এর শিক্ষার্থী ${args.studentName} (${args.classLevel})-এর পুরনো মাসসহ মোট ৳${args.dueAmount.toLocaleString('en-IN')} বকেয়া রয়েছে। মাদরাসার সার্বিক পরিচালনা নিয়মিত রাখতে অনুগ্রহপূর্বক দ্রুত বকেয়া পরিশোধ করার অনুরোধ করা হলো। জাযাকাল্লাহু খাইরান।`;
  const lines = [base];
  const months = formatDueMonths(args.dueMonths);
  if (months) lines.push(`বকেয়া মাস: ${months}।`);
  const bkash = isValidMobileNumber(args.bkashNumber) ? normalizePhoneNumber(args.bkashNumber) : '';
  const nagad = isValidMobileNumber(args.nagadNumber) ? normalizePhoneNumber(args.nagadNumber) : '';
  if (bkash) lines.push(`বিকাশ (Send Money) নম্বর: ${bkash} — টাকা পাঠিয়ে TrxID টি পোর্টালে জমা দিন।`);
  if (nagad) lines.push(`নগদ (Send Money) নম্বর: ${nagad} — টাকা পাঠিয়ে TrxID টি পোর্টালে জমা দিন।`);
  if (!bkash && !nagad) lines.push('পেমেন্টের নম্বর অফিস থেকে জেনে নিন।');
  return lines.join('\n');
}

/**
 * Holiday notice body for the inbox: title + reason + holiday dates +
 * reopen date. Missing dates are omitted, never invented.
 */
export function buildHolidayNoticeBody(notice: {
  title: string;
  content: string;
  holidayStartDate?: string;
  holidayEndDate?: string;
  reopenDate?: string;
}): string {
  const lines = [String(notice.title || '').trim(), String(notice.content || '').trim()].filter(Boolean);
  const start = String(notice.holidayStartDate || '').slice(0, 10);
  const end = String(notice.holidayEndDate || '').slice(0, 10);
  if (start && end) lines.push(`ছুটি: ${start} থেকে ${end} পর্যন্ত।`);
  else if (start) lines.push(`ছুটি: ${start} থেকে।`);
  const reopen = String(notice.reopenDate || '').slice(0, 10);
  if (reopen) lines.push(`ক্লাস খুলবে: ${reopen}।`);
  return lines.join('\n');
}

/** Holiday recipients: active students only — former/inactive students get no notice. */
export function holidayRecipientCount(students: Pick<Student, 'status' | 'isFormer'>[]): number {
  return (students || []).filter(s => s && (s as any).status === 'Active' && !(s as any).isFormer).length;
}

/** Unsent-only count for a holiday notice: active students who do not yet have this notice's inbox message. The preview must show this, not the full roster — on a re-send the full count overstates (review Minor 4, 5 Dec). */
export function holidayUnsentCount(
  noticeId: string,
  students: Pick<Student, 'status' | 'isFormer' | 'id'>[],
  messages: { sourceId?: string }[]
): number {
  const sent = new Set((messages || []).map(m => m.sourceId).filter(Boolean));
  return (students || []).filter(s => s && (s as any).status === 'Active' && !(s as any).isFormer && !sent.has(holidayNoticeSourceId(noticeId, String((s as any).id)))).length;
}

// ---------------------------------------------------------------------------
// TrxID rules — a pending claim is NOT money until the office confirms it
// ---------------------------------------------------------------------------

/** TrxIDs are compared trimmed + uppercased (bKash/Nagad TrxIDs are case-free). */
export function normalizeTrxId(raw?: string): string {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * A TrxID is a duplicate when a non-cancelled submission already holds
 * it, or a BKASH/NAGAD transaction already recorded it as referenceNo.
 * A cancelled submission frees its TrxID (the office said it was wrong).
 */
export function isDuplicateTrxId(
  trxId: string,
  submissions: { referenceNo?: string; status?: string }[],
  transactions: { referenceNo?: string; paymentMethod?: string }[]
): boolean {
  const key = normalizeTrxId(trxId);
  if (!key) return false;
  for (const s of submissions || []) {
    if (s.status === 'cancelled') continue;
    if (normalizeTrxId(s.referenceNo) === key) return true;
  }
  for (const t of transactions || []) {
    const m = String((t as any).paymentMethod || '').toUpperCase();
    if (m !== 'BKASH' && m !== 'NAGAD') continue;
    if (normalizeTrxId((t as any).referenceNo) === key) return true;
  }
  return false;
}

/**
 * The office confirm step: turns a pending Trx claim into the real
 * FinanceTransaction (voucher MR-..., method BKASH/NAGAD, referenceNo =
 * TrxID). The tuition feeBreakdown line is what makes it count toward
 * monthly dues (isTuitionPayment) — exam-fee money never enters dues,
 * and this builder never sets examId or an EXAM_FEE category.
 */
export function buildConfirmedFeeTransaction(
  sub: TrxSubmission,
  voucherNo: string,
  feeMonth: string,
  date: string,
  collectedBy?: string
): Omit<FinanceTransaction, 'id' | 'createdAt'> {
  const amount = Number(sub.amount) || 0;
  const trxId = normalizeTrxId(sub.referenceNo);
  return {
    voucherNo,
    type: 'INCOME',
    category: 'STUDENT_TUITION',
    categoryName: 'ছাত্র ফি ও বেতন',
    fundType: 'GENERAL',
    amount,
    date,
    paymentMethod: sub.method,
    referenceNo: trxId,
    studentId: sub.studentId,
    studentCode: sub.studentCode,
    studentName: sub.studentName,
    studentNameBn: sub.studentNameBn,
    classLevel: sub.classLevel,
    feeMonth,
    feeBreakdown: [{ name: 'Monthly Tuition', nameBn: 'মাসিক বেতন', amount }],
    payerOrPayee: sub.guardianName
      ? `${sub.guardianName} (অভিভাবক)`
      : (sub.studentNameBn || sub.studentName || ''),
    contactNo: sub.guardianPhone || '',
    description: `TrxID ${trxId} যাচাই করে ফি গ্রহণ`,
    collectedBy,
  };
}
