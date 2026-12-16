/**
 * শিক্ষক মূল্যায়ন (চুক্তিপত্র ২০২৭, Sagor 16 Dec) — মোট ১০০:
 * ভর্তি ২০ + নিয়ম-শৃঙ্খলা ২০ + নিয়মিততা ২০ (হাজিরা থেকে নিজে) +
 * পাঠদানের মান ২৫ + জনপ্রিয়তা ১৫। ধাপ: ৮০+ অতি ভালো, ৫০–৭৯ ভালো,
 * ≤৪৯ দুর্বল। বেতন বৃদ্ধি সাধারণত ১০% (অতি ভালোতে বেশি হতে পারে,
 * দুর্বলে কম/নাও হতে পারে) — চূড়ান্ত শতাংশ অধ্যক্ষ ঠিক করেন।
 *
 * সংরক্ষণ seatPlanStore-এর ধাঁচে: নিজের collection
 * `institutions/inst_madrasah_primary/teacherEvaluations/{year}_{teacherId}`,
 * queue-first intent, cloud confirm, ব্যর্থ হলে amber retry, delete নেই।
 * নিয়মিততা সংরক্ষণ হয় না — স্টাফ হাজিরা থেকে প্রতিবার হিসাব হয়,
 * রেকর্ড না থাকলে নম্বর pending (ভুয়া সংখ্যা নয়)।
 */
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { CANONICAL_PRIMARY_INSTITUTION_ID } from './dataAdapter';
import { confirmCloudWrite, stripUndefinedRecord } from './cloudConfirm';
import {
  queuePendingPayload,
  readPendingPayloads,
  removePendingPayloadRecords,
} from './payloadQueue';

export const TEACHER_EVALUATIONS_FIELD = 'teacherEvaluations';
export const TEACHER_EVALUATION_CLOUD_FAILURE_MESSAGE =
  'মূল্যায়ন cloud-এ সেভ হয়নি — শুধু এই ডিভাইসে আছে।';

export const EVALUATION_PARTS = [
  { key: 'admissionScore', labelBn: 'শিক্ষার্থী ভর্তি', max: 20 },
  { key: 'disciplineScore', labelBn: 'নিয়ম-শৃঙ্খলা', max: 20 },
  { key: 'regularityScore', labelBn: 'নিয়মিততা', max: 20 },
  { key: 'teachingScore', labelBn: 'পাঠদানের মান', max: 25 },
  { key: 'popularityScore', labelBn: 'জনপ্রিয়তা', max: 15 },
] as const;

export interface TeacherEvaluationRecord {
  id: string; // `${academicYear}_${teacherId}`
  academicYear: string;
  teacherId: string;
  admissionScore?: number;
  disciplineScore?: number;
  teachingScore?: number;
  popularityScore?: number;
  comment?: string;
  currentSalary?: number;
  incrementPercent?: number;
  eidBonusPaid?: boolean;
  eidBonusAmount?: number;
  mahfilBonusPaid?: boolean;
  mahfilBonusAmount?: number;
  contractStart?: string;
  contractEnd?: string;
  leaveAllowanceDays?: number;
  updatedAt: string;
  updatedBy: string;
}

export function evaluationRecordId(academicYear: string, teacherId: string): string {
  return `${academicYear}_${teacherId}`;
}

export function capScore(value: number | undefined | null, max: number): number | undefined {
  if (value === undefined || value === null || Number.isNaN(Number(value))) return undefined;
  return Math.min(max, Math.max(0, Math.round(Number(value) * 10) / 10));
}

export type EvaluationBandKey = 'excellent' | 'good' | 'weak';
export function evaluationBand(total: number): { key: EvaluationBandKey; labelBn: string } {
  if (total >= 80) return { key: 'excellent', labelBn: 'অতি ভালো' };
  if (total >= 50) return { key: 'good', labelBn: 'ভালো' };
  return { key: 'weak', labelBn: 'দুর্বল' };
}

export interface RegularityResult {
  score: number | null; // null = হাজিরার রেকর্ড নেই, pending
  present: number;
  late: number;
  absent: number;
  leave: number;
  total: number;
}

/** নিয়মিততা /২০: (উপস্থিত + দেরি) ÷ মোট রেকর্ডকৃত দিন × ২০। */
export function regularityFromAttendance(
  records: { staffId: string; status: string; date?: string }[],
  teacherId: string,
  academicYear?: string,
): RegularityResult {
  const rows = (records || []).filter(
    (r) => r && r.staffId === teacherId && (!academicYear || !r.date || r.date.startsWith(academicYear)),
  );
  const present = rows.filter((r) => r.status === 'PRESENT').length;
  const late = rows.filter((r) => r.status === 'LATE').length;
  const absent = rows.filter((r) => r.status === 'ABSENT').length;
  const leave = rows.filter((r) => r.status === 'LEAVE').length;
  const total = rows.length;
  return {
    score: total === 0 ? null : Math.round(((present + late) / total) * 200) / 10,
    present, late, absent, leave, total,
  };
}

export interface EvaluationTotal {
  total: number;
  complete: boolean;
  pending: string[]; // labelBn of missing parts
}

