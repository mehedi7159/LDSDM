// Mobile forms batch (15 Dec 2026, Sagor screenshot): destructive
// actions leave the student card front for a 3-dot menu; তথ্য/যোগাযোগ
// stay on the front. নতুন ভর্তি opens a dedicated mobile form, not the
// full desktop student page. Top form-shaped passthroughs (add
// teacher / subject / class) get native mobile forms too.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

const studentsPage = src.slice(
  src.indexOf("activeSubModule === 'mobile_students'"),
  src.indexOf('PRINCIPAL: LEAVE APPLICATIONS')
);
check('students page found', studentsPage.length > 1000);

// 1. Card front: তথ্য + যোগাযোগ; delete/deactivate only in 3-dot menu.
check('3-dot menu state exists', src.includes('studentMenuId'));
check('3-dot button on card', studentsPage.includes('MoreVertical'));
check('তথ্য button on card front', studentsPage.includes("'তথ্য'") || studentsPage.includes('>তথ্য<') || studentsPage.includes("isEn ? 'Details' : 'তথ্য'"));
check('যোগাযোগ button on card front', studentsPage.includes('যোগাযোগ'));
check('no-phone contact is honest/disabled', studentsPage.includes('ফোন নম্বর নেই') && /disabled=\{!phone\}/.test(studentsPage));
// The destructive labels may only appear inside the menu block.
const menuStart = studentsPage.indexOf('studentMenuId === st.id');
const menuBlock = menuStart >= 0 ? studentsPage.slice(menuStart, menuStart + 2600) : '';
check('menu block found', menuBlock.length > 200);
check('deactivate inside menu', menuBlock.includes('নিষ্ক্রিয় করুন'));
check('delete inside menu', menuBlock.includes('ডিলিট'));
const outsideMenu = menuStart >= 0
  ? studentsPage.slice(0, menuStart) + studentsPage.slice(menuStart + 2600)
  : studentsPage;
check('no deactivate button outside menu', !outsideMenu.includes("active ? (isEn ? 'Deactivate' : 'নিষ্ক্রিয় করুন')"));
check('delete still confirm + trash-first handler', studentsPage.includes('ConfirmDialog') && src.includes('deleteStudent(studentToDelete.id)'));

// 2. Dedicated mobile admission form.
check('admission route native', /student_admission:\s*'mobile_admission_form'/.test(src));
check('admission form in native modules', src.includes("'mobile_admission_form'") && /NATIVE_MODULES = \[[^\]]*mobile_admission_form/.test(src));
check('admission form screen rendered', src.includes("activeSubModule === 'mobile_admission_form'"));
check('home quick action still admission door', src.includes("id: 'admission'") && src.includes("moduleKey: 'student_admission'"));
check('addStudent wired', src.includes('addStudent('));
check('auto ID year+roll rule', /getFullYear\(\)/.test(src) && src.includes('resolveUniqueStudentId'));
check('admission cloud confirm + amber failure', src.includes('confirmStudentsCloudSync') && src.includes('admissionCloudFailure'));
check('admission fields: name/class/guardian/phone/fee', ['admNameBn', 'admClass', 'admGuardian', 'admPhone', 'admFee'].every(k => src.includes(k)));

// 3. Top form-shaped passthroughs get native forms.
check('add teacher native form', src.includes('mobile_teacher_form') && src.includes('addTeacher('));
check('staff page add door goes native', !src.includes("setActiveSubModule('staff_directory')"));
check('add subject native form', src.includes('showSubjectForm') && src.includes('addSubject('));
check('add class native form', src.includes('showClassForm') && src.includes('addClass('));
check('subject/class cloud confirms', src.includes('confirmSubjectsCloudSync') && src.includes('confirmClassesCloudSync'));

// 4. Premium/dark parity on new screens.
const formsRegion = src.slice(src.indexOf("activeSubModule === 'mobile_admission_form'"), src.indexOf('PASSTHROUGH (shared desktop modules)'));
check('forms use premium cards', (formsRegion.match(/premiumCardCls/g) ?? []).length >= 2);
check('forms dark parity', formsRegion.includes('dark:'));

// 5. Named-option pages (Sagor clarification): each tile its own page.
for (const [from, to] of [
  ['absent_students', 'mobile_absent'],
  ['guardian_info', 'mobile_guardians'],
  ['former_students', 'mobile_former'],
  ['class_wise_students', 'mobile_class_students'],
  ['student_profile', 'mobile_profile_search'],
  ['class_section_setup', 'mobile_classes'],
  ['finance_reports', 'mobile_finance_reports'],
  ['results', 'mobile_results'],
  ['academic_calendar', 'mobile_calendar'],
] as const) {
  check(`named page ${from} -> ${to}`, new RegExp(`${from}:\\s*'${to}'`).test(src)
    && src.includes(`activeSubModule === '${to}'`));
}
// Guardian child-profile door must not be remapped: student_profile
// route lives in PRINCIPAL_NATIVE_ROUTES only.
const principalRoutes = src.slice(src.indexOf('PRINCIPAL_NATIVE_ROUTES'), src.indexOf('NATIVE_MODULES'));
const directoryRoutes = src.slice(src.indexOf('DIRECTORY_NATIVE_ROUTES'), src.indexOf('PRINCIPAL_NATIVE_ROUTES'));
check('student_profile remap principal-only', principalRoutes.includes('mobile_profile_search')
  && !directoryRoutes.includes('student_profile'));

// 6. Reject decisions confirm first (leave/member/admission).
check('pendingReject confirm exists', src.includes('pendingReject') && src.includes('বাতিল নিশ্চিতকরণ'));
check('no direct leave reject tap', !src.includes("handleLeaveDecisionMobile(l.id, 'REJECTED')}\n"));
check('no direct member reject tap', !/onClick=\{\(\) => handleMemberDecisionMobile\(m, 'REJECTED'\)\}/.test(src));
check('no direct admission reject tap', !src.includes("decide(a.id, 'rejected')"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
