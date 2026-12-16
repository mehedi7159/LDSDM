import { SUPER_ADMIN_EMAIL } from './services/appConfig';
import { normalizeRoleKey, roleHomeTab } from './services/roleResolution';
import { resolveGuardianChildren } from './services/guardianScope';
import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { loadUserPrefs, applyPrefPreview } from './services/userPreferences';
import { switchTabWithTransition, type ViewTransitionOrigin } from './services/viewTransition';
import {
  fromOnlineApplication,
  toOfficeApplication,
  type OnlineAdmissionApplication,
  type OfficeAdmissionApplication,
} from './services/admissionApplicationsService';
import { AppProvider, useApp } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastContainer } from './components/ui/ToastContainer';
import { PwaUpdatePrompt } from './components/ui/PwaUpdatePrompt';
import { Layout } from './components/Layout';
import { AccessRestrictedView } from './components/AccessRestrictedView';
import { Button } from './components/ui/Button';
import { Download, LogOut, Smartphone } from 'lucide-react';
import { PendingApprovalView } from './components/PendingApprovalView';
import { ServerDataGate } from './components/ui/ServerDataGate';
import { SkeletonStatCard, SkeletonTable } from './components/ui/ShimmerSkeleton';

// ---------------------------------------------------------------------------
// Phase 5 — route-level code splitting.
// Heavy tab modules load on demand (the first time their tab is opened)
// instead of inflating the initial bundle. Kept eager:
// layout/sidebar, AppContext. LandingView / AuthPage went lazy
// 16 Dec 2026 (logged-in boot never renders them; the splash is
// the unauth fallback). Dashboard,
// StudentProfileView, VerifiedResultModal (jspdf/html2canvas chain),
// PublicAdmissionForm and the recovery modal are lazy (13 Dec 2026
// loading batch) — same screens, downloaded when first opened, so the
// PDF/charts vendor chunks no longer block first paint.
// ---------------------------------------------------------------------------
const LandingView = lazyWithRetry(() => import('./components/LandingView').then(m => ({ default: m.LandingView })));
const AuthPage = lazyWithRetry(() => import('./components/AuthPage').then(m => ({ default: m.AuthPage })));
const Dashboard = lazyWithRetry(() => import('./components/Dashboard').then(m => ({ default: m.Dashboard })));
const RecycleBinPage = lazyWithRetry(() => import('./components/RecycleBinPage').then(m => ({ default: m.RecycleBinPage })));
const VerifiedResultModal = lazyWithRetry(() => import('./components/VerifiedResultModal').then(m => ({ default: m.VerifiedResultModal })));
const LocalDataRecoveryModal = lazyWithRetry(() => import('./components/LocalDataRecoveryModal').then(m => ({ default: m.LocalDataRecoveryModal })));
const PublicAdmissionForm = lazyWithRetry(() => import('./components/PublicAdmissionForm').then(m => ({ default: m.PublicAdmissionForm })));
const StudentProfileView = lazyWithRetry(() => import('./components/StudentProfileView').then(m => ({ default: m.StudentProfileView })));
const StudentManager = lazyWithRetry(() => import('./components/StudentManager').then(m => ({ default: m.StudentManager })));
const FinanceManager = lazyWithRetry(() => import('./components/FinanceManager').then(m => ({ default: m.FinanceManager })));
const AcademicManager = lazyWithRetry(() => import('./components/academic/AcademicManager').then(m => ({ default: m.AcademicManager })));
const AttendanceManager = lazyWithRetry(() => import('./components/attendance/AttendanceManager').then(m => ({ default: m.AttendanceManager })));
const ExamResultsManager = lazyWithRetry(() => import('./components/examination/ExamResultsManager').then(m => ({ default: m.ExamResultsManager })));
const StaffManager = lazyWithRetry(() => import('./components/staff/StaffManager').then(m => ({ default: m.StaffManager })));
const TeacherEvaluationPage = lazyWithRetry(() => import('./components/TeacherEvaluation').then(m => ({ default: m.TeacherEvaluationPage })));
const ReportsSettingsManager = lazyWithRetry(() => import('./components/settings/ReportsSettingsManager').then(m => ({ default: m.ReportsSettingsManager })));
import type { ReportsSettingsSubTab } from './components/settings/ReportsSettingsManager';
const PortalsServicesManager = lazyWithRetry(() => import('./components/portals/PortalsServicesManager').then(m => ({ default: m.PortalsServicesManager })));
const GuardianPortal = lazyWithRetry(() => import('./components/GuardianPortal').then(m => ({ default: m.GuardianPortal })));
const StudentReportView = lazyWithRetry(() => import('./components/StudentReportView').then(m => ({ default: m.StudentReportView })));
const StudentIDCardGenerator = lazyWithRetry(() => import('./components/StudentIDCardGenerator').then(m => ({ default: m.StudentIDCardGenerator })));
const StaffMobileApp = lazyWithRetry(() => import('./components/StaffMobileApp').then(m => ({ default: m.StaffMobileApp })));
const SettingsPage = lazyWithRetry(() => import('./components/SettingsPage').then(m => ({ default: m.SettingsPage })));

// Suspense fallback shown only while a lazy tab module is downloading.
const TabLoadingFallback = () => (
  <div className="space-y-4 p-1">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <SkeletonStatCard />
      <SkeletonStatCard />
      <SkeletonStatCard />
      <SkeletonStatCard />
    </div>
    <SkeletonTable rows={5} />
  </div>
);

// Full-screen splash fallback (same design as index.html first paint)
// while the logged-out screens download.
const SplashFallback = () => (
  <div className="ldsdm-splash" role="status">
    <div className="ldsdm-splash-card">
      <div className="ldsdm-splash-logo" aria-hidden="true">
        <svg width="52" height="52" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M32 6a7.5 7.5 0 1 0 6.8 11.4A9 9 0 0 1 32 6Z" fill="#ffffff" opacity="0.95" />
          <path d="M32 26c-4.5-3.2-10.5-4.4-17-3.4v24.6c6.5-1 12.5.2 17 3.4 4.5-3.2 10.5-4.4 17-3.4V22.6c-6.5-1-12.5.2-17 3.4Z" fill="#ffffff" />
          <path d="M32 26v24.6" stroke="var(--color-brand)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M20 29.5c3-.4 6 0 8.5 1.2M20 35.5c3-.4 6 0 8.5 1.2M44 29.5c-3-.4-6 0-8.5 1.2M44 35.5c-3-.4-6 0-8.5 1.2" stroke="var(--color-brand)" strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
        </svg>
      </div>
      <h1 className="ldsdm-splash-name">লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা</h1>
      <p className="ldsdm-splash-system">মাদ্রাসা ম্যানেজমেন্ট সিস্টেম</p>
      <div className="ldsdm-splash-rule" aria-hidden="true"><i /><b /><i /></div>
      <div className="ldsdm-splash-track" aria-hidden="true"><div className="ldsdm-splash-bar" /></div>
      <p className="ldsdm-splash-status">লোড হচ্ছে…</p>
    </div>
  </div>
);

