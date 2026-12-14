import type { ClassFeeStructure, SchoolClass, Student } from '../types';
import type { FeeTypeDef } from './feeTypes';
import { monthlyExpectedFor } from './studentDuesService';
import { hasFeeArrangement } from './studentFeeArrangement';

export interface ClassAverageTuition {
  classLevel: string;
  /** Rounded average monthly payable in this class (taka). */
  average: number;
  countedStudents: number;
  totalMonthly: number;
}

export interface AverageTuitionFee {
  /** Rounded average monthly tuition per counted student (taka), 0 when none. */
  average: number;
  /** Sum of monthly payable over counted students — expected tuition per month. */
  totalMonthly: number;
  /** Active students with a payable fee > 0 — the average's denominator. */
  countedStudents: number;
  activeStudents: number;
  /** Active, payable 0 because of a full waiver/fund arrangement. */
  waivedStudents: number;
  /** Active, payable 0 with no arrangement — fee simply not set. */
  unsetStudents: number;
  /** Classes with at least one counted student, in SchoolClass.order. */
  byClass: ClassAverageTuition[];
  minClass: ClassAverageTuition | null;
  maxClass: ClassAverageTuition | null;
}

/**
 * Live average monthly tuition fee. Uses monthlyExpectedFor — the same
 * hook dues use (arrangement payable, else per-student override, else
 * class structure) — so this figure can never disagree with বকেয়া.
 * Only active students count; a 0 payable (unset fee or full waiver)
 * is excluded from the average and reported separately, never averaged
 * in as a silent zero.
 */
export function averageTuitionFee(
  students: Student[],
  feeStructures: ClassFeeStructure[],
  feeTypes?: FeeTypeDef[],
  classes?: SchoolClass[]
): AverageTuitionFee {
  const orderOf = new Map<string, number>();
  (classes || []).forEach(c => { if (c.name && !orderOf.has(c.name)) orderOf.set(c.name, c.order ?? 0); });

  let activeStudents = 0;
  let waivedStudents = 0;
  let unsetStudents = 0;
  const perClass = new Map<string, { total: number; counted: number }>();

  for (const student of students || []) {
    const active = (student.status === 'Active' || student.status === 'active') && !student.isFormer;
    if (!active) continue;
    activeStudents++;
    const payable = monthlyExpectedFor(student, feeStructures || [], feeTypes);
    if (!(payable > 0)) {
      if (hasFeeArrangement(student)) waivedStudents++;
      else unsetStudents++;
      continue;
    }
    const key = student.classLevel || '—';
    const row = perClass.get(key) || { total: 0, counted: 0 };
    row.total += payable;
    row.counted++;
    perClass.set(key, row);
  }

  const byClass: ClassAverageTuition[] = [...perClass.entries()]
    .map(([classLevel, row]) => ({
      classLevel,
      average: Math.round(row.total / row.counted),
      countedStudents: row.counted,
      totalMonthly: row.total,
    }))
    .sort((a, b) =>
      (orderOf.get(a.classLevel) ?? Number.MAX_SAFE_INTEGER)
      - (orderOf.get(b.classLevel) ?? Number.MAX_SAFE_INTEGER)
      || a.classLevel.localeCompare(b.classLevel));

  const countedStudents = byClass.reduce((sum, c) => sum + c.countedStudents, 0);
  const totalMonthly = byClass.reduce((sum, c) => sum + c.totalMonthly, 0);
  const byAverage = [...byClass].sort((a, b) => a.average - b.average);

  return {
    average: countedStudents > 0 ? Math.round(totalMonthly / countedStudents) : 0,
    totalMonthly,
    countedStudents,
    activeStudents,
    waivedStudents,
    unsetStudents,
    byClass,
    minClass: byAverage[0] ?? null,
    maxClass: byAverage[byAverage.length - 1] ?? null,
  };
}
