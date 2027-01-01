import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { AcademicCalendarEvent } from '../../types/academic';
import { academicScheduleService } from '../../services/academicScheduleService';
import {
  buildMonthGrid, bnMonthYear, bnDateLong, dotsForMonth, itemsOnDate,
  toBnDigits, todayStr, WEEKDAY_LABELS_BN, CalendarDotKind, CalendarItem,
} from '../../services/academicCalendarGrid';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { HOLIDAYS_2027, holidays2027Missing } from '../../services/holidays2027';
import { SCHEDULE_CLOUD_FAILURE_MESSAGE, RETRY_LABEL } from '../../services/cloudConfirm';
import { UnconfirmedBadge } from '../ui/UnconfirmedBadge';
import { Calendar, Plus, Trash2, Edit2, ChevronLeft, ChevronRight, X, AlertCircle, CheckCircle2 } from 'lucide-react';

const DOT_CLS: Record<CalendarDotKind, string> = {
  holiday: 'bg-blue-500',
  exam: 'bg-amber-500',
  event: 'bg-rose-500',
  other: 'bg-slate-400',
};
const KIND_LABEL: Record<CalendarDotKind, string> = {
  holiday: 'ছুটি', exam: 'পরীক্ষা', event: 'অনুষ্ঠান', other: 'অন্যান্য',
};
const cardCls = 'rounded-3xl bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/10 shadow-[0_2px_16px_rgba(60,50,30,0.05)]';

/**
 * Academic calendar — screenshot layout (শনি–শুক্র month grid, Friday
 * dashed weekly holiday, today filled, selected ring, type dots +
 * legend, selected-day list + যোগ করুন), shared by desktop + mobile.
 * Events reuse the existing schedule service + background cloud
 * confirm; exams / holiday notices show read-only. Only
 * principal/admin add, edit or delete (delete is trash-first).
 */
