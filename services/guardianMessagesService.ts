import { onSnapshot } from 'firebase/firestore';
import { auth } from './firebase';
import {
  guardianMessagesCollectionRef,
  writeGuardianMessagesToCollection,
} from './cloudConfirm';
import {
  mergeGuardianMessages,
  planInboxSend,
  type GuardianMessage,
} from './guardianMessageRules';
import {
  saveSmsDispatchLogs,
  type SmsDispatchLog,
} from './smsNotificationService';
import { generateId } from './utils';

export type { GuardianMessage };

/**
 * Guardian inbox — the Flow 2 channel (5 Dec 2026) that Flows 3 and 4
 * reuse. ONE canonical store, same shape as the admission applications
 * service: localStorage first (the guardian portal and the office
 * screens read this), cloud collection second (the shared home across
 * devices). The old frozen store is never touched.
 *
 * A message is immutable once sent: the union merge is by id,
 * first-wins, so a failed cloud write can never shrink the list and
 * a re-delivered cloud doc can never overwrite a stored one.
 * No-double-send is enforced by sourceId (see planInboxSend in
 * guardianMessageRules) — the same student never gets a second
 * absence alert the same day, the same notice never goes twice.
 *
 * Honest logging: an inbox send is logged as status 'inbox'
 * ("ইনবক্সে পৌঁছেছে" — proven: written to the cloud inbox). A
 * WhatsApp/SMS tap is logged as 'app_opened' ("অ্যাপে খোলা হয়েছে" —
 * the app opened; the sender still has to tap Send).
 */

export const GUARDIAN_MESSAGES_STORAGE_KEY = 'mms_guardian_messages_v1';

let cache: GuardianMessage[] | null = null;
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

