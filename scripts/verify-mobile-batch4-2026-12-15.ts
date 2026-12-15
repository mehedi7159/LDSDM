// Mobile batch 4 (15 Dec 2026, Sagor: "koro") — dedicated native pages
// for TC, teacher/subject + duty distribution, payroll, fee structure,
// my settings, branding, SMS gateway, result SMS, syllabus.
// Source assertions only (coordinator wires routing in StaffMobileApp).
import { readFileSync } from 'node:fs';

const src = readFileSync(
  new URL('../components/mobile/Batch4Pages.tsx', import.meta.url),
  'utf8',
);
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) {
    pass++;
    console.log('PASS', name);
  } else {
    fail++;
    console.log('FAIL', name);
  }
};

// Every page exported, with its Bangla label + desktop tab mapping.
const pages: [string, string, string][] = [
  ['TcPage', 'ছাড়পত্র (TC)', 'student_tc'],
  ['TeacherAssignmentPage', 'শিক্ষক ও বিষয় বণ্টন', 'teacher_assignment'],
  ['StaffAssignmentsPage', 'দায়িত্ব ও বিষয় বণ্টন', 'staff_assignments'],
  ['PayrollPage', 'বেতন ও পে-রোল', 'staff_payroll'],
  ['FeeStructurePage', 'ফি কাঠামো', 'fee_structure'],
  ['MySettingsPage', 'আমার সেটিংস', 'user_settings'],
  ['BrandingPage', 'ব্র্যান্ডিং', 'branding_settings'],
  ['SmsGatewayPage', 'SMS গেটওয়ে', 'sms_gateway'],
  ['ResultSmsPage', 'ফলাফল SMS', 'result_sms'],
  ['SyllabusPage', 'সিলেবাস ও পাঠ পরিকল্পনা', 'syllabus_planner'],
];
for (const [name, label, tab] of pages) {
  check(`${name} exported`, new RegExp(`export function ${name}\\(`).test(src));
  check(`${name} label ${label}`, src.includes(label));
  check(`BATCH4_TABS ${tab}`, src.includes(`${tab}: '${label}'`));
}
check('BATCH4_TABS exported', src.includes('export const BATCH4_TABS'));
check('props onDesktop/onLogout', src.includes('onDesktop?: (tab: string) => void') && src.includes('onLogout?: () => void'));

// Premium design tokens + dark parity.
check('premium card token', src.includes("bg-white dark:bg-[#161d1a]") && src.includes('border-[#e7e2d9]'));
check('accent var(--color-brand)', src.includes('var(--color-brand)'));
check('dark parity throughout', (src.match(/dark:/g) || []).length > 80);
check('desktop door labelled', src.includes('ডেস্কটপে সম্পাদনা') && src.includes('function DesktopDoor'));

// Honest save pattern: syncing -> green only on confirm, amber + Retry.
check('SaveBanner amber + retry', src.includes('bg-amber-50') && src.includes('RETRY_LABEL'));
check('no success before confirm wording', src.includes('cloud-এ সংরক্ষিত হয়েছে'));

// TC: summary + desktop door, never invents a TC number, never flips status.
const tc = src.slice(src.indexOf('export function TcPage'), src.indexOf('function useAssignmentSaver'));
check('TC search + issued list', tc.includes('SearchBox') && tc.includes('দেওয়া ছাড়পত্রের তালিকা'));
check('TC no invented number', !/Math\.random/.test(tc) && !tc.includes('tcNumber'));
check('TC no status write', !tc.includes('updateStudent'));
check('TC desktop door', tc.includes('tab="student_tc"'));

// Assignments: existing actions + cloud confirm + unassigned highlighted.
check('teacher assign existing action', src.includes('assignTeacherToSubject({') && src.includes('archiveTeacherSubjectAssignment('));
check('teacher assign cloud confirm', src.includes('confirmTeacherSubjectAssignmentsCloudSync()'));
check('unassigned highlighted', src.includes('শিক্ষক দেওয়া হয়নি') && src.includes('কোনো বিষয় পাননি'));
check('duty assign existing action', src.includes('assignClassTeacher({') && src.includes('archiveClassTeacherAssignment('));
check('duty cloud confirm', src.includes('confirmClassTeacherAssignmentsCloudSync()'));
check('assignment local verify before success', src.includes('verifyLocal'));

// Payroll: existing transaction write + salary confirm, no prefilled amount.
const payroll = src.slice(src.indexOf('export function PayrollPage'), src.indexOf('export function FeeStructurePage'));
check('payroll addTransaction STAFF_SALARY', payroll.includes("category: 'STAFF_SALARY'") && payroll.includes('addTransaction({'));
check('payroll salary cloud confirm', payroll.includes('confirmFeeCloudSync(next, SALARY_CLOUD_FAILURE_MESSAGE)'));
check('payroll double-submit guard', payroll.includes('lastSubmitRef') && payroll.includes('confirmPendingRef'));
check('payroll no invented salary default', !payroll.includes('12000') && payroll.includes("useState('')"));

