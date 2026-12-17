// Mobile teacher card ⋮ menu (17 Dec 2026 audit): the mobile staff
// directory cards had no delete/edit/more-actions, so TEST teachers
// (MDR-T031/T032) could not be removed from the phone. The card now
// mirrors the student card: তথ্য + যোগাযোগ on the front, সম্পাদনা /
// ডিলিট inside the 3-dot menu, principal/admin only, delete confirmed
// and trash-first through the existing deleteTeacher cloud confirm.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/StaffMobileApp.tsx', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const check = (name: string, ok: boolean) => {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

const staffPage = src.slice(
  src.indexOf("activeSubModule === 'mobile_staff'"),
  src.indexOf('BATCH 3: EXAMS')
);
check('staff page found', staffPage.length > 1000);

// 1. 3-dot menu exists on the teacher card, principal/admin only.
check('teacher menu state exists', src.includes('teacherMenuId'));
check('3-dot button on teacher card', staffPage.includes('MoreVertical'));
check('menu gated to principal/admin home', src.includes("canManageTeachers = userRole === 'principal'")
  && staffPage.includes('canManageTeachers'));
check('deleteTeacher destructured from context', /^\s*deleteTeacher,/m.test(src));

// 2. Card front: তথ্য + যোগাযোগ (same design as student card).
check('তথ্য button on card front', staffPage.includes("isEn ? 'Details' : 'তথ্য'"));
check('যোগাযোগ button on card front', staffPage.includes("isEn ? 'Contact' : 'যোগাযোগ'"));
check('no-phone contact honest/disabled', staffPage.includes('ফোন নম্বর নেই') && /disabled=\{!t\.phone\}/.test(staffPage));

// 3. সম্পাদনা / ডিলিট only inside the menu block.
const menuStart = staffPage.indexOf('teacherMenuId === t.id');
const menuBlock = menuStart >= 0 ? staffPage.slice(menuStart, menuStart + 2200) : '';
check('menu block found', menuBlock.length > 200);
check('edit inside menu', menuBlock.includes('সম্পাদনা'));
check('delete inside menu', menuBlock.includes('ডিলিট'));
const outsideMenu = menuStart >= 0
  ? staffPage.slice(0, menuStart) + staffPage.slice(menuStart + 2200)
  : staffPage;
check('no delete action outside menu', !outsideMenu.includes('setTeacherToDelete(t)'));

// 4. Delete: confirm dialog, trash-first handler, cloud outcome
//    reported (never a false success), retry on failure.
check('delete confirm dialog on staff page', staffPage.includes('ConfirmDialog')
  && staffPage.includes('শিক্ষক ডিলিট নিশ্চিতকরণ'));
check('confirm mentions trash bin restore', staffPage.includes('ট্র্যাশ বিনে জমা হবে'));
check('delete handler calls deleteTeacher', src.includes('deleteTeacher(target.id)'));
check('delete failure kept visible with retry', src.includes('teacherDeleteFailure')
  && staffPage.includes('RETRY_LABEL'));

// 5. Edit: reuses the mobile teacher form prefilled, saves through
//    updateTeacher + staff cloud confirm; add flow unchanged.
check('edit state exists', src.includes('editingTeacherId'));
check('edit prefills the form', src.includes('startMobileTeacherEdit'));
check('edit saves via updateTeacher', src.includes('updateTeacher({ ...existing'));
check('edit cloud confirm + amber failure', src.includes('confirmStaffCloudSync(res.nextTeachers, res.nextUsers)')
  && src.includes('teacherCloudFailure'));
check('add flow still addTeacher', src.includes('addTeacher({'));
check('edit form hides password + auto-code note', src.includes("editingTeacherId ? 'শিক্ষক সম্পাদনা'"));

// 6. Info sheet for তথ্য.
check('teacher info sheet', src.includes('selectedMobileTeacher') && staffPage.includes('setSelectedMobileTeacher(t)'));

console.log(`\n${pass}/${pass + fail} passed`);
if (fail > 0) process.exit(1);