function persistLocal(list: GuardianMessage[]) {
  try {
    localStorage.setItem(GUARDIAN_MESSAGES_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to persist guardian messages:', e);
  }
}

function persist(list: GuardianMessage[]) {
  persistLocal(list);
  // The cloud is the shared home — every local save also writes the
  // full list to the collection (setDoc merge by id: additive,
  // idempotent, never deletes). Skipped without auth.
  if (cloudSyncStarted && auth.currentUser) {
    void writeGuardianMessagesToCollection(list).catch((e) => {
      console.warn('Guardian messages cloud write notice:', e?.message || e);
    });
  }
}

// Cloud sync — started once by AppContext for signed-in sessions
// (public sessions never start it — they cannot read the collection).
// The feed merges cloud docs into the cache by union; on the first
// snapshot, local-only records are backfilled to the cloud once.
let cloudSyncStarted = false;
let cloudUnsubscribe: (() => void) | null = null;
let backfilledOnce = false;

export function startGuardianMessagesCloudSync() {
  if (cloudSyncStarted || typeof window === 'undefined') return;
  if (!auth.currentUser) return;
  cloudSyncStarted = true;
  cloudUnsubscribe = onSnapshot(guardianMessagesCollectionRef(), (snapshot) => {
      const docs = snapshot.docs.map((d) => {
        const data = d.data() as GuardianMessage;
        return { ...data, id: (data as any).id || d.id };
      });
      if (!backfilledOnce) {
        backfilledOnce = true;
        const local = getGuardianMessages();
        const colIds = new Set(docs.map((d) => String(d.id)));
        const pending = local.filter((r) => r && r.id && !colIds.has(String(r.id)));
        if (pending.length > 0) {
          void writeGuardianMessagesToCollection(pending).catch((e) => {
            console.warn('Guardian messages backfill notice:', e?.message || e);
          });
        }
      }
      if (docs.length === 0) return;
      const merged = mergeGuardianMessages(getGuardianMessages(), docs);
      // Local-only persist: the merge above must not echo back to the
      // cloud (the docs are already there) — compare content, not identity.
      if (JSON.stringify(merged) !== JSON.stringify(cache)) {
        cache = merged;
        try {
          localStorage.setItem(GUARDIAN_MESSAGES_STORAGE_KEY, JSON.stringify(merged));
        } catch (e) {
          console.error('Failed to persist guardian messages:', e);
        }
        notify();
      }
    },
    (error) => {
      console.warn('Guardian messages collection snapshot listener notice:', error?.message || error);
    }
  );
}

/** Stops the cloud feed (used only by tests / teardown). */
export function stopGuardianMessagesCloudSync() {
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

export function getGuardianMessages(): GuardianMessage[] {
  if (cache) return cache;
  const list = readJsonArray(GUARDIAN_MESSAGES_STORAGE_KEY)
    .filter((raw: any) => raw && raw.id)
    .map((raw: any) => ({ ...raw }) as GuardianMessage);
  list.sort((a, b) => String(b.sentAt || b.date).localeCompare(String(a.sentAt || a.date)));
  cache = list;
  persist(list);
  return list;
}

/** Messages for one student, newest first (the guardian portal's view). */
export function getGuardianMessagesForStudent(studentId: string): GuardianMessage[] {
  // Sort here, not in the caller: sends append within a session, so
  // the stored order alone would put the newest message last.
  return getGuardianMessages()
    .filter(m => m.studentId === studentId)
    .sort((a, b) => String(b.sentAt || b.date).localeCompare(String(a.sentAt || a.date)));
}

/** Has this holiday notice already gone to the inbox? (No-double-send.) */
export function hasHolidayNoticeBeenSent(noticeId: string): boolean {
  // The key is per-student (holiday:<noticeId>:<studentId>), so a
  // notice counts as sent when ANY student got it.
  const prefix = `holiday:${noticeId}:`;
  return getGuardianMessages().some(m => m.sourceId.startsWith(prefix));
}

export function subscribeGuardianMessages(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export type InboxSendInput = Omit<GuardianMessage, 'id' | 'sentAt' | 'channel'>;

/**
 * THE one-click send path for Flows 2, 3 and 4: stamps id/sentAt,
 * drops already-sent sourceIds (planInboxSend), saves the rest
 * locally at once, then AWAITS the cloud write of the new docs and
 * only then logs status 'inbox' — "পৌঁছেছে" is a proven claim, so
 * the proof (the awaited batch write) must come first. When the
 * cloud write fails or there is no signed-in session, the messages
 * stay local-only, the log says 'failed', and cloudConfirmed is
 * false — the UI must say so (the next signed-in start backfills
 * local-only records). Returns what was sent, what was skipped and
 * whether the cloud has them.
 */
export async function sendInboxMessages(
  candidates: InboxSendInput[],
  sentBy?: string,
  opts?: { summaryLog?: boolean }
): Promise<{ sent: GuardianMessage[]; skipped: GuardianMessage[]; cloudConfirmed: boolean }> {
  const now = new Date().toISOString();
  const stamped: GuardianMessage[] = (candidates || []).map(c => ({
    ...c,
    id: generateId(),
    sentAt: now,
    sentBy: sentBy || c.sentBy,
    channel: 'portal_inbox' as const,
  }));
  const { toSend, skipped } = planInboxSend(getGuardianMessages(), stamped);
  if (toSend.length === 0) return { sent: [], skipped, cloudConfirmed: false };
  const next = [...getGuardianMessages(), ...toSend];
  cache = next;
  persistLocal(next);
  notify();
  // Await the cloud write of ONLY the new docs (one batch commit) —
  // the proof behind the 'inbox' log status. Without a signed-in
  // session there is nothing to await: local-only until the next
  // signed-in start backfills them.
  let cloudConfirmed = false;
  if (cloudSyncStarted && auth.currentUser) {
    try {
      await writeGuardianMessagesToCollection(toSend);
      cloudConfirmed = true;
    } catch (e) {
      console.warn('Guardian inbox cloud write failed:', e?.message || e);
    }
  }
  const status = cloudConfirmed ? 'inbox' : 'failed';
  // Holiday bulk sends go to ~173 guardians at once; one summary log
  // entry carries the count, because the dispatch log keeps only the
  // latest 200 entries — 173 per-student entries would flush the
  // history. Per-student proof is the inbox messages themselves.
  const logs: SmsDispatchLog[] = opts?.summaryLog
    ? [{
        id: generateId(),
        sentAt: now,
        studentId: '',
        studentName: `সব গার্ডিয়ান (${toSend.length} জন)`,
        classLevel: '',
        recipientPhone: '',
        message: toSend[0]?.body || '',
        examName: '',
        gpa: '',
        grade: '',
        status,
        gateway: 'portal_inbox',
        channel: 'portal_inbox',
        kind: toSend[0]?.kind || 'holiday_notice',
      }]
    : toSend.map(m => ({
        id: generateId(),
        sentAt: now,
        studentId: m.studentId,
        studentName: m.studentName || '',
        classLevel: '',
        recipientPhone: '',
        message: m.body,
        examName: '',
        gpa: '',
        grade: '',
        status,
        gateway: 'portal_inbox',
        channel: 'portal_inbox',
        kind: m.kind,
      }));
  try {
    saveSmsDispatchLogs(logs);
  } catch (e) {
    console.warn('Guardian inbox dispatch log notice:', e);
  }
  return { sent: toSend, skipped, cloudConfirmed };
}

/**
 * Logs a WhatsApp/SMS share tap honestly: status 'app_opened' — the
 * app opened with the message ready; the sender still has to tap
 * Send. NEVER logged as sent.
 */
export function logShareOpened(args: {
  kind: GuardianMessage['kind'];
  studentId: string;
  studentName: string;
  classLevel?: string;
  recipientPhone: string;
  message: string;
  channel: 'whatsapp' | 'sms';
}): void {
  const log: SmsDispatchLog = {
    id: generateId(),
    sentAt: new Date().toISOString(),
    studentId: args.studentId,
    studentName: args.studentName,
    classLevel: args.classLevel || '',
    recipientPhone: args.recipientPhone,
    message: args.message,
    examName: '',
    gpa: '',
    grade: '',
    status: 'app_opened',
    gateway: args.channel,
    channel: args.channel,
    kind: args.kind,
  };
  try {
    saveSmsDispatchLogs([log]);
  } catch (e) {
    console.warn('Guardian share-open log notice:', e);
  }
}
