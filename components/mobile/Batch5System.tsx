import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  HeartHandshake,
  Home,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { toBengali } from '../../services/utils';
import {
  TRASH_GROUPS, TRASH_TYPE_LABELS, filterTrashItems, isRestorable, sortTrashItems,
  trashGroupCounts, trashItemName, type TrashGroup, type TrashSort,
} from '../../services/recycleBinView';
import { getGoogleDriveBackupSettings } from '../../services/googleDriveBackupService';
import type { AcademicTeacher, AppUser, Student, TrashItem } from '../../types';

/**
 * Batch 5 system mobile pages (15 Dec 2026) — জনবল অ্যানালিটিক্স,
 * রিসাইকেল বিন, সুপার অ্যাডমিন অডিট, সিস্টেম ডায়াগনস্টিকস,
 * ব্যাকআপ কেন্দ্র, হোস্টেল/মেস, ইসলামিক কল্যাণ.
 *
 * One dedicated mobile page per সব মডিউল tile — never the resized
 * desktop page. Deep work stays behind a labelled 'ডেস্কটপে সম্পাদনা'
 * door (onDesktop prop, wired by the coordinator in StaffMobileApp).
 *
 * Rules: real context data only, no invented figures; recycle-bin
 * restore/permanent-delete use ONLY the existing context actions
 * (restoreFromTrash, aliased restoreTrashItem here, and
 * permanentlyDeleteTrashItem) with the desktop gates unchanged —
 * permanent delete is super-admin only. Diagnostics offers retry
 * only (retryPendingCloudConfirms); pending payloads are never
 * thrown away from here. Backup page is read-only summary.
 *
 * Design: shared premium tokens from Batch4Pages / StaffMobileApp
 * (white/dark cards, hairline borders, accent var(--color-brand),
 * dark parity on every surface).
 */

interface Batch5SystemPageProps {
  /** Opens the desktop module in place (labelled deep-edit door). */
  onDesktop?: (tab: string) => void;
}

// ---------------------------------------------------------------------------
// Shared premium tokens (copied from Batch4Pages — one design system)
// ---------------------------------------------------------------------------

const premiumCardCls =
  'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const premiumIconChipCls = 'bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]';
const premiumSectionLabelCls =
  'text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400';
const premiumNumberCls = 'tabular-nums tracking-tight text-[#14201d] dark:text-white';
const mutedCls = 'text-[#7a847e] dark:text-slate-400';
const ghostBtnCls =
  'w-full min-h-[48px] rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[13px] font-black text-[#14201d] dark:text-[#e8ece9] cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';
const primaryBtnCls =
  'min-h-[44px] px-4 rounded-2xl bg-[var(--color-brand)] text-white text-[12px] font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5';
const dangerBtnCls =
  'min-h-[44px] px-4 rounded-2xl bg-rose-600 dark:bg-rose-500 text-white text-[12px] font-black cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5';
const softBtnCls =
  'min-h-[44px] px-4 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[12px] font-black text-[#14201d] dark:text-[#e8ece9] cursor-pointer active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5';

const toBn = (v: number | string) => toBengali(v);
const money = (n: number) => `৳${toBn((Number(n) || 0).toLocaleString('en-IN'))}`;

/** Labelled deep-edit door to the desktop module. */
function DesktopDoor({
  onDesktop,
  tab,
  label,
}: {
  onDesktop?: (tab: string) => void;
  tab: string;
  label: string;
}) {
  return (
    <button
      type="button"
      disabled={!onDesktop}
      onClick={() => onDesktop?.(tab)}
      className={ghostBtnCls}
    >
      <span>{label} · ডেস্কটপে সম্পাদনা</span>
      <ChevronRight size={15} className="shrink-0 text-[#7a847e] dark:text-slate-400" />
    </button>
  );
}

