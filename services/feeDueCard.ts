import { BN_MONTH_FULL } from './studentDuesHistory';
import { buildSmsLink, canShareViaPhone } from './guardianMessageRules';
import { normalizePhoneNumber } from './smsNotificationService';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toBnDigits = (s: string) => s.replace(/[0-9]/g, d => BN_DIGITS[Number(d)]);

/** "2026-10" -> "অক্টোবর" (year added only when not the current year). */
export function dueMonthChipLabel(month: string, currentYear = new Date().getFullYear()): string {
  const m = Number(String(month).slice(5, 7));
  const y = Number(String(month).slice(0, 4));
  if (!m || m < 1 || m > 12 || !y) return month;
  return y === currentYear ? BN_MONTH_FULL[m - 1] : `${BN_MONTH_FULL[m - 1]} ${toBnDigits(String(y))}`;
}

/** Total fee of the due months + what was paid toward them. */
export function dueCardTotals(
  monthlyExpected: number,
  byMonth: Array<{ month: string; due: number }>,
  totalAged: number,
): { totalFee: number; paid: number } {
  const totalFee = monthlyExpected > 0 ? monthlyExpected * byMonth.length : totalAged;
  return { totalFee, paid: Math.max(0, totalFee - totalAged) };
}

export function smsReminderLink(phone: string | undefined | null, text: string): string | null {
  return buildSmsLink(phone || undefined, text);
}

export function callReminderLink(phone: string | undefined | null): string | null {
  return canShareViaPhone(phone || undefined) ? `tel:${normalizePhoneNumber(phone || undefined)}` : null;
}
