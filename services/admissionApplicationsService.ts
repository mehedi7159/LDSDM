import { onSnapshot } from 'firebase/firestore';
import { auth } from './firebase';
import {
  admissionApplicationsCollectionRef,
  writeAdmissionApplicationsToCollection,
} from './cloudConfirm';
// Pure identity helpers live in the import-free identity module so
// the public form and the server endpoint can share them exactly.
import { normalizePhone, admissionDedupeKey } from './admissionApplicationIdentity';
export { normalizePhone, admissionDedupeKey } from './admissionApplicationIdentity';

/**
 * Admission Applications — SINGLE canonical store (Phase 2, Batch 2).
 *
 * Historically there were TWO disconnected admission ledgers:
 *   1. Office intake  — components/students/AdmissionApplicationManager.tsx
 *      localStorage key `madrasah_admission_applications`
 *   2. Online tracker — components/portals/PortalsServicesManager.tsx
 *      localStorage key `mms_online_admissions_v1`
 * An application entered on one screen never appeared on the other.
 *
 * This service is now the only store either screen reads or writes:
 *   canonical key: `mms_admission_applications_v1`
 *
 * Migration (idempotent, additive, non-destructive):
 *  - On first load, every record from both legacy keys is mapped into the
 *    unified shape and absorbed into the canonical list.
 *  - Absorption runs on every load, so a record restored from an OLD backup
 *    (which only contains the legacy keys) is picked up too.
 *  - Duplicates across the two ledgers are merged by a stable key:
 *    normalized guardian phone + normalized applicant name + desired class
 *    + applied date. Merging fills empty fields from the other copy and
 *    keeps the furthest-advanced status.
 *  - Legacy keys are NEVER deleted or rewritten by this service — they stay
 *    as a historical fallback.
 *  - 5 Dec 2026 (audit fix, Problem 3): applications CAN now be deleted
 *    (deleteAdmissionApplication) — the record is marked 'deleted',
 *    the top status precedence, so re-absorption can never resurrect
 *    it: a legacy copy merges INTO the tombstone (precedence wins),
 *    the cloud feed absorb does the same, and a stale save cannot
 *    move it back. Both screens filter 'deleted' before adapting.
 *  - Status can never move backwards through an adapter save
 *    (precedence: admitted > approved > rejected > interview_called > pending),
 *    because the office adapter's shape cannot distinguish "approved" from
 *    "admitted" — the truthful terminal state is protected.
 */

export type UnifiedAdmissionStatus =
  | 'pending'
  | 'interview_called'
  | 'approved'
  | 'rejected'
  | 'admitted'
  | 'deleted';

export interface UnifiedAdmissionApplication {
  id: string;
  applicationNo?: string;
  applicantName: string;
  applicantNameBn?: string;
  gender: 'male' | 'female' | 'other';
  dateOfBirth?: string;
  desiredClass: string;
  fatherName: string;
  fatherNameBn?: string;
  motherName?: string;
  guardianPhone: string;
  guardianEmail?: string;
  previousSchool?: string;
  address?: string;
  isResidential?: boolean;
  appliedDate: string;
  status: UnifiedAdmissionStatus;
  notes?: string;
  source: 'office' | 'online' | 'merged';
  /** কার মাধ্যমে এলো (শিক্ষক মূল্যায়ন, 16 Dec 2026)। */
  referredByTeacherId?: string;
}

export const ADMISSION_APPLICATIONS_STORAGE_KEY = 'mms_admission_applications_v1';
const LEGACY_OFFICE_KEY = 'madrasah_admission_applications';
const LEGACY_ONLINE_KEY = 'mms_online_admissions_v1';

const STATUS_PRECEDENCE: Record<UnifiedAdmissionStatus, number> = {
  pending: 1,
  interview_called: 2,
  rejected: 3,
  approved: 4,
  admitted: 5,
  // 5 Dec 2026 (audit fix, Problem 3): 'deleted' is terminal and
  // top — no merge (legacy re-absorption, cloud-feed absorb, stale
  // save) can ever move a deleted record back to a live status.
  deleted: 6,
};

