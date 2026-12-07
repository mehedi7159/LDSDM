/**
 * সিট প্ল্যান — সেভ/খোলা (Job S5, plan §১.৬ v2)।
 *
 * এই ফাইলটাই সিট প্ল্যানের একমাত্র লেখার পথ (record-level choke point):
 * এক পরীক্ষায় একটা doc — `institutions/inst_madrasah_primary/seatPlans/{examId}`,
 * setDoc merge দিয়ে। কোনো wholesale overwrite নয়, কোনো delete নয়।
 *
 * লেখার ধাঁচ — অ্যাপের confirmed-write ধাঁচ (Jobs 0–7):
 *  ১. local apply সাথে সাথে (Manager-এ) — বোতাম আটকে থাকে না।
 *  ২. payload queue-তে intent লেখা হয় FIRST (localStorage — ট্যাব বন্ধ
 *     হয়ে গেলেও বদল হারায় না), তারপর background-এ cloud confirm।
 *  ৩. confirm হলে queue entry মুছে যায়; না হলে entry থেকে যায় —
 *     amber "cloud-এ যায়নি" badge + [আবার চেষ্টা করুন] (Manager-এ)।
 *  ৪. কখনো মিথ্যা cloud-success নয় — 'confirmed' শুধু setDoc সফল হলে।
 *
 * সীমা (সচেতন): AppContext-এর Diagnostics retry-তে `fieldWriter`-এ
 * 'seatPlans'-এর writer নেই — তাই Diagnostics-এর retry এই queue entry
 * skip করে (অচেনা field)। সেই কারণে retry-টা এই ফাইলের
 * `retryQueuedSeatPlanSaves()` দিয়ে সিট প্ল্যান tab-এই করা হয়
 * (S5-DONE-তে লেখা আছে)। Queue entry AppContext-এর prune-এ নিরাপদ:
 * snapshot-এ 'seatPlans' key না থাকলে entry ছোঁয়া হয় না
 * (pruneQueueAgainstRemoteData-এর upsert শাখা)।
 *
 * Firestore rules সতর্কতা (S5-DONE-তে বিস্তারিত): repo `firestore.rules`-এর
 * `institutions/{id}/{document=**}` wildcard-এ authenticated user-এর
 * create/update allowed — তাই repo rules-এ seatPlans লেখা যায়। কিন্তু
 * LIVE rules-এর পাঠ sandbox থেকে যাচাই করা যায় না, আর আগেই প্রমাণিত
 * live rules repo-র চেয়ে কড়া (attendance cleanup)। লাইভে deny হলে
 * save fail করবে — তখন queue + badge + retry-ই নিরাপত্তা, আর rules
 * publish তাঁর আলাদা সিদ্ধান্তে (এই job-এ publish করা হয়নি)।
 */

import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { CANONICAL_PRIMARY_INSTITUTION_ID } from './dataAdapter';
import { confirmCloudWrite, stripUndefinedRecord } from './cloudConfirm';
import {
  queuePendingPayload,
  readPendingPayloads,
  removePendingPayloadRecords,
  stableStringify,
} from './payloadQueue';
import { rebuildSeatPlanResult } from './seatPlanService';
import type {
  ExamRoom,
  SeatPlanRecord,
  SeatPlanResult,
  SeatPlanStudentInput,
} from '../types/seatPlan';
import type { Exam } from '../types';

/** Payload queue-তে এই field নামে entry থাকে (Diagnostics-এ দেখা যায়)। */
export const SEAT_PLANS_FIELD = 'seatPlans';

/** Confirm ব্যর্থ হলে Manager-এ এই বার্তাই দেখাবে (raw কারণসহ)। */
export const SEAT_PLAN_CLOUD_FAILURE_MESSAGE =
  'সিট প্ল্যান cloud-এ সেভ হয়নি — শুধু এই ডিভাইসে আছে।';

