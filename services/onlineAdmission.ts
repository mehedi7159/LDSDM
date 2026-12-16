/**
 * অনলাইন ভর্তি (public online admission) চালু/বন্ধের একমাত্র সুইচ।
 *
 * ১৬ ডিসেম্বর ২০২৬: সাগর আপাতত অনলাইন ভর্তি চালু করছেন না, তাই
 * false — ল্যান্ডিং কার্ড, লগইন পেজের লিংক, পাবলিক ফর্ম আর
 * /api/admission/apply সব বন্ধ থাকে। অফিসের ভর্তি ও আবেদন পেজ
 * আগের মতোই চলবে। আবার চালু করতে শুধু এখানে true করে দিলেই হবে।
 *
 * Import-free রাখা হয়েছে যাতে server/admissionApi.ts-ও এটা
 * ব্যবহার করতে পারে (server কোডে client service import করা যায় না)।
 */
export const ONLINE_ADMISSION_ENABLED = false;
