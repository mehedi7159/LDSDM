// Student list filter polish (18 Dec 2026): class chips one scroll row
// with counts, gender/status segmented with count badges, class-wise
// ছাত্র/ছাত্রী compact collapsible mini cards, same chip row on dues list.
// Run: npx tsx scripts/verify-student-filter-polish-2026-12-18.ts
import { readFileSync } from 'fs';
import { join } from 'path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}`); }
};

const app = read('components/StaffMobileApp.tsx');
const seg = read('components/ui/SegmentedControl.tsx');

// Shared chip row component: one horizontal scroll row, count pill.
check('FilterChipRow exists', /const FilterChipRow/.test(app));
check('chip row scrolls horizontally, no wrap', app.includes('overflow-x-auto') && app.includes('[scrollbar-width:none]'));
check('chip shows count pill', app.includes('chip-count'));
check('students use FilterChipRow', (app.match(/<FilterChipRow/g) || []).length >= 2);
check('class counts computed', app.includes('studentClassCounts'));
check('dues chips have debtor counts', app.includes('debtorClassCounts'));

// Segmented: stretch variant + badge counts used for gender/status.
check('segmented stretch variant', seg.includes('stretch'));
check('gender segmented badges', app.includes("badge: toBn(mobileGenderCounts.male)"));
check('status segmented badges', app.includes('studentStatusCounts'));
check('gender/status stretch', (app.match(/stretch/g) || []).length >= 2);

// Class-wise gender: collapsible, mini cards with proportion bar.
check('class gender collapsible details', app.includes('<details') && app.includes('শ্রেণি অনুযায়ী ছাত্র / ছাত্রী'));
check('mini card proportion bar', app.includes('gender-bar'));
check('bulk confirm still present', app.includes('confirmStrongGenderSuggestions'));
check('ambiguous list still present', app.includes('mobileAmbiguousGender.slice(0, 30)'));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
