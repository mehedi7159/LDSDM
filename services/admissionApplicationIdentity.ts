/**
 * Admission application identity — pure helpers shared by the client
 * store (services/admissionApplicationsService.ts), the public form
 * (components/PublicAdmissionForm.tsx) and the server endpoint
 * (server/admissionApi.ts).
 *
 * This module has NO imports on purpose: the server bundle (Vercel
 * CommonJS) cannot import client services that touch import.meta or
 * the Firebase client SDK, and the client bundle cannot import
 * server-only code (node:crypto). The pure functions here are the
 * single source of truth for phone normalization, duplicate identity,
 * application numbers and payload validation — so the public form,
 * the office store and the server can never disagree about them.
 */

export function normalizePhone(raw?: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('880')) digits = '0' + digits.slice(3);
  if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
  return digits;
}

function normalizeText(raw?: string): string {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Stable identity of an applicant: same guardian phone + same
 * applicant name + same desired class + same applied date means the
 * same application. Records without a phone can only be matched by
 * their own id (returns null).
 */
export function admissionDedupeKey(a: {
  guardianPhone?: string;
  applicantName?: string;
  desiredClass?: string;
  appliedDate?: string;
}): string | null {
  const phone = normalizePhone(a.guardianPhone);
  if (!phone) return null;
  return [
    phone,
    normalizeText(a.applicantName),
    normalizeText(a.desiredClass),
    String(a.appliedDate || '').slice(0, 10),
  ].join('|');
}

/** Next application number for a year: ADM-<year>-<max seq + 1, padded to 3>. */
export function nextApplicationNo(existingNos: string[], year: number): string {
  let max = 0;
  for (const n of existingNos || []) {
    const m = /^ADM-(\d{4})-(\d+)$/.exec(String(n || '').trim());
    if (m && Number(m[1]) === year) max = Math.max(max, Number(m[2]));
  }
  return `ADM-${year}-${String(max + 1).padStart(3, '0')}`;
}

// Spam guard: at most this many applications from one guardian phone
// per day. The exact-duplicate check below is the hard rule; this cap
// only stops bulk spam from a single number. Lives here (not in the
// server file) so the pure decision below — and its tests — share the
// same value as the endpoint.
export const MAX_APPLICATIONS_PER_PHONE_PER_DAY = 5;

export type AdmissionApplyDecision =
  | { decision: 'duplicate'; applicationNo: string | undefined }
  | { decision: 'too_many' }
  | { decision: 'accept'; applicationNo: string };

/**
 * The endpoint's whole decision over the existing applications:
 * exact duplicate → 409 with the old number; 5+ from the same phone
 * today → 429; otherwise accept with the next number for the year.
 * Pure (no I/O) so the verify script tests it for real with a truth
 * table — the same pattern as Batch L's computeTrashOpRemoval.
 */
export function decideAdmissionApply(
  record: { guardianPhone?: string; applicantName?: string; desiredClass?: string; appliedDate?: string },
  existing: { guardianPhone?: string; applicantName?: string; desiredClass?: string; appliedDate?: string; applicationNo?: string }[]
): AdmissionApplyDecision {
  const key = admissionDedupeKey(record);
  if (key) {
    const dup = (existing || []).find((r) => admissionDedupeKey(r) === key);
    if (dup) {
      return { decision: 'duplicate', applicationNo: dup.applicationNo ? String(dup.applicationNo) : undefined };
    }
  }
  const phone = normalizePhone(record.guardianPhone);
  const appliedDate = String(record.appliedDate || '').slice(0, 10);
  const todayCount = (existing || []).filter(
    (r) => normalizePhone(r.guardianPhone) === phone && String(r.appliedDate || '').slice(0, 10) === appliedDate
  ).length;
  if (todayCount >= MAX_APPLICATIONS_PER_PHONE_PER_DAY) return { decision: 'too_many' };
  const year = Number(String(record.appliedDate).slice(0, 4)) || new Date().getFullYear();
  return {
    decision: 'accept',
    applicationNo: nextApplicationNo((existing || []).map((r) => String(r.applicationNo || '')), year),
  };
}

export interface AdmissionApplyPayload {
  applicantName?: string;
  applicantNameBn?: string;
  gender?: string;
  dateOfBirth?: string;
  desiredClass?: string;
  fatherName?: string;
  fatherNameBn?: string;
  motherName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  previousSchool?: string;
  address?: string;
  isResidential?: boolean;
}

/**
 * Validates a public application payload (same rules on the form and
 * on the server). Returns the normalized record to store on success:
 * status pending, source online, appliedDate today.
 */
export function validateAdmissionPayload(body: any): {
  ok: boolean;
  errors: string[];
  record?: Record<string, any>;
} {
  const errors: string[] = [];
  const b = (body || {}) as AdmissionApplyPayload;
  const name = String(b.applicantName || '').trim();
  const phone = normalizePhone(b.guardianPhone);
  const desiredClass = String(b.desiredClass || '').trim();
  if (!name) errors.push('applicantName is required');
  if (!phone) errors.push('guardianPhone is required');
  else if (!/^01[3-9]\d{8}$/.test(phone)) errors.push('guardianPhone is not a valid Bangladeshi mobile number');
  if (!desiredClass) errors.push('desiredClass is required');
  if (errors.length > 0) return { ok: false, errors };
  const appliedDate = new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    errors: [],
    record: {
      applicantName: name,
      applicantNameBn: String(b.applicantNameBn || '').trim() || name,
      gender: b.gender === 'female' ? 'female' : 'male',
      dateOfBirth: String(b.dateOfBirth || '').slice(0, 10) || undefined,
      desiredClass,
      fatherName: String(b.fatherName || '').trim(),
      fatherNameBn: String(b.fatherNameBn || '').trim() || undefined,
      motherName: String(b.motherName || '').trim() || undefined,
      guardianPhone: phone,
      guardianEmail: String(b.guardianEmail || '').trim() || undefined,
      previousSchool: String(b.previousSchool || '').trim() || undefined,
      address: String(b.address || '').trim() || undefined,
      isResidential: !!b.isResidential,
      appliedDate,
      status: 'pending',
      source: 'online',
    },
  };
}