function PageTitle({ icon: Icon, title, sub }: { icon: any; title: string; sub?: string }) {
  return (
    <section className={`${premiumCardCls} p-5 flex items-center gap-3`}>
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${premiumIconChipCls}`}>
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-black text-[#14201d] dark:text-white">{title}</h2>
        {!!sub && <p className={`text-[12px] font-semibold ${mutedCls}`}>{sub}</p>}
      </div>
    </section>
  );
}

/** One label/value row inside a summary card. */
function CountRow({
  label,
  value,
  warn,
}: {
  key?: string;
  label: string;
  value: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[#f0ece3] dark:border-white/[0.06] last:border-b-0">
      <span className="text-[12px] font-semibold text-[#5b6478] dark:text-slate-300">{label}</span>
      <span
        className={`text-[13px] font-black shrink-0 ${
          warn ? 'text-[#d97706] dark:text-amber-300' : premiumNumberCls
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function NoteCard({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <section
      className={
        tone === 'warn'
          ? 'p-4 rounded-[20px] bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-[12px] font-bold'
          : `${premiumCardCls} p-4 text-[12px] font-semibold text-[#5b6478] dark:text-slate-300`
      }
    >
      {children}
    </section>
  );
}

/** Group counts by a string key, biggest first; blank key gets the fallback label. */
function countBy<T>(items: T[], keyOf: (item: T) => string | undefined, fallback: string) {
  const map = new Map<string, number>();
  items.forEach((item) => {
    const key = (keyOf(item) || '').trim() || fallback;
    map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------
// 1. জনবল অ্যানালিটিক্স — read-only staff summary from real context data:
//    designation/role counts, class-teacher coverage, subject-duty
//    distribution. Editing stays behind the desktop door.
// ---------------------------------------------------------------------------

export function StaffAnalyticsPage({ onDesktop }: Batch5SystemPageProps) {
  const { teachers, users, classes, subjects, teacherSubjectAssignments, classTeacherAssignments } =
    useApp();

  const activeTeachers = teachers.filter((t) => t.status === 'ACTIVE');
  const byDesignation = countBy<AcademicTeacher>(activeTeachers, (t) => t.designation, 'পদবি দেওয়া হয়নি');
  const byStatus = countBy<AcademicTeacher>(teachers, (t) => t.status, 'অবস্থা নেই');
  const byRole = countBy<AppUser>(users, (u) => u.role, 'ভূমিকা নেই');

  const activeClasses = classes.filter((c) => c.status !== 'INACTIVE');
  const activeClassDuties = classTeacherAssignments.filter((a) => a.status === 'ACTIVE');
  const coveredClasses = activeClasses.filter((c) =>
    activeClassDuties.some((a) => a.classId === c.id || a.classId === c.name),
  );
  const uncoveredClasses = activeClasses.filter((c) => !coveredClasses.includes(c));

  const activeSubjectDuties = teacherSubjectAssignments.filter((a) => a.status === 'ACTIVE');
  const dutyCountOf = (teacherId: string) =>
    activeSubjectDuties.filter((a) => a.teacherId === teacherId).length;
  const teachersWithoutDuty = activeTeachers.filter(
    (t) => dutyCountOf(t.id) === 0 && !(t.assignedSubjects && t.assignedSubjects.length > 0),
  );
  const activeSubjects = subjects.filter((s) => s.status !== 'INACTIVE');
  const subjectsWithoutTeacher = activeSubjects.filter(
    (s) => !activeSubjectDuties.some((a) => a.subjectId === s.id),
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={BarChart3}
        title="জনবল অ্যানালিটিক্স"
        sub={`সক্রিয় শিক্ষক/কর্মী ${toBn(activeTeachers.length)} জন · মোট রেকর্ড ${toBn(teachers.length)}টি · অ্যাকাউন্ট ${toBn(users.length)}টি`}
      />

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>পদবি অনুযায়ী (সক্রিয়)</h3>
        {byDesignation.length === 0 && (
          <p className={`text-xs font-bold py-2 ${mutedCls}`}>কোনো সক্রিয় শিক্ষক/কর্মী নেই।</p>
        )}
        {byDesignation.map((row) => (
          <CountRow key={row.label} label={row.label} value={`${toBn(row.count)} জন`} />
        ))}
      </section>

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>অবস্থা ও অ্যাকাউন্টের ভূমিকা</h3>
        {byStatus.map((row) => (
          <CountRow key={`status-${row.label}`} label={`অবস্থা: ${row.label}`} value={toBn(row.count)} />
        ))}
        {byRole.map((row) => (
          <CountRow key={`role-${row.label}`} label={`ভূমিকা: ${row.label}`} value={toBn(row.count)} />
        ))}
      </section>

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>শ্রেণি শিক্ষকের কভারেজ</h3>
        <CountRow
          label="শ্রেণি শিক্ষক দেওয়া হয়েছে"
          value={`${toBn(coveredClasses.length)}/${toBn(activeClasses.length)} শ্রেণিতে`}
          warn={uncoveredClasses.length > 0}
        />
        {uncoveredClasses.map((c) => (
          <CountRow key={c.id} label={c.name} value="শ্রেণি শিক্ষক নেই" warn />
        ))}
      </section>

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>বিষয় বণ্টন</h3>
        <CountRow label="বিষয়ের দায়িত্ব (সক্রিয় বণ্টন)" value={`${toBn(activeSubjectDuties.length)}টি`} />
        <CountRow
          label="শিক্ষক দেওয়া হয়নি এমন বিষয়"
          value={`${toBn(subjectsWithoutTeacher.length)}/${toBn(activeSubjects.length)}টি`}
          warn={subjectsWithoutTeacher.length > 0}
        />
        <CountRow
          label="কোনো বিষয় পাননি এমন শিক্ষক"
          value={`${toBn(teachersWithoutDuty.length)} জন`}
          warn={teachersWithoutDuty.length > 0}
        />
        {activeTeachers
          .slice()
          .sort((a, b) => dutyCountOf(b.id) - dutyCountOf(a.id))
          .map((t) => (
            <CountRow
              key={t.id}
              label={`${t.nameBn || t.name}${t.designation ? ` · ${t.designation}` : ''}`}
              value={`${toBn(dutyCountOf(t.id))}টি বিষয়`}
              warn={dutyCountOf(t.id) === 0}
            />
          ))}
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="staff_analytics" label="বিস্তারিত জনবল রিপোর্ট" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. রিসাইকেল বিন — list trashBin, restore via the existing
//    restoreFromTrash action (aliased restoreTrashItem), permanent
//    delete ONLY for the super admin via permanentlyDeleteTrashItem,
//    both behind an inline confirm. Gates unchanged from desktop:
//    member_application entries are records only, never restored.
// ---------------------------------------------------------------------------

export function RecycleBinPageMobile({ onDesktop }: Batch5SystemPageProps) {
  const {
    trashBin, restoreFromTrash: restoreTrashItem, permanentlyDeleteTrashItem,
    restoreTrashItems, permanentlyDeleteTrashItems, emptyTrash, isSuperAdmin,
  } = useApp();
  const [group, setGroup] = useState<TrashGroup>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<TrashSort>('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulk, setConfirmBulk] = useState<'restore' | 'delete' | null>(null);
  // Two-step clear: 1 = explains with counts, 2 = final confirm.
  const [clearStep, setClearStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const counts = useMemo(() => trashGroupCounts(trashBin), [trashBin]);
  const items = useMemo(
    () => sortTrashItems(filterTrashItems(trashBin, group, query), sort),
    [trashBin, group, query, sort],
  );
  const visibleCount = counts.all;
  const selectedItems = items.filter((t) => selected.has(t.id));
  const allVisibleSelected = items.length > 0 && items.every((t) => selected.has(t.id));

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleRestore = (item: TrashItem) => {
    const result = restoreTrashItem(item.id);
    setConfirmRestoreId(null);
    if (!result.success) {
      setMessage({ ok: false, text: result.message || 'এই আইটেমটি ফিরিয়ে আনা যায়নি।' });
      return;
    }
    setMessage({
      ok: true,
      text: `"${trashItemName(item)}" রিসাইকেল বিন থেকে ফিরিয়ে আনা হয়েছে।${
        result.pairedRestored ? ' সংশ্লিষ্ট রেকর্ডটিও ফিরিয়ে আনা হয়েছে।' : ''
      }${result.message ? ` ${result.message}` : ''}`,
    });
  };

  const handlePermanentDelete = async (item: TrashItem) => {
    if (!isSuperAdmin || busy) return;
    setBusy(true);
    try {
      const result = await permanentlyDeleteTrashItem(item.id);
      setConfirmDeleteId(null);
      setMessage(
        result.success
          ? { ok: true, text: `"${trashItemName(item)}" স্থায়ীভাবে মুছে ফেলা হয়েছে।` }
          : { ok: false, text: result.message || 'স্থায়ীভাবে মোছা যায়নি — আবার চেষ্টা করুন।' },
      );
    } catch {
      setConfirmDeleteId(null);
      setMessage({ ok: false, text: 'স্থায়ীভাবে মোছা যায়নি — আবার চেষ্টা করুন।' });
    } finally {
      setBusy(false);
    }
  };

  const handleBulk = async () => {
    if (!confirmBulk || busy || selectedItems.length === 0) return;
    const ids = selectedItems.map((t) => t.id);
    setBusy(true);
    try {
      if (confirmBulk === 'restore') {
        const result = restoreTrashItems(ids);
        setConfirmBulk(null);
        setSelected(new Set());
        setMessage(
          result.failed.length === 0
            ? { ok: true, text: `${toBn(result.restoredCount)}টি আইটেম মূল সিস্টেমে ফিরিয়ে আনা হয়েছে।` }
            : {
                ok: false,
                text: `${toBn(result.restoredCount)}টি ফিরিয়ে আনা হয়েছে, ${toBn(result.failed.length)}টি যায়নি — ${result.failed[0].message}`,
              },
        );
      } else {
        const result = await permanentlyDeleteTrashItems(ids);
        setConfirmBulk(null);
        if (!result.success) {
          setMessage({ ok: false, text: result.message || 'স্থায়ীভাবে মোছা যায়নি — আবার চেষ্টা করুন।' });
          return;
        }
        setSelected(new Set());
        setMessage({ ok: true, text: `${toBn(result.deletedCount)}টি আইটেম স্থায়ীভাবে মুছে ফেলা হয়েছে।` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    if (!isSuperAdmin || busy) return;
    const count = visibleCount;
    setBusy(true);
    try {
      const result = await emptyTrash();
      setClearStep(0);
      if (!result.success) {
        setMessage({ ok: false, text: result.message || 'রিসাইকেল বিন পরিষ্কার করা যায়নি — আবার চেষ্টা করুন।' });
        return;
      }
      setSelected(new Set());
      setMessage({ ok: true, text: `রিসাইকেল বিনের ${toBn(count)}টি আইটেম স্থায়ীভাবে মুছে ফেলা হয়েছে।` });
    } finally {
      setBusy(false);
    }
  };

  const chipCls = (active: boolean) =>
    `min-h-[36px] px-3 rounded-full text-[12px] font-black cursor-pointer active:scale-[0.97] transition-all border ${
      active
        ? 'bg-[var(--color-brand)] text-white border-transparent'
        : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#5b6478] dark:text-slate-300'
    }`;

  return (
    <div className="space-y-3">
      <PageTitle
        icon={RotateCcw}
        title="রিসাইকেল বিন"
        sub={`মোট ${toBn(visibleCount)}টি আইটেম · ভুল করে মোছা তথ্য এখান থেকে ফিরিয়ে আনা যায়`}
      />

      {message && (
        <section
          className={
            message.ok
              ? 'p-4 rounded-[20px] bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-[12px] font-bold'
              : 'p-4 rounded-[20px] bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200 text-[12px] font-bold'
          }
        >
          {message.text}
        </section>
      )}

      {!isSuperAdmin && visibleCount > 0 && (
        <NoteCard>
          স্থায়ীভাবে মোছার অধিকার শুধু সুপার অ্যাডমিনের। আপনি আইটেম ফিরিয়ে আনতে পারবেন, কিন্তু
          স্থায়ীভাবে মুছতে পারবেন না।
        </NoteCard>
      )}

      {visibleCount > 0 && (
        <section className={`${premiumCardCls} p-4 space-y-3`}>
          <label className="flex items-center gap-2 px-3 min-h-[44px] rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10">
            <Search size={15} className="text-[#7a847e] shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="নাম, আইডি বা ইমেইল দিয়ে খুঁজুন…"
              className="flex-1 min-w-0 bg-transparent outline-none text-[13px] font-semibold text-[#14201d] dark:text-white placeholder:text-[#7a847e]"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="text-[#7a847e] cursor-pointer" aria-label="খোঁজা মুছুন">
                <X size={15} />
              </button>
            )}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TRASH_GROUPS.map((g) => (
              <button key={g.id} type="button" className={chipCls(group === g.id)} onClick={() => setGroup(g.id)}>
                {g.label} · {toBn(counts[g.id])}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              { id: 'newest', label: 'নতুন আগে' },
              { id: 'oldest', label: 'পুরনো আগে' },
              { id: 'name', label: 'নাম অনুযায়ী' },
            ] as { id: TrashSort; label: string }[]).map((s) => (
              <button key={s.id} type="button" className={chipCls(sort === s.id)} onClick={() => setSort(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {visibleCount > 0 && items.length > 0 && (
        <section className={`${premiumCardCls} p-4 space-y-2.5`}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[12px] font-black text-[#14201d] dark:text-[#e8ece9] cursor-pointer">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (allVisibleSelected) items.forEach((t) => next.delete(t.id));
                    else items.forEach((t) => next.add(t.id));
                    return next;
                  })
                }
                className="w-4 h-4 accent-teal-600 cursor-pointer"
              />
              দেখানো সব বাছুন
            </label>
            <span className={`text-[12px] font-semibold ${mutedCls}`}>নির্বাচিত {toBn(selectedItems.length)}টি</span>
            {selectedItems.length > 0 && (
              <button type="button" onClick={() => setSelected(new Set())} className="text-[12px] font-black text-[#7a847e] cursor-pointer">
                নির্বাচন বাতিল
              </button>
            )}
          </div>
          {confirmBulk ? (
            <div className="space-y-2">
              <p className="text-[12px] font-bold text-rose-700 dark:text-rose-300">
                {confirmBulk === 'restore'
                  ? `নির্বাচিত ${toBn(selectedItems.length)}টি আইটেম মূল সিস্টেমে ফিরে যাবে। বাতিল আবেদন বা পরিচয়-সংঘর্ষ থাকলে সেগুলো বিনেই থাকবে।`
                  : `সতর্কতা: নির্বাচিত ${toBn(selectedItems.length)}টি আইটেম স্থায়ীভাবে মুছে যাবে — আর ফিরিয়ে আনা যাবে না। নিশ্চিত তো?`}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={confirmBulk === 'restore' ? primaryBtnCls : dangerBtnCls}
                  disabled={busy}
                  onClick={() => void handleBulk()}
                >
                  {busy ? 'কাজ চলছে…' : confirmBulk === 'restore' ? 'হ্যাঁ, ফিরিয়ে আনুন' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
                </button>
                <button type="button" className={softBtnCls} disabled={busy} onClick={() => setConfirmBulk(null)}>
                  না, থাকুক
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryBtnCls}
                disabled={selectedItems.length === 0 || busy}
                onClick={() => setConfirmBulk('restore')}
              >
                <RotateCcw size={14} /> বাছাই করা ফিরিয়ে আনুন
              </button>
              <button
                type="button"
                className={dangerBtnCls}
                disabled={selectedItems.length === 0 || busy || !isSuperAdmin}
                onClick={() => setConfirmBulk('delete')}
              >
                <Trash2 size={14} /> বাছাই করা স্থায়ীভাবে মুছুন
              </button>
            </div>
          )}
        </section>
      )}

      {visibleCount === 0 ? (
        <section className={`${premiumCardCls} p-8 flex flex-col items-center text-center space-y-2`}>
          <span className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center">
            <Sparkles size={28} className="text-emerald-500 dark:text-emerald-400" />
          </span>
          <p className="text-sm font-black text-[#14201d] dark:text-white">রিসাইকেল বিন সম্পূর্ণ ফাঁকা</p>
          <p className={`text-[12px] font-semibold ${mutedCls}`}>মুছে ফেলা তথ্য এখানে জমা হবে — দরকার হলে ফিরিয়ে আনা যাবে।</p>
        </section>
      ) : items.length === 0 ? (
        <section className={`${premiumCardCls} p-8 flex flex-col items-center text-center space-y-2`}>
          <Search size={24} className="text-[#7a847e]" />
          <p className="text-sm font-black text-[#14201d] dark:text-white">এই খোঁজায় কিছু পাওয়া যায়নি</p>
          <p className={`text-[12px] font-semibold ${mutedCls}`}>অন্য নাম বা আইডি দিয়ে খুঁজুন, অথবা ফিল্টার বদলান।</p>
        </section>
      ) : (
        items.map((item) => {
          const name = trashItemName(item);
          const restorable = isRestorable(item);
          return (
            <article
              key={item.id}
              className={`${premiumCardCls} p-4 space-y-3 ${selected.has(item.id) ? 'border-teal-400 dark:border-teal-500/60' : ''}`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggleSelect(item.id)}
                  className="w-4 h-4 mt-1 accent-teal-600 cursor-pointer shrink-0"
                  aria-label={`${name} বাছুন`}
                />
                <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#5b6478] dark:text-slate-300">
                  {TRASH_TYPE_LABELS[item.type] || item.type}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black truncate text-[#14201d] dark:text-white">{name}</p>
                  <p className={`text-[11px] font-semibold ${mutedCls}`}>
                    {item.data?.studentId ? `আইডি: ${toBn(item.data.studentId)} · ` : ''}
                    {item.data?.employeeCode ? `কোড: ${item.data.employeeCode} · ` : ''}
                    {item.data?.classLevel ? `${item.data.classLevel} · ` : ''}
                    {item.deletedAt ? `মোছা হয়েছে: ${toBn(item.deletedAt)}` : 'মোছার তারিখ নেই'}
                    {item.deletedBy ? ` · মুছেছেন: ${item.deletedBy}` : ''}
                  </p>
                </div>
              </div>

              {confirmRestoreId === item.id ? (
                <div className="space-y-2">
                  <p className="text-[12px] font-bold text-[#14201d] dark:text-[#e8ece9]">
                    "{name}" মূল সিস্টেমে ফিরিয়ে আনবেন?
                  </p>
                  <div className="flex gap-2">
                    <button type="button" className={primaryBtnCls} onClick={() => handleRestore(item)}>
                      হ্যাঁ, ফিরিয়ে আনুন
                    </button>
                    <button type="button" className={softBtnCls} onClick={() => setConfirmRestoreId(null)}>
                      না
                    </button>
                  </div>
                </div>
              ) : confirmDeleteId === item.id ? (
                <div className="space-y-2">
                  <p className="text-[12px] font-bold text-rose-700 dark:text-rose-300">
                    সতর্কতা: "{name}" স্থায়ীভাবে মুছে যাবে — এরপর আর কোনোভাবেই ফিরিয়ে আনা যাবে না।
                    নিশ্চিত তো?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={dangerBtnCls}
                      disabled={busy}
                      onClick={() => void handlePermanentDelete(item)}
                    >
                      <Trash2 size={14} />
                      {busy ? 'মোছা হচ্ছে…' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
                    </button>
                    <button
                      type="button"
                      className={softBtnCls}
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      না, থাকুক
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {restorable ? (
                    <button
                      type="button"
                      className={primaryBtnCls}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setConfirmRestoreId(item.id);
                      }}
                    >
                      <RotateCcw size={14} /> ফিরিয়ে আনুন
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold px-3 py-2 rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[#7a847e] dark:text-slate-400">
                      শুধু রেকর্ড — ফিরিয়ে আনা যায় না
                    </span>
                  )}
                  {isSuperAdmin && (
                    <button
                      type="button"
                      className="min-h-[44px] px-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[12px] font-black cursor-pointer active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
                      onClick={() => {
                        setConfirmRestoreId(null);
                        setConfirmDeleteId(item.id);
                      }}
                    >
                      <Trash2 size={14} /> স্থায়ীভাবে মুছুন
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })
      )}

      {visibleCount > 0 && (
        <section className="rounded-[20px] border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 space-y-2.5">
          {clearStep === 0 ? (
            <>
              <button
                type="button"
                className={`${dangerBtnCls} w-full min-h-[48px]`}
                disabled={!isSuperAdmin || busy}
                onClick={() => setClearStep(1)}
              >
                <Trash2 size={15} /> সব পরিষ্কার করুন ({toBn(visibleCount)}টি)
              </button>
              {!isSuperAdmin && (
                <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                  সব পরিষ্কার করতে সুপার অ্যাডমিন লগইন প্রয়োজন।
                </p>
              )}
            </>
          ) : clearStep === 1 ? (
            <>
              <p className="text-[12px] font-bold text-rose-800 dark:text-rose-200">
                রিসাইকেল বিনের মোট {toBn(visibleCount)}টি আইটেম স্থায়ীভাবে মুছে যাবে — শিক্ষার্থী{' '}
                {toBn(counts.student)}টি, শিক্ষক {toBn(counts.teacher)}টি, বিষয় {toBn(counts.subject)}টি,
                পরীক্ষা {toBn(counts.exam)}টি, অন্যান্য {toBn(counts.other)}টি। এরপর আর কোনোটাই ফিরিয়ে
                আনা যাবে না।
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={dangerBtnCls} disabled={busy} onClick={() => setClearStep(2)}>
                  বুঝেছি, পরের ধাপে যান
                </button>
                <button type="button" className={softBtnCls} disabled={busy} onClick={() => setClearStep(0)}>
                  না, থাকুক
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[12px] font-black text-rose-800 dark:text-rose-200">
                শেষ নিশ্চিতকরণ: নিশ্চিত তো? {toBn(visibleCount)}টি আইটেম এখনই স্থায়ীভাবে মুছে যাবে।
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={dangerBtnCls}
                  disabled={busy}
                  onClick={() => void handleClearAll()}
                >
                  <Trash2 size={14} /> {busy ? 'পরিষ্কার হচ্ছে…' : 'হ্যাঁ, সব পরিষ্কার করুন'}
                </button>
                <button type="button" className={softBtnCls} disabled={busy} onClick={() => setClearStep(0)}>
                  না, থাকুক
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <DesktopDoor onDesktop={onDesktop} tab="recycle_bin" label="রিসাইকেল বিনের বিস্তারিত" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. সুপার অ্যাডমিন অডিট — read-only counts, super admin only. Anyone
//    else gets an honest restricted note (desktop gate unchanged).
// ---------------------------------------------------------------------------

export function SuperadminAuditPage({ onDesktop }: Batch5SystemPageProps) {
  const {
    isSuperAdmin,
    students,
    teachers,
    marks,
    trashBin,
    users,
    transactions,
    notices,
    classes,
    subjects,
    exams,
    pendingSyncCount,
  } = useApp();

  if (!isSuperAdmin) {
    return (
      <div className="space-y-3">
        <PageTitle icon={ShieldCheck} title="সুপার অ্যাডমিন অডিট" sub="সীমাবদ্ধ এলাকা" />
        <NoteCard tone="warn">
          এই পেজ শুধু সুপার অ্যাডমিনের জন্য। আপনার অ্যাকাউন্টে এই তথ্য দেখার অধিকার নেই।
        </NoteCard>
        <DesktopDoor onDesktop={onDesktop} tab="superadmin_audit" label="সুপার অ্যাডমিন অডিট" />
      </div>
    );
  }

  const activeStudents = students.filter(
    (s) => (s.status === 'Active' || s.status === 'active') && !s.isFormer,
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={ShieldCheck}
        title="সুপার অ্যাডমিন অডিট"
        sub="শুধু দেখার জন্য — এখান থেকে কিছু বদলানো যায় না"
      />
      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>ডেটার হিসাব</h3>
        <CountRow label="শিক্ষার্থী (সক্রিয় / মোট)" value={`${toBn(activeStudents.length)} / ${toBn(students.length)}`} />
        <CountRow label="শিক্ষক/কর্মী" value={toBn(teachers.length)} />
        <CountRow label="অ্যাকাউন্ট (users)" value={toBn(users.length)} />
        <CountRow label="শ্রেণি" value={toBn(classes.length)} />
        <CountRow label="বিষয়" value={toBn(subjects.length)} />
        <CountRow label="পরীক্ষা" value={toBn(exams.length)} />
        <CountRow label="মার্কস রেকর্ড" value={toBn(marks.length)} />
        <CountRow label="লেনদেন" value={toBn(transactions.length)} />
        <CountRow label="নোটিশ" value={toBn(notices.length)} />
        <CountRow
          label="রিসাইকেল বিনে আইটেম"
          value={toBn(trashBin.filter((t) => !t.removedAt).length)}
        />
        <CountRow
          label="cloud-এ পাঠানো বাকি (pending)"
          value={toBn(pendingSyncCount)}
          warn={pendingSyncCount > 0}
        />
      </section>
      <DesktopDoor onDesktop={onDesktop} tab="superadmin_audit" label="বিস্তারিত অডিট" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. সিস্টেম ডায়াগনস্টিকস — read-only sync health from real context
//    fields + the existing retry action. Retry is the ONLY action
//    here: pending payloads are never thrown away from this page.
// ---------------------------------------------------------------------------

const CLOUD_STATUS_LABELS: Record<string, string> = {
  connected: 'সংযুক্ত',
  syncing: 'সিঙ্ক হচ্ছে',
  offline: 'অফলাইন',
  error: 'ত্রুটি',
};

export function DiagnosticsPage({ onDesktop }: Batch5SystemPageProps) {
  const {
    cloudStatus,
    cloudLastSynced,
    dataSource,
    cacheSavedAt,
    pendingSyncCount,
    pendingPayloads,
    isRetryingConfirms,
    lastRetryError,
    retryPendingCloudConfirms,
    students,
    teachers,
    marks,
    trashBin,
  } = useApp();
  const [retryNote, setRetryNote] = useState<string | null>(null);

  const handleRetry = async () => {
    setRetryNote(null);
    const result = await retryPendingCloudConfirms({ isManual: true });
    setRetryNote(
      result.success
        ? 'আবার চেষ্টা শেষ হয়েছে — বাকি তথ্য cloud-এ পাঠানো হয়েছে।'
        : `আবার চেষ্টা করেও পাঠানো যায়নি${result.error ? `: ${result.error}` : ''}। তথ্য এই ডিভাইসেই নিরাপদে আছে — ভালো নেটে আবার চেষ্টা করুন।`,
    );
  };

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Search}
        title="সিস্টেম ডায়াগনস্টিকস"
        sub={`cloud অবস্থা: ${CLOUD_STATUS_LABELS[cloudStatus] || cloudStatus}`}
      />

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>সিঙ্কের অবস্থা</h3>
        <CountRow label="cloud সংযোগ" value={CLOUD_STATUS_LABELS[cloudStatus] || cloudStatus} />
        <CountRow
          label="শেষ সিঙ্ক"
          value={cloudLastSynced ? toBn(cloudLastSynced) : 'তথ্য নেই'}
        />
        <CountRow
          label="দেখানো তথ্যের উৎস"
          value={dataSource === 'live' ? 'সরাসরি cloud' : dataSource === 'cache' ? 'সংরক্ষিত কপি (cache)' : 'কপি নেই'}
          warn={dataSource !== 'live'}
        />
        {cacheSavedAt !== null && (
          <CountRow
            label="সংরক্ষিত কপির সময়"
            value={toBn(new Date(cacheSavedAt).toLocaleString())}
          />
        )}
        <CountRow
          label="cloud-এ পাঠানো বাকি (pending)"
          value={`${toBn(pendingSyncCount)}টি`}
          warn={pendingSyncCount > 0}
        />
        {lastRetryError && (
          <CountRow label="শেষ চেষ্টার ত্রুটি" value={lastRetryError.message} warn />
        )}
      </section>

      {pendingPayloads.length > 0 && (
        <section className={`${premiumCardCls} p-5 space-y-1`}>
          <h3 className={premiumSectionLabelCls}>পাঠানো বাকি তথ্য</h3>
          {pendingPayloads.slice(0, 20).map((p: any, i: number) => (
            <CountRow
              key={String(p?.id || i)}
              label={String(p?.field || p?.label || 'তথ্য')}
              value={p?.createdAt ? toBn(String(p.createdAt)) : 'অপেক্ষমাণ'}
              warn
            />
          ))}
          {pendingPayloads.length > 20 && (
            <p className={`text-[11px] font-semibold pt-1 ${mutedCls}`}>
              আরও {toBn(pendingPayloads.length - 20)}টি আছে।
            </p>
          )}
        </section>
      )}

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>ডেটার হিসাব</h3>
        <CountRow label="শিক্ষার্থী" value={toBn(students.length)} />
        <CountRow label="শিক্ষক/কর্মী" value={toBn(teachers.length)} />
        <CountRow label="মার্কস রেকর্ড" value={toBn(marks.length)} />
        <CountRow label="রিসাইকেল বিনে আইটেম" value={toBn(trashBin.filter((t) => !t.removedAt).length)} />
      </section>

      {retryNote && <NoteCard>{retryNote}</NoteCard>}

      <button
        type="button"
        className={`${primaryBtnCls} w-full min-h-[48px] text-[13px]`}
        disabled={isRetryingConfirms}
        onClick={() => void handleRetry()}
      >
        {isRetryingConfirms ? 'আবার চেষ্টা চলছে…' : 'আবার চেষ্টা করুন'}
      </button>
      <p className={`text-center text-[11px] font-semibold ${mutedCls}`}>
        বাকি তথ্য আবার cloud-এ পাঠানোর চেষ্টা হবে — কোনো তথ্য ফেলে দেওয়া হবে না।
      </p>

      <DesktopDoor onDesktop={onDesktop} tab="system_diagnostics" label="বিস্তারিত ডায়াগনস্টিকস" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. ব্যাকআপ কেন্দ্র — read-only summary: real data counts + the real
//    Google Drive backup settings field on this device (lastBackupTime
//    is null until a backup really ran, then it shows honestly).
//    Backup/restore actions stay behind the desktop door.
// ---------------------------------------------------------------------------

export function BackupPage({ onDesktop }: Batch5SystemPageProps) {
  const { students, teachers, marks, transactions, notices, classes, subjects, trashBin, cloudLastSynced } =
    useApp();
  const settings = useMemo(() => getGoogleDriveBackupSettings(), []);

  return (
    <div className="space-y-3">
      <PageTitle
        icon={ShieldCheck}
        title="ব্যাকআপ কেন্দ্র"
        sub="শুধু সারসংক্ষেপ — ব্যাকআপ নেওয়া ও ফিরিয়ে আনা ডেস্কটপে"
      />

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>শেষ ব্যাকআপ (এই ডিভাইসের রেকর্ড)</h3>
        <CountRow
          label="শেষ ব্যাকআপের সময়"
          value={settings.lastBackupTime ? toBn(settings.lastBackupTime) : 'তথ্য নেই'}
          warn={!settings.lastBackupTime}
        />
        <CountRow
          label="শেষ ব্যাকআপের অবস্থা"
          value={
            settings.lastBackupStatus === 'success'
              ? 'সফল'
              : settings.lastBackupStatus === 'failed'
                ? 'ব্যর্থ'
                : settings.lastBackupStatus === 'in_progress'
                  ? 'চলছে'
                  : 'এখনো হয়নি'
          }
          warn={settings.lastBackupStatus === 'failed'}
        />
        {settings.lastBackupFileName && (
          <CountRow label="শেষ ব্যাকআপ ফাইল" value={settings.lastBackupFileName} />
        )}
        <CountRow label="স্বয়ংক্রিয় ব্যাকআপ" value={settings.autoBackupEnabled ? 'চালু' : 'বন্ধ'} />
        <CountRow
          label="শেষ cloud সিঙ্ক"
          value={cloudLastSynced ? toBn(cloudLastSynced) : 'তথ্য নেই'}
        />
      </section>

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>ব্যাকআপে যা যা থাকবে</h3>
        <CountRow label="শিক্ষার্থী" value={toBn(students.length)} />
        <CountRow label="শিক্ষক/কর্মী" value={toBn(teachers.length)} />
        <CountRow label="শ্রেণি" value={toBn(classes.length)} />
        <CountRow label="বিষয়" value={toBn(subjects.length)} />
        <CountRow label="মার্কস রেকর্ড" value={toBn(marks.length)} />
        <CountRow label="লেনদেন" value={toBn(transactions.length)} />
        <CountRow label="নোটিশ" value={toBn(notices.length)} />
        <CountRow label="রিসাইকেল বিনে আইটেম" value={toBn(trashBin.filter((t) => !t.removedAt).length)} />
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="backup_recovery" label="ব্যাকআপ নেওয়া ও ফিরিয়ে আনা" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. হোস্টেল/মেস — real residential flag on student records only.
//    Room/bed/mess configuration lives in the desktop page's local
//    storage (with made-up defaults there), so mobile shows the real
//    resident list and sends configuration to the desktop door —
//    no invented rooms, beds, meals or fees.
// ---------------------------------------------------------------------------

export function BoardingMessPage({ onDesktop }: Batch5SystemPageProps) {
  const { students } = useApp();

  const residents = students.filter(
    (s) =>
      (s as any).isResidential === true &&
      (s.status === 'Active' || s.status === 'active') &&
      !s.isFormer,
  );
  const byClass = countBy<Student>(residents, (s) => s.classLevel, 'শ্রেণি নেই');

  return (
    <div className="space-y-3">
      <PageTitle
        icon={Home}
        title="হোস্টেল/মেস"
        sub={`আবাসিক হিসেবে চিহ্নিত শিক্ষার্থী ${toBn(residents.length)} জন`}
      />

      {residents.length === 0 ? (
        <NoteCard>
          এখনো কোনো শিক্ষার্থীকে আবাসিক হিসেবে চিহ্নিত করা হয়নি, তাই হোস্টেল/মেসের তালিকা খালি।
          আবাসিক চিহ্ন ও মেসের ব্যবস্থা ডেস্কটপ থেকে করুন।
        </NoteCard>
      ) : (
        <>
          <section className={`${premiumCardCls} p-5 space-y-1`}>
            <h3 className={premiumSectionLabelCls}>শ্রেণি অনুযায়ী আবাসিক</h3>
            {byClass.map((row) => (
              <CountRow key={row.label} label={row.label} value={`${toBn(row.count)} জন`} />
            ))}
          </section>

          <p className={premiumSectionLabelCls}>আবাসিক শিক্ষার্থীর তালিকা</p>
          {residents.slice(0, 100).map((st) => (
            <article key={st.id} className={`${premiumCardCls} p-4 flex items-center gap-3`}>
              <span className="w-11 h-11 rounded-full bg-[var(--color-brand)] text-white font-bold flex items-center justify-center text-sm shrink-0">
                {(st.nameBn || st.name || '?').charAt(0)}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-black truncate text-[#14201d] dark:text-white">
                  {st.nameBn || st.name}
                </p>
                <p className={`text-[11px] font-semibold truncate ${mutedCls}`}>
                  {st.classLevel} · রোল {toBn(st.roll || st.rollNumber || '—')}
                  {st.studentId ? ` · ID ${toBn(st.studentId)}` : ''}
                </p>
              </div>
              <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                আবাসিক
              </span>
            </article>
          ))}
          {residents.length > 100 && (
            <p className={`text-center text-[11px] font-semibold ${mutedCls}`}>
              আরও {toBn(residents.length - 100)} জন আছেন — পুরো তালিকা ডেস্কটপে।
            </p>
          )}
        </>
      )}

      <NoteCard>
        কক্ষ, বেড ও খাবারের হিসাব মোবাইলে দেখানো হয় না — ওগুলো ডেস্কটপ পেজে থাকে। এখানে শুধু
        রেকর্ডে আবাসিক চিহ্নিত শিক্ষার্থীদের আসল তালিকা দেখানো হয়েছে।
      </NoteCard>

      <DesktopDoor onDesktop={onDesktop} tab="boarding_mess" label="হোস্টেল/মেসের ব্যবস্থা" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. ইসলামিক কল্যাণ — real fund figures from transactions
//    (fundType ZAKAT / ORPHAN_AID). The beneficiary list lives only
//    in the desktop page's local storage, so its count is shown
//    honestly as this-device-only; managing it is a desktop door.
// ---------------------------------------------------------------------------

export function IslamicWelfarePage({ onDesktop }: Batch5SystemPageProps) {
  const { transactions } = useApp();

  const fundTotals = (fundType: string) => {
    const rows = transactions.filter((t) => t.fundType === fundType);
    const income = rows
      .filter((t) => t.type === 'INCOME')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const expense = rows
      .filter((t) => t.type === 'EXPENSE')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    return { count: rows.length, income, expense, balance: income - expense };
  };
  const zakat = fundTotals('ZAKAT');
  const orphan = fundTotals('ORPHAN_AID');

  // Beneficiaries are stored by the desktop page on this device only
  // (localStorage 'mms_welfare_beneficiaries_v1') — count honestly,
  // never present it as cloud data.
  const beneficiaryCount = useMemo(() => {
    try {
      const raw = localStorage.getItem('mms_welfare_beneficiaries_v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed.length : null;
    } catch {
      return null;
    }
  }, []);

  const fundCard = (title: string, totals: ReturnType<typeof fundTotals>) => (
    <section className={`${premiumCardCls} p-5 space-y-1`}>
      <h3 className={premiumSectionLabelCls}>{title}</h3>
      <CountRow label="আদায়" value={money(totals.income)} />
      <CountRow label="বণ্টন / ব্যয়" value={money(totals.expense)} />
      <CountRow label="অবশিষ্ট" value={money(totals.balance)} warn={totals.balance < 0} />
      <CountRow label="লেনদেনের সংখ্যা" value={`${toBn(totals.count)}টি`} />
    </section>
  );

  return (
    <div className="space-y-3">
      <PageTitle
        icon={HeartHandshake}
        title="ইসলামিক কল্যাণ"
        sub="যাকাত ও এতিম তহবিলের আসল লেনদেনের হিসাব"
      />

      {fundCard('যাকাত, ফিতরা ও সদকা তহবিল', zakat)}
      {fundCard('লিল্লাহ বোর্ডিং ও এতিম তহবিল', orphan)}

      {zakat.count === 0 && orphan.count === 0 && (
        <NoteCard>
          এই দুই তহবিলে এখনো কোনো লেনদেন রেকর্ড হয়নি, তাই হিসাব শূন্য দেখাচ্ছে।
        </NoteCard>
      )}

      <section className={`${premiumCardCls} p-5 space-y-1`}>
        <h3 className={premiumSectionLabelCls}>কল্যাণের উপকারভোগী</h3>
        <CountRow
          label="এই ডিভাইসে সংরক্ষিত তালিকা"
          value={beneficiaryCount === null ? 'তথ্য নেই' : `${toBn(beneficiaryCount)} জন`}
        />
        <p className={`text-[11px] font-semibold pt-1 ${mutedCls}`}>
          উপকারভোগীর তালিকা cloud-এ থাকে না — ডেস্কটপ পেজে এই ডিভাইসেই সংরক্ষিত হয়। তালিকা
          যোগ/বদল ডেস্কটপ থেকে করুন।
        </p>
      </section>

      <DesktopDoor onDesktop={onDesktop} tab="islamic_welfare" label="কল্যাণ তহবিলের ব্যবস্থা" />
    </div>
  );
}
