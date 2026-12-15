// Mobile batch 5 (15 Dec 2026, Sagor: "ok baki gulo koro") — EVERY
// সব মডিউল named tile opens its own dedicated mobile page, zero
// passthrough to the resized desktop for principal/admin.
import { existsSync, readFileSync } from 'node:fs';

const read = (p: string) => {
  const url = new URL(p, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};
const shell = read('../components/StaffMobileApp.tsx');
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// ---- Batch-5 pages: file, export, label, desktop tab, native key ----
const pages: [string, string, string, string, string][] = [
  // file, export, label, tab, nativeKey
  ['Batch5Students', 'PromotionPage', 'শ্রেণি উত্তরণ', 'promotion', 'mobile_promotion'],
  ['Batch5Students', 'StudentReportsPage', 'শিক্ষার্থী রিপোর্ট', 'student_reports', 'mobile_student_reports'],
  ['Batch5Students', 'StudentIdCardsPage', 'আইডি কার্ড', 'student_id_cards', 'mobile_student_id_cards'],
  ['Batch5Students', 'StaffIdCardsPage', 'স্টাফ আইডি কার্ড', 'staff_id_cards', 'mobile_staff_id_cards'],
  ['Batch5Attendance', 'MonthlyAttendanceSheetPage', 'মাসিক হাজিরা শিট', 'monthly_attendance_sheet', 'mobile_monthly_attendance'],
  ['Batch5Attendance', 'SyncExamAttendancePage', 'পরীক্ষার মার্কশিটে সিঙ্ক', 'sync_exam_attendance', 'mobile_sync_exam_attendance'],
  ['Batch5Attendance', 'AttendanceReportsPage', 'হাজিরা রিপোর্ট', 'attendance_reports', 'mobile_attendance_reports'],
  ['Batch5Results', 'BlankMarksheetPage', 'ব্ল্যাঙ্ক মার্কশিট', 'blank_marksheet', 'mobile_blank_marksheet'],
  ['Batch5Results', 'TabulationSheetPage', 'ট্যাবুলেশন শিট', 'tabulation_sheet', 'mobile_tabulation'],
  ['Batch5Results', 'WebResultsPage', 'ওয়েব ফলাফল', 'web_results', 'mobile_web_results'],
  ['Batch5Results', 'ExamAnalyticsPage', 'ফলাফল অ্যানালিটিক্স', 'exam_analytics', 'mobile_exam_analytics'],
  ['Batch5Results', 'PublicWebResultsPage', 'পাবলিক ফলাফল', 'public_web_results', 'mobile_public_results'],
  ['Batch5System', 'StaffAnalyticsPage', 'জনবল অ্যানালিটিক্স', 'staff_analytics', 'mobile_staff_analytics'],
  ['Batch5System', 'RecycleBinPageMobile', 'রিসাইকেল বিন', 'recycle_bin', 'mobile_recycle_bin'],
  ['Batch5System', 'SuperadminAuditPage', 'সুপার অ্যাডমিন অডিট', 'superadmin_audit', 'mobile_superadmin_audit'],
  ['Batch5System', 'DiagnosticsPage', 'সিস্টেম ডায়াগনস্টিকস', 'system_diagnostics', 'mobile_diagnostics'],
  ['Batch5System', 'BackupPage', 'ব্যাকআপ কেন্দ্র', 'backup_recovery', 'mobile_backup'],
  ['Batch5System', 'BoardingMessPage', 'হোস্টেল/মেস', 'boarding_mess', 'mobile_boarding'],
  ['Batch5System', 'IslamicWelfarePage', 'ইসলামিক কল্যাণ', 'islamic_welfare', 'mobile_welfare'],
];
const fileSrc: Record<string, string> = {};
for (const f of ['Batch5Students', 'Batch5Attendance', 'Batch5Results', 'Batch5System']) {
  fileSrc[f] = read(`../components/mobile/${f}.tsx`);
  check(`${f}.tsx exists`, fileSrc[f].length > 0);
  check(`${f} premium tokens`, fileSrc[f].includes("bg-white dark:bg-[#161d1a]") && fileSrc[f].includes('var(--color-brand)'));
  check(`${f} dark parity`, (fileSrc[f].match(/dark:/g) || []).length > 30);
  check(`${f} desktop door labelled`, fileSrc[f].includes('ডেস্কটপে'));
}
for (const [file, name, label, tab, nativeKey] of pages) {
  check(`${name} exported`, new RegExp(`export function ${name}\\(`).test(fileSrc[file]));
  check(`${name} label`, fileSrc[file].includes(label));
  check(`route ${tab} -> ${nativeKey}`, shell.includes(`${tab}: '${nativeKey}'`));
  check(`native module ${nativeKey}`, shell.includes(`'${nativeKey}'`));
  check(`label map ${nativeKey}`, shell.includes(`${nativeKey}: '${label}'`));
  check(`render ${nativeKey}`, shell.includes(`activeSubModule === '${nativeKey}'`) && shell.includes(`<${name}`));
}

// ---- Zero passthrough: enumerate every directory tile ----
const groupsStart = shell.indexOf('const ALL_MODULE_GROUPS');
const groupsEnd = shell.indexOf('const NATIVE_MODULE_LABELS');
const groupsSrc = shell.slice(groupsStart, groupsEnd);
const tiles = [...groupsSrc.matchAll(/\{ tab: '([a-z_]+)', label: '([^']+)'/g)].map(m => ({ tab: m[1], label: m[2] }));
check('tiles enumerated >= 55', tiles.length >= 55);

// Route tables + native list parsed from source.
const routeBlock = (name: string) => {
  const start = shell.indexOf(`const ${name}`);
  const end = shell.indexOf('};', start);
  const body = shell.slice(start, end);
  const map: Record<string, string> = {};
  for (const m of body.matchAll(/([a-z_]+): '([a-z_]+)'/g)) map[m[1]] = m[2];
  return map;
};
const dirRoutes = routeBlock('DIRECTORY_NATIVE_ROUTES');
const principalRoutes = routeBlock('PRINCIPAL_NATIVE_ROUTES');
const nativeListMatch = shell.match(/const NATIVE_MODULES = \[([^\]]+)\]/);
const nativeModules = new Set([...(nativeListMatch?.[1] || '').matchAll(/'([a-z_]+)'/g)].map(m => m[1]));
// staff_attendance tile is itself a native module key.
for (const { tab, label } of tiles) {
  if (tab === 'dashboard') {
    check(`tile ${tab} (${label}) goes home`, shell.includes("item.tab === 'dashboard' ? goHome()"));
    continue;
  }
  const dest = principalRoutes[tab] || dirRoutes[tab] || tab;
  check(`tile ${tab} (${label}) native -> ${dest}`, nativeModules.has(dest));
}

// ---- Guardrails ----
const students = fileSrc['Batch5Students'];
const system = fileSrc['Batch5System'];
const results = fileSrc['Batch5Results'];
// Promotion: preview only, no bulk write from mobile.
check('promotion no bulk write', !/bulkUpdateStudents|promoteStudents|updateStudent\(/.test(students.slice(students.indexOf('export function PromotionPage'), students.indexOf('export function StudentReportsPage'))));
// Recycle bin: permanent delete super-admin only, restore via existing action.
check('recycle super-admin gate', system.includes('isSuperAdmin') && system.includes('permanentlyDeleteTrashItem'));
check('recycle restore existing action', system.includes('restoreTrashItem'));
// Diagnostics: never Discard.
check('diagnostics no discard', !system.includes('বাদ দিন') || system.includes('কখনো'));
check('diagnostics retry only', system.includes('আবার চেষ্টা'));
// Backup: no destructive action.
check('backup no destructive', !/deleteDoc|emptyTrash|permanentlyDelete/.test(system.slice(system.indexOf('export function BackupPage'), system.indexOf('export function BoardingMessPage'))));
// Results pages never edit protected public portal/marksheet components.
check('results no protected imports', !/WebResultView|BlankMarksheetView|AuthPage|StudentProfileView/.test(results));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
