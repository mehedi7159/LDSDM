// ছেলে/মেয়ে আলাদা তালিকা (16 Dec 2026 evening): recorded gender
// drives filter + counts; missing gender gets a name-based SUGGESTION
// only — the record changes solely when the principal confirms.
// Run: npx tsx scripts/verify-student-gender-split-2026-12-16.ts
import { readFileSync, existsSync } from 'fs';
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

check('service exists', existsSync(join(root, 'services/studentGender.ts')));
const {
  recordedGender, suggestGenderFromName, genderCounts, autoGenderForForm,
  classGenderCounts, matchesGenderFilter,
} = await import('../services/studentGender');

// --- recorded gender normalization ---
eq('male', recordedGender({ gender: 'male' }), 'male');
eq('female', recordedGender({ gender: 'female' }), 'female');
eq('M', recordedGender({ gender: 'M' as any }), 'male');
eq('F', recordedGender({ gender: 'F' as any }), 'female');
eq('ছেলে', recordedGender({ gender: 'ছেলে' as any }), 'male');
eq('মেয়ে', recordedGender({ gender: 'মেয়ে' as any }), 'female');
eq('empty → null', recordedGender({ gender: '' }), null);
eq('missing → null', recordedGender({}), null);
eq('other → null', recordedGender({ gender: 'other' }), null);

// --- name suggestion (never a record change) ---
eq('মোঃ → male', suggestGenderFromName('মোঃ নাজিম', 'Md Nazim')?.gender, 'male');
eq('মোহাম্মদ → male', suggestGenderFromName('মোহাম্মদ রাফি', '')?.gender, 'male');
eq('আব্দুল → male', suggestGenderFromName('আব্দুল করিম', '')?.gender, 'male');
eq('উদ্দিন → male', suggestGenderFromName('সাইফ উদ্দিন', '')?.gender, 'male');
eq('মোসাম্মৎ → female', suggestGenderFromName('মোসাম্মৎ ফাতেমা', '')?.gender, 'female');
eq('আক্তার → female', suggestGenderFromName('সুমাইয়া আক্তার', '')?.gender, 'female');
eq('খাতুন → female', suggestGenderFromName('রহিমা খাতুন', '')?.gender, 'female');
eq('ফাতেমা → female', suggestGenderFromName('ফাতেমা জান্নাত', '')?.gender, 'female');
eq('Md → male', suggestGenderFromName('', 'Md. Hasan')?.gender, 'male');
eq('Mst → female', suggestGenderFromName('', 'Mst. Ruma')?.gender, 'female');
eq('ambiguous → null', suggestGenderFromName('নূর', 'Nur'), null);
eq('empty → null', suggestGenderFromName('', ''), null);

// --- admission form auto-select (editable, confused stays blank) ---
eq('form: মোঃ auto male', autoGenderForForm('মোঃ রাফি', '', '', false), 'male');
eq('form: আক্তার auto female', autoGenderForForm('সুমাইয়া আক্তার', '', '', false), 'female');
eq('form: confused blank', autoGenderForForm('নূর', 'Nur', '', false), '');
eq('form: manual choice kept', autoGenderForForm('মোঃ রাফি', '', 'female', true), 'female');
eq('form: name cleared → blank', autoGenderForForm('', '', 'male', false), '');

// --- counts: recorded separate from suggestion ---
const students: any[] = [
  { id: '1', classLevel: 'Class 6', gender: 'male', nameBn: 'মোঃ আকাশ', name: 'Akash' },
  { id: '2', classLevel: 'Class 6', gender: 'female', nameBn: 'ফাতেমা', name: 'Fatema' },
  { id: '3', classLevel: 'Class 6', nameBn: 'সুমাইয়া আক্তার', name: 'Sumaiya' },
  { id: '4', classLevel: 'Class 7', nameBn: 'আব্দুল হক', name: 'Abdul' },
  { id: '5', classLevel: 'Class 7', nameBn: 'নূর', name: 'Nur' },
];
eq('genderCounts', genderCounts(students),
  { male: 1, female: 1, unknown: 3, suggestedMale: 1, suggestedFemale: 1, strongMale: 1, strongFemale: 1, ambiguous: 1 });
eq('মোঃ strong', suggestGenderFromName('মোঃ নাজিম', '')?.confidence, 'strong');
eq('আক্তার strong', suggestGenderFromName('সুমাইয়া আক্তার', '')?.confidence, 'strong');
eq('ফাতেমা likely', suggestGenderFromName('ফাতেমা জান্নাত', '')?.confidence, 'likely');
eq('classGenderCounts', classGenderCounts(students, ['Class 6', 'Class 7', 'Class 8']), [
  { classLevel: 'Class 6', male: 1, female: 1, unknown: 1 },
  { classLevel: 'Class 7', male: 0, female: 0, unknown: 2 },
]);

// --- filter uses recorded gender only ---
check('male filter: recorded only', matchesGenderFilter(students[0], 'male') && !matchesGenderFilter(students[3], 'male'));
check('female filter: recorded only', matchesGenderFilter(students[1], 'female') && !matchesGenderFilter(students[2], 'female'));
check('unknown filter', matchesGenderFilter(students[2], 'unknown') && !matchesGenderFilter(students[0], 'unknown'));
check('all filter', students.every(s => matchesGenderFilter(s, 'all')));

// --- UI wiring (mobile + desktop) ---
const mobile = read('components/StaffMobileApp.tsx');
check('mobile gender chips state', mobile.includes('studentsGender'));
check('mobile class-wise gender counts', mobile.includes('classGenderCounts'));
check('mobile suggestion + confirm', mobile.includes('suggestGenderFromName') && mobile.includes('নাম থেকে ধারণা'));
check('mobile bulk strong confirm', mobile.includes('confirmStrongGenderSuggestions') && mobile.includes('এক চাপে'));
check('mobile ambiguous list', mobile.includes('সিদ্ধান্ত দরকার'));
check('mobile confirm saves via updateStudent', /gender:\s*g\b/.test(mobile) || mobile.includes('confirmStudentGender'));
const desktop = read('components/StudentManager.tsx');
check('desktop gender chips state', desktop.includes('filterGender'));
check('desktop class-wise gender counts', desktop.includes('classGenderCounts'));
check('desktop suggestion + confirm', desktop.includes('suggestGenderFromName') && desktop.includes('নাম থেকে ধারণা'));
check('desktop confirm saves via updateStudent', desktop.includes('confirmStudentGender'));
check('desktop bulk strong confirm', desktop.includes('confirmStrongGenderSuggestions') && desktop.includes('এক চাপে'));
check('desktop ambiguous list', desktop.includes('সিদ্ধান্ত দরকার'));
check('desktop admission form auto gender', desktop.includes('autoGenderForForm'));
check('mobile admission form auto gender', mobile.includes('autoGenderForForm'));
const officeForm = read('components/students/AdmissionApplicationManager.tsx');
check('office application form auto gender', officeForm.includes('autoGenderForForm'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
