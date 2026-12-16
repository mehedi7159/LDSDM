/**
 * academicCalendarGrid.ts — pure month-grid + dot logic for the
 * academic calendar (desktop + mobile share it). Week starts শনিবার,
 * শুক্রবার is the weekly holiday. Calendar events are editable;
 * exams and holiday notices only contribute read-only dots/items.
 */
import type { AcademicCalendarEvent } from '../types/academic';

export type CalendarDotKind = 'holiday' | 'exam' | 'event' | 'other';

export interface CalendarItem {
  id: string;
  title: string;
  kind: CalendarDotKind;
  source: 'calendar' | 'exam' | 'notice';
  readOnly: boolean;
  startDate: string;
  endDate: string;
  description?: string;
  event?: AcademicCalendarEvent;
}

export const WEEKDAY_LABELS_BN = ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র'];
const MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

export const toBnDigits = (value: number | string): string =>
  String(value).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

const pad = (n: number) => String(n).padStart(2, '0');
export const dateStrOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const todayStr = (): string => {
  const n = new Date();
  return dateStrOf(n.getFullYear(), n.getMonth(), n.getDate());
};

export interface MonthCell { dateStr: string | null; day: number | null; isFriday: boolean }

/** Sat-first month grid with leading blanks. month is 0-based. */
export function buildMonthGrid(year: number, month: number): MonthCell[] {
  const firstDow = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
  const leading = (firstDow + 1) % 7; // columns before শনিবার-start
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: MonthCell[] = Array.from({ length: leading }, () => ({ dateStr: null, day: null, isFriday: false }));
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ dateStr: dateStrOf(year, month, d), day: d, isFriday: new Date(year, month, d).getDay() === 5 });
  }
  return cells;
}

export const bnMonthYear = (year: number, month: number): string =>
  `${MONTHS_BN[month]} ${toBnDigits(year)}`;

export function bnDateLong(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${toBnDigits(d)} ${MONTHS_BN[m - 1]} ${toBnDigits(y)}`;
}

export function eventDotKind(type: string, isHoliday?: boolean): CalendarDotKind {
  if (isHoliday || type === 'HOLIDAY' || type === 'VACATION') return 'holiday';
  if (type === 'EXAM') return 'exam';
  if (type === 'EVENT') return 'event';
  return 'other';
}

const inRange = (dateStr: string, start?: string, end?: string): boolean =>
  !!start && dateStr >= start && dateStr <= (end || start);

/** Everything shown for one day: calendar events + exams + holiday notices. */
export function itemsOnDate(
  events: AcademicCalendarEvent[] = [],
  exams: any[] = [],
  notices: any[] = [],
  dateStr: string,
): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const ev of events || []) {
    if (inRange(dateStr, ev.startDate, ev.endDate)) {
      items.push({
        id: ev.id, title: ev.titleBn || ev.title, kind: eventDotKind(ev.type, ev.isHoliday),
        source: 'calendar', readOnly: false, startDate: ev.startDate, endDate: ev.endDate,
        description: ev.description, event: ev,
      });
    }
  }
  for (const ex of exams || []) {
    if (inRange(dateStr, ex.startDate, ex.endDate)) {
      items.push({
        id: `exam-${ex.id}`, title: ex.nameBn || ex.name, kind: 'exam', source: 'exam',
        readOnly: true, startDate: ex.startDate, endDate: ex.endDate || ex.startDate,
      });
    }
  }
  for (const n of notices || []) {
    if (n.category === 'holiday' && n.isActive !== false && inRange(dateStr, n.holidayStartDate, n.holidayEndDate)) {
      items.push({
        id: `notice-${n.id}`, title: n.title, kind: 'holiday', source: 'notice',
        readOnly: true, startDate: n.holidayStartDate, endDate: n.holidayEndDate || n.holidayStartDate,
      });
    }
  }
  return items;
}

/** dateStr -> set of dot kinds present that day, for one month. */
export function dotsForMonth(
  events: AcademicCalendarEvent[] = [],
  exams: any[] = [],
  notices: any[] = [],
  year: number,
  month: number,
): Map<string, Set<CalendarDotKind>> {
  const map = new Map<string, Set<CalendarDotKind>>();
  for (const cell of buildMonthGrid(year, month)) {
    if (!cell.dateStr) continue;
    const kinds = new Set(itemsOnDate(events, exams, notices, cell.dateStr).map((i) => i.kind));
    if (kinds.size > 0) map.set(cell.dateStr, kinds);
  }
  return map;
}

export interface UpcomingItem extends CalendarItem { daysLeft: number }

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00`) - Date.parse(`${from}T00:00:00`)) / 86400000);

/** Next items starting within `withinDays` (ongoing counts as 0), soonest first. */
export function upcomingItems(
  events: AcademicCalendarEvent[] = [],
  exams: any[] = [],
  notices: any[] = [],
  fromDate: string,
  withinDays = 30,
): UpcomingItem[] {
  const seen = new Set<string>();
  const out: UpcomingItem[] = [];
  for (let offset = 0; offset <= withinDays; offset++) {
    const d = new Date(`${fromDate}T00:00:00`);
    d.setDate(d.getDate() + offset);
    const dateStr = dateStrOf(d.getFullYear(), d.getMonth(), d.getDate());
    for (const item of itemsOnDate(events, exams, notices, dateStr)) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ ...item, daysLeft: Math.max(0, daysBetween(fromDate, item.startDate)) });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.startDate.localeCompare(b.startDate));
}

/** Holiday covering a date, from a calendar event or a holiday notice. */
export function holidayOnDate(
  events: AcademicCalendarEvent[] = [],
  notices: any[] = [],
  dateStr: string,
): { title: string; source: 'calendar' | 'notice' } | null {
  const ev = (events || []).find(e =>
    (e.isHoliday || e.type === 'HOLIDAY' || e.type === 'VACATION') && inRange(dateStr, e.startDate, e.endDate));
  if (ev) return { title: ev.titleBn || ev.title, source: 'calendar' };
  const n = (notices || []).find(x =>
    x.category === 'holiday' && x.isActive !== false && inRange(dateStr, x.holidayStartDate, x.holidayEndDate));
  if (n) return { title: n.title, source: 'notice' };
  return null;
}
