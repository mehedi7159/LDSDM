import React, { useMemo } from 'react';
import type { ClassFeeStructure, SchoolClass, Student } from '../../types';
import type { FeeTypeDef } from '../../services/feeTypes';
import { averageTuitionFee } from '../../services/averageTuitionFee';
import { formatBanglaNumber } from '../../services/utils';

interface AverageTuitionFeeCardProps {
  students: Student[];
  feeStructures: ClassFeeStructure[];
  feeTypes?: FeeTypeDef[];
  classes?: SchoolClass[];
  language: 'en' | 'bn';
  /** Card shell classes — mobile passes its premium token, desktop its own. */
  shellClassName?: string;
}

/**
 * গড় মাসিক বেতন — live average tuition fee with class-wise mini bars.
 * One component for mobile হিসাব ও ফি and desktop FinanceOverview so the
 * figure and the look stay identical. Pure CSS bars in the accent colour.
 */
export const AverageTuitionFeeCard: React.FC<AverageTuitionFeeCardProps> = ({
  students,
  feeStructures,
  feeTypes,
  classes,
  language,
  shellClassName = 'bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_2px_rgba(20,32,29,0.04)]',
}) => {
  const isBn = language === 'bn';
  const num = (n: number) => (isBn ? formatBanglaNumber(n.toLocaleString('en-IN')) : n.toLocaleString('en-IN'));
  const data = useMemo(
    () => averageTuitionFee(students || [], feeStructures || [], feeTypes, classes),
    [students, feeStructures, feeTypes, classes]
  );
  const maxAverage = data.maxClass?.average || 0;

  return (
    <section className={`${shellClassName} p-5 space-y-4`} aria-label={isBn ? 'গড় মাসিক বেতন' : 'Average monthly tuition fee'}>
      <div className="text-center space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400">
          {isBn ? 'গড় মাসিক বেতন' : 'Average monthly tuition'}
        </p>
        {data.countedStudents > 0 ? (
          <>
            <p className="text-[34px] leading-none font-black tabular-nums tracking-tight text-[#14201d] dark:text-white">
              ৳{num(data.average)}
              <span className="text-[13px] font-bold text-[#7a847e] dark:text-slate-400"> {isBn ? '/ শিক্ষার্থী' : '/ student'}</span>
            </p>
            <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
              {isBn
                ? `ফি নির্ধারিত ${num(data.countedStudents)} জন · মাসে মোট প্রত্যাশিত ৳${num(data.totalMonthly)}`
                : `${num(data.countedStudents)} students with fee set · ৳${num(data.totalMonthly)} expected monthly`}
              {data.waivedStudents > 0 && (isBn ? ` · সম্পূর্ণ ছাড় ${num(data.waivedStudents)} জন` : ` · ${num(data.waivedStudents)} full waiver`)}
              {data.unsetStudents > 0 && (isBn ? ` · ফি নির্ধারণ নেই ${num(data.unsetStudents)} জন` : ` · ${num(data.unsetStudents)} fee not set`)}
            </p>
          </>
        ) : (
          <p className="text-[13px] font-semibold text-[#7a847e] dark:text-slate-400 py-2">
            {isBn ? 'কোনো শিক্ষার্থীর ফি নির্ধারণ করা নেই' : 'No student fee set yet'}
          </p>
        )}
      </div>

      {data.byClass.length > 0 && (
        <div className="space-y-2">
          {data.byClass.map(row => (
            <div key={row.classLevel} className="flex items-center gap-2.5">
              <span className="w-[74px] shrink-0 truncate text-[11px] font-bold text-[#5b6478] dark:text-slate-300">
                {row.classLevel}
              </span>
              <span className="flex-1 h-2.5 rounded-full bg-[var(--color-brand-light)] dark:bg-white/[0.07] overflow-hidden">
                <span
                  className="block h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${maxAverage > 0 ? Math.max(4, Math.round((row.average / maxAverage) * 100)) : 0}%`,
                    backgroundColor: 'var(--color-brand)',
                  }}
                />
              </span>
              <span className="w-[64px] shrink-0 text-right text-[11px] font-black tabular-nums text-[#14201d] dark:text-white">
                ৳{num(row.average)}
              </span>
            </div>
          ))}
          {data.minClass && data.maxClass && data.minClass.classLevel !== data.maxClass.classLevel && (
            <p className="pt-1 text-center text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
              {isBn
                ? `সবচেয়ে কম ${data.minClass.classLevel} ৳${num(data.minClass.average)} · সবচেয়ে বেশি ${data.maxClass.classLevel} ৳${num(data.maxClass.average)}`
                : `Lowest ${data.minClass.classLevel} ৳${num(data.minClass.average)} · Highest ${data.maxClass.classLevel} ৳${num(data.maxClass.average)}`}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
