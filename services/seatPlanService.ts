/**
 * সিট প্ল্যান — auto-assign ইঞ্জিন (Job S1, plan §২.১)।
 *
 * Pure deterministic function — কোনো import নেই, কোনো `Math.random` নেই,
 * কোনো Date নেই, কোনো I/O নেই। একই ইনপুটে সবসময় একই আউটপুট।
 * v1-এ কিছু সেভ হয় না — আবার বানালেই একই প্ল্যান আসে।
 *
 * নিয়ম (plan §২.১):
 *  ১. শ্রেণি `classOrder` ক্রমে; প্রত্যেক শ্রেণির ছাত্র রোল ক্রমে
 *     (রোল না থাকলে শেষে; বাংলা অঙ্ক সংখ্যার মানেই সাজে)।
 *  ২. আসন ভরে রুম → বেঞ্চ → সিট ক্রমে, ক্লাস মিশিয়ে — এক বেঞ্চে
 *     পাশাপাশি সিটে কখনো একই ক্লাসের দুজন নয়, যতক্ষণ অন্য ক্লাসের
 *     ছাত্র বাকি আছে।
 *  ৩. আসন শেষ হলে বাকি ছাত্র "জায়গা হয়নি" তালিকায় — কেউ হারায় না।
 *
 * নোট (plan-এর round-robin বর্ণনা থেকে সরে আসা): plan §২.১-এ
 * round-robin (A, B, C, A, B, C…) বলা আছে, কিন্তু শ্রেণির আকার
 * অসমান হলে ওটা ২ নম্বর নিয়ম ভাঙে — যেমন A=৩, B=১ হলে round-robin
 * ক্রম হয় A1, B1, A2, A3 — বেঞ্চ ২-এ A2+A3 একই ক্লাস বসে, অথচ
 * তখন আর কোনো বিকল্প ছিল না বলে নয়, ক্রমটাই এমন। তাই এখানে
 * greedy নিয়ম: প্রতি সিটে সবচেয়ে বেশি বাকি-থাকা শ্রেণি থেকে নেওয়া
 * হয়, বেঞ্চের ভেতরে ইতিমধ্যে বসা শ্রেণি বাদ দিয়ে (বিকল্প থাকলে)।
 * এতে §৬(খ)-এর যাচাই — "পাশাপাশি সিটে একই ক্লাস নেই" — সবসময়
 * টেকে, যতক্ষণ না একটাই শ্রেণির ছাত্র বাকি আছে (তখন একই ক্লাস
 * বসা ছাড়া উপায় নেই — যেমন এক শ্রেণির পরীক্ষা)। Tie ভাঙে
 * `classOrder` (আগের শ্রেণি আগে), তাই আউটপুট deterministic।
 */

import type {
  ExamRoom,
  SeatAssignment,
  SeatPlanBench,
  SeatPlanResult,
  SeatPlanRoomResult,
  SeatPlanStudentInput,
  SeatPlanTotals,
} from '../types/seatPlan';

/** প্রতি বেঞ্চে আসন — না বলা থাকলে এই ডিফল্ট (plan §৪-৪: ২ জন)। */
export const DEFAULT_SEATS_PER_BENCH = 2;

/**
 * সিট প্ল্যানে বাছা যাবে এমন শ্রেণি + ডিফল্ট টিক (12 Dec 2026)।
 * সব শ্রেণিই বাছা যায় — পরীক্ষায় শ্রেণি বসানো না থাকলেও পেজ খালি
 * থাকে না। ডিফল্ট টিক: পরীক্ষার শ্রেণি থাকলে সেগুলোই (classIds-এ
 * id বা নাম — দুটোই মেলে), না থাকলে সব শ্রেণি, যাতে সব active
 * ছাত্র বসে। পরীক্ষার ডেটা বদলায় না — এটা শুধু পেজের বাছাই।
 */
