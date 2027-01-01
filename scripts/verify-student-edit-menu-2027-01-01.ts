import * as fs from 'fs';

// Sagor ১ জানুয়ারি ২০২৭: মোবাইল ছাত্র কার্ডের ⋮ মেনুতে সম্পাদনা
// অপশন থাকলে ভালো হতো। শিক্ষক কার্ডে (17 Dec) সম্পাদনা আছে,
// ছাত্র কার্ডে শুধু নিষ্ক্রিয়/ডিলিট ছিল। সম্পাদনা বিদ্যমান মোবাইল
// ভর্তি ফর্মটাই prefilled খুলবে (শিক্ষক pattern), updateStudent +
// cloud confirm দিয়ে save হবে, ID বদলাবে না।
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const app = fs.readFileSync('components/StaffMobileApp.tsx', 'utf8');
const slice = (from: string, to: string) => {
  const a = app.indexOf(from);
  return a < 0 ? '' : app.slice(a, app.indexOf(to, a));
};

// ১. ছাত্র ⋮ মেনু: সম্পাদনা সবার উপরে, তারপর নিষ্ক্রিয়/সক্রিয়, ডিলিট।
const menu = slice('canManageStudents && studentMenuId === st.id', 'filteredMobileStudents.length > 100');
ok('ছাত্র মেনু canManageStudents gate-এ আছে', menu.length > 0);
ok('মেনুতে সম্পাদনা আছে', menu.includes("isEn ? 'Edit' : 'সম্পাদনা'"));
ok('সম্পাদনা মেনুর সবার উপরে',
  menu.indexOf('সম্পাদনা') > -1 &&
  menu.indexOf('সম্পাদনা') < menu.indexOf('নিষ্ক্রিয় করুন') &&
  menu.indexOf('নিষ্ক্রিয় করুন') < menu.indexOf("'ডিলিট'"));
ok('সম্পাদনা startMobileStudentEdit ডাকে', menu.includes('startMobileStudentEdit(st)'));

// ২. Edit শুরু: ফর্ম prefill করে একই মোবাইল ফর্ম খোলে।
const start = slice('const startMobileStudentEdit', 'const handleMobileTeacherSubmit');
ok('startMobileStudentEdit আছে', start.length > 0);
ok('editingStudentId বসে', start.includes('setEditingStudentId(st.id)'));
ok('নাম/শ্রেণি/রোল prefill হয়',
  start.includes('setAdmNameBn') && start.includes('setAdmClass') && start.includes('setAdmRoll'));
ok('মোবাইল ফর্ম খোলে (desktop নয়)', start.includes("handleOpenModule('mobile_admission_form')"));

// ৩. Save: updateStudent + cloud confirm, ID/অবস্থা অক্ষত, ব্যর্থ হলে amber+retry।
const submit = slice('const handleMobileAdmissionSubmit', 'const retryMobileAdmissionSync');
const editBranch = submit.slice(0, submit.indexOf('const takenStudentIds'));
ok('edit branch আছে', editBranch.includes('editingStudentId'));
ok('updateStudent দিয়ে save', editBranch.includes('updateStudent({ ...existing'));
ok('edit-এ নতুন studentId বসে না', !editBranch.includes('studentId:'));
ok('cloud confirm হয়', editBranch.includes('confirmStudentsCloudSync'));
ok('ব্যর্থ হলে amber failure + pending retry',
  editBranch.includes('setAdmissionCloudFailure') && editBranch.includes('setPendingAdmissionSave'));
ok('সফল হলে তালিকায় ফেরে', editBranch.includes("handleOpenModule('students')"));

// ৪. ফর্মের শিরোনাম/বোতাম edit mode-এ বদলায়; নতুন ভর্তি edit mode মুছে দেয়।
const form = slice("activeSubModule === 'mobile_admission_form'", "activeSubModule === 'mobile_teacher_form'");
ok('ফর্ম শিরোনাম শিক্ষার্থী সম্পাদনা', form.includes('শিক্ষার্থী সম্পাদনা'));
ok('বোতাম পরিবর্তন সংরক্ষণ করুন', form.includes('পরিবর্তন সংরক্ষণ করুন'));
ok('নতুন শিক্ষার্থী বোতাম edit mode মুছে দেয়',
  slice("isEn ? 'New student'", 'studentsSearch').includes('setEditingStudentId(null)') ||
  app.includes('startMobileAdmission'));

// ৫. Audit: শিক্ষক ⋮ মেনুতে সম্পাদনা আগের মতোই আছে।
const teacherMenu = slice('canManageTeachers && teacherMenuId === t.id', 'selectedMobileTeacher &&');
ok('শিক্ষক মেনুতে সম্পাদনা আছে (audit)', teacherMenu.includes("isEn ? 'Edit' : 'সম্পাদনা'"));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
