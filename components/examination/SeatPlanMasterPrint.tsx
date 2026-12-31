import React from 'react';
import { formatNumber, getStudentRoll } from '../../services/utils';
import { DEFAULT_SEATS_PER_BENCH } from '../../services/seatPlanService';
import type { ExamRoom, SeatPlanResult } from '../../types/seatPlan';
import type { Exam, Student } from '../../types';

/**
 * সিট প্ল্যান — টিচার মাস্টার কপি, প্রিন্ট ভিউ (Job S3, plan §২.৩)।
 *
 * S2-এর প্রিভিউ (S1 ইঞ্জিনের আউটপুট) থেকেই ছাপা হয় — নতুন করে
 * হিসাব করা হয় না, কিছু সেভ হয় না। প্রিন্টে শুধু এই ভিউ আসে
 * (SeatPlanManager-এর সেটআপ + প্রিভিউ `print:hidden`)।
 * প্রিন্ট কালো-সাদা: ভরা রঙের ব্যাজ/হেডার নেই; A4 পাতা
 * (`.a4-sheet-page`) + বেঞ্চ chunking — কোনো পাতা কাটা পড়ে না।
 * কেউ বসেনি এমন রুমের পাতা ছাপা হয় না — সারাংশে ০ দেখা যায়
 * (কাগজ বাঁচে); সারাংশের নিচে সেটা লেখা থাকে।
 */

export interface SeatPlanMasterPrintProps {
  exam: Exam;
  preview: SeatPlanResult;
  rooms: ExamRoom[];
  studentById: Map<string, Student>;
  classLabelById: Map<string, string>;
  displayName: (s: Student) => string;
  isBn: boolean;
  schoolName: string;
  schoolAddress?: string;
}

/** এক A4 পাতায় সর্বোচ্চ বেঞ্চ — হেডার + সইয়ের লাইনসহ ২৯৭mm-এ ধরে। */
export const MASTER_PRINT_BENCHES_PER_PAGE = 16;
/** "জায়গা হয়নি" পাতায় সর্বোচ্চ সারি। */
export const MASTER_PRINT_UNSEATED_PER_PAGE = 24;

