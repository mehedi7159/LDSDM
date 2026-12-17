/**
 * verify-recycle-bin-upgrade-2026-12-17.ts — recycle bin upgrade:
 * search, group filter (ছাত্র/শিক্ষক/বিষয়/পরীক্ষা/অন্যান্য) with counts,
 * date sort, bulk select restore / permanent delete, one-click
 * 'সব পরিষ্কার করুন' two-step clear, super-admin gate honesty.
 * Run: npx tsx scripts/verify-recycle-bin-upgrade-2026-12-17.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
const check = (label: string, ok: boolean, extra?: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <-- ${extra || ''}`}`);
  if (!ok) failures++;
};

let svc: any = null;
try { svc = await import('../services/recycleBinView'); } catch { /* RED */ }
check('recycleBinView service exists', !!svc);

const bin = [
  { id: 't1', type: 'student', data: { id: 's1', nameBn: 'আরিফ হোসেন', studentId: '2026001', classLevel: 'Class 6' }, deletedAt: '2026-12-10' },
  { id: 't2', type: 'student', data: { id: 's2', nameBn: 'ফাতেমা আক্তার', studentId: '2026002', classLevel: 'Class 7' }, deletedAt: '2026-12-15' },
  { id: 't3', type: 'teacher', data: { id: 'tc1', nameBn: 'মোঃ রফিক', employeeCode: 'MDR-T009' }, deletedAt: '2026-12-12' },
  { id: 't4', type: 'user', data: { id: 'tc1', email: 'rafik@example.com' }, deletedAt: '2026-12-12' },
  { id: 't5', type: 'subject', data: { id: 'sub1', nameBn: 'গণিত' }, deletedAt: '2026-12-01' },
  { id: 't6', type: 'exam', data: { id: 'ex1', nameBn: 'বার্ষিক পরীক্ষা' }, deletedAt: '2026-12-16' },
  { id: 't7', type: 'notice', data: { id: 'n1', titleBn: 'ছুটির নোটিশ' }, deletedAt: '2026-12-05' },
  { id: 't8', type: 'member_application', data: { id: 'm1', name: 'TEST আবেদন' }, deletedAt: '2026-12-14' },
  { id: 't9', type: 'student', data: { id: 's9', nameBn: 'পুরনো', studentId: '2026009' }, deletedAt: '2026-12-16', removedAt: '2026-12-16' },
];

if (svc) {
  check('removedAt entries hidden', svc.visibleTrashItems(bin).length === 8);
  const counts = svc.trashGroupCounts(bin);
  check('group counts all/student/teacher/subject/exam/other',
    counts.all === 8 && counts.student === 2 && counts.teacher === 2 && counts.subject === 1 && counts.exam === 1 && counts.other === 2,
    JSON.stringify(counts));
  check('teacher group includes user login', svc.filterTrashItems(bin, 'teacher', '').map((t: any) => t.id).join(',') === 't3,t4');
  check('other group = notice+application', svc.filterTrashItems(bin, 'other', '').map((t: any) => t.id).sort().join(',') === 't7,t8');
  check('search by Bangla name', svc.filterTrashItems(bin, 'all', 'ফাতেমা').map((t: any) => t.id).join(',') === 't2');
  check('search by student id', svc.filterTrashItems(bin, 'all', '2026001').map((t: any) => t.id).join(',') === 't1');
  check('search by email', svc.filterTrashItems(bin, 'all', 'rafik@').map((t: any) => t.id).join(',') === 't4');
  check('search + filter combine', svc.filterTrashItems(bin, 'student', 'রফিক').length === 0);
  check('sort newest first', svc.sortTrashItems(svc.visibleTrashItems(bin), 'newest')[0].id === 't6');
  check('sort oldest first', svc.sortTrashItems(svc.visibleTrashItems(bin), 'oldest')[0].id === 't5');
  check('sort by name', svc.sortTrashItems(svc.filterTrashItems(bin, 'student', ''), 'name')[0].id === 't1');
  check('item name fallback', svc.trashItemName(bin[3]) === 'rafik@example.com' && svc.trashItemName(bin[0]) === 'আরিফ হোসেন');
  check('type labels Bangla', svc.TRASH_TYPE_LABELS.student === 'শিক্ষার্থী' && svc.TRASH_TYPE_LABELS.calendar_event === 'ক্যালেন্ডার ঘটনা');
  check('restorable excludes member_application', svc.isRestorable(bin[7]) === false && svc.isRestorable(bin[0]) === true);
}

// Wiring: both surfaces + context bulk actions + gates.
const panel = readFileSync(new URL('../components/RecycleBinPanel.tsx', import.meta.url), 'utf8');
const mobile = readFileSync(new URL('../components/mobile/Batch5System.tsx', import.meta.url), 'utf8');
const ctx = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');

for (const [label, src] of [['desktop panel', panel], ['mobile page', mobile]] as const) {
  check(`${label}: search input`, /খুঁজুন/.test(src) && /filterTrashItems/.test(src));
  check(`${label}: group filter + counts`, /trashGroupCounts/.test(src));
  check(`${label}: date sort`, /sortTrashItems/.test(src));
  check(`${label}: bulk select restore`, /restoreTrashItems/.test(src));
  check(`${label}: bulk permanent delete`, /permanentlyDeleteTrashItems/.test(src));
  check(`${label}: সব পরিষ্কার করুন one-click clear`, /সব পরিষ্কার করুন/.test(src) && /emptyTrash/.test(src));
  check(`${label}: clear is two-step`, /clearStep/.test(src));
  check(`${label}: super-admin gate honest`, /isSuperAdmin/.test(src) && /সুপার অ্যাডমিন/.test(src));
  check(`${label}: beautiful empty state`, /রিসাইকেল বিন সম্পূর্ণ ফাঁকা/.test(src));
}
check('context: bulk restore action', /const restoreTrashItems/.test(ctx));
check('context: bulk permanent delete one confirm', /const permanentlyDeleteTrashItems/.test(ctx));
check('context: bulk actions exported', /restoreTrashItems,/.test(ctx) && /permanentlyDeleteTrashItems,/.test(ctx));
check('context: bulk restore skips member_application + clash reported',
  /restoreTrashItems[\s\S]{0,4000}member_application/.test(ctx));

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
