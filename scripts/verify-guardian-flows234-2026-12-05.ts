#!/usr/bin/env npx tsx
/**
 * verify-guardian-flows234-2026-12-05.ts — scripted proof for
 * Guardian Automation Flows 2, 3, 4 (5 Dec 2026), built TOGETHER.
 *
 * Plan: ~/workspace/goals/madrasa-management-system-audit/files/
 *   LDSDM-guardian-automation-plan-2026-12-04.md (FLOWS 2–4 ONLY).
 * Sagor approved the plan 4 Dec 17:44; 5 Dec 06:29 he said to build
 * the remaining flows together; 5 Dec 06:33 he decided the channel:
 * NO SMS-gateway provider — WhatsApp + the phone's own SMS
 * (wa.me / sms: links, sender taps Send from their own phone).
 * Portal inbox stays as the record + guardian view in the portal.
 *
 * CHANNEL RULES (the update):
 *   - Portal inbox = "ইনবক্সে পৌঁছেছে" (proven: written to the cloud
 *     inbox). WhatsApp/SMS = "অ্যাপে খোলা হয়েছে" (the app opened;
 *     the sender still has to tap Send — NEVER logged as sent).
 *   - No SMS gateway, no provider API, no server-side SMS endpoint,
 *     no API key anywhere.
 *
 * WHAT EACH FLOW BUILDS:
 *   FLOW 2 — Absence alerts: a NEW split collection `guardianMessages`
 *     (union merge, never shrink, one-time backfill) is THE channel.
 *     Guardian portal gets a "নোটিশ / বার্তা" inbox section. After
 *     saving daily attendance the day's ABSENT students are listed
 *     (ABSENT only — LEAVE/LATE get no alert in v1). Manual send
 *     only (office reviews first). Same student, same day: no second
 *     alert. Invalid phones are skipped for WhatsApp/SMS (never sent);
 *     the inbox needs no phone, so it still delivers.
 *   FLOW 3 — Fee reminder + bKash/Nagad + auto receipt: reminder from
 *     the dues list via the Flow 2 inbox (getDueReminderMessage +
 *     due months + payment numbers from NEW empty-by-default Settings
 *     fields — never invented). TrxID form in the guardian portal
 *     creates a pending submission (method BKASH/NAGAD, referenceNo =
 *     TrxID, status "যাচাই অপেক্ষমাণ") — pending does NOT reduce
 *     dues. Duplicate TrxID blocked. Office "নিশ্চিত করুন" creates
 *     the real FinanceTransaction (voucher MR-...) and the receipt
 *     opens (existing VoucherPrintModal); "বাতিল" cancels it.
 *     Exam fee never enters monthly dues.
 *   FLOW 4 — One-click holiday notice: NoticeBoard "ছুটির নোটিশ"
 *     fields (start–end dates, reason, reopen date); "সব গার্ডিয়ানকে
 *     পাঠান" publishes + sends through the Flow 2 inbox with a
 *     preview (true recipient count + message) and confirmation.
 *     Same notice cannot be sent twice. No scheduling in v1, all
 *     guardians first (no per-class selection in v1).
 *
 * Checks:
 *   (1) inbox sourceIds: absence/fee/holiday keys (REAL).
 *   (2) planInboxSend: no double absence same day, no double
 *       holiday send, no double fee reminder same month (REAL).
 *   (3) mergeGuardianMessages: union merge never shrinks (REAL).
 *   (4) WhatsApp/SMS links: wa.me/sms: URLs, invalid phone → no
 *       link, share links without a phone (REAL).
 *   (5) fee reminder body: due amount + months + payment numbers
 *       when set, never invented when empty/invalid (REAL).
 *   (6) holiday notice body + true recipient count (REAL).
 *   (7) TrxID: normalize + duplicate blocked (incl. confirmed
 *       transactions, excl. cancelled) + confirmed tx builder +
 *       dues effect through the REAL engine (REAL).
 *   (8) absence text reuse: generateAbsentSmsText (REAL).
 *   (9) voucher numbers: MR- pattern (REAL).
 *  (10) cloudConfirm: guardianMessages + trxSubmissions collections
 *       (statics).
 *  (11) services: cloud sync (onSnapshot, one-time backfill,
 *       auth guard) + AppContext starts both in the main feed only
 *       (statics).
 *  (12) GuardianPortal: inbox section + TrxID form + payment
 *       numbers (statics).
 *  (13) DailyAttendanceHub: inbox bulk send + per-row WhatsApp +
 *       ABSENT-only + post-save prompt + template reuse (statics).
 *  (14) Dashboard: inbox fee reminder per top-due row + WA/SMS
 *       share with the full message (statics).
 *  (15) StudentFeeCollection: pending-submission verify panel —
 *       নিশ্চিত করুন creates tx + receipt, বাতিল cancels (statics).
 *  (16) NoticeBoard: holiday date fields + one-click send with
 *       preview + no-double-send (statics).
 *  (17) Settings: bkashNumber/nagadNumber fields (statics).
 *  (18) Dispatch log honesty: channel/kind + 'inbox'/'app_opened'
 *       statuses (statics).
 *  (19) No gateway: no provider API / API key in the new code
 *       (statics).
 *  (20) Guardrails: no main_store in the new files; no
 *       result/marksheet files touched (statics).
 *
 * Run: npx tsx scripts/verify-guardian-flows234-2026-12-05.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import {
  absenceAlertSourceId,
  feeReminderSourceId,
  holidayNoticeSourceId,
  planInboxSend,
  mergeGuardianMessages,
  buildWhatsAppLink,
  buildSmsLink,
  buildWhatsAppShareLink,
  buildSmsShareLink,
  canShareViaPhone,
  buildFeeReminderBody,
  buildHolidayNoticeBody,
  holidayRecipientCount,
  holidayUnsentCount,
  normalizeTrxId,
  isDuplicateTrxId,
  buildConfirmedFeeTransaction,
  formatDueMonths,
  type GuardianMessage,
  type TrxSubmissionInput,
} from '../services/guardianMessageRules';
import {
  generateAbsentSmsText,
  isValidMobileNumber,
} from '../services/smsNotificationService';
import { submitTrxSubmission } from '../services/trxSubmissionsService';
import {
  calculateSingleStudentDue,
  calculateFeeAging,
} from '../services/studentDuesService';
import { generateVoucherNo } from '../services/utils';
import type { Student } from '../types/student';
import type { ClassFeeStructure, FinanceTransaction } from '../types';
import type { FeeTypeDef } from '../services/feeTypes';

// Node has no localStorage — the store functions try/catch, but the
// stub keeps the output clean and lets the submit tests below use the
// real store (a second submit of the same TrxID must be blocked).
const __memStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (__memStore.has(k) ? __memStore.get(k)! : null),
  setItem: (k: string, v: string) => { __memStore.set(k, String(v)); },
  removeItem: (k: string) => { __memStore.delete(k); },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSource = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (ok) passed++; else failed++;
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---- shared fixtures ----
const FEE_TYPES: FeeTypeDef[] = [
  { id: 'tuition', labelBn: 'মাসিক বেতন', labelEn: 'Tuition', frequency: 'monthly', appliesTo: 'all', collector: 'accountant', enabled: true },
];
const STRUCTS: ClassFeeStructure[] = [
  { classLevel: 'Play', monthlyTuition: 1500 } as ClassFeeStructure,
];
const FALLBACK = '2026-01';
const stu = (id: string, over: any = {}): Student =>
  ({ id, studentId: id, name: id, nameBn: id, classLevel: 'Play', status: 'Active', admissionDate: '2026-01-05', guardianPhone: '01712345678', ...over } as unknown as Student);
const msg = (over: Partial<GuardianMessage>): GuardianMessage =>
  ({ id: `m-${over.sourceId || 'x'}`, studentId: 'stu1', kind: 'absence', title: 'অনুপস্থিতি', body: 'x', date: '2026-12-05', sentAt: '2026-12-05T08:00:00.000Z', sourceId: 'absence:2026-12-05:stu1', channel: 'portal_inbox', ...over } as GuardianMessage);

// ---- (1) Inbox sourceIds (REAL) ----
console.log('--- Inbox sourceIds ---');
{
  eq('(1) absence same day+student → same key',
    absenceAlertSourceId('2026-12-05', 'stu1'), absenceAlertSourceId('2026-12-05', 'stu1'));
  check('(1) absence different day → different key',
    absenceAlertSourceId('2026-12-05', 'stu1') !== absenceAlertSourceId('2026-12-06', 'stu1'));
  check('(1) absence different student → different key',
    absenceAlertSourceId('2026-12-05', 'stu1') !== absenceAlertSourceId('2026-12-05', 'stu2'));
  eq('(1) fee same month+student → same key',
    feeReminderSourceId('2026-12', 'stu1'), feeReminderSourceId('2026-12', 'stu1'));
  check('(1) fee different month → different key',
    feeReminderSourceId('2026-12', 'stu1') !== feeReminderSourceId('2027-01', 'stu1'));
  eq('(1) holiday same notice + same student → same key',
    holidayNoticeSourceId('n1', 'stu1'), holidayNoticeSourceId('n1', 'stu1'));
  check('(1) holiday different notice → different key',
    holidayNoticeSourceId('n1', 'stu1') !== holidayNoticeSourceId('n2', 'stu1'));
  check('(1) holiday same notice, different student → different key (one notice reaches N guardians)',
    holidayNoticeSourceId('n1', 'stu1') !== holidayNoticeSourceId('n1', 'stu2'));
  check('(1) holiday sent-check cannot collide across notices (n1 vs n12)',
    holidayNoticeSourceId('n1', 'stu1').startsWith('holiday:n1:')
    && !holidayNoticeSourceId('n12', 'stu1').startsWith('holiday:n1:'));
}

// ---- (2) planInboxSend — no double sends (REAL) ----
console.log('--- planInboxSend ---');
{
  const existing: GuardianMessage[] = [msg({})];
  // Same student, same day → skipped; another student → sent.
  const r1 = planInboxSend(existing, [
    msg({ id: 'm-new-1', sourceId: 'absence:2026-12-05:stu1' }),
    msg({ id: 'm-new-2', studentId: 'stu2', sourceId: 'absence:2026-12-05:stu2' }),
  ]);
  eq('(2) same student same day → skipped, other student → sent',
    [r1.toSend.map(m => m.studentId), r1.skipped.map(m => m.studentId)], [['stu2'], ['stu1']]);
  // Same student, different day → sent.
  const r2 = planInboxSend(existing, [msg({ id: 'm-new-3', date: '2026-12-06', sourceId: 'absence:2026-12-06:stu1' })]);
  eq('(2) same student different day → sent', r2.toSend.length, 1);
  // Same notice twice → skipped; new notice → sent.
  const holExisting = [msg({ id: 'm-h1', kind: 'holiday_notice', sourceId: 'holiday:n1:stu1' })];
  const r3 = planInboxSend(holExisting, [
    msg({ id: 'm-h2', kind: 'holiday_notice', sourceId: 'holiday:n1:stu1' }),
    msg({ id: 'm-h3', kind: 'holiday_notice', sourceId: 'holiday:n2:stu1' }),
  ]);
  eq('(2) same holiday notice twice → skipped, new notice → sent',
    [r3.toSend.map(m => m.sourceId), r3.skipped.map(m => m.sourceId)], [['holiday:n2:stu1'], ['holiday:n1:stu1']]);
  // One notice to N guardians: every student gets it (the key carries
  // the student — a notice-only key would send to one and skip the rest).
  const r3b = planInboxSend([], ['stu1', 'stu2', 'stu3'].map((sid, i) =>
    msg({ id: `m-hb${i}`, studentId: sid, kind: 'holiday_notice', sourceId: holidayNoticeSourceId('n9', sid) })));
  eq('(2) one holiday notice to 3 guardians → all 3 sent', r3b.toSend.length, 3);
  const r3c = planInboxSend(r3b.toSend, ['stu1', 'stu2', 'stu3'].map((sid, i) =>
    msg({ id: `m-hc${i}`, studentId: sid, kind: 'holiday_notice', sourceId: holidayNoticeSourceId('n9', sid) })));
  eq('(2) same holiday notice re-sent to the same 3 → all skipped', [r3c.toSend.length, r3c.skipped.length], [0, 3]);
  // Same fee reminder month → skipped; next month → sent.
  const feeExisting = [msg({ id: 'm-f1', kind: 'fee_reminder', sourceId: 'fee:2026-12:stu1' })];
  const r4 = planInboxSend(feeExisting, [
    msg({ id: 'm-f2', kind: 'fee_reminder', sourceId: 'fee:2026-12:stu1' }),
    msg({ id: 'm-f3', kind: 'fee_reminder', sourceId: 'fee:2027-01:stu1' }),
  ]);
  eq('(2) same fee month → skipped, next month → sent',
    [r4.toSend.map(m => m.sourceId), r4.skipped.map(m => m.sourceId)], [['fee:2027-01:stu1'], ['fee:2026-12:stu1']]);
  // Two candidates with the same key in ONE batch → only the first sends.
  const r5 = planInboxSend([], [
    msg({ id: 'm-d1', sourceId: 'absence:2026-12-05:stu1' }),
    msg({ id: 'm-d2', sourceId: 'absence:2026-12-05:stu1' }),
  ]);
  eq('(2) duplicate inside one batch → first sends, second skipped',
    [r5.toSend.length, r5.skipped.length], [1, 1]);
  // Empty existing → everything sends.
  const r6 = planInboxSend([], [msg({ id: 'm-e1' })]);
  eq('(2) empty existing → all send', [r6.toSend.length, r6.skipped.length], [1, 0]);
}

// ---- (3) mergeGuardianMessages — union never shrinks (REAL) ----
console.log('--- Union merge ---');
{
  const a = msg({ id: 'a', studentId: 'stu1' });
  const b = msg({ id: 'b', studentId: 'stu2', sourceId: 'absence:2026-12-05:stu2' });
  const c = msg({ id: 'c', studentId: 'stu3', sourceId: 'absence:2026-12-05:stu3' });
  eq('(3) merge [A,B] with [B,C] → [A,B,C], no duplicate, nothing lost',
    mergeGuardianMessages([a, b], [b, c]).map(m => m.id), ['a', 'b', 'c']);
  eq('(3) merge [A] with [] → [A]', mergeGuardianMessages([a], []).map(m => m.id), ['a']);
  eq('(3) merge [] with [A] → [A]', mergeGuardianMessages([], [a]).map(m => m.id), ['a']);
  const aEmpty = msg({ id: 'a', studentId: 'stu1', body: '' });
  eq('(3) incoming dup with an empty body never wipes the stored body',
    mergeGuardianMessages([a], [aEmpty])[0].body, 'x');
  eq('(3) merge is order-stable for new ids',
    mergeGuardianMessages([c], [a, b]).map(m => m.id), ['c', 'a', 'b']);
}

// ---- (4) WhatsApp / SMS links + phone gating (REAL) ----
console.log('--- WhatsApp / SMS links ---');
{
  eq('(4) wa.me link normalizes 01… to 880…',
    buildWhatsAppLink('01712345678', 'hello world'), 'https://wa.me/8801712345678?text=hello%20world');
  eq('(4) wa.me link accepts +880… form',
    buildWhatsAppLink('+8801712345678', 'hi'), 'https://wa.me/8801712345678?text=hi');
  eq('(4) wa.me link with no phone → null (no invented number)',
    buildWhatsAppLink('', 'hi'), null);
  eq('(4) wa.me link with an invalid phone → null (never sent)',
    buildWhatsAppLink('12345', 'hi'), null);
  eq('(4) sms: link keeps the 01… form',
    buildSmsLink('01712345678', 'hi'), 'sms:01712345678?body=hi');
  eq('(4) sms: link with an invalid phone → null',
    buildSmsLink('123', 'hi'), null);
  eq('(4) WhatsApp share link (no phone — sender picks the chat)',
    buildWhatsAppShareLink('hello'), 'https://wa.me/?text=hello');
  eq('(4) SMS share link (no phone — sender picks the recipient)',
    buildSmsShareLink('hello'), 'sms:?body=hello');
  check('(4) canShareViaPhone: valid BD mobile → true', canShareViaPhone('01712345678') === true);
  check('(4) canShareViaPhone: short number → false', canShareViaPhone('12345') === false);
  check('(4) canShareViaPhone: empty → false', canShareViaPhone('') === false);
  check('(4) canShareViaPhone agrees with isValidMobileNumber',
    canShareViaPhone('01812345678') === isValidMobileNumber('01812345678'));
}

// ---- (5) Fee reminder body (REAL) ----
console.log('--- Fee reminder body ---');
{
  const base = {
    studentName: 'আবদুল্লাহ', classLevel: 'Play', dueAmount: 16500,
    dueMonths: ['2026-01', '2026-02', '2026-11'],
    bkashNumber: '01712345678', nagadNumber: '01812345678',
    institutionName: 'লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা',
  };
  const body = buildFeeReminderBody(base);
  check('(5) body says the total covers old months (honest first line)',
    body.includes('পুরনো মাসসহ মোট') && body.includes('16,500') && body.includes('আবদুল্লাহ'));
  check('(5) body never says the total is this month’s fee',
    !body.includes('চলতি মাসের ফি বাবদ'));
  check('(5) body shows the due amount', body.includes('16,500'));
  check('(5) body lists the due months (Bengali names)',
    body.includes('জানুয়ারি ২০২৬') && body.includes('নভেম্বর ২০২৬'));
  check('(5) body shows the bKash number when set', body.includes('01712345678'));
  check('(5) body shows the Nagad number when set', body.includes('01812345678'));
  const noNumbers = buildFeeReminderBody({ ...base, bkashNumber: '', nagadNumber: '' });
  check('(5) no numbers set → no number is invented',
    !/01[3-9]\d{8}/.test(noNumbers) && noNumbers.includes('অফিস'));
  const badNumbers = buildFeeReminderBody({ ...base, bkashNumber: '123', nagadNumber: 'abc' });
  check('(5) invalid numbers are omitted, never sent wrong',
    !badNumbers.includes('123') && !badNumbers.includes('abc'));
  eq('(5) formatDueMonths: single month', formatDueMonths(['2026-01']), 'জানুয়ারি ২০২৬');
  eq('(5) formatDueMonths: empty → empty', formatDueMonths([]), '');
}

// ---- (6) Holiday notice body + recipient count (REAL) ----
console.log('--- Holiday notice ---');
{
  const notice = {
    title: 'ঈদের ছুটি', content: 'ঈদুল ফিতর উপলক্ষে মাদ্রাসা ছুটি থাকবে।',
    holidayStartDate: '2026-12-20', holidayEndDate: '2026-12-25', reopenDate: '2026-12-26',
  };
  const body = buildHolidayNoticeBody(notice as any);
  check('(6) body has the title', body.includes('ঈদের ছুটি'));
  check('(6) body has the reason', body.includes('ঈদুল ফিতর উপলক্ষে মাদ্রাসা ছুটি থাকবে।'));
  check('(6) body has the start–end dates', body.includes('2026-12-20') && body.includes('2026-12-25'));
  check('(6) body has the reopen date', body.includes('2026-12-26'));
  const noDates = buildHolidayNoticeBody({ title: 'ছুটি', content: 'ছুটি।' } as any);
  check('(6) notice without dates still builds a body', noDates.includes('ছুটি'));
  const roster = [
    stu('s1'), stu('s2', { status: 'Inactive' }), stu('s3', { isFormer: true }),
    stu('s4'), stu('s5', { status: 'Former' }),
  ];
  eq('(6) recipient count = active students only (former/inactive excluded)',
    holidayRecipientCount(roster as any), 2);
  eq('(6) recipient count of an empty roster is 0', holidayRecipientCount([]), 0);
  // Unsent-only count (review Minor 4, 5 Dec): the preview must show
  // who still needs the notice, not the full roster.
  const sentMsgs = [{ sourceId: holidayNoticeSourceId('n1', 's1') }] as any;
  eq('(6) unsent count excludes students who already got the notice',
    holidayUnsentCount('n1', roster as any, sentMsgs), 1);
  eq('(6) unsent count is 0 when everyone got it',
    holidayUnsentCount('n1', roster as any, [...sentMsgs, { sourceId: holidayNoticeSourceId('n1', 's4') }] as any), 0);
  eq('(6) unsent count ignores messages for a different notice',
    holidayUnsentCount('n1', roster as any, [{ sourceId: holidayNoticeSourceId('n2', 's1') }] as any), 2);
}

// ---- (7) TrxID: normalize, duplicate, confirm, dues (REAL) ----
console.log('--- TrxID ---');
{
  eq('(7) normalizeTrxId trims + uppercases', normalizeTrxId('  abc1234567 '), 'ABC1234567');
  eq('(7) normalizeTrxId of empty → empty', normalizeTrxId(''), '');
  const pending = [{ id: 'sub-1', referenceNo: 'ABC1234567', status: 'pending' }];
  const cancelled = [{ id: 'sub-2', referenceNo: 'XYZ9876543', status: 'cancelled' }];
  const confirmedTx = [{ referenceNo: 'LMN5555555', paymentMethod: 'BKASH' }];
  check('(7) same TrxID in a pending submission → duplicate',
    isDuplicateTrxId('abc1234567', pending as any, []) === true);
  check('(7) same TrxID in a confirmed transaction → duplicate (case-insensitive)',
    isDuplicateTrxId('lmn5555555', [], confirmedTx as any) === true);
  check('(7) TrxID of a cancelled submission is reusable',
    isDuplicateTrxId('XYZ9876543', cancelled as any, []) === false);
  check('(7) a fresh TrxID is not a duplicate',
    isDuplicateTrxId('NEW0000001', pending as any, confirmedTx as any) === false);
  check('(7) empty TrxID is not a duplicate (validation catches it separately)',
    isDuplicateTrxId('', pending as any, []) === false);

  // Confirm builder: a pending submission becomes a real tuition tx.
  const sub = {
    id: 'sub-9', studentId: 'mim', studentCode: 'mim', studentName: 'Mim', studentNameBn: 'মিম',
    classLevel: 'Play', guardianPhone: '01712345678', amount: 1500, method: 'BKASH' as const,
    referenceNo: 'ABC1234567', submittedAt: '2026-12-05T08:00:00.000Z', status: 'pending' as const,
  };
  const built = buildConfirmedFeeTransaction(sub as any, 'MR-2026-0001', '2026-01', '2026-12-05', 'অফিস');
  eq('(7) confirmed tx carries the TrxID as referenceNo', built.referenceNo, 'ABC1234567');
  eq('(7) confirmed tx method is BKASH', built.paymentMethod, 'BKASH');
  eq('(7) confirmed tx amount + student + feeMonth', [built.amount, built.studentId, built.feeMonth], [1500, 'mim', '2026-01']);
  eq('(7) confirmed tx voucher + type + category',
    [built.voucherNo, built.type, built.category], ['MR-2026-0001', 'INCOME', 'STUDENT_TUITION']);
  check('(7) confirmed tx counts as a tuition payment (reduces dues)',
    // isTuitionPayment lives in studentDuesService; the feeBreakdown
    // tuition line is what makes it count — check the line directly.
    (built.feeBreakdown || []).some(l => /tuition|বেতন/i.test(`${l.name || ''} ${l.nameBn || ''}`)));

  // The pending half, for real (review Minor 6, 5 Dec): submit creates
  // a submission, NOT a transaction — so dues cannot move until the
  // office confirms. The store is the real one (in-memory localStorage
  // stub at the top of this file).
  const submitted = submitTrxSubmission({
    studentId: sub.studentId, studentCode: sub.studentCode, studentName: sub.studentName,
    studentNameBn: sub.studentNameBn, classLevel: sub.classLevel, guardianPhone: sub.guardianPhone,
    amount: sub.amount, method: sub.method, referenceNo: 'abc1234567',
  }, []);
  check('(7) submitTrxSubmission accepts a fresh TrxID', submitted.ok === true && !!submitted.submission);
  check('(7) the same TrxID cannot be submitted twice (store-level duplicate)',
    submitTrxSubmission({
      studentId: sub.studentId, studentCode: sub.studentCode, studentName: sub.studentName,
      studentNameBn: sub.studentNameBn, classLevel: sub.classLevel, guardianPhone: sub.guardianPhone,
      amount: sub.amount, method: sub.method, referenceNo: 'ABC1234567',
    }, []).ok === false);
  // Confirm-time guard (review Important 2, 5 Dec): the confirm path
  // re-checks isDuplicateTrxId against the live lists, so a TrxID
  // another device already confirmed can never mint a second payment —
  // and the claim itself, excluded from the list, never blocks its own
  // confirm.
  check('(7) confirm guard: the claim itself (excluded) never blocks its own confirm',
    isDuplicateTrxId(sub.referenceNo, [{ id: sub.id, referenceNo: sub.referenceNo, status: 'pending' } as any].filter((s: any) => s.id !== sub.id), []) === false);
  check('(7) confirm guard: another pending claim with the same TrxID blocks the confirm',
    isDuplicateTrxId(sub.referenceNo, [{ id: 'sub-other', referenceNo: sub.referenceNo, status: 'pending' } as any], []) === true);

  // Dues through the REAL engine: pending changes nothing, confirm reduces.
  const s = stu('mim');
  const agingBefore = calculateFeeAging(s, STRUCTS, [], '2026-12', FEE_TYPES, FALLBACK);
  eq('(7) pending submission: no transaction → dues unchanged (11 months × 1500)',
    agingBefore.totalAged, 16500);
  const confirmed = { ...built, id: 'tx-1', createdAt: '2026-12-05T08:00:00.000Z' } as unknown as FinanceTransaction;
  const agingAfter = calculateFeeAging(s, STRUCTS, [confirmed], '2026-12', FEE_TYPES, FALLBACK);
  eq('(7) confirmed tx for 2026-01 → dues drop by exactly one month',
    agingAfter.totalAged, 15000);
  eq('(7) confirmed tx clears the January bucket', agingAfter.byMonth[0].month, '2026-02');
  // The UI default must NEVER be the current month: a payment stamped
  // with the unfinished month lands in currentPaid and the aged total
  // does not move at all (review, 5 Dec).
  const confirmedCurrent = { ...buildConfirmedFeeTransaction(sub as any, 'MR-2026-0002', '2026-12', '2026-12-05', 'অফিস'), id: 'tx-2', createdAt: '2026-12-05T08:00:00.000Z' } as unknown as FinanceTransaction;
  const agingCurrent = calculateFeeAging(s, STRUCTS, [confirmedCurrent], '2026-12', FEE_TYPES, FALLBACK);
  eq('(7) confirmed tx for the CURRENT month → aged dues do NOT move (default must be the oldest due month)',
    agingCurrent.totalAged, 16500);
  const singleBefore = calculateSingleStudentDue(s, STRUCTS, [], '2026-12', FEE_TYPES);
  const singleAfter = calculateSingleStudentDue(s, STRUCTS, [confirmed], '2026-12', FEE_TYPES);
  check('(7) single-student due is untouched while pending, reduced after confirm',
    singleBefore.totalPaidLifetime === 0 && singleAfter.totalPaidLifetime === 1500);
}

// ---- (8) Absence text reuse (REAL) ----
console.log('--- Absence text ---');
{
  const s = stu('abd', { name: 'Abdullah', nameBn: 'আবদুল্লাহ', roll: '7' });
  const text = generateAbsentSmsText(s as any, '০৫ ডিসেম্বর ২০২৬', 'লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা', 'bn');
  check('(8) generated absence text names the student', text.includes('আবদুল্লাহ'));
  check('(8) generated absence text has the date', text.includes('০৫ ডিসেম্বর ২০২৬'));
  check('(8) generated absence text has the class', text.includes('Play'));
}

// ---- (9) Voucher numbers (REAL) ----
console.log('--- Voucher numbers ---');
{
  check('(9) generateVoucherNo mints MR- for income',
    /^MR-\d{4}-\d{4}$/.test(generateVoucherNo('INCOME', [])));
  eq('(9) next serial is max+1, never length+1',
    generateVoucherNo('INCOME', [{ voucherNo: 'MR-2026-0009' }, { voucherNo: 'MR-2026-0003' }]), 'MR-2026-0010');
}

// ---- (10) Cloud collections (statics) ----
console.log('--- Statics: cloud collections ---');
{
  const cc = readSource('services/cloudConfirm.ts');
  check('(10) guardianMessagesCollectionRef exists',
    cc.includes('export function guardianMessagesCollectionRef()'));
  check('(10) guardianMessages path is institutions/<primary>/guardianMessages',
    cc.includes("'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'guardianMessages'"));
  check('(10) writeGuardianMessagesToCollection exists',
    cc.includes('export async function writeGuardianMessagesToCollection('));
  check('(10) trxSubmissionsCollectionRef exists',
    cc.includes('export function trxSubmissionsCollectionRef()'));
  check('(10) trxSubmissions path is institutions/<primary>/trxSubmissions',
    cc.includes("'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, 'trxSubmissions'"));
  check('(10) writeTrxSubmissionsToCollection exists',
    cc.includes('export async function writeTrxSubmissionsToCollection('));
  check('(10) both cloud writers are bounded by the shared 40s confirm timeout (never hang offline)',
    cc.includes("withTimeout(write(), CONFIRM_TIMEOUT_MS, 'guardian messages cloud confirm')")
    && cc.includes("withTimeout(write(), CONFIRM_TIMEOUT_MS, 'trx submissions cloud confirm')"));
  check('(10) both cloud writers batch (500 per commit, not one write per doc)',
    cc.includes('writeBatch(db)') && cc.includes('i += 500'));
}

// ---- (11) Services + AppContext wiring (statics) ----
console.log('--- Statics: services + feed wiring ---');
{
  const svc = readSource('services/guardianMessagesService.ts');
  check('(11) startGuardianMessagesCloudSync exists',
    svc.includes('export function startGuardianMessagesCloudSync()'));
  check('(11) inbox sync listens on the collection (onSnapshot)',
    svc.includes('onSnapshot(guardianMessagesCollectionRef()'));
  check('(11) inbox sync returns early without a signed-in user',
    svc.includes('if (!auth.currentUser) return;'));
  check('(11) inbox sync has a one-time backfill guard',
    svc.includes('backfilledOnce'));
  check('(11) inbox merge is union-only (mergeGuardianMessages)',
    svc.includes('mergeGuardianMessages('));
  check('(11) inbox send enforces no-double-send (planInboxSend)',
    svc.includes('planInboxSend('));
  check('(11) inbox send is async and proves delivery before claiming it (cloudConfirmed)',
    svc.includes('export async function sendInboxMessages(') && svc.includes('cloudConfirmed'));
  check('(11) all three send screens await the cloud write (no fire-and-forget send)',
    readSource('components/attendance/DailyAttendanceHub.tsx').includes('await sendInboxMessages(')
    && readSource('components/Dashboard.tsx').includes('await sendInboxMessages(')
    && readSource('components/NoticeBoard.tsx').includes('await sendInboxMessages('));
  check('(11) inbox log says failed when the cloud write did not land (never a false "inbox")',
    svc.includes("cloudConfirmed ? 'inbox' : 'failed'"));
  check('(11) inbox send writes the dispatch log',
    svc.includes('saveSmsDispatchLogs('));
  check('(11) share-open logging exists (logShareOpened)',
    svc.includes('export function logShareOpened('));

  const trx = readSource('services/trxSubmissionsService.ts');
  check('(11) startTrxSubmissionsCloudSync exists',
    trx.includes('export function startTrxSubmissionsCloudSync()'));
  check('(11) Trx sync listens on the collection (onSnapshot)',
    trx.includes('onSnapshot(trxSubmissionsCollectionRef()'));
  check('(11) Trx submit blocks duplicates (isDuplicateTrxId)',
    trx.includes('isDuplicateTrxId('));
  check('(11) Trx submit never creates a FinanceTransaction',
    !trx.includes('addTransaction') && !trx.includes('FinanceTransaction'));

  const ctx = readSource('context/AppContext.tsx');
  check('(11) main feed starts the inbox sync',
    ctx.includes('startGuardianMessagesCloudSync()'));
  check('(11) main feed starts the Trx sync',
    ctx.includes('startTrxSubmissionsCloudSync()'));
  check('(11) the public feed does NOT start the inbox sync',
    !ctx.slice(ctx.indexOf('const startPublicFeed'), ctx.indexOf('const startPublicFeed') + 4000).includes('startGuardianMessagesCloudSync()'));
}

// ---- (12) GuardianPortal: inbox + TrxID (statics) ----
console.log('--- Statics: guardian portal ---');
{
  const gp = readSource('components/GuardianPortal.tsx');
  check('(12) portal shows the guardian inbox section (নোটিশ / বার্তা)',
    gp.includes('নোটিশ / বার্তা') || gp.includes('নোটিশ/বার্তা'));
  check('(12) portal reads the inbox store for the linked student',
    gp.includes('getGuardianMessagesForStudent('));
  check('(12) portal has the TrxID form (পেমেন্ট করেছি)',
    gp.includes('TrxID') && gp.includes('পেমেন্ট করেছি'));
  check('(12) portal TrxID submit goes through the submissions service, not addTransaction',
    gp.includes('submitTrxSubmission(') && !gp.includes('addTransaction('));
  check('(12) portal shows the bKash/Nagad numbers when set',
    gp.includes('bkashNumber') && gp.includes('nagadNumber'));
  check('(12) portal shows pending submissions (যাচাই অপেক্ষমাণ)',
    gp.includes('যাচাই অপেক্ষমাণ'));
  check('(12) portal TrxID submit offers the WhatsApp handoff to the office (v1 transport)',
    gp.includes('WhatsApp-এ অফিসকে TrxID পাঠান') && gp.includes('buildWhatsAppShareLink('));
}

// ---- (13) DailyAttendanceHub: send screen (statics) ----
console.log('--- Statics: attendance hub ---');
{
  const hub = readSource('components/attendance/DailyAttendanceHub.tsx');
  check('(13) hub has the bulk inbox send button (সবাইকে পাঠান)',
    hub.includes('সবাইকে পাঠান'));
  check('(13) hub inbox send goes through the inbox service',
    hub.includes('sendInboxMessages('));
  check('(13) hub inbox candidates are ABSENT only (LEAVE excluded)',
    hub.includes("status === 'ABSENT'"));
  check('(13) hub shows a post-save prompt when absentees exist',
    hub.includes('অভিভাবককে জানান') || hub.includes('অনুপস্থিত'));
  check('(13) hub per-row WhatsApp uses wa.me, gated on a valid phone',
    hub.includes('buildWhatsAppLink(') && hub.includes('canShareViaPhone('));
  check('(13) hub preview reuses generateAbsentSmsText',
    hub.includes('generateAbsentSmsText('));
  check('(13) hub logs WhatsApp/SMS opens honestly (logShareOpened)',
    hub.includes('logShareOpened('));
}

// ---- (14) Dashboard: fee reminder (statics) ----
console.log('--- Statics: dashboard reminder ---');
{
  const dash = readSource('components/Dashboard.tsx');
  check('(14) dashboard top-due rows have an inbox reminder button',
    dash.includes('রিমাইন্ডার') && dash.includes('sendInboxMessages('));
  check('(14) dashboard reminder uses the full body (months + payment info)',
    dash.includes('buildFeeReminderBody('));
  check('(14) dashboard WhatsApp link uses the full body too',
    dash.includes('buildWhatsAppLink('));
  check('(14) dashboard has a per-row SMS share button',
    dash.includes('buildSmsLink('));
}

// ---- (15) StudentFeeCollection: Trx verify panel (statics) ----
console.log('--- Statics: fee collection verify ---');
{
  const fc = readSource('components/finance/StudentFeeCollection.tsx');
  check('(15) fee screen lists pending submissions',
    fc.includes('getPendingTrxSubmissions(') || fc.includes('pendingTrx'));
  check('(15) fee screen has a confirm button (নিশ্চিত করুন)',
    fc.includes('নিশ্চিত করুন'));
  check('(15) confirm creates the real transaction via onAddTransaction',
    fc.includes('buildConfirmedFeeTransaction(') && fc.includes('onAddTransaction('));
  check('(15) confirm opens the receipt (auto receipt)',
    fc.includes('onShowReceipt('));
  check('(15) fee screen has a cancel button (বাতিল)',
    fc.includes('বাতিল'));
  check('(15) confirm lets the office pick the fee month',
    fc.includes('confirmFeeMonth') || fc.includes('feeMonth'));
  check('(15) confirm defaults to the OLDEST due month, never the current month',
    fc.includes('oldestDueMonth')
    && !fc.includes('confirmFeeMonth[sub.id] || localMonthStr()')
    && fc.includes('value={defaultFeeMonthFor(sub)}'));
  check('(15) verify panel shows the student’s real dues before confirming',
    fc.includes('বকেয়া:') && fc.includes('duesInfoByStudent'));
}

// ---- (16) NoticeBoard: holiday notice + one-click send (statics) ----
console.log('--- Statics: notice board ---');
{
  const nb = readSource('components/NoticeBoard.tsx');
  check('(16) holiday form fields exist (start–end + reopen)',
    nb.includes('holidayStartDate') && nb.includes('holidayEndDate') && nb.includes('reopenDate'));
  check('(16) holiday fields show only for the holiday category',
    nb.includes("formCategory === 'holiday'"));
  check('(16) board has the one-click send button (সব গার্ডিয়ানকে পাঠান)',
    nb.includes('সব গার্ডিয়ানকে পাঠান'));
  check('(16) send opens a preview with the unsent-only recipient count',
    nb.includes('holidayUnsentCount('));
  check('(16) send asks for confirmation before sending',
    nb.includes('নিশ্চিত'));
  check('(16) send goes through the inbox service',
    nb.includes('sendInboxMessages('));
  check('(16) already-sent notices show as sent; re-send only reaches those not yet sent',
    nb.includes('hasHolidayNoticeBeenSent(') && nb.includes('বাকিদের পাঠান'));
  const nt = readSource('types/notice.ts');
  check('(16) NoticeItem carries the holiday date fields',
    nt.includes('holidayStartDate') && nt.includes('reopenDate'));
}

// ---- (17) Settings: payment numbers (statics) ----
console.log('--- Statics: settings ---');
{
  const tp = readSource('types.ts');
  check('(17) SchoolProfile has bkashNumber + nagadNumber',
    tp.includes('bkashNumber') && tp.includes('nagadNumber'));
  const st = readSource('components/settings/ReportsSettingsManager.tsx');
  check('(17) settings editor has the two number inputs',
    st.includes('bkashNumber') && st.includes('nagadNumber'));
}

// ---- (18) Dispatch log honesty (statics) ----
console.log('--- Statics: dispatch log ---');
{
  const sms = readSource('services/smsNotificationService.ts');
  check('(18) dispatch log carries the channel (portal_inbox/whatsapp/sms)',
    sms.includes("channel?: 'portal_inbox' | 'whatsapp' | 'sms'"));
  check('(18) dispatch log carries the kind (absence/fee/holiday)',
    sms.includes("kind?: 'absence' | 'fee_reminder' | 'holiday_notice'"));
  check('(18) dispatch log status includes inbox + app_opened (never a false "sent")',
    sms.includes("'inbox'") && sms.includes("'app_opened'"));
  check('(18) holiday bulk send writes ONE summary log entry (not 173)',
    readSource('services/guardianMessagesService.ts').includes('summaryLog'));
  check('(18) inbox log status is gated on the proven cloud write',
    readSource('services/guardianMessagesService.ts').includes("cloudConfirmed ? 'inbox' : 'failed'"));
}

// ---- (19) No gateway (statics) ----
console.log('--- Statics: no gateway ---');
{
  const rules = readSource('services/guardianMessageRules.ts');
  const svc = readSource('services/guardianMessagesService.ts');
  check('(19) no provider API call in the new rules/service',
    !rules.includes('greenweb') && !rules.includes('bulksmsbd') && !rules.includes('sslwireless')
    && !svc.includes('greenweb') && !svc.includes('bulksmsbd') && !svc.includes('sslwireless'));
  check('(19) no API key stored or sent by the new code',
    !rules.includes('apiKey') && !svc.includes('apiKey'));
  check('(19) no server-side SMS endpoint added',
    !fs.existsSync(path.join(__dirname, '..', 'api/sms')) && !fs.existsSync(path.join(__dirname, '..', 'server/smsApi.ts')));
}

// ---- (20) Guardrails (statics) ----
console.log('--- Statics: guardrails ---');
{
  const rules = readSource('services/guardianMessageRules.ts');
  const svc = readSource('services/guardianMessagesService.ts');
  const trx = readSource('services/trxSubmissionsService.ts');
  check('(20) no main_store read/write in the new files',
    !rules.includes('main_store') && !svc.includes('main_store') && !trx.includes('main_store'));
  // The old check was check(..., true) — a tautology that always
  // passed. Now it really reads the worktree status and fails if a
  // protected result / marksheet / public-result file is changed.
  let changed = '';
  try {
    changed = execSync('git status --porcelain', { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  } catch { changed = ''; }
  const protectedHit = ['marksheet', 'resultview', 'publicresultsearch', 'resultverificationqr', 'verifiedresultmodal', 'resultsmsnotificationmodal']
    .find(p => changed.toLowerCase().includes(p));
  check('(20) no result/marksheet/public-result file touched by this change (real git-status check)',
    changed !== '' && !protectedHit);
}

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