/** Shape used by the office intake screen (AdmissionApplicationManager). */
export interface OfficeAdmissionApplication {
  id: string;
  applicationNo: string;
  applicantName: string;
  applicantNameBn?: string;
  gender: 'male' | 'female' | 'other';
  dateOfBirth: string;
  desiredClass: string;
  fatherName: string;
  fatherNameBn?: string;
  motherName: string;
  guardianPhone: string;
  guardianEmail?: string;
  previousSchool?: string;
  address: string;
  appliedDate: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  notes?: string;
  referredByTeacherId?: string;
}

/** Shape used by the online tracker screen (PortalsServicesManager). */
export interface OnlineAdmissionApplication {
  id: string;
  applicantName: string;
  applicantNameBn?: string;
  fatherName: string;
  motherName?: string;
  phone: string;
  desiredClass: string;
  previousSchool?: string;
  dateOfBirth?: string;
  gender: 'male' | 'female';
  isResidential: boolean;
  status: 'pending' | 'interview_called' | 'approved' | 'rejected' | 'admitted';
  appliedDate: string;
  notes?: string;
  referredByTeacherId?: string;
}

// ---------------------------------------------------------------------------
// Normalization / dedupe
// ---------------------------------------------------------------------------
// normalizePhone + admissionDedupeKey live in
// ./admissionApplicationIdentity.ts (import-free, shared with the
// public form and the server endpoint) — re-exported above so existing
// importers keep working.

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}

function mergeRecords(
  base: UnifiedAdmissionApplication,
  extra: UnifiedAdmissionApplication
): UnifiedAdmissionApplication {
  const merged: UnifiedAdmissionApplication = { ...base };
  (Object.keys(extra) as (keyof UnifiedAdmissionApplication)[]).forEach(k => {
    if (k === 'id' || k === 'status' || k === 'source') return;
    if (isEmpty(merged[k]) && !isEmpty(extra[k])) {
      (merged as any)[k] = extra[k];
    }
  });
  merged.status =
    STATUS_PRECEDENCE[extra.status] > STATUS_PRECEDENCE[base.status]
      ? extra.status
      : base.status;
  merged.source = base.source === extra.source ? base.source : 'merged';
  return merged;
}

function absorb(
  list: UnifiedAdmissionApplication[],
  incoming: UnifiedAdmissionApplication
): UnifiedAdmissionApplication[] {
  const key = admissionDedupeKey(incoming);
  let idx = key ? list.findIndex(r => admissionDedupeKey(r) === key) : -1;
  if (idx < 0) idx = list.findIndex(r => r.id === incoming.id);
  if (idx < 0) return [...list, incoming];
  const next = [...list];
  next[idx] = mergeRecords(next[idx], incoming);
  return next;
}

// ---------------------------------------------------------------------------
// Legacy record mapping
// ---------------------------------------------------------------------------

