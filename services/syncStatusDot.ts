// Sync dot state (Sagor, 17 Dec 2026): green = synced, yellow =
// syncing / still on the saved copy, red = failed or offline.
// 23 Dec night (phone yellow 30s-1min after save): the dot now
// reads the pending queue. Green = feeds hydrated + live data +
// queue empty + no error/offline — the background auto-sync merely
// reconciling ('syncing') no longer holds it yellow after the save
// itself is confirmed. Anything still queued is always yellow
// (never false green); initial load (not hydrated / cache) yellow.
// Pure so the verify script can run the real logic.
export type SyncDotState = 'green' | 'yellow' | 'red';

export function syncDotState(
  cloudStatus: string,
  dataSource: string,
  cloudHydrated: boolean,
  pendingCount: number = 0,
): SyncDotState {
  if (cloudStatus === 'error' || cloudStatus === 'offline') return 'red';
  if (pendingCount > 0) return 'yellow';
  if (cloudHydrated && dataSource === 'live') return 'green';
  return 'yellow';
}
