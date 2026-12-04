import React from 'react';
import { useApp } from '../../context/AppContext';

// ---------------------------------------------------------------------------
// Display gate — cache-first since 4 Dec 2026 (principal's yes, which
// reverses his 1 Nov server-only rule: ONLY server data was visible).
//
// - While the feeds have not hydrated but a saved local copy exists:
//   children render over the saved copy + a slim banner naming the
//   copy's saved date/time. The banner stays until a snapshot lands
//   (dataSource flips to 'live') — and also when every feed settled
//   by error, so no snapshot arrived at all.
// - Once hydrated with server data: children render directly
//   (fragment) so parent layout classes like space-y keep working.
// - No saved copy at all: a plain syncing panel naming the data
//   being loaded. A slow connection keeps the spinner — the
//   unavailable panel appears ONLY when the listener actually errors
//   or the 30 s backstop expires with still no snapshot (3 Nov 2026
//   false-unavailable fix; the old 6 s timer fired while a ~2.5 MB doc
//   was merely still downloading).
// - After a listener error / the 30 s backstop with no snapshot and
//   no saved copy: a server-unavailable panel (retry = full reload,
//   which re-runs the feed).
// - This gates DISPLAY only. It does not change applyRemoteData,
//   auto-sync, login session persistence, or the pending-confirm
//   retry queue. Writes while cached are queue-only (see
//   queueOnlyWhileCached in AppContext).
// ---------------------------------------------------------------------------

export const ServerUnavailablePanel: React.FC<{ dataNameBn?: string; dataNameEn?: string }> = ({ dataNameBn, dataNameEn }) => {
  const { language } = useApp();
  const isBn = language === 'bn';
  const name = isBn ? (dataNameBn || 'সার্ভার তথ্য') : (dataNameEn || 'Server data');
  return (
    <div className="bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-700 rounded-3xl p-6 flex flex-col items-center gap-3 text-center">
      <p className="text-sm font-black text-rose-800 dark:text-rose-200">
        {isBn ? 'সার্ভার ডাটা পাওয়া যাচ্ছে না — ইন্টারনেট চেক করো' : 'Server data unavailable — check your internet connection'}
      </p>
      <p className="text-xs leading-relaxed text-rose-700 dark:text-rose-300">
        {isBn
          ? `${name} দেখানো যাচ্ছে না, কারণ সার্ভার থেকে তথ্য আসেনি। পুরোনো তথ্য দেখানো হচ্ছে না।`
          : `${name} cannot be shown because no data arrived from the server. No old data is shown.`}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-1 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
      >
        {isBn ? 'আবার চেষ্টা করুন' : 'Try again'}
      </button>
    </div>
  );
};

export const ServerDataGate: React.FC<{ dataNameBn: string; dataNameEn: string; children: React.ReactNode }> = ({ dataNameBn, dataNameEn, children }) => {
  const { cloudHydrated, cloudHydrationTimedOut, dataSource, cacheSavedAt, language } = useApp();
  const isBn = language === 'bn';
  // Live data: children directly, no banner. The 'live' test matters:
  // hydrated with no snapshot and no cache (every feed errored on a
  // fresh device) must NOT render empty children — it falls through
  // to the spinner / red panel instead.
  if (cloudHydrated && dataSource === 'live') return <>{children}</>;
  // Saved copy: children over the cached rows + an honest banner
  // naming the copy's saved date/time.
  if (dataSource === 'cache') {
    const savedAt = cacheSavedAt
      ? new Date(cacheSavedAt).toLocaleString(isBn ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '—';
    return (
      <>
        <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-2xl px-4 py-2.5 text-center">
          <p className="text-xs font-bold text-teal-800 dark:text-teal-200">
            {isBn ? `সংরক্ষিত তথ্য দেখানো হচ্ছে — শেষ সিঙ্ক ${savedAt}` : `Showing saved data — last synced ${savedAt}`}
          </p>
        </div>
        {children}
      </>
    );
  }
  if (cloudHydrationTimedOut) return <ServerUnavailablePanel dataNameBn={dataNameBn} dataNameEn={dataNameEn} />;
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 flex flex-col items-center gap-3 text-center">
      <div className="h-8 w-8 rounded-full border-2 border-teal-200 border-t-teal-600 animate-spin" />
      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
        {isBn ? `${dataNameBn} লোড হচ্ছে — সার্ভার থেকে আসছে` : `Loading ${dataNameEn} from server…`}
      </p>
    </div>
  );
};
