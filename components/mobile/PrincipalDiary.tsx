/**
 * অধ্যক্ষ ডায়েরি — premium mobile page (15 Dec 2026).
 * Renders the rule-based diary from services/principalDiary: today's
 * to-dos first (priority chips, tap opens the module via onDoor),
 * then তথ্যভিত্তিক পরামর্শ — plainly labelled as data-based rules,
 * never dressed up as AI. Same premium tokens as StaffMobileApp
 * (warm page, white/dark cards, hairline, var(--color-brand)).
 */
import React from 'react';
import {
  Award, Bell, BookOpen, CalendarDays, CheckCircle2, ChevronRight, ClipboardList,
  GraduationCap, LayoutGrid, Lightbulb, UserCheck, Users, Wallet,
} from 'lucide-react';
import type {
  PrincipalDiary as PrincipalDiaryData,
  PrincipalDiaryDoor,
  PrincipalDiaryPriority,
} from '../../services/principalDiary';
import { toBengali } from '../../services/utils';

export interface PrincipalDiarySummaryItem {
  labelBn: string;
  /** Pre-formatted (Bengali digits) by the caller from real data. */
  valueBn: string;
}

export interface PrincipalDiaryProps {
  diary: PrincipalDiaryData;
  onDoor: (door: PrincipalDiaryDoor) => void;
  /** Optional headline numbers (students, dues, …) — caller-formatted. */
  summary?: PrincipalDiarySummaryItem[];
  /** e.g. 'মঙ্গলবার, ১৫ ডিসেম্বর ২০২৬' — caller-formatted. */
  dateLabelBn?: string;
}

const cardCls = 'bg-white dark:bg-[#161d1a] border border-[#e7e2d9] dark:border-white/[0.07] rounded-[20px] shadow-[0_1px_2px_rgba(20,32,29,0.04)]';
const sectionLabelCls = 'text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400';

const DOOR_ICON: Record<PrincipalDiaryDoor, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  attendance: ClipboardList,
  leaves: CalendarDays,
  admissions: GraduationCap,
  staff: UserCheck,
  exams: BookOpen,
  marks: BookOpen,
  dues: Wallet,
  finance: Wallet,
  students: Users,
  teachers: Users,
  seatplan: LayoutGrid,
  notices: Bell,
  routine: CalendarDays,
  evaluation: Award,
  calendar: CalendarDays,
};

const PRIORITY_CHIP: Record<PrincipalDiaryPriority, { labelBn: string; cls: string }> = {
  urgent: { labelBn: 'জরুরি', cls: 'bg-[#fee2e2] text-[#b91c1c] dark:bg-rose-500/15 dark:text-rose-300' },
  high: { labelBn: 'গুরুত্বপূর্ণ', cls: 'bg-[#fef3c7] text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300' },
  normal: { labelBn: 'করণীয়', cls: 'bg-[var(--color-brand-light)] text-[var(--color-brand)] dark:bg-white/5' },
  low: { labelBn: 'পরে হলেও চলবে', cls: 'bg-[#faf8f4] text-[#7a847e] dark:bg-white/5 dark:text-slate-400' },
};

