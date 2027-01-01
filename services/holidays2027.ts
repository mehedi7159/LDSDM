/**
 * holidays2027.ts — ২০২৭-এর ছুটির তালিকা (মেহেদির অনুমোদিত, ১ জানুয়ারি
 * ২০২৭) + ক্যালেন্ডারে বসানোর merge নিয়ম + শিক্ষকদের আগাম ছুটির notice।
 *
 * তালিকার উৎস: মাধ্যমিক ও উচ্চশিক্ষা বিভাগের সংশোধিত তালিকা
 * (২৩ ডিসেম্বর ২০২৬) ও সরকারি প্রাথমিকের তালিকা (৩০ ডিসেম্বর ২০২৬) —
 * দুটিতেই মাদ্রাসার নাম স্পষ্ট নেই; মাদ্রাসা বোর্ডের আলাদা তালিকা এলে
 * বা চাঁদ দেখায় তারিখ বদলালে ক্যালেন্ডার থেকেই সম্পাদনা/মুছে ফেলা যাবে
 * (বসানো ছুটি সাধারণ calendar event-ই, কোডে আটকে থাকে না)।
 *
 * মেহেদির নির্দেশে হিন্দুদের ছুটি এই তালিকায় নেই (সরস্বতী পূজা,
 * দোলযাত্রা, চৈত্র সংক্রান্তি, জন্মাষ্টমী, দুর্গাপূজা, লক্ষ্মীপূজা,
 * শ্যামাপূজা)। ১৪ অক্টোবর শুধু প্রবারণা পূর্ণিমা।
 * ২৬ মার্চ (শুক্রবার) সাপ্তাহিক ছুটির দিনে পড়েছে — আলাদা বসানো হয়নি।
 * ১ মে (শনিবার) সরকারি হিসাবে সাপ্তাহিক ছুটির দিনে, কিন্তু অ্যাপের
 * সাপ্তাহিক ছুটি শুধু শুক্রবার — তাই ওই দিন অ্যাপে কর্মদিবসই থাকবে;
 * শনিবার বন্ধ হলে ক্যালেন্ডারে হাতে যোগ করতে হবে।
 */
import type { AcademicCalendarEvent } from '../types/academic';
import { bnDateLong, toBnDigits } from './academicCalendarGrid';

const ev = (
  id: string,
  titleBn: string,
  type: 'HOLIDAY' | 'VACATION',
  startDate: string,
  endDate: string,
): AcademicCalendarEvent => ({
  id,
  title: titleBn,
  titleBn,
  type,
  startDate,
  endDate,
  totalDays: Math.round((Date.parse(`${endDate}T00:00:00`) - Date.parse(`${startDate}T00:00:00`)) / 86400000) + 1,
  isHoliday: true,
  description: '২০২৭-এর ছুটির তালিকা অনুযায়ী',
});

