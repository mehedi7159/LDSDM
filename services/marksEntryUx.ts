/**
 * marksEntryUx.ts — নম্বর এন্ট্রির সুবিধা (16 Dec 2026)।
 * বিষয়ের অংশ যেমন আছে তেমনই: CQ/MCQ আলাদা থাকলে আলাদা ঘর,
 * না থাকলে মোটের এক ঘর — এই ফাইল শুধু এন্ট্রির গতি/সুবিধা।
 */

/** মান পূর্ণ হলে পরের ঘরে যাওয়া যায় কিনা: আরেকটা অঙ্ক বসালে
 *  পূর্ণমান ছাড়িয়ে গেলে, অথবা পূর্ণমানের সমান অঙ্ক হয়ে গেলে। */
/** টাইপ করা নম্বর পরিষ্কার: বাংলা অঙ্ক → ইংরেজি, অক্ষর বাদ, একটা
 *  দশমিক। ডেস্কটপে বাংলা কিবোর্ডে type="number" ঘর অঙ্ক নীরবে
 *  বাতিল করত (23 Dec সন্ধ্যা, "কিছুই লেখা যাচ্ছে না") — ঘর এখন
 *  text, মান এখান দিয়ে যায়। */
export function normalizeMarkInput(value: string): string {
  const ascii = String(value ?? '').replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const cleaned = ascii.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  return firstDot === -1 ? cleaned : cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
}

export function shouldAutoAdvance(value: string, full: number): boolean {
  const v = value.trim();
  if (!/^\d+$/.test(v) || full <= 0) return false;
  const num = Number(v);
  if (num > full) return false;
  return v.length >= String(full).length || num * 10 > full;
}

/** Excel/খাতা থেকে কপি করা কলাম: প্রতি লাইনে একটা নম্বর,
 *  'A'/'অনুপস্থিত' = অনুপস্থিত, খালি লাইন = বাদ (null)। */
export function parsePasteColumn(text: string): (string | 'ABSENT' | null)[] {
  return text.replace(/\r/g, '').split('\n').map(line => {
    const cell = line.split('\t')[0].trim();
    if (cell === '') return null;
    if (/^(a|abs|absent|অনুপস্থিত)$/i.test(cell)) return 'ABSENT';
    const bn = cell.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    return /^\d+(\.\d+)?$/.test(bn) ? bn : null;
  });
}

export function matchesMarksSearch(
  student: { name?: string; nameBn?: string; roll?: unknown; rollNumber?: unknown; studentId?: unknown; id?: unknown },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const roll = String(student.rollNumber ?? student.roll ?? '').toLowerCase();
  return roll === q
    || String(student.studentId ?? student.id ?? '').toLowerCase().includes(q)
    || (student.name || '').toLowerCase().includes(q)
    || (student.nameBn || '').includes(query.trim());
}

/** ছাত্র ID অনুযায়ী ক্রম (Sagor 21 Dec): সংখ্যা-সচেতন, তাই
 *  2026102 আগে, 2026110 পরে; বাংলা অঙ্কও চলে; ID না থাকলে শেষে। */
export function compareStudentId(
  a: { studentId?: unknown; id?: unknown; name?: string; nameBn?: string },
  b: { studentId?: unknown; id?: unknown; name?: string; nameBn?: string },
): number {
  const norm = (s: typeof a) => String(s.studentId ?? s.id ?? '')
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).trim();
  const idA = norm(a), idB = norm(b);
  if (!idA !== !idB) return idA ? -1 : 1;
  const byId = idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
  if (byId) return byId;
  return (a.nameBn || a.name || '').localeCompare(b.nameBn || b.name || '');
}

export function sortStudentsByStudentId<T = any>(list: T[]): T[] {
  return [...list].sort((a, b) => compareStudentId(a as any, b as any));
}

export function marksDraftKey(examId: string, subjectId: string): string {
  return `ldsdm-marks-draft:${examId}:${subjectId}`;
}
