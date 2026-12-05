import { onSnapshot } from 'firebase/firestore';
import { auth } from './firebase';
import {
  trxSubmissionsCollectionRef,
  writeTrxSubmissionsToCollection,
} from './cloudConfirm';
import {
  normalizeTrxId,
  isDuplicateTrxId,
  type TrxSubmission,
  type TrxSubmissionInput,
} from './guardianMessageRules';
import { generateId } from './utils';

export type { TrxSubmission };

/**
 * TrxID payment claims — Flow 3 (5 Dec 2026).
 *
 * A guardian who paid by bKash/Nagad submits the TrxID from the
 * portal. The submission is a CLAIM, not money: it is stored here
 * (status 'pending') and creates NO money transaction, so it can
 * never reduce dues and never appears as income until the office
 * verifies the TrxID and confirms it. On confirm the office creates
 * the real transaction (buildConfirmedFeeTransaction) and the receipt
 * opens; on cancel the claim is marked cancelled and its TrxID
 * becomes reusable. Same store shape as the inbox service:
 * localStorage first, split collection second, union merge, one-time
 * backfill. The old frozen store is never touched.
 */

export const TRX_SUBMISSIONS_STORAGE_KEY = 'mms_trx_submissions_v1';

let cache: TrxSubmission[] | null = null;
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

function persist(list: TrxSubmission[]) {
  try {
    localStorage.setItem(TRX_SUBMISSIONS_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to persist Trx submissions:', e);
  }
  if (cloudSyncStarted && auth.currentUser) {
    void writeTrxSubmissionsToCollection(list).catch((e) => {
      console.warn('Trx submissions cloud write notice:', e?.message || e);
    });
  }
}

let cloudSyncStarted = false;
let cloudUnsubscribe: (() => void) | null = null;
let backfilledOnce = false;

export function startTrxSubmissionsCloudSync() {
  if (cloudSyncStarted || typeof window === 'undefined') return;
  if (!auth.currentUser) return;
  cloudSyncStarted = true;
  cloudUnsubscribe = onSnapshot(trxSubmissionsCollectionRef(), (snapshot) => {
      const docs = snapshot.docs.map((d) => {
        const data = d.data() as TrxSubmission;
        return { ...data, id: (data as any).id || d.id };
      });
      if (!backfilledOnce) {
        backfilledOnce = true;
        const local = getTrxSubmissions();
        const colIds = new Set(docs.map((d) => String(d.id)));
        const pending = local.filter((r) => r && r.id && !colIds.has(String(r.id)));
        if (pending.length > 0) {
          void writeTrxSubmissionsToCollection(pending).catch((e) => {
            console.warn('Trx submissions backfill notice:', e?.message || e);
          });
        }
      }
      if (docs.length === 0) return;
      // Union by id, first-wins (a claim never changes except its
      // status, which only moves forward: pending → confirmed/cancelled).
      const byId = new Map(getTrxSubmissions().map(r => [r.id, r]));
      const merged = [...getTrxSubmissions()];
      for (const docRec of docs) {
        const existing = byId.get(docRec.id);
        if (!existing) {
          merged.push(docRec);
          continue;
        }
        // The cloud copy wins only for a forward status move.
        if (existing.status === 'pending' && docRec.status !== 'pending') {
          const idx = merged.findIndex(r => r.id === docRec.id);
          if (idx >= 0) merged[idx] = { ...existing, ...docRec };
        }
      }
      if (JSON.stringify(merged) !== JSON.stringify(cache)) {
        cache = merged;
        try {
          localStorage.setItem(TRX_SUBMISSIONS_STORAGE_KEY, JSON.stringify(merged));
        } catch (e) {
          console.error('Failed to persist Trx submissions:', e);
        }
        notify();
      }
    },
    (error) => {
      console.warn('Trx submissions collection snapshot listener notice:', error?.message || error);
    }
  );
}

/** Stops the cloud feed (used only by tests / teardown). */
export function stopTrxSubmissionsCloudSync() {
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

export function getTrxSubmissions(): TrxSubmission[] {
  if (cache) return cache;
  const list = readJsonArray(TRX_SUBMISSIONS_STORAGE_KEY)
    .filter((raw: any) => raw && raw.id)
    .map((raw: any) => ({ ...raw }) as TrxSubmission);
  list.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  cache = list;
  persist(list);
  return list;
}

export function getPendingTrxSubmissions(): TrxSubmission[] {
  return getTrxSubmissions().filter(s => s.status === 'pending');
}

export function subscribeTrxSubmissions(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Guardian submits a TrxID claim. Validates (amount > 0, method,
 * TrxID present) and blocks a duplicate TrxID — same TrxID in a
 * pending/confirmed claim or an already-recorded BKASH/NAGAD
 * transaction. Creates NO money transaction (see header note).
 */
export function submitTrxSubmission(
  input: TrxSubmissionInput,
  existingTransactions: { referenceNo?: string; paymentMethod?: string }[]
): { ok: boolean; submission?: TrxSubmission; error?: string } {
  const amount = Number(input.amount) || 0;
  if (amount <= 0) return { ok: false, error: 'টাকার পরিমাণ ০ এর বেশি হতে হবে।' };
  if (input.method !== 'BKASH' && input.method !== 'NAGAD') {
    return { ok: false, error: 'মাধ্যম বিকাশ বা নগদ হতে হবে।' };
  }
  const referenceNo = normalizeTrxId(input.referenceNo);
  if (!referenceNo) return { ok: false, error: 'TrxID লিখুন।' };
  if (isDuplicateTrxId(referenceNo, getTrxSubmissions(), existingTransactions || [])) {
    return { ok: false, error: 'এই TrxID ইতিমধ্যে ব্যবহার করা হয়েছে।' };
  }
  const submission: TrxSubmission = {
    id: generateId(),
    studentId: input.studentId,
    studentCode: input.studentCode,
    studentName: input.studentName,
    studentNameBn: input.studentNameBn,
    classLevel: input.classLevel,
    guardianName: input.guardianName,
    guardianPhone: input.guardianPhone,
    amount,
    method: input.method,
    referenceNo,
    submittedAt: new Date().toISOString(),
    status: 'pending',
  };
  const next = [submission, ...getTrxSubmissions()];
  cache = next;
  persist(next);
  notify();
  return { ok: true, submission };
}

/** Office confirm: links the claim to the real transaction + receipt. */
export function markTrxConfirmed(id: string, transactionId: string, voucherNo: string): void {
  const next = getTrxSubmissions().map(s =>
    s.id === id ? { ...s, status: 'confirmed' as const, confirmedTransactionId: transactionId, confirmedVoucherNo: voucherNo } : s
  );
  cache = next;
  persist(next);
  notify();
}

/** Office cancel: a wrong TrxID. The TrxID becomes reusable. Only a
    PENDING claim can be cancelled — a confirmed claim already has a
    real transaction behind it, so cancelling it would free the TrxID
    while the money stays recorded. */
export function markTrxCancelled(id: string): void {
  const current = getTrxSubmissions().find(s => s.id === id);
  if (!current || current.status !== 'pending') return;
  const next = getTrxSubmissions().map(s =>
    s.id === id ? { ...s, status: 'cancelled' as const, cancelledAt: new Date().toISOString() } : s
  );
  cache = next;
  persist(next);
  notify();
}