/** অনুমোদিত তালিকা — হুবহু এই তারিখগুলোই বসবে, বানানো তারিখ নয়। */
export const HOLIDAYS_2027: AcademicCalendarEvent[] = [
  // এক দিনের ছুটি
  ev('hol2027-shabe-meraj', 'শবে মেরাজ', 'HOLIDAY', '2027-01-06', '2027-01-06'),
  ev('hol2027-shabe-barat', 'শবে বরাত', 'HOLIDAY', '2027-01-24', '2027-01-24'),
  ev('hol2027-shaheed-dibosh', 'শহীদ দিবস', 'HOLIDAY', '2027-02-21', '2027-02-21'),
  // বড় ছুটি: রমজান, জুমাতুল বিদা, শবে কদর ও ঈদুল ফিতর (১৮ দিন)
  ev('hol2027-ramadan-eidul-fitr', 'রমজান, জুমাতুল বিদা, শবে কদর ও ঈদুল ফিতর', 'VACATION', '2027-02-24', '2027-03-13'),
  ev('hol2027-easter-sunday', 'ইস্টার সানডে', 'HOLIDAY', '2027-03-28', '2027-03-28'),
  ev('hol2027-boisabi', 'বৈসাবি', 'HOLIDAY', '2027-04-12', '2027-04-12'),
  ev('hol2027-bangla-noboborsho', 'বাংলা নববর্ষ', 'HOLIDAY', '2027-04-14', '2027-04-14'),
  // বড় ছুটি: ঈদুল আজহা ও গ্রীষ্মকালীন অবকাশ (১৩ দিন)
  ev('hol2027-eidul-azha-summer', 'ঈদুল আজহা ও গ্রীষ্মকালীন অবকাশ', 'VACATION', '2027-05-15', '2027-05-27'),
  ev('hol2027-ashura', 'আশুরা', 'HOLIDAY', '2027-06-16', '2027-06-16'),
  ev('hol2027-akheri-chahar-somba', 'আখেরি চাহার সোম্বা', 'HOLIDAY', '2027-07-28', '2027-07-28'),
  ev('hol2027-july-uprising', 'জুলাই গণঅভ্যুত্থান দিবস', 'HOLIDAY', '2027-08-05', '2027-08-05'),
  ev('hol2027-eid-e-miladunnabi', 'ঈদে মিলাদুন্নবী (সা.)', 'HOLIDAY', '2027-08-15', '2027-08-15'),
  ev('hol2027-fateha-e-yajdaham', 'ফাতেহা-ই-ইয়াজদাহম', 'HOLIDAY', '2027-09-13', '2027-09-13'),
  ev('hol2027-probarona-purnima', 'প্রবারণা পূর্ণিমা', 'HOLIDAY', '2027-10-14', '2027-10-14'),
  ev('hol2027-biplob-songhoti', 'জাতীয় বিপ্লব ও সংহতি দিবস', 'HOLIDAY', '2027-11-07', '2027-11-07'),
  // বড় ছুটি: শীতকালীন অবকাশ, বিজয় দিবস, বড়দিন ও শবে মেরাজ (১৫ দিন)
  ev('hol2027-winter-break', 'শীতকালীন অবকাশ, বিজয় দিবস, বড়দিন ও শবে মেরাজ', 'VACATION', '2027-12-14', '2027-12-28'),
];

const isHolidayEvent = (e: AcademicCalendarEvent): boolean =>
  !!e && (e.isHoliday || e.type === 'HOLIDAY' || e.type === 'VACATION');

/**
 * কোন ছুটিগুলো এখনো বসানো বাকি। ইতিমধ্যে আছে ধরা হয় যদি —
 * একই id থাকে, অথবা হুবহু একই তারিখ-পরিসরের ছুটি আগে থেকেই থাকে
 * (তাঁর নিজের হাতে বসানো ছুটির ডুপ্লিকেট হবে না), অথবা একই নামের
 * ছুটি ওই তারিখে আগে থেকেই থাকে। আগের কোনো ছুটি মোছা/বদলানো হয় না।
 */
export function holidays2027Missing(existing: AcademicCalendarEvent[] = []): {
  missing: AcademicCalendarEvent[];
  present: AcademicCalendarEvent[];
} {
  const list = (existing || []).filter(Boolean);
  const missing: AcademicCalendarEvent[] = [];
  const present: AcademicCalendarEvent[] = [];
  for (const item of HOLIDAYS_2027) {
    const already = list.some((e) =>
      e.id === item.id
      || (isHolidayEvent(e) && e.startDate === item.startDate && e.endDate === item.endDate)
      || (isHolidayEvent(e) && (e.titleBn || e.title) === item.titleBn
        && e.startDate <= item.endDate && item.startDate <= e.endDate));
    (already ? present : missing).push(item);
  }
  return { missing, present };
}

/** Pure merge: আগের তালিকা অক্ষত, বাকিগুলোই যোগ হয়, ডুপ্লিকেট নয়। */
export function mergeHolidays2027(existing: AcademicCalendarEvent[] = []): {
  merged: AcademicCalendarEvent[];
  added: AcademicCalendarEvent[];
} {
  const { missing } = holidays2027Missing(existing);
  return { merged: [...(existing || []), ...missing], added: missing };
}

