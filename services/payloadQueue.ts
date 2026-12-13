/**
 * Phase 1 (sync hardening, 4 Nov 2026) — PAYLOAD queue.
 *
 * Replaces the kind-only queue (`ldsdm_pending_cloud_confirms` in
 * cloudConfirm.ts) for every NEW confirm failure. The kind-only queue was
 * the Sadia mechanism: it stored only the KIND ('staff'), so a retry
 * re-read the CURRENT local list — which the next server snapshot had
 * already overwritten without Sadia — and "succeeded" while her record
 * was permanently lost.
 *
 * A payload-queue entry carries the RECORDS themselves (the delta that
 * failed to land), so a retry sends the STORED payload, never current
 * state, and a snapshot arriving in between cannot wipe it: snapshot
 * application (applyRemoteData) merges queued payloads back over the
 * incoming snapshot for their ids.
 *
 * Queue entries are DELTAS, not full lists, because every writer is
 * union-based: replaying a delta is idempotent and keeps entries small
 * even for big fields like marks.
 *
 * Ops:
 *  - 'upsert': one field + delta records (or a scalar value for
 *    schoolProfile / markEntryEnabled).
 *  - 'delete': one or more field removals (named ids) + trash entries
 *    to append, in the same logical write.
 *  - 'trashOp': trash-bin operations — named trash ids to remove +
 *    records to upsert back into their lists (restore), or neither
 *    (permanent-delete / empty).
 *
 * Storage: localStorage only (no firebase import — this module must
 * stay importable from cloudConfirm without a cycle). The legacy
 * kind-only key is left untouched here; AppContext drains it once
 * (migration) and new failures never write it.
 */

export type PendingPayloadOp = 'upsert' | 'delete' | 'trashOp';

export interface PendingFieldRemoval {
  field: string;
  ids: string[];
}

export interface PendingPayloadItem {
  id: string;
  op: PendingPayloadOp;
  /** Upsert only: the main_store field this delta belongs to. */
  field?: string;
  /** Upsert only: delta records (must carry the field's key). */
  records?: Record<string, any>[];
  /** Upsert only, scalar fields (schoolProfile, markEntryEnabled): the value. */
  scalarValue?: unknown;
  hasScalar?: boolean;
  /** Delete only: named removals, possibly across several fields. */
  removals?: PendingFieldRemoval[];
  /** Delete only: trash entries to append in the same write. */
  trashEntries?: Record<string, any>[];
  /** TrashOp only: trash ids to remove. */
  removeTrashIds?: string[];
  /** TrashOp only: records to upsert back, keyed by field. */
  upserts?: Record<string, Record<string, any>[]>;
  createdAt: string;
  updatedBy?: string;
}

export const PENDING_PAYLOADS_KEY = 'ldsdm_pending_cloud_payloads';

/**
 * The stable key for a record in a field. Every array field in
 * main_store carries `id` EXCEPT remarks (composite studentId+examId)
 * and feeStructures (keyed by classLevel — see cloudConfirm's
 * fee-structure writer; ids there are unreliable duplicates).
 */
export function fieldKeyFn(field: string): (r: Record<string, any>) => string {
  if (field === 'remarks') {
    return (r) => (r && r.studentId && r.examId ? `${r.studentId}__${r.examId}` : '');
  }
  if (field === 'feeStructures') {
    return (r) => (r && r.classLevel ? String(r.classLevel) : '');
  }
  return (r) => (r && r.id ? String(r.id) : '');
}

export function recordKey(field: string, record: Record<string, any>): string {
  return fieldKeyFn(field)(record);
}