/** Cloud write timeout — অ্যাপের CONFIRM_TIMEOUT_MS (৪০ সেকেন্ড)-এর সমান। */
export const SEAT_PLAN_SAVE_TIMEOUT_MS = 40000;

/** Cache-first: সেভ করা প্ল্যানের local কপি (snapshot আসার আগে দেখাতে)। */
export function seatPlanCacheKey(examId: string): string {
  return `ldsdm_seatplan_${examId}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// ---------------------------------------------------------------------------
// Firestore পথ
// ---------------------------------------------------------------------------

export function seatPlansCollectionRef() {
  return collection(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, SEAT_PLANS_FIELD);
}

export function seatPlanDocRef(examId: string) {
  return doc(seatPlansCollectionRef(), examId);
}

// ---------------------------------------------------------------------------
// Record বানানো / খোলা (pure — Firestore ছোঁয় না)
// ---------------------------------------------------------------------------

/** রুম কনফিগ normalise — খালি নম্বর ছাঁটা, seatsPerBench ডিফল্ট ২। */
function normalizeRecordRooms(rooms: ExamRoom[]): ExamRoom[] {
  return (rooms || []).map((r) => ({
    roomNo: String(r?.roomNo ?? '').trim(),
    benches: r?.benches ?? 0,
    seatsPerBench: r?.seatsPerBench ?? 2,
  }));
}

/**
 * প্রিভিউ থেকে সেভ করার রেকর্ড বানাও।
 * `createdAt` দিলে সেটাই থাকে (আবার সেভে প্রথম সেভের তারিখ হারায় না)।
 */
export function buildSeatPlanRecord(args: {
  exam: Exam;
  rooms: ExamRoom[];
  result: SeatPlanResult;
  classIds: string[];
  updatedBy: string;
  createdAt?: string;
}): SeatPlanRecord {
  const { exam, result } = args;
  const now = new Date().toISOString();
  const assignments = [...(result.assignments || [])].sort((a, b) => {
    if (a.roomNo !== b.roomNo) return a.roomNo < b.roomNo ? -1 : 1;
    if (a.benchNo !== b.benchNo) return a.benchNo - b.benchNo;
    return a.seatNo - b.seatNo;
  });
  return {
    id: exam.id,
    examId: exam.id,
    examName: exam.nameBn || exam.name || '',
    rooms: normalizeRecordRooms(args.rooms),
    assignments: assignments.map((a) => ({
      studentId: a.studentId,
      roomNo: a.roomNo,
      benchNo: a.benchNo,
      seatNo: a.seatNo,
    })),
    unseatedStudentIds: (result.unseated || []).map((u) => u.studentId),
    classIds: [...(args.classIds || [])],
    version: 1,
    createdAt: args.createdAt || now,
    updatedAt: now,
    updatedBy: args.updatedBy || '',
  };
}

/**
 * সেভ করা রেকর্ড থেকে প্রিভিউ (`SeatPlanResult`) ফেরাও।
 *
 * সেভের পর কোনো ছাত্র মুছে গেলে / পরীক্ষা থেকে বাদ গেলে তার assignment
 * চুপচাপ রাখা হয় না — `droppedStudentIds`-এ ফেরে, Manager সেটা amber
 * নোটে দেখায়। বাদ পড়া ছাত্র unseated-এও যায় না — সে আর নেই।
 */
export function seatPlanResultFromRecord(
  record: SeatPlanRecord,
  students: SeatPlanStudentInput[],
  classOrder: string[] = [],
): { result: SeatPlanResult; droppedStudentIds: string[] } {
  const known = new Set((students || []).map((s) => s.studentId));
  const droppedStudentIds = (record.assignments || [])
    .map((a) => a.studentId)
    .filter((id) => !known.has(id));
  const dropped = new Set(droppedStudentIds);
  const assignments = (record.assignments || []).filter((a) => !dropped.has(a.studentId));
  const result = rebuildSeatPlanResult({
    assignments,
    students,
    rooms: record.rooms || [],
    classOrder,
  });
  return { result, droppedStudentIds };
}

/**
 * প্রিভিউ কি সেভ করা রেকর্ডের সাথে হুবহু মিলছে (dirty চেক)?
 * তুলনা: assignment (রুম/বেঞ্চ/সিট) + unseated — ক্রম-নিরপেক্ষ
 * (stableStringify)। রুম কনফিগ (বেঞ্চ/আসন সংখ্যা) `SeatPlanResult`-এ
 * থাকে না — সেটা Manager-এ `rooms` state-এর সাথে আলাদা মেলানো হয়।
 */
export function seatPlanPreviewMatchesRecord(
  result: SeatPlanResult,
  record: SeatPlanRecord,
): boolean {
  const sortAssignments = (list: { studentId: string; roomNo: string; benchNo: number; seatNo: number }[]) =>
    [...list]
      .map((a) => ({ studentId: a.studentId, roomNo: a.roomNo, benchNo: a.benchNo, seatNo: a.seatNo }))
      .sort((x, y) =>
        x.roomNo !== y.roomNo
          ? x.roomNo < y.roomNo
            ? -1
            : 1
          : x.benchNo !== y.benchNo
            ? x.benchNo - y.benchNo
            : x.seatNo - y.seatNo,
      );
  const assignmentsA = sortAssignments(result.assignments || []);
  const assignmentsB = sortAssignments(record.assignments || []);
  const unseatedA = [...(result.unseated || []).map((u) => u.studentId)].sort();
  const unseatedB = [...(record.unseatedStudentIds || [])].sort();
  return (
    stableStringify(assignmentsA) === stableStringify(assignmentsB) &&
    stableStringify(unseatedA) === stableStringify(unseatedB)
  );
}

/** দুটো রুম কনফিগ কি এক (dirty চেকে Manager ব্যবহার করে)? */
export function seatPlanRoomsMatch(roomsA: ExamRoom[], roomsB: ExamRoom[]): boolean {
  return (
    stableStringify(normalizeRecordRooms(roomsA)) ===
    stableStringify(normalizeRecordRooms(roomsB))
  );
}

// ---------------------------------------------------------------------------
// Local cache (Cache-first — snapshot আসার আগে সেভ করা প্ল্যান দেখাতে)
// ---------------------------------------------------------------------------

export function readSeatPlanCache(examId: string): SeatPlanRecord | null {
  try {
    const raw = localStorage.getItem(seatPlanCacheKey(examId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SeatPlanRecord;
    if (!parsed || typeof parsed !== 'object' || parsed.id !== examId) return null;
    if (!Array.isArray(parsed.assignments)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSeatPlanCache(record: SeatPlanRecord): void {
  try {
    localStorage.setItem(seatPlanCacheKey(record.examId), JSON.stringify(record));
  } catch {}
}

export function clearSeatPlanCache(examId: string): void {
  try {
    localStorage.removeItem(seatPlanCacheKey(examId));
  } catch {}
}

// ---------------------------------------------------------------------------
// Cloud write (record-level — একটা doc, setDoc merge)
// ---------------------------------------------------------------------------

/**
 * একটা সেভ করা প্ল্যান cloud-এ লেখো (setDoc merge, ৪০ সেকেন্ড timeout)।
 * setDoc explicit `undefined` নেয় না — stripUndefinedRecord চোক পয়েন্ট।
 */
export async function writeSeatPlanRecordToCloud(record: SeatPlanRecord): Promise<void> {
  if (!record || !record.id) throw new Error('সিট প্ল্যান: examId ছাড়া সেভ করা যাবে না।');
  if (!Array.isArray(record.assignments)) {
    throw new Error('সিট প্ল্যান: assignment ছাড়া সেভ করা যাবে না।');
  }
  const write = setDoc(
    seatPlanDocRef(record.id),
    stripUndefinedRecord(record),
    { merge: true },
  );
  await withTimeout(write, SEAT_PLAN_SAVE_TIMEOUT_MS, 'seat plan cloud save');
}

/** Confirm-সহ সেভ — সফল হলে { success: true }, না হলে বার্তাসহ fail। */
export async function confirmSeatPlanSave(record: SeatPlanRecord) {
  return confirmCloudWrite(
    () => writeSeatPlanRecordToCloud(record),
    SEAT_PLAN_CLOUD_FAILURE_MESSAGE,
    { includeRawError: true },
  );
}

// ---------------------------------------------------------------------------
// Payload queue (অ্যাপের `ldsdm_pending_cloud_payloads` — intent FIRST)
// ---------------------------------------------------------------------------

/** সেভের intent queue-তে লেখো (record id = examId — এক পরীক্ষায় এক entry)। */
export function queueSeatPlanSave(record: SeatPlanRecord) {
  return queuePendingPayload({
    op: 'upsert',
    field: SEAT_PLANS_FIELD,
    records: [record as unknown as Record<string, any>],
  });
}

/** Queue-তে থাকা সব সেভ-না-হওয়া সিট প্ল্যান রেকর্ড। */
export function queuedSeatPlanRecords(): SeatPlanRecord[] {
  const out: SeatPlanRecord[] = [];
  for (const item of readPendingPayloads()) {
    if (item.op !== 'upsert' || item.field !== SEAT_PLANS_FIELD) continue;
    for (const r of item.records || []) {
      if (r && typeof r === 'object' && (r as any).id) {
        out.push(r as unknown as SeatPlanRecord);
      }
    }
  }
  return out;
}

/** এই পরীক্ষার সেভ-না-হওয়া রেকর্ড (থাকলে) — badge + restore-এর ভিত্তি। */
export function queuedSeatPlanRecord(examId: string): SeatPlanRecord | null {
  return queuedSeatPlanRecords().find((r) => r.id === examId) || null;
}

/** Queue থেকে এই পরীক্ষার entry মুছে ফেলো (confirm সফল হলে)। */
export function removeQueuedSeatPlanRecord(examId: string): void {
  removePendingPayloadRecords(SEAT_PLANS_FIELD, [examId]);
}

/**
 * Queue-তে থাকা সব সিট প্ল্যান সেভ আবার চেষ্টা করো (Manager-এর retry
 * বোতাম + খোলার সময়ের নীরব retry)।
 * সফল হলে entry মুছে যায়; ব্যর্থ হলে entry থেকে যায় (আবার চেষ্টা যাবে)।
 */
export async function retryQueuedSeatPlanSaves(): Promise<{
  succeeded: string[];
  failed: { id: string; message?: string }[];
}> {
  const succeeded: string[] = [];
  const failed: { id: string; message?: string }[] = [];
  for (const record of queuedSeatPlanRecords()) {
    const res = await confirmSeatPlanSave(record);
    if (res.success) {
      removeQueuedSeatPlanRecord(record.id);
      succeeded.push(record.id);
    } else {
      failed.push({ id: record.id, message: res.rawMessage || res.message });
    }
  }
  return { succeeded, failed };
}

// ---------------------------------------------------------------------------
// Live feed — একটা doc-এর onSnapshot (পরীক্ষা খুললে subscribe)
// ---------------------------------------------------------------------------

/**
 * এই পরীক্ষার সেভ করা প্ল্যান শোনো — doc থাকলে record, না থাকলে null।
 * `onError` দিলে listener-এর ভুল (যেমন permission-denied) সেখানে যায় —
 * cache-এর প্ল্যান তখনো স্ক্রিনে থাকে (নীরবে মুছে যায় না)।
 */
export function subscribeSeatPlan(
  examId: string,
  onRecord: (record: SeatPlanRecord | null) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    seatPlanDocRef(examId),
    (snap) => {
      if (!snap.exists()) {
        onRecord(null);
        return;
      }
      onRecord(snap.data() as SeatPlanRecord);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}