export function evaluationTotal(
  record: Partial<TeacherEvaluationRecord> | null | undefined,
  regularityScore: number | null,
): EvaluationTotal {
  const values: Record<string, number | undefined> = {
    admissionScore: capScore(record?.admissionScore, 20),
    disciplineScore: capScore(record?.disciplineScore, 20),
    regularityScore: regularityScore === null ? undefined : capScore(regularityScore, 20),
    teachingScore: capScore(record?.teachingScore, 25),
    popularityScore: capScore(record?.popularityScore, 15),
  };
  const pending = EVALUATION_PARTS.filter((p) => values[p.key] === undefined).map((p) => p.labelBn);
  const total = Math.round(
    EVALUATION_PARTS.reduce((sum, p) => sum + (values[p.key] ?? 0), 0) * 10,
  ) / 10;
  return { total, complete: pending.length === 0, pending };
}

/** চুক্তির সাধারণ হার; অতি ভালোতে অধ্যক্ষ বাড়াতে পারেন। */
export function defaultIncrementPercent(total: number): number {
  return total >= 50 ? 10 : 0;
}

export function newSalaryAfterIncrement(currentSalary: number, percent: number): number {
  if (!currentSalary || currentSalary <= 0) return 0;
  return Math.round(currentSalary * (1 + (percent || 0) / 100));
}

// ---------------------------------------------------------------------------
// Store (seatPlanStore ধাঁচ: queue-first, confirm, amber retry, delete নেই)
// ---------------------------------------------------------------------------

const CACHE_KEY = 'ldsdm_teacher_evaluations';

export function teacherEvaluationsCollectionRef() {
  return collection(db, 'institutions', CANONICAL_PRIMARY_INSTITUTION_ID, TEACHER_EVALUATIONS_FIELD);
}

export function readTeacherEvaluationsCache(): TeacherEvaluationRecord[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((r) => r && r.id) : [];
  } catch {
    return [];
  }
}

export function writeTeacherEvaluationsCache(records: TeacherEvaluationRecord[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(records));
  } catch {}
}

/** Cloud + queue + cache মিলিয়ে বর্তমান তালিকা (queue-র নতুনটা জেতে)। */
export function mergeEvaluationRecords(
  cloud: TeacherEvaluationRecord[],
): TeacherEvaluationRecord[] {
  const byId = new Map<string, TeacherEvaluationRecord>();
  for (const r of readTeacherEvaluationsCache()) byId.set(r.id, r);
  for (const r of cloud || []) if (r && r.id) byId.set(r.id, r);
  for (const r of queuedTeacherEvaluationRecords()) byId.set(r.id, r);
  return [...byId.values()];
}

export function subscribeTeacherEvaluations(
  onRecords: (records: TeacherEvaluationRecord[]) => void,
): () => void {
  return onSnapshot(
    teacherEvaluationsCollectionRef(),
    (snap) => {
      const records = snap.docs.map((d) => ({ ...(d.data() as TeacherEvaluationRecord), id: d.id }));
      writeTeacherEvaluationsCache(mergeEvaluationRecords(records));
      onRecords(mergeEvaluationRecords(records));
    },
    () => onRecords(mergeEvaluationRecords([])),
  );
}

async function writeRecordToCloud(record: TeacherEvaluationRecord): Promise<void> {
  const write = setDoc(
    doc(teacherEvaluationsCollectionRef(), record.id),
    stripUndefinedRecord(record),
    { merge: true },
  );
  await Promise.race([
    write,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('teacher evaluation cloud save timed out')), 40000),
    ),
  ]);
}

export function queuedTeacherEvaluationRecords(): TeacherEvaluationRecord[] {
  const out: TeacherEvaluationRecord[] = [];
  for (const item of readPendingPayloads()) {
    if (item.op !== 'upsert' || item.field !== TEACHER_EVALUATIONS_FIELD) continue;
    for (const r of item.records || []) {
      if (r && typeof r === 'object' && (r as any).id) out.push(r as unknown as TeacherEvaluationRecord);
    }
  }
  return out;
}

/** Queue-first সেভ: intent আগে, তারপর cloud confirm। */
export async function saveTeacherEvaluation(
  record: TeacherEvaluationRecord,
): Promise<{ success: boolean; message?: string }> {
  queuePendingPayload({
    op: 'upsert',
    field: TEACHER_EVALUATIONS_FIELD,
    records: [record as unknown as Record<string, any>],
  });
  writeTeacherEvaluationsCache(mergeEvaluationRecords([]));
  const res = await confirmCloudWrite(
    () => writeRecordToCloud(record),
    TEACHER_EVALUATION_CLOUD_FAILURE_MESSAGE,
    { includeRawError: true },
  );
  if (res.success) removePendingPayloadRecords(TEACHER_EVALUATIONS_FIELD, [record.id]);
  return res;
}

export async function retryQueuedTeacherEvaluationSaves(): Promise<{
  succeeded: string[];
  failed: { id: string; message?: string }[];
}> {
  const succeeded: string[] = [];
  const failed: { id: string; message?: string }[] = [];
  for (const record of queuedTeacherEvaluationRecords()) {
    const res = await confirmCloudWrite(
      () => writeRecordToCloud(record),
      TEACHER_EVALUATION_CLOUD_FAILURE_MESSAGE,
      { includeRawError: true },
    );
    if (res.success) {
      removePendingPayloadRecords(TEACHER_EVALUATIONS_FIELD, [record.id]);
      succeeded.push(record.id);
    } else {
      failed.push({ id: record.id, message: res.message });
    }
  }
  return { succeeded, failed };
}
