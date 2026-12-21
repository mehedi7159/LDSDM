// 21 Dec (Sagor screenshot): marks-entry save bar + bottom menu floated
// over the cards while the keyboard was open. Rule: entry save bars are
// in-flow at the end of the list; the bottom nav hides while typing.
import * as fs from 'fs';
import { isTextEntryElement } from '../hooks/useKeyboardOpen';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const mobile = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
const layout = fs.readFileSync('components/Layout.tsx', 'utf8');

// No floating/sticky save bar anywhere in the mobile app.
ok('mobile: no sticky bottom save bar', !mobile.includes('sticky bottom-['));
ok('mobile: no fixed bottom bar except nav', (mobile.match(/fixed bottom-0/g) || []).length === 1);

// All four entry save bars still exist (in-flow now).
for (const label of ['হাজিরা সংরক্ষণ করুন', 'স্টাফ হাজিরা সংরক্ষণ করুন', 'নম্বর সংরক্ষণ করুন', 'ফি গ্রহণ করে রসিদ সংরক্ষণ করুন']) {
  ok(`save bar kept: ${label}`, mobile.includes(label));
}
ok('marks next button kept', mobile.includes('পরের'));

// Bottom padding so the last card clears the fixed nav.
ok('mobile: pb-24 bottom padding', mobile.includes('pb-24'));
ok('layout: pb-24 bottom padding', layout.includes('pb-24'));

// Bottom nav hides while keyboard open, both shells.
ok('mobile nav hides on keyboard', mobile.includes('useKeyboardOpen') && /keyboardOpen \? 'hidden'/.test(mobile));
ok('layout nav hides on keyboard', layout.includes('useKeyboardOpen') && /keyboardOpen \? 'hidden'/.test(layout));

// Keyboard detection helper.
ok('number input = typing', isTextEntryElement('INPUT', 'number'));
ok('text input = typing', isTextEntryElement('INPUT', 'text'));
ok('textarea = typing', isTextEntryElement('TEXTAREA'));
ok('select = typing', isTextEntryElement('SELECT'));
ok('checkbox != typing', !isTextEntryElement('INPUT', 'checkbox'));
ok('button != typing', !isTextEntryElement('BUTTON'));
ok('div != typing', !isTextEntryElement('DIV'));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
