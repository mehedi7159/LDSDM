// Sync dot state (Sagor, 17 Dec 2026): green = synced, yellow =
// syncing / still on the saved copy, red = failed or offline.
// 23 Dec night (phone yellow 30s-1min after save): the dot reads
// the pending queue — anything still queued is always yellow
// (never false green), error/offline red.
// 23 Dec night again (phone yellow 30s+ after opening, popover
// showing a last-sync time): green no longer waits for all 14
// feed groups to settle. That stamp is written by any single
// snapshot applying, even from the persistent cache, so it never
// proved hydration — and on a phone the last feed can lag far
// behind the saved copy already on screen. Boot green = saved
// copy showing + proven server contact + queue empty, while the
// feeds keep reconciling behind it (the popover says so and
// names the groups still settling). No saved copy (fresh phone)
// stays yellow until hydrated. The write gate is separate and
// unchanged: cloud writes still wait for full hydration.
// Pure so the verify script can run the real logic.
export type SyncDotState = 'green' | 'yellow' | 'red';

export interface SyncDotBoot {
  hasCache: boolean;
  serverContact: boolean;
}

export function syncDotState(
  cloudStatus: string,
  dataSource: string,
  cloudHydrated: boolean,
  pendingCount: number = 0,
  boot?: SyncDotBoot,
): SyncDotState {
  if (cloudStatus === 'error' || cloudStatus === 'offline') return 'red';
  if (pendingCount > 0) return 'yellow';
  if (cloudHydrated && dataSource === 'live') return 'green';
  if (boot?.hasCache && boot.serverContact) return 'green';
  return 'yellow';
}

// The 14 feed groups hydration waits on (AppContext
// allCollectionsSettled). One list, so the dot popover can name
// exactly which groups have not settled yet instead of leaving
// a yellow light unexplained.
export const SYNC_FEED_GROUPS = [
  { key: 'schedule', bn: 'রুটিন/সিলেবাস/ক্যালেন্ডার', en: 'Routine/syllabus/calendar' },
  { key: 'academic', bn: 'বিষয়/পরীক্ষা', en: 'Subjects/exams' },
  { key: 'students', bn: 'শিক্ষার্থী', en: 'Students' },
  { key: 'classes', bn: 'শ্রেণি', en: 'Classes' },
  { key: 'fees', bn: 'ফি', en: 'Fees' },
  { key: 'remarks', bn: 'মন্তব্য', en: 'Remarks' },
  { key: 'promotionHistory', bn: 'প্রমোশন ইতিহাস', en: 'Promotion history' },
  { key: 'leaves', bn: 'ছুটি', en: 'Leaves' },
  { key: 'transactions', bn: 'লেনদেন', en: 'Transactions' },
  { key: 'marks', bn: 'নম্বর', en: 'Marks' },
  { key: 'trash', bn: 'রিসাইকেল বিন', en: 'Recycle bin' },
  { key: 'settings', bn: 'সেটিংস', en: 'Settings' },
  { key: 'attendance', bn: 'হাজিরা', en: 'Attendance' },
  { key: 'staff', bn: 'শিক্ষক/ব্যবহারকারী', en: 'Teachers/users' },
] as const;

export type SyncFeedKey = (typeof SYNC_FEED_GROUPS)[number]['key'];

export function unsettledFeedKeys(settled: Partial<Record<SyncFeedKey, boolean>>): SyncFeedKey[] {
  return SYNC_FEED_GROUPS.filter(g => !settled[g.key]).map(g => g.key);
}
