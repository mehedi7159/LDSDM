import React from 'react';
import type { SortState } from '../../services/sortableList';

// Tappable table header for rank/roll lists (Sagor, 31 Dec 2026):
// tap to sort small-to-big, tap again for big-to-small. The arrow
// shows the active direction; the whole header is the tap target
// so it works on a phone without breaking the header layout.
interface SortableHeaderProps<K extends string> {
  label: string;
  sortKey: K;
  sort: SortState<K> | null;
  onSort: (key: K) => void;
  className?: string;
  align?: 'center' | 'left' | 'right';
  isBn?: boolean;
}

export function SortableHeader<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className = '',
  align = 'center',
  isBn = true,
}: SortableHeaderProps<K>) {
  const active = sort?.key === sortKey;
  const justify =
    align === 'left' ? 'justify-start' : align === 'right' ? 'justify-end' : 'justify-center';
  return (
    <th
      className={className}
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        aria-label={
          isBn
            ? `${label} অনুযায়ী সাজান`
            : `Sort by ${label}`
        }
        className={`inline-flex w-full items-center gap-0.5 whitespace-nowrap ${justify} cursor-pointer select-none hover:text-[var(--color-brand)] focus-visible:outline-2 focus-visible:outline-[var(--color-brand)]`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className={active ? 'text-[var(--color-brand)]' : 'opacity-40'}>
          {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );
}