export function PrincipalDiary({ diary, onDoor, summary, dateLabelBn }: PrincipalDiaryProps) {
  const { todos, suggestions } = diary;
  return (
    <div className="px-4 pt-4 pb-8 space-y-5 text-[#14201d] dark:text-[#e8ece9]">
      <header>
        <h2 className="text-[20px] font-extrabold tracking-tight">অধ্যক্ষ ডায়েরি</h2>
        <p className="mt-0.5 text-[13px] font-semibold text-[#7a847e] dark:text-slate-400">
          {dateLabelBn ? `${dateLabelBn} · ` : ''}আজকের কাজ লাইভ তথ্য থেকে সাজানো
        </p>
      </header>

      {summary && summary.length > 0 && (
        <div className={`${cardCls} grid grid-cols-3 divide-x divide-[#e7e2d9] dark:divide-white/[0.07] overflow-hidden`}>
          {summary.slice(0, 3).map(item => (
            <div key={item.labelBn} className="px-2 py-3.5 text-center min-w-0">
              <p className="text-[clamp(13px,4vw,17px)] leading-tight font-extrabold tabular-nums tracking-tight whitespace-nowrap">{item.valueBn}</p>
              <p className="mt-1 text-[11px] font-bold text-[#7a847e] dark:text-slate-400 truncate">{item.labelBn}</p>
            </div>
          ))}
        </div>
      )}

      <section aria-label="আজকের কাজ">
        <div className="flex items-baseline justify-between px-1">
          <h3 className={sectionLabelCls}>আজকের কাজ</h3>
          {todos.length > 0 && (
            <span className="text-[12px] font-bold text-[var(--color-brand)] tabular-nums">
              {toBengali(todos.length)}টি বাকি
            </span>
          )}
        </div>

        {todos.length === 0 ? (
          <div className={`${cardCls} mt-2 px-5 py-8 text-center`}>
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]">
              <CheckCircle2 size={24} strokeWidth={2} />
            </span>
            <p className="mt-3 text-[16px] font-extrabold">সব কাজ শেষ</p>
            <p className="mt-1 text-[13px] font-semibold text-[#7a847e] dark:text-slate-400">
              লাইভ তথ্যে এখন কোনো বকেয়া কাজ দেখা যাচ্ছে না।
            </p>
          </div>
        ) : (
          <ul className="mt-2 space-y-2.5">
            {todos.map(todo => {
              const Icon = DOOR_ICON[todo.door];
              const chip = PRIORITY_CHIP[todo.priority];
              return (
                <li key={todo.id}>
                  <button
                    type="button"
                    onClick={() => onDoor(todo.door)}
                    className={`${cardCls} w-full min-h-[44px] px-4 py-3.5 flex items-start gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]`}
                  >
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-brand-light)] dark:bg-white/5 text-[var(--color-brand)]">
                      <Icon size={19} strokeWidth={2.1} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-extrabold leading-snug">{todo.titleBn}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${chip.cls}`}>{chip.labelBn}</span>
                        {todo.count !== undefined && (
                          <span className="rounded-full bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 px-2 py-0.5 text-[11px] font-black tabular-nums">
                            {toBengali(todo.count)}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block text-[13px] font-semibold leading-relaxed text-[#5b6478] dark:text-slate-400">
                        {todo.detailBn}
                      </span>
                    </span>
                    <ChevronRight size={18} className="mt-1 shrink-0 text-[#b6bdb8] dark:text-slate-500" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {suggestions.length > 0 && (
        <section aria-label="তথ্যভিত্তিক পরামর্শ">
          <div className="px-1">
            <h3 className={sectionLabelCls}>তথ্যভিত্তিক পরামর্শ</h3>
            <p className="mt-1 text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
              লাইভ তথ্যের উপর নিয়মভিত্তিক হিসাব — প্রতিটি পরামর্শের পেছনের সংখ্যা দেওয়া আছে।
            </p>
          </div>
          <ul className="mt-2 space-y-2.5">
            {suggestions.map(suggestion => (
              <li key={suggestion.id}>
                <button
                  type="button"
                  onClick={() => onDoor(suggestion.door)}
                  className="w-full min-h-[44px] rounded-[20px] border border-dashed border-[#d8d2c4] dark:border-white/15 bg-[#faf8f4] dark:bg-white/[0.03] px-4 py-3.5 flex items-start gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]"
                >
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-[var(--color-brand)]">
                    <Lightbulb size={19} strokeWidth={2.1} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-extrabold leading-snug">{suggestion.titleBn}</span>
                    <span className="mt-1 block text-[13px] font-semibold leading-relaxed text-[#5b6478] dark:text-slate-400">
                      {suggestion.detailBn}
                    </span>
                  </span>
                  <ChevronRight size={18} className="mt-1 shrink-0 text-[#b6bdb8] dark:text-slate-500" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default PrincipalDiary;
