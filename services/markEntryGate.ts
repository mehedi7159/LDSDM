/**
 * Admin-controlled mark-entry gate (Nov 2026 emergency).
 * ======================================================
 * Sagor's rule (21 Dec 2026): the on/off switches gate the principal
 * and teachers (and cashier/staff) only — the admin can ALWAYS enter
 * marks, whatever the switches say. "Admin" here is the super_admin /
 * plain-admin account, NOT the principal (the principal's role key is
 * 'principal' even though the UI calls that tier admin).
 *
 * For everyone else, effective permission = global switch AND
 * per-exam toggle:
 *   - global `markEntryEnabled === false` closes every exam.
 *   - an exam's `markEntryAllowed === false` closes that exam only.
 * Missing flags = ALLOWED: existing exams (no flag yet) stay open and
 * newly created exams default to allowed. Nothing closes by itself —
 * the admin closes explicitly from Exam Management.
 *
 * Callers that show the toggle itself must call WITHOUT a role: that
 * returns the raw switch state the toggle controls, not the admin's
 * bypassed permission.
 *
 * This is a client-side gate (no server layer exists): it hides the
 * entry forms and refuses saves through the guarded marks path. An old
 * bundle still showing the old form cannot be stopped from here until
 * it refreshes — but it also cannot save through the guarded path.
 */
import type { Exam } from '../types';

export function isMarkEntryAdminRole(role: string | null | undefined): boolean {
  const key = String(role || '').trim().toLowerCase().replace(/^role_/, '');
  return key === 'admin' || key === 'super_admin' || key === 'superadmin';
}

export function isMarkEntryAllowedForExam(
  exam: Exam | null | undefined,
  markEntryEnabled: boolean | undefined,
  role?: string | null
): boolean {
  if (isMarkEntryAdminRole(role)) return true;
  if (markEntryEnabled === false) return false;
  if (exam && exam.markEntryAllowed === false) return false;
  return true;
}