export const AcademicCalendarView: React.FC<{ variant?: 'desktop' | 'mobile' }> = ({ variant = 'desktop' }) => {
  const {
    language, confirmScheduleCloudSync, isRecordUnconfirmed,
    calendarEvents, exams, notices, isAdmin, userRole, deleteCalendarEvent,
    addNotice, confirmNoticesCloudSync, cloudHydrated,
  } = useApp();
  const isBn = language === 'bn';
  const canEdit = isAdmin || userRole === 'principal' || userRole === 'super_admin';

  const [pendingSchedule, setPendingSchedule] = useState<{ field: string; id: string | null; error: string; localFailure?: boolean } | null>(null);
  const [isRetryingSchedule, setIsRetryingSchedule] = useState(false);
  const [scheduleSaveNote, setScheduleSaveNote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => academicScheduleService.subscribe(() => setVersion(v => v + 1)), []);

  const confirmErrorMessage = (result: { message?: string; rawMessage?: string }) =>
    (result.rawMessage?.includes('timed out')
      ? (isBn ? 'সময় শেষ হয়েছে — ইন্টারনেট ধীর, সংরক্ষণ শেষ হয়নি। ভালো নেটে আবার চেষ্টা করুন।' : 'Timed out — slow internet, the save did not finish. Try again on a better connection.')
      : (result.message || SCHEDULE_CLOUD_FAILURE_MESSAGE));
  const LOCAL_SAVE_FAILURE_MESSAGE = isBn
    ? 'এই ডিভাইসে সংরক্ষণ হয়নি — ব্রাউজার স্টোরেজে জায়গা নেই বা বন্ধ আছে। কিছু জায়গা খালি করে আবার চেষ্টা করুন।'
    : 'Could not save on this device — browser storage is full or unavailable. Free some space and try again.';

  const confirmScheduleInBackground = (savedId: string | null) => {
    void confirmScheduleCloudSync().then((result) => {
      if (result.success) setPendingSchedule(null);
      else setPendingSchedule({ field: 'calendarEvents', id: savedId, error: confirmErrorMessage(result) });
    }).catch((err) => {
      console.error('Background schedule cloud confirm failed:', err);
      setPendingSchedule({ field: 'calendarEvents', id: savedId, error: SCHEDULE_CLOUD_FAILURE_MESSAGE });
    });
  };
  const retryScheduleSave = async () => {
    if (isRetryingSchedule) return;
    setIsRetryingSchedule(true);
    try {
      const result = await confirmScheduleCloudSync();
      if (result.success) setPendingSchedule(null);
      else setPendingSchedule((prev) => (prev ? { ...prev, error: confirmErrorMessage(result) } : { field: 'calendarEvents', id: null, error: confirmErrorMessage(result) }));
    } finally {
      setIsRetryingSchedule(false);
    }
  };

  // Events: context list is the live one; the service copy covers the
  // first paint before the feed lands. Union by id, context wins.
  const events = useMemo(() => {
    void version;
    const byId = new Map<string, AcademicCalendarEvent>();
    for (const ev of academicScheduleService.getCalendarEvents()) byId.set(ev.id, ev);
    for (const ev of calendarEvents || []) byId.set(ev.id, ev);
    return [...byId.values()];
  }, [calendarEvents, version]);

  const today = todayStr();
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(today);
  const moveMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };
  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const dots = useMemo(
    () => dotsForMonth(events, exams || [], notices || [], viewYear, viewMonth),
    [events, exams, notices, viewYear, viewMonth],
  );
  const selectedItems = useMemo(
    () => itemsOnDate(events, exams || [], notices || [], selectedDate),
    [events, exams, notices, selectedDate],
  );

  // ২০২৭-এর এক দিনের ছুটি (মেহেদির অনুমোদিত তালিকা, scope সংশোধন
  // ১ জানুয়ারি ২০২৭): এক-চাপে বসানো — deterministic id, আগে থেকে
  // থাকা ছুটির ডুপ্লিকেট হয় না, বসানোর পর সাধারণ event হিসেবেই
  // সম্পাদনা/মুছে ফেলা যায়। বড় ছুটি এই বোতামে বসে না — তিনি নিজে
  // ক্যালেন্ডারে বসাবেন। Cloud তথ্য লোড শেষ না হলে বোতাম বন্ধ থাকে,
  // যাতে অর্ধেক-লোড অবস্থায় ডুপ্লিকেট না বসে।
  const missing2027 = useMemo(() => holidays2027Missing(events).missing, [events]);
  const handleSeedHolidays2027 = () => {
    if (!canEdit || savingRef.current || !cloudHydrated || missing2027.length === 0) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      for (const item of missing2027) academicScheduleService.saveCalendarEvent(item);
      const landed = academicScheduleService.getCalendarEvents();
      if (!missing2027.every(item => landed.some(ev => ev.id === item.id))) {
        setPendingSchedule({ field: 'calendarEvents', id: null, error: LOCAL_SAVE_FAILURE_MESSAGE, localFailure: true });
        return;
      }
      const first = missing2027[0];
      setSelectedDate(first.startDate);
      setViewYear(Number(first.startDate.slice(0, 4)));
      setViewMonth(Number(first.startDate.slice(5, 7)) - 1);
      setScheduleSaveNote(true);
      setTimeout(() => setScheduleSaveNote(false), 2500);
      confirmScheduleInBackground(first.id);
    } catch (err) {
      console.error('Holidays 2027 local save failed:', err);
      setPendingSchedule({ field: 'calendarEvents', id: null, error: LOCAL_SAVE_FAILURE_MESSAGE, localFailure: true });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AcademicCalendarEvent | null>(null);
  const [eventToDelete, setEventToDelete] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    titleBn: string;
    type: AcademicCalendarEvent['type'];
    startDate: string;
    endDate: string;
    isHoliday: boolean;
    description: string;
    alsoNotice: boolean;
  }>({ titleBn: '', type: 'HOLIDAY', startDate: today, endDate: today, isHoliday: true, description: '', alsoNotice: false });

  const handleOpenAdd = () => {
    setEditingEvent(null);
    setFormError(null);
    setFormState({ titleBn: '', type: 'HOLIDAY', startDate: selectedDate, endDate: selectedDate, isHoliday: true, description: '', alsoNotice: false });
    setIsModalOpen(true);
  };
  const handleOpenEdit = (event: AcademicCalendarEvent) => {
    setEditingEvent(event);
    setFormError(null);
    setFormState({
      titleBn: event.titleBn || event.title, type: event.type,
      startDate: event.startDate, endDate: event.endDate,
      isHoliday: !!event.isHoliday, description: event.description || '', alsoNotice: false,
    });
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || !canEdit) return;
    if (!formState.titleBn.trim()) {
      setFormError(isBn ? 'ঘটনার নাম দিন — খালি নাম সংরক্ষণ হবে না।' : 'Enter an event name — an empty name cannot be saved.');
      return;
    }
    if (formState.endDate < formState.startDate) {
      setFormError(isBn ? 'শেষের তারিখ শুরুর তারিখের আগে হতে পারে না।' : 'End date cannot be before start date.');
      return;
    }
    const totalDays = Math.round(
      (new Date(formState.endDate).getTime() - new Date(formState.startDate).getTime()) / 86400000,
    ) + 1;
    const payload: AcademicCalendarEvent = {
      id: editingEvent ? editingEvent.id : '',
      title: formState.titleBn.trim(),
      titleBn: formState.titleBn.trim(),
      type: formState.type,
      startDate: formState.startDate,
      endDate: formState.endDate,
      totalDays,
      isHoliday: formState.isHoliday,
      description: formState.description.trim(),
    };
    savingRef.current = true;
    setIsSaving(true);
    try {
      const saved = academicScheduleService.saveCalendarEvent(payload);
      const landed = academicScheduleService.getCalendarEvents().some(ev => ev.id === saved.id);
      if (!landed) {
        setFormError(LOCAL_SAVE_FAILURE_MESSAGE);
        return;
      }
      setIsModalOpen(false);
      setFormError(null);
      setSelectedDate(saved.startDate);
      setViewYear(Number(saved.startDate.slice(0, 4)));
      setViewMonth(Number(saved.startDate.slice(5, 7)) - 1);
      setScheduleSaveNote(true);
      setTimeout(() => setScheduleSaveNote(false), 2500);
      confirmScheduleInBackground(saved.id);
      if (formState.alsoNotice) {
        const created = addNotice({
          title: saved.titleBn || saved.title,
          content: `${bnDateLong(saved.startDate)}${saved.startDate !== saved.endDate ? ` থেকে ${bnDateLong(saved.endDate)}` : ''}${saved.description ? `। ${saved.description}` : ''}`,
          category: saved.isHoliday ? 'holiday' : saved.type === 'EXAM' ? 'exam' : 'event',
          priority: 'important', target: 'all', isActive: true,
          ...(saved.isHoliday ? { holidayStartDate: saved.startDate, holidayEndDate: saved.endDate } : {}),
        });
        void confirmNoticesCloudSync([created, ...(notices || [])]);
      }
    } catch (err) {
      console.error('Calendar local save failed:', err);
      setFormError(LOCAL_SAVE_FAILURE_MESSAGE);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const itemRow = (item: CalendarItem) => (
    <article key={item.id} className={`${cardCls} p-4 flex items-center gap-3`}>
      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${DOT_CLS[item.kind]}`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-black text-[#1d2622] dark:text-slate-100 truncate flex items-center gap-2">
          <span className="truncate">{item.title}</span>
          {item.source === 'calendar' && isRecordUnconfirmed('calendarEvents', item.id) && <UnconfirmedBadge isBn={isBn} />}
        </p>
        <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 truncate">
          {KIND_LABEL[item.kind]}
          {item.startDate !== item.endDate ? ` · ${bnDateLong(item.startDate)} — ${bnDateLong(item.endDate)}` : ''}
          {item.source === 'exam' ? ' · পরীক্ষা থেকে' : item.source === 'notice' ? ' · নোটিশ থেকে' : ''}
          {item.description ? ` · ${item.description}` : ''}
        </p>
      </div>
      {canEdit && item.event && (
        <span className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={() => handleOpenEdit(item.event!)} aria-label="সম্পাদনা"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#7a847e] dark:text-slate-400 hover:bg-[#f3efe7] dark:hover:bg-white/5 cursor-pointer">
            <Edit2 size={15} />
          </button>
          <button type="button" onClick={() => setEventToDelete(item.id)} aria-label="মুছে ফেলুন"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#7a847e] dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer">
            <Trash2 size={15} />
          </button>
        </span>
      )}
    </article>
  );

  return (
    <div className="space-y-4">
      {pendingSchedule && (pendingSchedule.id === null || isRecordUnconfirmed(pendingSchedule.field, pendingSchedule.id)) && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 rounded-2xl text-xs font-bold flex flex-col gap-2">
          <span>{pendingSchedule.error}</span>
          {!pendingSchedule.localFailure && (
            <span>{isBn ? 'তথ্যটি এই ডিভাইসে সংরক্ষিত আছে — cloud-এ যায়নি।' : 'The record is saved on this device — it has not reached the cloud yet.'}</span>
          )}
          <button type="button" onClick={retryScheduleSave} disabled={isRetryingSchedule}
            className="self-start px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">{RETRY_LABEL}</button>
        </div>
      )}
      {scheduleSaveNote && !pendingSchedule && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-2xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{isBn ? 'এই ডিভাইসে সংরক্ষিত হয়েছে — cloud-এ যাচ্ছে…' : 'Saved on this device — syncing to cloud…'}</span>
        </div>
      )}

      {variant === 'desktop' && (
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0" style={{ backgroundColor: 'var(--color-brand, #0d9488)' }}>
            <Calendar size={20} />
          </span>
          <h2 className="text-xl font-black text-[#1d2622] dark:text-slate-100">{'একাডেমিক ক্যালেন্ডার'}</h2>
        </div>
      )}

      {canEdit && missing2027.length > 0 && (
        <section className={`${cardCls} p-4 sm:p-5 space-y-3`}>
          <h3 className="text-base font-black text-[#1d2622] dark:text-slate-100 flex items-center gap-2">
            <Calendar size={17} className="shrink-0" style={{ color: 'var(--color-brand, #0d9488)' }} />
            {isBn ? '২০২৭-এর এক দিনের ছুটি' : 'One-day holidays 2027'}
          </h3>
          <p className="text-sm font-semibold text-[#5b6660] dark:text-slate-300">
            {isBn
              ? `এক দিনের ${toBnDigits(HOLIDAYS_2027.length)}টি ছুটির মধ্যে ${toBnDigits(missing2027.length)}টি ক্যালেন্ডারে বসানো বাকি। বসালে ওই দিনগুলোতে হাজিরার বদলে আজ ছুটি দেখাবে, আর শিক্ষকদের হোমে ছুটির আগেই notice যাবে। বড় ছুটি এই বোতামে বসবে না — ক্যালেন্ডারে নিজে যোগ করুন।`
              : `${missing2027.length} of ${HOLIDAYS_2027.length} one-day holidays are not in the calendar yet. Adding them marks those days as holidays for attendance and shows teachers an advance notice. Long breaks are not added by this button — add them to the calendar yourself.`}
          </p>
          <button type="button" onClick={handleSeedHolidays2027} disabled={isSaving || !cloudHydrated}
            className="min-h-[52px] px-5 rounded-2xl text-white text-sm font-black disabled:opacity-50 cursor-pointer active:scale-[0.99] transition-transform"
            style={{ backgroundColor: 'var(--color-brand, #0d9488)' }}>
            {cloudHydrated
              ? (isBn ? '২০২৭-এর এক দিনের ছুটি বসাও' : 'Add one-day holidays 2027')
              : (isBn ? 'তথ্য লোড হচ্ছে…' : 'Loading…')}
          </button>
        </section>
      )}

      <div className={variant === 'desktop' ? 'grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start' : 'space-y-4'}>
        <section className={`${cardCls} p-4 sm:p-5`}>
          <div className="flex items-center justify-between mb-4">
            <button type="button" onClick={() => moveMonth(-1)} aria-label="আগের মাস"
              className="w-10 h-10 rounded-2xl bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform">
              <ChevronLeft size={18} />
            </button>
            <h3 className="text-lg font-black text-[#1d2622] dark:text-slate-100">
              {bnMonthYear(viewYear, viewMonth)}
            </h3>
            <button type="button" onClick={() => moveMonth(1)} aria-label="পরের মাস"
              className="w-10 h-10 rounded-2xl bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
            {WEEKDAY_LABELS_BN.map((label) => (
              <div key={label} className="text-[11px] sm:text-xs font-black text-[#8a948e] dark:text-slate-500 py-1">{label}</div>
            ))}
            {cells.map((cell, i) => {
              if (!cell.dateStr || cell.day === null) return <div key={`blank-${i}`} />;
              const isToday = cell.dateStr === today;
              const isSelected = cell.dateStr === selectedDate;
              const dayDots = [...(dots.get(cell.dateStr) || [])];
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr!)}
                  aria-label={bnDateLong(cell.dateStr)}
                  aria-pressed={isSelected}
                  className={`relative aspect-[4/5] sm:aspect-square rounded-2xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-[transform,background-color] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    cell.isFriday && !isToday ? 'border-2 border-dashed border-[#d8d2c4] dark:border-white/15 text-[#a3aba4] dark:text-slate-500' : ''
                  } ${isSelected && !isToday ? 'border-2' : ''}`}
                  style={isSelected && !isToday ? { borderColor: 'var(--color-brand, #0d9488)' } : undefined}
                >
                  <span
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-sm sm:text-base font-black tabular-nums ${
                      isToday ? 'text-white' : 'text-[#1d2622] dark:text-slate-100'
                    } ${cell.isFriday && !isToday ? 'text-[#a3aba4] dark:text-slate-500' : ''}`}
                    style={isToday ? { backgroundColor: 'var(--color-brand, #0d9488)' } : undefined}
                  >
                    {toBnDigits(cell.day)}
                  </span>
                  <span className="flex items-center gap-0.5 h-1.5">
                    {dayDots.slice(0, 3).map((kind) => (
                      <span key={kind} className={`w-1.5 h-1.5 rounded-full ${DOT_CLS[kind]}`} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-4 text-[11px] font-bold text-[#5b6660] dark:text-slate-400">
            {(Object.keys(KIND_LABEL) as CalendarDotKind[]).map((kind) => (
              <span key={kind} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${DOT_CLS[kind]}`} />{KIND_LABEL[kind]}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-3.5 rounded border-2 border-dashed border-[#d8d2c4] dark:border-white/20" />সাপ্তাহিক ছুটি
            </span>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-base font-black text-[#1d2622] dark:text-slate-100 px-1">
            {bnDateLong(selectedDate)}
            {selectedDate === today ? <span className="text-xs font-bold text-[#7a847e] dark:text-slate-400"> · আজ</span> : null}
          </h3>
          {selectedItems.length === 0 ? (
            <p className="text-sm font-semibold text-[#7a847e] dark:text-slate-400 px-1 py-2">
              {isBn ? 'এই দিনে কিছু যোগ করা নেই' : 'Nothing on this day'}
            </p>
          ) : selectedItems.map(itemRow)}
          {canEdit && (
            <button type="button" onClick={handleOpenAdd}
              className="w-full min-h-[52px] rounded-2xl border-2 border-dashed border-[#d8d2c4] dark:border-white/15 text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.99] transition-transform"
              style={{ color: 'var(--color-brand, #0d9488)' }}>
              <Plus size={17} /> যোগ করুন
            </button>
          )}
        </section>
      </div>

      {isModalOpen && canEdit && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="bg-white dark:bg-[#161d1a] rounded-t-3xl sm:rounded-3xl shadow-xl max-w-md w-full border border-[#e7e2d9] dark:border-white/10 overflow-hidden">
            <div className="text-white px-5 py-4 flex justify-between items-center" style={{ backgroundColor: 'var(--color-brand, #0d9488)' }}>
              <h3 className="font-black text-sm flex items-center gap-2">
                <Calendar size={17} />
                {editingEvent ? 'ঘটনা সম্পাদনা' : 'নতুন ঘটনা যোগ করুন'}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="বন্ধ করুন" className="text-white/85 hover:text-white p-1 rounded-lg cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <div>{formError}</div>
                </div>
              )}
              <div>
                <label className="block text-xs font-black text-[#3d4742] dark:text-slate-200 mb-1.5">ঘটনার নাম *</label>
                <input type="text" value={formState.titleBn} required autoFocus
                  onChange={e => { setFormState({ ...formState, titleBn: e.target.value }); setFormError(null); }}
                  placeholder="যেমন: পবিত্র ঈদুল ফিতর"
                  className="w-full text-sm bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl p-3 font-semibold outline-none focus:border-[var(--color-brand,#0d9488)]" />
              </div>
              <div>
                <label className="block text-xs font-black text-[#3d4742] dark:text-slate-200 mb-1.5">ধরন</label>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['HOLIDAY', 'ছুটি'], ['EXAM', 'পরীক্ষা'], ['EVENT', 'অনুষ্ঠান'],
                    ['VACATION', 'দীর্ঘ অবকাশ'], ['MEETING', 'সভা'], ['ACADEMIC_TERM', 'টার্ম'],
                  ] as [AcademicCalendarEvent['type'], string][]).map(([value, label]) => (
                    <button key={value} type="button"
                      onClick={() => setFormState({ ...formState, type: value, isHoliday: value === 'HOLIDAY' || value === 'VACATION' })}
                      className={`px-3.5 h-10 rounded-full text-xs font-black cursor-pointer border ${
                        formState.type === value
                          ? 'text-white border-transparent'
                          : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10 text-[#5b6660] dark:text-slate-300'
                      }`}
                      style={formState.type === value ? { backgroundColor: 'var(--color-brand, #0d9488)' } : undefined}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-[#3d4742] dark:text-slate-200 mb-1.5">শুরুর তারিখ</label>
                  <input type="date" value={formState.startDate} required
                    onChange={e => setFormState({ ...formState, startDate: e.target.value, endDate: formState.endDate < e.target.value ? e.target.value : formState.endDate })}
                    className="w-full text-sm bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl p-3 font-semibold outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-black text-[#3d4742] dark:text-slate-200 mb-1.5">শেষের তারিখ</label>
                  <input type="date" value={formState.endDate} required min={formState.startDate}
                    onChange={e => setFormState({ ...formState, endDate: e.target.value })}
                    className="w-full text-sm bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl p-3 font-semibold outline-none" />
                </div>
              </div>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={formState.alsoNotice}
                  onChange={e => setFormState({ ...formState, alsoNotice: e.target.checked })}
                  className="w-4 h-4 rounded cursor-pointer" />
                <span className="text-xs font-black text-[#3d4742] dark:text-slate-200">নোটিশও তৈরি করুন (সবার জন্য)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={formState.isHoliday}
                  onChange={e => setFormState({ ...formState, isHoliday: e.target.checked })}
                  className="w-4 h-4 rounded cursor-pointer" />
                <span className="text-xs font-black text-[#3d4742] dark:text-slate-200">মাদরাসা বন্ধ থাকবে (ছুটি)</span>
              </label>
              <div>
                <label className="block text-xs font-black text-[#3d4742] dark:text-slate-200 mb-1.5">বিবরণ</label>
                <textarea rows={2} value={formState.description}
                  onChange={e => setFormState({ ...formState, description: e.target.value })}
                  placeholder="অতিরিক্ত তথ্য…"
                  className="w-full text-sm bg-[#f7f5f0] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 rounded-2xl p-3 outline-none" />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setIsModalOpen(false)}
                  className="px-4 h-11 rounded-2xl border border-[#e7e2d9] dark:border-white/10 text-sm font-black cursor-pointer">বাতিল</button>
                <button type="submit" disabled={isSaving}
                  className="px-5 h-11 rounded-2xl text-white text-sm font-black disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--color-brand, #0d9488)' }}>
                  {editingEvent ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!eventToDelete}
        onClose={() => setEventToDelete(null)}
        onConfirm={() => {
          if (eventToDelete) {
            deleteCalendarEvent(eventToDelete);
            setEventToDelete(null);
          }
        }}
        title="ঘটনা মুছে ফেলবেন?"
        message="ঘটনাটি রিসাইকেল বিনে যাবে — সেখান থেকে ফিরিয়ে আনা যাবে।"
        confirmLabel="হ্যাঁ, মুছে ফেলুন"
        cancelLabel="বাতিল"
        variant="danger"
      />
    </div>
  );
};