const addDays = (dateStr: string, days: number): string => {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00`) - Date.parse(`${from}T00:00:00`)) / 86400000);

/**
 * ছুটির পরের প্রথম কর্মদিবস: শেষ দিনের পরের দিন থেকে, শুক্রবার
 * (অ্যাপের সাপ্তাহিক ছুটি) ও অন্য ছুটির দিন বাদ দিয়ে।
 */
export function reopenDateAfter(
  endDate: string,
  events: AcademicCalendarEvent[] = [],
  notices: any[] = [],
): string {
  let d = addDays(endDate, 1);
  for (let guard = 0; guard < 366; guard++) {
    const isFriday = new Date(`${d}T00:00:00`).getDay() === 5;
    const onHoliday = (events || []).some((e) =>
      isHolidayEvent(e) && d >= e.startDate && d <= e.endDate)
      || (notices || []).some((n) =>
        n && n.category === 'holiday' && n.isActive !== false
        && n.holidayStartDate && d >= n.holidayStartDate && d <= (n.holidayEndDate || n.holidayStartDate));
    if (!isFriday && !onHoliday) return d;
    d = addDays(d, 1);
  }
  return d;
}

export interface UpcomingHolidayNotice {
  title: string;
  startDate: string;
  endDate: string;
  reopenDate: string;
  /** ছুটি শুরু হতে বাকি দিন; চলমান ছুটিতে ০। */
  daysUntilStart: number;
  ongoing: boolean;
  headlineBn: string;
  bodyBn: string;
}

/** ছুটির কত দিন আগে থেকে শিক্ষকদের notice দেখাবে। */
export const HOLIDAY_NOTICE_DAYS_BEFORE = 7;

/**
 * আসন্ন/চলমান ছুটির notice — ক্যালেন্ডারের ছুটি ও ছুটির নোটিশ থেকে,
 * নতুন ব্যবস্থা নয়। ছুটি শুরুর ৭ দিন আগে থেকে ছুটি শেষ পর্যন্ত
 * দেখায়; তার আগে (দূরে) বা পেরিয়ে গেলে দেখায় না। সবচেয়ে কাছেরটাই
 * আসে (চলমান ছুটি আগে)। লেখায় শুধু আসল তথ্য: কোন ছুটি, কবে থেকে
 * কবে, কবে খুলবে।
 */
export function upcomingHolidayNotice(
  events: AcademicCalendarEvent[] = [],
  notices: any[] = [],
  today: string,
  daysBefore: number = HOLIDAY_NOTICE_DAYS_BEFORE,
): UpcomingHolidayNotice | null {
  const candidates: { title: string; startDate: string; endDate: string }[] = [];
  const seen = new Set<string>();
  const push = (title: string, startDate?: string, endDate?: string) => {
    if (!title || !startDate) return;
    const end = endDate || startDate;
    const key = `${startDate}|${end}|${title}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ title, startDate, endDate: end });
  };
  for (const e of events || []) {
    if (isHolidayEvent(e)) push(e.titleBn || e.title, e.startDate, e.endDate);
  }
  for (const n of notices || []) {
    if (n && n.category === 'holiday' && n.isActive !== false) {
      push(n.title, n.holidayStartDate, n.holidayEndDate);
    }
  }

  const inWindow = candidates
    .filter((c) => today <= c.endDate && daysBetween(today, c.startDate) <= daysBefore)
    .sort((a, b) => {
      const aOngoing = today >= a.startDate ? 0 : 1;
      const bOngoing = today >= b.startDate ? 0 : 1;
      return aOngoing - bOngoing || a.startDate.localeCompare(b.startDate);
    });
  const next = inWindow[0];
  if (!next) return null;

  const ongoing = today >= next.startDate;
  const daysUntilStart = Math.max(0, daysBetween(today, next.startDate));
  const reopenDate = reopenDateAfter(next.endDate, events, notices);
  const headlineBn = ongoing
    ? `আজ ছুটি — ${next.title}`
    : daysUntilStart === 1
      ? `আগামীকাল ছুটি — ${next.title}`
      : `${toBnDigits(daysUntilStart)} দিন পর ছুটি — ${next.title}`;
  const bodyBn = next.startDate === next.endDate
    ? `${bnDateLong(next.startDate)} মাদরাসা বন্ধ থাকবে। খুলবে ${bnDateLong(reopenDate)}।`
    : `${bnDateLong(next.startDate)} থেকে ${bnDateLong(next.endDate)} পর্যন্ত মাদরাসা বন্ধ থাকবে। খুলবে ${bnDateLong(reopenDate)}।`;

  return {
    title: next.title,
    startDate: next.startDate,
    endDate: next.endDate,
    reopenDate,
    daysUntilStart,
    ongoing,
    headlineBn,
    bodyBn,
  };
}
