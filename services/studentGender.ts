/**
 * ছেলে/মেয়ে আলাদা করা (16 Dec 2026; নামের তালিকা বড় করা 17 Dec)।
 *
 * রেকর্ডে gender থাকলে সেটাই সত্য — filter আর count শুধু recorded
 * gender দিয়ে। gender না থাকলে নাম থেকে শুধু ধারণা (suggestion)
 * দেখানো হয়; রেকর্ড বদলায় কেবল অধ্যক্ষ নিশ্চিত করলে (UI-এর
 * ছেলে/মেয়ে বোতাম → updateStudent)। এই ফাইল নিজে কিছু save করে না।
 *
 * অগ্রাধিকার: স্পষ্ট উপসর্গ (মোছাঃ/মোসাঃ, মোঃ/মোহাম্মদ) > মেয়েদের
 * প্রত্যয় (আক্তার/খাতুন/বেগম/সুলতানা) > প্রচলিত নিজের নাম >
 * ছেলেদের পদবি-ধাঁচ (হোসেন/ইসলাম/উদ্দিন/রহমান)। তাই
 * "মরিয়ম ইসলাম" মেয়ে, "তামিম হোসেন" ছেলে। সত্যিকারের দ্বিধার
 * নাম (নূর, কিরণ, রুমি…) null — সিদ্ধান্ত দরকার তালিকায় থাকে।
 * strong = প্রায় নিশ্চিত (উপসর্গ/প্রত্যয়/পদবি-ধাঁচ), এক চাপে
 * নিশ্চিত করা যায়। likely = প্রচলিত নাম, একে একে দেখে নিশ্চিত।
 * নিজের নাম token মিলিয়ে ধরা হয় — "রিয়াদ"-এ "রিয়া" ধরা পড়ে না।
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

// --- strong ধাঁচ ---
const FEMALE_PREFIX_BN = ['মোছাঃ', 'মোছা:', 'মোছা', 'মোসাঃ', 'মোসা:', 'মোসা', 'মোসাম্মৎ', 'মুসাম্মাৎ', 'মোসাম্মত', 'মুসাম্মত', 'মিস'];
const MALE_PREFIX_BN = ['মোঃ', 'মো:', 'মোহাম্মদ', 'মোহাম্মাদ', 'মুহাম্মদ', 'মোহাম্মেদ', 'মোহা', 'আব্দুল', 'আবদুল', 'আব্দুর', 'আবদুর', 'আব্দুস', 'আবদুস', 'হাফেজ', 'মাওলানা', 'মুফতি', 'কারী', 'আলহাজ'];
const FEMALE_SUFFIX_BN = ['আক্তার', 'খাতুন', 'বেগম', 'সুলতানা', 'পারভীন', 'পারবীন', 'নাহার', 'বানু', 'বিবি'];
const MALE_SUFFIX_BN = ['উদ্দিন', 'হোসেন', 'ইসলাম', 'রহমান'];
const FEMALE_PREFIX_EN = ['mst', 'miss', 'mosammat', 'musammat'];
const MALE_PREFIX_EN = ['md', 'mohammad', 'mohammed', 'muhammad', 'mohamad', 'abdul', 'abdur', 'abdus', 'hafez', 'mawlana', 'mufti', 'qari', 'alhaj'];
const FEMALE_SUFFIX_EN = ['aktar', 'akter', 'khatun', 'begum', 'sultana', 'parvin', 'parveen', 'nahar', 'banu', 'bibi'];
const MALE_SUFFIX_EN = ['uddin', 'hossain', 'hossan', 'hussain', 'islam', 'rahman'];

// --- প্রচলিত নিজের নাম (likely) ---
const FEMALE_NAMES_BN = [
  'মরিয়ম','মারিয়াম','ফারিহা','রাফিয়া','ফাতেমা','আয়েশা','খাদিজা','হাফসা','সুমাইয়া','রুমাইসা',
  'জান্নাত','জান্নাতুল','নুসরাত','তাসনিম','শারমিন','রোকেয়া','হালিমা','আমিনা','জয়নব','সাফিয়া',
  'রাবেয়া','নাজমা','শাহিনা','রেহানা','ফারজানা','তানজিলা','তামান্না','রুমা','শিলা','নাজনীন',
  'ফারহানা','সাদিয়া','নাদিয়া','লামিয়া','সামিয়া','রাইসা','মাইশা','আফরিন','তানিয়া','সানিয়া',
  'রিয়া','প্রিয়া','দিয়া','নীলা','শাপলা','বৃষ্টি','মেঘলা','কেয়া','পপি','রোজিনা',
  'সেলিনা','শাহানা','রুবিনা','হাসিনা','জেসমিন','ইয়াসমিন','শিরিন','নার্গিস','ফেরদৌসী','মাহমুদা',
  'মাসুদা','রশিদা','হামিদা','জাহিদা','সাজিদা','খালেদা','মাজেদা','রোকসানা','আফসানা','তাসলিমা',
  'নাসরিন','শবনম','মুনমুন','ঝুমুর','রিনা','মিনা','লিনা','হেনা','রেখা','সাথী',
  'মুক্তা','রত্না','স্বপ্না','অনন্যা','সুমনা','রুমানা','শাহনাজ','মেহজাবিন','আফরোজা','দিলরুবা',
  'নওশিন','তাবাসসুম','ফারিয়া','আরিফা','লাবনী','মৌমিতা','ঐশী','অন্তরা','ইশরাত','সুরাইয়া',
  'রুকাইয়া','হুমাইরা','কুলসুম','আসমা','সালমা','নাজিয়া','রাজিয়া','শামীমা','হাবিবা','লতিফা',
  'আজিজা','করিমা','রহিমা','জমিলা','নূরজাহান','ফিরোজা','আনোয়ারা','মনোয়ারা','দিলারা','সেতারা',
  'আয়রা','ইনায়া','আলিশা','আরিশা','আয়াত','মাহিরা','জারা','সারা','হানা','লায়লা',
  'মায়া','তায়েবা','তৈয়বা','সাবরিনা','সাবিনা','রাবিনা','নাবিলা','শাকিলা','আকলিমা','মুসলিমা',
  'আলিমা','ফাহিমা','নাঈমা','রাইহানা','রেহনুমা','শায়লা','নায়লা','তামিমা','মিম','স্নেহা',
  'আফিয়া','মারিয়া','জাহান','আরমিন','শান্তা','তারা','সুমি','ইমা','আলমা','নাসিমা',
  'মাহিয়া','মাহিনা','মাহিরা','মাহিশা','মাহজাবিন','মেহেরুন','মেহের','আঞ্জুমান','আঞ্জুম','শারমিনা',
  'শারমিলা','শর্মিলা','শর্মী','পারুল','পারমিতা','পাপিয়া','পাপড়ি','ফুল','ফুলমতি','চম্পা',
  'চামেলি','বেলি','জুঁই','গোলাপ','গোলাপি','আলেয়া','আলিফা','আলিমা','আলিনা',
];
const MALE_NAMES_BN = [
  'তামিম','রাফি','সাকিব','আরিফ','শাকিল','রাকিব','নাঈম','ফাহিম','ইমরান','সোহেল',
  'রুবেল','মামুন','শাহাদাত','হাসান','করিম','আহমেদ','আহমদ','আলী','ওমর','ওসমান',
  'ইউসুফ','ইব্রাহিম','ইসমাইল','ইসহাক','ইয়াকুব','মুসা','ঈসা','দাউদ','সোলাইমান','হারুন',
  'জাকারিয়া','ইয়াহিয়া','বিলাল','হামজা','জায়েদ','খালিদ','তারিক','সালমান','ফয়সাল','ফাহাদ',
  'সাদ','সাঈদ','মাহমুদ','মাসুদ','মাহবুব','মনির','মিজান','মিলন','মিঠুন','রানা',
  'রনি','রবি','রাসেল','রায়হান','রিয়াদ','রিফাত','রিয়াজ','শাহিন','শাহরিয়ার','শাহরুখ',
  'শাহেদ','শাহাব','শাহজাহান','শামসুল','শফিক','শরিফ','সাইফুল','সাইদুল','সাইফ','সাব্বির',
  'সাজ্জাদ','সাজিদ','সাবিত','সাবির','সামিউল','সামি','সায়েম','সায়মন','সোহাগ','সোহান',
  'সুমন','সুজন','সৈকত','তানভীর','তানজিদ','তানজিম','তানিম','তাহমিদ','তাহসান','তাহের',
  'তালহা','তাওহিদ','তৌহিদ','তৌফিক','তৌসিফ','তুহিন','তুষার','দেলোয়ার','দিদার','দীপু',
  'নাজমুল','নাজিম','নাজির','নাইম','নাসির','নাসিম','নাবিল','নাহিদ','নাহিয়ান','নেয়ামত',
  'নুরুল','নূরুল','নুরুজ্জামান','পাভেল','পলাশ','ফজলুল','ফজলু','ফয়েজ','ফরহাদ','ফারুক',
  'ফারহান','ফিরোজ','বাবুল','বাবু','বাদল','বাদশা','বাপ্পি','বায়েজিদ','বিল্লাল','বেলাল',
  'মইনুল','মঈন','মকবুল','মজিবুর','মঞ্জুর','মতিউর','মতিন','মনজুর','মনিরুল','মনিরুজ্জামান',
  'মমিন','মমিনুল','ময়নুল','মহসিন','মাহতাব','মাহদি','মাহফুজ','মাহবুবুর','মাহমুদুল','মাহমুদুর',
  'মিজানুর','মিনহাজ','মিরাজ','মিশু','মুকুল','মুজিব','মুজিবুর','মুনীর','মুনির','মুনতাসির',
  'মুরাদ','মুরশিদ','মুর্শিদ','মুশফিক','মুস্তাফিজ','মুহিব','মুহিন','মেহেদী','মেহেদি','মেরাজ',
  'মোখলেস','মোখলেছ','মোজাম্মেল','মোতালেব','মোতাহার','মোবারক','মোস্তফা','মোস্তাক','মোস্তাফিজুর','মোহন',
  'যুবায়ের','রইস','রকিবুল','রকিব','রফিক','রফিকুল','রবিউল','রবিন','রমজান','রশিদ',
  'রশিদুল','রসুল','রহমত','রহিম','রহিমুল','রাকিবুল','রাগিব','রাজু','রাজিব','রাজীব',
  'রাতুল','রাব্বি','রাব্বী','রামিম','রাশেদ','রাশেদুল','রাশেদুজ্জামান','রাহাত','রাহিম','রাহুল',
  'রিয়াজুল','রিয়াদুল','রিফাতুল','রিমন','রিয়ন','রিয়ান','আকাশ','সাগর','শান্ত','আরমান',
  'শামীম','ইমন','আলম','আরাফাত','সাদমান','আল-আমিন','আলআমিন','আমিনুল','আমিন','আনিস',
  'আনিসুর','আনোয়ার','আবু','আবুল','আবু বকর','আকরাম','আকমল','আখতার','আজিজ','আজিজুল',
  'আজমল','আতিক','আতিকুর','আতাউর','আতাউল','আদনান','আনিছ','আনিছুর','আফজাল','আফসার','মোসাদ্দেক','মিসবাহ','মেসবাহ',
];
const FEMALE_NAMES_EN = [
  'mariam','maryam','fariha','rafia','fatema','fatima','ayesha','aisha','khadija','hafsa',
  'sumaiya','rumaisa','jannat','jannatul','nusrat','tasnim','sharmin','rokeya','halima','amina',
  'zainab','joynob','safia','rabeya','nazma','shahina','rehana','farzana','tanjila','tamanna',
  'ruma','shila','naznin','farhana','sadia','nadia','lamia','samia','raisa','maisha',
  'afrin','tania','sania','riya','priya','diya','nila','shapla','bristy','meghla',
  'keya','popi','rozina','selina','shahana','rubina','hasina','jesmin','yasmin','shirin',
  'nargis','ferdousi','mahmuda','masuda','rashida','hamida','jahida','sajida','khaleda','majeda',
  'roksana','afsana','taslima','nasrin','shabnam','munmun','jhumur','rina','mina','lina',
  'hena','rekha','sathi','mukta','ratna','swapna','ananya','sumona','rumana','shahnaz',
  'mehjabin','afroza','dilruba','nowshin','tabassum','faria','arifa','laboni','moumita','oishi',
  'antara','ishrat','suraiya','rukaiya','humaira','kulsum','asma','salma','nazia','razia',
  'shamima','habiba','latifa','aziza','karima','rahima','jamila','nurjahan','firoza','anowara',
  'monowara','dilara','setara','ayra','inaya','alisha','arisha','ayat','mahira','zara',
  'sara','hana','layla','maya','tayeba','sabrina','sabina','nabila','shakila','aklima',
  'muslima','alima','fahima','naima','raihana','shayla','nayla','tamima','mim','sneha',
  'afia','maria','jahan','armin','shanta','tara','sumi','ima','alma','nasima',
];
const MALE_NAMES_EN = [
  'tamim','rafi','sakib','shakib','arif','shakil','rakib','naim','naeem','fahim',
  'imran','sohel','rubel','mamun','shahadat','hasan','hassan','karim','ahmed','ahmad',
  'ali','omar','osman','usman','yusuf','ibrahim','ismail','ishaq','yakub','musa',
  'isa','daud','sulaiman','harun','zakaria','yahya','bilal','hamza','zayed','khalid',
  'tariq','salman','faisal','fahad','saad','sayed','mahmud','masud','mahbub','monir',
  'mizan','milon','rana','roni','rasel','rayhan','riyad','rifat','riyaz','shahin',
  'shahriar','shahed','shahab','shahjahan','shamsul','shafik','sharif','saiful','saidul','saif',
  'sabbir','sajjad','sajid','sabit','sami','sayem','sohag','sohan','sumon','sujon',
  'saikat','tanvir','tanjid','tanjim','tanim','tahmid','tahsan','taher','talha','tawhid',
  'touhid','toufiq','tausif','tuhin','tushar','delowar','didar','nazmul','nazim','nazir',
  'nasir','nasim','nabil','nahid','nahian','nurul','nuruzzaman','pavel','polash','fazlul',
  'fayez','forhad','faruk','farhan','firoz','babul','badal','bappi','bayezid','belal',
  'moinul','mokbul','mojibur','manjur','motiur','motin','monirul','momin','mominul','moinul',
  'mohsin','mahtab','mahdi','mahfuz','mizanur','minhaj','miraz','mukul','mujib','mujibur',
  'munir','murad','mushfiq','mustafiz','mehedi','mehdi','meraj','mokhles','mozammel','motaleb',
  'mobarak','mostofa','mostak','jubayer','rokibul','rafiq','rafiqul','robiul','robin','ramjan',
  'rashid','rashidul','rahim','rakibul','raju','rajib','ratul','rabbi','ramim','rashed',
  'rashedul','rahat','rahim','rahul','rimon','riyan','akash','sagor','shanto','arman',
  'shamim','imon','alam','arafat','sadman','alamin','aminul','amin','anis','anisur',
  'anowar','abu','abul','akram','akmal','akhtar','aziz','azizul','ajmal','atik',
  'atikur','ataur','adnan','afjal','afsar',
];

type Suggestion = { gender: RecordedGender; reasonBn: string; confidence: 'strong' | 'likely' };
const hit = (gender: RecordedGender, marker: string, confidence: 'strong' | 'likely'): Suggestion =>
  ({ gender, reasonBn: `নামে “${marker}” আছে`, confidence });

export function suggestGenderFromName(
  nameBn?: string | null,
  name?: string | null,
): Suggestion | null {
  const bnTokens = String(nameBn || '').trim().split(/[\s\-.,]+/).filter(Boolean);
  const enTokens = String(name || '').trim().toLowerCase().split(/[\s\-.,]+/).filter(Boolean);
  if (bnTokens.length === 0 && enTokens.length === 0) return null;

  const prefixBn = (list: string[]) => bnTokens.find(t => list.some(p => t === p || ((p.includes('ঃ') || p.includes(':') || p.length >= 5) && t.startsWith(p))));
  const prefixEn = (list: string[]) => enTokens.find(t => list.includes(t));
  const suffixBn = (list: string[]) => bnTokens.find(t => list.some(s => t === s || t.endsWith(s)));
  const suffixEn = (list: string[]) => enTokens.find(t => list.includes(t));
  const givenBn = (list: string[]) => bnTokens.find(t => list.includes(t));
  const givenEn = (list: string[]) => enTokens.find(t => list.includes(t));

  // 1) স্পষ্ট উপসর্গ সবকিছুর আগে (মোছাঃ … হোসেন = মেয়ে)।
  const fPrefix = prefixBn(FEMALE_PREFIX_BN) || prefixEn(FEMALE_PREFIX_EN);
  if (fPrefix) return hit('female', fPrefix, 'strong');
  const mPrefix = prefixBn(MALE_PREFIX_BN) || prefixEn(MALE_PREFIX_EN);
  if (mPrefix) return hit('male', mPrefix, 'strong');

  // 2) মেয়েদের প্রত্যয় (আক্তার/খাতুন/বেগম/সুলতানা…)।
  const fSuffix = suffixBn(FEMALE_SUFFIX_BN) || suffixEn(FEMALE_SUFFIX_EN);
  if (fSuffix) return hit('female', fSuffix, 'strong');

  // 3) প্রচলিত নিজের নাম — পদবি-ধাঁচের আগে, যাতে
  //    "মরিয়ম ইসলাম" মেয়েই থাকে। দুই দিকের নাম থাকলে দ্বিধা।
  const fGiven = givenBn(FEMALE_NAMES_BN) || givenEn(FEMALE_NAMES_EN);
  const mGiven = givenBn(MALE_NAMES_BN) || givenEn(MALE_NAMES_EN);
  const mSuffixEarly = suffixBn(MALE_SUFFIX_BN) || suffixEn(MALE_SUFFIX_EN);
  if (fGiven && !mGiven) return hit('female', fGiven, 'likely');
  if (mGiven && !fGiven) return mSuffixEarly ? hit('male', mSuffixEarly, 'strong') : hit('male', mGiven, 'likely');
  if (fGiven && mGiven) return null;

  // 4) ছেলেদের পদবি-ধাঁচ (হোসেন/ইসলাম/উদ্দিন/রহমান)।
  const mSuffix = suffixBn(MALE_SUFFIX_BN) || suffixEn(MALE_SUFFIX_EN);
  if (mSuffix) return hit('male', mSuffix, 'strong');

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
