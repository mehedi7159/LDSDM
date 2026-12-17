// Mobile exam marks-entry toggle + expanded Bengali Muslim name inference.
// Run: npx tsx scripts/verify-mobile-exam-toggle-gender-names-2026-12-17.ts
import { readFileSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
};
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

const { suggestGenderFromName } = await import('../services/studentGender');
const g = (bn: string, en = '') => suggestGenderFromName(bn, en)?.gender ?? null;
const c = (bn: string, en = '') => suggestGenderFromName(bn, en)?.confidence ?? null;

// Explicit prefixes / suffix patterns named by Sagor.
eq('মোছাঃ → female strong', [g('মোছাঃ মরিয়ম'), c('মোছাঃ মরিয়ম')], ['female', 'strong']);
eq('মোসাঃ → female strong', [g('মোসাঃ ফারিহা'), c('মোসাঃ ফারিহা')], ['female', 'strong']);
eq('মোসাম্মৎ → female strong', g('মোসাম্মৎ রাফিয়া'), 'female');
eq('মোঃ → male strong', [g('মোঃ তামিম'), c('মোঃ তামিম')], ['male', 'strong']);
eq('মোহাম্মদ → male strong', g('মোহাম্মদ রাফি'), 'male');
eq('আক্তার → female strong', [g('রাফিয়া আক্তার'), c('রাফিয়া আক্তার')], ['female', 'strong']);
eq('খাতুন → female strong', g('মরিয়ম খাতুন'), 'female');
eq('বেগম → female strong', g('ফারিহা বেগম'), 'female');
eq('সুলতানা → female strong', g('রাফিয়া সুলতানা'), 'female');
eq('হোসেন → male strong', [g('তামিম হোসেন'), c('তামিম হোসেন')], ['male', 'strong']);
eq('ইসলাম → male strong alone as surname', [g('রাফি ইসলাম'), c('রাফি ইসলাম')], ['male', 'strong']);
eq('উদ্দিন → male strong', g('সাইফ উদ্দিন'), 'male');
eq('রহমান → male strong', g('আরিফ রহমান'), 'male');
eq('joined উদ্দিন suffix', g('মহিউদ্দিন'), 'male');
eq('joined আক্তার suffix', g('সুমাইয়াআক্তার'), 'female');

// Female given name wins over a male-looking surname; prefix wins too.
eq('মরিয়ম ইসলাম → female', g('মরিয়ম ইসলাম'), 'female');
eq('ফারিহা হোসেন → female', g('ফারিহা হোসেন'), 'female');
eq('মোছাঃ … হোসেন → female', g('মোছাঃ জান্নাত হোসেন'), 'female');
eq('মোঃ … ইসলাম → male', g('মোঃ রাফি ইসলাম'), 'male');

