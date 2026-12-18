import React from 'react';

// The one standard segmented control for filter / view switches across the
// app: a wrapping pill group (never a horizontal scroll row), slate track,
// white active pill with teal text. Behaviour is the caller's: same option
// ids flow back through onChange, so swapping an old select or button row
// for this component changes looks only, never what a choice does.
export interface SegmentedOption {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
  title?: string;
}

export const SegmentedControl: React.FC<{
  options: SegmentedOption[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  // Mobile filter rows: full width, equal segments, accent active pill.
  stretch?: boolean;
}> = ({ options, value, onChange, ariaLabel, stretch }) => {
  return (
    <div
      data-segmented
      role="group"
      aria-label={ariaLabel}
      className={stretch
        ? 'flex w-full items-center gap-1 rounded-2xl bg-[#efeadf] dark:bg-white/[0.06] border border-[#e7e2d9] dark:border-white/[0.07] p-1'
        : 'inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1'}
    >
      {options.map(opt => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.title}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={stretch
              ? `flex-1 min-w-0 min-h-[40px] px-2 rounded-xl text-[12px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-[0.98] transition-[transform,background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)] ${
                  active
                    ? 'brand-flat text-white shadow-[0_6px_16px_rgba(20,32,29,0.16)]'
                    : 'text-[#5b6478] dark:text-slate-300'
                }`
              : `px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
            {opt.badge !== undefined && (
              <span className={`text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full shrink-0 ${
                stretch && active
                  ? 'bg-white/25 text-white'
                  : active
                    ? 'bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                    : 'bg-white/70 dark:bg-white/10 text-[#7a847e] dark:text-slate-300'
              }`}>
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