// Wrapper component to handle tab logic cleanly inside context
const AppContent = () => {
  const { 
    exams, 
    classes, 
    t, 
    language, 
    schoolProfile, 
    isAdmin, 
    isSuperAdmin,
    hasPermission,
    students, 
    subjects, 
    marks, 
    authUser,
    currentUser,
    userRole,
    effectiveRoles,
    institutionRoles,
    authClaims,
    authRole,
    currentMember,
    pinGuardianStudentId,
    logoutAdmin,
    isRecoveryModalOpen, 
    setIsRecoveryModalOpen,
    isAuthReady,
    isRoleResolved,
    activeTab,
    setActiveTab
  } = useApp();
  
  // User is authenticated if Firebase authUser OR role currentUser OR currentMember exists
  // — or a guardian PIN session is open (L7: no Firebase account, no role, just the PIN student id).
  const isAuthenticated = !!(authUser || currentUser || currentMember || pinGuardianStudentId);

  // Debounced verification & redirection to prevent screen flashing/looping
  const debounceRedirectRef = useRef<NodeJS.Timeout | null>(null);
  const [bypassAuthLoading, setBypassAuthLoading] = useState(false);
  const [unauthScreen, setUnauthScreen] = useState<'landing' | 'results' | 'login' | 'student_profile' | 'admission'>('landing');

  // 5 Dec 2026 (audit fix, Problem 2): an approved application sent
  // from the Online Admissions tracker — StudentManager opens the
  // prefilled Add Student form for it, then consumes it. The tracker
  // admits through the office prefill form: no instant student
  // creation, no STD- id; the office assigns roll/ID in the form.
  const [pendingAdmitApplication, setPendingAdmitApplication] = useState<OfficeAdmissionApplication | null>(null);
  const handleTrackerAdmitApplication = (app: OnlineAdmissionApplication) => {
    setPendingAdmitApplication(toOfficeApplication(fromOnlineApplication(app)));
    setActiveTab('admission_applications');
  };

  // Staff-path full-profile entry: the student id requested from the
  // compact StudentProfileModal ('বিস্তারিত প্রোফাইল'). Passed to the staff
  // student_profile tab only; the portal call site never receives it.
  const [profileStudentId, setProfileStudentId] = useState<string | undefined>(undefined);

  // Sidebar §10 shortcut: which Settings sub-tab to open. Null = the
  // default profile sub-tab. Set ONLY by the §10 shortcut (Layout's
  // onOpenSettingsSubTab); a plain Settings visit resets it to null,
  // so the shortcut cannot leak into later visits. This is routing
  // only — no permission gate is changed: the principal already opens
  // this same backup centre via Settings > Backup.
  const [settingsSubTab, setSettingsSubTab] = useState<ReportsSettingsSubTab | null>(null);
  // Desktop scrolls inside Layout's <main>, mobile scrolls the window — scroll both.
  const scrollPageToTop = () => {
    document.getElementById('ldsdm-main')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  };
  const handleLayoutTabChange = (tab: string, origin?: ViewTransitionOrigin) => {
    if (tab === 'settings') setSettingsSubTab(null);
    // Circular wipe from the clicked tab; scroll-to-top runs inside
    // the update so the new snapshot already shows the tab at top.
    switchTabWithTransition(() => {
      setActiveTab(tab);
      scrollPageToTop();
    }, origin);
  };
  const openSettingsSubTab = (subTab: string) => {
    setActiveTab('settings');
    setSettingsSubTab(subTab as ReportsSettingsSubTab);
  };

  // Clear a stale modal-requested id when leaving the profile tab, so a
  // later entry via another path (e.g. WebResultView's localStorage id)
  // is never overridden by an old initialStudentId (the view prefers the
  // prop over localStorage on mount).
  useEffect(() => {
    if (activeTab !== 'student_profile') setProfileStudentId(undefined);
    // 3 Dec 2026: a tab change must land at the top — the Reports header
    // button was only scrolled out of view (no scroll-to-top existed).
    scrollPageToTop();
  }, [activeTab]);

  // Open the full staff profile tab for one student (from the compact modal).
  const viewFullProfile = (studentId: string) => {
    setProfileStudentId(studentId);
    setActiveTab('student_profile');
  };

  // Determine if current user is one of the dedicated non-admin roles (Teacher, Cashier, Parent, Staff)
  const isNonAdminRole = useMemo(() => {
    if (isSuperAdmin || isAdmin || currentUser?.role === 'super_admin' || currentUser?.role === 'principal') return false;
    if (currentMember?.roleId === 'role_principal' || userRole === 'principal') return false;
    // Guardian PIN session (L7): no role, no Firebase account — but it
    // IS a non-admin guardian session: mobile gets StaffMobileApp's
    // parent home, desktop gets the "mobile only" message, exactly
    // like an email guardian.
    if (pinGuardianStudentId) return true;
    const roleId = currentMember?.roleId || authRole || currentUser?.role || '';
    return roleId === 'role_teacher' || roleId === 'teacher' || 
           roleId === 'role_accountant' || roleId === 'accountant' || 
           roleId === 'role_guardian' || roleId === 'guardian' || roleId === 'parent' ||
           roleId === 'role_staff' || roleId === 'staff';
  }, [isSuperAdmin, isAdmin, currentMember, authRole, currentUser, userRole, pinGuardianStudentId]);

  // Admin-tier mobile shell (13 Dec 2026, Sagor): principal,
  // super_admin AND plain admin get the same dedicated mobile home at
  // phone widths (StaffMobileApp) with every desktop module; desktop
  // ≥md keeps Layout+Dashboard exactly. Routing only — permission
  // gates (isTabAllowedForUser) are unchanged, no new access.
  const isAdminTierMobile = useMemo(() => {
    if (isSuperAdmin || isAdmin || currentUser?.role === 'super_admin') return true;
    if (currentUser?.role === 'principal' || currentMember?.roleId === 'role_principal' || userRole === 'principal') return true;
    return (effectiveRoles || []).includes('principal');
  }, [isSuperAdmin, isAdmin, currentUser, currentMember, userRole, effectiveRoles]);

  // Persisted display prefs (text size / corner) apply on boot so a
  // saved Settings choice survives reloads on every page that reads them.
  useEffect(() => {
    applyPrefPreview(loadUserPrefs());
  }, []);

  // Idle-prefetch the home chunk for this width (mobile shell or
  // desktop dashboard) so it is ready when auth resolves.
  useEffect(() => {
    const prefetch = () => {
      if (window.innerWidth < 768) void import('./components/StaffMobileApp');
      else void import('./components/Dashboard');
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void) => number) | undefined;
    if (ric) ric(prefetch); else window.setTimeout(prefetch, 300);
  }, []);

  useEffect(() => {
    // Fail-safe: Automatically dismiss loading screen after 1.2s max if auth is taking time
    const timer = setTimeout(() => {
      setBypassAuthLoading(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  // Guardian session classification, shared by the tab gate and the
  // render guards (13 Dec 2026 security fix). Guardian-ONLY = PIN
  // session, or guardian as the sole role. Guardian SELF view also
  // covers guardian held alongside a non-admin role: they get their
  // own child's portal, never the office preview or the Dashboard.
  const isGuardianOnlySession = !!pinGuardianStudentId || ((effectiveRoles || []).includes('guardian')
    && (effectiveRoles || []).every(r => r === 'guardian'));
  const isGuardianSelfView = (!!pinGuardianStudentId || (effectiveRoles || []).includes('guardian'))
    && !isAdmin && !isSuperAdmin
    && (authUser?.email || '').toLowerCase() !== SUPER_ADMIN_EMAIL.toLowerCase()
    && !(effectiveRoles || []).includes('principal')
    && currentUser?.role !== 'principal';

  // Helper function to resolve tab authorization
  const isTabAllowedForUser = (tab: string): boolean => {
    const isOwnerAdmin = isSuperAdmin || isAdmin || currentUser?.role === 'super_admin' || (authUser?.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    if (isOwnerAdmin) return true;

    // Principal has administrative access to analytical and management tabs.
    // Multi-role: principal held as an ADDITIONAL role counts too (union).
    if (currentUser?.role === 'principal' || currentMember?.roleId === 'role_principal' || userRole === 'principal' || (effectiveRoles || []).includes('principal')) {
      if (tab === 'backup_recovery' || tab === 'superadmin_audit' || tab === 'recycle_bin') return false;
      return true;
    }

    // Guardian-ONLY sessions: the guardian experience is the
    // self-service portal (their OWN children only, resolved by
    // services/guardianScope.ts) plus the shared notice board. Every
    // other tab — the all-student managers, reports, finance and the
    // public lookup surfaces included — is closed to them at this
    // gate, no matter which broad permission (students.view /
    // fees.view / marks.view …) the guardian template carries. Those
    // permissions still drive the portal's own child-scoped views;
    // this block changes nothing for any other role (a user holding
    // guardian alongside another role keeps the union behaviour).
    // 'dashboard' is NOT allowed (13 Dec 2026): with it allowed, a
    // guardian session landing on activeTab='dashboard' rendered the
    // full principal Dashboard in the mobile shell. The bounce below
    // now targets homeTab (guardian_portal) at every width.
    // A guardian PIN session (L7) is guardian-only too: it has no
    // roles at all, so the role check alone would let it through the
    // default-allow switch — it must be pinned to the same tabs (student_profile renders
    // only their own child for guardian sessions — see render case).
    if (isGuardianOnlySession) {
      return tab === 'guardian_portal' || tab === 'notice_board' || tab === 'user_settings' || tab === 'student_profile';
    }

    // Public / universal tabs.
    // NOTE: 'academic_reports' is deliberately NOT universal — its render
    // guard requires reports.view || subjects.view, so a guardian (who
    // has neither) used to pass this gate and hit a restricted wall. It
    // has its own case below mirroring the render guard.
    if (tab === 'dashboard' || tab === 'web_results' || tab === 'student_profile' || tab === 'notice_board' || tab === 'notices' || tab === 'user_settings') {
      return true;
    }

    // Role-specific permission gates
    switch (tab) {
      case 'finance':
        return isAdmin || hasPermission('finance.view') || hasPermission('fees.view') || hasPermission('payments.view') || currentUser?.role === 'accountant';
      case 'finance_reports':
        return isAdmin || hasPermission('finance.view') || hasPermission('reports.view') || currentUser?.role === 'accountant';
      case 'students':
      case 'student_admission':
      case 'admission_applications':
      case 'class_wise_students':
      case 'guardian_info':
      case 'student_tc':
      case 'former_students':
        return isAdmin || hasPermission('students.view') || hasPermission('students.create');
      case 'promotion':
        return isAdmin || hasPermission('students.edit') || hasPermission('students.create');
      case 'student_reports':
        return isAdmin || hasPermission('students.view') || hasPermission('reports.view');
      case 'subjects':
      case 'class_routine':
      case 'routine':
        return isAdmin || hasPermission('subjects.view') || hasPermission('subjectAssignments.view') || currentUser?.role === 'teacher';
      // The cases below mirror their renderContent guards exactly. They
      // used to share the subjects case above, which let roles PASS this
      // gate and then hit the render-level restricted wall (e.g. a
      // teacher opening syllabus_planner), or FAIL it despite the menu
      // and render both allowing them (office staff opening
      // class_section_setup via classes.view).
      case 'class_section_setup':
        return isAdmin || hasPermission('classes.view') || hasPermission('teachers.view');
      case 'teacher_assignment':
        return isAdmin || hasPermission('subjectAssignments.view') || hasPermission('teachers.view');
      case 'syllabus_planner':
      case 'academic_calendar':
        return isAdmin || hasPermission('academic.view');
      case 'academic_reports':
        return isAdmin || hasPermission('reports.view') || hasPermission('subjects.view');
      case 'marks':
        return isAdmin || hasPermission('marks.view') || hasPermission('marks.create') || hasPermission('marks.edit') || currentUser?.role === 'teacher';
      case 'exam_settings':
        return isAdmin || hasPermission('institution.settings.view');
      case 'student_id_cards':
        return isAdmin || hasPermission('students.view');
      case 'attendance':
      case 'staff_attendance':
      case 'absent_students':
      case 'monthly_attendance_sheet':
      case 'sync_exam_attendance':
        return isAdmin || hasPermission('attendance.view') || hasPermission('attendance.create') || hasPermission('attendance.edit') || currentUser?.role === 'teacher';
      case 'attendance_reports':
        return isAdmin || hasPermission('attendance.view') || hasPermission('reports.view') || currentUser?.role === 'teacher';
      case 'fee_structure':
        return isAdmin || hasPermission('finance.view') || hasPermission('fees.view') || currentUser?.role === 'accountant';
      // Staff/HR tabs — split per tab to mirror each renderContent guard
      // exactly. The old lumped case (roles.view || users.view) bounced
      // roles whose menu item was visible and whose module would have
      // rendered: teacher → staff_assignments/staff_analytics,
      // accountant → staff_payroll.
      case 'staff':
      case 'user_roles':
        return isAdmin || hasPermission('roles.view') || hasPermission('users.view') || hasPermission('teachers.view') || currentUser?.role === 'principal';
      case 'staff_roles':
        return isAdmin || hasPermission('roles.view') || hasPermission('users.view') || currentUser?.role === 'principal';
      case 'staff_assignments':
        return isAdmin || hasPermission('subjects.view') || hasPermission('teachers.view');
      case 'staff_payroll':
        return isAdmin || hasPermission('finance.view') || hasPermission('fees.view');
      case 'staff_leaves':
      case 'staff_id_cards':
        return isAdmin || hasPermission('users.view');
      case 'staff_analytics':
        return isAdmin || hasPermission('reports.view');
      case 'teacher_evaluation':
        return isAdmin || currentUser?.role === 'principal';
      case 'settings':
      case 'branding_settings':
        return isAdmin || hasPermission('institution.settings.view');
      case 'backup_recovery':
        return isAdmin;
      case 'recycle_bin':
        return isAdmin;
      case 'superadmin_audit':
        return isSuperAdmin;
      case 'admin_reports':
        return isAdmin || hasPermission('reports.view');
      case 'system_diagnostics':
        return isAdmin || isSuperAdmin;
      case 'results':
      case 'blank_marksheet':
      case 'tabulation_sheet':
      case 'result_sms':
      case 'exam_analytics':
        return isAdmin || hasPermission('marks.view') || hasPermission('marks.create') || hasPermission('reports.view') || currentUser?.role === 'teacher';
      case 'guardian_portal':
      case 'portals_hub':
      case 'online_admissions':
      case 'public_web_results':
        return true;
      case 'sms_gateway':
        // Layout shows this to the accountant as well (primary or
        // additional role); the module renders unconditionally, so the
        // gate now matches the menu.
        return isAdmin || currentUser?.role === 'principal' || currentUser?.role === 'teacher' || currentUser?.role === 'accountant' || (effectiveRoles || []).includes('accountant');
      case 'boarding_mess':
        return isAdmin || currentUser?.role === 'principal' || currentUser?.role === 'teacher' || currentUser?.role === 'accountant' || (effectiveRoles || []).includes('accountant');
      case 'islamic_welfare':
        return isAdmin || currentUser?.role === 'principal' || currentUser?.role === 'accountant';
      default:
        return true;
    }
  };

  // Desktop home tab for non-admin roles. The principal's Dashboard is
  // gate-allowed for everyone, so without an explicit home rule a
  // teacher/accountant/staff/guardian session lands on it — institution
  // totals, report doors and operational to-dos that are not their home.
  // Each non-admin role gets its primary work module instead
  // (roleHomeTab). Admin-tier users keep 'dashboard' exactly.
  // The redirect below fires at every width: StaffMobileApp owns the
  // mobile screens, but activeTab must never sit on 'dashboard' for a
  // non-admin role (the mobile passthrough renders activeTab).
  const primaryRoleKey = normalizeRoleKey(currentUser?.role)
    || normalizeRoleKey(currentMember?.roleId)
    || normalizeRoleKey(authRole)
    || normalizeRoleKey(userRole)
    || normalizeRoleKey((effectiveRoles || [])[0]);
  // A user holding principal as an ADDITIONAL role keeps the Dashboard:
  // the tab gate already treats them as principal throughout.
  // A guardian PIN session (L7) lands on the guardian portal.
  const homeTab = pinGuardianStudentId
    ? 'guardian_portal'
    : (isNonAdminRole && !(effectiveRoles || []).includes('principal'))
    ? roleHomeTab(primaryRoleKey)
    : 'dashboard';

  // Debounced verification hook to avoid transient screen flashing and redirection loops
  useEffect(() => {
    // 1. While auth state is initializing or checking, NEVER redirect or evaluate tab permissions.
    // This stable state flag guarantees zero screen flashing during initial boot.
    if (!isAuthReady) {
      return;
    }

    // 2. If unauthenticated, no tab redirection is performed (AuthPage is rendered)
    if (!isAuthenticated) {
      return;
    }

    // 2b. While the role is still resolving, NEVER redirect: on boot
    // the principal still evaluates as the synthetic 'teacher'
    // fallback (users[]/claims not landed yet) — a redirect decided
    // on it overwrites the persisted tab, so every later reload boots
    // to the redirected tab (4 Dec 2026). The render guards still
    // show AccessRestrictedView for disallowed tabs meanwhile.
    if (!isRoleResolved) {
      return;
    }

    // 3. Clear any pending debounce timeout
    if (debounceRedirectRef.current) {
      clearTimeout(debounceRedirectRef.current);
    }

    // 4. Fast-path check: If immediately allowed, do nothing — EXCEPT a
    // non-admin role sitting on the principal's Dashboard, which
    // belongs on its role home at every width (see homeTab above).
    const isAllowed = isTabAllowedForUser(activeTab);
    const needsHomeRedirect = isNonAdminRole && activeTab === 'dashboard' && homeTab !== 'dashboard';
    if (isAllowed && !needsHomeRedirect) {
      return;
    }

    // 5. Debounced verification check (300ms stabilization window):
    // Prevents false-negative redirects while claims, roles, or member records are settling asynchronously
    debounceRedirectRef.current = setTimeout(() => {
      const stillAllowed = isTabAllowedForUser(activeTab);
      const stillNeedsHome = isNonAdminRole && activeTab === 'dashboard' && homeTab !== 'dashboard';
      if (!stillAllowed || stillNeedsHome) {
        // Non-admin users go to their role home at every width (when
        // the home itself passes the gate); admin-tier keeps the
        // 'dashboard' fallback. Mobile used to stay on 'dashboard',
        // which let a guardian session render the full Dashboard in
        // the mobile shell (13 Dec 2026 security fix).
        const target = (isNonAdminRole && homeTab !== 'dashboard' && isTabAllowedForUser(homeTab))
          ? homeTab
          : 'dashboard';
        if (activeTab !== target) {
          console.warn(`[Navigation] Redirecting "${activeTab}" -> "${target}" for this role.`);
          setActiveTab(target);
        }
      }
    }, 300);

    return () => {
      if (debounceRedirectRef.current) {
        clearTimeout(debounceRedirectRef.current);
      }
    };
    // The guard reads the role through currentUser / userRole /
    // effectiveRoles / institutionRoles (hasPermission's CustomRole
    // layer), so all four are deps: without them a §10 click while
    // `users` is still hydrating schedules the bounce on stale values
    // and nothing re-runs the effect when the principal's role lands.
  }, [activeTab, authUser, authClaims, authRole, isAdmin, isSuperAdmin, currentMember, isAuthReady, isRoleResolved, isNonAdminRole, homeTab, currentUser, userRole, effectiveRoles, institutionRoles]);
  
  // States for Result switching
  const [resultMode, setResultMode] = useState<'individual' | 'class'>('individual');
  const [classViewConfig, setClassViewConfig] = useState({ classLevel: classes[0]?.name || '', examId: '' });

  // Verification modal for direct QR code scanning
  const [directVerifyData, setDirectVerifyData] = useState<{ student: any; exam: any } | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const verify = params.get('verify');
      const sid = params.get('sid');
      const eid = params.get('eid');

      if (verify && sid && students.length > 0 && exams.length > 0) {
        const student = students.find(s => s.id === sid || s.studentId === sid);
        const exam = eid ? exams.find(e => e.id === eid) : exams[0];
        if (student && exam) {
          setDirectVerifyData({ student, exam });
        }
      }
    } catch (e) {
      console.error('Error parsing verify params:', e);
    }
  }, [students, exams]);

  useEffect(() => {
      document.title = (schoolProfile.nameBn || schoolProfile.name || (language === 'bn' ? 'মাদ্রাসা' : 'Madrasah')) + ' - Madrasah Management System';
  }, [language, t, schoolProfile]);

  useEffect(() => {
    const root = document.documentElement;
    // Hind Siliguri and Noto fonts were purged system-wide: digits in Hind Siliguri
    // clipped vertically and were illegible. Anek Bangla is the clean, unclipped default.
    const sanitizeFont = (v?: string, fallback = 'Anek Bangla') =>
      !v || v === 'Hind Siliguri' || v === 'Noto Sans Bengali' || v === 'Noto Serif Bengali' ? fallback : v;
    const font = sanitizeFont(schoolProfile.banglaFont);
    const numFont = sanitizeFont(schoolProfile.banglaNumberFont);
    const uiFont = sanitizeFont(schoolProfile.uiFont);

    root.style.setProperty('--bangla-font', `'${font}', 'Anek Bangla', sans-serif`);
    root.style.setProperty('--bangla-num-font', `'${numFont}', 'Anek Bangla', sans-serif`);
    // On-screen UI font: Inter keeps Latin text; Bengali glyphs + Bengali
    // digits render in the chosen UI font (Anek Bangla by default, numbers never clip).
    root.style.setProperty('--ui-font', `'Inter', '${uiFont}', 'Anek Bangla', sans-serif`);
  }, [schoolProfile.banglaFont, schoolProfile.banglaNumberFont, schoolProfile.uiFont]);


  const renderContentInner = () => {
    const isOwnerAdmin = isSuperAdmin || (authUser?.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

    switch (activeTab) {
      case 'dashboard':
        return isGuardianSelfView ? <GuardianPortal /> : <Dashboard />;
      case 'finance':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('finance.view') || hasPermission('fees.view') || hasPermission('payments.view')) 
          ? <FinanceManager initialTab="overview" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={t('finance')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'finance_reports':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('finance.view') || hasPermission('reports.view')) 
          ? <FinanceManager initialTab="reports" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'আর্থিক রিপোর্ট' : 'Financial Reports'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'students': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view') || hasPermission('students.create')) 
          ? <StudentManager initialSubTab="list" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} /> 
          : <AccessRestrictedView moduleName={t('students')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'student_admission':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.create') || hasPermission('students.view'))
          ? <StudentManager initialSubTab="admission" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'নতুন ভর্তি' : 'New Admission'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'admission_applications':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view') || hasPermission('students.create'))
          ? <StudentManager initialSubTab="applications" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} admitApplication={pendingAdmitApplication} onAdmitApplicationConsumed={() => setPendingAdmitApplication(null)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ভর্তি আবেদন' : 'Admission Applications'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'class_wise_students':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view'))
          ? <StudentManager initialSubTab="classes" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শ্রেণি ও শাখাভিত্তিক শিক্ষার্থী' : 'Class-wise Students'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'guardian_info':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view'))
          ? <StudentManager initialSubTab="guardians" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'অভিভাবকের তথ্য' : 'Guardian Directory'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'promotion':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.edit') || hasPermission('students.create'))
          ? <StudentManager initialOpenPromotion={true} initialSubTab="promotion" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শ্রেণি উত্তরণ (প্রমোশন)' : 'Class Promotion'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'student_tc':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view') || hasPermission('students.edit'))
          ? <StudentManager initialSubTab="tc" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষার্থী ছাড়পত্র (TC)' : 'Transfer Certificate (TC)'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'former_students':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view'))
          ? <StudentManager initialSubTab="former" onNavigateTab={(tab) => setActiveTab(tab)} onViewFullProfile={viewFullProfile} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'সাবেক শিক্ষার্থী' : 'Former Students'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'student_reports':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view') || hasPermission('reports.view')) 
          ? <StudentReportView /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষার্থী রিপোর্ট' : 'Student Reports'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'subjects': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('subjects.view') || hasPermission('subjectAssignments.view')) 
          ? <AcademicManager initialSubTab="curriculum" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={t('subjects')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'class_section_setup':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('classes.view') || hasPermission('teachers.view'))
          ? <AcademicManager initialSubTab="classes" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শ্রেণি ও শাখা সমন্বয়' : 'Classes & Sections'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'teacher_assignment':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('subjectAssignments.view') || hasPermission('teachers.view'))
          ? <AcademicManager initialSubTab="teachers" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষক ও বিষয় বণ্টন' : 'Teacher-Subject Assignment'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'routine':
      case 'class_routine':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('academic.view') || hasPermission('subjects.view'))
          ? <AcademicManager initialSubTab="routine" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ক্লাস রুটিন ও সময়সূচি' : 'Class Routine'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'syllabus_planner':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('academic.view'))
          ? <AcademicManager initialSubTab="syllabus" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'সিলেবাস ও পাঠ পরিকল্পনা' : 'Syllabus & Lesson Plan'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'academic_calendar':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('academic.view'))
          ? <AcademicManager initialSubTab="calendar" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'একাডেমিক ক্যালেন্ডার ও ছুটি' : 'Academic Calendar'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'academic_reports':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('reports.view') || hasPermission('subjects.view'))
          ? <AcademicManager initialSubTab="analytics" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'একাডেমিক অ্যানালিটিক্স' : 'Academic Analytics'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'marks': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view') || hasPermission('marks.create') || hasPermission('marks.edit')) 
          ? <ExamResultsManager initialSubTab="marks" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={t('marks')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'exam_settings':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('institution.settings.view')) 
          ? <ExamResultsManager initialSubTab="setup" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'পরীক্ষা ও টার্ম ব্যবস্থাপনা' : 'Exams & Terms Management'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'blank_marksheet':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view') || hasPermission('marks.create'))
          ? <ExamResultsManager initialSubTab="blank_sheet" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ব্লাঙ্ক মার্কশিট প্রিন্ট' : 'Blank Marksheet Print'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'tabulation_sheet':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view') || hasPermission('reports.view'))
          ? <ExamResultsManager initialSubTab="tabulation" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'মেধাতালিকা ও ট্যাবুলেশন শিট' : 'Merit Tabulation Sheet'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'result_sms':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view'))
          ? <ExamResultsManager initialSubTab="sms" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ফলাফল SMS অ্যালার্ট' : 'Result SMS Alert'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'exam_analytics':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view') || hasPermission('reports.view'))
          ? <ExamResultsManager initialSubTab="analytics" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ফলাফল অ্যানালিটিক্স' : 'Exam Analytics'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'web_results':
        return <ExamResultsManager initialSubTab="web_results" onNavigateTab={(tab) => setActiveTab(tab)} />;
      case 'student_profile': {
        // Job 3 G10: the guardian home "সন্তানের তথ্য" tile opens the
        // profile on the guardian's OWN child — PIN session id first,
        // then the account linkage (same single source of truth as the
        // portal). Staff path (profileStudentId from the compact modal)
        // is unchanged, and a non-guardian session never gets a forced
        // id. Inside the view, guardians see the portal variant:
        // DOB / address / guardian email stay hidden (isStaffView).
        const guardianChildId = isGuardianOnlySession
          ? (pinGuardianStudentId || resolveGuardianChildren(currentUser, students, {
              phones: [currentMember?.phone],
              emails: [currentMember?.email, authUser?.email]
            })[0]?.id)
          : undefined;
        return <StudentProfileView initialStudentId={profileStudentId || guardianChildId || undefined} onBack={() => setActiveTab('dashboard')} onNavigateTab={(tab) => setActiveTab(tab)} />;
      }
      case 'notices':
      case 'notice_board':
        return <ReportsSettingsManager initialSubTab="notices" onNavigateTab={(tab) => setActiveTab(tab)} />;
      case 'student_id_cards':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('students.view')) 
          ? <StudentIDCardGenerator /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'আইডি কার্ড ও প্রশংসাপত্র' : 'ID Cards & Certificates'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'attendance': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('attendance.view') || hasPermission('attendance.create') || hasPermission('attendance.edit')) 
          ? <AttendanceManager initialSubTab="students" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={t('attendance')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_attendance':
        // Master audit F1: staff attendance is admin-only (principal's
        // 25-Oct-2026 rule). The separate 'staff.attendance.manage' key
        // sits outside the 'attendance.*' wildcard, so a teacher's
        // student-attendance grant can never open this route.
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('staff.attendance.manage'))
          ? <AttendanceManager initialSubTab="staff" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষক-কর্মচারীর উপস্থিতি' : 'Staff Attendance'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'absent_students':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('attendance.view'))
          ? <AttendanceManager initialSubTab="absentees" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'অনুপস্থিত তালিকা ও SMS' : 'Absentees & SMS'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'monthly_attendance_sheet':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('attendance.view'))
          ? <AttendanceManager initialSubTab="register" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'মাসিক হাজিরা শিট ও রেজিস্টার' : 'Monthly Attendance Sheet'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'sync_exam_attendance':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('attendance.edit') || hasPermission('marks.create'))
          ? <AttendanceManager initialSubTab="sync" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'পরীক্ষার মার্কশিটে সিঙ্ক' : 'Sync to Marksheet'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'attendance_reports':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('attendance.view') || hasPermission('reports.view')) 
          ? <AttendanceManager initialSubTab="reports" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'হাজিরা রিপোর্ট' : 'Attendance Reports'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'fee_structure':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('finance.view') || hasPermission('fees.view')) 
          ? <FinanceManager initialTab="fee-settings" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ফি কাঠামো ও রেট চার্ট' : 'Fee Structure & Rates'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff':
      case 'user_roles':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('roles.view') || hasPermission('users.view') || hasPermission('teachers.view')) 
          ? <StaffManager initialSubTab="directory" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষক ও কর্মী ডিরেক্টরি' : 'Staff Directory'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_roles':
        // Phase 4: the old roles tab is merged into the directory —
        // this route now lands on the single "শিক্ষক, কর্মী ও অ্যাকাউন্ট" tab.
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('roles.view') || hasPermission('users.view'))
          ? <StaffManager initialSubTab="directory" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষক, কর্মী ও অ্যাকাউন্ট' : 'Staff & Accounts'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_assignments':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('subjects.view') || hasPermission('teachers.view')) 
          ? <StaffManager initialSubTab="assignments" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'দায়িত্ব ও বিষয় বণ্টন' : 'Workload & Subjects'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_payroll':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('finance.view') || hasPermission('fees.view')) 
          ? <StaffManager initialSubTab="payroll" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'বেতন ও মাসিক পে-রোল' : 'Payroll & Salary'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_leaves':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('users.view')) 
          ? <StaffManager initialSubTab="leaves" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ছুটি ও ছুটির আবেদন' : 'Staff Leave Records'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_id_cards':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('users.view')) 
          ? <StaffManager initialSubTab="id_cards" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'স্টাফ আইডি কার্ড ও প্রত্যয়ন' : 'Staff ID Cards & NOC'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'staff_analytics':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('reports.view')) 
          ? <StaffManager initialSubTab="analytics" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'জনবল অ্যানালিটিক্স ও রিপোর্ট' : 'HR Analytics & Census'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'teacher_evaluation':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || currentUser?.role === 'principal')
          ? <TeacherEvaluationPage />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'শিক্ষক মূল্যায়ন' : 'Teacher Evaluation'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'settings': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('institution.settings.view')) 
          ? <ReportsSettingsManager initialSubTab={settingsSubTab ?? 'profile'} onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={t('settings')} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'branding_settings': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('institution.settings.view')) 
          ? <ReportsSettingsManager initialSubTab="branding" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'সিল ও ব্র্যান্ডিং সেটিংস' : 'Branding Settings'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'backup_recovery':
        return (isOwnerAdmin || isAdmin || isSuperAdmin) 
          ? <ReportsSettingsManager initialSubTab="backup" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ডাটা সুরক্ষা ও ব্যাকআপ কেন্দ্র' : 'Data Safety & Backup Hub'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'recycle_bin':
        return (isOwnerAdmin || isAdmin || isSuperAdmin)
          ? <RecycleBinPage />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'রিসাইকেল বিন' : 'Recycle Bin'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'superadmin_audit':
        return (isOwnerAdmin || isSuperAdmin) 
          ? <ReportsSettingsManager initialSubTab="audit" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName="Super Admin Security Audit" onGoToResults={() => setActiveTab('dashboard')} />;
      case 'admin_reports':
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('reports.view')) 
          ? <ReportsSettingsManager initialSubTab="admin_reports" onNavigateTab={(tab) => setActiveTab(tab)} /> 
          : <AccessRestrictedView moduleName={language === 'bn' ? 'প্রশাসনিক রিপোর্ট' : 'Admin Reports'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'system_diagnostics':
        return (isOwnerAdmin || isAdmin || isSuperAdmin)
          ? <ReportsSettingsManager initialSubTab="diagnostics" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'সিস্টেম ডায়াগনস্টিকস' : 'System Diagnostics'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'results': 
        return (isOwnerAdmin || isAdmin || isSuperAdmin || hasPermission('marks.view') || hasPermission('marks.create') || hasPermission('reports.view')) 
          ? <ExamResultsManager initialSubTab="cards" onNavigateTab={(tab) => setActiveTab(tab)} />
          : <AccessRestrictedView moduleName={language === 'bn' ? 'ফলাফল ও মার্কশিট' : 'Result Cards & Tabulation'} onGoToResults={() => setActiveTab('dashboard')} />;
      case 'portals_hub':
      case 'guardian_portal': {
        // A guardian session (guardian role held, no admin-tier role)
        // gets the SELF-SERVICE portal — their own child(ren) only.
        // Staff/admin sessions keep the office's Portals & Services
        // manager (the all-student guardian directory preview is an
        // office tool; it was previously what guardians landed on,
        // which let them browse every student).
        return isGuardianSelfView
          ? <GuardianPortal />
          : <PortalsServicesManager initialSubTab="guardian_portal" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      }
      case 'online_admissions':
        return <PortalsServicesManager initialSubTab="online_admissions" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      case 'public_web_results':
        return <PortalsServicesManager initialSubTab="web_results" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      case 'sms_gateway':
        return <PortalsServicesManager initialSubTab="sms_gateway" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      case 'boarding_mess':
        return <PortalsServicesManager initialSubTab="boarding_mess" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      case 'islamic_welfare':
        return <PortalsServicesManager initialSubTab="islamic_welfare" onNavigateTab={(tab) => setActiveTab(tab)} onAdmitApplication={handleTrackerAdmitApplication} />;
      case 'user_settings':
        return <SettingsPage />;
      default:
        return <AccessRestrictedView moduleName={language === 'bn' ? 'এই পেজ' : 'This page'} onGoToResults={() => setActiveTab(homeTab)} />;
    }
  };

  // -------------------------------------------------------------------------
  // Server-only display gate (1 Nov 2026, user's explicit rule: ONLY server
  // data is visible anywhere — never localStorage-derived rows).
  // renderContentInner above builds the tab element; this wrapper holds it
  // behind ServerDataGate until the first main_store snapshot lands, and
  // shows a server-unavailable state (never stale rows) on timeout/offline.
  // Carve-outs render ungated: user_settings (device prefs, local only) and
  // the ReportsSettingsManager tabs (their server-backed sub-tab blocks are
  // gated inside that manager; its tab-bar badges are gated there too).
  // Everything else — including the default Dashboard — is gated.
  // -------------------------------------------------------------------------
  const SERVER_DATA_TAB_NAMES: Record<string, { bn: string; en: string }> = {
    dashboard: { bn: 'ড্যাশবোর্ড তথ্য', en: 'Dashboard data' },
    finance: { bn: 'আর্থিক তথ্য', en: 'Financial data' },
    finance_reports: { bn: 'আর্থিক তথ্য', en: 'Financial data' },
    students: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    student_admission: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    admission_applications: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    class_wise_students: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    guardian_info: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    promotion: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    student_tc: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    former_students: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    student_reports: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    student_id_cards: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    student_profile: { bn: 'শিক্ষার্থী তথ্য', en: 'Student data' },
    subjects: { bn: 'বিষয় তথ্য', en: 'Subject data' },
    class_section_setup: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    teacher_assignment: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    class_routine: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    routine: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    syllabus_planner: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    academic_calendar: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    academic_reports: { bn: 'একাডেমিক তথ্য', en: 'Academic data' },
    marks: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    exam_settings: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    blank_marksheet: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    tabulation_sheet: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    result_sms: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    exam_analytics: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    results: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    web_results: { bn: 'পরীক্ষা ও ফলাফল তথ্য', en: 'Exam & result data' },
    attendance: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    staff_attendance: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    absent_students: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    monthly_attendance_sheet: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    sync_exam_attendance: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    attendance_reports: { bn: 'হাজিরা তথ্য', en: 'Attendance data' },
    fee_structure: { bn: 'ফি কাঠামো', en: 'Fee structure' },
    staff: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    user_roles: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_roles: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_assignments: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_payroll: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_leaves: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_id_cards: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    staff_analytics: { bn: 'স্টাফ তথ্য', en: 'Staff data' },
    teacher_evaluation: { bn: 'শিক্ষক মূল্যায়ন', en: 'Teacher evaluation' },
    recycle_bin: { bn: 'রিসাইকেল বিন', en: 'Recycle bin' },
    guardian_portal: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    portals_hub: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    online_admissions: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    public_web_results: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    sms_gateway: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    boarding_mess: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
    islamic_welfare: { bn: 'পোর্টাল তথ্য', en: 'Portal data' },
  };
  const SERVER_DATA_UNGATED_TABS = new Set([
    'user_settings',
    'settings',
    'branding_settings',
    'backup_recovery',
    'superadmin_audit',
    'admin_reports',
    'system_diagnostics',
    'notice_board',
    'notices',
  ]);
  const renderContent = () => {
    if (SERVER_DATA_UNGATED_TABS.has(activeTab)) return renderContentInner();
    const name = SERVER_DATA_TAB_NAMES[activeTab] ?? { bn: 'সার্ভার তথ্য', en: 'Server data' };
    return (
      <ServerDataGate dataNameBn={name.bn} dataNameEn={name.en}>
        {renderContentInner()}
      </ServerDataGate>
    );
  };

  // 1. If auth is still checking / initializing, display smooth branded loading screen with fail-safe bypass
  if (!isAuthReady && !bypassAuthLoading) {
    return (
      <div className="ldsdm-splash" role="status">
        <div className="ldsdm-splash-card">
          <div className="ldsdm-splash-logo" aria-hidden="true">
            <svg width="52" height="52" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M32 6a7.5 7.5 0 1 0 6.8 11.4A9 9 0 0 1 32 6Z" fill="#ffffff" opacity="0.95" />
              <path d="M32 26c-4.5-3.2-10.5-4.4-17-3.4v24.6c6.5-1 12.5.2 17 3.4 4.5-3.2 10.5-4.4 17-3.4V22.6c-6.5-1-12.5.2-17 3.4Z" fill="#ffffff" />
              <path d="M32 26v24.6" stroke="var(--color-brand)" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M20 29.5c3-.4 6 0 8.5 1.2M20 35.5c3-.4 6 0 8.5 1.2M44 29.5c-3-.4-6 0-8.5 1.2M44 35.5c-3-.4-6 0-8.5 1.2" stroke="var(--color-brand)" strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
            </svg>
          </div>
          <h1 className="ldsdm-splash-name">
            {schoolProfile.nameBn || schoolProfile.name || 'লস্করচালা দারুস সুন্নাহ দাখিল মাদ্রাসা'}
          </h1>
          <p className="ldsdm-splash-system">
            {language === 'bn' ? 'মাদ্রাসা ম্যানেজমেন্ট সিস্টেম' : 'Madrasah Management System'}
          </p>
          <div className="ldsdm-splash-rule" aria-hidden="true"><i /><b /><i /></div>
          <div className="ldsdm-splash-track" aria-hidden="true"><div className="ldsdm-splash-bar" /></div>
          <p className="ldsdm-splash-status">
            {language === 'bn' ? 'অনুমোদন ও সেশন যাচাই করা হচ্ছে…' : 'Verifying authorization session…'}
          </p>
          <div className="ldsdm-splash-actions">
            <button onClick={() => setBypassAuthLoading(true)} className="ldsdm-splash-btn">
              {language === 'bn' ? 'অ্যাপে প্রবেশ করুন' : 'Enter App'} →
            </button>
            {/* 5 Dec 2026 (audit fix, Problem 4): a guardian heading to
                log in can reach the admission form from here too — the
                loading screen previously showed only "অ্যাপে প্রবেশ করুন". */}
            <button onClick={() => setUnauthScreen('admission')} className="ldsdm-splash-btn ldsdm-splash-btn-primary">
              {language === 'bn' ? 'ভর্তির আবেদন' : 'Apply for Admission'} →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. If not authenticated, show LandingView with 'View Results' and 'Admin Login'
  if (!isAuthenticated) {
    return (
      <div className={language === 'bn' ? 'font-bangla' : ''}>
       <Suspense fallback={<SplashFallback />}>
        {unauthScreen === 'landing' && (
          <LandingView
            onViewResults={() => setUnauthScreen('results')}
            onAdminLogin={() => setUnauthScreen('login')}
            onStudentProfile={() => setUnauthScreen('student_profile')}
            onAdmissionApply={() => setUnauthScreen('admission')}
          />
        )}
        {unauthScreen === 'admission' && (
          <PublicAdmissionForm
            onBack={() => setUnauthScreen('landing')}
          />
        )}
        {unauthScreen === 'student_profile' && (
          <StudentProfileView
            onBack={() => setUnauthScreen('landing')}
          />
        )}
        {unauthScreen === 'results' && (
          <AuthPage
            initialView="results"
            onBack={() => setUnauthScreen('landing')}
            onStudentProfile={() => setUnauthScreen('student_profile')}
            onAdmissionApply={() => setUnauthScreen('admission')}
          />
        )}
        {unauthScreen === 'login' && (
          <AuthPage
            initialView="login"
            onBack={() => setUnauthScreen('landing')}
            onStudentProfile={() => setUnauthScreen('student_profile')}
            onAdmissionApply={() => setUnauthScreen('admission')}
          />
        )}
        {directVerifyData && (
          <VerifiedResultModal
            student={directVerifyData.student}
            exam={directVerifyData.exam}
            schoolProfile={schoolProfile}
            subjects={subjects}
            marks={marks}
            exams={exams}
            language={language}
            onClose={() => setDirectVerifyData(null)}
          />
        )}
       </Suspense>
      </div>
    );
  }

  // 2. If authenticated but account is pending approval, suspended, or inactive
  if ((currentMember?.status === 'pending' || currentMember?.status === 'suspended' || currentMember?.status === 'inactive') && !isSuperAdmin && !isAdmin) {
    return (
      <div className={language === 'bn' ? 'font-bangla' : ''}>
        <PendingApprovalView onLogout={() => logoutAdmin()} />
      </div>
    );
  }

  return (
    <div className={language === 'bn' ? 'font-bangla' : ''}>
      {isNonAdminRole || isAdminTierMobile ? (
        <>
          {/* Dedicated Native Mobile App View for Teacher, Cashier, Parent, Staff, Principal (phone widths only; desktop below is Layout) */}
          <div className="block md:hidden">
            <Suspense fallback={<TabLoadingFallback />}>
              <StaffMobileApp
                onLogout={() => logoutAdmin()}
                onOpenSettingsSubTab={openSettingsSubTab}
                onOpenStudentProfile={viewFullProfile}
                renderModuleContent={() => (
                  <Suspense fallback={<TabLoadingFallback />}>
                    {renderContent()}
                  </Suspense>
                )}
              />
            </Suspense>
          </div>
          {/* Standard Desktop View — mobile-only roles (teacher, accountant,
              staff, guardian) never see the system here: blank background +
              a kind message asking them to switch to mobile view instead. */}
          <div className="hidden md:block">
            {isNonAdminRole && !isAdminTierMobile ? (
              <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-6">
                <div className="w-full max-w-sm text-center">
                  <span className="mx-auto w-20 h-20 rounded-full brand-soft flex items-center justify-center">
                    <Smartphone size={36} className="brand-text" />
                  </span>
                  <h1 className="mt-5 text-lg font-black text-[#1e293b]">
                    {language === 'bn' ? 'শুধু মোবাইলে ব্যবহার করা যায়' : 'Mobile only'}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#5b6478]">
                    {language === 'bn'
                      ? 'এই অ্যাকাউন্টটি শুধু মোবাইল ফোন থেকে ব্যবহার করা যায়। অনুগ্রহ করে আপনার মোবাইল ফোন থেকে খুলুন।'
                      : 'This account can only be used from a mobile phone. Please open it on your phone.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => logoutAdmin()}
                    className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e293b] px-5 py-3 text-sm font-bold text-white hover:opacity-90 active:scale-[0.99]"
                  >
                    <LogOut size={17} />
                    {language === 'bn' ? 'লগআউট' : 'Log out'}
                  </button>
                  <p className="mt-2 text-xs text-[#5b6478]">
                    {language === 'bn' ? 'অন্য অ্যাকাউন্ট দিয়ে লগইন করুন' : 'Log in with another account'}
                  </p>
                </div>
              </div>
            ) : (
              <Layout activeTab={activeTab} setActiveTab={handleLayoutTabChange} onOpenSettingsSubTab={openSettingsSubTab} activeSettingsSubTab={settingsSubTab ?? undefined}>
                <Suspense fallback={<TabLoadingFallback />}>
                  {renderContent()}
                </Suspense>
              </Layout>
            )}
          </div>
        </>
      ) : (
        /* Full Admin & Principal Desktop/Mobile Layout */
        <Layout activeTab={activeTab} setActiveTab={handleLayoutTabChange} onOpenSettingsSubTab={openSettingsSubTab} activeSettingsSubTab={settingsSubTab ?? undefined}>
          <Suspense fallback={<TabLoadingFallback />}>
            {renderContent()}
          </Suspense>
        </Layout>
      )}

      {directVerifyData && (
       <Suspense fallback={null}>
        <VerifiedResultModal
          student={directVerifyData.student}
          exam={directVerifyData.exam}
          schoolProfile={schoolProfile}
          subjects={subjects}
          marks={marks}
          exams={exams}
          language={language}
          onClose={() => setDirectVerifyData(null)}
        />
       </Suspense>
      )}

      {isRecoveryModalOpen && (
        <Suspense fallback={null}>
          <LocalDataRecoveryModal
            isOpen={isRecoveryModalOpen}
            onClose={() => setIsRecoveryModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};

const App = () => {
  return (
    <AppProvider>
      <ThemeProvider>
        <AppContent />
        <PwaUpdatePrompt />
        <ToastContainer />
      </ThemeProvider>
    </AppProvider>
  );
};

export default App;