function readRaw(): unknown {
  try {
    const raw = localStorage.getItem(PENDING_PAYLOADS_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function readPendingPayloads(): PendingPayloadItem[] {
  const parsed = readRaw();
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (i): i is PendingPayloadItem =>
      !!i && typeof i === 'object' && typeof (i as any).id === 'string' && typeof (i as any).op === 'string'
  );
}

function writePendingPayloads(items: PendingPayloadItem[]): void {
  try {
    localStorage.setItem(PENDING_PAYLOADS_KEY, JSON.stringify(items));
  } catch {}
}

function newEntryId(): string {
  return `pp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function mergeByKey(
  existing: Record<string, any>[],
  incoming: Record<string, any>[],
  keyFn: (r: Record<string, any>) => string
): Record<string, any>[] {
  const map = new Map<string, Record<string, any>>();
  (existing || []).forEach((r) => {
    const k = keyFn(r);
    if (k) map.set(k, r);
  });
  (incoming || []).forEach((r) => {
    const k = keyFn(r);
    if (k) map.set(k, r);
  });
  return Array.from(map.values());
}

/**
 * Queue a payload. Same-field+op upserts merge (so a field never holds
 * two competing deltas); delete/trashOp entries merge by ids. Returns
 * the stored entry.
 */
export function queuePendingPayload(
  item: Omit<PendingPayloadItem, 'id' | 'createdAt'>
): PendingPayloadItem {
  const items = readPendingPayloads();
  if (item.op === 'upsert' && item.field) {
    const existing = items.find((i) => i.op === 'upsert' && i.field === item.field);
    if (existing) {
      if (item.hasScalar) {
        existing.scalarValue = item.scalarValue;
        existing.hasScalar = true;
      } else if (item.records) {
        existing.records = mergeByKey(existing.records || [], item.records, fieldKeyFn(item.field));
      }
      existing.createdAt = new Date().toISOString();
      if (item.updatedBy) existing.updatedBy = item.updatedBy;
      writePendingPayloads(items);
      return existing;
    }
  }
  if (item.op === 'delete' && item.removals) {
    const existing = items.find((i) => i.op === 'delete');
    if (existing) {
      const byField = new Map<string, Set<string>>();
      (existing.removals || []).forEach((r) => byField.set(r.field, new Set(r.ids)));
      (item.removals || []).forEach((r) => {
        const set = byField.get(r.field) || new Set<string>();
        r.ids.forEach((id) => set.add(id));
        byField.set(r.field, set);
      });
      existing.removals = Array.from(byField.entries()).map(([field, set]) => ({
        field,
        ids: Array.from(set),
      }));
      if (item.trashEntries) {
        existing.trashEntries = mergeByKey(existing.trashEntries || [], item.trashEntries, (r) => (r.id ? String(r.id) : ''));
      }
      existing.createdAt = new Date().toISOString();
      writePendingPayloads(items);
      return existing;
    }
  }
  if (item.op === 'trashOp') {
    const existing = items.find((i) => i.op === 'trashOp');
    if (existing) {
      const ids = new Set([...(existing.removeTrashIds || []), ...(item.removeTrashIds || [])]);
      existing.removeTrashIds = Array.from(ids);
      const upserts: Record<string, Record<string, any>[]> = { ...(existing.upserts || {}) };
      for (const [field, recs] of Object.entries(item.upserts || {})) {
        upserts[field] = mergeByKey(upserts[field] || [], recs, fieldKeyFn(field));
      }
      existing.upserts = upserts;
      existing.createdAt = new Date().toISOString();
      writePendingPayloads(items);
      return existing;
    }
  }
  const entry: PendingPayloadItem = {
    ...item,
    id: newEntryId(),
    createdAt: new Date().toISOString(),
  };
  items.unshift(entry);
  writePendingPayloads(items);
  return entry;
}

export function clearPendingPayload(id: string): void {
  writePendingPayloads(readPendingPayloads().filter((i) => i.id !== id));
}

/** Drop queued coverage for one field (used after a confirm).
 *  Upsert items for the field are dropped outright. For multi-field
 *  delete/trashOp items, ONLY that field's part is stripped — the
 *  item survives until every field it covers is confirmed, so a
 *  joint teachers+users delete is never lost by a teachers-only
 *  confirm. */
export function clearPendingPayloadsForField(field: string): void {
  const next: PendingPayloadItem[] = [];
  for (const item of readPendingPayloads()) {
    if (item.op === 'upsert') {
      if (item.field !== field) next.push(item);
      continue;
    }
    if (item.op === 'delete') {
      const removals = (item.removals || []).filter((r) => r.field !== field);
      const trashLeft = field === 'trashBin' ? [] : item.trashEntries || [];
      if (removals.length > 0 || trashLeft.length > 0) {
        next.push({ ...item, removals, trashEntries: trashLeft });
      }
      continue;
    }
    if (item.op === 'trashOp') {
      if (field === 'trashBin') {
        const upserts = { ...(item.upserts || {}) };
        if (Object.keys(upserts).length > 0) next.push({ ...item, removeTrashIds: [], upserts });
      } else {
        const upserts = { ...(item.upserts || {}) };
        delete upserts[field];
        const removeLeft = item.removeTrashIds || [];
        if (Object.keys(upserts).length > 0 || removeLeft.length > 0) {
          next.push({ ...item, upserts });
        }
      }
      continue;
    }
    next.push(item);
  }
  writePendingPayloads(next);
}

/**
 * Drop only the queued upsert records a confirm actually covered
 * (edit reload-race, 26 Nov 2026): the field-wide wipe above drops
 * the whole field's queue when ANY confirm for that field succeeds —
 * so an ADD confirm finishing after an EDIT queued a newer value
 * wiped the edit, and a reload then lost it for good. A queued
 * record is dropped ONLY when the confirmed list holds the same key
 * with identical content; a newer value under the same key stays
 * queued for the retry. Delete/trashOp items are never touched.
 * Do NOT shortcut via pruneQueueAgainstRemoteData: it can prune a
 * delete item too, and the deleted record would resurrect.
 */
export function clearConfirmedUpsertRecords(field: string, confirmedList: any[]): void {
  const keyFn = fieldKeyFn(field);
  const byKey = new Map<string, any>();
  (confirmedList || []).forEach((r) => {
    const k = keyFn(r);
    if (k) byKey.set(k, r);
  });
  const items = readPendingPayloads();
  let changed = false;
  const next: PendingPayloadItem[] = [];
  for (const item of items) {
    if (item.op !== 'upsert' || item.field !== field) {
      next.push(item);
      continue;
    }
    const remaining = (item.records || []).filter((r) => {
      const k = keyFn(r);
      const confirmed = k ? byKey.get(k) : undefined;
      // Key alone never resolves an edit: the cloud holds the OLD
      // version under the same key, so only an exact content match
      // may drop the queued record.
      return !(confirmed && stableStringify(confirmed) === stableStringify(r));
    });
    if (remaining.length > 0 || item.hasScalar) {
      if (remaining.length !== (item.records || []).length) changed = true;
      next.push(remaining.length === (item.records || []).length ? item : { ...item, records: remaining });
    } else {
      changed = true;
    }
  }
  if (changed) writePendingPayloads(next);
}

/**
 * Delete tombstones (student-delete resurrection, 28 Nov 2026): ids
 * a delete writer has removed, kept in memory for the session. A
 * stale student upsert — an in-flight full-list write, a failure
 * re-queue, or a snapshot merge — must never re-create a record a
 * newer delete removed. The trash bin is the durable truth; this
 * set is its live mirror for writers that cannot read AppContext
 * state. Set by the delete writer, cleared by a restore write and
 * by a delete that failed and restored the record visibly.
 */
const deletedRecordKeysByField = new Map<string, Map<string, number>>();

export function markRecordsDeleted(field: string, keys: string[]): void {
  if (!field) return;
  let byKey = deletedRecordKeysByField.get(field);
  if (!byKey) {
    byKey = new Map();
    deletedRecordKeysByField.set(field, byKey);
  }
  const now = Date.now();
  for (const k of keys || []) if (k) byKey.set(String(k), now);
}

export function unmarkRecordsDeleted(field: string, keys: string[]): void {
  const byKey = deletedRecordKeysByField.get(field);
  if (!byKey) return;
  for (const k of keys || []) byKey.delete(String(k));
  if (byKey.size === 0) deletedRecordKeysByField.delete(field);
}

export function isRecordDeleted(field: string, key: string): boolean {
  return !!key && !!deletedRecordKeysByField.get(field)?.has(String(key));
}

/** Copy of the tombstoned keys for a field, with the time each was marked. */
export function deletedRecordKeys(field: string): Map<string, number> {
  return new Map(deletedRecordKeysByField.get(field) || []);
}

/**
 * RC (13 Nov 2026 live audit): a queued restore is tombstone-blind.
 * A trashOp entry carries records to upsert back; nothing ever voided
 * them when the same record was trashed again or permanently deleted
 * — so the next retry/snapshot replayed the restore and the record
 * resurrected with the trash entry gone. Strip the upsert records
 * whose key is in `keys`; returns null when the entry has nothing
 * left to do (no removals, no upserts).
 */
export function stripTrashOpUpsertsForKeys(
  item: PendingPayloadItem,
  keys: Set<string>
): PendingPayloadItem | null {
  if (item.op !== 'trashOp' || !item.upserts) return item;
  let removed = 0;
  const upserts: Record<string, Record<string, any>[]> = {};
  for (const [field, recs] of Object.entries(item.upserts)) {
    const keyFn = fieldKeyFn(field);
    const kept = (recs || []).filter((r) => {
      const drop = keys.has(keyFn(r));
      if (drop) removed++;
      return !drop;
    });
    if (kept.length > 0) upserts[field] = kept;
  }
  if (removed === 0) return item;
  const removeLeft = item.removeTrashIds || [];
  if (Object.keys(upserts).length === 0 && removeLeft.length === 0) return null;
  return { ...item, upserts };
}

/**
 * Cancel queued restore upserts for the named record keys, in the
 * stored queue. A permanent delete (or a re-trash) is the user's
 * "this record must never come back" — the queued restore for the
 * same record must die with it, not replay on the next retry.
 * Returns true when the queue changed.
 */
export function voidQueuedRestoreUpsertsForKeys(keys: string[]): boolean {
  const keySet = new Set((keys || []).filter(Boolean).map(String));
  if (keySet.size === 0) return false;
  const items = readPendingPayloads();
  let changed = false;
  const next: PendingPayloadItem[] = [];
  for (const item of items) {
    if (item.op !== 'trashOp') {
      next.push(item);
      continue;
    }
    const stripped = stripTrashOpUpsertsForKeys(item, keySet);
    if (stripped === null) {
      changed = true;
      continue;
    }
    if (stripped !== item) changed = true;
    next.push(stripped);
  }
  if (changed) writePendingPayloads(next);
  return changed;
}

/**
 * After a successful write covering these keys, drop them from the
 * queued deltas for the field; entries left empty are removed.
 */
export function removePendingPayloadRecords(field: string, keys: string[]): void {
  const keySet = new Set(keys);
  const keyFn = fieldKeyFn(field);
  const items = readPendingPayloads();
  const next: PendingPayloadItem[] = [];
  for (const item of items) {
    if (item.op === 'upsert' && item.field === field && item.records) {
      const remaining = item.records.filter((r) => !keySet.has(keyFn(r)));
      if (remaining.length > 0 || item.hasScalar) {
        next.push({ ...item, records: remaining });
      }
      continue;
    }
    next.push(item);
  }
  writePendingPayloads(next);
}

/**
 * Drop queued DELETE payloads covering these ids for one field.
 * Used when a delete is undone locally (its cloud confirm failed and
 * the record was restored): without this, the next snapshot's
 * preserveQueuedPayloads would hide the restored record again, and
 * the queue retry would delete a record the user was told is back.
 * Other payloads (upserts, other fields, other ids) are untouched.
 */
export function removePendingDeletePayload(field: string, ids: string[]): void {
  const idSet = new Set(ids);
  const items = readPendingPayloads();
  const next: PendingPayloadItem[] = [];
  for (const item of items) {
    if (item.op === 'delete' && item.removals) {
      const remainingRemovals = item.removals
        .map((r) => (r.field === field ? { ...r, ids: r.ids.filter((id) => !idSet.has(id)) } : r))
        .filter((r) => r.ids.length > 0);
      if (remainingRemovals.length > 0) {
        next.push({ ...item, removals: remainingRemovals });
      }
      continue;
    }
    next.push(item);
  }
  writePendingPayloads(next);
}

/** All keys the queue currently covers for one field (badging + diff-skip). */
export function queuedKeysForField(field: string, items?: PendingPayloadItem[]): Set<string> {
  const list = items || readPendingPayloads();
  const out = new Set<string>();
  const keyFn = fieldKeyFn(field);
  for (const item of list) {
    if (item.op === 'upsert' && item.field === field) {
      (item.records || []).forEach((r) => {
        const k = keyFn(r);
        if (k) out.add(k);
      });
      if (item.hasScalar) out.add('__scalar__');
    } else if (item.op === 'delete') {
      (item.removals || []).forEach((r) => {
        if (r.field === field) r.ids.forEach((id) => out.add(id));
      });
      if (field === 'trashBin') {
        (item.trashEntries || []).forEach((t) => {
          if (t.id) out.add(String(t.id));
        });
      }
    } else if (item.op === 'trashOp') {
      if (field === 'trashBin') {
        (item.removeTrashIds || []).forEach((id) => out.add(id));
      } else if (item.upserts && item.upserts[field]) {
        item.upserts[field].forEach((r) => {
          const k = keyFn(r);
          if (k) out.add(k);
        });
      }
    }
  }
  return out;
}

export function hasQueuedUpsertForField(field: string, items?: PendingPayloadItem[]): boolean {
  const list = items || readPendingPayloads();
  return list.some((i) => i.op === 'upsert' && i.field === field);
}

/**
 * Apply every queued item touching `field` over a snapshot list, and
 * return the merged list. Used by applyRemoteData so a server snapshot
 * can never wipe an unconfirmed record (the Sadia fix, snapshot side).
 * Upserts win on key conflict; deletes re-filter their ids; trash
 * entries are re-appended if the snapshot dropped them.
 */
export function mergeQueuedIntoList<T extends Record<string, any>>(
  list: T[],
  field: string,
  items?: PendingPayloadItem[]
): T[] {
  const queue = items || readPendingPayloads();
  const keyFn = fieldKeyFn(field) as (r: any) => string;
  let out: T[] = Array.isArray(list) ? [...list] : [];
  // Delete-resurrection (28 Nov 2026): the queue is newest-first,
  // so a queued delete is NEWER than the upsert it must beat — but
  // this loop used to apply the older upsert after the delete and
  // the stale record won (first delete resurrects, second works).
  // The FIRST (newest) item to touch a key now decides it; older
  // items must not revive or overwrite it. Tombstones (the delete
  // writer already ran) decide the same way.
  const tombstoned = deletedRecordKeys(field);
  const decided = new Set<string>();
  const mergeRecords = (records: Record<string, any>[]) => {
    const map = new Map<string, T>();
    out.forEach((r) => {
      const k = keyFn(r);
      if (k) map.set(k, r);
    });
    (records || []).forEach((r) => {
      const k = keyFn(r);
      // Records without a key cannot be merged safely — they stay
      // out (the writer's id assertion rejects them loudly at write).
      if (!k || decided.has(k) || tombstoned.has(k)) return;
      map.set(k, r as T);
      decided.add(k);
    });
    out = Array.from(map.values());
  };
  for (const item of queue) {
    if (item.op === 'upsert' && item.field === field && item.records) {
      mergeRecords(item.records);
    } else if (item.op === 'delete') {
      (item.removals || []).forEach((removal) => {
        if (removal.field !== field) return;
        const ids = new Set((removal.ids || []).filter((id) => !decided.has(id)));
        out = out.filter((r) => !ids.has(keyFn(r)));
        ids.forEach((id) => decided.add(id));
      });
      if (field === 'trashBin' && item.trashEntries) {
        const map = new Map<string, T>();
        out.forEach((r) => {
          if ((r as any).id) map.set(String((r as any).id), r);
        });
        item.trashEntries.forEach((t) => {
          if (t.id) map.set(String(t.id), t as T);
        });
        out = Array.from(map.values());
      }
    } else if (item.op === 'trashOp') {
      if (field === 'trashBin') {
        const ids = new Set(item.removeTrashIds || []);
        out = out.filter((r) => !(r as any).id || !ids.has(String((r as any).id)));
      } else if (item.upserts && item.upserts[field]) {
        // A restore created AFTER the delete writer marked the key
        // supersedes the delete; an older restore is stale and
        // stays blocked by the tombstone. shortcut: createdAt is
        // the item's last merge time, so this is a best-effort
        // guard — the retry-time restore voiding is the backstop.
        const createdMs = Date.parse(item.createdAt || '');
        for (const r of item.upserts[field] || []) {
          const k = keyFn(r);
          const markedAt = k ? tombstoned.get(k) : undefined;
          if (k && markedAt !== undefined && createdMs > markedAt) tombstoned.delete(k);
        }
        mergeRecords(item.upserts[field]);
      }
    }
  }
  return out;
}

/**
 * Key-order-insensitive JSON compare (same shape as AppContext's
 * stableStringify, local to this module so the queue never depends
 * on React state). Plain JSON.stringify is key-order sensitive and
 * must never decide whether two records are equal.
 */
export function stableStringify(value: unknown): string {
  // JSON-consistent (30 Nov 2026, teacher badge): undefined-valued
  // object keys are SKIPPED (JSON.stringify drops them) and undefined
  // array elements render as null. The queue is stored in localStorage
  // (JSON), so a queued record has no undefined keys — comparing it
  // against an in-memory record that still carries them must treat
  // the two as equal, or the content-aware clear never drops the
  // queued record and the amber badge never clears on its own.
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) as string;
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

/** True when the remote timestamp is strictly newer than the queued
 * one. Missing or unparsable timestamps never count as newer — only
 * content equality may prune then. */
function isNewerTimestamp(remoteTs: unknown, queuedTs: unknown): boolean {
  if (remoteTs == null || queuedTs == null) return false;
  if (typeof remoteTs === 'number' && typeof queuedTs === 'number') return remoteTs > queuedTs;
  if (typeof remoteTs === 'string' && typeof queuedTs === 'string') return remoteTs > queuedTs;
  const r = Date.parse(String(remoteTs));
  const q = Date.parse(String(queuedTs));
  return Number.isFinite(r) && Number.isFinite(q) && r > q;
}

/**
 * Prune pending queue entries that have already arrived in cloud data.
 * A queued upsert is resolved ONLY when its content already landed in
 * cloud, the cloud holds a NEWER version of it, or it is in trashBin
 * (deleted). Key presence alone never resolves it: an edit's key is
 * already in the cloud as the OLD version, so pruning on key alone
 * silently discards the edit and the list reverts (Bug 1).
 */
export function pruneQueueAgainstRemoteData(data: Record<string, any>): boolean {
  if (!data || typeof data !== 'object') return false;
  const items = readPendingPayloads();
  if (items.length === 0) return false;
  let changed = false;
  const next: PendingPayloadItem[] = [];

  // Trashed IDs present in remote trashBin
  const remoteTrashBin = Array.isArray(data.trashBin) ? data.trashBin : [];
  const trashedIds = new Set<string>();
  remoteTrashBin.forEach((t: any) => {
    if (t?.data?.id) trashedIds.add(String(t.data.id));
    if (t?.id) trashedIds.add(String(t.id));
  });

  for (const item of items) {
    if (item.op === 'upsert' && item.field && data[item.field]) {
      const remoteList = Array.isArray(data[item.field]) ? data[item.field] : [];
      const keyFn = fieldKeyFn(item.field);
      const remoteByKey = new Map<string, any>();
      remoteList.forEach((r: any) => {
        const k = keyFn(r);
        if (k) remoteByKey.set(k, r);
      });

      if (item.hasScalar) {
        if (stableStringify(data[item.field]) === stableStringify(item.scalarValue)) {
          changed = true;
          continue; // completely landed
        }
      } else if (item.records) {
        // A record is resolved if its content landed in cloud, the
        // cloud holds a newer version, or it is in trashBin (deleted).
        const remaining = item.records.filter((r) => {
          const k = keyFn(r);
          if (!k) return false;
          if (trashedIds.has(k)) {
            changed = true;
            return false;
          }
          const remote = remoteByKey.get(k);
          if (!remote) return true;
          if (stableStringify(remote) === stableStringify(r)) {
            changed = true;
            return false;
          }
          if (isNewerTimestamp((remote as any).updatedAt, (r as any).updatedAt)) {
            changed = true;
            return false;
          }
          return true;
        });

        if (remaining.length !== item.records.length) {
          changed = true;
          if (remaining.length > 0) {
            next.push({ ...item, records: remaining });
            continue;
          } else {
            continue; // all records in this payload landed or were trashed
          }
        }
      }
    } else if (item.op === 'delete' && item.removals) {
      // Check if removals have already taken effect in remote data.
      // A removal is confirmed ONLY when its field IS present in the
      // snapshot and none of its ids are still there. An absent field
      // is no evidence: every single-field feed snapshot (e.g. the
      // trash feed's {trashBin: ...}) would otherwise drop the queued
      // delete as "confirmed" before the boot retry replays it
      // (4 Dec 2026: teacher trash lost on mid-sync reload — the
      // upsert branch keeps the item when its field is absent, so
      // edit held and trash did not).
      let allRemovalsConfirmed = true;
      for (const removal of item.removals) {
        if (!data[removal.field] || !Array.isArray(data[removal.field])) {
          allRemovalsConfirmed = false;
          break;
        }
        const keyFn = fieldKeyFn(removal.field);
        const presentIds = new Set(data[removal.field].map((r: any) => keyFn(r)));
        const stillPresent = removal.ids.some((id) => presentIds.has(id));
        if (stillPresent) {
          allRemovalsConfirmed = false;
          break;
        }
      }
      if (allRemovalsConfirmed) {
        changed = true;
        continue;
      }
    } else if (item.op === 'trashOp') {
      // RC: trashOp entries were never pruned at all — a failed
      // restore's upserts survived forever and replayed on every
      // retry/snapshot. Void the upserts for records that sit in the
      // remote trashBin (trashed again after the restore was queued);
      // drop the entry when nothing is left to do.
      // 13 Dec 2026: the record's OWN bin entry (the one this restore
      // removes, plus stacked twins) must not strip its upsert — the
      // orphan trash doc is always in the remote bin for a principal
      // restore, so the queued restore was pruned into uselessness.
      const ownIds = new Set((item.removeTrashIds || []).map(String));
      const ownKeys = new Set<string>();
      remoteTrashBin.forEach((t: any) => {
        if (t && ownIds.has(String(t.id)) && t.data?.id != null) ownKeys.add(`${t.type}:${String(t.data.id)}`);
      });
      const effectiveTrashed = new Set<string>();
      remoteTrashBin.forEach((t: any) => {
        if (!t || t.removedAt) return;
        if (ownIds.has(String(t.id))) return;
        if (t.data?.id != null && ownKeys.has(`${t.type}:${String(t.data.id)}`)) return;
        if (t.data?.id) effectiveTrashed.add(String(t.data.id));
        if (t.id) effectiveTrashed.add(String(t.id));
      });
      const stripped = stripTrashOpUpsertsForKeys(item, effectiveTrashed);
      if (stripped === null) {
        changed = true;
        continue;
      }
      if (stripped !== item) {
        changed = true;
        next.push(stripped);
        continue;
      }
    }
    next.push(item);
  }

  if (changed) {
    writePendingPayloads(next);
  }
  return changed;
}
