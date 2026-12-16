/**
 * verify-academic-calendar-2026-12-16.ts — screenshot-style academic
 * calendar (month grid শনি–শুক্র, Friday dashed, today/selected,
 * type dots + legend, selected-day list + add) on desktop + mobile.
 * Run: npx tsx scripts/verify-academic-calendar-2026-12-16.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};

let svc: any = null;
try { svc = await import('../services/academicCalendarGrid'); } catch { /* RED */ }
check('academicCalendarGrid service exists', !!svc);

if (svc) {
  // Dec 2026: 1 Dec is Tuesday. Sat-first grid -> 3 leading blanks
  // (শনি রবি সোম), 31 days, Fridays 4/11/18/25.
  const cells = svc.buildMonthGrid(2026, 11);
  const days = cells.filter((c: any) => c.dateStr);
  check('grid Sat-first leading blanks = 3', cells.slice(0, 3).every((c: any) => !c.dateStr) && cells[3].dateStr === '2026-12-01', JSON.stringify(cells.slice(0, 5)));
  check('grid has 31 days, last 2026-12-31', days.length === 31 && days[30].dateStr === '2026-12-31');
  check('Fridays flagged 4/11/18/25', days.filter((c: any) => c.isFriday).map((c: any) => c.day).join(',') === '4,11,18,25');
  check('weekday header শনি..শুক্র', svc.WEEKDAY_LABELS_BN.join(' ') === 'শনি রবি সোম মঙ্গল বুধ বৃহস্পতি শুক্র');
  check('Bengali month/year label', svc.bnMonthYear(2026, 11) === 'ডিসেম্বর ২০২৬', svc.bnMonthYear(2026, 11));
  check('Bengali long date', svc.bnDateLong('2026-12-16') === '১৬ ডিসেম্বর ২০২৬', svc.bnDateLong('2026-12-16'));

  check('dot kind holiday', svc.eventDotKind('HOLIDAY', true) === 'holiday' && svc.eventDotKind('VACATION', false) === 'holiday' && svc.eventDotKind('EVENT', true) === 'holiday');
  check('dot kind exam', svc.eventDotKind('EXAM', false) === 'exam');
  check('dot kind event', svc.eventDotKind('EVENT', false) === 'event');
  check('dot kind other', svc.eventDotKind('MEETING', false) === 'other' && svc.eventDotKind('ACADEMIC_TERM', false) === 'other');

  const events = [
    { id: 'e1', title: 'Eid', titleBn: 'ঈদ', type: 'HOLIDAY', startDate: '2026-12-20', endDate: '2026-12-22', totalDays: 3, isHoliday: true },
    { id: 'e2', title: 'Mahfil', titleBn: 'মাহফিল', type: 'EVENT', startDate: '2026-12-16', endDate: '2026-12-16', totalDays: 1, isHoliday: false },
  ];
  const exams = [{ id: 'x1', name: 'Annual', nameBn: 'বার্ষিক পরীক্ষা', startDate: '2026-12-08', endDate: '2026-12-23' }];
  const notices = [
    { id: 'n1', title: 'বিজয় দিবস ছুটি', category: 'holiday', holidayStartDate: '2026-12-16', holidayEndDate: '2026-12-16', isActive: true },
    { id: 'n2', title: 'সাধারণ নোটিশ', category: 'general', isActive: true },
  ];
  const on16 = svc.itemsOnDate(events, exams, notices, '2026-12-16');
  check('16 Dec: event+exam+holiday-notice, general notice excluded',
    on16.length === 3 && on16.some((i: any) => i.source === 'calendar' && i.kind === 'event')
    && on16.some((i: any) => i.source === 'exam' && i.kind === 'exam' && i.readOnly)
    && on16.some((i: any) => i.source === 'notice' && i.kind === 'holiday' && i.readOnly), JSON.stringify(on16));
  check('range event covers middle day', svc.itemsOnDate(events, [], [], '2026-12-21').length === 1);
  check('empty day = no items', svc.itemsOnDate(events, exams, notices, '2026-12-05').length === 0);
  const dots = svc.dotsForMonth(events, exams, notices, 2026, 11);
  check('dots: 16 has event+exam+holiday', JSON.stringify([...(dots.get('2026-12-16') || [])].sort()) === JSON.stringify(['event', 'exam', 'holiday']), JSON.stringify([...dots.entries()]));
  check('dots: exam spans 8..23', dots.has('2026-12-08') && dots.has('2026-12-23') && !dots.has('2026-12-24'));
}