// Expanded likely lists (fixture, not a sample of one or two).
const femaleNames = [
  'মরিয়ম','মারিয়াম','ফারিহা','রাফিয়া','ফাতেমা','আয়েশা','খাদিজা','হাফসা','সুমাইয়া','রুমাইসা',
  'জান্নাত','নুসরাত','তাসনিম','শারমিন','রোকেয়া','হালিমা','আমিনা','জয়নব','সাফিয়া','রাবেয়া',
  'নাজমা','শাহিনা','রেহানা','ফারজানা','তানজিলা','তামান্না','রুমা','শিলা','নাজনীন','ফারহানা',
  'সাদিয়া','নাদিয়া','লামিয়া','সামিয়া','রাইসা','মাইশা','আফরিন','তানিয়া','সানিয়া','রিয়া',
  'প্রিয়া','দিয়া','নীলা','শাপলা','বৃষ্টি','মেঘলা','কেয়া','পপি','রোজিনা','সেলিনা',
  'শাহানা','রুবিনা','হাসিনা','জেসমিন','ইয়াসমিন','শিরিন','নার্গিস','ফেরদৌসী','মাহমুদা','মাসুদা',
  'রশিদা','হামিদা','জাহিদা','সাজিদা','খালেদা','মাজেদা','রোকসানা','আফসানা','তাসলিমা','নাসরিন',
  'শবনম','মুনমুন','ঝুমুর','রিনা','মিনা','লিনা','হেনা','রেখা','সাথী','মুক্তা',
  'রত্না','স্বপ্না','অনন্যা','সুমনা','রুমানা','শাহনাজ','মেহজাবিন','আফরোজা','দিলরুবা','নওশিন',
  'তাবাসসুম','ফারিয়া','আরিফা','লাবনী','মৌমিতা','ঐশী','অন্তরা','ইশরাত','সুরাইয়া','রুকাইয়া',
  'হুমাইরা','কুলসুম','আসমা','সালমা','নাজিয়া','রাজিয়া','শামীমা','হাবিবা','লতিফা','আজিজা',
  'করিমা','রহিমা','জমিলা','নূরজাহান','ফিরোজা','আনোয়ারা','মনোয়ারা','দিলারা','সেতারা','আয়রা',
  'ইনায়া','আলিশা','আরিশা','আয়াত','মাহিরা','জারা','সারা','হানা','লায়লা','মায়া',
  'তায়েবা','সাবরিনা','সাবিনা','নাবিলা','শাকিলা','আকলিমা','মুসলিমা','আলিমা','ফাহিমা','নাঈমা',
  'রাইহানা','শায়লা','নায়লা','তামিমা','মিম','স্নেহা','আফিয়া','জান্নাতুল','নুসরাত জাহান','ফাতেমা জান্নাত',
];
for (const n of femaleNames) eq(`female likely: ${n}`, [g(n), c(n)], ['female', 'likely']);

const maleNames = [
  'তামিম','রাফি','সাকিব','আরিফ','শাকিল','রাকিব','নাঈম','ফাহিম','ইমরান','সোহেল',
  'রুবেল','মামুন','শাহাদাত','হাসান','করিম','আহমেদ','আহমদ','আলী','ওমর','ওসমান',
  'ইউসুফ','ইব্রাহিম','ইসমাইল','ইসহাক','ইয়াকুব','মুসা','ঈসা','দাউদ','সোলাইমান','হারুন',
  'জাকারিয়া','ইয়াহিয়া','বিলাল','হামজা','জায়েদ','খালিদ','তারিক','সালমান','ফয়সাল','ফাহাদ',
  'সাঈদ','মাহমুদ','মাসুদ','মাহবুব','মনির','মিজান','মিলন','রানা','রনি','রাসেল',
  'রায়হান','রিয়াদ','রিফাত','রিয়াজ','শাহিন','শাহরিয়ার','শাহেদ','শাহাব','শাহজাহান','শামসুল',
  'শফিক','শরিফ','সাইফুল','সাইদুল','সাইফ','সাব্বির','সাজ্জাদ','সাজিদ','সাবিত','সামি',
  'সায়েম','সোহাগ','সোহান','সুমন','সুজন','সৈকত','তানভীর','তানজিদ','তানজিম','তানিম',
  'তাহমিদ','তাহসান','তাহের','তালহা','তাওহিদ','তৌহিদ','তৌফিক','তৌসিফ','তুহিন','তুষার',
  'দেলোয়ার','দিদার','নাজমুল','নাজিম','নাজির','নাসির','নাসিম','নাবিল','নাহিদ','নাহিয়ান',
  'নুরুল','নুরুজ্জামান','পাভেল','পলাশ','ফজলুল','ফয়েজ','ফরহাদ','ফারুক','ফারহান','ফিরোজ',
  'বাবুল','বাদল','বাপ্পি','বায়েজিদ','বেলাল','মইনুল','মকবুল','মজিবুর','মঞ্জুর','মতিউর',
  'মতিন','মনিরুল','মমিন','মমিনুল','ময়নুল','মহসিন','মাহতাব','মাহদি','মাহফুজ','মিজানুর',
  'মিনহাজ','মিরাজ','মুকুল','মুজিব','মুজিবুর','মুনির','মুরাদ','মুশফিক','মুস্তাফিজ','মেহেদী',
  'মোখলেস','মোজাম্মেল','মোতালেব','মোবারক','মোস্তফা','মোস্তাক','যুবায়ের','রকিবুল','রফিক','রফিকুল',
  'রবিউল','রবিন','রমজান','রশিদ','রশিদুল','রহিম','রাকিবুল','রাজু','রাজিব','রাতুল',
  'রাব্বি','রামিম','রাশেদ','রাশেদুল','রাহাত','রাহিম','রাহুল','রিমন','রিয়ান','আকাশ',
  'সাগর','শান্ত','আরমান','শামীম','ইমন','আলম','আরাফাত','সাদমান',
];
for (const n of maleNames) eq(`male likely: ${n}`, [g(n), c(n)], ['male', 'likely']);

