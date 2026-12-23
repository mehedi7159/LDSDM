import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { syncDotState, SYNC_FEED_GROUPS } from '../../services/syncStatusDot';

// Small topbar sync light (Sagor, 17 Dec 2026) — replaces the big
// saved-data banner. Green synced, yellow syncing, red failed.
// Tap shows the honest detail: state + last sync time.
export const SyncStatusDot: React.FC = () => {
  const { cloudStatus, dataSource, cloudHydrated, cacheSavedAt, pendingSyncCount, serverContact, unsettledFeeds, language } = useApp();
  const isBn = language === 'bn';
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  // Boot green (23 Dec 2026): saved copy on screen + server has
  // answered + queue empty — feeds keep reconciling behind it.
  const hasCache = dataSource !== 'empty';
  const state = syncDotState(cloudStatus, dataSource, cloudHydrated, pendingSyncCount, { hasCache, serverContact });
  const reconciling = !cloudHydrated && unsettledFeeds.length > 0;
  const unsettledNames = SYNC_FEED_GROUPS
    .filter(g => unsettledFeeds.includes(g.key))
    .map(g => (isBn ? g.bn : g.en))
    .join(', ');
  const label = state === 'green'
    ? (isBn ? 'সিঙ্ক হয়েছে' : 'Synced')
    : state === 'yellow'
      ? (isBn ? 'সিঙ্ক হচ্ছে…' : 'Syncing…')
      : (isBn ? 'সিঙ্ক হয়নি' : 'Not synced');
  const dotCls = state === 'green'
    ? 'bg-emerald-500'
    : state === 'yellow'
      ? 'bg-amber-400 animate-pulse'
      : 'bg-rose-500';
  const savedAt = cacheSavedAt
    ? new Date(cacheSavedAt).toLocaleString(isBn ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className="w-9 h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
      >
        <span className={`w-2.5 h-2.5 rounded-full ring-4 ${state === 'green' ? 'ring-emerald-500/15' : state === 'yellow' ? 'ring-amber-400/20' : 'ring-rose-500/15'} ${dotCls}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-60 max-w-[80vw] rounded-2xl p-3.5 shadow-xl z-50 bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] text-left">
          <p className="flex items-center gap-2 text-[13px] font-black text-[#14201d] dark:text-slate-100">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotCls}`} />
            {label}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
            {savedAt
              ? (isBn ? `শেষ সিঙ্ক ${savedAt}` : `Last synced ${savedAt}`)
              : (isBn ? 'শেষ সিঙ্কের তথ্য নেই' : 'No last-sync time yet')}
          </p>
          {pendingSyncCount > 0 && (
            <p className="mt-1 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
              {isBn ? `${pendingSyncCount}টি তথ্য cloud-এ যাওয়া বাকি — গেলেই বাতি সবুজ হবে।` : `${pendingSyncCount} item(s) still to reach the cloud — the light turns green once they land.`}
            </p>
          )}
          {dataSource === 'cache' && state === 'green' && (
            <p className="mt-1 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
              {isBn ? 'সংযোগ আছে। সংরক্ষিত তথ্য দেখানো হচ্ছে, পেছনে সার্ভারের তথ্য মিলিয়ে নেওয়া চলছে।' : 'Connected. Showing saved data while the server copy reconciles behind it.'}
            </p>
          )}
          {dataSource === 'cache' && state !== 'green' && (
            <p className="mt-1 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
              {isBn ? 'এখন সংরক্ষিত তথ্য দেখানো হচ্ছে, সার্ভারের তথ্য এলেই বদলে যাবে।' : 'Showing saved data until the server copy arrives.'}
            </p>
          )}
          {reconciling && (
            <p className="mt-1 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
              {isBn ? `মিলিয়ে নেওয়া বাকি: ${unsettledNames}` : `Still reconciling: ${unsettledNames}`}
            </p>
          )}
          {state === 'red' && (
            <p className="mt-1 text-xs leading-relaxed text-[#5b6478] dark:text-slate-400">
              {isBn ? 'ইন্টারনেট চেক করুন। তথ্য ডিভাইসে নিরাপদ আছে।' : 'Check your internet. Data is safe on this device.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
