/**
 * recycleBinView.ts — shared recycle-bin view logic for the desktop
 * panel and the mobile page (17 Dec 2026 upgrade): group filter
 * (ছাত্র/শিক্ষক/বিষয়/পরীক্ষা/অন্যান্য) with counts, search, date sort.
 * Pure — unit-tested in scripts/verify-recycle-bin-upgrade-2026-12-17.ts.
 * Restore/delete themselves stay in AppContext (trash-first, cloud
 * confirm); this file only decides what is shown.
 */
import type { TrashItem } from '../types';

export type TrashGroup = 'all' | 'student' | 'teacher' | 'subject' | 'exam' | 'other';
export type TrashSort = 'newest' | 'oldest' | 'name';

export const TRASH_GROUPS: { id: TrashGroup; label: string }[] = [
  { id: 'all', label: 'সকল' },
  { id: 'student', label: 'শিক্ষার্থী' },
  { id: 'teacher', label: 'শিক্ষক' },
  { id: 'subject', label: 'বিষয়' },
  { id: 'exam', label: 'পরীক্ষা' },
  { id: 'other', label: 'অন্যান্য' },
];

export const TRASH_TYPE_LABELS: Record<string, string> = {
  student: 'শিক্ষার্থী',
  subject: 'বিষয়',
  exam: 'পরীক্ষা',
  class: 'শ্রেণি',
  transaction: 'লেনদেন',
  section: 'শাখা',
  teacher: 'শিক্ষক/কর্মী',
  user: 'অ্যাকাউন্ট',
  notice: 'নোটিশ',
  member_application: 'বাতিল আবেদন',
  calendar_event: 'ক্যালেন্ডার ঘটনা',
};

export function trashGroupOf(item: TrashItem): Exclude<TrashGroup, 'all'> {
  if (item.type === 'student') return 'student';
  // A teacher and its login account are one person in the bin.
  if (item.type === 'teacher' || item.type === 'user') return 'teacher';
  if (item.type === 'subject') return 'subject';
  if (item.type === 'exam') return 'exam';
  return 'other';
}

/** Entries still in the bin (removedAt = already restored/deleted). */
export function visibleTrashItems(trashBin: TrashItem[]): TrashItem[] {
  return (trashBin || []).filter(t => !(t as any).removedAt);
}

export function trashGroupCounts(trashBin: TrashItem[]): Record<TrashGroup, number> {
  const counts: Record<TrashGroup, number> = { all: 0, student: 0, teacher: 0, subject: 0, exam: 0, other: 0 };
  for (const item of visibleTrashItems(trashBin)) {
    counts.all++;
    counts[trashGroupOf(item)]++;
  }
  return counts;
}

export function trashItemName(item: TrashItem): string {
  const d = item.data || {};
  return d.titleBn || d.nameBn || d.name || d.title || d.description || d.email || `আইটেম #${item.id.slice(0, 6)}`;
}

/** Rejected applications are records only — never restored. */
export function isRestorable(item: TrashItem): boolean {
  return item.type !== 'member_application';
}

function searchText(item: TrashItem): string {
  const d = item.data || {};
  return [
    trashItemName(item), d.name, d.nameBn, d.title, d.titleBn, d.description,
    d.studentId, d.employeeCode, d.email, d.classLevel, d.phone, d.mobile,
    TRASH_TYPE_LABELS[item.type], item.deletedBy,
  ].filter(Boolean).join(' ').toLowerCase();
}

export function filterTrashItems(trashBin: TrashItem[], group: TrashGroup, query: string): TrashItem[] {
  const q = (query || '').trim().toLowerCase();
  return visibleTrashItems(trashBin).filter(item =>
    (group === 'all' || trashGroupOf(item) === group) &&
    (!q || searchText(item).includes(q))
  );
}

export function sortTrashItems(items: TrashItem[], sort: TrashSort): TrashItem[] {
  const byDate = (a: TrashItem, b: TrashItem) =>
    String(a.deletedAt || '').localeCompare(String(b.deletedAt || ''));
  const list = items.slice();
  if (sort === 'oldest') list.sort(byDate);
  else if (sort === 'name') list.sort((a, b) => trashItemName(a).localeCompare(trashItemName(b), 'bn'));
  else list.sort((a, b) => byDate(b, a));
  return list;
}