function formatExamDate(value: string | undefined, isBn: boolean): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function SeatPlanMasterPrint(props: SeatPlanMasterPrintProps) {
  const { exam, preview, rooms, studentById, classLabelById, displayName, isBn, schoolName, schoolAddress } = props;
  const fmt = (n: number) => formatNumber(n, isBn ? 'bn' : 'en');
  const examTitle = isBn ? exam.nameBn || exam.name : exam.name;
  const startText = formatExamDate(exam.startDate, isBn);
  const endText = formatExamDate(exam.endDate, isBn);
  const dateText =
    startText && endText && startText !== endText
      ? `${startText} – ${endText}`
      : startText || endText;
  const printDate = new Date().toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const seatsPerBenchFor = (roomNo: string): number => {
    const cfg = rooms.find((r) => r.roomNo === roomNo);
    return cfg?.seatsPerBench ?? DEFAULT_SEATS_PER_BENCH;
  };
  const configuredFor = (roomNo: string): { benches: number; seats: number } => {
    const cfg = rooms.find((r) => r.roomNo === roomNo);
    const benches = cfg?.benches ?? 0;
    const seats = benches * (cfg?.seatsPerBench ?? DEFAULT_SEATS_PER_BENCH);
    return { benches, seats };
  };

  // ছাপার রুম — কেউ বসেনি এমন রুমের পাতা ছাপা হয় না।
  const printableRooms = preview.rooms.filter((r) => r.benches.length > 0);
  const emptyRooms = preview.rooms.filter((r) => r.benches.length === 0);
  const hasUnseated = preview.unseated.length > 0;
  const unseatedPages = chunk(preview.unseated, MASTER_PRINT_UNSEATED_PER_PAGE);

  const seatCell = (roomNo: string, benchNo: number, seatNo: number) => {
    const room = preview.rooms.find((r) => r.roomNo === roomNo);
    const seat = room?.benches.find((b) => b.benchNo === benchNo)?.seats.find((s) => s.seatNo === seatNo);
    if (!seat) {
      return (
        <td key={seatNo} className="border border-slate-800 px-2 py-1.5 text-center text-slate-400">
          —
        </td>
      );
    }
    const st = studentById.get(seat.studentId);
    if (!st) {
      return (
        <td key={seatNo} className="border border-slate-800 px-2 py-1.5 text-center text-slate-400">
          —
        </td>
      );
    }
    const classLabel = classLabelById.get(seat.classId) || st.classLevel || '—';
    return (
      <td key={seatNo} className="border border-slate-800 px-2 py-1.5 align-top">
        <div className="text-xs font-bold text-slate-900 leading-tight">{displayName(st)}</div>
        <div className="text-[10px] text-slate-600 font-semibold leading-tight">
          {isBn ? 'রোল' : 'Roll'} {getStudentRoll(st) || '—'} · {classLabel}
        </div>
        <div className="text-[10px] text-slate-500 font-semibold leading-tight">
          ID: {String(st.studentId || '').trim() || '—'}
        </div>
      </td>
    );
  };

  return (
    <div className="space-y-4">
      {/* সারাংশ পাতা (প্রথমে) */}
      <section className="a4-sheet-page bg-white border border-slate-200 rounded-3xl p-5 print:rounded-none print:border-slate-800 print:shadow-none">
        <div className="text-center border-b-2 border-slate-900 pb-3">
          <h2 className="text-xl font-black text-slate-900 leading-tight">{schoolName}</h2>
          {schoolAddress && <p className="text-xs text-slate-600 font-medium">{schoolAddress}</p>}
          <p className="text-sm font-bold text-slate-900 mt-2">
            {examTitle} — {isBn ? 'সিট প্ল্যান (মাস্টার কপি)' : 'Seat Plan (Master Copy)'}
          </p>
          {dateText && <p className="text-xs text-slate-600 font-semibold">{dateText}</p>}
        </div>

        <div className="grid grid-cols-3 gap-2 mt-4">
          {[
            { label: isBn ? 'মোট ছাত্র' : 'Students', value: preview.totals.students },
            { label: isBn ? 'আসন পেয়েছে' : 'Seated', value: preview.totals.seated },
            { label: isBn ? 'জায়গা হয়নি' : 'Unseated', value: preview.totals.unseated },
            { label: isBn ? 'মোট রুম' : 'Rooms', value: preview.totals.rooms },
            { label: isBn ? 'মোট বেঞ্চ' : 'Benches', value: preview.totals.benches },
            { label: isBn ? 'মোট আসন' : 'Seats', value: preview.totals.seats },
          ].map((tile) => (
            <div
              key={tile.label}
              className="border border-slate-800 rounded-xl px-3 py-2 text-center print:bg-white"
            >
              <div className="text-[11px] text-slate-600 font-semibold">{tile.label}</div>
              <div className="text-xl font-black text-slate-900">{fmt(tile.value)}</div>
            </div>
          ))}
        </div>

        <table className="w-full border-collapse border border-slate-800 mt-4">
          <thead>
            <tr className="bg-slate-100 print:bg-white">
              <th className="border border-slate-800 px-2 py-1.5 text-left text-xs font-bold text-slate-900">
                {isBn ? 'রুম' : 'Room'}
              </th>
              <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                {isBn ? 'বেঞ্চ' : 'Benches'}
              </th>
              <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                {isBn ? 'আসন' : 'Seats'}
              </th>
              <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                {isBn ? 'বসেছে' : 'Seated'}
              </th>
            </tr>
          </thead>
          <tbody>
            {preview.rooms.map((room) => {
              const cfg = configuredFor(room.roomNo);
              return (
                <tr key={room.roomNo} className="print:break-inside-avoid">
                  <td className="border border-slate-800 px-2 py-1.5 text-xs font-bold text-slate-900">
                    {isBn ? 'রুম' : 'Room'} {room.roomNo}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-center text-xs font-semibold text-slate-800">
                    {fmt(cfg.benches)}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-center text-xs font-semibold text-slate-800">
                    {fmt(cfg.seats)}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                    {fmt(room.seatedCount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {emptyRooms.length > 0 && (
          <p className="text-[11px] text-slate-600 font-semibold mt-2">
            {isBn
              ? `রুম ${emptyRooms.map((r) => r.roomNo).join(', ')}-এ কেউ বসেনি — তাই ওই রুমের পাতা ছাপা হয়নি।`
              : `No one is seated in room ${emptyRooms.map((r) => r.roomNo).join(', ')} — no page printed for it.`}
          </p>
        )}
        <p className="text-[11px] text-slate-500 font-semibold mt-4">
          {isBn ? 'ছাপার তারিখ' : 'Printed on'}: {printDate}
        </p>
      </section>

      {/* প্রতি রুমে এক পাতা (বেঞ্চ chunking — বড় রুম একাধিক পাতা) */}
      {printableRooms.map((room) => {
        const seatsPerBench = seatsPerBenchFor(room.roomNo);
        const benchPages = chunk(room.benches, MASTER_PRINT_BENCHES_PER_PAGE);
        return benchPages.map((benches, pageIdx) => (
          <section
            key={`${room.roomNo}-${pageIdx}`}
            className="a4-sheet-page bg-white border border-slate-200 rounded-3xl p-5 print:rounded-none print:border-slate-800 print:shadow-none"
          >
            <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-slate-900 pb-2">
              <div>
                <h2 className="text-2xl font-black text-slate-900 leading-none">
                  {isBn ? 'রুম' : 'Room'} {room.roomNo}
                  {benchPages.length > 1 && (
                    <span className="text-sm font-bold text-slate-600">
                      {' '}
                      ({isBn ? 'পাতা' : 'Page'} {fmt(pageIdx + 1)}/{fmt(benchPages.length)})
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-600 font-semibold mt-1">
                  {examTitle}
                  {dateText ? ` · ${dateText}` : ''}
                </p>
              </div>
              <div className="text-xs font-bold text-slate-900">
                {fmt(room.seatedCount)} {isBn ? 'জন' : 'students'}
              </div>
            </div>

            <table className="w-full border-collapse border border-slate-800 mt-3">
              <thead>
                <tr className="bg-slate-100 print:bg-white">
                  <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900 w-[64px]">
                    {isBn ? 'বেঞ্চ' : 'Bench'}
                  </th>
                  {Array.from({ length: seatsPerBench }, (_, i) => (
                    <th
                      key={i + 1}
                      className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900"
                    >
                      {isBn ? 'সিট' : 'Seat'} {fmt(i + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {benches.map((bench) => (
                  <tr key={bench.benchNo} className="print:break-inside-avoid">
                    <td className="border border-slate-800 px-2 py-1.5 text-center text-xs font-black text-slate-900">
                      {fmt(bench.benchNo)}
                    </td>
                    {Array.from({ length: seatsPerBench }, (_, i) =>
                      seatCell(room.roomNo, bench.benchNo, i + 1),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-between items-end mt-6 text-xs">
              <div className="text-center">
                <div className="w-32 border-b border-slate-800 pb-1" />
                <span className="text-[10px] text-slate-600 font-semibold">
                  {isBn ? 'পরিদর্শকের স্বাক্ষর' : "Invigilator's signature"}
                </span>
              </div>
              <div className="text-center">
                <div className="w-32 border-b border-slate-800 pb-1" />
                <span className="text-[10px] text-slate-600 font-semibold">
                  {isBn ? 'তারিখ' : 'Date'}
                </span>
              </div>
            </div>
          </section>
        ));
      })}

      {/* জায়গা হয়নি */}
      {hasUnseated &&
        unseatedPages.map((page, pageIdx) => (
          <section
            key={`unseated-${pageIdx}`}
            className="a4-sheet-page bg-white border border-slate-200 rounded-3xl p-5 print:rounded-none print:border-slate-800 print:shadow-none"
          >
            <div className="border-b-2 border-slate-900 pb-2">
              <h2 className="text-xl font-black text-slate-900 leading-tight">
                {isBn ? 'জায়গা হয়নি' : 'No seats left'}
                {unseatedPages.length > 1 && (
                  <span className="text-sm font-bold text-slate-600">
                    {' '}
                    ({isBn ? 'পাতা' : 'Page'} {fmt(pageIdx + 1)}/{fmt(unseatedPages.length)})
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-600 font-semibold mt-1">
                {examTitle} · {fmt(preview.unseated.length)} {isBn ? 'জন' : 'students'}
              </p>
            </div>
            <table className="w-full border-collapse border border-slate-800 mt-3">
              <thead>
                <tr className="bg-slate-100 print:bg-white">
                  <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900 w-[48px]">
                    {isBn ? 'ক্রম' : '#'}
                  </th>
                  <th className="border border-slate-800 px-2 py-1.5 text-left text-xs font-bold text-slate-900">
                    {isBn ? 'নাম' : 'Name'}
                  </th>
                  <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                    {isBn ? 'রোল' : 'Roll'}
                  </th>
                  <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                    {isBn ? 'শ্রেণি' : 'Class'}
                  </th>
                  <th className="border border-slate-800 px-2 py-1.5 text-center text-xs font-bold text-slate-900">
                    ID
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.map((u, i) => {
                  const st = studentById.get(u.studentId);
                  if (!st) return null;
                  return (
                    <tr key={u.studentId} className="print:break-inside-avoid">
                      <td className="border border-slate-800 px-2 py-1 text-center text-xs font-semibold text-slate-800">
                        {fmt(pageIdx * MASTER_PRINT_UNSEATED_PER_PAGE + i + 1)}
                      </td>
                      <td className="border border-slate-800 px-2 py-1 text-xs font-bold text-slate-900">
                        {displayName(st)}
                      </td>
                      <td className="border border-slate-800 px-2 py-1 text-center text-xs font-semibold text-slate-800">
                        {getStudentRoll(st) || '—'}
                      </td>
                      <td className="border border-slate-800 px-2 py-1 text-center text-xs font-semibold text-slate-800">
                        {classLabelById.get(u.classId) || st.classLevel || '—'}
                      </td>
                      <td className="border border-slate-800 px-2 py-1 text-center text-xs font-semibold text-slate-800">
                        {String(st.studentId || '').trim() || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-[11px] text-slate-600 font-semibold mt-2">
              {isBn
                ? 'রুম/বেঞ্চ বাড়িয়ে আবার বানালে এরা আসন পাবে।'
                : 'Add rooms/benches and generate again to seat them.'}
            </p>
          </section>
        ))}
    </div>
  );
}