if (svc) {
  const events2 = [
    { id: 'e1', title: 'Eid', titleBn: 'ঈদ', type: 'HOLIDAY', startDate: '2026-12-20', endDate: '2026-12-22', totalDays: 3, isHoliday: true },
    { id: 'e2', title: 'Old', titleBn: 'পুরনো', type: 'EVENT', startDate: '2026-12-01', endDate: '2026-12-01', totalDays: 1, isHoliday: false },
  ];
  const exams2 = [{ id: 'x1', name: 'Annual', nameBn: 'বার্ষিক', startDate: '2026-12-18', endDate: '2026-12-23' }];
  const notices2 = [{ id: 'n1', title: 'ছুটির নোটিশ', category: 'holiday', holidayStartDate: '2026-12-25', holidayEndDate: '2026-12-25', isActive: true }];
  const up = svc.upcomingItems(events2, exams2, notices2, '2026-12-16', 14);
  check('upcoming sorted, past excluded, daysLeft', up.length === 3 && up[0].title === 'বার্ষিক' && up[0].daysLeft === 2 && up[1].daysLeft === 4 && up[2].daysLeft === 9, JSON.stringify(up));
  check('upcoming window excludes far', svc.upcomingItems(events2, exams2, notices2, '2026-12-16', 3).length === 1);
  check('holidayOnDate from event', svc.holidayOnDate(events2, [], '2026-12-21')?.title === 'ঈদ');
  check('holidayOnDate from notice', svc.holidayOnDate([], notices2, '2026-12-25')?.title === 'ছুটির নোটিশ');
  check('holidayOnDate none', svc.holidayOnDate(events2, notices2, '2026-12-16') === null);
}

const view = readFileSync(new URL('../components/academic/AcademicCalendarView.tsx', import.meta.url), 'utf8');
check('view renders month grid + legend + যোগ করুন', view.includes('buildMonthGrid') && view.includes('সাপ্তাহিক ছুটি') && view.includes('যোগ করুন'));
check('view: Friday dashed, today filled, selected ring', view.includes('border-dashed') && view.includes('isToday') && view.includes('isSelected'));
check('view: add/edit/delete reuse existing service + cloud confirm', view.includes('saveCalendarEvent') && view.includes('deleteCalendarEvent') && view.includes('confirmScheduleCloudSync'));
check('view: edit gated to principal/admin', view.includes('canEdit'));
const mobile = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
check('mobile calendar uses shared AcademicCalendarView (no desktop door)', mobile.includes('<AcademicCalendarView') && !mobile.includes('ঘটনা যোগ/সম্পাদনা · ডেস্কটপে'));

check('view: optional notice creation from event', view.includes('নোটিশও তৈরি করুন') && view.includes('addNotice'));
const diary = readFileSync(new URL('../services/principalDiary.ts', import.meta.url), 'utf8');
check('diary: calendar approaching todos', diary.includes('calendarEvents') && diary.includes("'calendar'"));
check('mobile: upcoming card all roles + diary passes calendar', mobile.includes('আসন্ন দিন') && mobile.includes('calendarEvents,') && mobile.includes("calendar: 'academic_calendar'"));
check('mobile: attendance holiday includes holiday notices', mobile.includes('holidayOnDate'));

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