eq('আব্দুল্লাহ → male strong', [g('আব্দুল্লাহ'), c('আব্দুল্লাহ')], ['male', 'strong']);
eq('মোসাদ্দেক not মোসা prefix', g('মোসাদ্দেক'), 'male');
eq('মিসবাহ not মিস prefix', g('মিসবাহ'), 'male');
// English spellings, exact-token (Riyad must not match Riya).
eq('Mariam EN', g('', 'Mariam Akter'), 'female');
eq('Fariha EN', g('', 'Fariha Islam'), 'female');
eq('Rafia EN', g('', 'Rafia Khatun'), 'female');
eq('Tamim EN', g('', 'Tamim Hasan'), 'male');
eq('Riyad EN not Riya', g('', 'Riyad'), 'male');
eq('রিয়াদ BN not রিয়া', g('রিয়াদ'), 'male');
eq('Mst EN strong', [g('', 'Mst. Mariam'), c('', 'Mst. Mariam')], ['female', 'strong']);
eq('Md EN strong', [g('', 'Md. Tamim'), c('', 'Md. Tamim')], ['male', 'strong']);

// Truly ambiguous / unisex / conflicting stays decision (null).
for (const n of ['নূর','নুর','কিরণ','চাঁদ','রুমি','তাহসিন','তাসিন','নূর মোহাম্মদ']) {
  // নূর মোহাম্মদ has explicit male marker, so it is the exception below.
  if (n === 'নূর মোহাম্মদ') eq('নূর মোহাম্মদ → male', g(n), 'male');
  else eq(`ambiguous stays null: ${n}`, g(n), null);
}
eq('conflicting given names → null', g('রাফিয়া তামিম'), null);
eq('empty → null', g('', ''), null);

// --- Mobile exam toggle wiring ---
const mobile = read('components/StaffMobileApp.tsx');
check('mobile pulls desktop switches', mobile.includes('setMarkEntryEnabled') && mobile.includes('confirmMarkEntryEnabledCloudSync') && mobile.includes('updateExam') && mobile.includes('confirmExamsCloudSync'));
check('toggle principal/admin only', /canToggleMarkEntry\s*=\s*userRole === 'principal'/.test(mobile));
check('toggle confirm dialog', mobile.includes('pendingMarkEntryToggle') && mobile.includes('নম্বর এন্ট্রি খুলবেন') && mobile.includes('নম্বর এন্ট্রি বন্ধ করবেন'));
check('opening sets global + exam allowed', mobile.includes('setMarkEntryEnabled(true)') && mobile.includes('markEntryAllowed: true'));
check('closing sets exam allowed false only', mobile.includes('markEntryAllowed: false'));
check('cloud confirm both switches', mobile.includes('confirmMarkEntryEnabledCloudSync(globalNext)') && mobile.includes('confirmExamsCloudSync(examsPayload)'));
check('amber failure + retry same payload', mobile.includes('markEntryToggleFailure') && mobile.includes('retryMarkEntryToggle') && mobile.includes('RETRY_LABEL'));
check('badge reflects effective open', mobile.includes('isMarkEntryAllowedForExam(selected, markEntryEnabled)') && mobile.includes('নম্বর এন্ট্রি {open'));
check('toggle button on exam detail', mobile.includes('data-mobile-mark-entry-toggle'));
check('no false success before cloud', mobile.includes('cloud-এ নিশ্চিত হয়েছে'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
