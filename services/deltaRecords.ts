// Instant save (16 Dec 2026): a save writes only the records that
// changed since the last cloud-confirmed baseline, in writeBatch
// commits of 500 — never the whole history one setDoc at a time
// (attendance history made every save take 10-20s on the phone).

export const FIRESTORE_BATCH_LIMIT = 500;

/** How many batch commits `count` record writes need. */
export function batchCommitCount(count: number): number {
  return count <= 0 ? 0 : Math.ceil(count / FIRESTORE_BATCH_LIMIT);
}

/** Key-order/undefined-insensitive compare, so a record equals its own JSON round-trip. */
export function stableStringify(value: any): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/** Records in `current` that are new or changed vs `confirmed`. */
export function diffChangedRecords(
  confirmed: any[] | undefined,
  current: any[],
  keyFn: (r: any) => string,
  trashedIds?: Set<string>,
): any[] {
  // Fast path (23 Dec 2026, phone yellow-dot): snapshot-applied
  // state and the confirmed baseline share record objects, and a
  // local edit replaces only the edited records — identical
  // reference means identical record, so skip the recursive
  // stableStringify that made every auto-sync diff stringify
  // thousands of unchanged marks/attendance records on the phone.
  if (confirmed === current) return [];
  const byKey = new Map<string, any>();
  (confirmed || []).forEach((r) => {
    const k = r ? keyFn(r) : '';
    if (k) byKey.set(k, r);
  });
  return (current || []).filter((r) => {
    const k = r ? keyFn(r) : '';
    if (!k) return false; // key-less records can never be confirmed; the writer rejects them loudly
    if (trashedIds?.has(k)) return false; // anti-resurrection: trash never diffs back to cloud
    const prev = byKey.get(k);
    if (!prev) return true;
    if (prev === r) return false;
    return stableStringify(prev) !== stableStringify(r);
  });
}