function fromOfficeRecord(a: any): UnifiedAdmissionApplication | null {
  if (!a || !a.id || !a.applicantName) return null;
  const statusMap: Record<string, UnifiedAdmissionStatus> = {
    PENDING: 'pending',
    APPROVED: 'approved',
    REJECTED: 'rejected',
  };
  return {
    id: String(a.id),
    applicationNo: a.applicationNo || undefined,
    applicantName: String(a.applicantName),
    applicantNameBn: a.applicantNameBn || undefined,
    gender: (a.gender as any) || 'male',
    dateOfBirth: a.dateOfBirth || undefined,
    desiredClass: String(a.desiredClass || ''),
    fatherName: String(a.fatherName || ''),
    fatherNameBn: a.fatherNameBn || undefined,
    motherName: a.motherName || undefined,
    guardianPhone: String(a.guardianPhone || a.phone || ''),
    guardianEmail: a.guardianEmail || undefined,
    previousSchool: a.previousSchool || undefined,
    address: a.address || undefined,
    appliedDate: String(a.appliedDate || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    status: statusMap[String(a.status || 'PENDING').toUpperCase()] || 'pending',
    notes: a.notes || undefined,
    referredByTeacherId: a.referredByTeacherId || undefined,
    source: 'office',
  };
}

function fromOnlineRecord(a: any): UnifiedAdmissionApplication | null {
  if (!a || !a.id || !a.applicantName) return null;
  const validStatuses: UnifiedAdmissionStatus[] = [
    'pending',
    'interview_called',
    'approved',
    'rejected',
    'admitted',
  ];
  return {
    id: String(a.id),
    applicantName: String(a.applicantName),
    applicantNameBn: a.applicantNameBn || undefined,
    gender: (a.gender as any) || 'male',
    dateOfBirth: a.dateOfBirth || undefined,
    desiredClass: String(a.desiredClass || ''),
    fatherName: String(a.fatherName || ''),
    motherName: a.motherName || undefined,
    guardianPhone: String(a.phone || a.guardianPhone || ''),
    previousSchool: a.previousSchool || undefined,
    isResidential: !!a.isResidential,
    appliedDate: String(a.appliedDate || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    status: validStatuses.includes(a.status) ? a.status : 'pending',
    notes: a.notes || undefined,
    referredByTeacherId: a.referredByTeacherId || undefined,
    source: 'online',
  };
}

// ---------------------------------------------------------------------------
// Adapters used by the two screens (their local shapes stay unchanged)
// ---------------------------------------------------------------------------

export function toOfficeApplication(u: UnifiedAdmissionApplication): OfficeAdmissionApplication {
  const statusMap: Record<UnifiedAdmissionStatus, OfficeAdmissionApplication['status']> = {
    pending: 'PENDING',
    interview_called: 'PENDING',
    approved: 'APPROVED',
    admitted: 'APPROVED',
    rejected: 'REJECTED',
    // 5 Dec 2026 (audit fix, Problem 3): defensive only — both
    // screens filter deleted records before adapting, so this never
    // displays; REJECTED is the least-wrong terminal fallback.
    deleted: 'REJECTED',
  };
  return {
    id: u.id,
    applicationNo: u.applicationNo || '',
    applicantName: u.applicantName,
    applicantNameBn: u.applicantNameBn,
    gender: u.gender,
    dateOfBirth: u.dateOfBirth || '',
    desiredClass: u.desiredClass,
    fatherName: u.fatherName,
    fatherNameBn: u.fatherNameBn,
    motherName: u.motherName || '',
    guardianPhone: u.guardianPhone,
    guardianEmail: u.guardianEmail,
    previousSchool: u.previousSchool,
    address: u.address || '',
    appliedDate: u.appliedDate,
    status: statusMap[u.status],
    notes: u.notes,
    referredByTeacherId: u.referredByTeacherId,
  };
}

export function fromOfficeApplication(a: OfficeAdmissionApplication): UnifiedAdmissionApplication {
  return (
    fromOfficeRecord(a) || {
      id: a.id,
      applicantName: a.applicantName,
      desiredClass: a.desiredClass,
      fatherName: a.fatherName,
      guardianPhone: a.guardianPhone,
      appliedDate: a.appliedDate,
      gender: a.gender,
      status: 'pending',
      source: 'office',
    }
  );
}

export function toOnlineApplication(u: UnifiedAdmissionApplication): OnlineAdmissionApplication {
  return {
    id: u.id,
    applicantName: u.applicantName,
    applicantNameBn: u.applicantNameBn,
    fatherName: u.fatherName,
    motherName: u.motherName,
    phone: u.guardianPhone,
    desiredClass: u.desiredClass,
    previousSchool: u.previousSchool,
    dateOfBirth: u.dateOfBirth,
    gender: (u.gender === 'other' ? 'male' : u.gender) as 'male' | 'female',
    isResidential: !!u.isResidential,
    // 5 Dec 2026 (audit fix, Problem 3): defensive only — both
    // screens filter deleted records before adapting, so this never
    // displays; 'rejected' is the least-wrong terminal fallback.
    status: u.status === 'deleted' ? 'rejected' : u.status,
    appliedDate: u.appliedDate,
    notes: u.notes,
    referredByTeacherId: u.referredByTeacherId,
  };
}

export function fromOnlineApplication(a: OnlineAdmissionApplication): UnifiedAdmissionApplication {
  return (
    fromOnlineRecord(a) || {
      id: a.id,
      applicantName: a.applicantName,
      desiredClass: a.desiredClass,
      fatherName: a.fatherName,
      guardianPhone: a.phone,
      appliedDate: a.appliedDate,
      gender: a.gender,
      status: a.status,
      source: 'online',
    }
  );
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

let cache: UnifiedAdmissionApplication[] | null = null;
const listeners = new Set<() => void>();

function readJsonArray(key: string): any[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(list: UnifiedAdmissionApplication[]) {
  try {
    localStorage.setItem(ADMISSION_APPLICATIONS_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to persist admission applications:', e);
  }
  // Guardian automation Flow 1 (4 Dec 2026): the cloud is the shared
  // home now — every local save also writes the full list to the
  // collection (setDoc merge by id: additive, idempotent, never
  // deletes). Fire-and-forget: the office screens show local state at
  // once, and the feed below re-delivers the cloud list. Skipped
  // without auth (the public form never uses this store — it posts to
  // /api/admission/apply instead).
  if (cloudSyncStarted && auth.currentUser) {
    void writeAdmissionApplicationsToCollection(list).catch((e) => {
      console.warn('Admission applications cloud write notice:', e?.message || e);
    });
  }
}

// Guardian automation Flow 1 (4 Dec 2026): cloud sync for the office
// screens. Started once by AppContext for signed-in sessions (public
// sessions never start it — they cannot read the collection). The feed
// merges cloud docs into the cache by union (absorb): a record the
// cloud has never seen stays local, so a failed cloud write can never
// shrink the list. On the first snapshot, local-only records are
// backfilled to the cloud once (same one-time rule as the notices
// backfill).
let cloudSyncStarted = false;
let cloudUnsubscribe: (() => void) | null = null;
let backfilledOnce = false;

export function startAdmissionApplicationsCloudSync() {
  if (cloudSyncStarted || typeof window === 'undefined') return;
  if (!auth.currentUser) return;
  cloudSyncStarted = true;
  cloudUnsubscribe = onSnapshot(admissionApplicationsCollectionRef(), (snapshot) => {
      const docs = snapshot.docs.map((d) => {
        const data = d.data() as UnifiedAdmissionApplication;
        return { ...data, id: (data as any).id || d.id };
      });
      if (!backfilledOnce) {
        backfilledOnce = true;
        const local = getAdmissionApplications();
        const colIds = new Set(docs.map((d) => String(d.id)));
        const pending = local.filter((r) => r && r.id && !colIds.has(String(r.id)));
        if (pending.length > 0) {
          void writeAdmissionApplicationsToCollection(pending).catch((e) => {
            console.warn('Admission applications backfill notice:', e?.message || e);
          });
        }
      }
      if (docs.length === 0) return;
      let list = getAdmissionApplications();
      docs.forEach((docRec) => {
        list = absorb(list, docRec);
      });
      // Local-only persist: the merge above must not echo back to the
      // cloud (the docs are already there) — and absorb always returns
      // a new array, so compare content, not identity.
      if (JSON.stringify(list) !== JSON.stringify(cache)) {
        cache = list;
        try {
          localStorage.setItem(ADMISSION_APPLICATIONS_STORAGE_KEY, JSON.stringify(list));
        } catch (e) {
          console.error('Failed to persist admission applications:', e);
        }
        notify();
      }
    },
    (error) => {
      console.warn('Admission applications collection snapshot listener notice:', error?.message || error);
      // Fallback stays in place: the local list keeps showing.
    }
  );
}

/** Stops the cloud feed (used only by tests / teardown). */
export function stopAdmissionApplicationsCloudSync() {
  cloudUnsubscribe?.();
  cloudUnsubscribe = null;
  cloudSyncStarted = false;
  backfilledOnce = false;
}

function notify() {
  listeners.forEach(fn => {
    try {
      fn();
    } catch {}
  });
}

function assignApplicationNumbers(list: UnifiedAdmissionApplication[]): UnifiedAdmissionApplication[] {
  let seq = list.filter(r => r.applicationNo).length;
  return list.map(r => {
    if (r.applicationNo) return r;
    seq += 1;
    const year = (r.appliedDate || '').slice(0, 4) || String(new Date().getFullYear());
    return { ...r, applicationNo: `ADM-${year}-${String(seq).padStart(3, '0')}` };
  });
}

/**
 * Loads the canonical list, migrating/absorbing both legacy ledgers.
 * Runs the absorption on every first load of a session: cheap, idempotent,
 * and it also picks up legacy records restored later from old backups.
 */
export function getAdmissionApplications(): UnifiedAdmissionApplication[] {
  if (cache) return cache;
  let list: UnifiedAdmissionApplication[] = [];
  readJsonArray(ADMISSION_APPLICATIONS_STORAGE_KEY).forEach(raw => {
    const rec = raw && raw.id ? ({ ...raw } as UnifiedAdmissionApplication) : null;
    if (rec) list = absorb(list, rec);
  });
  readJsonArray(LEGACY_OFFICE_KEY).forEach(raw => {
    const rec = fromOfficeRecord(raw);
    if (rec) list = absorb(list, rec);
  });
  readJsonArray(LEGACY_ONLINE_KEY).forEach(raw => {
    const rec = fromOnlineRecord(raw);
    if (rec) list = absorb(list, rec);
  });
  list = assignApplicationNumbers(list);
  // Newest first, matching both screens' previous presentation.
  list.sort((a, b) => String(b.appliedDate).localeCompare(String(a.appliedDate)));
  cache = list;
  persist(list);
  return list;
}

/**
 * Replaces the canonical list with an adapter-provided list, merging each
 * record onto the existing canonical record with the same id so fields the
 * adapter does not own (isResidential, applicationNo, source, ...) survive,
 * and so status can never regress (see header note).
 */
export function saveAdmissionApplications(incoming: UnifiedAdmissionApplication[]) {
  const current = getAdmissionApplications();
  const byId = new Map(current.map(r => [r.id, r]));
  const next: UnifiedAdmissionApplication[] = incoming.map(rec => {
    const existing = byId.get(rec.id);
    if (!existing) return rec;
    const merged = mergeRecords(existing, rec);
    // Adapter-owned fields win when explicitly provided.
    const explicit: UnifiedAdmissionApplication = { ...merged };
    (Object.keys(rec) as (keyof UnifiedAdmissionApplication)[]).forEach(k => {
      if (k === 'status' || k === 'source') return;
      if (!isEmpty((rec as any)[k])) (explicit as any)[k] = (rec as any)[k];
    });
    explicit.status =
      STATUS_PRECEDENCE[rec.status] > STATUS_PRECEDENCE[existing.status]
        ? rec.status
        : existing.status;
    explicit.source = existing.source;
    return explicit;
  });
  // 5 Dec 2026 (audit fix, Problem 3): records the caller cannot see
  // (deleted tombstones — the screens filter them before adapting)
  // must survive a save, or the next save would drop the tombstone
  // and the feed would resurrect the record. Preserve every canonical
  // record absent from the incoming list, unchanged (appended — the
  // tombstones are filtered from display, so their position in the
  // cache is invisible; the one re-persist heals on the next save).
  const incomingIds = new Set(incoming.map(r => r.id));
  for (const rec of current) if (!incomingIds.has(rec.id)) next.push(rec);
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  cache = next;
  persist(next);
  notify();
}

/**
 * Sets one application's status directly on the canonical record.
 * 5 Dec 2026 (audit fix, Problem 3): 'deleted' is terminal — a
 * status update can never move a deleted record back to live.
 */
export function updateAdmissionApplicationStatus(id: string, status: UnifiedAdmissionStatus) {
  const current = getAdmissionApplications();
  if (!current.some(r => r.id === id)) return;
  const next = current.map(r => (r.id === id ? (r.status === 'deleted' ? r : { ...r, status }) : r));
  cache = next;
  persist(next);
  notify();
}

/**
 * 5 Dec 2026 (audit fix, Problem 3): deletes an application. The
 * collection doc delete is super-admin-only by the rules, so a plain
 * doc-delete would silently fail for the principal and the feed
 * would re-add the record — instead the record is marked 'deleted'
 * (top status precedence, so no merge can ever move it back) and
 * both screens filter it out. The tombstone persists to the cloud
 * via persist(), so other devices learn the deletion too. Returns
 * false when the id is unknown or already deleted.
 */
export function deleteAdmissionApplication(id: string): boolean {
  const current = getAdmissionApplications();
  const rec = current.find(r => r.id === id);
  if (!rec || rec.status === 'deleted') return false;
  const next = current.map(r => (r.id === id ? { ...r, status: 'deleted' as UnifiedAdmissionStatus } : r));
  cache = next;
  persist(next);
  notify();
  return true;
}

/** Drops the in-memory cache (used only by tests / teardown — the
 * next getAdmissionApplications() reloads from storage + legacy keys,
 * i.e. a fresh session). Follows stopAdmissionApplicationsCloudSync. */
export function resetAdmissionApplicationsCacheForTests(): void {
  cache = null;
}

export function subscribeAdmissionApplications(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
