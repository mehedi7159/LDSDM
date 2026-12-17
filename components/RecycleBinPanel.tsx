import React, { useMemo, useState } from 'react';
import { Trash2, RotateCcw, X, CheckCircle2, Search, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { SegmentedControl } from './ui/SegmentedControl';
import {
  TRASH_GROUPS, TRASH_TYPE_LABELS, filterTrashItems, isRestorable, sortTrashItems,
  trashGroupCounts, trashItemName, visibleTrashItems,
  type TrashGroup, type TrashSort,
} from '../services/recycleBinView';
import { toBengali } from '../services/utils';

// Shared Recycle Bin UI — the same panel powers both entries:
//  - the dedicated Recycle Bin page (menu tab 'recycle_bin'), and
//  - the "রিসাইকেল বিন দেখুন" modal inside Data Security & Backup Hub.
// 17 Dec 2026 upgrade (Sagor): search, group filter with counts
// (ছাত্র/শিক্ষক/বিষয়/পরীক্ষা/অন্যান্য), date sort, bulk select
// restore / permanent delete, and one-click 'সব পরিষ্কার করুন'
// behind a two-step confirm. Permanent delete stays super-admin
// only (Firestore Rules deny doc-delete for the principal) — the
// buttons stay visible but disabled with the reason, never faked.
export const RecycleBinPanel: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const {
    trashBin, restoreFromTrash, permanentlyDeleteTrashItem, restoreTrashItems,
    permanentlyDeleteTrashItems, restoreAllFromTrash, emptyTrash, isSuperAdmin,
  } = useApp();
  const [group, setGroup] = useState<TrashGroup>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<TrashSort>('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Two-step clear: step 1 explains, step 2 is the final confirm.
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [confirmPermanentItem, setConfirmPermanentItem] = useState<{ id: string; name: string } | null>(null);
  const [confirmRestoreItem, setConfirmRestoreItem] = useState<{ id: string; name: string } | null>(null);
  const [confirmRestoreAllOpen, setConfirmRestoreAllOpen] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState<'restore' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'info' | 'error' | 'warning'; text: string } | null>(null);

  const visible = useMemo(() => visibleTrashItems(trashBin), [trashBin]);
  const counts = useMemo(() => trashGroupCounts(trashBin), [trashBin]);
  const filteredItems = useMemo(
    () => sortTrashItems(filterTrashItems(trashBin, group, query), sort),
    [trashBin, group, query, sort],
  );
  const restorableCount = visible.filter(isRestorable).length;
  const selectedItems = visible.filter(t => selected.has(t.id));
  const allVisibleSelected = filteredItems.length > 0 && filteredItems.every(t => selected.has(t.id));

  const toggleSelect = (id: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleSelectAllVisible = () => setSelected(prev => {
    const next = new Set(prev);
    if (allVisibleSelected) filteredItems.forEach(t => next.delete(t.id));
    else filteredItems.forEach(t => next.add(t.id));
    return next;
  });

  const handleRestoreItemConfirm = () => {
    if (!confirmRestoreItem) return;
    const result = restoreFromTrash(confirmRestoreItem.id);
    setConfirmRestoreItem(null);
    if (!result.success) {
      setStatusMessage({ type: 'error', text: result.message || 'এই আইটেমটি ফিরিয়ে আনা যায়নি।' });
      return;
    }
    setSelected(prev => { const n = new Set(prev); n.delete(confirmRestoreItem.id); return n; });
    setStatusMessage({
      type: 'success',
      text: `"${confirmRestoreItem.name}" সফলভাবে রিসাইকেল বিন থেকে পুনরুদ্ধার করা হয়েছে!${result.pairedRestored ? ' সংশ্লিষ্ট রেকর্ডটিও (শিক্ষক/লগইন) ফিরিয়ে আনা হয়েছে।' : ''}${result.message ? ` ${result.message}` : ''}`,
    });
  };

  const handlePermanentDeleteConfirm = async () => {
    if (!confirmPermanentItem || busy) return;
    setBusy(true);
    try {
      const result = await permanentlyDeleteTrashItem(confirmPermanentItem.id);
      setConfirmPermanentItem(null);
      if (!result.success) {
        setStatusMessage({ type: 'error', text: result.message || 'স্থায়ীভাবে মোছা যায়নি — আবার চেষ্টা করুন।' });
        return;
      }
      setSelected(prev => { const n = new Set(prev); n.delete(confirmPermanentItem.id); return n; });
      setStatusMessage({ type: 'info', text: `"${confirmPermanentItem.name}" রিসাইকেল বিন থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।` });
    } finally {
      setBusy(false);
    }
  };

  const handleBulkConfirm = async () => {
    if (!confirmBulk || busy || selectedItems.length === 0) return;
    const ids = selectedItems.map(t => t.id);
    setBusy(true);
    try {
      if (confirmBulk === 'restore') {
        const result = restoreTrashItems(ids);
        setConfirmBulk(null);
        setSelected(new Set());
        setStatusMessage(result.failed.length === 0
          ? { type: 'success', text: `${toBengali(result.restoredCount)}টি আইটেম মূল সিস্টেমে ফিরিয়ে আনা হয়েছে।` }
          : {
              type: 'warning',
              text: `${toBengali(result.restoredCount)}টি ফিরিয়ে আনা হয়েছে, ${toBengali(result.failed.length)}টি যায়নি — ${result.failed[0].message}`,
            });
      } else {
        const result = await permanentlyDeleteTrashItems(ids);
        setConfirmBulk(null);
        if (!result.success) {
          setStatusMessage({ type: 'error', text: result.message || 'স্থায়ীভাবে মোছা যায়নি — আবার চেষ্টা করুন।' });
          return;
        }
        setSelected(new Set());
        setStatusMessage({ type: 'info', text: `${toBengali(result.deletedCount)}টি আইটেম স্থায়ীভাবে মুছে ফেলা হয়েছে।` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreAllConfirm = () => {
    restoreAllFromTrash();
    setConfirmRestoreAllOpen(false);
    setSelected(new Set());
    setStatusMessage({ type: 'success', text: 'রিসাইকেল বিনের সকল তথ্য সফলভাবে মূল সিস্টেমে ফিরিয়ে আনা হয়েছে!' });
    if (onClose) onClose();
  };

  const handleClearAllConfirm = async () => {
    if (busy) return;
    const count = visible.length;
    setBusy(true);
    try {
      const result = await emptyTrash();
      setClearStep(0);
      if (!result.success) {
        setStatusMessage({ type: 'error', text: result.message || 'রিসাইকেল বিন পরিষ্কার করা যায়নি — আবার চেষ্টা করুন।' });
        return;
      }
      setSelected(new Set());
      setStatusMessage({ type: 'info', text: `রিসাইকেল বিনের ${toBengali(count)}টি আইটেম স্থায়ীভাবে মুছে ফেলা হয়েছে।` });
    } finally {
      setBusy(false);
    }
  };

  const typeBg = (type: string) =>
    type === 'student' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800' :
    type === 'subject' ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800' :
    type === 'exam' ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800' :
    type === 'teacher' || type === 'user' ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800' :
    type === 'notice' || type === 'calendar_event' ? 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800' :
    type === 'member_application' ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600' :
    'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 border-teal-200 dark:border-teal-800';

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold">
            <RotateCcw size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {onClose ? 'স্মার্ট রিসাইকেল বিন ও ডেটা রিকভারি' : 'রিসাইকেল বিন'}
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                {toBengali(visible.length)}
              </span>
            </h3>
            {!onClose && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ভুল করে মুছে ফেলা শিক্ষার্থী, শিক্ষক/কর্মী, বিষয়, পরীক্ষা, নোটিশ বা লেনদেন এখানে থাকে — ফিরিয়ে আনতে বা স্থায়ীভাবে মুছতে পারবেন। বাতিল করা আবেদন শুধু রেকর্ড হিসেবে থাকে।
              </p>
            )}
          </div>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-all cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {statusMessage && (
        <div className={`mt-4 px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${statusMessage.type === 'error' ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800' : statusMessage.type === 'warning' ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800' : statusMessage.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'}`}>
          {statusMessage.text}
        </div>
      )}

      {/* Search + sort */}
      <div className="py-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="নাম, আইডি বা ইমেইল দিয়ে খুঁজুন…"
            className="flex-1 min-w-0 bg-transparent outline-none text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="text-slate-400 hover:text-slate-600 cursor-pointer" aria-label="খোঁজা মুছুন">
              <X size={14} />
            </button>
          )}
        </label>
        <SegmentedControl
          value={sort}
          onChange={id => setSort(id as TrashSort)}
          ariaLabel="সাজানো"
          options={[
            { id: 'newest', label: 'নতুন আগে' },
            { id: 'oldest', label: 'পুরনো আগে' },
            { id: 'name', label: 'নাম অনুযায়ী' },
          ]}
        />
      </div>

      {/* Group filter with counts */}
      <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <SegmentedControl
          value={group}
          onChange={id => setGroup(id as TrashGroup)}
          ariaLabel="রিসাইকেল বিন ফিল্টার"
          options={TRASH_GROUPS.map(g => ({ id: g.id, label: g.label, badge: toBengali(counts[g.id]) }))}
        />
      </div>

      {/* Bulk bar */}
      {visible.length > 0 && (
        <div className="py-2.5 flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAllVisible}
              className="w-4 h-4 accent-teal-600 cursor-pointer"
            />
            দেখানো সব বাছুন
          </label>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            নির্বাচিত {toBengali(selectedItems.length)}টি
          </span>
          <button
            type="button"
            disabled={selectedItems.length === 0 || busy}
            onClick={() => setConfirmBulk('restore')}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw size={13} /> বাছাই করা ফিরিয়ে আনুন
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0 || busy || !isSuperAdmin}
            onClick={() => setConfirmBulk('delete')}
            title={isSuperAdmin ? undefined : 'স্থায়ীভাবে মুছতে সুপার অ্যাডমিন লগইন প্রয়োজন'}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 size={13} /> বাছাই করা স্থায়ীভাবে মুছুন
          </button>
          {selectedItems.length > 0 && (
            <button type="button" onClick={() => setSelected(new Set())} className="text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer">
              নির্বাচন বাতিল
            </button>
          )}
        </div>
      )}

      {/* Items List */}
      <div className="flex-1 overflow-y-auto py-3 space-y-2 min-h-[220px]">
        {visible.length === 0 ? (
          <div className="text-center py-14 flex flex-col items-center justify-center space-y-2">
            <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center">
              <Sparkles size={28} className="text-emerald-500 dark:text-emerald-400" />
            </div>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">রিসাইকেল বিন সম্পূর্ণ ফাঁকা</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">মুছে ফেলা তথ্য এখানে জমা হবে — দরকার হলে ফিরিয়ে আনা যাবে।</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-12 flex flex-col items-center justify-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center">
              <Search size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">এই খোঁজায় কিছু পাওয়া যায়নি</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">অন্য নাম বা আইডি দিয়ে খুঁজুন, অথবা ফিল্টার বদলান।</p>
          </div>
        ) : (
          filteredItems.map(item => {
            const itemName = trashItemName(item);
            const restorable = isRestorable(item);
            return (
              <div
                key={item.id}
                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all ${selected.has(item.id) ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-300 dark:border-teal-800' : 'bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 border-slate-200/70 dark:border-slate-800'}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={selected.has(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    className="w-4 h-4 accent-teal-600 cursor-pointer shrink-0"
                    aria-label={`${itemName} বাছুন`}
                  />
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${typeBg(item.type)}`}>
                    {TRASH_TYPE_LABELS[item.type] || item.type}
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">{itemName}</h4>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                      {item.data?.studentId && <span>আইডি: {toBengali(item.data.studentId)}</span>}
                      {item.data?.employeeCode && <span>কোড: {item.data.employeeCode}</span>}
                      {item.data?.classLevel && <span>শ্রেণি: {item.data.classLevel}</span>}
                      {item.deletedAt && <span>মুছে ফেলা হয়েছে: {toBengali(item.deletedAt)}</span>}
                      {item.deletedBy && <span>মুছেছেন: {item.deletedBy}</span>}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {restorable ? (
                    <button
                      onClick={() => setConfirmRestoreItem({ id: item.id, name: itemName })}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 font-bold text-xs flex items-center gap-1 border border-emerald-200 dark:border-emerald-800 cursor-pointer transition-all active:scale-95"
                      title="পুনরুদ্ধার করুন"
                    >
                      <RotateCcw size={12} />
                      <span>ফিরিয়ে আনুন</span>
                    </button>
                  ) : (
                    <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs border border-slate-200 dark:border-slate-700" title="বাতিল আবেদন শুধু রেকর্ড হিসেবে থাকে — ফিরিয়ে আনতে হলে নতুন করে যুক্ত করুন">
                      শুধু রেকর্ড
                    </span>
                  )}
                  <button
                    onClick={() => setConfirmPermanentItem({ id: item.id, name: itemName })}
                    disabled={!isSuperAdmin || busy}
                    className="p-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    title={isSuperAdmin ? 'স্থায়ীভাবে মুছুন' : 'স্থায়ীভাবে মুছতে সুপার অ্যাডমিন লগইন প্রয়োজন'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {!isSuperAdmin && visible.length > 0 && (
        <p className="pt-3 text-[11px] text-slate-500 dark:text-slate-400">
          স্থায়ীভাবে মুছতে সুপার অ্যাডমিন লগইন প্রয়োজন — আপনি শুধু ফিরিয়ে আনতে পারবেন।
        </p>
      )}

      {/* Footer Actions */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {visible.length > 0 && (
            <>
              <button
                onClick={() => setConfirmRestoreAllOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <RotateCcw size={13} />
                <span>সকল ডেটা ফিরিয়ে আনুন</span>
              </button>
              <button
                onClick={() => setClearStep(1)}
                disabled={!isSuperAdmin || busy}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                title={isSuperAdmin ? undefined : 'স্থায়ীভাবে মুছতে সুপার অ্যাডমিন লগইন প্রয়োজন'}
              >
                <Trash2 size={13} />
                <span>সব পরিষ্কার করুন ({toBengali(visible.length)}টি)</span>
              </button>
            </>
          )}
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition-all"
          >
            বন্ধ করুন
          </button>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!confirmRestoreItem}
        onClose={() => setConfirmRestoreItem(null)}
        onConfirm={handleRestoreItemConfirm}
        title="এই আইটেমটি ফিরিয়ে আনতে চান?"
        message="আইটেমটি রিসাইকেল বিন থেকে মূল সিস্টেমে ফিরে যাবে।"
        highlightText={confirmRestoreItem ? confirmRestoreItem.name : undefined}
        confirmLabel="হ্যাঁ, ফিরিয়ে আনুন"
        variant="danger"
      />
      <ConfirmDialog
        isOpen={!!confirmPermanentItem}
        onClose={() => setConfirmPermanentItem(null)}
        onConfirm={handlePermanentDeleteConfirm}
        title="এই আইটেমটি স্থায়ীভাবে মুছে ফেলতে চান?"
        message="একবার স্থায়ীভাবে মুছলে এটি আর ফিরিয়ে আনা যাবে না।"
        highlightText={confirmPermanentItem ? confirmPermanentItem.name : undefined}
        confirmLabel="হ্যাঁ, স্থায়ীভাবে মুছুন"
        variant="danger"
        isLoading={busy}
      />
      <ConfirmDialog
        isOpen={!!confirmBulk}
        onClose={() => setConfirmBulk(null)}
        onConfirm={handleBulkConfirm}
        title={confirmBulk === 'restore' ? 'বাছাই করা আইটেম ফিরিয়ে আনতে চান?' : 'বাছাই করা আইটেম স্থায়ীভাবে মুছতে চান?'}
        message={confirmBulk === 'restore'
          ? `নির্বাচিত ${toBengali(selectedItems.length)}টি আইটেম মূল সিস্টেমে ফিরে যাবে। বাতিল আবেদন বা পরিচয়-সংঘর্ষ থাকলে সেগুলো বিনেই থাকবে।`
          : `নির্বাচিত ${toBengali(selectedItems.length)}টি আইটেম স্থায়ীভাবে মুছে যাবে — আর ফিরিয়ে আনা যাবে না।`}
        confirmLabel={confirmBulk === 'restore' ? 'হ্যাঁ, ফিরিয়ে আনুন' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
        variant="danger"
        isLoading={busy}
      />
      <ConfirmDialog
        isOpen={confirmRestoreAllOpen}
        onClose={() => setConfirmRestoreAllOpen(false)}
        onConfirm={handleRestoreAllConfirm}
        title="সকল ডেটা ফিরিয়ে আনতে চান?"
        message={visible.some(t => t.type === 'member_application')
          ? `রিসাইকেল বিনের ${toBengali(restorableCount)}টি আইটেম মূল সিস্টেমে ফিরে যাবে। বাতিল করা আবেদনগুলো রেকর্ড হিসেবে বিনেই থাকবে।`
          : `রিসাইকেল বিনের ${toBengali(restorableCount)}টি আইটেম মূল সিস্টেমে ফিরে যাবে।`}
        confirmLabel="হ্যাঁ, সব ফিরিয়ে আনুন"
        variant="danger"
      />
      {/* Two-step clear: step 1 explains, step 2 is final. */}
      <ConfirmDialog
        isOpen={clearStep === 1}
        onClose={() => setClearStep(0)}
        onConfirm={() => setClearStep(2)}
        title="সব পরিষ্কার করবেন?"
        message={`রিসাইকেল বিনের মোট ${toBengali(visible.length)}টি আইটেম স্থায়ীভাবে মুছে যাবে — শিক্ষার্থী ${toBengali(counts.student)}টি, শিক্ষক ${toBengali(counts.teacher)}টি, বিষয় ${toBengali(counts.subject)}টি, পরীক্ষা ${toBengali(counts.exam)}টি, অন্যান্য ${toBengali(counts.other)}টি। এরপর আর কোনোটাই ফিরিয়ে আনা যাবে না।`}
        confirmLabel="বুঝেছি, পরের ধাপে যান"
        variant="warning"
      />
      <ConfirmDialog
        isOpen={clearStep === 2}
        onClose={() => setClearStep(0)}
        onConfirm={handleClearAllConfirm}
        title="শেষ নিশ্চিতকরণ"
        message={`নিশ্চিত তো? ${toBengali(visible.length)}টি আইটেম এখনই স্থায়ীভাবে মুছে যাবে।`}
        confirmLabel="হ্যাঁ, সব পরিষ্কার করুন"
        variant="danger"
        isLoading={busy}
      />
    </div>
  );
};
