/**
 * ছেলে/মেয়ে আলাদা করা (16 Dec 2026)।
 *
 * রেকর্ডে gender থাকলে সেটাই সত্য — filter আর count শুধু recorded
 * gender দিয়ে। gender না থাকলে নাম থেকে শুধু ধারণা (suggestion)
 * দেখানো হয়; রেকর্ড বদলায় কেবল অধ্যক্ষ নিশ্চিত করলে (UI-এর
 * ছেলে/মেয়ে বোতাম → updateStudent)। এই ফাইল নিজে কিছু save করে না।
 */
import type { Student } from '../types/student';

export type RecordedGender = 'male' | 'female';
export type GenderFilter = 'all' | 'male' | 'female' | 'unknown';

export function recordedGender(s: Pick<Student, 'gender'>): RecordedGender | null {
  const g = String((s as any)?.gender || '').trim().toLowerCase();
  if (g === 'male' || g === 'm' || g === 'boy' || g === 'ছেলে' || g === 'ছাত্র') return 'male';
  if (g === 'female' || g === 'f' || g === 'girl' || g === 'মেয়ে' || g === 'ছাত্রী') return 'female';
  return null;
}

// নামের ধারণা: স্পষ্ট উপসর্গ/প্রত্যয় আর প্রচলিত নামই ধরা হয়;
// দ্বিধা থাকলে null (ভুয়া ধারণা দেখানো হয় না)।
// strong = প্রায় নিশ্চিত (উপসর্গ/প্রত্যয়) — অধ্যক্ষ এক চাপে সবগুলো
// নিশ্চিত করতে পারেন। likely = প্রচলিত নামের ধারণা — একে একে দেখে।
const STRONG_FEMALE_BN = ['মোসাম্মৎ', 'মুসাম্মাৎ', 'মোসা.', 'মোসা ', 'আক্তার', 'খাতুন', 'বেগম', 'সুলতানা', 'পারভীন', 'নাহার'];
const STRONG_MALE_BN = ['মোঃ', 'মোহাম্মদ', 'মুহাম্মদ', 'মোহা.', 'মোহা ', 'আব্দুল', 'আবদুল', 'হাফেজ', 'মাওলানা', 'উদ্দিন'];
const STRONG_FEMALE_EN = ['mst', 'mst.', 'miss', 'aktar', 'khatun', 'begum', 'sultana', 'parvin', 'nahar'];
const STRONG_MALE_EN = ['md', 'md.', 'mohammad', 'muhammad', 'abdul', 'hafez', 'mawlana', 'uddin'];

const FEMALE_MARKERS_BN = [
  ...STRONG_FEMALE_BN,
  'ফাতেমা', 'আয়েশা', 'খাদিজা', 'মারিয়া', 'হাফসা', 'সুমাইয়া',
  'রুমাইসা', 'জান্নাত', 'নুসরাত', 'তাসনিম', 'শারমিন', 'রোকেয়া',
  'হালিমা', 'আমিনা', 'জয়নব', 'সাফিয়া', 'রাবেয়া', 'নাজমা',
  'শাহিনা', 'রেহানা', 'ফারজানা', 'তানজিলা', 'মিম', 'স্নেহা',
  'তামান্না', 'শারমিন', 'রুমা', 'শিলা', 'নাজনীন', 'ফারহানা',
];
const MALE_MARKERS_BN = [
  ...STRONG_MALE_BN,
  'হাসান', 'হোসেন', 'রহমান', 'করিম', 'আহমেদ', 'আহমদ', 'রাফি',
  'সাকিব', 'তামিম', 'আরিফ', 'শাকিল', 'রাকিব', 'নাঈম', 'ফাহিম',
  'ইমরান', 'সোহেল', 'রুবেল', 'মামুন', 'শাহাদাত', 'আল-আমিন',
];
const FEMALE_MARKERS_EN = ['mst', 'mst.', 'miss', 'fatema', 'fatima', 'ayesha', 'khadija', 'sumaiya', 'jannat', 'nusrat', 'tasnim', 'aktar', 'khatun', 'begum', 'sultana', 'parvin', 'nahar', 'mim'];
const MALE_MARKERS_EN = ['md', 'md.', 'mohammad', 'muhammad', 'abdul', 'hafez', 'mawlana', 'uddin', 'hasan', 'hossain', 'rahman', 'karim', 'ahmed', 'ahmad', 'rafi', 'sakib', 'tamim', 'arif', 'imran', 'sohel', 'rubel', 'mamun'];

