/**
 * সিট প্ল্যান — টাইপ (Job S1)।
 *
 * v1-এ সিট প্ল্যান কোথাও সেভ হয় না — deterministic auto-assign
 * (services/seatPlanService.ts) একই ইনপুটে সবসময় একই প্ল্যান বানায়।
 * এই টাইপগুলো S2 (সেটআপ+প্রিভিউ), S3 (মাস্টার কপি) আর S4 (বেঞ্চ কার্ড)
 * একইভাবে ব্যবহার করবে। সেভ/হাতে বদল v2-এ (S5) — তখন এখানে
 * `SeatPlanRecord`-জাতীয় টাইপ যোগ হবে।
 */

/** পরীক্ষার হল — admin প্রতি পরীক্ষায় দেয় (সিস্টেমে হলের entity নেই)। */
export interface ExamRoom {
  /** রুম নম্বর/নাম — যেমন '১০১'। এক পরীক্ষায় unique হতে হবে। */
  roomNo: string;
  /** এই রুমে কয়টা বেঞ্চ (ধনাত্মক পূর্ণসংখ্যা)। */
  benches: number;
  /**
   * প্রতি বেঞ্চে আসন। না দিলে `DEFAULT_SEATS_PER_BENCH` (২) ধরা হয়।
   * ধনাত্মক পূর্ণসংখ্যা হতে হবে।
   */
  seatsPerBench?: number;
}

/** ইঞ্জিনের ইনপুট — একজন ছাত্র। শুধু আসন বসাতে যা লাগে তা-ই। */
export interface SeatPlanStudentInput {
  /** ছাত্রের immutable id (`Student.id`) — assignment-এ এই id-ই ফেরে। */
  studentId: string;
  /** শ্রেণির id (`Student.classId`) — ক্লাস মিশিয়ে বসাতে লাগে। */
  classId: string;
  /** রোল (`Student.roll ?? Student.rollNumber`) — বাংলা অঙ্কও চলবে। না থাকলে শেষে বসে। */
  roll?: string | number | null;
}

/** একটা আসন — plan §২.১-এর আউটপুট আকৃতি হুবহু। */
export interface SeatAssignment {
  studentId: string;
  roomNo: string;
  /** বেঞ্চ নম্বর — রুমের ভেতরে ১ থেকে শুরু। */
  benchNo: number;
  /** সিট নম্বর — বেঞ্চের ভেতরে ১ থেকে শুরু। */
  seatNo: number;
}

/** বেঞ্চের একটা সিট — রুমভিত্তিক তালিকায় শ্রেণিসহ (মাস্টার কপির জন্য)। */
export interface SeatPlanBenchSeat {
  seatNo: number;
  studentId: string;
  classId: string;
}

/** একটা বেঞ্চ — শুধু বসা আসনওয়ালা বেঞ্চই তালিকায় আসে। */
export interface SeatPlanBench {
  benchNo: number;
  seats: SeatPlanBenchSeat[];
}

/** একটা রুমের ফল — বেঞ্চ ক্রমে। */
export interface SeatPlanRoomResult {
  roomNo: string;
  benches: SeatPlanBench[];
  seatedCount: number;
}

/** মোট হিসাব — plan §২.১-এর আউটপুট আকৃতি হুবহু। */
export interface SeatPlanTotals {
  /** ইনপুটে মোট ছাত্র। */
  students: number;
  /** আসন পেয়েছে। */
  seated: number;
  /** আসন পায়নি ("জায়গা হয়নি")। */
  unseated: number;
  /** রুমের সংখ্যা। */
  rooms: number;
  /** কনফিগ করা মোট বেঞ্চ (সব রুম মিলিয়ে)। */
  benches: number;
  /** কনফিগ করা মোট আসন (সব রুম মিলিয়ে)। */
  seats: number;
}

/** `generateSeatPlan`-এর ফল। */
export interface SeatPlanResult {
  /** সব assignment — রুম → বেঞ্চ → সিট ক্রমে। */
  assignments: SeatAssignment[];
  /** আসন পায়নি — ইনপুটের পুরো row (S2-এ নামসহ দেখাতে)। কেউ হারায় না: seated + unseated = students। */
  unseated: SeatPlanStudentInput[];
  /** রুমভিত্তিক তালিকা — রুমের দেওয়া ক্রমে। */
  rooms: SeatPlanRoomResult[];
  totals: SeatPlanTotals;
}

/**
 * সেভ করা সিট প্ল্যান — Job S5।
 *
 * নতুন collection `institutions/inst_madrasah_primary/seatPlans`-এ এক
 * পরীক্ষায় একটা doc — doc id = examId (পরীক্ষা-ভিত্তিক একটাই প্ল্যান,
 * plan §০-৬)। রেকর্ড-লেভেল লেখা: একটা doc-ই পুরো প্ল্যান, setDoc
 * merge দিয়ে — কোনো wholesale overwrite নয়, কোনো delete নয়
 * (repo rules-এ delete শুধু super_admin-এর — S5-এ delete লাগেও না:
 * আবার বানানো মানে একই doc-এ নতুন প্ল্যান overwrite)।
 */
export interface SeatPlanRecord {
  /** doc id — examId-ই (এক পরীক্ষায় একটাই প্ল্যান)। */
  id: string;
  /** কোন পরীক্ষার প্ল্যান। */
  examId: string;
  /** পরীক্ষার নাম (সেভের সময়ের) — তালিকায় চেনাতে। */
  examName: string;
  /** রুম কনফিগ (সেভের সময়ের) — আবার খুললে একই রুমে ফেরে। */
  rooms: ExamRoom[];
  /** সব assignment — রুম → বেঞ্চ → সিট ক্রমে। */
  assignments: SeatAssignment[];
  /** আসন পায়নি — শুধু studentId (নাম/রোল ছাত্রের রেকর্ড থেকে আসে)। */
  unseatedStudentIds: string[];
  /** কোন কোন শ্রেণি এই প্ল্যানে আছে (পরীক্ষার classIds থেকে বাছা)। */
  classIds: string[];
  /** স্কিমা সংস্করণ — ভবিষ্যতে আকৃতি বদলালে মেলাতে। */
  version: number;
  /** প্রথম সেভ (ISO)। */
  createdAt: string;
  /** শেষ সেভ/বদল (ISO) — queue-prune আর "কখন সেভ হয়েছে" দেখাতে। */
  updatedAt: string;
  /** কে সেভ করেছে (ইমেইল)। */
  updatedBy: string;
}

/** সেভের অবস্থা — কখনো মিথ্যা cloud-success নয়: confirm না হলে 'failed'। */
export type SeatPlanSaveStatus = 'none' | 'saving' | 'confirmed' | 'failed';