export function seatPlanClassSelection<T extends { id: string; name: string; order?: number }>(
  examClassIds: string[] | undefined,
  classes: T[],
): { available: T[]; defaultChecked: Set<string> } {
  const available = [...(classes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const wanted = new Set(examClassIds || []);
  const examClasses = available.filter((c) => wanted.has(c.id) || wanted.has(c.name));
  const defaultChecked = new Set(
    (examClasses.length > 0 ? examClasses : available).map((c) => c.id),
  );
  return { available, defaultChecked };
}

/** বাংলা অঙ্ক → ASCII অঙ্ক (services/studentService.ts-এর helper-এর অনুলিপি)। */
const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toAsciiDigits(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[০-৯]/g, (d) => String(BENGALI_DIGITS.indexOf(d)));
}

/**
 * রোলের সাজানোর চাবি — ছোট চাবি আগে বসে।
 *  - সংখ্যাযুক্ত রোল: সংখ্যার মানে (বাংলা '১' = 1) — [0, মান, '']
 *  - অ-সংখ্যাযুক্ত রোল (যেমন 'A'): সংখ্যার পরে, অক্ষর ক্রমে — [1, 0, রোল]
 *  - রোল নেই/খালি: সবশেষে — [2, 0, '']
 */
function rollSortKey(roll: string | number | null | undefined): [number, number, string] {
  const ascii = toAsciiDigits(roll).trim();
  if (ascii === '') return [2, 0, ''];
  const n = Number(ascii);
  if (Number.isFinite(n)) return [0, n, ''];
  return [1, 0, ascii];
}

function compareRoll(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): number {
  const [aRank, aNum, aStr] = rollSortKey(a);
  const [bRank, bNum, bStr] = rollSortKey(b);
  if (aRank !== bRank) return aRank - bRank;
  if (aNum !== bNum) return aNum - bNum;
  if (aStr !== bStr) return aStr < bStr ? -1 : 1;
  return 0;
}

/**
 * ছাত্রদের সাজানো — শ্রেণি `classOrder` ক্রমে, তারপর রোল ক্রমে।
 * `classOrder`-এ নেই এমন শ্রেণি classId অক্ষর ক্রমে শেষে (খালি classId
 * সবার শেষে); একই শ্রেণি+রোল হলে studentId ক্রমে — সম্পূর্ণ deterministic।
 * ইনপুট বদলায় না — সাজানো কপি ফেরে।
 */
export function sortSeatPlanStudents(
  students: SeatPlanStudentInput[],
  classOrder: string[] = [],
): SeatPlanStudentInput[] {
  const orderIndex = new Map<string, number>();
  classOrder.forEach((id, i) => {
    if (!orderIndex.has(id)) orderIndex.set(id, i);
  });
  const classRank = (classId: string): [number, string] => {
    if (classId === '') return [2, ''];
    const idx = orderIndex.get(classId);
    if (idx !== undefined) return [0, ''];
    return [1, classId];
  };
  return [...students].sort((a, b) => {
    const [aRank, aKey] = classRank(a.classId ?? '');
    const [bRank, bKey] = classRank(b.classId ?? '');
    if (aRank !== bRank) return aRank - bRank;
    if (aKey !== bKey) return aKey < bKey ? -1 : 1;
    const byRoll = compareRoll(a.roll, b.roll);
    if (byRoll !== 0) return byRoll;
    return a.studentId < b.studentId ? -1 : a.studentId > b.studentId ? 1 : 0;
  });
}

/** রুমগুলোর মোট আসন (benches × seatsPerBench)। */
export function seatPlanCapacity(
  rooms: ExamRoom[],
  defaultSeatsPerBench: number = DEFAULT_SEATS_PER_BENCH,
): number {
  return (rooms || []).reduce((sum, room) => {
    const seats = room.seatsPerBench ?? defaultSeatsPerBench;
    return sum + room.benches * seats;
  }, 0);
}

function normalizeRooms(
  rooms: ExamRoom[],
  defaultSeatsPerBench: number,
): Array<{ roomNo: string; benches: number; seatsPerBench: number }> {
  if (!Array.isArray(rooms)) throw new Error('সিট প্ল্যান: রুমের তালিকা দিতে হবে।');
  const seen = new Set<string>();
  return rooms.map((room, i) => {
    const roomNo = String(room?.roomNo ?? '').trim();
    if (roomNo === '') throw new Error(`সিট প্ল্যান: ${i + 1} নম্বর রুমের নম্বর খালি।`);
    if (seen.has(roomNo)) throw new Error(`সিট প্ল্যান: রুম নম্বর '${roomNo}' দুইবার দেওয়া হয়েছে।`);
    seen.add(roomNo);
    const benches = room?.benches;
    if (!Number.isInteger(benches) || (benches as number) <= 0) {
      throw new Error(`সিট প্ল্যান: রুম '${roomNo}'-এ বেঞ্চ সংখ্যা ধনাত্মক পূর্ণসংখ্যা হতে হবে।`);
    }
    const seatsPerBench = room?.seatsPerBench ?? defaultSeatsPerBench;
    if (!Number.isInteger(seatsPerBench) || seatsPerBench <= 0) {
      throw new Error(`সিট প্ল্যান: রুম '${roomNo}'-এ প্রতি বেঞ্চে আসন ধনাত্মক পূর্ণসংখ্যা হতে হবে।`);
    }
    return { roomNo, benches: benches as number, seatsPerBench };
  });
}

/**
 * অটোমেটিক সিট প্ল্যান বানাও — pure deterministic।
 *
 * @param students — আসন পাবে এমন ছাত্র (S2-এ: পরীক্ষার classIds-এর
 *   active ছাত্র)। একই studentId দুইবার থাকলে Error — ভুল ইনপুটে
 *   ভাঙা প্ল্যান বানানোর চেয়ে জোরে থামা ভালো।
 * @param rooms — admin-এর দেওয়া রুমের তালিকা (দেওয়া ক্রমেই ভরে)।
 * @param classOrder — শ্রেণির ক্রম (`SchoolClass.order` থেকে, S2 বানাবে);
 *   না দিলে classId অক্ষর ক্রমে।
 * @param defaultSeatsPerBench — রুমে seatsPerBench না থাকলে (ডিফল্ট ২)।
 */
export function generateSeatPlan(args: {
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  classOrder?: string[];
  defaultSeatsPerBench?: number;
}): SeatPlanResult {
  const { students, rooms } = args;
  const classOrder = args.classOrder ?? [];
  const defaultSeatsPerBench = args.defaultSeatsPerBench ?? DEFAULT_SEATS_PER_BENCH;
  if (!Array.isArray(students)) throw new Error('সিট প্ল্যান: ছাত্রের তালিকা দিতে হবে।');

  const normalizedRooms = normalizeRooms(rooms, defaultSeatsPerBench);
  const totalBenches = normalizedRooms.reduce((s, r) => s + r.benches, 0);
  const totalSeats = normalizedRooms.reduce((s, r) => s + r.benches * r.seatsPerBench, 0);

  // studentId unique হতে হবে — নইলে এক ছাত্র দুই আসন পেয়ে যেত।
  const seenIds = new Set<string>();
  for (const st of students) {
    const id = String(st?.studentId ?? '');
    if (id === '') throw new Error('সিট প্ল্যান: studentId ছাড়া ছাত্র আসন পাবে না।');
    if (seenIds.has(id)) throw new Error(`সিট প্ল্যান: studentId '${id}' দুইবার দেওয়া হয়েছে।`);
    seenIds.add(id);
  }

  // শ্রেণি-ভিত্তিক queue — প্রতিটা রোল ক্রমে সাজানো।
  const sorted = sortSeatPlanStudents(students, classOrder);
  const orderIndex = new Map<string, number>();
  classOrder.forEach((id, i) => {
    if (!orderIndex.has(id)) orderIndex.set(id, i);
  });
  const queues = new Map<string, SeatPlanStudentInput[]>();
  const queueOrder: string[] = [];
  for (const st of sorted) {
    const key = st.classId ?? '';
    if (!queues.has(key)) {
      queues.set(key, []);
      queueOrder.push(key);
    }
    queues.get(key)!.push(st);
  }
  // queue-গুলোর ক্রম: classOrder, তারপর classId অক্ষর ক্রমে, খালি শেষে।
  const rankClass = (classId: string): [number, string] => {
    if (classId === '') return [2, ''];
    const idx = orderIndex.get(classId);
    if (idx !== undefined) return [0, ''];
    return [1, classId];
  };
  queueOrder.sort((a, b) => {
    const [aRank, aKey] = rankClass(a);
    const [bRank, bKey] = rankClass(b);
    if (aRank !== bRank) return aRank - bRank;
    if (aKey !== bKey) return aKey < bKey ? -1 : 1;
    return 0;
  });

  // প্রতি সিটে: বেঞ্চে ইতিমধ্যে বসা শ্রেণি বাদ দিয়ে সবচেয়ে বেশি
  // বাকি-থাকা শ্রেণি থেকে নাও; tie ভাঙে queue ক্রমে (আগের শ্রেণি আগে)।
  const pickFrom = (exclude: Set<string>): SeatPlanStudentInput | null => {
    let bestKey: string | null = null;
    let bestCount = -1;
    for (const key of queueOrder) {
      const q = queues.get(key)!;
      if (q.length === 0) continue;
      if (exclude.has(key)) continue;
      if (q.length > bestCount) {
        bestCount = q.length;
        bestKey = key;
      }
    }
    if (bestKey === null) return null;
    return queues.get(bestKey)!.shift()!;
  };

  const assignments: SeatAssignment[] = [];
  const roomResults: SeatPlanRoomResult[] = [];
  const byId = new Map(students.map((st) => [st.studentId, st]));

  for (const room of normalizedRooms) {
    const benches: SeatPlanBench[] = [];
    let seatedInRoom = 0;
    for (let benchNo = 1; benchNo <= room.benches; benchNo++) {
      const seatedOnBench = new Set<string>();
      const seats: SeatAssignment[] = [];
      for (let seatNo = 1; seatNo <= room.seatsPerBench; seatNo++) {
        // প্রথমে বেঞ্চের শ্রেণি বাদ দিয়ে চেষ্টা; না মিললে (আর কোনো
        // শ্রেণি বাকি নেই) বেঞ্চের শ্রেণি থেকেই নাও — তখন একই ক্লাস
        // বসা ছাড়া উপায় নেই।
        let student = pickFrom(seatedOnBench);
        if (!student) student = pickFrom(new Set<string>());
        if (!student) break;
        seatedOnBench.add(student.classId ?? '');
        seats.push({ studentId: student.studentId, roomNo: room.roomNo, benchNo, seatNo });
      }
      if (seats.length > 0) {
        benches.push({
          benchNo,
          seats: seats.map((s) => ({
            seatNo: s.seatNo,
            studentId: s.studentId,
            classId: byId.get(s.studentId)?.classId ?? '',
          })),
        });
        seatedInRoom += seats.length;
      }
      // এই রুমেই সবাই বসে গেলে বাকি বেঞ্চ ঘোরার দরকার নেই।
      if (seatedInRoom >= students.length) break;
    }
    roomResults.push({ roomNo: room.roomNo, benches, seatedCount: seatedInRoom });
    assignments.push(
      ...benches.flatMap((b) =>
        b.seats.map((seat) => ({
          studentId: seat.studentId,
          roomNo: room.roomNo,
          benchNo: b.benchNo,
          seatNo: seat.seatNo,
        })),
      ),
    );
  }

  // সব রুমই roomResults-এ আছে — যেখানে কেউ বসেনি সেখানে benches খালি।

  const seatedIds = new Set(assignments.map((a) => a.studentId));
  const unseated = sorted.filter((st) => !seatedIds.has(st.studentId));

  const totals: SeatPlanTotals = {
    students: students.length,
    seated: assignments.length,
    unseated: unseated.length,
    rooms: normalizedRooms.length,
    benches: totalBenches,
    seats: totalSeats,
  };

  return { assignments, unseated, rooms: roomResults, totals };
}

// ============================================================================
// Job S5 — হাতে বদল (move / swap / seat / unseat) + rebuild।
//
// সব pure, ইনপুট বদলায় না — assignment-তালিকাই একমাত্র সত্য; রুমভিত্তিক
// তালিকা আর মোট হিসাব প্রতিবার নতুন করে গড়া হয় (generateSeatPlan-এর
// মতোই)। তাই move/swap-এ কখনো totals বা room-তালিকা হাতে মেলাতে হয় না।
// ============================================================================

/** একটা আসনের চাবি — খালি আসন খুঁজতে আর duplicate ধরতে। */
function seatKey(roomNo: string, benchNo: number, seatNo: number): string {
  return `${roomNo}__${benchNo}__${seatNo}`;
}

/**
 * assignment-তালিকা থেকে `SeatPlanResult` নতুন করে গড়ো।
 *
 * `students` = এই পরীক্ষার সব ছাত্র (আসন পাওয়া + না-পাওয়া) — unseated
 * বের করতে আর classId মেলাতে লাগে। assignments-এ নেই এমন studentId
 * থাকলে Error — ভুল ইনপুটে ভাঙা প্ল্যান নয় (সেভ করা রেকর্ড খোলার
 * সময় অচেনা studentId আগেই ছেঁকে ফেলা হয় — `seatPlanStore`-এ)।
 */
export function rebuildSeatPlanResult(args: {
  assignments: SeatAssignment[];
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  classOrder?: string[];
  defaultSeatsPerBench?: number;
}): SeatPlanResult {
  const { assignments, students, rooms } = args;
  const classOrder = args.classOrder ?? [];
  const defaultSeatsPerBench = args.defaultSeatsPerBench ?? DEFAULT_SEATS_PER_BENCH;
  if (!Array.isArray(assignments)) throw new Error('সিট প্ল্যান: assignment-এর তালিকা দিতে হবে।');
  if (!Array.isArray(students)) throw new Error('সিট প্ল্যান: ছাত্রের তালিকা দিতে হবে।');

  const normalizedRooms = normalizeRooms(rooms, defaultSeatsPerBench);
  const byId = new Map(students.map((st) => [st.studentId, st]));

  const seenStudents = new Set<string>();
  const seenSeats = new Set<string>();
  for (const a of assignments) {
    const id = String(a?.studentId ?? '');
    if (id === '') throw new Error('সিট প্ল্যান: studentId ছাড়া assignment থাকবে না।');
    if (!byId.has(id)) throw new Error(`সিট প্ল্যান: '${id}' এই পরীক্ষার ছাত্র নয়।`);
    if (seenStudents.has(id)) throw new Error(`সিট প্ল্যান: studentId '${id}' দুইবার দেওয়া হয়েছে।`);
    seenStudents.add(id);
    const room = normalizedRooms.find((r) => r.roomNo === a.roomNo);
    if (!room) throw new Error(`সিট প্ল্যান: রুম '${a.roomNo}' এই প্ল্যানে নেই।`);
    if (!Number.isInteger(a.benchNo) || a.benchNo < 1 || a.benchNo > room.benches) {
      throw new Error(`সিট প্ল্যান: রুম '${a.roomNo}'-এ বেঞ্চ নম্বর ${a.benchNo} হয় না।`);
    }
    if (!Number.isInteger(a.seatNo) || a.seatNo < 1 || a.seatNo > room.seatsPerBench) {
      throw new Error(`সিট প্ল্যান: রুম '${a.roomNo}' বেঞ্চ ${a.benchNo}-এ সিট নম্বর ${a.seatNo} হয় না।`);
    }
    const key = seatKey(a.roomNo, a.benchNo, a.seatNo);
    if (seenSeats.has(key)) throw new Error(`সিট প্ল্যান: রুম '${a.roomNo}' বেঞ্চ ${a.benchNo} সিট ${a.seatNo}-এ দুজন বসানো হয়েছে।`);
    seenSeats.add(key);
  }

  const totalBenches = normalizedRooms.reduce((s, r) => s + r.benches, 0);
  const totalSeats = normalizedRooms.reduce((s, r) => s + r.benches * r.seatsPerBench, 0);

  // রুমের দেওয়া ক্রম → বেঞ্চ → সিট ক্রমে সাজানো assignment।
  const roomIndex = new Map(normalizedRooms.map((r, i) => [r.roomNo, i]));
  const sorted = [...assignments].sort((x, y) => {
    const rx = roomIndex.get(x.roomNo) ?? 0;
    const ry = roomIndex.get(y.roomNo) ?? 0;
    if (rx !== ry) return rx - ry;
    if (x.benchNo !== y.benchNo) return x.benchNo - y.benchNo;
    return x.seatNo - y.seatNo;
  });

  const roomResults: SeatPlanRoomResult[] = normalizedRooms.map((room) => {
    const benches: SeatPlanBench[] = [];
    let seatedInRoom = 0;
    for (let benchNo = 1; benchNo <= room.benches; benchNo++) {
      const seats = sorted
        .filter((a) => a.roomNo === room.roomNo && a.benchNo === benchNo)
        .map((a) => ({
          seatNo: a.seatNo,
          studentId: a.studentId,
          classId: byId.get(a.studentId)?.classId ?? '',
        }));
      if (seats.length > 0) {
        benches.push({ benchNo, seats });
        seatedInRoom += seats.length;
      }
    }
    return { roomNo: room.roomNo, benches, seatedCount: seatedInRoom };
  });

  const seatedIds = new Set(assignments.map((a) => a.studentId));
  const unseated = sortSeatPlanStudents(
    students.filter((st) => !seatedIds.has(st.studentId)),
    classOrder,
  );

  const totals: SeatPlanTotals = {
    students: students.length,
    seated: assignments.length,
    unseated: unseated.length,
    rooms: normalizedRooms.length,
    benches: totalBenches,
    seats: totalSeats,
  };

  return { assignments: sorted, unseated, rooms: roomResults, totals };
}

/** গন্তব্য আসনটা খালি কি না — খালি না হলে move/seat করা যাবে না (swap লাগবে)। */
function assertTargetEmpty(
  result: SeatPlanResult,
  target: { roomNo: string; benchNo: number; seatNo: number },
): void {
  const occupant = result.assignments.find(
    (a) => a.roomNo === target.roomNo && a.benchNo === target.benchNo && a.seatNo === target.seatNo,
  );
  if (occupant) {
    throw new Error('সিট প্ল্যান: ওই আসনে একজন বসে আছে — সরাতে হলে বসা আসনে চাপ দিয়ে অদলবদল করুন।');
  }
}

/**
 * বসা ছাত্রকে খালি আসনে সরাও (move)।
 * গন্তব্যে কেউ বসে থাকলে Error — তখন swap লাগবে। একই আসনে সরালে কিছু বদলায় না।
 */
export function moveSeatAssignment(args: {
  result: SeatPlanResult;
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  studentId: string;
  target: { roomNo: string; benchNo: number; seatNo: number };
  classOrder?: string[];
}): SeatPlanResult {
  const { result, students, rooms, studentId, target } = args;
  const current = result.assignments.find((a) => a.studentId === studentId);
  if (!current) throw new Error('সিট প্ল্যান: ওই ছাত্র আসন পায়নি — আগে খালি আসনে বসান।');
  if (
    current.roomNo === target.roomNo &&
    current.benchNo === target.benchNo &&
    current.seatNo === target.seatNo
  ) {
    return result;
  }
  assertTargetEmpty(result, target);
  const next = result.assignments.map((a) =>
    a.studentId === studentId
      ? { studentId, roomNo: target.roomNo, benchNo: target.benchNo, seatNo: target.seatNo }
      : a,
  );
  return rebuildSeatPlanResult({
    assignments: next,
    students,
    rooms,
    classOrder: args.classOrder,
  });
}

/**
 * দুই বসা ছাত্রের আসন অদলবদল করো (swap)।
 * একই ছাত্র দুইবার দিলে কিছু বদলায় না।
 */
export function swapSeatAssignments(args: {
  result: SeatPlanResult;
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  studentIdA: string;
  studentIdB: string;
  classOrder?: string[];
}): SeatPlanResult {
  const { result, students, rooms, studentIdA, studentIdB } = args;
  if (studentIdA === studentIdB) return result;
  const a = result.assignments.find((x) => x.studentId === studentIdA);
  const b = result.assignments.find((x) => x.studentId === studentIdB);
  if (!a) throw new Error('সিট প্ল্যান: প্রথম ছাত্র আসন পায়নি।');
  if (!b) throw new Error('সিট প্ল্যান: দ্বিতীয় ছাত্র আসন পায়নি।');
  const next = result.assignments.map((x) => {
    if (x.studentId === studentIdA) {
      return { studentId: studentIdA, roomNo: b.roomNo, benchNo: b.benchNo, seatNo: b.seatNo };
    }
    if (x.studentId === studentIdB) {
      return { studentId: studentIdB, roomNo: a.roomNo, benchNo: a.benchNo, seatNo: a.seatNo };
    }
    return x;
  });
  return rebuildSeatPlanResult({
    assignments: next,
    students,
    rooms,
    classOrder: args.classOrder,
  });
}

/**
 * "জায়গা হয়নি" ছাত্রকে খালি আসনে বসাও।
 * গন্তব্যে কেউ বসে থাকলে Error — তখন বসা আসনে চাপ দিয়ে অদলবদল (Manager-এ)।
 */
export function seatUnseatedStudent(args: {
  result: SeatPlanResult;
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  studentId: string;
  target: { roomNo: string; benchNo: number; seatNo: number };
  classOrder?: string[];
}): SeatPlanResult {
  const { result, students, rooms, studentId, target } = args;
  if (result.assignments.some((a) => a.studentId === studentId)) {
    throw new Error('সিট প্ল্যান: ওই ছাত্র ইতিমধ্যে আসন পেয়েছে।');
  }
  if (!students.some((s) => s.studentId === studentId)) {
    throw new Error('সিট প্ল্যান: ওই ছাত্র এই পরীক্ষার নয়।');
  }
  assertTargetEmpty(result, target);
  const next = [
    ...result.assignments,
    { studentId, roomNo: target.roomNo, benchNo: target.benchNo, seatNo: target.seatNo },
  ];
  return rebuildSeatPlanResult({
    assignments: next,
    students,
    rooms,
    classOrder: args.classOrder,
  });
}

/** বসা ছাত্রকে আসন থেকে সরাও — "জায়গা হয়নি" তালিকায় ফেরে। */
export function removeStudentFromSeat(args: {
  result: SeatPlanResult;
  students: SeatPlanStudentInput[];
  rooms: ExamRoom[];
  studentId: string;
  classOrder?: string[];
}): SeatPlanResult {
  const { result, students, rooms, studentId } = args;
  if (!result.assignments.some((a) => a.studentId === studentId)) {
    throw new Error('সিট প্ল্যান: ওই ছাত্র আসন পায়নি।');
  }
  const next = result.assignments.filter((a) => a.studentId !== studentId);
  return rebuildSeatPlanResult({
    assignments: next,
    students,
    rooms,
    classOrder: args.classOrder,
  });
}

/** খালি আসনের তালিকা — রুম → বেঞ্চ → সিট ক্রমে (move-এর গন্তব্য দেখাতে)। */
export interface SeatPlanEmptySeat {
  roomNo: string;
  benchNo: number;
  seatNo: number;
}

export function listEmptySeats(result: SeatPlanResult, rooms: ExamRoom[]): SeatPlanEmptySeat[] {
  const normalized = normalizeRooms(rooms, DEFAULT_SEATS_PER_BENCH);
  const occupied = new Set(result.assignments.map((a) => seatKey(a.roomNo, a.benchNo, a.seatNo)));
  const out: SeatPlanEmptySeat[] = [];
  for (const room of normalized) {
    for (let benchNo = 1; benchNo <= room.benches; benchNo++) {
      for (let seatNo = 1; seatNo <= room.seatsPerBench; seatNo++) {
        if (!occupied.has(seatKey(room.roomNo, benchNo, seatNo))) {
          out.push({ roomNo: room.roomNo, benchNo, seatNo });
        }
      }
    }
  }
  return out;
}

/**
 * কত বেঞ্চে একই শ্রেণির দুজন (বা বেশি) বসেছে — নকল রোধের নিয়ম
 * ভাঙার সতর্কবার্তা দেখাতে। ইঞ্জিন (S1) নিজে এই নিয়ম মানে, কিন্তু
 * হাতে বদলে (S5) admin চাইলে ভাঙতে পারে — তখন শুধু সতর্ক করা হয়,
 * বাধা দেওয়া হয় না (বিশেষ ছাত্রের ক্ষেত্রে দরকার হতে পারে)।
 */
export function countSameClassBenches(result: SeatPlanResult): number {
  let count = 0;
  for (const room of result.rooms || []) {
    for (const bench of room.benches || []) {
      const seen = new Map<string, number>();
      for (const seat of bench.seats || []) {
        const c = seat.classId || '';
        if (c === '') continue;
        seen.set(c, (seen.get(c) ?? 0) + 1);
      }
      if (Array.from(seen.values()).some((n) => n >= 2)) count += 1;
    }
  }
  return count;
}
