/**
 * meritOrder — Sagor 23 Dec 2026 (রাত): মেধাক্রম প্লে–পঞ্চম শ্রেণিতে
 * মোট নম্বরে (মোট সমান হলে জিপিএ বেশি যার সে উপরে), ষষ্ঠ–দশমে
 * আগের মতো জিপিএ তারপর মোট নম্বরে। ফেল করা শিক্ষার্থী মোট নম্বর
 * বেশি হলেও পাস করা সবার নিচে; দুজন ফেল হলে কম বিষয়ে ফেল আগে।
 * শ্রেণি না দিলে (সব ক্লাস মিলিয়ে তালিকা) বা চেনা না গেলে জিপিএ
 * নিয়ম। জিপিএ/গ্রেডের হিসাব এখানে বদলায় না — শুধু সাজানোর ক্রম।
 */
import { canonicalClassName } from './classNames';

export interface MeritScore {
  totalMarks: number;
  gpa: number;
  isFail?: boolean;
  failCount?: number;
}

/** প্লে–পঞ্চম শ্রেণি কিনা (ইংরেজি/বাংলা দুই নামই চলে)। */
export function isTotalMeritClass(classLevel?: string | null): boolean {
  const name = canonicalClassName(classLevel).toLowerCase();
  if (name === 'play') return true;
  return /^class [1-5]$/.test(name);
}

/** শ্রেণি অনুযায়ী মোট/জিপিএ যেটা আগে, তারপর অন্যটা। ফেলের হিসাব এতে নেই। */
export function compareMeritScore(a: MeritScore, b: MeritScore, classLevel?: string | null): number {
  if (isTotalMeritClass(classLevel)) {
    if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
    return b.gpa - a.gpa;
  }
  if (b.gpa !== a.gpa) return b.gpa - a.gpa;
  return b.totalMarks - a.totalMarks;
}

/** পুরো মেধাক্রম: পাস আগে, ফেল পরে, তারপর শ্রেণির নিয়ম। */
export function compareMeritOrder(a: MeritScore, b: MeritScore, classLevel?: string | null): number {
  if (!!a.isFail !== !!b.isFail) return a.isFail ? 1 : -1;
  if (a.isFail && b.isFail && (a.failCount ?? 0) !== (b.failCount ?? 0)) {
    return (a.failCount ?? 0) - (b.failCount ?? 0);
  }
  return compareMeritScore(a, b, classLevel);
}