// Fee structure: existing update + confirm, legacy dual-write, disabled kept.
check('fee update + confirm', src.includes('updateFeeStructure(nextStructure)') && src.includes('confirmFeeStructuresCloudSync(nextStructures)'));
check('fee legacy dual-write', src.includes('toLegacyFields(amounts)') && src.includes('structureAmounts'));
check('fee class-wise list', src.includes('সব শ্রেণির মাসিক বেতন'));

// My settings: theme/accent/language + logout door.
const settings = src.slice(src.indexOf('export function MySettingsPage'), src.indexOf('export function BrandingPage'));
check('settings dark/accent/language', settings.includes('setDarkMode') && settings.includes('setAccentTheme') && settings.includes('setLanguage'));
check('settings logout via prop', settings.includes('onLogout?.()') && settings.includes('লগআউট করবেন?'));

// Branding: existing profile write + confirm; upload is a desktop door.
check('branding update + confirm', src.includes('updateSchoolProfile(profileData)') && src.includes('confirmSchoolProfileCloudSync(profileData)'));
check('branding upload desktop door', src.includes('লোগো/স্বাক্ষর/ওয়াটারমার্ক আপলোড'));

// SMS gateway: honest status, NO fake sending, NO api-key field.
const gateway = src.slice(src.indexOf('export function SmsGatewayPage'), src.indexOf('export function ResultSmsPage'));
check('gateway honest no-provider status', gateway.includes('কোনো গেটওয়ে প্রোভাইডার বাছাই করা হয়নি'));
check('gateway explains WhatsApp/phone SMS', gateway.includes('WhatsApp') && gateway.includes('নিজের ফোনের SMS অ্যাপ'));
check('gateway no dispatch call', !gateway.includes('dispatchSmsViaGateway'));
check('gateway no api key field', !/apiKey/i.test(gateway));
check('gateway no sent claim', !gateway.includes('পাঠানো হয়েছে।') || gateway.includes('“পাঠানো হয়েছে” নয়') || gateway.includes('ভুয়া রেকর্ড'));

// Result SMS: preview + wa.me/sms links, honest app_opened logging only.
const resultSms = src.slice(src.indexOf('export function ResultSmsPage'), src.indexOf('export function SyllabusPage'));
check('result sms exam/class select', resultSms.includes('batch4-result-exam') && resultSms.includes('classNamesMatch'));
check('result sms message preview', resultSms.includes('generateStudentResultSmsData') && resultSms.includes('data.message'));
check('result sms wa/sms links', resultSms.includes('buildWhatsAppLink') && resultSms.includes('buildSmsLink'));
check('result sms honest app_opened log', resultSms.includes("status: 'app_opened'"));
check('result sms never logs sent/delivered', !resultSms.includes("status: 'sent'") && !resultSms.includes("status: 'delivered'"));
check('result sms no-marks guard', resultSms.includes('নম্বর এন্ট্রি হয়নি') && resultSms.includes('hasMarks'));

// Syllabus: list + add/progress via existing service + schedule confirm.
const syllabus = src.slice(src.indexOf('export function SyllabusPage'));
check('syllabus list from context', syllabus.includes('syllabusItems.filter'));
check('syllabus add existing action', syllabus.includes('academicScheduleService.saveSyllabusItem(payload)'));
check('syllabus progress existing action', syllabus.includes('academicScheduleService.updateLessonProgress'));
check('syllabus cloud confirm', syllabus.includes('confirmScheduleCloudSync()'));
check('syllabus local re-read verify', syllabus.includes('getSyllabusItems()'));

// No new write paths anywhere: no direct cloud/firestore writes.
check('no direct firestore writes', !/setDoc|updateDoc|addDoc|deleteDoc/.test(src));
check('no fake SMS dispatch anywhere', !src.includes('dispatchSmsViaGateway('));

// Integration: every batch4 tile + diary routes to its native page.
const shell = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
for (const route of ["student_tc: 'mobile_tc'", "teacher_assignment: 'mobile_teacher_assignment'", "staff_assignments: 'mobile_staff_assignments'", "staff_payroll: 'mobile_payroll'", "fee_structure: 'mobile_fee_structure'", "user_settings: 'mobile_my_settings'", "branding_settings: 'mobile_branding'", "sms_gateway: 'mobile_sms_gateway'", "result_sms: 'mobile_result_sms'", "syllabus_planner: 'mobile_syllabus'", "principal_diary: 'mobile_diary'"]) {
  check('route ' + route, shell.includes(route));
}
check('diary tile in directory', shell.includes("label: 'অধ্যক্ষ ডায়েরি'"));
check('diary door on home tasks', shell.includes("handleOpenModule('principal_diary')"));
check('diary rendered', shell.includes('<PrincipalDiary'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
