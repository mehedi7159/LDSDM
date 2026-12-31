// Display-only sorting for rank/roll lists (Sagor, 31 Dec 2026):
// tapping a header toggles small-to-big / big-to-small. Sorting
// never touches the underlying data, selection or any calculation —
// it only orders the rows already on screen.

export type SortDirection = 'asc' | 'desc';
export interface SortState<K extends string = string> {
  key: K;
  dir: SortDirection;
}

/** Next sort state after tapping a header: same header flips
 *  direction, a different header starts ascending. */
export function nextSort<K extends string>(
  current: SortState<K> | null,
  key: K
): SortState<K> {
  if (current && current.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key, dir: 'asc' };
}

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** A rank/roll as a number. Bangla digits and leading zeros count;
 *  blank or non-numeric values return null (never zero). */
export function parseSortNumber(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const latin = value
    .trim()
    .replace(/[০-৯]/g, d => String(BANGLA_DIGITS.indexOf(d)));
  if (!latin) return null;
  const num = Number(latin);
  return Number.isFinite(num) ? num : null;
}

/** Sorted copy of rows by a numeric value. Rows with no number
 *  (blank roll, no rank) stay last in BOTH directions, and equal
 *  values keep their original order. The input is not mutated. */
export function sortRowsByNumber<T>(
  rows: readonly T[],
  getValue: (row: T) => number | string | null | undefined,
  dir: SortDirection
): T[] {
  return rows
    .map((row, index) => ({ row, index, value: parseSortNumber(getValue(row)) }))
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      const diff = dir === 'asc' ? a.value - b.value : b.value - a.value;
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map(entry => entry.row);
}