export function suggestGenderFromName(
  nameBn?: string | null,
  name?: string | null,
): { gender: RecordedGender; reasonBn: string; confidence: 'strong' | 'likely' } | null {
  const bn = String(nameBn || '').trim();
  const enTokens = String(name || '').trim().toLowerCase().split(/[\s.]+/).filter(Boolean);
  const en = ` ${String(name || '').trim().toLowerCase()} `;

  const femaleBn = FEMALE_MARKERS_BN.find(m => bn.includes(m));
  const maleBn = MALE_MARKERS_BN.find(m => bn.includes(m));
  const femaleEn = FEMALE_MARKERS_EN.find(m => enTokens.includes(m.replace('.', '')) || en.includes(` ${m} `));
  const maleEn = MALE_MARKERS_EN.find(m => enTokens.includes(m.replace('.', '')) || en.includes(` ${m} `));

  const female = femaleBn || femaleEn;
  const male = maleBn || maleEn;
  const strong = (bnList: string[], enList: string[]) =>
    bnList.some(m => bn.includes(m)) ||
    enList.some(m => enTokens.includes(m.replace('.', '')) || en.includes(` ${m} `));
  if (female && !male) return { gender: 'female', reasonBn: `নামে “${femaleBn || femaleEn}” আছে`, confidence: strong(STRONG_FEMALE_BN, STRONG_FEMALE_EN) ? 'strong' : 'likely' };
  if (male && !female) return { gender: 'male', reasonBn: `নামে “${maleBn || maleEn}” আছে`, confidence: strong(STRONG_MALE_BN, STRONG_MALE_EN) ? 'strong' : 'likely' };
  return null;
}

export interface GenderCounts {
  male: number;
  female: number;
  unknown: number;
  suggestedMale: number;
  suggestedFemale: number;
  strongMale: number;
  strongFemale: number;
  ambiguous: number;
}

export function genderCounts(students: Student[]): GenderCounts {
  const out: GenderCounts = { male: 0, female: 0, unknown: 0, suggestedMale: 0, suggestedFemale: 0, strongMale: 0, strongFemale: 0, ambiguous: 0 };
  for (const s of students) {
    const g = recordedGender(s);
    if (g === 'male') out.male++;
    else if (g === 'female') out.female++;
    else {
      out.unknown++;
      const sug = suggestGenderFromName(s.nameBn, s.name);
      if (sug?.gender === 'male') { out.suggestedMale++; if (sug.confidence === 'strong') out.strongMale++; }
      else if (sug?.gender === 'female') { out.suggestedFemale++; if (sug.confidence === 'strong') out.strongFemale++; }
      else out.ambiguous++;
    }
  }
  return out;
}

export interface ClassGenderCount {
  classLevel: string;
  male: number;
  female: number;
  unknown: number;
}

/** শ্রেণি অনুযায়ী ছাত্র/ছাত্রী (শুধু যেসব শ্রেণিতে শিক্ষার্থী আছে)। */
export function classGenderCounts(students: Student[], classNames: string[]): ClassGenderCount[] {
  const order = [...classNames];
  for (const s of students) {
    if (s.classLevel && !order.includes(s.classLevel)) order.push(s.classLevel);
  }
  return order
    .map(classLevel => {
      const inClass = students.filter(s => s.classLevel === classLevel);
      const c = genderCounts(inClass);
      return { classLevel, male: c.male, female: c.female, unknown: c.unknown };
    })
    .filter(r => r.male + r.female + r.unknown > 0);
}

export function matchesGenderFilter(s: Student, filter: GenderFilter): boolean {
  if (filter === 'all') return true;
  const g = recordedGender(s);
  if (filter === 'unknown') return g === null;
  return g === filter;
}

/**
 * ভর্তি ফর্মে নাম লিখলেই ছেলে/মেয়ে নিজে বসে (16 Dec 2026)।
 * user নিজে বেছে থাকলে (touched) সেটাই থাকে; দ্বিধার নামে খালি
 * থাকে — নিজে বাছতে হবে। ভুল হলে পরে ঠিক করা যাবে (সাগর)।
 */
export function autoGenderForForm(
  nameBn: string,
  name: string,
  current: string,
  touched: boolean,
): 'male' | 'female' | 'other' | '' {
  if (touched) return (current as any) || '';
  return suggestGenderFromName(nameBn, name)?.gender ?? '';
}
