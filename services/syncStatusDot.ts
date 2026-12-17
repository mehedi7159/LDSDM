// Sync dot state (Sagor, 17 Dec 2026): green = synced, yellow =
// syncing / still on the saved copy, red = failed or offline.
// Pure so the verify script can run the real logic.
export type SyncDotState = 'green' | 'yellow' | 'red';

export function syncDotState(
  cloudStatus: string,
  dataSource: string,
  cloudHydrated: boolean,
): SyncDotState {
  if (cloudStatus === 'error' || cloudStatus === 'offline') return 'red';
  if (cloudStatus === 'connected' && dataSource === 'live' && cloudHydrated) return 'green';
  return 'yellow';
}
