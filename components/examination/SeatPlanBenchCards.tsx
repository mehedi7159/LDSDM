import React from 'react';
import { formatNumber, getStudentRoll } from '../../services/utils';
import type { SeatPlanResult } from '../../types/seatPlan';
import type { Exam, Student } from '../../types';

/**
 * সিট প্ল্যান — বেঞ্চ কার্ড, প্রিন্ট ভিউ (Job S4, plan §২.৪)।
 *
 * S2-এর প্রিভিউ (S1 ইঞ্জিনের আউটপুট) থেকেই ছাপা হয় — নতুন করে
 * হিসাব করা হয় না, কিছু সেভ হয় না। বসা প্রত্যেক ছাত্রের একটা
 * কার্ড (নাম, রোল, Student ID, শ্রেণি, রুম, বেঞ্চ, সিট) —
 * "জায়গা হয়নি" ছাত্রের কার্ড হয় না। কার্ড রুম → বেঞ্চ → সিট
 * ক্রমে সাজানো, যাতে কেটে বেঞ্চে লাগাতে সুবিধা হয়।
 * প্রিন্ট কালো-সাদা: ভরা রঙের ব্যাজ/হেডার নেই; কার্ডে কাটার
 * দাগ (dashed border); এক পাতায় ৮ কার্ড (২ কলাম × ৪ সারি),
 * কার্ড মাঝখানে কাটা পড়ে না (`print:break-inside-avoid` +
 * কোডে পাতা ভাগ করা)।
 */

export interface SeatPlanBenchCardsProps {
  exam: Exam;
  preview: SeatPlanResult;
  studentById: Map<string, Student>;
  classLabelById: Map<string, string>;
  sectionLabelById: Map<string, string>;
  displayName: (s: Student) => string;
  isBn: boolean;
  schoolName: string;
}

/** এক A4 পাতায় সর্বোচ্চ কার্ড — ২ কলাম × ৪ সারি (৯৭mm × ৬২mm কার্ড)। */
export const BENCH_CARDS_PER_PAGE = 8;

interface BenchCardData {
  studentId: string;
  classId: string;
  roomNo: string;
  benchNo: number;
  seatNo: number;
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function SeatPlanBenchCards(props: SeatPlanBenchCardsProps) {
  const { exam, preview, studentById, classLabelById, sectionLabelById, displayName, isBn, schoolName } = props;
  const fmt = (n: number) => formatNumber(n, isBn ? 'bn' : 'en');
  const examTitle = isBn ? exam.nameBn || exam.name : exam.name;

  // বসা ছাত্রের কার্ড — রুম → বেঞ্চ → সিট ক্রমে (ইঞ্জিনের আউটপুটের ক্রমই)।
  const cards: BenchCardData[] = [];
  for (const room of preview.rooms) {
    for (const bench of room.benches) {
      for (const seat of bench.seats) {
        cards.push({
          studentId: seat.studentId,
          classId: seat.classId,
          roomNo: room.roomNo,
          benchNo: bench.benchNo,
          seatNo: seat.seatNo,
        });
      }
    }
  }
  const pages = chunk(cards, BENCH_CARDS_PER_PAGE);

  return (
    <div className="space-y-4">
      {pages.map((page, pageIdx) => (
        <section
          key={pageIdx}
          className="a4-sheet-page bg-white border border-slate-200 rounded-3xl p-5 print:rounded-none print:border-slate-800 print:shadow-none"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-2">
            <span className="text-xs font-bold text-slate-900">
              {examTitle} — {isBn ? 'বেঞ্চ কার্ড' : 'Bench Cards'}
            </span>
            <span className="text-xs font-bold text-slate-900">
              {isBn ? 'পাতা' : 'Page'} {fmt(pageIdx + 1)}/{fmt(pages.length)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-[4mm]">
            {page.map((card) => {
              const st = studentById.get(card.studentId);
              if (!st) return null;
              const classLabel = classLabelById.get(card.classId) || st.classLevel || '—';
              const sectionLabel = st.sectionId
                ? sectionLabelById.get(st.sectionId)
                : undefined;
              return (
                <div
                  key={card.studentId}
                  className="border border-dashed border-slate-800 rounded-lg bg-white p-2 flex flex-col print:break-inside-avoid h-[62mm]"
                >
                  <div className="text-center">
                    <div className="text-[9px] font-bold text-slate-600 leading-tight">
                      {schoolName}
                    </div>
                    <div className="text-[10px] font-bold text-slate-800 leading-tight">
                      {examTitle}
                    </div>
                  </div>
                  <div className="text-xl font-black text-slate-900 text-center leading-tight break-words mt-1">
                    {displayName(st)}
                  </div>
                  <div className="text-2xl font-black text-slate-900 text-center leading-tight">
                    {isBn ? 'রোল' : 'Roll'} {getStudentRoll(st) || '—'}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600 text-center leading-tight">
                    {classLabel}
                    {sectionLabel ? ` (${sectionLabel})` : ''} · ID:{' '}
                    {String(st.studentId || '').trim() || '—'}
                  </div>
                  <div className="mt-auto grid grid-cols-3 border-t-2 border-slate-900 pt-1 text-center">
                    <div>
                      <div className="text-[9px] font-bold text-slate-500">
                        {isBn ? 'রুম' : 'Room'}
                      </div>
                      <div className="text-xl font-black text-slate-900 leading-none">
                        {card.roomNo}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-bold text-slate-500">
                        {isBn ? 'বেঞ্চ' : 'Bench'}
                      </div>
                      <div className="text-xl font-black text-slate-900 leading-none">
                        {fmt(card.benchNo)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] font-bold text-slate-500">
                        {isBn ? 'সিট' : 'Seat'}
                      </div>
                      <div className="text-xl font-black text-slate-900 leading-none">
                        {fmt(card.seatNo)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
