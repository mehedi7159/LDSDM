import React, { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react';
import { 
  SchoolProfile, 
  Student, 
  Subject, 
  Exam, 
  MarkRecord, 
  RemarkRecord, 
  SchoolClass, 
  FinanceTransaction, 
  ClassFeeStructure,
  Institution,
  InstitutionType,
  ModuleKey,
  TermKey,
  AcademicYear,
  Section,
  PromotionHistoryRecord,
  NoticeItem,
  AppUser,
  UserRole,
  StaffLeaveRecord
} from '../types';
import { recordPromotionAuditEvent } from '../services/promotionService';
import { planTrashRestore, dedupeTrashEntries, collectTrashedIds } from '../services/trashRestore';
import type { 
  CustomRole, 
  InstitutionMember, 
  Permission, 
  AuthorizationContext 
} from '../types/rbac';
import { 
  isVerifiedSuperAdmin, 
  checkPermission, 
  buildAuthorizationContext 
} from '../services/authorization';
import { 
  getInstitutionRoles, 
  initializeInstitutionDefaultRoles, 
  getInstitutionMember,
  getAllInstitutionMembers,
  getLastMembersSyncStatus,
  setInstitutionMember,
  deleteInstitutionMember,
  deleteInstitutionMembers,
  approveInstitutionMember
} from '../services/rbac';
import { generateId, ensureUniqueVoucherNo, deriveRoleFromDesignation } from '../services/utils';
import { signInGateForStatus } from '../services/staffRole';
import { verifyGuardianPin, normalizeGuardianPin, readGuardianPinSession, clearGuardianPinSession } from '../services/guardianPin';
import {
  normalizeRoleKey,
  bestDesignationRole,
  pickAuthoritativeUser,
  pickBestStaffRecord,
  effectiveRoleKeys,
  sanitizeAdditionalRoles,
  roleKeyToRoleId,
  isRoleResolvedFor
} from '../services/roleResolution';
import { SUPER_ADMIN_EMAIL } from '../services/appConfig';
import { syncStaffRoleDocs } from '../services/staffRoles';
import type { FeeTypeDef } from '../services/feeTypes';
import { DEFAULT_FEE_TYPES, BANNER_CLASS_FEES, isUnmigratedLegacyPlayStructure } from '../services/feeTypes';
import {
  GOOGLE_PASSWORD_LOGIN_DENIED,
  isGoogleOnlyAccount
} from '../services/googleSignupRules';
import { isMarkEntryAllowedForExam } from '../services/markEntryGate';
import { resolveSelectedExamId } from '../services/examPassRate';
import { buildPublicPortalData } from '../services/publicPortal';
import {
  dailyAttendanceService,
  validateRemarkAttendance,
  DailyStudentAttendanceRecord,
  DailyStaffAttendanceRecord
} from '../services/dailyAttendanceService';
import { academicScheduleService } from '../services/academicScheduleService';
import type { ClassRoutineItem, SyllabusItem, AcademicCalendarEvent } from '../types/academic';
import { translations, Language } from '../services/translations';
import { generateSampleMadrashaData, generateSampleFinanceData, defaultFeeStructures } from '../services/sampleData';
import { db, auth, googleProvider, setCachedGoogleAccessToken, clearCachedGoogleAccessToken, getCachedGoogleAccessToken, isCachedGoogleAccessTokenDrive } from '../services/firebase';
import { provisionStaffFirebaseUser, createPrimaryFirebaseUser, isStaffProvisioningRole, shouldHealPortalLogin, resolveCredentialSyncNeed, getStaffCanonicalEmail } from '../services/staffProvisioning';
import { syncStaffCredentialToFirebase, type StaffCredentialSyncStatus } from '../services/staffCredentialSync';
import { doc, onSnapshot, setDoc, getDoc, getDocFromServer, collection } from 'firebase/firestore';
import { 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  User, 
  signInWithEmailAndPassword, 
  sendPasswordResetEmail, 
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  getDefaultInstitutionConfig, 
  isModuleEnabled as checkModuleEnabled, 
  getTerm as resolveTerm 
} from '../services/institutionConfigEngine';
import { 
  buildCreateStudentPayload, 
  buildUpdateStudentPayload, 
  recordStudentAuditEvent,
  hydrateStudentLifecycle
} from '../services/studentService';
import { collectTakenStudentIds } from '../services/studentIdRule';
import {
  writeAttendanceFieldToCloud,
  writeStaffAttendanceFieldToCloud,
  writeTransactionsFieldToCloud,
  writeMarksFieldToCloud,
  writeStudentsFieldToCloud,
  writeStudentDeleteFieldsToCloud,
  writeStaffFieldsToCloud,
  writeNoticesFieldToCloud,
  noticesCollectionRef,
  readNoticesFromCollection,
  marksCollectionRef,
  readMarksFromCollection,
  scheduleCollectionRef,
  classesCollectionRef,
  academicCollectionRef,
  readClassesFieldFromCollection,
  readAcademicFieldFromCollection,
  feesCollectionRef,
  remarksCollectionRef,
  readRemarksFromCollection,
  promotionHistoryCollectionRef,
  studentsCollectionRef,
  readStudentsFromCollection,
  teachersCollectionRef,
  usersCollectionRef,
  readTeachersFromCollection,
  readUsersFromCollection,
  stripStaffPassword,
  trashCollectionRef,
  settingsDocRef,
  readSettingsFromCollection,
  settingsDocToRemoteData,
  attendanceCollectionRef,
  writeScheduleFieldsToCloud,
  staffLeavesCollectionRef,
  transactionsCollectionRef,
  writeStaffLeavesFieldToCloud,
  writeFeeStructuresFieldToCloud,
  writeFeeTypesFieldToCloud,
  confirmCloudWrite,
  ATTENDANCE_CLOUD_FAILURE_MESSAGE,
  FEE_CLOUD_FAILURE_MESSAGE,
  FEE_STRUCTURES_CLOUD_FAILURE_MESSAGE,
  FEE_TYPES_CLOUD_FAILURE_MESSAGE,
  MARKS_CLOUD_FAILURE_MESSAGE,
  STUDENTS_CLOUD_FAILURE_MESSAGE,
  STUDENT_DELETE_CLOUD_FAILURE_MESSAGE,
  STAFF_CLOUD_FAILURE_MESSAGE,
  NOTICES_CLOUD_FAILURE_MESSAGE,
  NOTICE_DELETE_CLOUD_FAILURE_MESSAGE,
  SCHEDULE_CLOUD_FAILURE_MESSAGE,
  LEAVE_CLOUD_FAILURE_MESSAGE,
  writeExamsFieldToCloud,
  writeExamSubjectAssignmentsFieldToCloud,
  writeClassSubjectAssignmentsFieldToCloud,
  writeTeacherSubjectAssignmentsFieldToCloud,
  writeClassTeacherAssignmentsFieldToCloud,
  writePromotionHistoryFieldToCloud,
  writeRemarksFieldToCloud,
  writeSubjectsFieldToCloud,
  writeClassesFieldToCloud,
  writeAcademicYearsFieldToCloud,
  writeSectionsFieldToCloud,
  writeSchoolProfileFieldToCloud,
  writeMarkEntryEnabledFieldToCloud,
  writeDeleteFieldsToCloud,
  writeTrashOpToCloud,
  computeTrashOpRemoval,
  deriveStudentDeleteOp,
  mergeRecordsByKey,
  EXAMS_CLOUD_FAILURE_MESSAGE,
  CLASSES_CLOUD_FAILURE_MESSAGE,
  SECTIONS_CLOUD_FAILURE_MESSAGE,
  SUBJECTS_CLOUD_FAILURE_MESSAGE,
  ASSIGNMENTS_CLOUD_FAILURE_MESSAGE,
  PROMOTION_CLOUD_FAILURE_MESSAGE,
  REMARKS_CLOUD_FAILURE_MESSAGE,
  SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE,
  MARK_ENTRY_CLOUD_FAILURE_MESSAGE,
  DELETE_CLOUD_FAILURE_MESSAGE,
  TRASH_CLOUD_FAILURE_MESSAGE,
  clearPendingConfirm,
  readPendingConfirms,
  serializeFieldConfirm,
  type CloudConfirmResult,
} from '../services/cloudConfirm';
import { diffChangedRecords } from '../services/deltaRecords';
import { SYNC_FEED_GROUPS, unsettledFeedKeys, type SyncFeedKey } from '../services/syncStatusDot';
import { migrateNoticesToCollection, migrateFieldToCollection, trashCollectionTakeoverList, migrateSettingsToCollection, attendanceRecordKey } from '../services/migrationSplit';
import { startAdmissionApplicationsCloudSync } from '../services/admissionApplicationsService';
import { startGuardianMessagesCloudSync } from '../services/guardianMessagesService';
import { startTrxSubmissionsCloudSync } from '../services/trxSubmissionsService';
import type { ScheduleSplitField } from '../services/cloudConfirm';
import type { ClassesSplitField } from '../services/cloudConfirm';
import type { AcademicSplitField } from '../services/cloudConfirm';
import type { FeesSplitField } from '../services/cloudConfirm';
import type { AttendanceSplitField } from '../services/cloudConfirm';
import {
  readPendingPayloads,
  queuePendingPayload,
  clearPendingPayload,
  clearPendingPayloadsForField,
  clearConfirmedUpsertRecords,
  removePendingPayloadRecords,
  removePendingDeletePayload,
  unmarkRecordsDeleted,
  queuedKeysForField,
  mergeQueuedIntoList,
  hasQueuedUpsertForField,
  fieldKeyFn,
  pruneQueueAgainstRemoteData,
  voidQueuedRestoreUpsertsForKeys,
  type PendingPayloadItem,
} from '../services/payloadQueue';
import {
  getAppliedAttendanceClearMarker,
  setAppliedAttendanceClearMarker,
  clearLocalAttendanceBefore,
  readAttendanceClearMarkerFromCloud,
} from '../services/attendanceCleanupService';
import {
  buildCreateAcademicYearPayload,
  buildUpdateAcademicYearPayload,
  setCurrentAcademicYear,
  closeAcademicYear,
  recordAcademicYearAuditEvent
} from '../services/academicYearService';
import {
  buildCreateClassPayload,
  buildUpdateClassPayload,
  buildArchiveClassPayload,
  recordClassAuditEvent
} from '../services/classService';
import {
  buildCreateSectionPayload,
  buildUpdateSectionPayload,
  buildArchiveSectionPayload,
  recordSectionAuditEvent
} from '../services/sectionService';
import {
  buildCreateSubjectPayload,
  buildUpdateSubjectPayload,
  buildArchiveSubjectPayload,
  buildCreateTeacherPayload,
  buildUpdateTeacherPayload,
  buildArchiveTeacherPayload,
  buildCreateClassSubjectPayload,
  buildCreateTeacherSubjectPayload,
  buildCreateClassTeacherPayload,
  recordSubjectAuditEvent,
  recordClassSubjectAuditEvent,
  recordTeacherSubjectAuditEvent,
  recordTeacherAuditEvent
} from '../services/academicCoreService';
import {
  buildCreateExamPayload,
  buildUpdateExamPayload,
  buildArchiveExamPayload,
  buildFinalizeExamPayload,
  buildCreateExamSubjectPayload,
  buildArchiveExamSubjectPayload,
  buildUpsertMarkPayload,
  applyBuiltMarks,
  latestMarkFor,
  visibleMarks,
  recordExamAuditEvent,
  recordExamSubjectAuditEvent,
  recordMarksAuditEvent
} from '../services/examService';
import {
  AcademicTeacher,
  ClassSubjectAssignment,
  TeacherSubjectAssignment,
  ClassTeacherAssignment,
  ExamSubjectAssignment
} from '../types';
import {
  resurrectDataIfEmpty,
  saveToIndexedDbVault,
  requestPersistentStorage,
  readCurrentLocalStoragePayload,
  maybeCreateDailyCloudSnapshot
} from '../services/multiStorePersistence';
import {
  uploadBackupToGoogleDrive,
  getGoogleDriveBackupSettings
} from '../services/googleDriveBackupService';

export interface TrashItem {
  id: string;
  type: 'student' | 'subject' | 'exam' | 'class' | 'transaction' | 'section' | 'academic_year' | 'teacher';
  data: any;
  deletedAt: string;
}

export type CloudSyncStatus = 'connected' | 'syncing' | 'offline' | 'error';
export type AppMode = 'admin' | 'viewer';

interface AppState {
  institutionConfig: Institution;
  institutionType: InstitutionType;
  schoolProfile: SchoolProfile;
  academicYears: AcademicYear[];
  sections: Section[];
  students: Student[];
  subjects: Subject[];
  teachers: AcademicTeacher[];
  classSubjectAssignments: ClassSubjectAssignment[];
  teacherSubjectAssignments: TeacherSubjectAssignment[];
  classTeacherAssignments: ClassTeacherAssignment[];
  exams: Exam[];
  examSubjectAssignments: ExamSubjectAssignment[];
  marks: MarkRecord[];
  remarks: RemarkRecord[];
  classes: SchoolClass[];
  transactions: FinanceTransaction[];
  feeStructures: ClassFeeStructure[];
  promotionHistory: PromotionHistoryRecord[];
  notices: NoticeItem[];
  language: Language;
  trashBin: TrashItem[];
  cloudStatus: CloudSyncStatus;
  cloudLastSynced: string;
  // First main_store snapshot gate (Nov 2026 stale-flash fix): true once
  // the first main_store doc has been applied; StaffManager hides
  // localStorage-backed staff rows until then (or the timeout below).
  cloudHydrated: boolean;
  cloudHydrationTimedOut: boolean;
  // Cache-first (4 Dec 2026): 'cache' while the saved local copy is
  // showing, 'live' once the feeds settled with a snapshot, 'empty'
  // when there is no local copy at all. cacheSavedAt is the local
  // copy's age (ms since epoch, null when never stamped).
  dataSource: 'cache' | 'live' | 'empty';
  cacheSavedAt: number | null;
  // 23 Dec 2026 (boot yellow dot): serverContact = a server read
  // actually answered this session (cache snapshots cannot fake
  // it); unsettledFeeds = feed groups whose first snapshot has
  // not landed yet, named in the sync-dot popover.
  serverContact: boolean;
  unsettledFeeds: SyncFeedKey[];
  mode: AppMode;
  isAdmin: boolean;
  authUser: User | null;
  authClaims: Record<string, any> | null;
  authRole: string | null;
  adminEmail: string;
  users: AppUser[];
  isAuthReady: boolean;
  activeTab: string;
}

interface AppContextType extends AppState {
  isAuthReady: boolean;
  // 4 Dec 2026 (Batch K): true once the signed-in user's role is
  // known — a real users[] record matched, the member record landed,
  // the claims role landed, or a guardian PIN session is open. While
  // false, currentUser is the synthetic 'teacher' fallback and the
  // navigation guard must not redirect on it.
  isRoleResolved: boolean;
  activeTab: string;
  isOwnerAdmin: boolean;
  users: AppUser[];
  setUsers: React.Dispatch<React.SetStateAction<AppUser[]>>;
  currentUser: AppUser | null;
  userRole: UserRole | null;
  updateAppUser: (user: AppUser) => Promise<{ success: boolean; message?: string }>;
  deleteAppUser: (userId: string) => Promise<{ success: boolean; message?: string }>;
  logoutUser: () => Promise<void>;
  setActiveTab: (tab: string) => void;
  // One shared exam selection (21 Nov 2026): every pass-rate surface reads
  // this, so the selector never resets on navigation and the header cards
  // follow it. Persisted like activeTab.
  selectedExamId: string;
  setSelectedExamId: (examId: string) => void;
  isModuleEnabled: (module: ModuleKey) => boolean;
  getTerm: (term: TermKey) => string;
  setInstitutionType: (type: InstitutionType) => void;
  updateInstitutionConfig: (config: Partial<Institution>) => void;
  updateSchoolProfile: (profile: SchoolProfile) => void;
  addAcademicYear: (data: Omit<AcademicYear, 'id'>) => void;
  updateAcademicYear: (year: AcademicYear) => void;
  setActiveAcademicYear: (id: string) => void;
  closeAcademicYear: (id: string) => void;
  setAcademicYears: (years: AcademicYear[]) => void;
  // 7 Nov 2026 Job 2: the add/update writers below return the stored
  // record + the post-save list (+ a builder `error` when validation
  // refused the save) so the UI can fire the background cloud confirm
  // with the exact list — the same shape addStudent already returns.
  // A builder error means NOTHING was saved (no silent raw fallback).
  addSection: (data: Omit<Section, 'id'>) => { section: Section | null; sections: Section[]; error?: string };
  updateSection: (section: Section) => { section: Section; sections: Section[]; error?: string };
  archiveSection: (id: string) => void;
  deleteSection: (id: string) => void;
  setSections: (sections: Section[]) => void;
  archiveClass: (id: string) => void;
  addStudent: (student: Omit<Student, 'id'>) => { student: Student | null; students: Student[]; error?: string };
  updateStudent: (student: Student) => { student: Student; students: Student[]; error?: string };
  bulkUpdateStudents: (nextStudents: Student[]) => Student[];
  deleteStudent: (id: string) => Promise<{ success: boolean; message?: string; students?: Student[]; trashBin?: TrashItem[] }>;
  addSubject: (subject: Omit<Subject, 'id'>) => { subject: Subject | null; subjects: Subject[]; error?: string };
  updateSubject: (subject: Subject) => { subject: Subject; subjects: Subject[]; error?: string };
  archiveSubject: (id: string) => void;
  deleteSubject: (id: string) => void;
  addTeacher: (teacher: Omit<AcademicTeacher, 'id'>, loginRole?: UserRole) => Promise<{ success: boolean; message?: string; provisioningPromise?: Promise<'synced' | 'skipped' | 'failed'>; nextTeachers?: AcademicTeacher[]; nextUsers?: AppUser[] }>;
  updateTeacher: (teacher: AcademicTeacher, loginRole?: UserRole) => Promise<{ credentialPromise: Promise<StaffCredentialSyncStatus>; nextTeachers?: AcademicTeacher[]; nextUsers?: AppUser[]; error?: string }>;
  deleteTeacher: (teacherId: string) => Promise<{ success: boolean; message?: string }>;
  archiveTeacher: (id: string) => void;
  staffLeaves: StaffLeaveRecord[];
  setStaffLeaves: React.Dispatch<React.SetStateAction<StaffLeaveRecord[]>>;
  // Daily attendance + academic schedule slices. The local services
  // (dailyAttendanceService / academicScheduleService) remain the UI-facing
  // API; these mirrors exist so the data syncs via main_store and backups.
  dailyStudentAttendance: DailyStudentAttendanceRecord[];
  dailyStaffAttendance: DailyStaffAttendanceRecord[];
  classRoutines: ClassRoutineItem[];
  syllabusItems: SyllabusItem[];
  calendarEvents: AcademicCalendarEvent[];
  setTeachers: (teachers: AcademicTeacher[]) => void;
  assignSubjectToClass: (assignment: Omit<ClassSubjectAssignment, 'id'>) => void;
  updateClassSubjectAssignment: (assignment: ClassSubjectAssignment) => void;
  archiveClassSubjectAssignment: (id: string) => void;
  setClassSubjectAssignments: (assignments: ClassSubjectAssignment[]) => void;
  assignTeacherToSubject: (assignment: Omit<TeacherSubjectAssignment, 'id'>) => void;
  updateTeacherSubjectAssignment: (assignment: TeacherSubjectAssignment) => void;
  archiveTeacherSubjectAssignment: (id: string) => void;
  setTeacherSubjectAssignments: (assignments: TeacherSubjectAssignment[]) => void;
  assignClassTeacher: (assignment: Omit<ClassTeacherAssignment, 'id'>) => void;
  archiveClassTeacherAssignment: (id: string) => void;
  setClassTeacherAssignments: (assignments: ClassTeacherAssignment[]) => void;
  // A rejected record returns its builder error — nothing is written
  // for it (Nov 2026: the old raw-record fallback saved unvalidated marks).
  updateMark: (mark: Omit<MarkRecord, 'id'> & { id?: string }) => { error?: string };
  // Admin mark-entry gate (Nov 2026): returns marks null (distinct from
  // [] = no-op) when any update targets a closed exam — the caller must
  // not confirm a write that must not happen. Rejected records are
  // skipped and their errors returned; only validated marks are written.
  bulkUpdateMarks: (newMarks: (Omit<MarkRecord, 'id'> & { id?: string })[]) => { marks: MarkRecord[] | null; errors: string[] };
  addExam: (name: string, category: Exam['category'], nameBn?: string, details?: Partial<Exam>) => { exam: Exam | null; exams: Exam[]; error?: string };
  updateExam: (exam: Exam) => { exam: Exam; exams: Exam[]; error?: string };
  archiveExam: (id: string) => void;
  finalizeExam: (id: string) => void;
  deleteExam: (id: string) => void;
  scheduleExamSubject: (assignment: Omit<ExamSubjectAssignment, 'id'>) => { assignment: ExamSubjectAssignment | null; examSubjectAssignments: ExamSubjectAssignment[]; error?: string };
  archiveExamSubject: (id: string) => { assignment: ExamSubjectAssignment | null; examSubjectAssignments: ExamSubjectAssignment[] };
  setExamSubjectAssignments: (assignments: ExamSubjectAssignment[]) => void;
  updateRemark: (studentId: string, examId: string, data: Partial<RemarkRecord>) => void;
  addClass: (name: string, nameBn?: string, details?: Partial<SchoolClass>) => { schoolClass: SchoolClass | null; classes: SchoolClass[]; error?: string };
  updateClass: (cls: SchoolClass) => { schoolClass: SchoolClass; classes: SchoolClass[]; error?: string };
  deleteClass: (id: string) => void;
  addTransaction: (transaction: Omit<FinanceTransaction, 'id' | 'createdAt'>) => FinanceTransaction;
  confirmAttendanceCloudSync: () => Promise<CloudConfirmResult>;
  confirmStaffAttendanceCloudSync: () => Promise<CloudConfirmResult>;
  confirmFeeCloudSync: (nextTransactions?: FinanceTransaction[], failureMessage?: string) => Promise<CloudConfirmResult>;
  confirmMarksCloudSync: (nextMarks?: MarkRecord[]) => Promise<CloudConfirmResult>;
  confirmStudentsCloudSync: (nextStudents?: Student[]) => Promise<CloudConfirmResult>;
  confirmStudentDeleteCloudSync: (nextStudents?: Student[], nextTrashBin?: TrashItem[]) => Promise<CloudConfirmResult>;
  confirmStaffCloudSync: (nextTeachers?: AcademicTeacher[], nextUsers?: AppUser[]) => Promise<CloudConfirmResult>;
  confirmNoticesCloudSync: (nextNotices?: NoticeItem[]) => Promise<CloudConfirmResult>;
  confirmScheduleCloudSync: () => Promise<CloudConfirmResult>;
  confirmLeavesCloudSync: (nextLeaves?: StaffLeaveRecord[]) => Promise<CloudConfirmResult>;
  updateTransaction: (transaction: FinanceTransaction) => void;
  deleteTransaction: (id: string) => void;
  setTransactions: (transactions: FinanceTransaction[]) => void;
  updateFeeStructure: (structure: ClassFeeStructure) => void;
  setFeeStructures: (structures: ClassFeeStructure[]) => void;
  feeTypes: FeeTypeDef[];
  setFeeTypes: (types: FeeTypeDef[]) => void;
  updateFeeTypes: (types: FeeTypeDef[]) => void;
  confirmFeeStructuresCloudSync: (nextStructures?: ClassFeeStructure[]) => Promise<CloudConfirmResult>;
  confirmFeeTypesCloudSync: (nextTypes?: FeeTypeDef[]) => Promise<CloudConfirmResult>;
  // Phase 1: confirmed writers for the fields that previously depended
  // on the wholesale auto-sync, plus the generic delete/trash confirms
  // and the payload-queue surface (badge + queue widget).
  confirmExamsCloudSync: (nextExams?: Exam[]) => Promise<CloudConfirmResult>;
  confirmExamSubjectAssignmentsCloudSync: (next?: ExamSubjectAssignment[]) => Promise<CloudConfirmResult>;
  confirmClassSubjectAssignmentsCloudSync: (next?: ClassSubjectAssignment[]) => Promise<CloudConfirmResult>;
  confirmTeacherSubjectAssignmentsCloudSync: (next?: TeacherSubjectAssignment[]) => Promise<CloudConfirmResult>;
  confirmClassTeacherAssignmentsCloudSync: (next?: ClassTeacherAssignment[]) => Promise<CloudConfirmResult>;
  confirmPromotionHistoryCloudSync: (next?: PromotionHistoryRecord[]) => Promise<CloudConfirmResult>;
  confirmRemarksCloudSync: (next?: RemarkRecord[]) => Promise<CloudConfirmResult>;
  confirmSubjectsCloudSync: (next?: Subject[]) => Promise<CloudConfirmResult>;
  confirmClassesCloudSync: (next?: SchoolClass[]) => Promise<CloudConfirmResult>;
  confirmAcademicYearsCloudSync: (next?: AcademicYear[]) => Promise<CloudConfirmResult>;
  confirmSectionsCloudSync: (next?: Section[]) => Promise<CloudConfirmResult>;
  confirmSchoolProfileCloudSync: (nextProfile?: SchoolProfile) => Promise<CloudConfirmResult>;
  confirmMarkEntryEnabledCloudSync: (nextValue?: boolean) => Promise<CloudConfirmResult>;
  confirmDeleteRecordsCloudSync: (removals: { field: string; ids: string[] }[], trashEntries: { id: string }[], failureMessage?: string) => Promise<CloudConfirmResult>;
  confirmTrashOpCloudSync: (removeTrashIds: string[], upserts: Record<string, any[]>, failureMessage?: string) => Promise<CloudConfirmResult>;
  retryPendingCloudConfirms: (options?: { isManual?: boolean }) => Promise<{ success: boolean; error?: string }>;
  isRetryingConfirms: boolean;
  lastRetryError: { message: string; timestamp: string; field?: string } | null;
  pendingPayloads: PendingPayloadItem[];
  pendingSyncCount: number;
  isRecordUnconfirmed: (field: string, key: string) => boolean;
  removePendingPayloadRecords: (field: string, keys: string[]) => void;
  refreshPendingPayloads: () => void;
  discardPendingPayload: (id: string) => void;
  addNotice: (notice: Omit<NoticeItem, 'id' | 'createdAt'>) => NoticeItem;
  updateNotice: (notice: NoticeItem) => NoticeItem;
  deleteNotice: (id: string) => void;
  deleteCalendarEvent: (id: string) => void;
  setNotices: (notices: NoticeItem[]) => void;
  togglePinNotice: (id: string) => void;
  restoreFromTrash: (trashId: string) => { success: boolean; message?: string; pairedRestored?: boolean };
  permanentlyDeleteTrashItem: (trashId: string) => Promise<CloudConfirmResult>;
  restoreTrashItems: (trashIds: string[]) => { success: boolean; restoredCount: number; failed: { id: string; message: string }[] };
  permanentlyDeleteTrashItems: (trashIds: string[]) => Promise<CloudConfirmResult & { deletedCount: number }>;
  restoreAllFromTrash: () => void;
  emptyTrash: () => Promise<CloudConfirmResult>;
  bulkPromoteStudents: (updatedStudents: Student[], historyRecord: PromotionHistoryRecord) => Promise<void>;
  promotionHistory: PromotionHistoryRecord[];
  clearPromotionHistory: () => void;
  setLanguage: (lang: Language) => void;
  setStudents: (students: Student[]) => void;
  setSubjects: (subjects: Subject[]) => void;
  setClasses: (classes: SchoolClass[]) => void;
  setExams: (exams: Exam[]) => void;
  // Admin global mark-entry switch (Nov 2026): false closes every exam
  // for principal/teacher (admin always enters, Sagor 21 Dec). Absent
  // on old cloud docs = allowed (default true).
  markEntryEnabled: boolean;
  setMarkEntryEnabled: (v: boolean) => void;
  setMarks: (marks: MarkRecord[]) => void;
  setRemarks: (remarks: RemarkRecord[]) => void;
  seedDemoMadrashaData: () => void;
  loginWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  // Guardian PIN login (L7): Student ID + 4-digit PIN, no Firebase
  // account — the session holds only the student's internal id and is
  // scoped to that child (GuardianPortal + mobile parent home).
  loginWithGuardianPin: (studentId: string, pin: string) => Promise<{ success: boolean; error?: string }>;
  logoutGuardianPin: () => void;
  pinGuardianStudentId: string | null;
  // Guardian /api transport (5 Dec 2026): the PIN itself, in memory
  // ONLY — never persisted. The portal's PIN session calls
  // /api/guardian/inbox + /api/guardian/submit-trx with it (the
  // endpoints verify it server-side). A restored session (refresh)
  // has no PIN until the guardian re-enters it.
  pinGuardianPin: string;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  logoutAdmin: () => Promise<void>;
  authDeniedMessage: string | null;
  refreshAdminClaims: () => Promise<boolean>;
  setMode: (mode: AppMode) => void;
  forcePushToCloud: () => Promise<void>;
  forcePullFromCloud: () => Promise<void>;
  isRecoveryModalOpen: boolean;
  setIsRecoveryModalOpen: (open: boolean) => void;
  isDataSecurityModalOpen: boolean;
  setIsDataSecurityModalOpen: (open: boolean) => void;
  isSuperAdmin: boolean;
  authContext: AuthorizationContext;
  hasPermission: (permission: Permission, scope?: { classId?: string; subjectId?: string; studentId?: string }) => boolean;
  currentRole: CustomRole | null;
  /**
   * Multi-role support: the signed-in person's effective role keys —
   * primary role first, then additionalRoles (from the account, the
   * member document and the linked staff record), deduplicated.
   * Permissions are the union over this set.
   */
  effectiveRoles: UserRole[];
  currentMember: InstitutionMember | null;
  institutionRoles: CustomRole[];
  refreshInstitutionRoles: () => Promise<void>;
  pendingMembers: InstitutionMember[];
  refreshPendingMembers: () => Promise<void>;
  pendingMembersError: string | null;
  approveMember: (uid: string, roleId?: string, assignedClasses?: string[], assignedSubjects?: string[]) => Promise<{ success: boolean; message?: string; approvedTeacher?: AcademicTeacher; approvedUser?: AppUser }>;
  rejectMember: (uid: string) => Promise<{ success: boolean; message?: string }>;
  t: (key: keyof typeof translations['en']) => string;
}

// Login gate denial (Nov 2026 — delete-effective auth): shown when a
// Firebase account with no backing staff/user record tries to enter.
// The Firebase account itself survives deletion (no service account
// for true deletion yet), so the app session — not Firebase — is
// what this denies. Distinctive string, also used as a live marker.
const ACCOUNT_LOGIN_DENIED =
  'এই অ্যাকাউন্টটি আর সক্রিয় নেই — মুছে ফেলা হয়েছে বা নিষ্ক্রিয় করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।';

const defaultSchoolProfile: SchoolProfile = {
  name: 'MADRASHA MANAGEMENT HIGH SCHOOL',
  address: '123 Education Road, Dhaka, Bangladesh',
  phone: '+880 1234 567890',
  email: 'info@madrasha.edu.bd',
  academicYear: new Date().getFullYear().toString(),
  headMasterName: '',
  resultCardTemplate: 'Classic',
  showHeadmasterSignature: true,
  showGuardianSignature: true,
  // Anek Bangla is the system-wide Bengali font: numbers never clip and remain crystal-clear.
  banglaFont: 'Anek Bangla',
  banglaNumberFont: 'Anek Bangla',
  uiFont: 'Anek Bangla',
};

const defaultClasses: SchoolClass[] = [
  { id: '1', name: 'Play', order: 1 },
  { id: '2', name: 'Class 1', order: 2 },
  { id: '3', name: 'Class 2', order: 3 },
  { id: '4', name: 'Class 3', order: 4 },
  // Master audit F9: Class 4 was missing from the ladder (live data
  // has Class 4 students). No Nursery/KG: the ladder starts at Play.
  { id: '5', name: 'Class 4', order: 5 },
  { id: '6', name: 'Class 5', order: 6 },
  { id: '7', name: 'Class 6', order: 7 },
  { id: '8', name: 'Class 7', order: 8 },
  { id: '9', name: 'Class 8', order: 9 },
  { id: '10', name: 'Class 9', order: 10 },
  { id: '11', name: 'Class 10', order: 11 },
];

// Job 5: class lists render in ladder order (Play -> Class 10), never
// insertion order. Missing order sorts last (999), then by level.
const sortClassesByOrder = (list: SchoolClass[]) =>
  [...list].sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.level ?? 999) - (b.level ?? 999));

const defaultAppUsers: AppUser[] = [
  {
    id: 'user_admin_01',
    name: 'Mehedi Hasan Sagor',
    nameBn: 'মেহেদী হাসান সাগর',
    phone: '',
    email: SUPER_ADMIN_EMAIL,
    role: 'super_admin',
    designation: 'প্রতিষ্ঠাতা ও সুপার অ্যাডমিন',
    status: 'active',
    createdAt: '2025-01-01T00:00:00.000Z'
  }
];

// Singleton AppContext to ensure provider-consumer connection across updates
const AppContext = ((globalThis as any).__APP_CONTEXT__ || 
  ((globalThis as any).__APP_CONTEXT__ = createContext<AppContextType | undefined>(undefined))) as React.Context<AppContextType | undefined>;

export const AppProvider = ({ children }: { children?: ReactNode }) => {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('language');
    return (saved as Language) || 'en';
  });

  const [institutionType, setInstitutionTypeState] = useState<InstitutionType>(() => {
    const saved = localStorage.getItem('institutionType');
    return (saved as InstitutionType) || 'MADRASAH';
  });

  const [institutionConfig, setInstitutionConfig] = useState<Institution>(() => {
    const saved = localStorage.getItem('institutionConfig');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // Fallback to default
      }
    }
    const currentType = (localStorage.getItem('institutionType') as InstitutionType) || 'MADRASAH';
    return getDefaultInstitutionConfig(currentType);
  });

  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile>(() => {
    const saved = localStorage.getItem('schoolProfile');
    const raw = saved ? JSON.parse(saved) : defaultSchoolProfile;
    return {
      ...raw,
      banglaFont: (!raw.banglaFont || raw.banglaFont === 'Hind Siliguri' || raw.banglaFont.includes('Noto')) ? 'Anek Bangla' : raw.banglaFont,
      banglaNumberFont: (!raw.banglaNumberFont || raw.banglaNumberFont === 'Hind Siliguri' || raw.banglaNumberFont.includes('Noto')) ? 'Anek Bangla' : raw.banglaNumberFont,
      uiFont: (!raw.uiFont || raw.uiFont === 'Hind Siliguri' || raw.uiFont.includes('Noto')) ? 'Anek Bangla' : raw.uiFont,
    };
  });

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>(() => {
    const saved = localStorage.getItem('academicYears');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    const currentYear = defaultSchoolProfile.academicYear || new Date().getFullYear().toString();
    return [{
      id: `ay_${currentYear}`,
      institutionId: 'inst_madrasah_primary',
      name: currentYear,
      status: 'ACTIVE',
      isCurrent: true,
      createdAt: new Date().toISOString()
    }];
  });

  const [classes, setClasses] = useState<SchoolClass[]>(() => {
    const saved = localStorage.getItem('classes');
    return sortClassesByOrder(saved ? JSON.parse(saved) : defaultClasses);
  });

  const [sections, setSections] = useState<Section[]>(() => {
    const saved = localStorage.getItem('sections');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [trashBin, setTrashBin] = useState<TrashItem[]>(() => {
    const saved = localStorage.getItem('madrasha_trash_bin');
    return saved ? JSON.parse(saved) : [];
  });

  const [students, setStudents] = useState<Student[]>(() => {
    const saved = localStorage.getItem('students');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((s: Student) => !s?.id?.startsWith('demo-std-') && s?.id !== 'st-1' && s?.id !== 'st-2');
        }
      } catch {}
    }
    return [];
  });

  const [subjects, setSubjects] = useState<Subject[]>(() => {
    const saved = localStorage.getItem('subjects');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((sub: Subject) => !sub?.id?.startsWith('demo-sub-'));
        }
      } catch {}
    }
    return [];
  });

  // Staff leave records live in the shared store (and main_store) so every
  // device/admin sees the same data — previously they were kept only in one
  // browser's localStorage inside the Staff screen and never synced.
  const [staffLeaves, setStaffLeaves] = useState<StaffLeaveRecord[]>(() => {
    try {
      const saved = localStorage.getItem('madrasah_staff_leaves');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((l: any) => l?.id !== 'leave_1');
      }
    } catch {}
    return [];
  });
  // Fresh-reader for the leave cloud-confirm retry (same pattern as
  // transactionsRef): confirm functions run from effects whose closures
  // may hold stale state, so the retry reads through this ref instead.
  const staffLeavesRef = useRef<StaffLeaveRecord[]>([]);
  useEffect(() => {
    staffLeavesRef.current = staffLeaves;
  }, [staffLeaves]);

  // Daily attendance records (student + staff). Previously these lived ONLY
  // in dailyAttendanceService's localStorage on a single device — never in
  // the Firestore payload, never in backups. They are now mirrored here so
  // they sync through main_store like every other collection. The service
  // remains the write API for all attendance UI; a subscription effect
  // below keeps this state in step with every service write, and cloud
  // hydration pushes remote data back into the service (silently).
  const [dailyStudentAttendance, setDailyStudentAttendance] = useState<DailyStudentAttendanceRecord[]>(() => {
    try {
      const saved = localStorage.getItem('madrasah_daily_student_attendance');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return Object.values(parsed);
      }
    } catch {}
    return [];
  });

  const [dailyStaffAttendance, setDailyStaffAttendance] = useState<DailyStaffAttendanceRecord[]>(() => {
    try {
      const saved = localStorage.getItem('madrasah_daily_staff_attendance');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return Object.values(parsed);
      }
    } catch {}
    return [];
  });

  // Academic schedule slices (class routines, syllabus/lesson plans, annual
  // calendar). Same story as attendance: academicScheduleService kept them
  // in single-device localStorage only. Mirrored here for cloud sync; this
  // is also the data foundation for the future teacher routine view.
  const [classRoutines, setClassRoutines] = useState<ClassRoutineItem[]>(() => {
    try {
      const saved = localStorage.getItem('madrasha_academic_routines_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [syllabusItems, setSyllabusItems] = useState<SyllabusItem[]>(() => {
    try {
      const saved = localStorage.getItem('madrasha_academic_syllabus_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [calendarEvents, setCalendarEvents] = useState<AcademicCalendarEvent[]>(() => {
    try {
      const saved = localStorage.getItem('madrasha_academic_calendar_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [teachers, setTeachers] = useState<AcademicTeacher[]>(() => {
    const teachersMap = new Map<string, AcademicTeacher>();
    const saved = localStorage.getItem('teachers');
    if (saved) {
      try {
        const parsed: AcademicTeacher[] = JSON.parse(saved);
        parsed.forEach(t => { if (t && t.id) teachersMap.set(t.id, t); });
      } catch {}
    }
    // Also load teachers from institution members if not present —
    // ACTIVE members only (Phase 1): a pending applicant must never be
    // synthesized into a teacher entry, or signup would again leak
    // unapproved people into the teacher list.
    const membersSaved = localStorage.getItem('madrasha_institution_members');
    if (membersSaved) {
      try {
        const membersList: any[] = JSON.parse(membersSaved);
        membersList.forEach(m => {
          if (m && m.status === 'active' && (m.roleId === 'role_teacher' || m.requestedRole?.includes('শিক্ষক') || m.requestedRole?.includes('Teacher'))) {
            if (!teachersMap.has(m.uid)) {
              teachersMap.set(m.uid, {
                id: m.uid,
                institutionId: 'inst_madrasah_primary',
                name: m.displayName || m.name || 'সহকারী শিক্ষক',
                nameBn: m.displayName || m.nameBn || 'সহকারী শিক্ষক',
                phone: m.phone || '',
                designation: m.requestedRole || 'সহকারী শিক্ষক',
                status: 'ACTIVE',
                createdAt: m.createdAt || new Date().toISOString()
              });
            }
          }
        });
      } catch {}
    }
    return Array.from(teachersMap.values());
  });

  const [classSubjectAssignments, setClassSubjectAssignments] = useState<ClassSubjectAssignment[]>(() => {
    const saved = localStorage.getItem('classSubjectAssignments');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [teacherSubjectAssignments, setTeacherSubjectAssignments] = useState<TeacherSubjectAssignment[]>(() => {
    const saved = localStorage.getItem('teacherSubjectAssignments');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [classTeacherAssignments, setClassTeacherAssignments] = useState<ClassTeacherAssignment[]>(() => {
    const saved = localStorage.getItem('classTeacherAssignments');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [exams, setExams] = useState<Exam[]>(() => {
    const saved = localStorage.getItem('exams');
    return saved ? JSON.parse(saved) : [{ id: '1', name: 'Annual Examination', academicYear: '2024', category: 'Term' }];
  });

  // Admin-controlled global mark-entry switch (Nov 2026 emergency):
  // false closes mark entry for principal/teacher; admin always enters
  // (Sagor 21 Dec). Default
  // true — old cloud docs without the flag stay open; nothing closes
  // by itself. Propagates via the auto-sync payload (cloud), never
  // localStorage alone, so teachers' phones receive it on snapshot.
  const [markEntryEnabled, setMarkEntryEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('markEntryEnabled');
    if (saved === 'false') return false;
    return true;
  });

  const [examSubjectAssignments, setExamSubjectAssignments] = useState<ExamSubjectAssignment[]>(() => {
    const saved = localStorage.getItem('examSubjectAssignments');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [marks, setMarks] = useState<MarkRecord[]>(() => {
    const saved = localStorage.getItem('marks');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return visibleMarks(parsed.filter((m: MarkRecord) => !m?.id?.startsWith('demo-mark-')));
        }
      } catch {}
    }
    return [];
  });

  const [remarks, setRemarks] = useState<RemarkRecord[]>(() => {
    const saved = localStorage.getItem('remarks');
    return saved ? JSON.parse(saved) : [];
  });

  const [transactions, setTransactions] = useState<FinanceTransaction[]>(() => {
    const saved = localStorage.getItem('madrasha_transactions');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((t: FinanceTransaction) => !t?.id?.startsWith('tx-init-'));
        }
      } catch {}
    }
    return [];
  });

  // Fresh-reader for the fee cloud-confirm retry: confirm functions run
  // from effects whose closures may hold stale state, so the retry reads
  // through this ref instead of the render-time `transactions` value.
  const transactionsRef = useRef<FinanceTransaction[]>([]);
  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);

  // Fresh-readers for the Step 2 cloud-confirm retries (same pattern as
  // transactionsRef): save-time confirms pass explicit next-lists (state
  // has not landed yet), while the foreground/online/login retry reads
  // through these refs, which are fresh by then.
  const studentsRef = useRef<Student[]>([]);
  useEffect(() => { studentsRef.current = students; }, [students]);
  const marksRef = useRef<MarkRecord[]>([]);
  useEffect(() => { marksRef.current = marks; }, [marks]);
  const teachersRef = useRef<AcademicTeacher[]>([]);
  useEffect(() => { teachersRef.current = teachers; }, [teachers]);
  const trashBinRef = useRef<TrashItem[]>([]);
  useEffect(() => { trashBinRef.current = trashBin; }, [trashBin]);
  // noticesRef + usersRef live after their state declarations below
  // (notices/users state is declared after this block) — see below.

  const [feeStructures, setFeeStructures] = useState<ClassFeeStructure[]>(() => {
    const saved = localStorage.getItem('madrasha_fee_structures');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  // Fee types are DATA (2 Nov 2026): the setup page edits this list, and
  // adding a type needs no code change. Empty stored list = never
  // initialized -> seed defaults (there is no delete-type action).
  const [feeTypes, setFeeTypes] = useState<FeeTypeDef[]>(() => {
    const saved = localStorage.getItem('madrasha_fee_types');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    return DEFAULT_FEE_TYPES;
  });

  // Fresh-readers for the Fee Setup cloud-confirm retries (same pattern
  // as transactionsRef above; declared after the state they mirror).
  const feeStructuresRef = useRef<ClassFeeStructure[]>([]);
  useEffect(() => {
    feeStructuresRef.current = feeStructures;
  }, [feeStructures]);
  const feeTypesRef = useRef<FeeTypeDef[]>([]);
  useEffect(() => {
    feeTypesRef.current = feeTypes;
  }, [feeTypes]);

  const [promotionHistory, setPromotionHistory] = useState<PromotionHistoryRecord[]>(() => {
    const saved = localStorage.getItem('madrasha_promotion_history');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {}
    }
    return [];
  });

  const [notices, setNotices] = useState<NoticeItem[]>(() => {
    const saved = localStorage.getItem('madrasha_notices');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((n: NoticeItem) => !n?.id?.startsWith('notice-urgent-') && !n?.id?.startsWith('notice-exam-') && !n?.id?.startsWith('notice-update-'));
        }
      } catch {}
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('madrasha_notices', JSON.stringify(notices));
  }, [notices]);

  const addNotice = (noticeData: Omit<NoticeItem, 'id' | 'createdAt'>) => {
    const newNotice: NoticeItem = {
      ...noticeData,
      id: `notice_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      isActive: noticeData.isActive !== undefined ? noticeData.isActive : true,
      showMarquee: noticeData.showMarquee !== undefined ? noticeData.showMarquee : true,
      showAlertBanner: noticeData.showAlertBanner !== undefined ? noticeData.showAlertBanner : (noticeData.priority === 'urgent' || noticeData.category === 'cancellation'),
      createdAt: new Date().toISOString()
    };
    setNotices(prev => [newNotice, ...prev]);
    return newNotice;
  };

  const updateNotice = (updatedNotice: NoticeItem) => {
    // Truthful-save Step 2: return the stored object (with the fresh
    // updatedAt) so the caller confirms exactly what was saved.
    const stored: NoticeItem = { ...updatedNotice, updatedAt: new Date().toISOString() };
    setNotices(prev => prev.map(n => n.id === stored.id ? stored : n));
    return stored;
  };

  const deleteNotice = (id: string) => {
    const notice = notices.find(n => n.id === id);
    // Phase 2 trash-first: the notice snapshot goes to the bin in the
    // SAME confirmed delete write as the list removal, so a deleted
    // notice is restorable from the Recycle Bin (previously: no trash
    // entry at all).
    const trashEntry = notice
      ? [{ id: generateId(), type: 'notice', data: notice, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'notice_delete' }]
      : [];
    if (trashEntry.length > 0) {
      setTrashBin(prev => [trashEntry[0], ...prev]);
    }
    setNotices(prev => prev.filter(n => n.id !== id));
    void confirmDeleteRecordsCloudSync([{ field: 'notices', ids: [id] }], trashEntry, NOTICE_DELETE_CLOUD_FAILURE_MESSAGE);
  };

  // 16 Dec 2026: calendar delete is trash-first like notices — the
  // snapshot goes to the bin in the SAME confirmed delete write, so a
  // deleted event is restorable from the Recycle Bin.
  const deleteCalendarEvent = (id: string) => {
    const event = calendarEvents.find(e => e.id === id)
      || academicScheduleService.getCalendarEvents().find(e => e.id === id);
    const trashEntry = event
      ? [{ id: generateId(), type: 'calendar_event' as const, data: event, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'calendar_event_delete' }]
      : [];
    if (trashEntry.length > 0) {
      setTrashBin(prev => [trashEntry[0], ...prev]);
    }
    academicScheduleService.deleteCalendarEvent(id);
    setCalendarEvents(prev => prev.filter(e => e.id !== id));
    void confirmDeleteRecordsCloudSync([{ field: 'calendarEvents', ids: [id] }], trashEntry, SCHEDULE_CLOUD_FAILURE_MESSAGE);
  };

  const togglePinNotice = (id: string) => {
    setNotices(prev => prev.map(n => n.id === id ? { ...n, isPinned: !n.isPinned } : n));
  };

  // Cloud Sync & Security State
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('syncing');
  const [cloudLastSynced, setCloudLastSynced] = useState<string>('Initializing...');

  // First-snapshot gate (Nov 2026 stale-flash fix, hardened
  // 3 Nov 2026 against false 'unavailable' on slow connections):
  // cloudHydrated turns true once every collection feed has settled
  // (Job 16 — applyRemoteData sets it; main_store is frozen, never
  // read); cloudHydrationTimedOut turns true ONLY when the 30 s
  // backstop below expires with still no settled snapshot. While the
  // first snapshot is merely still on its way, the syncing spinner
  // keeps showing and the unavailable panel must NOT appear.
  // Cache-first (4 Dec 2026, principal's yes — reverses his 1 Nov
  // server-only rule): the saved local copy renders first (the gate
  // lets it through with an honest saved-date banner) and the server
  // data replaces it when the feeds hydrate. dataSource is 'cache'
  // while the local copy is showing, 'live' once the feeds settled
  // with a snapshot, 'empty' when there is no local copy at all.
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [serverContact, setServerContact] = useState(false);
  const [unsettledFeeds, setUnsettledFeeds] = useState<SyncFeedKey[]>(() =>
    SYNC_FEED_GROUPS.map(g => g.key)
  );
  const [cloudHydrationTimedOut, setCloudHydrationTimedOut] = useState(false);
  // Boot-time cache presence (first render only — the lists are the
  // localStorage mirrors until the first snapshot replaces them).
  const bootHasCacheRef = useRef(students.length > 0 || marks.length > 0 || classes.length > 0);
  const [dataSource, setDataSource] = useState<'cache' | 'live' | 'empty'>(() =>
    bootHasCacheRef.current ? 'cache' : 'empty'
  );
  const [cacheSavedAt, setCacheSavedAt] = useState<number | null>(() => {
    try {
      const v = Number(localStorage.getItem('ldsdm_cache_saved_at'));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch { return null; }
  });
  // Ref mirror of cloudHydrated for the confirm/retry write gates
  // (state is stale inside the listener-effect closures).
  const cloudHydratedRef = useRef(false);
  // Set ONLY when a collection snapshot is actually applied (never by
  // a manual force-pull, which re-reads without a snapshot).
  const snapshotArrivedRef = useRef(false);
  
  // Auth state - Authoritative Firebase Auth & Custom Claims (Zero Trust in LocalStorage flags)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authClaims, setAuthClaims] = useState<Record<string, any> | null>(null);
  const [authRole, setAuthRole] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>(SUPER_ADMIN_EMAIL);
  const [mode, setModeState] = useState<AppMode>('viewer');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState<boolean>(false);
  const [isDataSecurityModalOpen, setIsDataSecurityModalOpen] = useState<boolean>(false);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [activeTab, setActiveTabState] = useState<string>(() => {
    const saved = localStorage.getItem('madrasha_active_tab');
    return saved || 'dashboard';
  });

  const setActiveTab = (tab: string) => {
    setActiveTabState(tab);
    localStorage.setItem('madrasha_active_tab', tab);
  };

  // One shared exam selection (21 Nov 2026): the pass-rate surfaces each
  // kept their own local exam state initialised to exams[0], so the
  // selector reset to First Term on every navigation and the header cards
  // (MadrasaReports exams[last], Exams-hub KPI first SCHEDULED) ignored
  // it entirely. This lives in context + localStorage, like activeTab.
  const [selectedExamId, setSelectedExamIdState] = useState<string>(() => {
    return localStorage.getItem('madrasha_selected_exam_id') || '';
  });

  const setSelectedExamId = (examId: string) => {
    setSelectedExamIdState(examId);
    localStorage.setItem('madrasha_selected_exam_id', examId);
  };

  // Resolve the default once exams load: a stored id wins while that exam
  // exists, otherwise the first exam of the current year (the Dashboard's
  // old default), otherwise the first exam.
  useEffect(() => {
    if (exams.length === 0) return;
    const currentYear = (academicYears || []).find(y => y.isCurrent || (y as any).status === 'ACTIVE')?.name
      || schoolProfile?.academicYear;
    const resolved = resolveSelectedExamId(exams, selectedExamId || undefined, currentYear);
    if (resolved !== selectedExamId) setSelectedExamId(resolved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, academicYears]);

  // Multi-Institution RBAC State
  const [institutionRoles, setInstitutionRoles] = useState<CustomRole[]>([]);
  const [currentMember, setCurrentMember] = useState<InstitutionMember | null>(null);

  const isSuperAdmin = isVerifiedSuperAdmin(authUser, authClaims);

  // Phase 2: the context never provided this — StaffManager and
  // Dashboard destructured it and silently got undefined, so every
  // "admin tier" check that relied on it fell through to the other
  // conditions. Defined here with the same rule other components
  // compute locally (super_admin, or the owner's email).
  const isOwnerAdmin = isSuperAdmin || String(authUser?.email || adminEmail || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();


  // NOTE: `currentRole`, `authContext` and `hasPermission` are derived
  // further below, immediately after `currentUser` is computed — role
  // resolution must read the signed-in account (built from `users`
  // state), and the account is authoritative over the member document
  // (see services/roleResolution.ts for the precedence rules).

  const refreshInstitutionRoles = async () => {
    try {
      const roles = await getInstitutionRoles('inst_madrasah_primary');
      if (roles.length > 0) {
        setInstitutionRoles(roles);
      } else if (isAdmin && authUser) {
        const initial = await initializeInstitutionDefaultRoles('inst_madrasah_primary', authUser.uid);
        setInstitutionRoles(initial);
      }
    } catch (err) {
      console.warn('[RBAC] Roles fetch error:', err);
    }
  };

  // Pending Institution Members State & Actions
  const [pendingMembers, setPendingMembers] = useState<InstitutionMember[]>([]);

  // Pending-applicant list error state (Phase 1): getAllInstitutionMembers
  // never throws — on Firestore timeout it silently returns the local
  // cache. The UI must therefore distinguish "no applicants" from
  // "update failed, showing stale cache", never silently cache-only.
  const [pendingMembersError, setPendingMembersError] = useState<string | null>(null);
  const refreshPendingMembers = async () => {
    try {
      const all = await getAllInstitutionMembers('inst_madrasah_primary');
      const pending = all.filter(m => m.status === 'pending');
      setPendingMembers(pending);
      // Firestore leg timed out or errored: the list above is local
      // cache only — say so instead of presenting it as fresh.
      if (!getLastMembersSyncStatus().cloudOk) {
        setPendingMembersError('অনুমোদনের তালিকা আপডেট হয়নি — পুরনো তালিকা দেখানো হচ্ছে।');
      } else {
        setPendingMembersError(null);
      }
    } catch (err) {
      console.warn('Pending members fetch error:', err);
      setPendingMembersError('অনুমোদনের তালিকা আপডেট হয়নি — পুরনো তালিকা দেখানো হচ্ছে।');
    }
  };

  useEffect(() => {
    refreshPendingMembers();
  }, [authUser]);

  // Live pending-applicant feed (Phase 1): the codebase already uses
  // onSnapshot for the collection feeds / public_portal, so members
  // get the same treatment — any approval, rejection or new
  // application refreshes the pending list without waiting for a
  // remount. The refresh itself merges local cache + Firestore, so
  // local-only applications are never dropped by a Firestore-only
  // snapshot.
  useEffect(() => {
    const membersCol = collection(db, 'institutions', 'inst_madrasah_primary', 'members');
    const unsubscribe = onSnapshot(
      membersCol,
      () => { refreshPendingMembers(); },
      (err) => {
        console.warn('Members snapshot listener notice:', err?.message || err);
        setPendingMembersError('অনুমোদনের তালিকা আপডেট হয়নি — পুরনো তালিকা দেখানো হচ্ছে।');
      }
    );
    return () => { try { unsubscribe(); } catch {} };
    // Intentionally once: refreshPendingMembers only reads stable
    // imports + setters, so the closure never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const approveMember = async (
    uid: string, 
    roleId?: string, 
    assignedClasses: string[] = [], 
    assignedSubjects: string[] = []
  ): Promise<{ success: boolean; message?: string; approvedTeacher?: AcademicTeacher; approvedUser?: AppUser }> => {
    try {
      const all = await getAllInstitutionMembers('inst_madrasah_primary');
      const target = all.find(m => m.uid === uid);
      const effectiveRole = roleId || target?.roleId || 'role_teacher';
      const actorUid = authUser?.uid || 'admin';

      await approveInstitutionMember(
        'inst_madrasah_primary',
        uid,
        effectiveRole,
        assignedClasses,
        assignedSubjects,
        actorUid
      );

      // If current member was this user, update active state
      if (currentMember?.uid === uid) {
        setCurrentMember(prev => prev ? { ...prev, status: 'active', roleId: effectiveRole } : null);
      }

      // Update in users state
      const cleanRole: UserRole = (effectiveRole.replace('role_', '')) as UserRole;
      // Approval cloud-confirm (rank #1 fix, 31 Oct 2026): the caller
      // confirms these exact records into main_store. The old code
      // confirmed map-only lists built from stale closure state, so a
      // member-only applicant was absent from both lists and the
      // confirm "succeeded" while cloud never received the records.
      // These records mirror the local-state updaters below (same
      // predicates, same construction, same Google-only password rule
      // — never a stamped '123456').
      const foundApprovedUser = users.find(u => u.id === uid || (target?.email && u.email?.toLowerCase() === target.email.toLowerCase()));
      let approvedUser: AppUser | undefined;
      if (foundApprovedUser) {
        approvedUser = {
          ...foundApprovedUser,
          status: 'active',
          role: cleanRole,
          assignedClasses: assignedClasses.length > 0 ? assignedClasses : foundApprovedUser.assignedClasses
        };
      } else if (target) {
        const approvedGoogleOnly = isGoogleOnlyAccount(target);
        approvedUser = {
          id: target.uid,
          name: target.displayName || 'User',
          nameBn: target.displayName || 'ব্যবহারকারী',
          phone: target.phone || '',
          email: target.email || undefined,
          ...(approvedGoogleOnly ? { authProvider: 'google' as const } : {}),
          role: cleanRole,
          assignedClasses,
          status: 'active',
          createdAt: target.createdAt || new Date().toISOString()
        };
      }
      let approvedTeacher: AcademicTeacher | undefined;
      if (cleanRole === 'teacher' && target) {
        const existsApprovedTeacher = teachers.find(t => t.id === uid || (target.email && t.email?.toLowerCase() === target.email.toLowerCase()) || (target.phone && t.phone === target.phone));
        if (existsApprovedTeacher) {
          approvedTeacher = { ...existsApprovedTeacher, status: 'ACTIVE' as const, assignedClasses };
        } else {
          const approvedTeacherGoogleOnly = isGoogleOnlyAccount(target);
          approvedTeacher = {
            id: uid,
            institutionId: 'inst_madrasah_primary',
            name: target.displayName || 'Teacher',
            nameBn: target.displayName || 'শিক্ষক',
            phone: target.phone || '',
            email: target.email,
            ...(approvedTeacherGoogleOnly ? { authProvider: 'google' as const } : {}),
            designation: target.requestedRole || 'সহকারী শিক্ষক',
            status: 'ACTIVE',
            assignedClasses,
            assignedSubjects,
            createdAt: target.createdAt || new Date().toISOString()
          };
        }
      }
      setUsers(prev => {
        const found = prev.find(u => u.id === uid || (target?.email && u.email?.toLowerCase() === target.email.toLowerCase()));
        if (found) {
          return prev.map(u => (u.id === found.id) ? {
            ...u,
            status: 'active',
            role: cleanRole,
            assignedClasses: assignedClasses.length > 0 ? assignedClasses : u.assignedClasses
          } : u);
        }
        if (target) {
          // Passwords live in Firebase Auth, never stamped on app user records
          const googleOnly = isGoogleOnlyAccount(target);
          const newUser: AppUser = {
            id: target.uid,
            name: target.displayName || 'User',
            nameBn: target.displayName || 'ব্যবহারকারী',
            phone: target.phone || '',
            email: target.email || undefined,
            ...(googleOnly ? { authProvider: 'google' as const } : {}),
            role: cleanRole,
            assignedClasses,
            status: 'active',
            createdAt: target.createdAt || new Date().toISOString()
          };
          return [newUser, ...prev];
        }
        return prev;
      });

      // If teacher, ensure present and ACTIVE in academic teachers list
      if (cleanRole === 'teacher' && target) {
        // Passwords live in Firebase Auth, never stamped on staff records
        const teacherGoogleOnly = isGoogleOnlyAccount(target);
        setTeachers(prev => {
          const exists = prev.find(t => t.id === uid || (target.email && t.email?.toLowerCase() === target.email.toLowerCase()) || (target.phone && t.phone === target.phone));
          if (exists) {
            const updated = prev.map(t => t.id === exists.id ? { ...t, status: 'ACTIVE' as const, assignedClasses } : t);
            try { localStorage.setItem('teachers', JSON.stringify(updated)); } catch (e) {}
            return updated;
          } else {
            const newT: AcademicTeacher = {
              id: uid,
              institutionId: 'inst_madrasah_primary',
              name: target.displayName || 'Teacher',
              nameBn: target.displayName || 'শিক্ষক',
              phone: target.phone || '',
              email: target.email,
              ...(teacherGoogleOnly ? { authProvider: 'google' as const } : {}),
              designation: target.requestedRole || 'সহকারী শিক্ষক',
              status: 'ACTIVE',
              assignedClasses,
              assignedSubjects,
              createdAt: target.createdAt || new Date().toISOString()
            };
            const updated = [newT, ...prev];
            try { localStorage.setItem('teachers', JSON.stringify(updated)); } catch (e) {}
            return updated;
          }
        });
      }

      await refreshPendingMembers();
      return { success: true, message: 'সফলভাবে অ্যাকাউন্ট অনুমোদন ও সক্রিয় করা হয়েছে!', approvedTeacher, approvedUser };
    } catch (e: any) {
      console.error('Approve error:', e);
      return { success: false, message: e.message || 'অনুমোদন সম্পন্ন করা যায়নি।' };
    }
  };

  const rejectMember = async (uid: string): Promise<{ success: boolean; message?: string }> => {
    try {
      // Phase 2 DECISION (reversible on the user's word): a rejected
      // application goes to the Recycle Bin as a member_application
      // record instead of vanishing — and the matching users/teachers
      // list entries are removed through the confirmed delete writer.
      // Previously the lists were filtered locally only (no main_store
      // write at all), so the next snapshot resurrected the rejected
      // user in the lists, and the application itself left no trace.
      // NOTE: the bin entry is a RECORD, not a one-click restore —
      // its member doc lives in the members subcollection, so bringing
      // an applicant back means re-adding them (the preserved data in
      // the bin shows exactly what was rejected).
      const member = pendingMembers.find(m => m.uid === uid);
      const matchedUserIds = users.filter(u => u.id === uid).map(u => u.id);
      const matchedTeacherIds = teachers.filter(t => t.id === uid).map(t => t.id);
      const trashEntry = member
        ? [{ id: generateId(), type: 'member_application', data: member, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'application_rejected' }]
        : [];
      await deleteInstitutionMember('inst_madrasah_primary', uid);
      setUsers(prev => prev.filter(u => u.id !== uid));
      setTeachers(prev => prev.filter(t => t.id !== uid));
      if (trashEntry.length > 0) {
        setTrashBin(prev => [trashEntry[0], ...prev]);
      }
      const removals = [
        ...(matchedUserIds.length > 0 ? [{ field: 'users', ids: matchedUserIds }] : []),
        ...(matchedTeacherIds.length > 0 ? [{ field: 'teachers', ids: matchedTeacherIds }] : []),
      ];
      // The member-doc delete already happened above; this write only
      // persists the list removals + the trash entry. On failure the
      // delete payload is queued for retry (never silently dropped).
      const cloudSync = await confirmDeleteRecordsCloudSync(removals, trashEntry, DELETE_CLOUD_FAILURE_MESSAGE);
      await refreshPendingMembers();
      if (!cloudSync.success) {
        return { success: true, message: 'আবেদনটি বাতিল করা হয়েছে। তবে তালিকা/ট্র্যাশ আপডেট cloud-এ যায়নি — স্বয়ংক্রিয়ভাবে আবার চেষ্টা হবে।' };
      }
      return { success: true, message: 'আবেদনটি বাতিল করে রিসাইকেল বিনে সংরক্ষণ করা হয়েছে।' };
    } catch (e: any) {
      return { success: false, message: e.message || 'বাতিল করা যায়নি।' };
    }
  };

  // App Users State & Persistence (excluding demo accounts)
  const [users, setUsers] = useState<AppUser[]>(() => {
    try {
      const saved = localStorage.getItem('madrasha_app_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(u =>
            !u.id.startsWith('user_teacher_') &&
            !u.id.startsWith('user_acc_') &&
            !u.id.startsWith('user_staff_') &&
            !u.id.startsWith('user_guardian_') &&
            !u.id.startsWith('user_principal_') &&
            !Boolean(u.email && u.email.includes('madrasha.local'))
          );
          if (cleaned.length > 0) return cleaned;
        }
      }
    } catch (e) {}
    return defaultAppUsers;
  });
  // Security step 5 backfill: principal/owner opening the app fills the
  // staffRoles registry for every existing staff account, so publishing
  // the role rules never locks out current teachers/cashiers.
  const staffRolesBackfilledRef = useRef(false);
  useEffect(() => {
    if (staffRolesBackfilledRef.current || !authUser?.email || users.length === 0) return;
    const email = authUser.email.toLowerCase();
    if (email !== SUPER_ADMIN_EMAIL.toLowerCase() && email !== 'ldsdm.2003@gmail.com') return;
    staffRolesBackfilledRef.current = true;
    void syncStaffRoleDocs(users);
  }, [authUser?.email, users]);

  useEffect(() => {
    try {
      localStorage.setItem('madrasha_app_users', JSON.stringify(users));
    } catch (e) {}
  }, [users]);

  // Step 2 fresh-readers (declared here because notices/users state is
  // declared after the transactionsRef block above).
  const noticesRef = useRef<NoticeItem[]>([]);
  useEffect(() => { noticesRef.current = notices; }, [notices]);
  const usersRef = useRef<AppUser[]>([]);
  useEffect(() => { usersRef.current = users; }, [users]);

  const [activeAppUserId, setActiveAppUserId] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('madrasha_active_app_user_id');
      if (saved) return saved;
      const session = localStorage.getItem('madrasha_active_auth_session');
      if (session) {
        const parsed = JSON.parse(session);
        return parsed.uid || null;
      }
    } catch (e) {}
    return null;
  });

  // Guardian PIN session (Job L7, 22 Nov 2026): Student ID + 4-digit
  // PIN login for guardians without email. Holds ONLY the student's
  // internal id — no Firebase account, no role. Restored from
  // storage on boot; cleared if the student no longer exists once
  // the student list has loaded.
  const [pinGuardianStudentId, setPinGuardianStudentId] = useState<string | null>(() => {
    try { return readGuardianPinSession()?.studentId ?? null; } catch { return null; }
  });

  // The PIN itself, in memory only (see the type note above) — set
  // at PIN login, cleared on logout. Never written to storage: the
  // session restore above recovers only the student id.
  const [pinGuardianPin, setPinGuardianPin] = useState<string>('');

  // A PIN session for a deleted/trashed student is a dead end — clear
  // it once the list has loaded (length 0 = not loaded yet, skip).
  useEffect(() => {
    if (!pinGuardianStudentId) return;
    if (students.length === 0) return;
    if (!students.some(s => s.id === pinGuardianStudentId)) {
      clearGuardianPinSession();
      setPinGuardianStudentId(null);
    }
  }, [pinGuardianStudentId, students]);

  const currentUser: AppUser | null = React.useMemo(() => {
    if (authUser) {
      const isOwnerAccount = String(authUser.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
      const realDisplayName = authUser.displayName || (isOwnerAccount ? 'Mehedi Hasan Sagor' : (authUser.email?.split('@')[0] || 'User'));
      const realDisplayNameBn = authUser.displayName || (isOwnerAccount ? 'মেহেদী হাসান সাগর' : (authUser.email?.split('@')[0] || 'ব্যবহারকারী'));

      // Among duplicate account records for the same person, the
      // Firebase-uid-linked record wins; otherwise the authoritative
      // (non-teacher-stamped) record wins — never plain array order, so
      // a leftover teacher duplicate cannot shadow the real account
      // (see services/roleResolution.ts).
      const found =
        users.find(u => u.id === authUser.uid) ||
        pickAuthoritativeUser<AppUser>(
          users.filter(u => u.email && authUser.email && u.email.toLowerCase() === authUser.email.toLowerCase())
        );
      if (found) {
        if (found.name === 'Moulana Abdul Karim' || !found.name || isOwnerAccount) {
          return {
            ...found,
            name: realDisplayName,
            nameBn: realDisplayNameBn,
            email: authUser.email || found.email,
            role: isOwnerAccount ? 'super_admin' : found.role,
            designation: isOwnerAccount ? 'প্রতিষ্ঠাতা ও সুপার অ্যাডমিন' : (found.designation || 'সদস্য')
          };
        }
        return found;
      }
      // No users[] account for this Firebase user (e.g. deleted in the
      // 29 Oct incident) — fall back to the linked teacher record's
      // designation, instead
      // of stamping every unmatched Firebase login as 'teacher' (which
      // put the principal behind the mobile-only gate on desktop).
      const linkedTeacherForAuth = pickBestStaffRecord<AcademicTeacher>(
        teachers.filter(t => t.email && authUser.email && t.email.toLowerCase() === authUser.email.toLowerCase())
      );
      const mappedRole: UserRole = isSuperAdmin
        ? 'super_admin'
        : linkedTeacherForAuth
          ? deriveRoleFromDesignation(linkedTeacherForAuth.designation)
          : (authRole === 'principal' ? 'principal' : authRole === 'accountant' ? 'accountant' : authRole === 'guardian' ? 'guardian' : authRole === 'staff' ? 'staff' : 'teacher');
      return {
        id: authUser.uid,
        name: realDisplayName,
        nameBn: realDisplayNameBn,
        email: authUser.email || undefined,
        phone: currentMember?.phone || undefined,
        role: mappedRole,
        assignedClasses: currentMember?.assignedClasses || [],
        assignedSubjects: currentMember?.assignedSubjects || [],
        status: 'active',
        createdAt: currentMember?.createdAt || new Date().toISOString()
      };
    }
    if (activeAppUserId) {
      const found = users.find(u => u.id === activeAppUserId);
      if (found) return found;
    }
    return null;
  }, [users, activeAppUserId, authUser, currentMember, isSuperAdmin, authRole, teachers]);

  const userRole: UserRole | null = currentUser?.role || (authRole as UserRole) || null;

  // 4 Dec 2026 (Batch K): the navigation guard must not redirect
  // before the role is known — see isRoleResolvedFor
  // (services/roleResolution.ts) for which signals count and why the
  // member document alone does not.
  const isRoleResolved = React.useMemo(
    () => isRoleResolvedFor({ authUser, users, activeAppUserId, authRole, pinGuardianStudentId }),
    [pinGuardianStudentId, authRole, activeAppUserId, authUser, users]
  );

  // ------------------------------------------------------------------
  // Role resolution — precedence (see services/roleResolution.ts):
  //   (a) the logged-in account's own stored role is authoritative;
  //   (b) then the member document's roleId;
  //   (c) then the auth-claims role.
  // The member document NO LONGER outranks the account: a stale
  // 'role_teacher' member doc used to shadow an accountant account in
  // the CustomRole layer (and in the mobile app's role pick).
  //
  // Multi-role: effectiveRoles = primary + additionalRoles gathered
  // from the account, the member document and the linked staff record.
  // Permissions below are the UNION over this set; a single-role user
  // gets exactly the historical outcomes (scripts/test-rbac-multirole.ts
  // proves it against the Phase-6 equivalence matrix).
  // ------------------------------------------------------------------
  const primaryRoleKey: UserRole | null =
    normalizeRoleKey(currentUser?.role) ||
    normalizeRoleKey(currentMember?.roleId) ||
    normalizeRoleKey(authRole as string) ||
    null;

  // The staff record describing the signed-in person (id / userId /
  // email / phone linkage — the same linkage the staff directory uses).
  // When duplicates match, the record whose designation names the
  // strongest (non-teacher) role wins.
  const linkedStaffRecord = React.useMemo(() => {
    const email = String(currentUser?.email || authUser?.email || '').toLowerCase();
    const phone = currentUser?.phone || currentMember?.phone || '';
    const matches = teachers.filter(t =>
      (currentUser?.id && (t.id === currentUser.id || t.userId === currentUser.id)) ||
      (email !== '' && t.email && t.email.toLowerCase() === email) ||
      (phone !== '' && t.phone && t.phone === phone)
    );
    return pickBestStaffRecord<AcademicTeacher>(matches);
  }, [teachers, currentUser, currentMember, authUser]);

  const effectiveRoles: UserRole[] = React.useMemo(
    () =>
      effectiveRoleKeys(primaryRoleKey, [
        currentUser?.additionalRoles,
        (currentMember?.additionalRoleIds || []).map(id => normalizeRoleKey(id)),
        (linkedStaffRecord?.additionalRoles || []) as (string | null | undefined)[]
      ]),
    [primaryRoleKey, currentUser, currentMember, linkedStaffRecord]
  );

  const resolveRoleDocForKey = (key: UserRole | null): CustomRole | null => {
    if (!key || institutionRoles.length === 0) return null;
    const alias = key === 'staff' ? 'office_staff' : key === 'guardian' ? 'parent' : null;
    return (
      institutionRoles.find(r => r.id === roleKeyToRoleId(key)) ||
      (alias ? institutionRoles.find(r => r.id === roleKeyToRoleId(alias)) : undefined) ||
      institutionRoles.find(r => r.name === key || (alias !== null && r.name === alias)) ||
      null
    );
  };

  // The primary role's CustomRole document. Falls back to the member
  // document's exact role id so institution-custom roles (whose ids do
  // not follow the role_<key> pattern) keep resolving as before.
  const currentRole: CustomRole | null = React.useMemo(() => {
    const byAccount = resolveRoleDocForKey(primaryRoleKey);
    if (byAccount) return byAccount;
    if (currentMember?.roleId && institutionRoles.length > 0) {
      return institutionRoles.find(r => r.id === currentMember.roleId) || null;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutionRoles, primaryRoleKey, currentMember]);

  const additionalRoleDocs: CustomRole[] = React.useMemo(() => {
    const docs: CustomRole[] = [];
    for (const key of effectiveRoles) {
      if (key === primaryRoleKey) continue;
      const doc = resolveRoleDocForKey(key);
      if (doc && doc.id !== currentRole?.id && !docs.some(d => d.id === doc.id)) {
        docs.push(doc);
      }
    }
    return docs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRoles, primaryRoleKey, institutionRoles, currentRole]);

  const authContext: AuthorizationContext = buildAuthorizationContext(
    authUser,
    authClaims,
    currentMember,
    currentRole,
    'inst_madrasah_primary',
    additionalRoleDocs.length > 0 ? additionalRoleDocs : undefined
  );

  // The canonical hardcoded per-role grant branches (verbatim from the
  // pre-multi-role hasPermission). Returns true only on a grant.
  const hardcodedBranchGrants = (role: string | null | undefined, permission: Permission): boolean => {
    const key = normalizeRoleKey(role) || role;
    if (key === 'accountant') {
      if (permission.startsWith('finance.') || permission.startsWith('fees.') || permission.startsWith('payments.')) return true;
      if (permission === 'reports.view' || permission === 'students.view') return true;
    }
    if (key === 'teacher') {
      if (permission.startsWith('attendance.') || permission.startsWith('marks.') || permission.startsWith('subjects.')) return true;
      if (permission === 'reports.view' || permission === 'students.view') return true;
    }
    if (key === 'guardian') {
      if (permission === 'students.view' || permission === 'marks.view' || permission === 'attendance.view' || permission === 'fees.view') return true;
    }
    return false;
  };

  const hasPermission = (
    permission: Permission,
    scope?: { classId?: string; subjectId?: string; studentId?: string }
  ): boolean => {
    const isOwner = String(authUser?.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    if (isSuperAdmin || isOwner || isAdmin || currentUser?.role === 'super_admin') {
      return true;
    }

    // The historical primary-role expression (kept verbatim so the
    // single-role path is untouched).
    const effectiveRole = currentUser?.role || currentMember?.roleId?.replace('role_', '') || userRole;

    // Phase 6 (RBAC Option A): the principal veto is a DENY, not a
    // grant — evaluated before every grant layer. Multi-role: holding
    // principal in ANY slot keeps the veto (system.backup /
    // system.audit stay denied to principals), while the owner /
    // super-admin short-circuit above still outranks it, as before.
    if (
      (effectiveRole === 'principal' || effectiveRoles.includes('principal')) &&
      (permission === 'system.backup' || permission === 'system.audit')
    ) {
      return false;
    }

    // Phase 6 precedence: the CustomRole layer first — now built from
    // the UNION of all effective roles' documents (for a single-role
    // user this context is identical to the historical one).
    if (checkPermission(authContext, permission, scope)) {
      return true;
    }

    // Hardcoded fallback branches — granted when ANY effective role's
    // branch grants (for a single-role user, just the primary branch,
    // exactly as before; the principal branch grants everything that
    // survived the veto).
    const rolesToTry: Array<string | null | undefined> =
      effectiveRoles.length > 0 ? effectiveRoles : [effectiveRole];
    for (const roleKey of rolesToTry) {
      if (normalizeRoleKey(roleKey) === 'principal') return true;
      if (hardcodedBranchGrants(roleKey, permission)) return true;
    }

    return false;
  };

  const updateAppUser = async (user: AppUser): Promise<{ success: boolean; message?: string }> => {
    setUsers(prev => prev.map(u => u.id === user.id ? user : u));

    try {
      const memberObj: InstitutionMember = {
        uid: user.id,
        institutionId: 'inst_madrasah_primary',
        email: user.email || (user.phone ? `${user.phone}@madrasha.local` : `${user.id}@madrasha.local`),
        displayName: user.nameBn || user.name,
        phone: user.phone,
        roleId: user.role === 'super_admin' ? 'role_institution_admin' : `role_${user.role}`,
        requestedRole: user.role,
        status: user.status === 'blocked' ? 'suspended' : 'active',
        assignedClasses: user.assignedClasses || [],
        assignedSubjects: user.assignedSubjects || [],
        createdAt: user.createdAt,
        updatedAt: new Date().toISOString()
      };
      setInstitutionMember('inst_madrasah_primary', memberObj, user.id).catch(() => {});
    } catch (e) {}

    return { success: true, message: 'ব্যবহারকারীর তথ্য সফলভাবে আপডেট হয়েছে!' };
  };

  const deleteAppUser = async (userId: string): Promise<{ success: boolean; message?: string }> => {
    const targetUser = users.find(u => u.id === userId);
    const email = String(targetUser?.email || '').toLowerCase();
    // Phase 2 parity with deleteTeacher: the same narrowed guard
    // (owner record or own record only) — the old version had NO
    // guard at all, so routing a guarded record here deleted it.
    const adminUid = authUser?.uid;
    const adminIsOwner = String(authUser?.email || adminEmail || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    const isOwnerTarget = email !== '' && email === SUPER_ADMIN_EMAIL.toLowerCase();
    if (isOwnerTarget || (adminUid && userId === adminUid && adminIsOwner)) {
      return { success: false, message: 'এটা মালিকের অ্যাকাউন্ট, মোছা যাবে না।' };
    }
    if (adminUid && userId === adminUid) {
      return { success: false, message: 'নিজের অ্যাকাউন্ট এখান থেকে মোছা যাবে না।' };
    }
    // Id/email link only (never phone) — the linked staff record is
    // removed too, otherwise the login fallback rebuilds this account
    // from the teachers list on the next sign-in.
    const remainingUsers = users.filter(u => u.id !== userId);
    const remainingTeachers = teachers.filter(t =>
      t.id !== userId &&
      !(email !== '' && String(t.email || '').toLowerCase() === email)
    );
    // Phase 2 trash-first: the removed user + linked staff snapshots
    // go to the bin in the SAME confirmed delete write.
    const removedUserRecords = users.filter(u => u.id === userId);
    const removedTeacherRecords = teachers.filter(t =>
      t.id === userId ||
      (email !== '' && String(t.email || '').toLowerCase() === email)
    );
    const trashEntries = dedupeTrashEntries(trashBin, [
      ...removedUserRecords.map(u => ({ id: generateId(), type: 'user', data: u, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'user_delete' })),
      ...removedTeacherRecords.map(t => ({ id: generateId(), type: 'teacher', data: t, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'user_delete' })),
    ]);
    if (trashEntries.length > 0) {
      setTrashBin(prev => [...trashEntries, ...prev]);
    }
    setUsers(remainingUsers);
    setTeachers(remainingTeachers);
    // Awaited cloud confirm (was: unconditional success while the
    // write lived in the debounced auto-sync). Phase 1: the delete
    // writer removes exactly these ids (never a list replacement).
    const removedUserIds = users.filter(u => u.id === userId).map(u => u.id);
    const removedTeacherIds = teachers.filter(t =>
      t.id === userId ||
      (email !== '' && String(t.email || '').toLowerCase() === email)
    ).map(t => t.id);
    const cloudSync = await confirmDeleteRecordsCloudSync(
      [
        { field: 'teachers', ids: removedTeacherIds },
        { field: 'users', ids: removedUserIds },
      ],
      trashEntries,
      DELETE_CLOUD_FAILURE_MESSAGE
    );
    if (!cloudSync.success) {
      // 5 Dec 2026 (audit fix, Problem 1b mechanism A): same restore
      // as deleteTeacher — a failed trash confirm restores the
      // records visibly instead of leaving them out locally while the
      // cloud still holds them live.
      setUsers(prev => [...prev, ...removedUserRecords.filter(u => !prev.some(p => p.id === u.id))]);
      setTeachers(prev => [...prev, ...removedTeacherRecords.filter(t => !prev.some(p => p.id === t.id))]);
      if (trashEntries.length > 0) {
        const mintedIds = new Set(trashEntries.map(e => e.id));
        setTrashBin(prev => prev.filter(t => !mintedIds.has(t.id)));
      }
      removePendingDeletePayload('teachers', removedTeacherIds);
      removePendingDeletePayload('users', removedUserIds);
      unmarkRecordsDeleted('teachers', removedTeacherIds);
      unmarkRecordsDeleted('users', removedUserIds);
      refreshPendingPayloads();
      setCloudStatus('error');
      return { success: false, message: cloudSync.message };
    }
    setCloudStatus('connected');
    setCloudLastSynced(new Date().toLocaleTimeString());
    // Member cleanup AFTER the cloud confirm, honestly reported.
    const memberRes = await deleteInstitutionMembers('inst_madrasah_primary', [userId]);
    try { await refreshPendingMembers(); } catch {}
    if (!memberRes.ok) {
      return { success: true, message: 'ব্যবহারকারী রিসাইকেল বিনে পাঠানো হয়েছে। তবে member তথ্য মোছা যায়নি — আবার চেষ্টা করুন।' };
    }
    return { success: true, message: 'ব্যবহারকারী রিসাইকেল বিনে পাঠানো হয়েছে — প্রয়োজনে ফিরিয়ে আনা যাবে।' };
  };

  const logoutUser = async () => {
    setActiveAppUserId(null);
    try {
      localStorage.removeItem('madrasha_active_app_user_id');
    } catch (e) {}
    await logoutAdmin();
  };

  const isRemoteUpdateRef = useRef(false);
  // 23 Dec 2026 (phone yellow dot 30s-1min): true while a local
  // auto-sync push is scheduled but has not fired. A remote echo
  // re-runs the auto-sync effect and its cleanup cancels the timer;
  // this flag lets that run reschedule the local push instead of
  // silently dropping it.
  const localSyncDirtyRef = useRef(false);
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasLoadedRemoteRef = useRef(false);
  // Job 16 (30 Nov 2026): the collections are the only remote source
  // now — "settled" means every collection feed has delivered its
  // first snapshot (or errored). This replaces the old main_store-
  // hydrated signal (deleted with the freeze): the auto-sync
  // clobber guard, the fire-time re-validation, forcePush and the
  // login verdict all gate on this now. Notices has no settled flag
  // (same as the auto-sync effect — it never waited for notices).
  // The 4 Nov 2026 lesson still stands: never gate a write or a
  // login verdict on the public feed's partial state — this helper
  // only ever reads the main-feed collection flags.
  const feedSettledRecord = (): Record<SyncFeedKey, boolean> => ({
    schedule: hasLoadedScheduleCollectionsRef.current,
    academic: hasLoadedAcademicCollectionsRef.current,
    students: hasLoadedStudentsCollectionRef.current,
    classes: hasLoadedClassesCollectionsRef.current,
    fees: hasLoadedFeesCollectionsRef.current,
    remarks: hasLoadedRemarksCollectionRef.current,
    promotionHistory: hasLoadedPromotionHistoryCollectionRef.current,
    leaves: hasLoadedLeavesCollectionRef.current,
    transactions: hasLoadedTransactionsCollectionRef.current,
    marks: hasLoadedMarksCollectionRef.current,
    trash: hasLoadedTrashCollectionRef.current,
    settings: hasLoadedSettingsCollectionRef.current,
    attendance: hasLoadedAttendanceCollectionsRef.current,
    staff: hasLoadedStaffCollectionRef.current,
  });
  const allCollectionsSettled = (): boolean =>
    unsettledFeedKeys(feedSettledRecord()).length === 0;

  // Cache-first (4 Dec 2026): hydration is a property of the settled
  // flags, not of the last snapshot — the last flag can settle via an
  // error callback with no further snapshot arriving, which used to
  // strand the gate on the spinner until the 30 s red panel. Called
  // from applyRemoteData and from every mark*Settled function.
  const maybeSetHydrated = () => {
    // Keep the popover's still-settling list honest on every
    // settle, including the last one that flips hydration.
    const unsettled = unsettledFeedKeys(feedSettledRecord());
    setUnsettledFeeds(prev => (prev.join(',') === unsettled.join(',') ? prev : unsettled));
    if (cloudHydratedRef.current) return;
    if (feedKindRef.current === 'public' || !allCollectionsSettled()) return;
    // No snapshot and no saved copy: nothing to show — withhold
    // hydration so the 30 s backstop still raises the red panel
    // (pre-change behaviour for a fresh device / first login).
    if (!snapshotArrivedRef.current && !bootHasCacheRef.current) return;
    cloudHydratedRef.current = true;
    setCloudHydrated(true);
    // Live only if a snapshot actually arrived; an all-error settle
    // keeps the cached banner (honest) while the gate still opens.
    if (snapshotArrivedRef.current) setDataSource('live');
  };
  // Job 1 (notices split): once the notices collection feed has
  // delivered docs, it is the read source — main_store notices are
  // ignored after that, so a stale main_store snapshot can never
  // overwrite newer collection data. Until then main_store stays the
  // fallback (read-switch with fallback, per the split plan).
  const noticesFromCollectionRef = useRef(false);
  // Guards the one-time notices backfill against concurrent feed events.
  const noticesBackfillInFlightRef = useRef(false);
  // Job 1: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledNoticeIdsRef = useRef<Set<string>>(new Set());
  // Job 1: the last docs the notices collection feed delivered — the
  // straggler check compares main_store notices against this set.
  const lastCollectionNoticesRef = useRef<NoticeItem[]>([]);
  // Job 2 (schedule split): same shape as Job 1, one entry per field —
  // once a field's collection feed has delivered docs it is the read
  // source for that field; main_store stays the fallback until then.
  const scheduleFromCollectionRef = useRef<Record<ScheduleSplitField, boolean>>({ classRoutines: false, syllabusItems: false, calendarEvents: false });
  // Job 2: guards the one-time schedule backfills against concurrent feed events.
  const scheduleBackfillInFlightRef = useRef<Record<ScheduleSplitField, boolean>>({ classRoutines: false, syllabusItems: false, calendarEvents: false });
  // Job 2: ids already copied into the new collections by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledScheduleIdsRef = useRef<Record<ScheduleSplitField, Set<string>>>({ classRoutines: new Set(), syllabusItems: new Set(), calendarEvents: new Set() });
  // Job 2: the last docs each schedule collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionScheduleRef = useRef<Record<ScheduleSplitField, any[]>>({ classRoutines: [], syllabusItems: [], calendarEvents: [] });
  // Job 2: whether each schedule feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on all three.
  const scheduleFeedSettledRef = useRef<Record<ScheduleSplitField, boolean>>({ classRoutines: false, syllabusItems: false, calendarEvents: false });
  // Job 2: true once all three schedule feeds have settled — auto-sync
  // waits for this, so sync never starts on half-loaded schedule state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedScheduleCollectionsRef = useRef(false);
  // Job 3 (classes split): same shape as Job 2, except the three
  // reference lists switch TOGETHER — one joint flag, so a class name
  // can never differ between two places. Once the flag flips, all
  // three lists come from the new collections; until then main_store
  // stays the fallback for all three.
  const classesFromCollectionRef = useRef(false);
  // Job 3: guards the one-time classes backfills against concurrent feed events.
  const classesBackfillInFlightRef = useRef<Record<ClassesSplitField, boolean>>({ classes: false, sections: false, academicYears: false });
  // Job 3: ids already copied into the new collections by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledClassesIdsRef = useRef<Record<ClassesSplitField, Set<string>>>({ classes: new Set(), sections: new Set(), academicYears: new Set() });
  // Job 3: the last docs each classes collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionClassesRef = useRef<Record<ClassesSplitField, any[]>>({ classes: [], sections: [], academicYears: [] });
  // Job 3: whether each classes feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on all three.
  const classesFeedSettledRef = useRef<Record<ClassesSplitField, boolean>>({ classes: false, sections: false, academicYears: false });
  // Job 3: true once all three classes feeds have settled — auto-sync
  // waits for this, so sync never starts on half-loaded classes state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedClassesCollectionsRef = useRef(false);
  // Job 4 (academic split): same shape as Job 2, except the six
  // academic lists switch TOGETHER — one joint flag, so a subject or
  // exam can never come from the new collection in one place and from
  // main_store in another. Once the flag flips, all six lists come
  // from the new collections; until then main_store stays the
  // fallback for all six.
  const academicFromCollectionRef = useRef(false);
  // Job 4: guards the one-time academic backfills against concurrent feed events.
  const academicBackfillInFlightRef = useRef<Record<AcademicSplitField, boolean>>({ subjects: false, exams: false, examSubjectAssignments: false, classSubjectAssignments: false, teacherSubjectAssignments: false, classTeacherAssignments: false });
  // Job 4: ids already copied into the new collections by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledAcademicIdsRef = useRef<Record<AcademicSplitField, Set<string>>>({ subjects: new Set(), exams: new Set(), examSubjectAssignments: new Set(), classSubjectAssignments: new Set(), teacherSubjectAssignments: new Set(), classTeacherAssignments: new Set() });
  // Job 4: the last docs each academic collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionAcademicRef = useRef<Record<AcademicSplitField, any[]>>({ subjects: [], exams: [], examSubjectAssignments: [], classSubjectAssignments: [], teacherSubjectAssignments: [], classTeacherAssignments: [] });
  // Job 4: whether each academic feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on all six.
  const academicFeedSettledRef = useRef<Record<AcademicSplitField, boolean>>({ subjects: false, exams: false, examSubjectAssignments: false, classSubjectAssignments: false, teacherSubjectAssignments: false, classTeacherAssignments: false });
  // Job 4: true once all six academic feeds have settled — auto-sync
  // waits for this, so sync never starts on half-loaded academic state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedAcademicCollectionsRef = useRef(false);
  // Job 5 (fees split): same shape as Job 2, except the two fee lists
  // switch TOGETHER — one joint flag, so a fee type can never come from
  // the new collection while its structure still comes from main_store.
  // Once the flag flips, both lists come from the new collections;
  // until then main_store stays the fallback for both.
  const feesFromCollectionRef = useRef(false);
  // Job 5: guards the one-time fees backfills against concurrent feed events.
  const feesBackfillInFlightRef = useRef<Record<FeesSplitField, boolean>>({ feeTypes: false, feeStructures: false });
  // Job 5: keys already copied into the new collections by a backfill, so
  // repeat snapshots don't rewrite them (id for feeTypes, classLevel
  // for feeStructures — see fieldKeyFn).
  const backfilledFeesIdsRef = useRef<Record<FeesSplitField, Set<string>>>({ feeTypes: new Set(), feeStructures: new Set() });
  // Job 5: the last docs each fees collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionFeesRef = useRef<Record<FeesSplitField, any[]>>({ feeTypes: [], feeStructures: [] });
  // Job 5: whether each fees feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on both.
  const feesFeedSettledRef = useRef<Record<FeesSplitField, boolean>>({ feeTypes: false, feeStructures: false });
  // Job 5: true once both fees feeds have settled — auto-sync waits
  // for this, so sync never starts on half-loaded fees state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedFeesCollectionsRef = useRef(false);
  // Job 6 (remarks split): same shape as Job 1, one field —
  // once the remarks collection feed has delivered docs it is the
  // read source; main_store stays the fallback until then. Remark keys
  // are studentId__examId (no id field), so the backfilled set holds
  // keys, not ids.
  const remarksFromCollectionRef = useRef(false);
  // Job 6: guards the one-time remarks backfill against concurrent feed events.
  const remarksBackfillInFlightRef = useRef(false);
  // Job 6: keys already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledRemarkKeysRef = useRef<Set<string>>(new Set());
  // Job 6: the last docs the remarks collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionRemarksRef = useRef<RemarkRecord[]>([]);
  // Job 6: whether the remarks feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on it.
  const remarksFeedSettledRef = useRef(false);
  // Job 6: true once the remarks feed has settled — auto-sync waits
  // for this, so sync never starts on half-loaded remarks state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedRemarksCollectionRef = useRef(false);
  // Job 7 (promotionHistory split): same shape as Job 1, one field —
  // once the promotion collection feed has delivered docs it is the
  // read source; main_store stays the fallback until then.
  const promotionHistoryFromCollectionRef = useRef(false);
  // Job 7: guards the one-time promotion backfill against concurrent feed events.
  const promotionHistoryBackfillInFlightRef = useRef(false);
  // Job 7: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledPromotionHistoryIdsRef = useRef<Set<string>>(new Set());
  // Job 7: the last docs the promotion collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionPromotionHistoryRef = useRef<PromotionHistoryRecord[]>([]);
  // Job 7: whether the promotion feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on it.
  const promotionHistoryFeedSettledRef = useRef(false);
  // Job 7: true once the promotion feed has settled — auto-sync waits
  // for this, so sync never starts on half-loaded promotion state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedPromotionHistoryCollectionRef = useRef(false);
  // Job 8 (staffLeaves split): same shape as Job 1, for the one leaves
  // field — once the leaves collection feed has delivered docs it is
  // the read source for staffLeaves; main_store stays the fallback
  // until then.
  const leavesFromCollectionRef = useRef(false);
  // Job 8: guards the one-time leaves backfill against concurrent feed events.
  const leavesBackfillInFlightRef = useRef(false);
  // Job 8: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledLeaveIdsRef = useRef<Set<string>>(new Set());
  // Job 8: the last docs the leaves collection feed delivered — the
  // straggler check compares main_store leaves against this set.
  const lastCollectionLeavesRef = useRef<StaffLeaveRecord[]>([]);
  // Job 8: true once the leaves feed has settled — auto-sync waits for
  // this, so sync never starts on half-loaded leaves state. Login
  // verdict and manual force-push do NOT wait on it.
  const hasLoadedLeavesCollectionRef = useRef(false);
  // Job 10 (transactions split): same shape as Job 1, for the one
  // transactions field — once the transactions collection feed has
  // delivered docs it is the read source for transactions; main_store
  // stays the fallback until then.
  const transactionsFromCollectionRef = useRef(false);
  // Job 10: guards the one-time transactions backfill against concurrent feed events.
  const transactionsBackfillInFlightRef = useRef(false);
  // Job 10: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledTransactionIdsRef = useRef<Set<string>>(new Set());
  // Job 10: the last docs the transactions collection feed delivered —
  // the straggler check compares main_store transactions against this set.
  const lastCollectionTransactionsRef = useRef<FinanceTransaction[]>([]);
  // Job 10: true once the transactions feed has settled — auto-sync waits
  // for this, so sync never starts on half-loaded transactions state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedTransactionsCollectionRef = useRef(false);
  // Job 11 (marks split): same shape as Job 1, one field —
  // once the marks collection feed has delivered docs it is the
  // read source; main_store stays the fallback until then.
  const marksFromCollectionRef = useRef(false);
  // Job 11: guards the one-time marks backfill against concurrent feed events.
  const marksBackfillInFlightRef = useRef(false);
  // Job 11: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledMarkIdsRef = useRef<Set<string>>(new Set());
  // Job 11: the last docs the marks collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionMarksRef = useRef<MarkRecord[]>([]);
  // Job 11: whether the marks feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on it.
  const marksFeedSettledRef = useRef(false);
  // Job 11: true once the marks feed has settled — auto-sync waits
  // for this, so sync never starts on half-loaded marks state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedMarksCollectionRef = useRef(false);
  // Job 12 (students split): same shape as Job 1, one field — once
  // the students collection feed has delivered docs it is the read
  // source; main_store stays the fallback until then.
  const studentsFromCollectionRef = useRef(false);
  // Job 12: guards the one-time students backfill against concurrent feed events.
  const studentsBackfillInFlightRef = useRef(false);
  // Job 12: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledStudentsIdsRef = useRef<Set<string>>(new Set());
  // Job 12: the last docs the students collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionStudentsRef = useRef<Student[]>([]);
  // Job 12: true once the students feed has delivered its first
  // snapshot (docs, empty, or error) — auto-sync waits for this, so
  // sync never starts on half-loaded students state. Login verdict
  // and manual force-push do NOT wait on it.
  const hasLoadedStudentsCollectionRef = useRef(false);
  // Job 15 (teachers + users split): same shape as Job 12, two fields
  // together — once BOTH collections have delivered docs covering
  // every confirmed main_store record they become the read source;
  // main_store stays the fallback until then. Users-cleaning needs
  // the teachers list, so the two feeds take over together.
  const staffFromCollectionRef = useRef(false);
  // Job 15: guards the one-time staff backfill against concurrent feed events.
  const staffBackfillInFlightRef = useRef(false);
  // Job 15: ids already copied into the new collections by a backfill,
  // so repeat snapshots don't rewrite them (field-prefixed — a teacher
  // and a user could share an id).
  const backfilledStaffIdsRef = useRef<Set<string>>(new Set());
  // Job 15: the last docs the staff feeds delivered — the straggler
  // check compares main_store records against these sets.
  const lastCollectionTeachersRef = useRef<AcademicTeacher[]>([]);
  const lastCollectionUsersRef = useRef<AppUser[]>([]);
  // Job 15: true once the staff feeds have delivered their first
  // snapshots (docs, empty, or error) — auto-sync waits for this, so
  // sync never starts on half-loaded staff state. Login verdict and
  // manual force-push do NOT wait on it.
  const hasLoadedStaffCollectionRef = useRef(false);

  // Job 13 (trash split): same shape as Job 1, one field — once the
  // trash collection feed has delivered docs matching the confirmed
  // main_store list exactly it is the read source; main_store stays
  // the fallback until then.
  const trashFromCollectionRef = useRef(false);
  // Job 13: guards the one-time trash backfill against concurrent feed events.
  const trashBackfillInFlightRef = useRef(false);
  // Job 13: ids already copied into the new collection by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledTrashIdsRef = useRef<Set<string>>(new Set());
  // Job 13: the last docs the trash collection feed delivered — the
  // straggler check compares main_store trash entries against this set.
  const lastCollectionTrashRef = useRef<TrashItem[]>([]);
  // Job 13: whether the trash feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on it.
  const trashFeedSettledRef = useRef(false);
  // Job 13: true once the trash feed has settled — auto-sync waits
  // for this, so sync never starts on half-loaded trash state.
  // Login verdict and manual force-push do NOT wait on it.
  const hasLoadedTrashCollectionRef = useRef(false);

  // Job 14 (settings split): once the settings/main doc feed has
  // delivered a profile it is the read source for schoolProfile +
  // markEntryEnabled; main_store stays the fallback until then.
  const settingsFromCollectionRef = useRef(false);
  // Guards the one-time settings backfill against concurrent feed events.
  const settingsBackfillInFlightRef = useRef(false);
  // Job 14: the last settings doc the feed delivered (null when the
  // doc does not exist) — the straggler check compares main_store
  // settings against it.
  const lastCollectionSettingsRef = useRef<any>(null);
  // Job 14: true once the settings feed has delivered its first
  // snapshot (doc, missing, or error) — the auto-sync guard waits on
  // it, so sync never starts on half-loaded settings state. Login
  // verdict and manual force-push do NOT wait on it.
  const hasLoadedSettingsCollectionRef = useRef(false);

  // Job 9 (attendance split): same shape as Job 2, but ONE flag for
  // both fields — student + staff attendance switch TOGETHER. Once
  // either collection feed has delivered a complete list it is the
  // read source for both fields; main_store stays the fallback until
  // then. The read is always a MERGE (never replace), so a teacher's
  // phone-local backlog survives every snapshot.
  const attendanceFromCollectionRef = useRef(false);
  // Job 9: guards the one-time attendance backfills against concurrent feed events.
  const attendanceBackfillInFlightRef = useRef<Record<AttendanceSplitField, boolean>>({ dailyStudentAttendance: false, dailyStaffAttendance: false });
  // Job 9: keys already copied into the new collections by a backfill, so
  // repeat snapshots don't rewrite them.
  const backfilledAttendanceIdsRef = useRef<Record<AttendanceSplitField, Set<string>>>({ dailyStudentAttendance: new Set(), dailyStaffAttendance: new Set() });
  // Job 9: the last docs each attendance collection feed delivered — the
  // straggler check compares main_store records against this set.
  const lastCollectionAttendanceRef = useRef<Record<AttendanceSplitField, any[]>>({ dailyStudentAttendance: [], dailyStaffAttendance: [] });
  // Job 9: whether each attendance feed has delivered its first snapshot
  // (docs, empty, or error) — the auto-sync guard waits on both.
  const attendanceFeedSettledRef = useRef<Record<AttendanceSplitField, boolean>>({ dailyStudentAttendance: false, dailyStaffAttendance: false });
  // Job 9: true once both attendance feeds have settled — auto-sync
  // waits for this, so sync never starts on half-loaded attendance
  // state. Login verdict and manual force-push do NOT wait on it.
  const hasLoadedAttendanceCollectionsRef = useRef(false);
  // Phase 2 (public-data split): which Firestore document currently feeds
  // this session — 'main' (institution/main_store, signed-in) or 'public'
  // (institution/public_portal, anonymous portal visitors).
  const feedKindRef = useRef<'none' | 'main' | 'public'>('none');

  // Phase 1 (sync hardening, 4 Nov 2026) — last CONFIRMED server
  // snapshot, per field. The diff auto-sync compares current state
  // against this ref (never against a wholesale cloud doc), so a stale
  // session can only ever ADD/UPDATE records, never replace a list.
  // Updated (a) by applyRemoteData for every field present in the
  // snapshot, and (b) by every successful confirm/diff write for the
  // fields it wrote. A field never present in a snapshot stays
  // undefined until its first confirmed write.
  const lastConfirmedRef = useRef<Record<string, any>>({});
  // Read reduction (13 Dec 2026): portal rebuild coalescing — a burst
  // of confirmed saves triggers one rebuild, plus at most one rerun.
  const portalRebuildInFlightRef = useRef(false);
  const portalRebuildQueuedRef = useRef(false);
  const portalRebuildTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const marksCacheTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Phase 1 — refs for the fields that previously had no confirm
  // reader (same pattern as studentsRef/transactionsRef above).
  const examsRef = useRef<Exam[]>([]);
  useEffect(() => { examsRef.current = exams; }, [exams]);
  const subjectsRef = useRef<Subject[]>([]);
  useEffect(() => { subjectsRef.current = subjects; }, [subjects]);
  const classesRef = useRef<SchoolClass[]>([]);
  useEffect(() => { classesRef.current = classes; }, [classes]);
  const academicYearsRef = useRef<AcademicYear[]>([]);
  useEffect(() => { academicYearsRef.current = academicYears; }, [academicYears]);
  const sectionsRef = useRef<Section[]>([]);
  useEffect(() => { sectionsRef.current = sections; }, [sections]);
  const schoolProfileRef = useRef<SchoolProfile>(schoolProfile);
  useEffect(() => { schoolProfileRef.current = schoolProfile; }, [schoolProfile]);
  const markEntryEnabledRef = useRef<boolean>(markEntryEnabled);
  useEffect(() => { markEntryEnabledRef.current = markEntryEnabled; }, [markEntryEnabled]);
  const classSubjectAssignmentsRef = useRef<ClassSubjectAssignment[]>([]);
  useEffect(() => { classSubjectAssignmentsRef.current = classSubjectAssignments; }, [classSubjectAssignments]);
  const teacherSubjectAssignmentsRef = useRef<TeacherSubjectAssignment[]>([]);
  useEffect(() => { teacherSubjectAssignmentsRef.current = teacherSubjectAssignments; }, [teacherSubjectAssignments]);
  const classTeacherAssignmentsRef = useRef<ClassTeacherAssignment[]>([]);
  useEffect(() => { classTeacherAssignmentsRef.current = classTeacherAssignments; }, [classTeacherAssignments]);
  const examSubjectAssignmentsRef = useRef<ExamSubjectAssignment[]>([]);
  useEffect(() => { examSubjectAssignmentsRef.current = examSubjectAssignments; }, [examSubjectAssignments]);
  const promotionHistoryRef = useRef<PromotionHistoryRecord[]>([]);
  useEffect(() => { promotionHistoryRef.current = promotionHistory; }, [promotionHistory]);
  const remarksRef = useRef<RemarkRecord[]>([]);
  useEffect(() => { remarksRef.current = remarks; }, [remarks]);
  const classRoutinesRef = useRef<ClassRoutineItem[]>([]);
  useEffect(() => { classRoutinesRef.current = classRoutines; }, [classRoutines]);
  const syllabusItemsRef = useRef<SyllabusItem[]>([]);
  useEffect(() => { syllabusItemsRef.current = syllabusItems; }, [syllabusItems]);
  const calendarEventsRef = useRef<AcademicCalendarEvent[]>([]);
  useEffect(() => { calendarEventsRef.current = calendarEvents; }, [calendarEvents]);

  // Phase 1 — payload-queue mirror for UI (unconfirmed badge + queue
  // widget). localStorage is the source of truth; this state is only
  // a render mirror, refreshed whenever the queue changes.
  const [pendingPayloads, setPendingPayloads] = useState<PendingPayloadItem[]>(() => {
    try { return readPendingPayloads(); } catch { return []; }
  });
  const refreshPendingPayloads = () => {
    try { setPendingPayloads(readPendingPayloads()); } catch {}
  };
  const pendingSyncCount = pendingPayloads.length;
  const isRecordUnconfirmed = (field: string, key: string): boolean => {
    try { return queuedKeysForField(field, pendingPayloads).has(key); } catch { return false; }
  };
  const discardPendingPayload = (id: string) => {
    try {
      const items = readPendingPayloads().filter((i) => i.id !== id);
      localStorage.setItem('ldsdm_pending_cloud_payloads', JSON.stringify(items));
    } catch {}
    refreshPendingPayloads();
  };

  const [isRetryingConfirms, setIsRetryingConfirms] = useState<boolean>(false);
  const [lastRetryError, setLastRetryError] = useState<{ message: string; timestamp: string; field?: string } | null>(() => {
    try {
      const saved = localStorage.getItem('ldsdm_last_retry_error');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Cross-tab synchronization: when another tab updates pending payloads or completes a sync,
  // update pendingPayloads state immediately so unconfirmed badges disappear across all open tabs.
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'ldsdm_pending_cloud_payloads' || e.key === 'ldsdm_pending_cloud_confirms') {
        refreshPendingPayloads();
      }
      if (e.key === 'ldsdm_last_retry_error') {
        try {
          setLastRetryError(e.newValue ? JSON.parse(e.newValue) : null);
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Warn before the tab/PC closes while unconfirmed records exist:
  // a close mid-confirm would otherwise lose a save. Reads
  // localStorage fresh at event time, so no stale closure.
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      let hasPending = false;
      try {
        hasPending = readPendingPayloads().length > 0;
      } catch {
        hasPending = false;
      }
      if (hasPending) {
        e.preventDefault();
        e.returnValue = 'ক্লাউডে না যাওয়া ডাটা আছে — এখন বন্ধ করলে হারাতে পারে।';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Monitor Firebase Auth changes and authoritatively verify Custom Claims (role: "admin") or designated Owner
  useEffect(() => {
    // Safety fail-safe: Ensure the UI never hangs in an infinite loading state
    const authTimeoutTimer = setTimeout(() => {
      setIsAuthReady(true);
    }, 1200);

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      clearTimeout(authTimeoutTimer);

      if (user) {
        setAuthUser(user);
        if (user.email) {
          setAdminEmail(user.email);
        }

        const isOwnerAccount = String(user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
        const realName = user.displayName || (isOwnerAccount ? 'Mehedi Hasan Sagor' : (user.email?.split('@')[0] || 'User'));
        const realNameBn = user.displayName || (isOwnerAccount ? 'মেহেদী হাসান সাগর' : (user.email?.split('@')[0] || 'ব্যবহারকারী'));

        // Fast-path for owner account without waiting on network
        if (isOwnerAccount) {
          setIsAdmin(true);
          setAuthRole('admin');
          setModeState('admin');
        }

        // Synchronize authenticated user profile into app users list (replaces demo names)
        setUsers(prevUsers => {
          const userEmail = String(user.email || '').toLowerCase();
          const existingIdx = prevUsers.findIndex(u => 
            (u.email && u.email.toLowerCase() === userEmail) || u.id === user.uid || (isOwnerAccount && (u.role === 'super_admin' || u.id === 'user_admin_01'))
          );
          let updatedList: AppUser[];
          if (existingIdx >= 0) {
            updatedList = [...prevUsers];
            updatedList[existingIdx] = {
              ...updatedList[existingIdx],
              id: user.uid,
              name: realName,
              nameBn: realNameBn,
              email: user.email || updatedList[existingIdx].email,
              role: isOwnerAccount ? 'super_admin' : updatedList[existingIdx].role,
              designation: isOwnerAccount ? 'প্রতিষ্ঠাতা ও সুপার অ্যাডমিন' : (updatedList[existingIdx].designation || 'সদস্য'),
              status: 'active'
            };
          } else if (isOwnerAccount) {
            const newUser: AppUser = {
              id: user.uid,
              name: realName,
              nameBn: realNameBn,
              email: user.email || undefined,
              role: 'super_admin',
              designation: 'প্রতিষ্ঠাতা ও সুপার অ্যাডমিন',
              status: 'active',
              createdAt: new Date().toISOString()
            };
            updatedList = [newUser, ...prevUsers];
          } else {
            // SAFEGUARD (b): never mint a local teacher/active entry
            // for an unmatched non-owner Firebase user. A Google
            // sign-up's role lives ONLY in its pending member doc —
            // the pending gate blocks entry until approval, and
            // approval writes the real account record. Minting here
            // used to leak a users-only teacher card into the staff
            // directory before approval (and, once auto-synced, back
            // into the cloud users array). Existing/approved users
            // are untouched: they match the branch above.
            updatedList = prevUsers;
          }
          try {
            localStorage.setItem('madrasha_app_users', JSON.stringify(updatedList));
          } catch (e) {}
          return updatedList;
        });

        try {
          // Wrap token result with a 1500ms timeout to prevent network hang on slow mobile connections
          const fetchClaimsPromise = user.getIdTokenResult(false).catch(() => user.getIdTokenResult());
          const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
          
          const tokenResult = await Promise.race([fetchClaimsPromise, timeoutPromise]);
          const claims = tokenResult?.claims || {};
          const role = typeof claims.role === 'string' ? claims.role : (isOwnerAccount ? 'admin' : null);
          const hasAdminAccess = role === 'admin' || isOwnerAccount;

          setAuthClaims(claims);
          setAuthRole(role);
          setIsAdmin(hasAdminAccess);
          setModeState(hasAdminAccess ? 'admin' : 'viewer');

          // Ensure RBAC role document is written for owner in Firestore asynchronously
          if (hasAdminAccess) {
            const adminDocRef = doc(db, 'admins', user.uid);
            setDoc(adminDocRef, {
              uid: user.uid,
              email: user.email,
              role: 'admin',
              lastActiveAt: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }
        } catch (err) {
          console.warn('Could not read user auth claims:', err);
          if (!isOwnerAccount) {
            setAuthClaims(null);
            setAuthRole(null);
            setIsAdmin(false);
            setModeState('viewer');
          }
        } finally {
          setIsAuthReady(true);
        }
      } else {
        const savedSession = localStorage.getItem('madrasha_active_auth_session');
        if (savedSession) {
          try {
            const parsed = JSON.parse(savedSession);
            if (parsed && parsed.uid) {
              // Local portal session only (guardian or teacher portal)
              // CRITICAL SECURITY RULE: A local session must NEVER grant remote Admin privileges or set authUser.
              setCurrentMember(parsed);
              if (parsed.uid) {
                setActiveAppUserId(parsed.uid);
              }
            }
          } catch (e) {}
        }
        setAuthUser(null);
        setAdminEmail('');
        setAuthClaims(null);
        setAuthRole(null);
        setIsAdmin(false);
        setModeState('viewer');
        setIsAuthReady(true);
      }
    });

    return () => {
      clearTimeout(authTimeoutTimer);
      unsubscribeAuth();
    };
  }, []);

  // Multi-Institution RBAC: Load Custom Roles and Member record
  useEffect(() => {
    if (authUser) {
      refreshInstitutionRoles();
      getInstitutionMember('inst_madrasah_primary', authUser.uid)
        .then(member => {
          if (member) {
            setCurrentMember(member);
          }
        })
        .catch(err => console.warn('[RBAC] Member fetch notice:', err));
    } else {
      setInstitutionRoles([]);
      setCurrentMember(null);
    }
  }, [authUser]);

  // The signed-in user's CustomRole document(s) are no longer resolved
  // here — `currentRole` is now DERIVED next to `currentUser` above
  // (account role first, member roleId as fallback), because the old
  // effect collected BOTH ids into a set and returned whichever role
  // document happened to sit first in the roles array — a stale
  // 'role_teacher' member document could shadow the account's real
  // role. History: until Phase 2 `currentRole` was never assigned at
  // all (stayed null), which silently disabled the whole CustomRole
  // layer; Phase 6 flipped hasPermission precedence (CustomRole layer
  // first, hardcoded branches as fallback — outcomes unchanged, see
  // scripts/test-rbac-equivalence.ts).

  // Job 1 one-time backfill: copy main_store notices into the new
  // collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // notice deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillNoticesOnce = async (source?: NoticeItem[]) => {
    if (noticesBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['notices'] || [];
    const pending = (list || []).filter((n) => n && n.id && !backfilledNoticeIdsRef.current.has(String(n.id)));
    if (pending.length === 0) return;
    noticesBackfillInFlightRef.current = true;
    try {
      await migrateNoticesToCollection(pending);
      pending.forEach((n) => backfilledNoticeIdsRef.current.add(String(n.id)));
    } catch (err: any) {
      console.warn('Notices backfill notice:', err?.message || err);
    } finally {
      noticesBackfillInFlightRef.current = false;
    }
  };

  // Job 2 one-time backfill: copy main_store schedule records into
  // their new collections. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillScheduleOnce = async (field: ScheduleSplitField, source?: any[]) => {
    if (scheduleBackfillInFlightRef.current[field]) return;
    const list = source || lastConfirmedRef.current[field] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledScheduleIdsRef.current[field].has(String(r.id)));
    if (pending.length === 0) return;
    scheduleBackfillInFlightRef.current[field] = true;
    try {
      await migrateFieldToCollection(field, pending);
      pending.forEach((r) => backfilledScheduleIdsRef.current[field].add(String(r.id)));
    } catch (err: any) {
      console.warn('Schedule backfill notice:', err?.message || err);
    } finally {
      scheduleBackfillInFlightRef.current[field] = false;
    }
  };

  // Job 6 one-time backfill: copy main_store remarks into their new
  // collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by studentId__examId
  // (the backfilled-keys set skips already-copied records), so repeat
  // runs write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillRemarksOnce = async (source?: RemarkRecord[]) => {
    if (remarksBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['remarks'] || [];
    const keyFn = fieldKeyFn('remarks');
    const pending = (list || []).filter((r) => r && keyFn(r as any) && !backfilledRemarkKeysRef.current.has(keyFn(r as any)));
    if (pending.length === 0) return;
    remarksBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('remarks', pending);
      pending.forEach((r) => backfilledRemarkKeysRef.current.add(keyFn(r as any)));
    } catch (err: any) {
      console.warn('Remarks backfill notice:', err?.message || err);
    } finally {
      remarksBackfillInFlightRef.current = false;
    }
  };

  // Job 7 one-time backfill: copy main_store promotion records into
  // their new collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillPromotionHistoryOnce = async (source?: PromotionHistoryRecord[]) => {
    if (promotionHistoryBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['promotionHistory'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledPromotionHistoryIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    promotionHistoryBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('promotionHistory', pending);
      pending.forEach((r) => backfilledPromotionHistoryIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Promotion backfill notice:', err?.message || err);
    } finally {
      promotionHistoryBackfillInFlightRef.current = false;
    }
  };

  // Job 8 one-time backfill: copy main_store staffLeaves into the new
  // collection. Source is the CONFIRMED main_store list
  // Job 10 one-time backfill: copy main_store transactions into the
  // new collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillLeavesOnce = async (source?: StaffLeaveRecord[]) => {
    if (leavesBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['staffLeaves'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledLeaveIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    leavesBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('staffLeaves', pending);
      pending.forEach((r) => backfilledLeaveIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Leaves backfill notice:', err?.message || err);
    } finally {
      leavesBackfillInFlightRef.current = false;
    }
  };

  // Job 10 one-time backfill: copy main_store transactions into the
  // new collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillTransactionsOnce = async (source?: FinanceTransaction[]) => {
    if (transactionsBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['transactions'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledTransactionIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    transactionsBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('transactions', pending);
      pending.forEach((r) => backfilledTransactionIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Transactions backfill notice:', err?.message || err);
    } finally {
      transactionsBackfillInFlightRef.current = false;
    }
  };

  // Job 12 one-time backfill: copy main_store students into the new
  // collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // student deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct. Records are
  // copied as-is (demo records included — applyRemoteData filters
  // them on read); no student data is cleaned, repaired or invented
  // here (roll / duplicates are priority #12, a separate job).
  const backfillStudentsOnce = async (source?: Student[]) => {
    if (studentsBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['students'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledStudentsIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    studentsBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('students', pending);
      pending.forEach((r) => backfilledStudentsIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Students backfill notice:', err?.message || err);
    } finally {
      studentsBackfillInFlightRef.current = false;
    }
  };

  // Job 15 one-time backfill: copy confirmed main_store teachers +
  // users into their new collections. Source is the CONFIRMED
  // main_store list (lastConfirmedRef) — never local state, which may
  // still hold an entry deleted on another device. Passwords are
  // stripped before copying (main_store staff records are
  // password-free since step 1; the strip is belt-and-braces).
  // Idempotent by id, so repeat runs write the same docs; a failure
  // only logs — the next snapshot retries, and dual-write keeps
  // main_store correct.
  const backfillStaffOnce = async (source?: { teachers?: AcademicTeacher[]; users?: AppUser[] }) => {
    if (staffBackfillInFlightRef.current) return;
    const teachersList = source?.teachers || lastConfirmedRef.current['teachers'] || [];
    const usersList = source?.users || lastConfirmedRef.current['users'] || [];
    const pendingTeachers = (teachersList || []).filter((r) => r && r.id && !backfilledStaffIdsRef.current.has(`teachers:${String(r.id)}`));
    const pendingUsers = (usersList || []).filter((r) => r && r.id && !backfilledStaffIdsRef.current.has(`users:${String(r.id)}`));
    if (pendingTeachers.length === 0 && pendingUsers.length === 0) return;
    staffBackfillInFlightRef.current = true;
    try {
      if (pendingTeachers.length > 0) {
        await migrateFieldToCollection('teachers', pendingTeachers.map(stripStaffPassword));
        pendingTeachers.forEach((r) => backfilledStaffIdsRef.current.add(`teachers:${String(r.id)}`));
      }
      if (pendingUsers.length > 0) {
        await migrateFieldToCollection('users', pendingUsers.map(stripStaffPassword));
        pendingUsers.forEach((r) => backfilledStaffIdsRef.current.add(`users:${String(r.id)}`));
      }
    } catch (err: any) {
      console.warn('Staff backfill notice:', err?.message || err);
    } finally {
      staffBackfillInFlightRef.current = false;
    }
  };

  // Job 13 one-time backfill: copy main_store trash entries into
  // their new collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold an
  // entry deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied entries), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillTrashOnce = async (source?: TrashItem[]) => {
    if (trashBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['trashBin'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledTrashIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    trashBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('trashBin', pending);
      pending.forEach((r) => backfilledTrashIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Trash backfill notice:', err?.message || err);
    } finally {
      trashBackfillInFlightRef.current = false;
    }
  };

  // Job 14 one-time backfill: copy the confirmed main_store
  // schoolProfile / markEntryEnabled into settings/main. Source is the
  // CONFIRMED main_store state (lastConfirmedRef) — never local state,
  // which may still hold a value deleted on another device.
  // Idempotent (setDoc merge on the one doc), so repeat runs write the
  // same values; a failure only logs — the next snapshot retries, and
  // dual-write keeps main_store correct. Only fields MISSING from the
  // settings doc are copied: after takeover the settings doc is the
  // source, and a stale main_store value must never clobber it (a
  // stale pre-split tab's profile/switch edit stays visible in
  // main_store until a new-code device re-saves). Anonymous public
  // sessions never backfill (they cannot write the settings doc).
  const backfillSettingsOnce = async (patch?: { schoolProfile?: any; markEntryEnabled?: boolean }) => {
    if (feedKindRef.current !== 'main') return;
    if (settingsBackfillInFlightRef.current) return;
    const col = lastCollectionSettingsRef.current || {};
    const computed = patch || {
      ...(lastConfirmedRef.current['schoolProfile'] && typeof lastConfirmedRef.current['schoolProfile'] === 'object' && !col.schoolProfile ? { schoolProfile: lastConfirmedRef.current['schoolProfile'] } : {}),
      ...(typeof lastConfirmedRef.current['markEntryEnabled'] === 'boolean' && typeof col.markEntryEnabled !== 'boolean' ? { markEntryEnabled: lastConfirmedRef.current['markEntryEnabled'] } : {}),
    };
    if (!computed.schoolProfile && typeof computed.markEntryEnabled !== 'boolean') return;
    settingsBackfillInFlightRef.current = true;
    try {
      await migrateSettingsToCollection(computed.schoolProfile, computed.markEntryEnabled);
    } catch (err: any) {
      console.warn('Settings backfill notice:', err?.message || err);
    } finally {
      settingsBackfillInFlightRef.current = false;
    }
  };
  // Job 2: one schedule field from a remote snapshot. A collection
  // feed's own snapshots always apply (its handler decides when an
  // empty snapshot is real — see startScheduleFeeds); main_store
  // applies only while that field's collection feed has not taken
  // over. After takeover, a main_store list only rescues stragglers
  // (written by a stale pre-split tab, which only writes main_store)
  // into the collection — the feed then delivers them.
  const applyScheduleFieldFromRemote = (field: ScheduleSplitField, records: any[], opts: { fromScheduleCollection?: ScheduleSplitField } | undefined, snapshotApplied: Record<string, any>) => {
    if (opts?.fromScheduleCollection === field || !scheduleFromCollectionRef.current[field]) {
      if (field === 'classRoutines') {
        setClassRoutines(records);
        academicScheduleService.replaceRoutines(records);
      } else if (field === 'syllabusItems') {
        setSyllabusItems(records);
        academicScheduleService.replaceSyllabusItems(records);
      } else {
        setCalendarEvents(records);
        academicScheduleService.replaceCalendarEvents(records);
      }
      lastConfirmedRef.current[field] = records;
      snapshotApplied[field] = records;
      // Job 2: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded).
      if (!opts?.fromScheduleCollection) void backfillScheduleOnce(field);
    } else {
      const colIds = new Set((lastCollectionScheduleRef.current[field] || []).map((r) => String(r.id)));
      const stragglers = (records || []).filter((r) => !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillScheduleOnce(field, stragglers);
    }
  };

  // Job 3 one-time backfill: copy main_store class/section/year
  // records into their new collections. Source is the CONFIRMED
  // main_store list (lastConfirmedRef) — never local state, which may
  // still hold a record deleted on another device. Idempotent by id
  // (the backfilled-ids set skips already-copied records), so repeat
  // runs write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillClassesOnce = async (field: ClassesSplitField, source?: any[]) => {
    if (classesBackfillInFlightRef.current[field]) return;
    const list = source || lastConfirmedRef.current[field] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledClassesIdsRef.current[field].has(String(r.id)));
    if (pending.length === 0) return;
    classesBackfillInFlightRef.current[field] = true;
    try {
      await migrateFieldToCollection(field, pending);
      pending.forEach((r) => backfilledClassesIdsRef.current[field].add(String(r.id)));
    } catch (err: any) {
      console.warn('Classes backfill notice:', err?.message || err);
    } finally {
      classesBackfillInFlightRef.current[field] = false;
    }
  };

  // Job 3: the three reference lists switch TOGETHER — a class name
  // must never come from the new collection in one place and from
  // main_store in another. Take over only once main_store has loaded
  // (no vacuous takeover on an unloaded list), all three feeds have
  // settled, and every confirmed main_store record is present in its
  // collection. Returns true when the switch happened (or already had).
  const tryClassesTakeover = (): boolean => {
    if (classesFromCollectionRef.current) return true;
    // Job 16: no main_store gate anymore — the settled + id-coverage
    // checks below are the gate (lastConfirmedRef is fed by the
    // collection snapshots now).
    if (!classesFeedSettledRef.current.classes || !classesFeedSettledRef.current.sections || !classesFeedSettledRef.current.academicYears) return false;
    for (const field of (['classes', 'sections', 'academicYears'] as ClassesSplitField[])) {
      const knownIds = new Set(((lastConfirmedRef.current[field] || []) as any[]).map((r) => String(r.id)));
      const colIds = new Set((lastCollectionClassesRef.current[field] || []).map((d) => String(d.id)));
      if (![...knownIds].every((id) => colIds.has(id))) return false;
    }
    classesFromCollectionRef.current = true;
    applyRemoteData({
      classes: lastCollectionClassesRef.current.classes,
      academicYears: lastCollectionClassesRef.current.academicYears,
      sections: lastCollectionClassesRef.current.sections,
    }, { fromClassesCollection: true });
    return true;
  };

  // Job 3: one classes field from a remote snapshot. A collection
  // feed's own snapshots always apply (its handler decides when an
  // empty snapshot is real — see startClassesFeeds); main_store
  // applies only while the joint flag is still off. After takeover, a
  // main_store list only rescues stragglers (written by a stale
  // pre-split tab, which only writes main_store) into the collection
  // — the feed then delivers them.
  const applyClassesFieldFromRemote = (field: ClassesSplitField, records: any[], opts: { fromClassesCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    if (opts?.fromClassesCollection || !classesFromCollectionRef.current) {
      if (field === 'classes') {
        setClasses(sortClassesByOrder(records));
      } else if (field === 'academicYears') {
        setAcademicYears(records);
      } else {
        setSections(records);
      }
      lastConfirmedRef.current[field] = records;
      snapshotApplied[field] = records;
      try { localStorage.setItem(field, JSON.stringify(records)); } catch {}
      // Job 3: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded), then
      // re-check the joint takeover (the feeds may already hold
      // every record).
      if (!opts?.fromClassesCollection) {
        void backfillClassesOnce(field);
        tryClassesTakeover();
      }
    } else {
      const colIds = new Set((lastCollectionClassesRef.current[field] || []).map((r) => String(r.id)));
      const stragglers = (records || []).filter((r) => !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillClassesOnce(field, stragglers);
    }
  };

  // Job 4 one-time backfill: copy main_store academic records into
  // their new collections. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillAcademicOnce = async (field: AcademicSplitField, source?: any[]) => {
    if (academicBackfillInFlightRef.current[field]) return;
    const list = source || lastConfirmedRef.current[field] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledAcademicIdsRef.current[field].has(String(r.id)));
    if (pending.length === 0) return;
    academicBackfillInFlightRef.current[field] = true;
    try {
      await migrateFieldToCollection(field, pending);
      pending.forEach((r) => backfilledAcademicIdsRef.current[field].add(String(r.id)));
    } catch (err: any) {
      console.warn('Academic backfill notice:', err?.message || err);
    } finally {
      academicBackfillInFlightRef.current[field] = false;
    }
  };

  // Job 4: the six academic lists switch TOGETHER — a subject or exam
  // must never come from the new collection in one place and from
  // main_store in another. Take over only once main_store has loaded
  // (no vacuous takeover on an unloaded list), all six feeds have
  // settled, and every confirmed main_store record is present in its
  // collection. For subjects + exams (tripwire fields) the counts
  // match via lastConfirmedRef lengths: the collection must hold
  // every confirmed id, so a partial collection can never hide a
  // record the tripwire still protects. Returns true when the switch
  // happened (or already had).
  const tryAcademicTakeover = (): boolean => {
    if (academicFromCollectionRef.current) return true;
    // Job 16: no main_store gate anymore — the settled + id-coverage
    // checks below are the gate (lastConfirmedRef is fed by the
    // collection snapshots now).
    if (!academicFeedSettledRef.current.subjects || !academicFeedSettledRef.current.exams || !academicFeedSettledRef.current.examSubjectAssignments || !academicFeedSettledRef.current.classSubjectAssignments || !academicFeedSettledRef.current.teacherSubjectAssignments || !academicFeedSettledRef.current.classTeacherAssignments) return false;
    for (const field of (['subjects', 'exams', 'examSubjectAssignments', 'classSubjectAssignments', 'teacherSubjectAssignments', 'classTeacherAssignments'] as AcademicSplitField[])) {
      const knownIds = new Set(((lastConfirmedRef.current[field] || []) as any[]).map((r) => String(r.id)));
      const colIds = new Set((lastCollectionAcademicRef.current[field] || []).map((d) => String(d.id)));
      if (![...knownIds].every((id) => colIds.has(id))) return false;
    }
    academicFromCollectionRef.current = true;
    applyRemoteData({
      subjects: lastCollectionAcademicRef.current.subjects,
      exams: lastCollectionAcademicRef.current.exams,
      examSubjectAssignments: lastCollectionAcademicRef.current.examSubjectAssignments,
      classSubjectAssignments: lastCollectionAcademicRef.current.classSubjectAssignments,
      teacherSubjectAssignments: lastCollectionAcademicRef.current.teacherSubjectAssignments,
      classTeacherAssignments: lastCollectionAcademicRef.current.classTeacherAssignments,
    }, { fromAcademicCollection: true });
    return true;
  };

  // Job 4: one academic field from a remote snapshot. A collection
  // feed's own snapshots always apply (its handler decides when an
  // empty snapshot is real — see startAcademicFeeds); main_store
  // applies only while the joint flag is still off. After takeover, a
  // main_store list only rescues stragglers (written by a stale
  // pre-split tab, which only writes main_store) into the collection
  // — the feed then delivers them. Subjects keep their demo-sub-
  // filter on BOTH sources: the backfill copies demo records as-is
  // (plan §5 step 2), and applyRemoteData has always dropped them.
  const ACADEMIC_LOCAL_KEYS: Record<AcademicSplitField, string> = {
    subjects: 'subjects',
    exams: 'exams',
    examSubjectAssignments: 'madrasha_exam_subject_assignments',
    classSubjectAssignments: 'madrasha_class_subject_assignments',
    teacherSubjectAssignments: 'madrasha_teacher_subject_assignments',
    classTeacherAssignments: 'madrasha_class_teacher_assignments',
  };
  const applyAcademicFieldFromRemote = (field: AcademicSplitField, records: any[], opts: { fromAcademicCollection?: boolean } | undefined, snapshotApplied: Record<string, any>, trashedIds: Set<string>) => {
    // 13 Dec 2026 (Sagor: Class 9 science subjects deleted, then back):
    // the principal cannot deleteDoc the split doc (Rules: super admin
    // only), so a deleted subject's doc survives behind the trash
    // filter — but this apply never had that filter, unlike
    // students/teachers. Filter every academic field by trashedIds.
    const cleanRecords = (records || [])
      .filter((r) => r && !trashedIds.has(String(r.id)))
      .filter((r) => field !== 'subjects' || !r.id?.startsWith('demo-sub-'));
    if (opts?.fromAcademicCollection || !academicFromCollectionRef.current) {
      if (field === 'subjects') {
        setSubjects(cleanRecords);
      } else if (field === 'exams') {
        setExams(cleanRecords);
      } else if (field === 'examSubjectAssignments') {
        setExamSubjectAssignments(cleanRecords);
      } else if (field === 'classSubjectAssignments') {
        setClassSubjectAssignments(cleanRecords);
      } else if (field === 'teacherSubjectAssignments') {
        setTeacherSubjectAssignments(cleanRecords);
      } else {
        setClassTeacherAssignments(cleanRecords);
      }
      lastConfirmedRef.current[field] = cleanRecords;
      snapshotApplied[field] = cleanRecords;
      try { localStorage.setItem(ACADEMIC_LOCAL_KEYS[field], JSON.stringify(cleanRecords)); } catch {}
      // Job 4: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded), then
      // re-check the joint takeover (the feeds may already hold
      // every record).
      if (!opts?.fromAcademicCollection) {
        void backfillAcademicOnce(field);
        tryAcademicTakeover();
      }
    } else {
      const colIds = new Set((lastCollectionAcademicRef.current[field] || []).map((r) => String(r.id)));
      const stragglers = (cleanRecords || []).filter((r) => !trashedIds.has(String(r.id)) && !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillAcademicOnce(field, stragglers);
    }
  };

  // Job 5 one-time backfill: copy main_store fee records into their
  // new collections. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by key (the
  // backfilled-keys set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillFeesOnce = async (field: FeesSplitField, source?: any[]) => {
    if (feesBackfillInFlightRef.current[field]) return;
    const list = source || lastConfirmedRef.current[field] || [];
    const keyFn = fieldKeyFn(field);
    const pending = (list || []).filter((r) => r && keyFn(r) && !backfilledFeesIdsRef.current[field].has(String(keyFn(r))));
    if (pending.length === 0) return;
    feesBackfillInFlightRef.current[field] = true;
    try {
      await migrateFieldToCollection(field, pending);
      pending.forEach((r) => backfilledFeesIdsRef.current[field].add(String(keyFn(r))));
    } catch (err: any) {
      console.warn('Fees backfill notice:', err?.message || err);
    } finally {
      feesBackfillInFlightRef.current[field] = false;
    }
  };

  // Job 5: the two fee lists switch TOGETHER — a fee type must never
  // come from the new collection while its structure still comes from
  // main_store. Take over only once main_store has loaded (no vacuous
  // takeover on an unloaded list), both feeds have settled, and every
  // confirmed main_store record is present in its collection (by field
  // key: id for feeTypes, classLevel for feeStructures). Returns true
  // when the switch happened (or already had).
  const tryFeesTakeover = (): boolean => {
    if (feesFromCollectionRef.current) return true;
    // Job 16: no main_store gate anymore — the settled + id-coverage
    // checks below are the gate (lastConfirmedRef is fed by the
    // collection snapshots now).
    if (!feesFeedSettledRef.current.feeTypes || !feesFeedSettledRef.current.feeStructures) return false;
    for (const field of (['feeTypes', 'feeStructures'] as FeesSplitField[])) {
      const keyFn = fieldKeyFn(field);
      const knownKeys = new Set(((lastConfirmedRef.current[field] || []) as any[]).map((r) => String(keyFn(r))));
      const colKeys = new Set((lastCollectionFeesRef.current[field] || []).map((d) => String(keyFn(d))));
      if (![...knownKeys].every((key) => colKeys.has(key))) return false;
    }
    feesFromCollectionRef.current = true;
    applyRemoteData({
      feeTypes: lastCollectionFeesRef.current.feeTypes,
      feeStructures: lastCollectionFeesRef.current.feeStructures,
    }, { fromFeesCollection: true });
    return true;
  };

  // Job 5: one fees field from a remote snapshot. A collection feed's
  // own snapshots always apply (its handler decides when an empty
  // snapshot is real — see startFeesFeeds); main_store applies only
  // while the joint flag is still off. After takeover, a main_store
  // list only rescues stragglers (written by a stale pre-split tab,
  // which only writes main_store) into the collection — the feed then
  // delivers them. feeTypes hydrates ONLY when the list is non-empty
  // (same rule as before) — an empty list never wipes the seeded
  // DEFAULT_FEE_TYPES, from either source.
  const applyFeesFieldFromRemote = (field: FeesSplitField, records: any[], opts: { fromFeesCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    if (field === 'feeTypes' && records.length === 0) return;
    if (opts?.fromFeesCollection || !feesFromCollectionRef.current) {
      if (field === 'feeTypes') {
        setFeeTypes(records);
      } else {
        setFeeStructures(records);
      }
      lastConfirmedRef.current[field] = records;
      snapshotApplied[field] = records;
      try { localStorage.setItem(field === 'feeTypes' ? 'madrasha_fee_types' : 'madrasha_fee_structures', JSON.stringify(records)); } catch {}
      // Job 5: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded), then
      // re-check the joint takeover (the feeds may already hold
      // every record).
      if (!opts?.fromFeesCollection) {
        void backfillFeesOnce(field);
        tryFeesTakeover();
      }
    } else {
      const keyFn = fieldKeyFn(field);
      const colKeys = new Set((lastCollectionFeesRef.current[field] || []).map((r) => String(keyFn(r))));
      const stragglers = (records || []).filter((r) => !colKeys.has(String(keyFn(r))));
      if (stragglers.length > 0) void backfillFeesOnce(field, stragglers);
    }
  };

  // Job 8: staffLeaves from a remote snapshot. A collection feed's
  // own snapshots always apply (its handler decides when an empty
  // snapshot is real — see startLeavesFeed); main_store applies only
  // while the leaves collection feed has not taken over. After
  // takeover, a main_store list only rescues stragglers (written by a
  // stale pre-split tab, which only writes main_store) into the
  // collection — the feed then delivers them. Records apply as-is:
  // leave rules never change here (PENDING applications, APPROVED
  // grants, REJECTED stays in the list).
  const applyLeavesFieldFromRemote = (records: StaffLeaveRecord[], opts: { fromStaffLeavesCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    if (opts?.fromStaffLeavesCollection || !leavesFromCollectionRef.current) {
      setStaffLeaves(records);
      lastConfirmedRef.current['staffLeaves'] = records;
      snapshotApplied['staffLeaves'] = records;
      try { localStorage.setItem('madrasah_staff_leaves', JSON.stringify(records)); } catch {}
      // Job 8: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded).
      if (!opts?.fromStaffLeavesCollection) void backfillLeavesOnce();
    } else {
      const colIds = new Set((lastCollectionLeavesRef.current || []).map((r) => String(r.id)));
      const stragglers = (records || []).filter((r) => !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillLeavesOnce(stragglers);
    }
  };

  // Job 10: transactions from a remote snapshot. A collection feed's
  // own snapshots always apply (its handler decides when an empty
  // snapshot is real — see startTransactionsFeed); main_store applies
  // only while the transactions collection feed has not taken over.
  // After takeover, a main_store list only rescues stragglers (written
  // by a stale pre-split tab, which only writes main_store) into the
  // collection — the feed then delivers them. Demo tx-init- records
  // are filtered here exactly as before; the exam-fee linkage (examId)
  // is applied as-is — the transaction carrying it stays the single
  // source of truth that the exam fee is paid.
  const applyTransactionsFieldFromRemote = (records: FinanceTransaction[], opts: { fromTransactionsCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    const cleanTransactions = (records || []).filter((t) => !t.id?.startsWith('tx-init-'));
    if (opts?.fromTransactionsCollection || !transactionsFromCollectionRef.current) {
      setTransactions(cleanTransactions);
      lastConfirmedRef.current['transactions'] = cleanTransactions;
      snapshotApplied['transactions'] = cleanTransactions;
      try { localStorage.setItem('madrasha_transactions', JSON.stringify(cleanTransactions)); } catch {}
      // Job 10: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded). Raw records,
      // demo tx-init- included: the plan's backfill copies as-is and
      // the read filter drops them, so the raw count check (main_store
      // length = collection docs) holds.
      if (!opts?.fromTransactionsCollection) void backfillTransactionsOnce(records);
    } else {
      const colIds = new Set((lastCollectionTransactionsRef.current || []).map((r) => String(r.id)));
      const stragglers = (cleanTransactions || []).filter((r) => !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillTransactionsOnce(stragglers);
    }
  };

  // Job 11 one-time backfill: copy main_store marks into their new
  // collection. Source is the CONFIRMED main_store list
  // (lastConfirmedRef) — never local state, which may still hold a
  // record deleted on another device. Idempotent by id (the
  // backfilled-ids set skips already-copied records), so repeat runs
  // write the same docs; a failure only logs — the next snapshot
  // retries, and dual-write keeps main_store correct.
  const backfillMarksOnce = async (source?: MarkRecord[]) => {
    if (marksBackfillInFlightRef.current) return;
    const list = source || lastConfirmedRef.current['marks'] || [];
    const pending = (list || []).filter((r) => r && r.id && !backfilledMarkIdsRef.current.has(String(r.id)));
    if (pending.length === 0) return;
    marksBackfillInFlightRef.current = true;
    try {
      await migrateFieldToCollection('marks', pending);
      pending.forEach((r) => backfilledMarkIdsRef.current.add(String(r.id)));
    } catch (err: any) {
      console.warn('Marks backfill notice:', err?.message || err);
    } finally {
      marksBackfillInFlightRef.current = false;
    }
  };

  // Job 11: marks from a remote snapshot. A collection feed's own
  // snapshots always apply (its handler decides when an empty
  // snapshot is real — see startMarksFeed); main_store applies only
  // while the marks collection feed has not taken over. After
  // takeover, a main_store list only rescues stragglers (written by
  // a stale pre-split tab, which only writes main_store) into the
  // collection — the feed then delivers them. Demo-mark- records are
  // filtered here exactly as before.
  const applyMarksFieldFromRemote = (records: MarkRecord[], opts: { fromMarksCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    const cleanMarks = (records || []).filter((m) => !m.id?.startsWith('demo-mark-'));
    if (opts?.fromMarksCollection || !marksFromCollectionRef.current) {
      // Cleared tombstones stay in the baseline (delta truth) but
      // never in state — results/entry count them as not-entered.
      setMarks(visibleMarks(cleanMarks));
      lastConfirmedRef.current['marks'] = cleanMarks;
      snapshotApplied['marks'] = cleanMarks;
      // Job 11: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded).
      if (!opts?.fromMarksCollection) void backfillMarksOnce();
    } else {
      const colIds = new Set((lastCollectionMarksRef.current || []).map((r) => String(r.id)));
      const stragglers = cleanMarks.filter((r) => !colIds.has(String(r.id)));
      if (stragglers.length > 0) void backfillMarksOnce(stragglers);
    }
  };

  // Job 9 one-time backfill: copy main_store attendance records into
  // their new collections. Source is the CONFIRMED list
  // (lastConfirmedRef) — for attendance that list is the MERGED list
  // (see applyRemoteData), so it may include a teacher's phone-local
  // records not yet synced to cloud. Copying them into the collection
  // is safe — the read is a merge, never a replace — and it is the
  // same upload the next sync would do. Idempotent by
  // attendanceRecordKey (the backfilled-ids set skips already-copied
  // records), so repeat runs write the same docs; a failure only
  // logs — the next snapshot retries, and dual-write keeps main_store
  // correct.
  // Attendance cleanup (28 Nov 2026, Backup Hub cleanup action):
  // when the settings doc carries attendanceClearedAt (written by
  // the cleanup action, only after a verified delete), this device
  // clears its own local attendance mirrors — STUDENT and STAFF —
  // ONCE. Two protections for his real attendance: the clear is
  // TIMESTAMP-SCOPED (only records dated on/before the marker's
  // date — new daily attendance dated after the marker is never
  // touched) and ONCE-PER-DEVICE (the self-clear flag below — a
  // device that already applied this marker never runs it again).
  // Records recorded after the marker are kept (fresh attendance
  // taken after the cleanup). Idempotent: the applied marker is
  // stored in localStorage, so a later snapshot with the same
  // marker is a no-op and a newer marker (a later cleanup) applies
  // again.
  const applyAttendanceClearMarker = (markerTs: number): { cleared: number; kept: number } => {
    if (!Number.isFinite(markerTs) || markerTs <= 0) return { cleared: 0, kept: 0 };
    if (getAppliedAttendanceClearMarker() >= markerTs) return { cleared: 0, kept: 0 };
    const { student, staff } = clearLocalAttendanceBefore(markerTs);
    // FIX (28 Nov 2026): the once-per-device flag is recorded HERE —
    // the self-clear path, which only runs after seeing a VERIFIED
    // cloud marker. clearLocalAttendanceBefore no longer sets it:
    // the cleanup run calls it BEFORE the cloud delete, and setting
    // the flag there hid the retry button after a failed run.
    setAppliedAttendanceClearMarker(markerTs);
    const keptStudents = dailyAttendanceService.getAllStudentRecords();
    const keptStaff = dailyAttendanceService.getAllStaffRecords();
    setDailyStudentAttendance(keptStudents);
    setDailyStaffAttendance(keptStaff);
    lastConfirmedRef.current['dailyStudentAttendance'] = keptStudents;
    lastConfirmedRef.current['dailyStaffAttendance'] = keptStaff;
    return { cleared: student.cleared + staff.cleared, kept: student.kept + staff.kept };
  };

  const backfillAttendanceOnce = async (field: AttendanceSplitField, source?: any[]) => {
    if (attendanceBackfillInFlightRef.current[field]) return;
    const computePending = (list: any[]) => (list || []).filter((r) => r && attendanceRecordKey(r) && !backfilledAttendanceIdsRef.current[field].has(attendanceRecordKey(r)));
    let pending = computePending(source || lastConfirmedRef.current[field] || []);
    if (pending.length === 0) return;
    // Attendance-cleanup gate (28 Nov 2026, both attendance fields):
    // a clear marker in the settings doc means the principal deleted
    // this field's records. Clearing first stops this backfill from
    // resurrecting them into the collection. Fail-open on read
    // errors — normal sync must never break because the marker
    // could not be read.
    {
      try {
        const applied = getAppliedAttendanceClearMarker();
        const marker = await readAttendanceClearMarkerFromCloud();
        if (typeof marker === 'number' && marker > 0 && marker > applied) {
          applyAttendanceClearMarker(marker);
          pending = computePending(lastConfirmedRef.current[field] || []);
          if (pending.length === 0) return;
        }
      } catch (err: any) {
        console.warn('Attendance clear-marker check notice:', err?.message || err);
      }
    }
    attendanceBackfillInFlightRef.current[field] = true;
    try {
      await migrateFieldToCollection(field, pending);
      pending.forEach((r) => backfilledAttendanceIdsRef.current[field].add(attendanceRecordKey(r)));
    } catch (err: any) {
      console.warn('Attendance backfill notice:', err?.message || err);
    } finally {
      attendanceBackfillInFlightRef.current[field] = false;
    }
  };

  // Job 9: one attendance field from a remote snapshot. MERGE, never
  // replace — the collection feed's own snapshots always apply (its
  // handler decides when an empty snapshot is real — see
  // startAttendanceFeeds); main_store applies only while the
  // attendance collections have not taken over. After takeover, a
  // main_store list only rescues stragglers (written by a stale
  // pre-split tab, which only writes main_store) into the collection
  // — the feed then delivers them. A record added later on another
  // device arrives as a new collection snapshot and merges in without
  // a reload. The merge keeps phone-local records (incoming wins on
  // id conflict), so an unsynced backlog is never wiped by any
  // snapshot, including an empty one.
  const applyAttendanceFieldFromRemote = (field: AttendanceSplitField, records: any[], opts: { fromAttendanceCollection?: boolean } | undefined, snapshotApplied: Record<string, any>) => {
    if (opts?.fromAttendanceCollection || !attendanceFromCollectionRef.current) {
      if (field === 'dailyStudentAttendance') {
        dailyAttendanceService.mergeStudentRecords(records);
        setDailyStudentAttendance(dailyAttendanceService.getAllStudentRecords());
      } else {
        dailyAttendanceService.mergeStaffRecords(records);
        setDailyStaffAttendance(dailyAttendanceService.getAllStaffRecords());
      }
      const merged = field === 'dailyStudentAttendance' ? dailyAttendanceService.getAllStudentRecords() : dailyAttendanceService.getAllStaffRecords();
      lastConfirmedRef.current[field] = merged;
      snapshotApplied[field] = merged;
      // Job 9: main_store is known now — copy any not-yet-backfilled
      // records into the new collection (the feed handler's empty
      // snapshot may have fired before main_store loaded).
      if (!opts?.fromAttendanceCollection) void backfillAttendanceOnce(field);
    } else {
      const colIds = new Set((lastCollectionAttendanceRef.current[field] || []).map((r) => attendanceRecordKey(r)));
      const stragglers = (records || []).filter((r) => !colIds.has(attendanceRecordKey(r)));
      if (stragglers.length > 0) void backfillAttendanceOnce(field, stragglers);
    }
  };
  // Helper: Atomically load remote data into both React state and localStorage cache
  // opts.fromNoticesCollection marks data that came from the Job 1
  // notices collection feed (not from a main_store snapshot).
  // opts.fromScheduleCollection marks data that came from a Job 2
  // schedule collection feed (one field at a time).
  // opts.fromClassesCollection marks data that came from a Job 3
  // classes collection feed (all three fields together).
  // opts.fromAcademicCollection marks data that came from a Job 4
  // academic collection feed (all six fields together).
  // opts.fromFeesCollection marks data that came from a Job 5 fees
  // collection feed (both fields together).
  // opts.fromRemarksCollection marks data that came from the Job 6
  // remarks collection feed (not from a main_store snapshot).
  // opts.fromPromotionHistoryCollection marks data that came from the
  // Job 7 promotion collection feed (not from a main_store snapshot).
  // opts.fromStaffLeavesCollection marks data that came from a Job 8
  // leaves collection feed.
  // opts.fromTransactionsCollection marks data that came from a Job 10
  // transactions collection feed.
  // opts.fromMarksCollection marks data that came from the Job 11
  // marks collection feed (not from a main_store snapshot).
  // opts.fromStudentsCollection marks data that came from the Job 12
  // students collection feed (not from a main_store snapshot).
  // opts.fromTrashCollection marks data that came from the Job 13
  // trash collection feed (not from a main_store snapshot).
  // opts.fromSettingsCollection marks data that came from the Job 14
  // settings/main doc feed.
  // opts.fromAttendanceCollection marks data that came from a Job 9
  // attendance collection feed.
  const applyRemoteData = (data: any, opts?: { fromNoticesCollection?: boolean; fromScheduleCollection?: ScheduleSplitField; fromClassesCollection?: boolean; fromAcademicCollection?: boolean; fromFeesCollection?: boolean; fromRemarksCollection?: boolean; fromPromotionHistoryCollection?: boolean; fromStaffLeavesCollection?: boolean; fromTransactionsCollection?: boolean; fromMarksCollection?: boolean; fromStudentsCollection?: boolean; fromStaffCollection?: boolean; fromTrashCollection?: boolean; fromSettingsCollection?: boolean; fromAttendanceCollection?: boolean }) => {
    if (!data) return;
    hasLoadedRemoteRef.current = true;
    snapshotArrivedRef.current = true;
    isRemoteUpdateRef.current = true;
    // Phase 1: the values this snapshot actually applied, so the
    // queued-payload preservation at the end can merge over them.
    const snapshotApplied: Record<string, any> = {};

    // Build set of trashed IDs across remote data and local state to prevent
    // resurrecting deleted records (e.g. Arafat MDR-T002). Job 13: the
    // same set also hides a record whose collection deleteDoc failed
    // (plan point 2 — the doc stays, the filter hides it).
    // trashBinRef, not the render-time trashBin: the listener effect has
    // [] deps, so its closure holds the FIRST render's bin forever and
    // a trash entry created by a later delete is invisible to the
    // filter — the next snapshot resurrects the record (24 Nov audit).
    const trashedIds = collectTrashedIds(data.trashBin, trashBinRef.current);

    if (data.schoolProfile && !hasQueuedUpsertForField('schoolProfile')) {
      // Job 14: main_store profile applies only while the settings
      // feed has not taken over as the source. The settings feed's
      // own snapshots always apply (its handler decides when a doc
      // is complete — see startSettingsFeed).
      if (opts?.fromSettingsCollection || !settingsFromCollectionRef.current) {
        setSchoolProfile(data.schoolProfile);
        lastConfirmedRef.current['schoolProfile'] = data.schoolProfile;
        snapshotApplied['schoolProfile'] = data.schoolProfile;
        try { localStorage.setItem('schoolProfile', JSON.stringify(data.schoolProfile)); } catch {}
        // Job 14: main_store is known now — copy the profile into
        // settings/main if the doc lacks it (the feed handler's
        // empty snapshot may have fired before main_store loaded).
        if (!opts?.fromSettingsCollection) void backfillSettingsOnce();
      } else {
        // Job 14: the settings doc is the source, but main_store may
        // hold a profile the settings doc lacks (written by a stale
        // pre-split tab, which only writes main_store). Copy it into
        // settings; the feed then delivers it. A profile the settings
        // doc already HAS is never overwritten — main_store cannot
        // tell which of two differing values is newer.
        const col = lastCollectionSettingsRef.current || {};
        if (!col.schoolProfile || typeof col.schoolProfile !== 'object') void backfillSettingsOnce({ schoolProfile: data.schoolProfile });
      }
    }
    if (data.students && Array.isArray(data.students)) {
      // Job 12: main_store students apply only while the collection
      // feed has not taken over as the source. The collection feed's
      // own snapshots always apply (its handler decides when an empty
      // snapshot is real — see startStudentsFeed). The cleanup
      // (trash-filter, demo-record filter, hydrateStudentLifecycle)
      // is unchanged on both sources.
      if (opts?.fromStudentsCollection || !studentsFromCollectionRef.current) {
        const cleanStudents = data.students
          .filter(s => !trashedIds.has(String(s.id)))
          .filter(s => !s.id?.startsWith('demo-std-') && s.id !== 'st-1' && s.id !== 'st-2')
          .map(hydrateStudentLifecycle);
        setStudents(cleanStudents);
        lastConfirmedRef.current['students'] = cleanStudents;
        snapshotApplied['students'] = cleanStudents;
        try { localStorage.setItem('students', JSON.stringify(cleanStudents)); } catch {}
        // Job 12: main_store is known now — copy any not-yet-backfilled
        // students into the new collection (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromStudentsCollection) void backfillStudentsOnce();
      } else {
        // Job 12: the collection is the source, but main_store may hold
        // stragglers (written by a stale pre-split tab, which only
        // writes main_store). Copy them into the collection; the feed
        // then delivers them. Nothing is lost, nothing is wiped.
        // Trashed records are never rescued — the trash filter above
        // is the same one that hides them from the list.
        const colIds = new Set((lastCollectionStudentsRef.current || []).map((s) => String(s.id)));
        const stragglers = data.students.filter((s) => s && s.id && !trashedIds.has(String(s.id)) && !colIds.has(String(s.id)));
        if (stragglers.length > 0) void backfillStudentsOnce(stragglers);
      }
    }
    if (data.subjects && Array.isArray(data.subjects)) {
      applyAcademicFieldFromRemote('subjects', data.subjects, opts, snapshotApplied, trashedIds);
    }
    if (data.exams && Array.isArray(data.exams)) {
      applyAcademicFieldFromRemote('exams', data.exams, opts, snapshotApplied, trashedIds);
    }
    // Admin global mark-entry switch: only a real boolean overwrites
    // the default — an old cloud doc without the flag leaves it open.
    if (typeof data.markEntryEnabled === 'boolean' && !hasQueuedUpsertForField('markEntryEnabled')) {
      // Job 14: same gate as the profile — main_store switch applies
      // only while settings has not taken over; the settings feed's
      // own snapshots always apply.
      if (opts?.fromSettingsCollection || !settingsFromCollectionRef.current) {
        setMarkEntryEnabled(data.markEntryEnabled);
        lastConfirmedRef.current['markEntryEnabled'] = data.markEntryEnabled;
        snapshotApplied['markEntryEnabled'] = data.markEntryEnabled;
        try { localStorage.setItem('markEntryEnabled', JSON.stringify(data.markEntryEnabled)); } catch {}
        if (!opts?.fromSettingsCollection) void backfillSettingsOnce();
      } else {
        // Job 14: rescue a switch the settings doc lacks (same
        // never-clobber rule as the profile — see above).
        const col = lastCollectionSettingsRef.current || {};
        if (typeof col.markEntryEnabled !== 'boolean') void backfillSettingsOnce({ markEntryEnabled: data.markEntryEnabled });
      }
    }
    if (data.marks && Array.isArray(data.marks)) {
      applyMarksFieldFromRemote(data.marks, opts, snapshotApplied);
    }
    if (data.remarks && Array.isArray(data.remarks)) {
      // Job 6: main_store remarks apply only while the collection feed
      // has not taken over as the source. The collection feed's own
      // snapshots always apply (its handler decides when an empty
      // snapshot is real — see startRemarksFeed).
      if (opts?.fromRemarksCollection || !remarksFromCollectionRef.current) {
        setRemarks(data.remarks);
        lastConfirmedRef.current['remarks'] = data.remarks;
        snapshotApplied['remarks'] = data.remarks;
        try { localStorage.setItem('remarks', JSON.stringify(data.remarks)); } catch {}
        // Job 6: main_store is known now — copy any not-yet-backfilled
        // remarks into the new collection (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromRemarksCollection) void backfillRemarksOnce();
      } else {
        // Job 6: the collection is the source, but main_store may hold
        // stragglers (written by a stale pre-split tab, which only
        // writes main_store). Copy them into the collection; the feed
        // then delivers them. Nothing is lost, nothing is wiped.
        const remarkKey = (r: any) => fieldKeyFn('remarks')(r);
        const colIds = new Set((lastCollectionRemarksRef.current || []).map((r) => remarkKey(r)));
        const stragglers = data.remarks.filter((r) => !colIds.has(remarkKey(r)));
        if (stragglers.length > 0) void backfillRemarksOnce(stragglers);
      }
    }
    if (data.classes && Array.isArray(data.classes)) {
      applyClassesFieldFromRemote('classes', data.classes, opts, snapshotApplied);
    }
    if (data.academicYears && Array.isArray(data.academicYears)) {
      applyClassesFieldFromRemote('academicYears', data.academicYears, opts, snapshotApplied);
    }
    if (data.sections && Array.isArray(data.sections)) {
      applyClassesFieldFromRemote('sections', data.sections, opts, snapshotApplied);
    }
    if (data.transactions && Array.isArray(data.transactions)) {
      applyTransactionsFieldFromRemote(data.transactions, opts, snapshotApplied);
    }
    if (data.feeStructures && Array.isArray(data.feeStructures)) {
      applyFeesFieldFromRemote('feeStructures', data.feeStructures, opts, snapshotApplied);
    }
    if (data.feeTypes && Array.isArray(data.feeTypes)) {
      applyFeesFieldFromRemote('feeTypes', data.feeTypes, opts, snapshotApplied);
    }
    if (data.trashBin && Array.isArray(data.trashBin)) {
      // Job 13: main_store trashBin applies only while the collection
      // feed has not taken over as the source. The collection feed's
      // own snapshots always apply (its handler decides when an empty
      // snapshot is real — see startTrashFeed).
      if (opts?.fromTrashCollection || !trashFromCollectionRef.current) {
        setTrashBin(data.trashBin);
        lastConfirmedRef.current['trashBin'] = data.trashBin;
        snapshotApplied['trashBin'] = data.trashBin;
        try { localStorage.setItem('madrasha_trash_bin', JSON.stringify(data.trashBin)); } catch {}
        // Job 13: main_store is known now — copy any not-yet-backfilled
        // entries into the new collection (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromTrashCollection) void backfillTrashOnce();
      } else {
        // Job 13: the collection is the source — but main_store stays
        // the removal authority, so its list is still the confirmed
        // truth the feed's completeness gate compares against (a
        // non-super-admin restore leaves an orphan trash doc behind —
        // the gate must see the smaller main_store list). Stale
        // pre-split tabs may also hold entries the collection lacks;
        // copy them in, the feed then delivers them.
        lastConfirmedRef.current['trashBin'] = data.trashBin;
        const colIds = new Set((lastCollectionTrashRef.current || []).map((t) => String(t.id)));
        const stragglers = data.trashBin.filter((t) => !colIds.has(String(t.id)));
        if (stragglers.length > 0) void backfillTrashOnce(stragglers);
      }
    }
    if (data.promotionHistory && Array.isArray(data.promotionHistory)) {
      // Job 7: main_store promotionHistory applies only while the
      // collection feed has not taken over as the source. The
      // collection feed's own snapshots always apply (its handler
      // decides when an empty snapshot is real — see
      // startPromotionHistoryFeed).
      if (opts?.fromPromotionHistoryCollection || !promotionHistoryFromCollectionRef.current) {
        setPromotionHistory(data.promotionHistory);
        lastConfirmedRef.current['promotionHistory'] = data.promotionHistory;
        snapshotApplied['promotionHistory'] = data.promotionHistory;
        try { localStorage.setItem('madrasha_promotion_history', JSON.stringify(data.promotionHistory)); } catch {}
        // Job 7: main_store is known now — copy any not-yet-backfilled
        // records into the new collection (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromPromotionHistoryCollection) void backfillPromotionHistoryOnce();
      } else {
        // Job 7: the collection is the source, but main_store may hold
        // stragglers (written by a stale pre-split tab, which only
        // writes main_store). Copy them into the collection; the feed
        // then delivers them. Nothing is lost, nothing is wiped.
        const colIds = new Set((lastCollectionPromotionHistoryRef.current || []).map((r) => String(r.id)));
        const stragglers = data.promotionHistory.filter((r) => !colIds.has(String(r.id)));
        if (stragglers.length > 0) void backfillPromotionHistoryOnce(stragglers);
      }
    }
    if (data.teachers && Array.isArray(data.teachers)) {
      // Job 15: main_store teachers apply only while the staff feeds
      // have not taken over as the source. The staff feeds' own
      // snapshots always apply (their handler decides when an empty
      // snapshot is real — see startStaffFeed).
      if (opts?.fromStaffCollection || !staffFromCollectionRef.current) {
        const cleanTeachers = data.teachers.filter(t => !trashedIds.has(String(t.id)));
        setTeachers(cleanTeachers);
        lastConfirmedRef.current['teachers'] = cleanTeachers;
        snapshotApplied['teachers'] = cleanTeachers;
        try { localStorage.setItem('teachers', JSON.stringify(cleanTeachers)); } catch {}
        // Job 15: main_store is known now — copy any not-yet-backfilled
        // staff into the new collections (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromStaffCollection) void backfillStaffOnce();
      } else {
        // Job 15: the collections are the source, but main_store may
        // hold stragglers (written by a stale pre-split tab, which
        // only writes main_store). Copy them into the collections; the
        // feeds then deliver them. Nothing is lost, nothing is wiped.
        const colIds = new Set((lastCollectionTeachersRef.current || []).map((t) => String(t.id)));
        const stragglers = data.teachers.filter((t) => t && t.id && !trashedIds.has(String(t.id)) && !colIds.has(String(t.id)));
        if (stragglers.length > 0) void backfillStaffOnce({ teachers: stragglers });
      }
    }
    if (data.staffLeaves && Array.isArray(data.staffLeaves)) {
      applyLeavesFieldFromRemote(data.staffLeaves, opts, snapshotApplied);
    }
    // Attendance hydration MERGES into the local services (24 Oct 2026
    // visibility fix) — it must never wholesale-replace. The live cloud
    // attendance arrays were empty (no teacher session has ever synced
    // them), so replace() wiped every teacher's phone-local records on
    // the next snapshot/getDoc before any sync could upload them. Merge
    // keeps local records (incoming wins on id conflict) and the state
    // is then read back from the merged service, so the next authed
    // sync uploads the backlog instead of an empty array. Schedule
    // hydration below keeps replace* (routines/calendar have no
    // equivalent phone-local backlog; same-pattern risk noted).
    // Job 9: the same merge applies to collection-feed snapshots —
    // applyAttendanceFieldFromRemote is the only path in.
    if (data.dailyStudentAttendance && Array.isArray(data.dailyStudentAttendance)) {
      applyAttendanceFieldFromRemote('dailyStudentAttendance', data.dailyStudentAttendance, opts, snapshotApplied);
    }
    if (data.dailyStaffAttendance && Array.isArray(data.dailyStaffAttendance)) {
      applyAttendanceFieldFromRemote('dailyStaffAttendance', data.dailyStaffAttendance, opts, snapshotApplied);
    }
    if (data.classRoutines && Array.isArray(data.classRoutines)) {
      // Job 13: trashed routines stay hidden — same failed-deleteDoc
      // path as notices (see the notices branch above).
      applyScheduleFieldFromRemote('classRoutines', data.classRoutines.filter((r: any) => !trashedIds.has(String(r.id))), opts, snapshotApplied);
    }
    if (data.syllabusItems && Array.isArray(data.syllabusItems)) {
      applyScheduleFieldFromRemote('syllabusItems', data.syllabusItems.filter((r: any) => !trashedIds.has(String(r.id))), opts, snapshotApplied);
    }
    if (data.calendarEvents && Array.isArray(data.calendarEvents)) {
      applyScheduleFieldFromRemote('calendarEvents', data.calendarEvents.filter((r: any) => !trashedIds.has(String(r.id))), opts, snapshotApplied);
    }
    if (data.classSubjectAssignments && Array.isArray(data.classSubjectAssignments)) {
      applyAcademicFieldFromRemote('classSubjectAssignments', data.classSubjectAssignments, opts, snapshotApplied, trashedIds);
    }
    if (data.teacherSubjectAssignments && Array.isArray(data.teacherSubjectAssignments)) {
      applyAcademicFieldFromRemote('teacherSubjectAssignments', data.teacherSubjectAssignments, opts, snapshotApplied, trashedIds);
    }
    if (data.classTeacherAssignments && Array.isArray(data.classTeacherAssignments)) {
      applyAcademicFieldFromRemote('classTeacherAssignments', data.classTeacherAssignments, opts, snapshotApplied, trashedIds);
    }
    if (data.examSubjectAssignments && Array.isArray(data.examSubjectAssignments)) {
      applyAcademicFieldFromRemote('examSubjectAssignments', data.examSubjectAssignments, opts, snapshotApplied, trashedIds);
    }
    if (data.users && Array.isArray(data.users)) {
      // Job 15: main_store users apply only while the staff feeds have
      // not taken over as the source — same guard as teachers above.
      // The role heal below reads data.teachers, so the two branches
      // must always see the same source (the staff feed passes both
      // together; main_store snapshots carry both too).
      if (opts?.fromStaffCollection || !staffFromCollectionRef.current) {
      const cleanUsers = data.users
        .filter(u => !trashedIds.has(String(u.id)))
        .filter(u =>
        !u.id.startsWith('user_teacher_') &&
        !u.id.startsWith('user_acc_') &&
        !u.id.startsWith('user_staff_') &&
        !u.id.startsWith('user_guardian_') &&
        !u.id.startsWith('user_principal_') &&
        !Boolean(u.email && u.email.includes('madrasha.local'))
      );
      // One-way role heal: accounts created through the staff directory used
      // to be stamped role 'teacher' no matter the designation (the
      // accountant landed on the teacher portal). When the staff record's
      // designation clearly names a non-teacher role, trust the designation.
      // Only ever moves a 'teacher' stamp; deliberate roles stay untouched.
      //
      // Multi-match rule (the duplicate-record fix): a person can have
      // SEVERAL staff records (e.g. a leftover plain-teacher duplicate
      // next to the real Accountant record). The old code used
      // staffList.find(...) — first match wins — so the duplicate could
      // shadow the real record and the heal silently did nothing. Now
      // ALL matching records are considered and a non-teacher
      // designation always beats a plain teacher record, in any order
      // (services/roleResolution.ts: bestDesignationRole).
      const staffList: any[] = Array.isArray(data.teachers) ? data.teachers : [];
      const healedUsers = cleanUsers.map(u => {
        const matches = staffList.filter((t: any) =>
          t.id === u.id ||
          (u.email && t.email && t.email.toLowerCase() === u.email.toLowerCase()) ||
          (u.phone && t.phone && t.phone === u.phone)
        );
        // Multi-role: adopt additionalRoles recorded on any matching
        // staff record when the account itself does not carry them yet.
        const staffAdditional = sanitizeAdditionalRoles(
          matches.flatMap((t: any) => (Array.isArray(t.additionalRoles) ? t.additionalRoles : [])),
          u.role
        );
        const withAdditional =
          staffAdditional.length > 0 && !(Array.isArray(u.additionalRoles) && u.additionalRoles.length > 0)
            ? { ...u, additionalRoles: staffAdditional as UserRole[] }
            : u;
        if (u.role !== 'teacher') return withAdditional;
        const derived = bestDesignationRole([
          ...matches,
          { designation: u.designation }
        ]);
        return derived !== 'teacher'
          ? { ...withAdditional, role: derived as UserRole }
          : withAdditional;
      });
      setUsers(healedUsers);
      lastConfirmedRef.current['users'] = healedUsers;
      snapshotApplied['users'] = healedUsers;
      try { localStorage.setItem('madrasha_app_users', JSON.stringify(healedUsers)); } catch {}
      } else {
        // Job 15: the collections are the source, but main_store may
        // hold stragglers (written by a stale pre-split tab). Copy
        // them into the collections; the feeds then deliver them.
        const colIds = new Set((lastCollectionUsersRef.current || []).map((u) => String(u.id)));
        const stragglers = data.users.filter((u) => u && u.id && !trashedIds.has(String(u.id)) && !colIds.has(String(u.id)));
        if (stragglers.length > 0) void backfillStaffOnce({ users: stragglers });
      }
    }
    if (data.notices && Array.isArray(data.notices)) {
      // Job 1: main_store notices apply only while the collection feed
      // has not taken over as the source. The collection feed's own
      // snapshots always apply (its handler decides when an empty
      // snapshot is real — see startNoticesFeed).
      if (opts?.fromNoticesCollection || !noticesFromCollectionRef.current) {
        // Job 13: trashed notices stay hidden — a notice whose
        // collection deleteDoc failed (not super admin) still arrives
        // from the notices feed, and only this filter hides it.
        const cleanNotices = data.notices.filter(n => !trashedIds.has(String(n.id)) && !n.id?.startsWith('notice-urgent-') && !n.id?.startsWith('notice-exam-') && !n.id?.startsWith('notice-update-'));
        setNotices(cleanNotices);
        lastConfirmedRef.current['notices'] = cleanNotices;
        snapshotApplied['notices'] = cleanNotices;
        try { localStorage.setItem('madrasha_notices', JSON.stringify(cleanNotices)); } catch {}
        // Job 1: main_store is known now — copy any not-yet-backfilled
        // notices into the new collection (the feed handler's empty
        // snapshot may have fired before main_store loaded).
        if (!opts?.fromNoticesCollection) void backfillNoticesOnce();
      } else {
        // Job 1: the collection is the source, but main_store may hold
        // stragglers (written by a stale pre-split tab, which only
        // writes main_store). Copy them into the collection; the feed
        // then delivers them. Nothing is lost, nothing is wiped.
        // Job 13: same trashed filter as above — a trashed notice is
        // never a straggler to rescue into the collection.
        const cleanNotices = data.notices.filter(n => !trashedIds.has(String(n.id)) && !n.id?.startsWith('notice-urgent-') && !n.id?.startsWith('notice-exam-') && !n.id?.startsWith('notice-update-'));
        const colIds = new Set((lastCollectionNoticesRef.current || []).map((n) => String(n.id)));
        const stragglers = cleanNotices.filter((n) => !colIds.has(String(n.id)));
        if (stragglers.length > 0) void backfillNoticesOnce(stragglers);
      }
    }

    // Prune pending payload queue against newly arrived remote data & trashBin
    // (Clears unconfirmed badges across all tabs automatically)
    const queuePruned = pruneQueueAgainstRemoteData(data);
    if (queuePruned) {
      refreshPendingPayloads();
    }

    // Phase 1 (Sadia fix, snapshot side): queued payloads survive
    // the snapshot — merge them back over the just-applied snapshot
    // lists for their ids, so an unconfirmed record is never wiped by
    // a server snapshot arriving after a failed confirm.
    preserveQueuedPayloads(snapshotApplied);

    setCloudStatus('connected');
    const timeStr = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setCloudLastSynced(timeStr);

    // Cache-first: stamp the local copy's age (non-public only — the
    // portal subset must never pose as the full cache).
    if (feedKindRef.current !== 'public') {
      const now = Date.now();
      try { localStorage.setItem('ldsdm_cache_saved_at', String(now)); } catch {}
      setCacheSavedAt(now);
    }

    // Job 16: the app is hydrated once every collection feed has
    // delivered its first snapshot (or errored) — main_store is frozen
    // and no longer the hydration signal. Public sessions never set
    // it (their data is the portal subset, not the full store).
    maybeSetHydrated();

    // 23 Dec 2026: the remote flag is consumed by the auto-sync
    // effect itself, not cleared on a 400ms timer — on a slow phone
    // the render+effect lands after 400ms, so every snapshot echo
    // re-ran the full auto-sync diff and held the dot yellow.
  };

  // 4 Dec 2026 (Batch J): one shared trash-takeover evaluation — the
  // trash-feed snapshot callback AND confirm/retry (after they filter
  // lastConfirmedRef) call it, so hidden collection entries surface
  // without waiting for the next collection snapshot.
  const applyTrashTakeover = (docs: TrashItem[]) => {
    if (docs.length === 0) return;
    // Batch F (30 Nov 2026): superset takeover with an orphan
    // filter — see trashCollectionTakeoverList. The active sets
    // come from the confirmed main_store lists.
    const takeoverList = trashCollectionTakeoverList(
      lastConfirmedRef.current['trashBin'] || [],
      docs,
      {
        student: new Set(
          (lastConfirmedRef.current['students'] || [])
            .map((s: any) => (s && s.id != null ? String(s.id) : ''))
            .filter(Boolean)
        ),
        teacher: new Set(
          (lastConfirmedRef.current['teachers'] || [])
            .map((s: any) => (s && s.id != null ? String(s.id) : ''))
            .filter(Boolean)
        ),
        user: new Set(
          (lastConfirmedRef.current['users'] || [])
            .map((s: any) => (s && s.id != null ? String(s.id) : ''))
            .filter(Boolean)
        ),
      }
    );
    if (takeoverList) {
      trashFromCollectionRef.current = true;
      // 5 Dec 2026 (audit fix, Problem 1b): a trash snapshot that
      // arrives AFTER the list snapshots must re-filter the displayed
      // lists through the new bin — otherwise a trashed record stays
      // visible until its own feed fires again (the ~20s 9–10 teacher
      // count, 5 Dec audit). Re-apply only lists whose collection
      // feed already delivered docs (non-empty ref): an error-settled
      // feed leaves an empty ref, and re-applying [] would wipe the
      // fallback lists. The staff pair goes together (both refs must
      // be non-empty) — the teachers/users branches share one flag.
      const academicRefilter: Record<string, any> = {};
      (['subjects', 'exams', 'examSubjectAssignments', 'classSubjectAssignments', 'teacherSubjectAssignments', 'classTeacherAssignments'] as AcademicSplitField[])
        .forEach((f) => {
          if (lastCollectionAcademicRef.current[f].length > 0) {
            academicRefilter[f] = lastCollectionAcademicRef.current[f];
          }
        });
      const refilterData: Record<string, any> = {
        trashBin: takeoverList,
        ...academicRefilter,
        ...(lastCollectionStudentsRef.current.length > 0 ? { students: lastCollectionStudentsRef.current } : {}),
        ...(lastCollectionTeachersRef.current.length > 0 && lastCollectionUsersRef.current.length > 0
          ? { teachers: lastCollectionTeachersRef.current, users: lastCollectionUsersRef.current }
          : {}),
      };
      const refilterOpts = {
        fromTrashCollection: true,
        ...(Object.keys(academicRefilter).length > 0 ? { fromAcademicCollection: true } : {}),
        ...(lastCollectionStudentsRef.current.length > 0 ? { fromStudentsCollection: true } : {}),
        ...(lastCollectionTeachersRef.current.length > 0 && lastCollectionUsersRef.current.length > 0 ? { fromStaffCollection: true } : {}),
      };
      applyRemoteData(refilterData, refilterOpts);
    } else {
      // Incomplete (backfill still running) or orphaned
      // (extra docs main_store no longer has): stay on
      // main_store, and relinquish a previous takeover so the
      // next main_store snapshot applies again.
      const wasSource = trashFromCollectionRef.current;
      trashFromCollectionRef.current = false;
      if (wasSource) {
        const known = lastConfirmedRef.current['trashBin'] || [];
        // An empty confirmed list means "not yet known", not
        // "empty bin" — never wipe the bin on an unevaluated
        // snapshot (boot race, 4 Dec 2026). Re-applying a
        // non-empty confirmed list can briefly flicker a
        // just-trashed entry out — it heals on the next
        // snapshot, and no data is ever lost.
        // 4 Dec 2026 (Batch L): collapse stacked duplicates here
        // too — the confirmed list itself can hold two entries
        // for one record (re-trash mint, 2026189).
        if (known.length > 0) applyRemoteData({ trashBin: dedupeTrashEntries([], known) });
      }
      void backfillTrashOnce();
    }
  };

  // One-time startup sweep to purge any legacy demo data from localStorage across all modules
  useEffect(() => {
    try {
      const cleanups: Array<{ key: string; isDemo: (item: any) => boolean }> = [
        { key: 'students', isDemo: (s) => s?.id?.startsWith('demo-std-') || s?.id === 'st-1' || s?.id === 'st-2' },
        { key: 'subjects', isDemo: (s) => s?.id?.startsWith('demo-sub-') },
        { key: 'marks', isDemo: (m) => m?.id?.startsWith('demo-mark-') },
        { key: 'madrasha_transactions', isDemo: (t) => t?.id?.startsWith('tx-init-') },
        { key: 'madrasha_notices', isDemo: (n) => n?.id?.startsWith('notice-urgent-') || n?.id?.startsWith('notice-exam-') || n?.id?.startsWith('notice-update-') },
        { key: 'madrasha_app_users', isDemo: (u) => u?.id?.startsWith('user_teacher_') || u?.id?.startsWith('user_acc_') || u?.id?.startsWith('user_staff_') || u?.id?.startsWith('user_guardian_') || u?.id?.startsWith('user_principal_') || (u?.email && u?.email?.includes('madrasha.local')) },
        { key: 'madrasah_staff_leaves', isDemo: (l) => l?.id === 'leave_1' },
        { key: 'madrasah_books_catalog', isDemo: (b) => b?.id?.startsWith('book-') },
        { key: 'madrasah_book_issues', isDemo: (i) => i?.id?.startsWith('issue-') },
        { key: 'madrasah_transport_vehicles', isDemo: (v) => v?.id?.startsWith('veh-') },
        { key: 'madrasah_transport_roster', isDemo: (r) => r?.id?.startsWith('tr-') },
        { key: 'madrasah_mahfil_events', isDemo: (e) => e?.id?.startsWith('evt-') },
        { key: 'madrasah_cocurricular_clubs', isDemo: (c) => c?.id?.startsWith('club-') },
        { key: 'madrasha_ops_v1_assets', isDemo: (a) => a?.id?.startsWith('ast-') },
        { key: 'madrasha_ops_v1_store', isDemo: (s) => s?.id?.startsWith('itm-') },
        { key: 'madrasha_ops_v1_movements', isDemo: (m) => m?.id?.startsWith('mov-') },
        { key: 'madrasha_ops_v1_houses', isDemo: (h) => h?.id?.startsWith('house-') },
        { key: 'madrasha_ops_v1_house_logs', isDemo: (l) => l?.id?.startsWith('hpl-') },
        { key: 'madrasha_ops_v1_alumni', isDemo: (a) => a?.id?.startsWith('alm-') },
        { key: 'madrasha_ops_v1_health', isDemo: (h) => h?.id?.startsWith('hlth-') },
        { key: 'madrasha_admissions_v1', isDemo: (a) => a?.id?.startsWith('adm-') },
        { key: 'madrasah_admissions_v1', isDemo: (a) => a?.id?.startsWith('app-') },
        { key: 'madrasha_sms_logs_v1', isDemo: (s) => s?.id?.startsWith('sms-log-') },
        { key: 'madrasha_welfare_v1', isDemo: (w) => w?.id?.startsWith('wel-') },
      ];

      cleanups.forEach(({ key, isDemo }) => {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter(item => !isDemo(item));
              localStorage.setItem(key, JSON.stringify(filtered));
            }
          } catch {}
        }
      });
    } catch (e) {
      console.warn('Startup demo data cleanup notice:', e);
    }
  }, []);

  // Load from and Listen to Firebase Firestore in real-time.
  //
  // Phase 2 (public-data split): sessions with a real login read the full
  // `institution/main_store` exactly as before. Anonymous sessions (the
  // public portal: landing page, result search, student profile by ID)
  // read the derived, public-safe `institution/public_portal` document
  // instead — with a graceful fallback to main_store whenever the public
  // document does not exist yet (i.e. before the first signed-in sync
  // creates it), so the portal keeps working at every step of the rollout.
  useEffect(() => {
    setCloudStatus('syncing');

    let cancelled = false;
    let activeUnsubscribe: (() => void) | null = null;
    let noticesUnsubscribe: (() => void) | null = null;
    let scheduleUnsubscribes: Array<() => void> = [];
    let classesUnsubscribes: Array<() => void> = [];
    let academicUnsubscribes: Array<() => void> = [];
    let feesUnsubscribes: Array<() => void> = [];
    let remarksUnsubscribe: (() => void) | null = null;
    let promotionHistoryUnsubscribe: (() => void) | null = null;
    let leavesUnsubscribe: (() => void) | null = null;
    let transactionsUnsubscribe: (() => void) | null = null;
    let marksUnsubscribe: (() => void) | null = null;
    let studentsUnsubscribe: (() => void) | null = null;
    let staffTeachersUnsubscribe: (() => void) | null = null;
    let staffUsersUnsubscribe: (() => void) | null = null;

    let trashUnsubscribe: (() => void) | null = null;

    let settingsUnsubscribe: (() => void) | null = null;

    let attendanceUnsubscribes: Array<() => void> = [];

    const stopNoticesFeed = () => {
      if (noticesUnsubscribe) {
        try { noticesUnsubscribe(); } catch {}
        noticesUnsubscribe = null;
      }
    };

    const stopPromotionHistoryFeed = () => {
      if (promotionHistoryUnsubscribe) {
        try { promotionHistoryUnsubscribe(); } catch {}
        promotionHistoryUnsubscribe = null;
      }
    };

    const stopLeavesFeed = () => {
      if (leavesUnsubscribe) {
        try { leavesUnsubscribe(); } catch {}
        leavesUnsubscribe = null;
      }
    };

    const stopStudentsFeed = () => {
      if (studentsUnsubscribe) {
        try { studentsUnsubscribe(); } catch {}
        studentsUnsubscribe = null;
      }
    };

    const stopStaffFeed = () => {
      if (staffTeachersUnsubscribe) {
        try { staffTeachersUnsubscribe(); } catch {}
        staffTeachersUnsubscribe = null;
      }
      if (staffUsersUnsubscribe) {
        try { staffUsersUnsubscribe(); } catch {}
        staffUsersUnsubscribe = null;
      }
    };

    const stopTrashFeed = () => {
      if (trashUnsubscribe) {
        try { trashUnsubscribe(); } catch {}
        trashUnsubscribe = null;
      }
    };

    const stopSettingsFeed = () => {
      if (settingsUnsubscribe) {
        try { settingsUnsubscribe(); } catch {}
        settingsUnsubscribe = null;
      }
    };
    const stopScheduleFeeds = () => {
      for (const unsub of scheduleUnsubscribes) {
        try { unsub(); } catch {}
      }
      scheduleUnsubscribes = [];
    };

    const stopClassesFeeds = () => {
      for (const unsub of classesUnsubscribes) {
        try { unsub(); } catch {}
      }
      classesUnsubscribes = [];
    };

    const stopAcademicFeeds = () => {
      for (const unsub of academicUnsubscribes) {
        try { unsub(); } catch {}
      }
      academicUnsubscribes = [];
    };

    const stopFeesFeeds = () => {
      for (const unsub of feesUnsubscribes) {
        try { unsub(); } catch {}
      }
      feesUnsubscribes = [];
    };

    const stopRemarksFeed = () => {
      if (remarksUnsubscribe) {
        try { remarksUnsubscribe(); } catch {}
        remarksUnsubscribe = null;
      }
    };

    const stopTransactionsFeed = () => {
      if (transactionsUnsubscribe) {
        try { transactionsUnsubscribe(); } catch {}
        transactionsUnsubscribe = null;
      }
    };

    const stopMarksFeed = () => {
      if (marksUnsubscribe) {
        try { marksUnsubscribe(); } catch {}
        marksUnsubscribe = null;
      }
    };

    const stopAttendanceFeeds = () => {
      for (const unsub of attendanceUnsubscribes) {
        try { unsub(); } catch {}
      }
      attendanceUnsubscribes = [];
    };
    const stopActiveFeed = () => {
      if (activeUnsubscribe) {
        try { activeUnsubscribe(); } catch {}
        activeUnsubscribe = null;
      }
      stopNoticesFeed();
      stopScheduleFeeds();
      stopClassesFeeds();
      stopAcademicFeeds();
      stopFeesFeeds();
      stopRemarksFeed();
      stopPromotionHistoryFeed();
      stopLeavesFeed();
      stopTransactionsFeed();
      stopMarksFeed();
      stopStudentsFeed();
      stopStaffFeed();

      stopTrashFeed();

      stopSettingsFeed();

      stopAttendanceFeeds();
    };

    // Job 1 read-switch: the notices collection feed. Once it delivers
    // docs it becomes the read source (noticesFromCollectionRef); an
    // empty snapshot before that means the backfill has not run yet, so
    // main_store notices stay in place (fallback) and the backfill
    // runs. An empty snapshot AFTER docs existed means every notice
    // was deleted — that empty list applies for real.
    const startNoticesFeed = () => {
      if (cancelled) return;
      stopNoticesFeed();
      noticesUnsubscribe = onSnapshot(
        noticesCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as NoticeItem;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionNoticesRef.current = docs;
          if (docs.length > 0) {
            // Take over only when the collection holds every notice the
            // confirmed main_store list knows — a partial collection
            // (backfill still running) must not hide the rest. Queued
            // local notices survive via preserveQueuedPayloads, so the
            // check uses the confirmed list, not local state.
            const knownIds = new Set(((lastConfirmedRef.current['notices'] || []) as NoticeItem[]).map((n) => String(n.id)));
            const colIds = new Set(docs.map((d) => String(d.id)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (complete) {
              noticesFromCollectionRef.current = true;
              applyRemoteData({ notices: docs }, { fromNoticesCollection: true });
            } else {
              void backfillNoticesOnce();
            }
          } else if (noticesFromCollectionRef.current) {
            applyRemoteData({ notices: [] }, { fromNoticesCollection: true });
          } else {
            void backfillNoticesOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Notices collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store notices keep showing.
        }
      );
    };

    // Job 2 read-switch: one onSnapshot feed per schedule field.
    // Same shape as Job 1's notices feed — once a field's feed
    // delivers docs covering every confirmed main_store record it
    // becomes the read source for that field; an empty snapshot
    // before that means the backfill has not run yet, so main_store
    // stays in place (fallback) and the backfill runs. An empty
    // snapshot AFTER docs existed means every record was deleted —
    // that empty list applies for real. A feed error only settles
    // the auto-sync guard; main_store keeps showing.
    const markScheduleFeedSettled = (field: ScheduleSplitField) => {
      scheduleFeedSettledRef.current[field] = true;
      if (scheduleFeedSettledRef.current.classRoutines && scheduleFeedSettledRef.current.syllabusItems && scheduleFeedSettledRef.current.calendarEvents) {
        hasLoadedScheduleCollectionsRef.current = true;
      }
      maybeSetHydrated();
    };

    const startScheduleFeeds = () => {
      if (cancelled) return;
      stopScheduleFeeds();
      (['classRoutines', 'syllabusItems', 'calendarEvents'] as ScheduleSplitField[]).forEach((field) => {
        const unsub = onSnapshot(
          scheduleCollectionRef(field),
          (snapshot) => {
            if (cancelled) return;
            const docs = snapshot.docs.map((d) => {
              const data = d.data() as any;
              return { ...data, id: (data as any).id || d.id };
            });
            lastCollectionScheduleRef.current[field] = docs;
            markScheduleFeedSettled(field);
            if (docs.length > 0) {
              // Take over only when the collection holds every record
              // the confirmed main_store list knows — a partial
              // collection (backfill still running) must not hide the
              // rest. Queued local records survive via
              // preserveQueuedPayloads, so the check uses the
              // confirmed list, not local state.
              const knownIds = new Set(((lastConfirmedRef.current[field] || []) as any[]).map((r) => String(r.id)));
              const colIds = new Set(docs.map((d) => String(d.id)));
              const complete = [...knownIds].every((id) => colIds.has(id));
              if (complete) {
                scheduleFromCollectionRef.current[field] = true;
                applyRemoteData({ [field]: docs }, { fromScheduleCollection: field });
              } else {
                void backfillScheduleOnce(field);
              }
            } else if (scheduleFromCollectionRef.current[field]) {
              applyRemoteData({ [field]: [] }, { fromScheduleCollection: field });
            } else {
              void backfillScheduleOnce(field);
            }
          },
          (error) => {
            if (cancelled) return;
            console.warn('Schedule collection snapshot listener notice:', error?.message || error);
            // Fallback stays in place: main_store schedule keeps showing.
            markScheduleFeedSettled(field);
          }
        );
        scheduleUnsubscribes.push(unsub);
      });
    };

    // Job 3 read-switch: one onSnapshot feed per classes field.
    // Same shape as Job 2's schedule feeds, except the three switch
    // TOGETHER (see tryClassesTakeover): a feed snapshot never flips
    // one field on its own, so a class name can never differ between
    // two places. An empty snapshot before takeover means the backfill
    // has not run yet, so main_store stays in place (fallback) and the
    // backfill runs. An empty snapshot AFTER takeover means every
    // record was deleted — that empty list applies for real. A
    // non-empty snapshot AFTER takeover applies too, so a record added
    // on another device shows without a reload. A feed
    // error only settles the auto-sync guard; main_store keeps showing.
    const markClassesFeedSettled = (field: ClassesSplitField) => {
      classesFeedSettledRef.current[field] = true;
      if (classesFeedSettledRef.current.classes && classesFeedSettledRef.current.sections && classesFeedSettledRef.current.academicYears) {
        hasLoadedClassesCollectionsRef.current = true;
      }
      maybeSetHydrated();
    };

    const startClassesFeeds = () => {
      if (cancelled) return;
      stopClassesFeeds();
      (['classes', 'sections', 'academicYears'] as ClassesSplitField[]).forEach((field) => {
        const unsub = onSnapshot(
          classesCollectionRef(field),
          (snapshot) => {
            if (cancelled) return;
            const docs = snapshot.docs.map((d) => {
              const data = d.data() as any;
              return { ...data, id: (data as any).id || d.id };
            });
            lastCollectionClassesRef.current[field] = docs;
            markClassesFeedSettled(field);
            if (docs.length === 0 && classesFromCollectionRef.current) {
              applyRemoteData({ [field]: [] }, { fromClassesCollection: true });
            } else if (classesFromCollectionRef.current) {
              // Post-takeover non-empty snapshot: tryClassesTakeover()
              // returns true at once once the flag is on, so without
              // this branch the new docs would never reach state.
              applyRemoteData({ [field]: docs }, { fromClassesCollection: true });
            } else if (!tryClassesTakeover()) {
              void backfillClassesOnce(field);
            }
          },
          (error) => {
            if (cancelled) return;
            console.warn('Classes collection snapshot listener notice:', error?.message || error);
            // Fallback stays in place: main_store classes keep showing.
            markClassesFeedSettled(field);
          }
        );
        classesUnsubscribes.push(unsub);
      });
    };

    // Job 4 read-switch: one onSnapshot feed per academic field.
    // Same shape as Job 2's schedule feeds, except the six switch
    // TOGETHER (see tryAcademicTakeover): a feed snapshot never flips
    // one field on its own, so a subject or exam can never differ
    // between two places. An empty snapshot before takeover means the
    // backfill has not run yet, so main_store stays in place
    // (fallback) and the backfill runs. An empty snapshot AFTER
    // takeover means every record was deleted — that empty list
    // applies for real. A feed error only settles the auto-sync
    // guard; main_store keeps showing. Unlike Job 3's joint handler,
    // the feed stays a LIVE source after takeover: every later
    // snapshot applies its field, so a subject added on another
    // device lands here without a reload (Jobs 1/2/8 already do this).
    const markAcademicFeedSettled = (field: AcademicSplitField) => {
      academicFeedSettledRef.current[field] = true;
      if (academicFeedSettledRef.current.subjects && academicFeedSettledRef.current.exams && academicFeedSettledRef.current.examSubjectAssignments && academicFeedSettledRef.current.classSubjectAssignments && academicFeedSettledRef.current.teacherSubjectAssignments && academicFeedSettledRef.current.classTeacherAssignments) {
        hasLoadedAcademicCollectionsRef.current = true;
      }
      maybeSetHydrated();
    };

    const startAcademicFeeds = () => {
      if (cancelled) return;
      stopAcademicFeeds();
      (['subjects', 'exams', 'examSubjectAssignments', 'classSubjectAssignments', 'teacherSubjectAssignments', 'classTeacherAssignments'] as AcademicSplitField[]).forEach((field) => {
        const unsub = onSnapshot(
          academicCollectionRef(field),
          (snapshot) => {
            if (cancelled) return;
            const docs = snapshot.docs.map((d) => {
              const data = d.data() as any;
              return { ...data, id: (data as any).id || d.id };
            });
            lastCollectionAcademicRef.current[field] = docs;
            markAcademicFeedSettled(field);
            if (docs.length === 0 && academicFromCollectionRef.current) {
              applyRemoteData({ [field]: [] }, { fromAcademicCollection: true });
            } else if (academicFromCollectionRef.current) {
              applyRemoteData({ [field]: docs }, { fromAcademicCollection: true });
            } else if (!tryAcademicTakeover()) {
              void backfillAcademicOnce(field);
            }
          },
          (error) => {
            if (cancelled) return;
            console.warn('Academic collection snapshot listener notice:', error?.message || error);
            // Fallback stays in place: main_store academic lists keep showing.
            markAcademicFeedSettled(field);
          }
        );
        academicUnsubscribes.push(unsub);
      });
    };

    // Job 5 read-switch: one onSnapshot feed per fees field. Same shape
    // as Job 2's schedule feeds, except the two switch TOGETHER (see
    // tryFeesTakeover): a feed snapshot never flips one field on its
    // own, so a fee type can never differ from its structure between
    // two places. An empty snapshot before takeover means the backfill
    // has not run yet, so main_store stays in place (fallback) and the
    // backfill runs. An empty snapshot AFTER takeover means every
    // record was deleted — that empty list applies for real (feeTypes
    // keeps its non-empty rule: an empty list never wipes the seeded
    // defaults). A non-empty snapshot AFTER takeover applies too, so
    // a record added on another device shows without a reload. A feed
    // error only settles the auto-sync guard;
    // main_store keeps showing.
    const markFeesFeedSettled = (field: FeesSplitField) => {
      feesFeedSettledRef.current[field] = true;
      if (feesFeedSettledRef.current.feeTypes && feesFeedSettledRef.current.feeStructures) {
        hasLoadedFeesCollectionsRef.current = true;
      }
      maybeSetHydrated();
    };

    const startFeesFeeds = () => {
      if (cancelled) return;
      stopFeesFeeds();
      (['feeTypes', 'feeStructures'] as FeesSplitField[]).forEach((field) => {
        const unsub = onSnapshot(
          feesCollectionRef(field),
          (snapshot) => {
            if (cancelled) return;
            const docs = snapshot.docs.map((d) => {
              const data = d.data() as any;
              return { ...data, id: (data as any).id || d.id };
            });
            lastCollectionFeesRef.current[field] = docs;
            markFeesFeedSettled(field);
            if (docs.length === 0 && feesFromCollectionRef.current) {
              applyRemoteData({ [field]: [] }, { fromFeesCollection: true });
            } else if (feesFromCollectionRef.current) {
              // Post-takeover non-empty snapshot: tryFeesTakeover()
              // returns true at once once the flag is on, so without
              // this branch the new docs would never reach state.
              // (feeTypes keeps its non-empty hydrate rule inside
              // applyFeesFieldFromRemote — an empty list never wipes
              // the seeded defaults; this branch only sees non-empty.)
              applyRemoteData({ [field]: docs }, { fromFeesCollection: true });
            } else if (!tryFeesTakeover()) {
              void backfillFeesOnce(field);
            }
          },
          (error) => {
            if (cancelled) return;
            console.warn('Fees collection snapshot listener notice:', error?.message || error);
            // Fallback stays in place: main_store fees keep showing.
            markFeesFeedSettled(field);
          }
        );
        feesUnsubscribes.push(unsub);
      });
    };

    // Job 6 read-switch: the remarks collection feed. Same shape as
    // Job 1's notices feed — once it delivers docs covering every
    // confirmed main_store record it becomes the read source; an empty
    // snapshot before that means the backfill has not run yet, so
    // main_store stays in place (fallback) and the backfill runs. An
    // empty snapshot AFTER docs existed means every remark was cleared
    // — that empty list applies for real. A feed error only settles
    // the auto-sync guard; main_store keeps showing.
    const markRemarksFeedSettled = () => {
      remarksFeedSettledRef.current = true;
      hasLoadedRemarksCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startRemarksFeed = () => {
      if (cancelled) return;
      stopRemarksFeed();
      remarksUnsubscribe = onSnapshot(
        remarksCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as RemarkRecord;
            return { ...data, studentId: data.studentId || d.id.split('__')[0], examId: data.examId || d.id.split('__')[1] };
          });
          lastCollectionRemarksRef.current = docs;
          markRemarksFeedSettled();
          if (docs.length > 0) {
            // Take over only when the collection holds every remark the
            // confirmed main_store list knows — a partial collection
            // (backfill still running) must not hide the rest. Queued
            // local remarks survive via preserveQueuedPayloads, so the
            // check uses the confirmed list, not local state.
            const remarkKey = (r: any) => fieldKeyFn('remarks')(r);
            const knownIds = new Set(((lastConfirmedRef.current['remarks'] || []) as RemarkRecord[]).map((r) => remarkKey(r)));
            const colIds = new Set(docs.map((d) => remarkKey(d)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (complete) {
              remarksFromCollectionRef.current = true;
              applyRemoteData({ remarks: docs }, { fromRemarksCollection: true });
            } else {
              void backfillRemarksOnce();
            }
          } else if (remarksFromCollectionRef.current) {
            applyRemoteData({ remarks: [] }, { fromRemarksCollection: true });
          } else {
            void backfillRemarksOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Remarks collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store remarks keep showing.
          markRemarksFeedSettled();
        }
      );
    };

    // Job 7 read-switch: the promotionHistory collection feed. Same
    // shape as Job 1's notices feed — once it delivers docs covering
    // every confirmed main_store record it becomes the read source;
    // an empty snapshot before that means the backfill has not run
    // yet, so main_store stays in place (fallback) and the backfill
    // runs. An empty snapshot AFTER docs existed means every record
    // was cleared — that empty list applies for real. A feed error
    // only settles the auto-sync guard; main_store keeps showing.
    const markPromotionHistoryFeedSettled = () => {
      promotionHistoryFeedSettledRef.current = true;
      hasLoadedPromotionHistoryCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startPromotionHistoryFeed = () => {
      if (cancelled) return;
      stopPromotionHistoryFeed();
      promotionHistoryUnsubscribe = onSnapshot(
        promotionHistoryCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as PromotionHistoryRecord;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionPromotionHistoryRef.current = docs;
          markPromotionHistoryFeedSettled();
          if (docs.length > 0) {
            // Take over only when the collection holds every record
            // the confirmed main_store list knows — a partial
            // collection (backfill still running) must not hide the
            // rest. Queued local records survive via
            // preserveQueuedPayloads, so the check uses the
            // confirmed list, not local state.
            const knownIds = new Set(((lastConfirmedRef.current['promotionHistory'] || []) as PromotionHistoryRecord[]).map((r) => String(r.id)));
            const colIds = new Set(docs.map((d) => String(d.id)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (complete) {
              promotionHistoryFromCollectionRef.current = true;
              applyRemoteData({ promotionHistory: docs }, { fromPromotionHistoryCollection: true });
            } else {
              void backfillPromotionHistoryOnce();
            }
          } else if (promotionHistoryFromCollectionRef.current) {
            applyRemoteData({ promotionHistory: [] }, { fromPromotionHistoryCollection: true });
          } else {
            void backfillPromotionHistoryOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Promotion collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store promotionHistory keeps showing.
          markPromotionHistoryFeedSettled();
        }
      );
    };

    // Job 8 read-switch: the leaves collection feed. Once it delivers
    // docs it becomes the read source (leavesFromCollectionRef); an
    // empty snapshot before that means the backfill has not run yet, so
    // main_store leaves stay in place (fallback) and the backfill
    // runs. An empty snapshot AFTER docs existed means every leave
    // was deleted — that empty list applies for real. A feed error
    // only settles the auto-sync guard; main_store keeps showing.
    const markLeavesFeedSettled = () => {
      hasLoadedLeavesCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startLeavesFeed = () => {
      if (cancelled) return;
      stopLeavesFeed();
      leavesUnsubscribe = onSnapshot(
        staffLeavesCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as StaffLeaveRecord;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionLeavesRef.current = docs;
          markLeavesFeedSettled();
          if (docs.length > 0) {
            // Take over only when the collection holds every leave the
            // confirmed main_store list knows — a partial collection
            // (backfill still running) must not hide the rest. Queued
            // local leaves survive via preserveQueuedPayloads, so the
            // check uses the confirmed list, not local state.
            const knownIds = new Set(((lastConfirmedRef.current['staffLeaves'] || []) as StaffLeaveRecord[]).map((r) => String(r.id)));
            const colIds = new Set(docs.map((d) => String(d.id)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (complete) {
              leavesFromCollectionRef.current = true;
              applyRemoteData({ staffLeaves: docs }, { fromStaffLeavesCollection: true });
            } else {
              void backfillLeavesOnce();
            }
          } else if (leavesFromCollectionRef.current) {
            applyRemoteData({ staffLeaves: [] }, { fromStaffLeavesCollection: true });
          } else {
            void backfillLeavesOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Leaves collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store leaves keep showing.
          markLeavesFeedSettled();
        }
      );
    };

    // Job 10 read-switch: the transactions collection feed. Once it
    // delivers docs covering every confirmed main_store transaction it
    // becomes the read source (transactionsFromCollectionRef); an empty
    // snapshot before that means the backfill has not run yet, so
    // main_store transactions stay in place (fallback) and the
    // backfill runs. An empty snapshot AFTER docs existed means every
    // transaction was deleted — that empty list applies for real. A
    // feed error only settles the auto-sync guard; main_store keeps
    // showing. AFTER takeover, every non-empty snapshot applies — a
    // fee collected on another device must appear without a reload —
    // the completeness gate only guards the FIRST takeover, never
    // later snapshots (the Job 3/Job 5 bug: their feed handlers only
    // applied at takeover).
    const markTransactionsFeedSettled = () => {
      hasLoadedTransactionsCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startTransactionsFeed = () => {
      if (cancelled) return;
      stopTransactionsFeed();
      transactionsUnsubscribe = onSnapshot(
        transactionsCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as FinanceTransaction;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionTransactionsRef.current = docs;
          markTransactionsFeedSettled();
          if (docs.length > 0) {
            // Take over only when the collection holds every
            // transaction the confirmed main_store list knows — a
            // partial collection (backfill still running) must not
            // hide the rest. Queued local transactions survive via
            // preserveQueuedPayloads, so the check uses the
            // confirmed list, not local state. Once taken over,
            // later snapshots apply as-is (see the comment above).
            const knownIds = new Set(((lastConfirmedRef.current['transactions'] || []) as FinanceTransaction[]).map((r) => String(r.id)));
            const colIds = new Set(docs.map((d) => String(d.id)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (transactionsFromCollectionRef.current || complete) {
              transactionsFromCollectionRef.current = true;
              applyRemoteData({ transactions: docs }, { fromTransactionsCollection: true });
            } else {
              void backfillTransactionsOnce();
            }
          } else if (transactionsFromCollectionRef.current) {
            applyRemoteData({ transactions: [] }, { fromTransactionsCollection: true });
          } else {
            void backfillTransactionsOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Transactions collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store transactions keep showing.
          markTransactionsFeedSettled();
        }
      );
    };

    // Job 11 read-switch: the marks collection feed. Once it delivers
    // docs covering every confirmed main_store mark it becomes the
    // read source (marksFromCollectionRef); an empty snapshot before
    // that means the backfill has not run yet, so main_store marks
    // stay in place (fallback) and the backfill runs. An empty
    // snapshot AFTER docs existed means every mark was deleted — that
    // empty list applies for real. AFTER takeover, every non-empty
    // snapshot applies — a mark changed on another device must appear
    // without a reload — the completeness gate only guards the FIRST
    // takeover, never later snapshots (the Job 3 / Job 5 bug: their
    // feed handlers only applied at takeover). A feed error only
    // settles the auto-sync guard; main_store keeps showing.
    const markMarksFeedSettled = () => {
      marksFeedSettledRef.current = true;
      hasLoadedMarksCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startMarksFeed = () => {
      if (cancelled) return;
      stopMarksFeed();
      marksUnsubscribe = onSnapshot(
        marksCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as MarkRecord;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionMarksRef.current = docs;
          markMarksFeedSettled();
          if (docs.length > 0) {
            // Take over only when the collection holds every mark the
            // confirmed main_store list knows — a partial collection
            // (backfill still running, 6 batches for 2,601 records)
            // must not hide the rest. Queued local marks survive via
            // preserveQueuedPayloads, so the check uses the
            // confirmed list, not local state. Once taken over,
            // later snapshots apply as-is (see the comment above).
            const knownIds = new Set(((lastConfirmedRef.current['marks'] || []) as MarkRecord[]).map((r) => String(r.id)));
            const colIds = new Set(docs.map((d) => String(d.id)));
            const complete = [...knownIds].every((id) => colIds.has(id));
            if (marksFromCollectionRef.current || complete) {
              marksFromCollectionRef.current = true;
              applyRemoteData({ marks: docs }, { fromMarksCollection: true });
            } else {
              void backfillMarksOnce();
            }
          } else if (marksFromCollectionRef.current) {
            applyRemoteData({ marks: [] }, { fromMarksCollection: true });
          } else {
            void backfillMarksOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Marks collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store marks keep showing.
          markMarksFeedSettled();
        }
      );
    };

    // Job 12 read-switch: the students collection feed. Same shape as
    // Job 1's notices feed — once it delivers docs covering every
    // confirmed main_store record it becomes the read source; an empty
    // snapshot before that means the backfill has not run yet, so
    // main_store stays in place (fallback) and the backfill runs. An
    // empty snapshot AFTER docs existed means every student was
    // deleted — that empty list applies for real. A feed error only
    // settles the auto-sync guard; main_store keeps showing.
    const markStudentsFeedSettled = () => {
      hasLoadedStudentsCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startStudentsFeed = () => {
      if (cancelled) return;
      stopStudentsFeed();
      studentsUnsubscribe = onSnapshot(
        studentsCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as Student;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionStudentsRef.current = docs;
          markStudentsFeedSettled();
          if (docs.length > 0) {
            if (studentsFromCollectionRef.current) {
              // Job 12: AFTER takeover the collection is the source, so
              // EVERY later snapshot applies — a record added on another
              // device appears without a reload, and a record deleted
              // there disappears too. (Job 3/5 only applied at takeover;
              // Job 7/8 re-check completeness each time, which leaves a
              // cross-device delete visible until reload. Firestore
              // snapshots are consistent, so a missing doc here means a
              // real delete; a record whose collection leg failed
              // elsewhere is rescued by the straggler backfill in
              // applyRemoteData.)
              applyRemoteData({ students: docs }, { fromStudentsCollection: true });
            } else {
              // Take over only when the collection holds every student
              // the confirmed main_store list knows — a partial
              // collection (backfill still running) must not hide the
              // rest. Queued local students survive via
              // preserveQueuedPayloads, so the check uses the
              // confirmed list, not local state.
              const knownIds = new Set(((lastConfirmedRef.current['students'] || []) as Student[]).map((s) => String(s.id)));
              const colIds = new Set(docs.map((d) => String(d.id)));
              const complete = [...knownIds].every((id) => colIds.has(id));
              if (complete) {
                studentsFromCollectionRef.current = true;
                applyRemoteData({ students: docs }, { fromStudentsCollection: true });
              } else {
                void backfillStudentsOnce();
              }
            }
          } else if (studentsFromCollectionRef.current) {
            applyRemoteData({ students: [] }, { fromStudentsCollection: true });
          } else {
            void backfillStudentsOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Students collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store students keep showing.
          markStudentsFeedSettled();
        }
      );
    };

    // Job 15 read-switch: the teachers + users collection feeds. Same
    // shape as Job 12's students feed, but the two collections take
    // over TOGETHER — users-cleaning needs the teachers list, so one
    // collection alone must never become the source. Takeover only
    // when BOTH hold every confirmed main_store record; an empty
    // snapshot before that means the backfill has not run yet, so
    // main_store stays in place (fallback) and the backfill runs. An
    // empty snapshot AFTER takeover applies for real (every teacher /
    // login deleted). A feed error only settles the auto-sync guard;
    // main_store keeps showing.
    const markStaffFeedSettled = () => {
      hasLoadedStaffCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startStaffFeed = () => {
      if (cancelled) return;
      stopStaffFeed();
      let teachersDocs: AcademicTeacher[] | null = null;
      let usersDocs: AppUser[] | null = null;
      const maybeTakeover = () => {
        if (teachersDocs === null || usersDocs === null) return;
        lastCollectionTeachersRef.current = teachersDocs;
        lastCollectionUsersRef.current = usersDocs;
        markStaffFeedSettled();
        if (staffFromCollectionRef.current) {
          // AFTER takeover every snapshot applies — a record added on
          // another device appears without a reload, and a record
          // deleted there disappears too.
          applyRemoteData({ teachers: teachersDocs, users: usersDocs }, { fromStaffCollection: true });
        } else {
          // Take over only when BOTH collections hold every record
          // the confirmed main_store lists know — a partial
          // collection (backfill still running) must not hide the
          // rest. Queued local staff survive via preserveQueuedPayloads,
          // so the check uses the confirmed lists, not local state.
          const knownTeacherIds = new Set(((lastConfirmedRef.current['teachers'] || []) as AcademicTeacher[]).map((t) => String(t.id)));
          const knownUserIds = new Set(((lastConfirmedRef.current['users'] || []) as AppUser[]).map((u) => String(u.id)));
          const colTeacherIds = new Set(teachersDocs.map((d) => String(d.id)));
          const colUserIds = new Set(usersDocs.map((d) => String(d.id)));
          const complete = [...knownTeacherIds].every((id) => colTeacherIds.has(id)) && [...knownUserIds].every((id) => colUserIds.has(id));
          if (complete) {
            staffFromCollectionRef.current = true;
            applyRemoteData({ teachers: teachersDocs, users: usersDocs }, { fromStaffCollection: true });
          } else {
            void backfillStaffOnce();
          }
        }
      };
      staffTeachersUnsubscribe = onSnapshot(
        teachersCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          teachersDocs = snapshot.docs.map((d) => {
            const data = d.data() as AcademicTeacher;
            return { ...data, id: (data as any).id || d.id };
          });
          maybeTakeover();
        },
        (error) => {
          if (cancelled) return;
          console.warn('Teachers collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store teachers keep showing.
          markStaffFeedSettled();
        }
      );
      staffUsersUnsubscribe = onSnapshot(
        usersCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          usersDocs = snapshot.docs.map((d) => {
            const data = d.data() as AppUser;
            return { ...data, id: (data as any).id || d.id };
          });
          maybeTakeover();
        },
        (error) => {
          if (cancelled) return;
          console.warn('Users collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store users keep showing.
          markStaffFeedSettled();
        }
      );
    };

    // Job 13 read-switch: the trash collection feed. Same shape as
    // Job 1's notices feed, with one stricter rule — takeover needs
    // every confirmed main_store id present in the collection, and an
    // extra collection doc shows only when its record is NOT in the
    // matching active list (see trashCollectionTakeoverList): a
    // non-super-admin restore/permanent-delete cannot deleteDoc the
    // trash doc, so the collection can hold an orphan main_store no
    // longer has — the orphan stays hidden, so a restored record never
    // shows as trashed again. The old exact-match gate refused takeover
    // for ANY extra doc, so it could never heal a main_store entry lost
    // by two concurrent deletes (MDR-T013, 30 Nov 2026 audit); the
    // superset rule heals those. On a failed gate the feed relinquishes
    // a previous takeover and re-applies the confirmed main_store list,
    // so a restored record reappears without waiting for the next
    // main_store snapshot. An empty snapshot before takeover means the
    // backfill has not run yet, so main_store stays in place
    // (fallback) and the backfill runs. An empty snapshot AFTER docs
    // existed means every trash entry was cleared — that empty list
    // applies for real. A feed error only settles the auto-sync guard;
    // main_store keeps showing. Every complete non-empty snapshot
    // applies (Job 7/Job 8 lesson) — a record trashed later on
    // another device appears without a reload.
    const markTrashFeedSettled = () => {
      trashFeedSettledRef.current = true;
      hasLoadedTrashCollectionRef.current = true;
      maybeSetHydrated();
    };

    const startTrashFeed = () => {
      if (cancelled) return;
      stopTrashFeed();
      trashUnsubscribe = onSnapshot(
        trashCollectionRef(),
        (snapshot) => {
          if (cancelled) return;
          const docs = snapshot.docs.map((d) => {
            const data = d.data() as TrashItem;
            return { ...data, id: (data as any).id || d.id };
          });
          lastCollectionTrashRef.current = docs;
          markTrashFeedSettled();
          if (docs.length > 0) {
            applyTrashTakeover(docs);
          } else if (trashFromCollectionRef.current) {
            applyRemoteData({ trashBin: [] }, { fromTrashCollection: true });
          } else {
            void backfillTrashOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Trash collection snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store trashBin keeps showing.
          markTrashFeedSettled();
        }
      );
    };

    // Job 14 read-switch: the settings/main doc feed. Once it
    // delivers a doc with a schoolProfile it becomes the read source
    // for BOTH fields (settingsFromCollectionRef); a missing or
    // incomplete doc before that means the backfill has not run yet,
    // so main_store stays in place (fallback) and the backfill runs.
    // Every complete snapshot applies — not just the first — so a
    // profile edited later on another device appears without a
    // reload. A feed error only settles the auto-sync guard;
    // main_store keeps showing.
    const startSettingsFeed = () => {
      if (cancelled) return;
      stopSettingsFeed();
      settingsUnsubscribe = onSnapshot(
        settingsDocRef(),
        (snapshot) => {
          if (cancelled) return;
          const data = snapshot.exists() ? (snapshot.data() as any) : null;
          lastCollectionSettingsRef.current = data;
          hasLoadedSettingsCollectionRef.current = true;
          maybeSetHydrated();
          // Attendance-cleanup marker (28 Nov 2026): the Backup Hub
          // cleanup action writes attendanceClearedAt to this doc;
          // every device clears its own local attendance mirrors
          // (student + staff) once on seeing it.
          const clearMarker = (data as any)?.attendanceClearedAt;
          if (typeof clearMarker === 'number' && clearMarker > 0) {
            try { applyAttendanceClearMarker(clearMarker); } catch (err: any) { console.warn('Attendance clear-marker notice:', err?.message || err); }
          }
          const payload = settingsDocToRemoteData(data);
          if (payload.schoolProfile) {
            // Completeness gate: the settings doc exists with a
            // profile, so it is the read source for both fields from
            // now on — and every later snapshot applies too.
            settingsFromCollectionRef.current = true;
            applyRemoteData(payload, { fromSettingsCollection: true });
          } else if (settingsFromCollectionRef.current) {
            // The settings doc was deleted after takeover (super
            // admin only) — fall back to main_store instead of
            // blanking the profile, and copy it back into settings.
            settingsFromCollectionRef.current = false;
            void backfillSettingsOnce();
          } else {
            void backfillSettingsOnce();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Settings snapshot listener notice:', error?.message || error);
          // Fallback stays in place: main_store settings keep showing.
          hasLoadedSettingsCollectionRef.current = true;
          maybeSetHydrated();
        }
      );
    };

    const markAttendanceFeedSettled = (field: AttendanceSplitField) => {
      attendanceFeedSettledRef.current[field] = true;
      if (attendanceFeedSettledRef.current.dailyStudentAttendance && attendanceFeedSettledRef.current.dailyStaffAttendance) {
        hasLoadedAttendanceCollectionsRef.current = true;
      }
      maybeSetHydrated();
    };

    // Job 9 read-switch: the attendance collection feeds. Once a feed
    // delivers a complete list it becomes the read source — BOTH
    // fields switch together on one flag, so a main_store list never
    // applies for one field while the other already reads from its
    // collection. An empty snapshot before that means the backfill has
    // not run yet, so main_store attendance stays in place (fallback)
    // and the backfill runs. An empty snapshot AFTER docs existed
    // applies as an empty MERGE — a no-op for the register, never a
    // wipe. Every non-empty snapshot applies, before AND after
    // takeover (Job 3 / Job 5 lesson): a record added later on another
    // device merges in without a reload. A feed error only settles
    // the auto-sync guard; main_store keeps showing.
    const startAttendanceFeeds = () => {
      if (cancelled) return;
      stopAttendanceFeeds();
      (['dailyStudentAttendance', 'dailyStaffAttendance'] as AttendanceSplitField[]).forEach((field) => {
        const unsub = onSnapshot(
          attendanceCollectionRef(field),
          (snapshot) => {
            if (cancelled) return;
            const docs = snapshot.docs.map((d) => {
              const data = d.data() as any;
              return { ...data, id: (data as any).id || d.id };
            });
            lastCollectionAttendanceRef.current[field] = docs;
            markAttendanceFeedSettled(field);
            if (docs.length > 0) {
              // Take over only when the collection holds every record
              // the confirmed main_store list knows — a partial
              // collection (backfill still running) must not hide the
              // rest. The check uses the confirmed (merged) list, so
              // a phone-local record not yet backfilled blocks
              // takeover instead of being hidden — the backfill then
              // copies it into the collection.
              const knownIds = new Set(((lastConfirmedRef.current[field] || []) as any[]).map((r) => attendanceRecordKey(r)));
              const colIds = new Set(docs.map((d) => attendanceRecordKey(d)));
              const complete = [...knownIds].every((id) => colIds.has(id));
              if (complete) {
                attendanceFromCollectionRef.current = true;
                applyRemoteData({ [field]: docs }, { fromAttendanceCollection: true });
              } else {
                void backfillAttendanceOnce(field);
              }
            } else if (attendanceFromCollectionRef.current) {
              applyRemoteData({ [field]: [] }, { fromAttendanceCollection: true });
            } else {
              void backfillAttendanceOnce(field);
            }
          },
          (error) => {
            if (cancelled) return;
            console.warn('Attendance collection snapshot listener notice:', error?.message || error);
            // Fallback stays in place: main_store attendance keeps showing.
            markAttendanceFeedSettled(field);
          }
        );
        attendanceUnsubscribes.push(unsub);
      });
    };

    const startMainStoreFeed = () => {
      if (cancelled) return;
      stopActiveFeed();
      feedKindRef.current = 'main';
      // Job 1: signed-in sessions also listen on the new notices
      // collection (the read-switch). Public sessions never start it —
      // they read notices from the public_portal document instead.
      startNoticesFeed();
      // Guardian automation Flow 1 (4 Dec 2026): same for the admission
      // applications collection — the office screens read the shared
      // service store, which the feed keeps in sync with the cloud.
      // Public sessions never start it (they cannot read the
      // collection; the public form posts to /api/admission/apply).
      startAdmissionApplicationsCloudSync();
      // Guardian automation Flows 2–4 (5 Dec 2026): same for the
      // guardian inbox + TrxID claims collections. Public (PIN)
      // sessions never start them — they cannot read the collections;
      // guardians on their own phones are reached by WhatsApp/SMS.
      startGuardianMessagesCloudSync();
      startTrxSubmissionsCloudSync();
      // Job 2: same for the three schedule collections.
      startScheduleFeeds();
      // Job 3: same for the three classes collections.
      startClassesFeeds();
      // Job 4: same for the six academic collections.
      startAcademicFeeds();
      // Job 5: same for the two fees collections.
      startFeesFeeds();
      // Job 6: same for the remarks collection.
      startRemarksFeed();
      // Job 7: same for the promotionHistory collection.
      startPromotionHistoryFeed();
      // Job 8: same for the staffLeaves collection.
      startLeavesFeed();
      // Job 10: same for the transactions collection.
      startTransactionsFeed();
      // Job 11: same for the marks collection.
      startMarksFeed();
      // Job 12: same for the students collection.
      startStudentsFeed();
      // Job 15: same for the teachers + users collections (together).
      startStaffFeed();

      // Job 13: same for the trash collection.
      startTrashFeed();

      // Job 14: same for the settings doc.
      startSettingsFeed();

      // Job 9: same for the two attendance collections.
      startAttendanceFeeds();
      // Job 16 (30 Nov 2026): no main_store listener anymore — the
      // 15 collection feeds above are the only remote source, and
      // cloudHydrated is set from applyRemoteData once they all
      // settle. main_store stays as a frozen backup, never read.
    };

    const startPublicFeed = () => {
      if (cancelled) return;
      stopActiveFeed();
      feedKindRef.current = 'public';
      const publicDocRef = doc(db, 'institution', 'public_portal');
      let fellBack = false;

      // If the public document is missing (not created yet) or unreadable,
      // fall back to the previous behaviour so the portal never breaks.
      const fallbackToMainStore = () => {
        if (cancelled || fellBack) return;
        fellBack = true;
        startMainStoreFeed();
      };

      // Read-reduce batch 2 (13 Dec 2026): no one-off getDoc beside
      // the listener — it read the same public_portal doc a second
      // time on every public load. The listener's first snapshot
      // covers apply + missing-doc fallback + permission fallback.
      activeUnsubscribe = onSnapshot(
        publicDocRef,
        (snapshot) => {
          if (cancelled) return;
          if (snapshot.exists()) {
            applyRemoteData(snapshot.data());
          } else {
            fallbackToMainStore();
          }
        },
        (error) => {
          if (cancelled) return;
          console.warn('Public portal snapshot listener notice:', error?.message || error);
          if (error?.code === 'permission-denied') {
            fallbackToMainStore();
          } else {
            setCloudStatus('offline');
          }
        }
      );
    };

    // A saved app-level session (Firebase or local portal login) counts as
    // signed in for data purposes — those users keep the full store feed.
    const hasLocalAppSession = () => {
      try {
        return !!(
          localStorage.getItem('madrasha_active_auth_session') ||
          localStorage.getItem('madrasha_active_app_user_id')
        );
      } catch {
        return false;
      }
    };

    const startInitialFeed = () => {
      if (cancelled || feedKindRef.current !== 'none') return;
      if (hasLocalAppSession()) {
        startMainStoreFeed();
      } else {
        startPublicFeed();
      }
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (cancelled) return;
      if (user) {
        // Signed in at boot, or signing in after an anonymous start:
        // switch to (or stay on) the full store feed.
        if (feedKindRef.current !== 'main') {
          startMainStoreFeed();
        }
      } else {
        startInitialFeed();
      }
    });

    // Safety net: if Firebase Auth state never resolves, start with the
    // same decision a logged-out visitor would get; a later sign-in still
    // switches the feed via the auth listener above.
    const safetyTimer = setTimeout(startInitialFeed, 3000);

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
      unsubscribeAuth();
      stopActiveFeed();
    };
  }, []);

  // First-snapshot backstop (Nov 2026 stale-flash fix, re-tuned
  // 3 Nov 2026): the old 6 s timer cried 'unavailable' while a ~2.5 MB
  // main_store snapshot was merely still downloading on a slow mobile
  // connection. The panel now appears only on a real listener error
  // (wired above) or when 30 s pass with still no snapshot — long
  // enough for the big doc on a slow connection, still bounded so a
  // hung feed never spins forever. Never stale rows: the panel (with
  // retry = reload) is the only non-spinner state before hydration.
  useEffect(() => {
    if (cloudHydrated) return;
    const t = setTimeout(() => setCloudHydrationTimedOut(true), 30000);
    return () => clearTimeout(t);
  }, [cloudHydrated]);

  // Boot server-contact probe (23 Dec 2026, phone yellow 30s+
  // after opening): the sync dot may go green on the saved copy
  // once the server has actually answered and the queue is empty,
  // without waiting for all 14 feed groups to settle. One server
  // read of the settings doc proves contact — a cache snapshot
  // cannot fake it, and permission-denied also proves the server
  // answered. Only for a signed-in session with a saved copy
  // (the only case the boot-green path applies to); retries
  // quietly while offline, stops on contact or hydration. This
  // never touches the write gate: writes still wait for
  // cloudHydrated (every feed settled) exactly as before.
  useEffect(() => {
    if (cloudHydrated || serverContact || !bootHasCacheRef.current) return;
    let hasSession = false;
    try {
      hasSession = !!(
        localStorage.getItem('madrasha_active_auth_session') ||
        localStorage.getItem('madrasha_active_app_user_id')
      );
    } catch { /* no session */ }
    if (!hasSession) return;
    let cancelled = false;
    const probe = async () => {
      try {
        await getDocFromServer(settingsDocRef());
        if (!cancelled) setServerContact(true);
      } catch (err: any) {
        if (!cancelled && err?.code === 'permission-denied') setServerContact(true);
      }
    };
    void probe();
    const t = setInterval(() => { void probe(); }, 15000);
    return () => { cancelled = true; clearInterval(t); };
  }, [cloudHydrated, serverContact]);

  // Phase 1 (sync hardening, 4 Nov 2026): the auto-sync is now a
  // DIFF/UNION-ONLY propagator. It compares each slice against the
  // last CONFIRMED server snapshot and union-writes only new/changed
  // records. It can NEVER shrink an array: deletions are absent from
  // the diff by construction and flow only through the delete writers.
  // Fields with queued payloads are skipped here — the retry owns
  // them. The old wholesale full-payload setDoc is gone: a stale
  // session holding old lists can no longer overwrite the cloud's
  // newer lists, and a public-feed session can never write at all
  // (guards below, unchanged from the 4 Nov clobber fix).
  useEffect(() => {
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      // Pure remote echo: nothing local to push, skip the diff.
      // If a local push was pending, this run's cleanup cancelled
      // its timer — fall through and reschedule it, never drop it.
      if (!localSyncDirtyRef.current) return;
    }

    // CRITICAL CLOUD PROTECTION: Never auto-sync until initial remote data status has resolved
    if (!hasLoadedRemoteRef.current) return;

    // 4 Nov 2026 CLOBBER GUARD: never auto-sync until the collections
    // have settled — the per-field flags below are the gate now
    // (Job 16: main_store is frozen, never read).

    // Phase 2 (public-data split): a session on the public feed must
    // never write back, signed in or not.
    if (feedKindRef.current === 'public') {
      return;
    }

    // Job 2: never auto-sync until the schedule collections have
    // delivered their first snapshot (or errored) — otherwise sync
    // could start on half-loaded schedule state. Explicit schedule
    // saves bypass this (confirmScheduleCloudSync writes directly),
    // and queued payloads preserve anything edited meanwhile.
    if (!hasLoadedScheduleCollectionsRef.current) return;

    // Job 3: never auto-sync until the classes collections have
    // delivered their first snapshot (or errored) — otherwise sync
    // could start on half-loaded classes state. Explicit classes
    // saves bypass this (confirmClassesCloudSync writes directly),
    // and queued payloads preserve anything edited meanwhile.
    if (!hasLoadedClassesCollectionsRef.current) return;
    // Job 4: never auto-sync until the academic collections have
    // delivered their first snapshot (or errored) — otherwise sync
    // could start on half-loaded academic state. Explicit academic
    // saves bypass this (the confirm*CloudSync writers write
    // directly), and queued payloads preserve anything edited
    // meanwhile.
    if (!hasLoadedAcademicCollectionsRef.current) return;
    // Job 5: never auto-sync until the fees collections have
    // delivered their first snapshot (or errored) — otherwise sync
    // could start on half-loaded fees state. Explicit fees saves
    // bypass this (confirmFeeStructures/TypesCloudSync write
    // directly), and queued payloads preserve anything edited
    // meanwhile.
    if (!hasLoadedFeesCollectionsRef.current) return;
    // Job 6: never auto-sync until the remarks collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded remarks state. Explicit remark
    // saves bypass this (confirmRemarksCloudSync writes directly),
    // and queued payloads preserve anything edited meanwhile.
    if (!hasLoadedRemarksCollectionRef.current) return;
    // Job 7: never auto-sync until the promotion collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded promotion state. Explicit promotion
    // saves bypass this (confirmPromotionHistoryCloudSync writes
    // directly), and queued payloads preserve anything edited meanwhile.
    if (!hasLoadedPromotionHistoryCollectionRef.current) return;
    // Job 8: never auto-sync until the leaves collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded leaves state. Explicit leave saves
    // bypass this (confirmLeavesCloudSync writes directly), and
    // queued payloads preserve anything edited meanwhile.
    if (!hasLoadedLeavesCollectionRef.current) return;
    // Job 10: never auto-sync until the transactions collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded transactions state. Explicit fee
    // saves bypass this (confirmFeeCloudSync writes directly), and
    // queued payloads preserve anything edited meanwhile.
    if (!hasLoadedTransactionsCollectionRef.current) return;
    // Job 11: never auto-sync until the marks collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded marks state. Explicit marks saves
    // bypass this (confirmMarksCloudSync writes directly), and
    // queued payloads preserve anything edited meanwhile.
    if (!hasLoadedMarksCollectionRef.current) return;
    // Job 12: never auto-sync until the students collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded students state. Explicit students
    // saves bypass this (confirmStudentsCloudSync writes directly),
    // and queued payloads preserve anything edited meanwhile.
    if (!hasLoadedStudentsCollectionRef.current) return;
    // Job 15: never auto-sync until the staff collections have
    // delivered their first snapshots (or errored) — otherwise sync
    // could start on half-loaded staff state. Explicit staff saves
    // bypass this (confirmStaffCloudSync writes directly), and queued
    // payloads preserve anything edited meanwhile.
    if (!hasLoadedStaffCollectionRef.current) return;

    // Job 13: never auto-sync until the trash collection has
    // delivered its first snapshot (or errored) — otherwise sync
    // could start on half-loaded trash state. Explicit delete/trash
    // saves bypass this (confirmDeleteRecordsCloudSync and
    // confirmTrashOpCloudSync write directly), and queued payloads
    // preserve anything edited meanwhile.
    if (!hasLoadedTrashCollectionRef.current) return;

    // Job 14: never auto-sync until the settings doc has delivered
    // its first snapshot (or errored) — otherwise sync could start
    // on half-loaded settings state. Explicit profile/switch saves
    // bypass this (they write directly), and queued payloads
    // preserve anything edited meanwhile.
    if (!hasLoadedSettingsCollectionRef.current) return;

    // Job 9: never auto-sync until the attendance collections have
    // delivered their first snapshot (or errored) — otherwise sync
    // could start on half-loaded attendance state. Explicit
    // attendance saves bypass this (confirmAttendanceCloudSync /
    // confirmStaffAttendanceCloudSync write directly), and queued
    // payloads preserve anything edited meanwhile.
    if (!hasLoadedAttendanceCollectionsRef.current) return;

    setCloudStatus('syncing');
    localSyncDirtyRef.current = true;

    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);

    syncTimeoutRef.current = setTimeout(async () => {
      // Fire-time re-validation (belt & braces): the scheduled closure
      // may predate the main feed, so re-check before any write.
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedStudentsCollectionRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current || !hasLoadedLeavesCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedTransactionsCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current || !hasLoadedMarksCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current || !hasLoadedTrashCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current || !hasLoadedSettingsCollectionRef.current) return;
      if (feedKindRef.current === 'public' || !hasLoadedScheduleCollectionsRef.current || !hasLoadedAcademicCollectionsRef.current || !hasLoadedClassesCollectionsRef.current || !hasLoadedFeesCollectionsRef.current || !hasLoadedRemarksCollectionRef.current || !hasLoadedPromotionHistoryCollectionRef.current || !hasLoadedAttendanceCollectionsRef.current) return;
      localSyncDirtyRef.current = false;
      try {
        const { wrote, failedFields } = await pushDiffToCloud();
        if (wrote) {
          // The public portal is derived from CONFIRMED cloud state
          // (fresh getDoc), never from local state — so a degraded or
          // unconfirmed local state can no longer propagate to the
          // public document the way the 11:17 payload did.
          schedulePortalRebuild();
        }
        if (failedFields.length > 0) {
          // Failed deltas are queued as payloads by pushDiffToCloud;
          // the error status + queue badge carry the retry story.
          setCloudStatus('error');
        } else {
          setCloudStatus('connected');
          setCloudLastSynced(new Date().toLocaleTimeString());
          // Phase 3: first confirmed write of the day also drops an
          // automatic daily cloud snapshot (fire-and-forget; the
          // function guards date, auth, and degraded state itself).
          void maybeCreateDailyCloudSnapshot(adminEmail).catch(() => {});
        }
      } catch (err: any) {
        console.warn('Failed to sync changes to Firestore:', err?.message || err);
        if (err?.code === 'permission-denied') {
          setCloudStatus('error');
        } else {
          setCloudStatus('offline');
        }
      }
    }, 1200);

    return () => {
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
    };
  }, [schoolProfile, students, subjects, teachers, classSubjectAssignments, teacherSubjectAssignments, classTeacherAssignments, exams, examSubjectAssignments, marks, remarks, classes, academicYears, sections, transactions, feeStructures, feeTypes, trashBin, promotionHistory, users, notices, staffLeaves, dailyStudentAttendance, dailyStaffAttendance, classRoutines, syllabusItems, calendarEvents, markEntryEnabled, currentUser, isAdmin, authUser, adminEmail]);

  // Offline LocalStorage updates
  useEffect(() => {
    localStorage.setItem('schoolProfile', JSON.stringify(schoolProfile));
  }, [schoolProfile]);

  // Admin mark-entry switch persists locally too, so a reload before
  // the first snapshot echo never silently re-opens a closed gate.
  useEffect(() => {
    localStorage.setItem('markEntryEnabled', JSON.stringify(markEntryEnabled));
  }, [markEntryEnabled]);

  useEffect(() => {
    localStorage.setItem('academicYears', JSON.stringify(academicYears));
  }, [academicYears]);

  useEffect(() => {
    localStorage.setItem('classes', JSON.stringify(classes));
  }, [classes]);

  useEffect(() => {
    localStorage.setItem('sections', JSON.stringify(sections));
  }, [sections]);

  useEffect(() => {
    localStorage.setItem('madrasha_transactions', JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem('madrasha_fee_structures', JSON.stringify(feeStructures));
  }, [feeStructures]);

  useEffect(() => {
    localStorage.setItem('madrasha_fee_types', JSON.stringify(feeTypes));
  }, [feeTypes]);

  useEffect(() => {
    localStorage.setItem('madrasha_trash_bin', JSON.stringify(trashBin));
  }, [trashBin]);

  useEffect(() => {
    localStorage.setItem('madrasha_promotion_history', JSON.stringify(promotionHistory));
  }, [promotionHistory]);

  useEffect(() => {
    localStorage.setItem('students', JSON.stringify(students));
  }, [students]);

  useEffect(() => {
    localStorage.setItem('subjects', JSON.stringify(subjects));
  }, [subjects]);

  useEffect(() => {
    localStorage.setItem('teachers', JSON.stringify(teachers));
  }, [teachers]);

  useEffect(() => {
    try { localStorage.setItem('madrasah_staff_leaves', JSON.stringify(staffLeaves)); } catch {}
  }, [staffLeaves]);

  // Sync bridge for the local-first services: whenever attendance or
  // schedule data is written through dailyAttendanceService /
  // academicScheduleService (all existing UI uses those services), mirror
  // the new data into shared state. That single state change is what makes
  // the debounced Firestore auto-sync above carry attendance, routines,
  // syllabus and calendar to the cloud — and into backups. Reads here use
  // the raw storage values so the bridge never triggers the services'
  // first-run seed data as a side effect.
  useEffect(() => {
    const readStoredArray = (key: string): any[] => {
      try {
        const saved = localStorage.getItem(key);
        const parsed = saved ? JSON.parse(saved) : null;
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };
    const pullFromServices = () => {
      setDailyStudentAttendance(dailyAttendanceService.getAllStudentRecords());
      setDailyStaffAttendance(dailyAttendanceService.getAllStaffRecords());
      setClassRoutines(readStoredArray('madrasha_academic_routines_v1'));
      setSyllabusItems(readStoredArray('madrasha_academic_syllabus_v1'));
      setCalendarEvents(readStoredArray('madrasha_academic_calendar_v1'));
    };
    const unsubscribeAttendance = dailyAttendanceService.subscribe(pullFromServices);
    const unsubscribeSchedule = academicScheduleService.subscribe(pullFromServices);
    return () => {
      unsubscribeAttendance();
      unsubscribeSchedule();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('classSubjectAssignments', JSON.stringify(classSubjectAssignments));
  }, [classSubjectAssignments]);

  useEffect(() => {
    localStorage.setItem('teacherSubjectAssignments', JSON.stringify(teacherSubjectAssignments));
  }, [teacherSubjectAssignments]);

  useEffect(() => {
    localStorage.setItem('classTeacherAssignments', JSON.stringify(classTeacherAssignments));
  }, [classTeacherAssignments]);

  useEffect(() => {
    localStorage.setItem('exams', JSON.stringify(exams));
  }, [exams]);

  useEffect(() => {
    localStorage.setItem('examSubjectAssignments', JSON.stringify(examSubjectAssignments));
  }, [examSubjectAssignments]);

  // Debounced (24 Dec 2026): stringifying all ~4k marks (~1MB) into
  // localStorage on every marks change froze typing after each save
  // and each snapshot echo. The pending-payload queue — the actual
  // data-safety record — still writes synchronously on save; this
  // cache only speeds the next boot, and pagehide flushes it.
  useEffect(() => {
    if (marksCacheTimerRef.current) clearTimeout(marksCacheTimerRef.current);
    marksCacheTimerRef.current = setTimeout(() => {
      marksCacheTimerRef.current = null;
      try { localStorage.setItem('marks', JSON.stringify(marksRef.current)); } catch {}
    }, 1000);
  }, [marks]);
  useEffect(() => {
    const flushMarksCache = () => {
      if (!marksCacheTimerRef.current) return;
      clearTimeout(marksCacheTimerRef.current);
      marksCacheTimerRef.current = null;
      try { localStorage.setItem('marks', JSON.stringify(marksRef.current)); } catch {}
    };
    window.addEventListener('pagehide', flushMarksCache);
    return () => window.removeEventListener('pagehide', flushMarksCache);
  }, []);

  useEffect(() => {
    localStorage.setItem('remarks', JSON.stringify(remarks));
  }, [remarks]);

  useEffect(() => {
    localStorage.setItem('language', language);
  }, [language]);

  // MULTI-STORE PERSISTENCE & AUTO-RESURRECTION GUARDIAN
  // 1. On Mount: Request persistent browser storage & Auto-Resurrect if Chrome clear data occurred
  useEffect(() => {
    // Request persistent storage from browser to prevent eviction
    requestPersistentStorage().catch(err => console.warn('[Storage] Persist request notice:', err));

    // Check if auto-resurrection from IndexedDB Vault or Cloud Firestore is needed
    resurrectDataIfEmpty().then((res) => {
      if (res.resurrected && res.restoredPayload) {
        const p = res.restoredPayload;
        if (p.schoolProfile) setSchoolProfile(p.schoolProfile);
        if (Array.isArray(p.students) && p.students.length > 0) setStudents(p.students);
        if (Array.isArray(p.classes) && p.classes.length > 0) setClasses(sortClassesByOrder(p.classes));
        if (Array.isArray(p.subjects) && p.subjects.length > 0) setSubjects(p.subjects);
        if (Array.isArray(p.exams) && p.exams.length > 0) setExams(p.exams);
        if (Array.isArray(p.marks) && p.marks.length > 0) setMarks(visibleMarks(p.marks));
        if (Array.isArray(p.remarks)) setRemarks(p.remarks);
        if (Array.isArray(p.transactions) && p.transactions.length > 0) setTransactions(p.transactions);
        if (Array.isArray(p.feeStructures)) setFeeStructures(p.feeStructures);
        if (Array.isArray(p.trashBin)) setTrashBin(p.trashBin);
        if (Array.isArray(p.academicYears)) setAcademicYears(p.academicYears);
        if (Array.isArray(p.sections)) setSections(p.sections);
        if (Array.isArray(p.teachers)) setTeachers(p.teachers);
        if (Array.isArray(p.classSubjectAssignments)) setClassSubjectAssignments(p.classSubjectAssignments);
        if (Array.isArray(p.teacherSubjectAssignments)) setTeacherSubjectAssignments(p.teacherSubjectAssignments);
        if (Array.isArray(p.classTeacherAssignments)) setClassTeacherAssignments(p.classTeacherAssignments);
        if (Array.isArray(p.examSubjectAssignments)) setExamSubjectAssignments(p.examSubjectAssignments);
        if (Array.isArray(p.promotionHistory)) setPromotionHistory(p.promotionHistory);
        if (Array.isArray(p.staffLeaves)) setStaffLeaves(p.staffLeaves);
        if (Array.isArray(p.users)) setUsers(p.users);
        if (Array.isArray(p.notices)) setNotices(p.notices);
        // Attendance resurrection MERGES, never replaces (Step 3 stale-view
        // / wipe fix). The old replace* calls wiped unsynced phone-local
        // records whenever this effect ran with an empty/stale restored
        // array — and the trigger CAN fire while the service singleton
        // still holds unsynced records: resurrectDataIfEmpty() fires when
        // the COUNTED local collections total <= 3, but extractSystemCounts
        // does not count attendance at all, so a device with few counted
        // records and a populated attendance backlog passed the gate.
        // Merge (same as the live-feed hydration path) preserves the
        // backlog; incoming wins on id conflict. The disk keys that
        // resurrectDataIfEmpty() already overwrote are repaired by the
        // merge's saveToStorage before any sync reads them, and no
        // disk-key reader runs between the two. Schedule restore below
        // keeps replace* deliberately (routines/calendar have no
        // phone-local backlog).
        if (Array.isArray(p.dailyStudentAttendance)) {
          dailyAttendanceService.mergeStudentRecords(p.dailyStudentAttendance);
          setDailyStudentAttendance(dailyAttendanceService.getAllStudentRecords());
        }
        if (Array.isArray(p.dailyStaffAttendance)) {
          dailyAttendanceService.mergeStaffRecords(p.dailyStaffAttendance);
          setDailyStaffAttendance(dailyAttendanceService.getAllStaffRecords());
        }
        if (Array.isArray(p.classRoutines)) {
          setClassRoutines(p.classRoutines);
          academicScheduleService.replaceRoutines(p.classRoutines);
        }
        if (Array.isArray(p.syllabusItems)) {
          setSyllabusItems(p.syllabusItems);
          academicScheduleService.replaceSyllabusItems(p.syllabusItems);
        }
        if (Array.isArray(p.calendarEvents)) {
          setCalendarEvents(p.calendarEvents);
          academicScheduleService.replaceCalendarEvents(p.calendarEvents);
        }
        console.log('[Data Guardian] Auto-Resurrection complete:', res.messageEn);
      }
    }).catch(err => console.warn('[Data Guardian] Startup check notice:', err));
  }, []);

  // 2. Debounced multi-store synchronization into IndexedDB Permanent Vault & Auto Rolling Snapshot
  useEffect(() => {
    const timer = setTimeout(() => {
      if (students.length > 0 || marks.length > 0 || classes.length > 0) {
        saveToIndexedDbVault({
          schoolProfile,
          students,
          classes,
          subjects,
          exams,
          marks,
          remarks,
          transactions,
          feeStructures,
          trashBin,
          academicYears,
          sections,
          teachers,
          classSubjectAssignments,
          teacherSubjectAssignments,
          classTeacherAssignments,
          examSubjectAssignments,
          promotionHistory,
          users,
          notices,
          staffLeaves,
          dailyStudentAttendance,
          dailyStaffAttendance,
          classRoutines,
          syllabusItems,
          calendarEvents
        }, 'auto_interval').catch(err => console.warn('[IndexedDB Vault] Background sync notice:', err));
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [
    schoolProfile,
    students,
    classes,
    subjects,
    exams,
    marks,
    remarks,
    transactions,
    feeStructures,
    trashBin,
    academicYears,
    sections,
    teachers,
    classSubjectAssignments,
    teacherSubjectAssignments,
    classTeacherAssignments,
    examSubjectAssignments,
    promotionHistory,
    users,
    notices,
    staffLeaves,
    dailyStudentAttendance,
    dailyStaffAttendance,
    classRoutines,
    syllabusItems,
    calendarEvents
  ]);

  // 3. Periodic 15-minute background rolling snapshot timer
  useEffect(() => {
    const interval = setInterval(() => {
      if (students.length > 0 || marks.length > 0 || classes.length > 0) {
        saveToIndexedDbVault({
          schoolProfile,
          students,
          classes,
          subjects,
          exams,
          marks,
          remarks,
          transactions,
          feeStructures,
          trashBin,
          academicYears,
          sections,
          teachers,
          classSubjectAssignments,
          teacherSubjectAssignments,
          classTeacherAssignments,
          examSubjectAssignments,
          promotionHistory,
          users,
          notices,
          staffLeaves,
          dailyStudentAttendance,
          dailyStaffAttendance,
          classRoutines,
          syllabusItems,
          calendarEvents
        }, 'auto_interval', '১৫ মিনিট পর্যায়ক্রমিক অটো ব্যাকআপ', '15-min Periodic Checkpoint').catch(() => {});
      }
    }, 15 * 60 * 1000);

    return () => clearInterval(interval);
  }, [
    schoolProfile,
    students,
    classes,
    subjects,
    exams,
    marks,
    remarks,
    transactions,
    feeStructures,
    trashBin,
    academicYears,
    sections,
    teachers,
    classSubjectAssignments,
    teacherSubjectAssignments,
    classTeacherAssignments,
    examSubjectAssignments,
    promotionHistory,
    users,
    notices,
    staffLeaves,
    dailyStudentAttendance,
    dailyStaffAttendance,
    classRoutines,
    syllabusItems,
    calendarEvents
  ]);

  // 4. Background Google Drive Periodic Auto-Backup
  useEffect(() => {
    const runDriveAutoBackup = async () => {
      const settings = getGoogleDriveBackupSettings();
      if (!settings.autoBackupEnabled) return;
      const token = getCachedGoogleAccessToken();
      // Drive backup needs a Drive-scoped token: a scope-free login
      // token would 403, and a background popup has no user gesture
      // (browsers block it). Skip until the admin connects Drive once
      // from the Backup Center — no popup from the background.
      if (!token || !isCachedGoogleAccessTokenDrive() || !authUser || !isAdmin) return;

      if (students.length === 0 && marks.length === 0 && classes.length === 0) return;

      try {
        await uploadBackupToGoogleDrive({
          schoolProfile,
          students,
          classes,
          subjects,
          exams,
          marks,
          remarks,
          transactions,
          feeStructures,
          trashBin,
          academicYears,
          sections,
          teachers,
          classSubjectAssignments,
          teacherSubjectAssignments,
          classTeacherAssignments,
          examSubjectAssignments,
          promotionHistory,
          users,
          notices,
          staffLeaves,
          dailyStudentAttendance,
          dailyStaffAttendance,
          classRoutines,
          syllabusItems,
          calendarEvents
        }, {
          backupType: 'auto_interval',
          label: 'অটো ড্রাইভ ব্যাকআপ',
          token
        });
      } catch (e) {
        console.warn('[Google Drive Auto-Backup] Background task note:', e);
      }
    };

    const settings = getGoogleDriveBackupSettings();
    const intervalMs = Math.max(15, settings.intervalMinutes || 30) * 60 * 1000;
    const intervalId = setInterval(runDriveAutoBackup, intervalMs);

    return () => clearInterval(intervalId);
  }, [
    authUser,
    isAdmin,
    schoolProfile,
    students,
    classes,
    subjects,
    exams,
    marks,
    remarks,
    transactions,
    feeStructures,
    trashBin,
    academicYears,
    sections,
    teachers,
    classSubjectAssignments,
    teacherSubjectAssignments,
    classTeacherAssignments,
    examSubjectAssignments,
    promotionHistory,
    users,
    notices,
    staffLeaves,
    dailyStudentAttendance,
    dailyStaffAttendance,
    classRoutines,
    syllabusItems,
    calendarEvents
  ]);

  // Force Push/Pull functions
  // Phase 1: the manual push is now a DIFF push, not a full-payload
  // overwrite. It pushes every unconfirmed upsert (the same diff the
  // auto-sync runs), flushes the payload queue (so a pending DELETE
  // is not left behind a "push successful" message — deletions never
  // travel through the diff), and rebuilds the portal from confirmed
  // cloud state. It deliberately does NOT push deletions by list
  // replacement: deletions travel through the delete writers at
  // delete time, and the queue flush replays them by named ids.
  // The pre-hydration refusal (4 Nov clobber guard) is unchanged —
  // it now waits for the collections to settle (Job 16).
  const forcePushToCloud = async () => {
    if (!allCollectionsSettled()) {
      setCloudStatus('error');
      throw new Error('মূল ডাটা এখনও লোড হয়নি — ক্লাউড পুশ করা যাবে না।');
    }
    setCloudStatus('syncing');
    try {
      const { failedFields } = await pushDiffToCloud();
      await retryPendingCloudConfirms();
      if (portalRebuildTimerRef.current) { clearTimeout(portalRebuildTimerRef.current); portalRebuildTimerRef.current = null; }
      await rebuildPublicPortalFromCloud();
      const remaining = readPendingPayloads();
      if (failedFields.length > 0 || remaining.length > 0) {
        setCloudStatus('error');
        const detail = [
          ...(failedFields.length > 0 ? [`এই ফিল্ডগুলো যায়নি: ${failedFields.join(', ')}`] : []),
          ...(remaining.length > 0 ? [`${remaining.length}টি অপেক্ষমাণ তথ্য এখনো cloud-এ যায়নি`] : []),
        ].join('। ');
        throw new Error(`ক্লাউড পুশ আংশিক ব্যর্থ — ${detail}। অপেক্ষমাণ তালিকায় সংরক্ষিত আছে, আবার চেষ্টা করুন।`);
      }
      setCloudStatus('connected');
      setCloudLastSynced(new Date().toLocaleTimeString());
    } catch (e: any) {
      setCloudStatus('error');
      console.warn('Force push error:', e?.message || e);
      throw e;
    }
  };

  // Job 16 (30 Nov 2026): the public portal is derived from the split
  // collections, never from main_store (frozen) and never from local
  // state. A failure here never fails the main sync (same as before).
  // Each field comes from its collection; on a collection read
  // failure the field falls back to the CURRENT public_portal doc
  // (the last good build) — never to a blank — so a transient
  // failure can never wipe portal data. An empty collection is now
  // the truth, not "backfill not run yet", so the old "only when it
  // has docs / only on exact id-set match" guards are gone. The
  // portal OUTPUT is unchanged — buildPublicPortalData picks the same
  // fields from the same-shaped source.
  const rebuildPublicPortalFromCloud = async () => {
    if (portalRebuildInFlightRef.current) {
      portalRebuildQueuedRef.current = true;
      return;
    }
    portalRebuildInFlightRef.current = true;
    try {
      await rebuildPublicPortalOnce();
      while (portalRebuildQueuedRef.current) {
        portalRebuildQueuedRef.current = false;
        await rebuildPublicPortalOnce();
      }
    } finally {
      portalRebuildInFlightRef.current = false;
    }
  };

  // Fluent entry (24 Dec 2026): rebuilding the portal after EVERY
  // confirmed save built + uploaded a ~1.1MB doc while the teacher
  // was still typing the next subject — the entry hang Sagor felt.
  // Debounce: one rebuild after 6s of quiet. Output identical, only
  // timing changes; force push rebuilds immediately, pagehide flushes.
  const schedulePortalRebuild = () => {
    if (portalRebuildTimerRef.current) clearTimeout(portalRebuildTimerRef.current);
    portalRebuildTimerRef.current = setTimeout(() => {
      portalRebuildTimerRef.current = null;
      void rebuildPublicPortalFromCloud();
    }, 6000);
  };
  useEffect(() => {
    const flushPortal = () => {
      if (!portalRebuildTimerRef.current) return;
      clearTimeout(portalRebuildTimerRef.current);
      portalRebuildTimerRef.current = null;
      void rebuildPublicPortalFromCloud();
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushPortal(); };
    window.addEventListener('pagehide', flushPortal);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushPortal);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const rebuildPublicPortalOnce = async () => {
    try {
      // Read reduction (13 Dec 2026): this ran after EVERY confirmed
      // save and re-read ~3000 docs (marks alone 2601) — the quota
      // killer. lastConfirmedRef IS the confirmed cloud state (kept
      // current by the snapshot feeds + confirm merges, trash-filtered),
      // so once every portal field has hydrated, build from it with
      // zero reads. Before hydration, fall through to the collection
      // reads below exactly as before.
      const confirmed = lastConfirmedRef.current;
      const portalFields = ['notices', 'subjects', 'exams', 'examSubjectAssignments', 'classes', 'remarks', 'marks', 'students'];
      if (portalFields.every((f) => Array.isArray(confirmed[f])) &&
          confirmed.schoolProfile && typeof confirmed.schoolProfile === 'object') {
        await setDoc(doc(db, 'institution', 'public_portal'), buildPublicPortalData({
          notices: confirmed.notices,
          subjects: confirmed.subjects,
          exams: confirmed.exams,
          examSubjectAssignments: confirmed.examSubjectAssignments,
          classes: confirmed.classes,
          remarks: confirmed.remarks,
          marks: visibleMarks(confirmed.marks),
          students: confirmed.students,
          schoolProfile: confirmed.schoolProfile,
        }));
        return;
      }
      // Last good build — the fallback base for any field whose
      // collection read fails below. buildPublicPortalData re-picks
      // the same public fields, so feeding it back is idempotent.
      let base: any = {};
      try {
        const cur = await getDoc(doc(db, 'institution', 'public_portal'));
        if (cur.exists()) base = cur.data();
      } catch {
        // No usable fallback base; the collection reads below are
        // still the source (a missing portal doc just means the
        // portal was never built).
      }
      // Job 1: notices come from the new collection.
      let notices = base.notices;
      try {
        notices = await readNoticesFromCollection();
      } catch (colErr: any) {
        console.warn('Notices collection read notice (portal keeps last built notices):', colErr?.message || colErr);
      }
      // Job 4: subjects, exams and examSubjectAssignments come from
      // the new collections.
      let subjects = base.subjects;
      let exams = base.exams;
      let examSubjectAssignments = base.examSubjectAssignments;
      try {
        subjects = await readAcademicFieldFromCollection('subjects');
        exams = await readAcademicFieldFromCollection('exams');
        examSubjectAssignments = await readAcademicFieldFromCollection('examSubjectAssignments');
      } catch (colErr: any) {
        console.warn('Academic collection read notice (portal keeps last built subjects/exams/assignments):', colErr?.message || colErr);
      }
      // Job 3: classes come from the new collection (main_store was
      // the only source for this field before).
      let classes = base.classes;
      try {
        classes = await readClassesFieldFromCollection('classes');
      } catch (colErr: any) {
        console.warn('Classes collection read notice (portal keeps last built classes):', colErr?.message || colErr);
      }
      // Job 6: remarks come from the new collection.
      let remarks = base.remarks;
      try {
        remarks = await readRemarksFromCollection();
      } catch (colErr: any) {
        console.warn('Remarks collection read notice (portal keeps last built remarks):', colErr?.message || colErr);
      }
      // Job 11: marks come from the new collection (the backfill is
      // done, so no exact id-set match against main_store is needed).
      let marks = base.marks;
      try {
        marks = await readMarksFromCollection();
      } catch (colErr: any) {
        console.warn('Marks collection read notice (portal keeps last built marks):', colErr?.message || colErr);
      }
      // Job 12: students come from the new collection.
      let students = base.students;
      try {
        students = await readStudentsFromCollection();
      } catch (colErr: any) {
        console.warn('Students collection read notice (portal keeps last built students):', colErr?.message || colErr);
      }
      // Job 14: schoolProfile comes from settings/main.
      let schoolProfile = base.schoolProfile;
      try {
        const settings = await readSettingsFromCollection();
        if (settings && settings.schoolProfile && typeof settings.schoolProfile === 'object') schoolProfile = settings.schoolProfile;
      } catch (colErr: any) {
        console.warn('Settings read notice (portal keeps last built profile):', colErr?.message || colErr);
      }
      await setDoc(doc(db, 'institution', 'public_portal'), buildPublicPortalData({ notices, subjects, exams, examSubjectAssignments, classes, remarks, marks: visibleMarks(marks || []), students, schoolProfile }));
    } catch (pubErr: any) {
      console.warn('Public portal rebuild notice:', pubErr?.message || pubErr);
    }
  };

  // Job 16 (30 Nov 2026): the collection feeds (onSnapshot) already
  // deliver live data continuously — there is no main_store doc to
  // pull anymore. A manual pull just marks remote as loaded and
  // reports connected; the displayed data IS the current cloud data.
  // Callers ignore the return value (they only show a toast).
  const forcePullFromCloud = async () => {
    setCloudStatus('syncing');
    try {
      hasLoadedRemoteRef.current = true;
      setCloudStatus('connected');
    } catch (e: any) {
      setCloudStatus('error');
      console.warn('Force pull error:', e?.message || e);
      throw e;
    }
  };

  // Mode switching
  const setMode = (newMode: AppMode) => {
    // Mode can only be switched to 'admin' if user possesses verified Admin permissions
    if (newMode === 'admin' && !isAdmin) {
      setModeState('viewer');
      return;
    }
    setModeState(newMode);
    localStorage.setItem('madrasha_app_mode', newMode);
  };

  // Google Login Auth & Custom Claims Validation
  const loginWithGoogle = async (): Promise<boolean> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        setAuthUser(result.user);
        if (result.user.email) {
          setAdminEmail(result.user.email);
        }

        // Extract Google OAuth Access Token for Drive API operations
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          setCachedGoogleAccessToken(credential.accessToken);
        }

        // Force refresh ID token to get latest claims from backend
        const tokenResult = await result.user.getIdTokenResult(true);
        const claims = tokenResult.claims || {};
        const role = typeof claims.role === 'string' ? claims.role : null;
        const isOwnerAccount = String(result.user.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
        const hasAdminAccess = role === 'admin' || isOwnerAccount;

        setAuthClaims(claims);
        setAuthRole(role || (isOwnerAccount ? 'admin' : null));
        setIsAdmin(hasAdminAccess);
        setModeState(hasAdminAccess ? 'admin' : 'viewer');

        if (hasAdminAccess) {
          try {
            const adminDocRef = doc(db, 'admins', result.user.uid);
            await setDoc(adminDocRef, {
              uid: result.user.uid,
              email: result.user.email,
              role: 'admin',
              lastActiveAt: new Date().toISOString()
            }, { merge: true });
          } catch (syncErr) {
            console.warn('Admin RBAC doc sync:', syncErr);
          }
        }
        return true;
      }
      return false;
    } catch (err: any) {
      console.warn('Google sign-in popup notice:', err);
      return false;
    }
  };

  // Refresh user ID token and claims
  const refreshAdminClaims = async (): Promise<boolean> => {
    if (!auth.currentUser) {
      setIsAdmin(false);
      setAuthClaims(null);
      setAuthRole(null);
      setModeState('viewer');
      return false;
    }
    try {
      const tokenResult = await auth.currentUser.getIdTokenResult(true);
      const claims = tokenResult.claims || {};
      const role = typeof claims.role === 'string' ? claims.role : null;
      const isOwnerAccount = String(auth.currentUser.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
      const hasAdminAccess = role === 'admin' || isOwnerAccount;

      setAuthClaims(claims);
      setAuthRole(role || (isOwnerAccount ? 'admin' : null));
      setIsAdmin(hasAdminAccess);
      setModeState(hasAdminAccess ? 'admin' : 'viewer');
      return hasAdminAccess;
    } catch (e) {
      console.warn('Failed to refresh custom claims:', e);
      return false;
    }
  };

  // Email/Password Login
  const signInWithEmail = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      return { success: false, error: 'ইমেইল ও পাসওয়ার্ড প্রদান করুন।' };
    }

    const isOwnerAccount = trimmedEmail.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    // Firebase sign-in failure code, captured so the local-fallback steps
    // below can decide whether a login-time self-heal is warranted.
    let firebaseSignInCode: string | undefined;

    // 1. Try Firebase Auth
    try {
      const result = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      if (result.user) {
        setAuthUser(result.user);
        if (result.user.email) setAdminEmail(result.user.email);
        // Login gate (A) — delete-effective auth: a Firebase account
        // survives staff deletion, so a surviving account with no
        // backing record must not mint a session. Owner always passes.
        // Local lists first; a fresh cloud read decides when they do
        // not back the account (fresh device / stale lists). A failed
        // cloud read fails OPEN (cloudBacked stays null) — the
        // post-hydration gate denies the session as soon as the
        // snapshot lands.
        {
          const gateEmail = String(result.user.email || '').toLowerCase();
          const gateUid = result.user.uid;
          const storedUid = readStoredSessionUid();
          const canonicalDigits = /^staff\.(\d+)@madrashasystem\.com$/.exec(gateEmail)?.[1];
          const locallyBacked = isOwnerAccount ||
            usersRef.current.some(u => u.id === gateUid || (u.email && u.email.toLowerCase() === gateEmail)) ||
            teachersRef.current.some(t => t.email && t.email.toLowerCase() === gateEmail) ||
            (canonicalDigits ? (usersRef.current.some(u => String(u.phone || '').replace(/[^0-9]/g, '') === canonicalDigits) || teachersRef.current.some(t => String(t.phone || '').replace(/[^0-9]/g, '') === canonicalDigits)) : false) ||
            (storedUid ? (usersRef.current.some(u => u.id === storedUid) || teachersRef.current.some(t => t.id === storedUid)) : false);
          if (!locallyBacked) {
            let cloudBacked: boolean | null = null;
            try {
              // Job 15: the gate reads the new collections first; when
              // they are both empty (backfill not run yet) it falls
              // back to main_store, so nobody is locked out mid-split.
              // A failed collection read also falls back, never fails
              // closed — the post-hydration gate (C) still denies once
              // cloud truth arrives.
              let cloudUsers: any[] = [];
              let cloudTeachers: any[] = [];
              try {
                cloudTeachers = await readTeachersFromCollection();
                cloudUsers = await readUsersFromCollection();
              } catch (colErr) {
                console.warn('Login gate collection check notice:', (colErr as any)?.message || colErr);
              }
              if (cloudTeachers.length === 0 && cloudUsers.length === 0) {
                const snap = await getDoc(doc(db, 'institution', 'main_store'));
                const data = snap.data() as any;
                cloudUsers = Array.isArray(data?.users) ? data.users : [];
                cloudTeachers = Array.isArray(data?.teachers) ? data.teachers : [];
              }
              cloudBacked =
                cloudUsers.some(u => u.id === gateUid || (u.email && String(u.email).toLowerCase() === gateEmail)) ||
                cloudTeachers.some(t => t.email && String(t.email).toLowerCase() === gateEmail) ||
                (canonicalDigits ? (cloudUsers.some(u => String(u.phone || '').replace(/[^0-9]/g, '') === canonicalDigits) || cloudTeachers.some(t => String(t.phone || '').replace(/[^0-9]/g, '') === canonicalDigits)) : false) ||
                (storedUid ? (cloudUsers.some(u => u.id === storedUid) || cloudTeachers.some(t => t.id === storedUid)) : false);
            } catch (gateErr) {
              console.warn('Login gate cloud check notice:', (gateErr as any)?.message || gateErr);
            }
            if (cloudBacked === false) {
              try { await signOut(auth); } catch {}
              try {
                localStorage.removeItem('madrasha_active_auth_session');
                localStorage.removeItem('madrasha_active_app_user_id');
              } catch {}
              setAuthUser(null);
              return { success: false, error: ACCOUNT_LOGIN_DENIED };
            }
          }
        }
        // Session roleId follows the person's account record when one
        // exists — it used to be hard-coded 'role_teacher' for every
        // non-owner, which re-stamped an accountant as a teacher
        // whenever this stored session was restored.
        const matchedAccount = pickAuthoritativeUser<AppUser>(
          users.filter(u => u.email && u.email.toLowerCase() === trimmedEmail.toLowerCase())
        );
        localStorage.setItem('madrasha_active_auth_session', JSON.stringify({
          uid: result.user.uid,
          email: result.user.email,
          displayName: result.user.displayName,
          roleId: isOwnerAccount
            ? 'role_institution_admin'
            : (matchedAccount ? roleKeyToRoleId(matchedAccount.role) : 'role_teacher'),
          additionalRoleIds: (matchedAccount?.additionalRoles || []).map(r => roleKeyToRoleId(r))
        }));
        return { success: true };
      }
    } catch (firebaseErr: any) {
      firebaseSignInCode = firebaseErr?.code;
      console.warn('Firebase signIn notice:', firebaseErr?.code, firebaseErr?.message);

      if (isOwnerAccount) {
        if (firebaseErr?.code === 'auth/user-not-found') {
          return {
            success: false,
            error: `অ্যাডমিন অ্যাকাউন্টটি এখনও ফায়ারবেস অথেনটিকেশনে তৈরি করা হয়নি। ফায়ারবেস কনসোল (Firebase Console -> Authentication -> Users) থেকে "${SUPER_ADMIN_EMAIL}" অ্যাকাউন্টটি তৈরি করুন অথবা অনুমোদিত গুগল সাইন-ইন ব্যবহার করুন।`
          };
        }
        return {
          success: false,
          error: (firebaseErr?.code === 'auth/invalid-credential' || firebaseErr?.code === 'auth/wrong-password')
            ? 'ভুল পাসওয়ার্ড প্রদান করা হয়েছে। সঠিক পাসওয়ার্ড দিন অথবা গুগল দিয়ে লগইন করুন।'
            : (firebaseErr?.message || 'লগইন সম্পন্ন করা যায়নি। অনুগ্রহ করে গুগল সাইন-ইন ব্যবহার করুন।')
        };
      }
    }

    // 2. Check Database / Local Storage registered members (Non-admin local portal access)
    try {
      const allMembers = await getAllInstitutionMembers('inst_madrasah_primary');
      const member = allMembers.find(m =>
        (m.email && m.email.toLowerCase() === trimmedEmail.toLowerCase()) ||
        (m.phone && m.phone.trim() === trimmedEmail.trim())
      );

      if (member) {
        // Google-only members have no password: deny with the specific message.
        if (isGoogleOnlyAccount(member)) {
          return { success: false, error: GOOGLE_PASSWORD_LOGIN_DENIED };
        }
        // Firebase is the only password check: a record with no stored
        // password cannot prove the password, so deny it outright.
        if (!member.password || member.password !== password) {
          return { success: false, error: 'ভুল পাসওয়ার্ড প্রদান করা হয়েছে।' };
        }

        // Phase 1 pending gate: password matched, but the account is
        // NOT active — no Firebase account, no session, no self-heal.
        // This runs BEFORE createPrimaryFirebaseUser below, so a
        // pending applicant can never gain a Firebase identity (and
        // therefore cloud-write access) merely by logging in.
        const gateStep2 = signInGateForStatus(member.status);
        if (gateStep2.blocked) {
          return { success: false, error: gateStep2.message };
        }

        // The account record outranks the member document: if the
        // member doc still carries a stale roleId (e.g. 'role_teacher'
        // from signup) while the person's account says 'accountant',
        // the session follows the ACCOUNT (see roleResolution.ts).
        const account = pickAuthoritativeUser<AppUser>(users.filter(u =>
          (u.email && u.email.toLowerCase() === trimmedEmail.toLowerCase()) ||
          (member.phone && u.phone && u.phone === member.phone)
        ));
        const sessionMember: InstitutionMember =
          account && normalizeRoleKey(member.roleId) !== account.role
            ? {
                ...member,
                roleId: roleKeyToRoleId(account.role),
                additionalRoleIds: (account.additionalRoles || []).map(r => roleKeyToRoleId(r))
              }
            : member;

        // Auto-provisioning, login-time self-heal (25 Oct 2026): this
        // member passed the local password check but step 1 failed, so
        // they have no Firebase user yet. Create it now on the primary
        // auth with the verified password, and the session becomes
        // authed (cloud writes pass the rule). Staff roles only, and
        // only when a stored password actually matched — a wrong
        // password returns early above and never reaches here.
        // Canonical email first: a phone identifier (or a synthetic
        // @madrasha.local address) must NOT reach the old @-only guard,
        // or phone-only members never heal. Best-effort: any failure
        // just keeps the local session.
        const healEmailStep2 = getStaffCanonicalEmail(member.email, member.phone, member.uid);
        if (
          member.password &&
          healEmailStep2 &&
          isStaffProvisioningRole(normalizeRoleKey(sessionMember.roleId)) &&
          (firebaseSignInCode === 'auth/user-not-found' || firebaseSignInCode === 'auth/invalid-credential')
        ) {
          try {
            const healed = await createPrimaryFirebaseUser(auth, healEmailStep2, password, member.phone, member.uid);
            if (healed === 'created' && auth.currentUser) {
              setAuthUser(auth.currentUser);
              if (auth.currentUser.email) setAdminEmail(auth.currentUser.email);
            }
          } catch {}
        }

        // Local portal session only (Never synthetic authUser for cloud operations)
        setActiveAppUserId(sessionMember.uid);
        setCurrentMember(sessionMember);
        localStorage.setItem('madrasha_active_auth_session', JSON.stringify(sessionMember));
        return { success: true };
      }
    } catch (dbErr) {
      console.warn('Member lookup notice:', dbErr);
    }

    // 3. Check App Users (Admin, Principal, Teacher, Accountant, Guardian)
    // Duplicate-safe pick: a non-teacher record beats a teacher-stamped
    // duplicate of the same person (see services/roleResolution.ts).
    let foundUser = pickAuthoritativeUser<AppUser>(users.filter(u =>
      (u.email && u.email.toLowerCase() === trimmedEmail.toLowerCase()) ||
      (u.phone && u.phone.trim() === trimmedEmail.trim())
    ));

    // Fallback to teachers array if not yet in users
    if (!foundUser) {
      const matchedTeacher = pickBestStaffRecord<AcademicTeacher>(teachers.filter(t =>
        (t.email && t.email.toLowerCase() === trimmedEmail.toLowerCase()) ||
        (t.phone && t.phone.trim() === trimmedEmail.trim())
      ));
      if (matchedTeacher) {
        foundUser = {
          id: matchedTeacher.id,
          name: matchedTeacher.name,
          nameBn: matchedTeacher.nameBn || matchedTeacher.name,
          phone: matchedTeacher.phone || '',
          email: matchedTeacher.email || undefined,
          role: deriveRoleFromDesignation(matchedTeacher.designation),
          additionalRoles: sanitizeAdditionalRoles(matchedTeacher.additionalRoles, deriveRoleFromDesignation(matchedTeacher.designation)) as UserRole[],
          designation: matchedTeacher.designation || 'সহকারী শিক্ষক',
          assignedClasses: matchedTeacher.assignedClasses || [],
          assignedSubjects: matchedTeacher.assignedSubjects || [],
          status: (matchedTeacher.status?.toUpperCase() === 'PENDING') ? 'pending' : 'active',
          createdAt: matchedTeacher.createdAt || new Date().toISOString()
        };
        // Auto-heal users state
        setUsers(prev => [foundUser!, ...prev.filter(u => u.id !== foundUser!.id)]);
      }
    }

    if (foundUser) {
      // Google-only accounts: same explicit deny as the member path.
      if (isGoogleOnlyAccount(foundUser)) {
        return { success: false, error: GOOGLE_PASSWORD_LOGIN_DENIED };
      }
      // Firebase is the only password check: a record with no stored
      // password cannot prove the password, so deny it outright.
      if (!foundUser.password || foundUser.password !== password) {
        return { success: false, error: 'ভুল পাসওয়ার্ড প্রদান করা হয়েছে।' };
      }
      if (foundUser.status === 'blocked') {
        return { success: false, error: 'আপনার অ্যাকাউন্টটি স্থগিত (Blocked) করা হয়েছে।' };
      }

      // Phase 1 pending gate (user-record path): same rule as step 2.
      // A pending account record, or a linked member application that
      // is not active, gets no Firebase self-heal and no session.
      const gateStep3 = signInGateForStatus(foundUser.status);
      if (gateStep3.blocked) {
        return { success: false, error: gateStep3.message };
      }
      try {
        const allMembersStep3 = await getAllInstitutionMembers('inst_madrasah_primary');
        const linkedMember = allMembersStep3.find(m =>
          m.uid === foundUser.id ||
          (foundUser.email && m.email.toLowerCase() === foundUser.email.toLowerCase())
        );
        if (linkedMember) {
          const gateLinked = signInGateForStatus(linkedMember.status);
          if (gateLinked.blocked) {
            return { success: false, error: gateLinked.message };
          }
        }
      } catch {}

      // Auto-provisioning & Firebase Auth session self-heal for all staff roles (email or phone)
      const healEmailStep3 = getStaffCanonicalEmail(foundUser.email, foundUser.phone, foundUser.id);
      if (
        foundUser.password &&
        healEmailStep3 &&
        isStaffProvisioningRole(foundUser.role)
      ) {
        try {
          try {
            const signed = await signInWithEmailAndPassword(auth, healEmailStep3, password);
            if (signed.user) {
              setAuthUser(signed.user);
              if (signed.user.email) setAdminEmail(signed.user.email);
            }
          } catch (signInErr: any) {
            if (signInErr?.code === 'auth/user-not-found' || signInErr?.code === 'auth/invalid-credential') {
              const healed = await createPrimaryFirebaseUser(auth, healEmailStep3, password, foundUser.phone, foundUser.id);
              if (healed === 'created' && auth.currentUser) {
                setAuthUser(auth.currentUser);
                if (auth.currentUser.email) setAdminEmail(auth.currentUser.email);
              }
            }
          }
        } catch {}
      }

      setActiveAppUserId(foundUser.id);
      const isOwner = String(foundUser.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
      const isAdministrative = foundUser.role === 'super_admin' || foundUser.role === 'principal' || isOwner;
      setIsAdmin(isAdministrative);
      setAuthRole(foundUser.role);
      setModeState(isAdministrative ? 'admin' : 'viewer');

      const memberRecord: InstitutionMember = {
        uid: foundUser.id,
        institutionId: 'inst_madrasah_primary',
        email: foundUser.email || `${foundUser.phone}@madrasha.local`,
        displayName: foundUser.nameBn || foundUser.name,
        roleId: `role_${foundUser.role}`,
        additionalRoleIds: (foundUser.additionalRoles || []).map(r => roleKeyToRoleId(r)),
        status: 'active',
        assignedClasses: foundUser.assignedClasses || [],
        assignedSubjects: foundUser.assignedSubjects || [],
        createdAt: foundUser.createdAt,
        updatedAt: new Date().toISOString()
      };
      setCurrentMember(memberRecord);

      if (foundUser.role === 'guardian') {
        setActiveTabState('guardian_portal');
      } else if (foundUser.role === 'teacher') {
        setActiveTabState('marks');
      } else if (foundUser.role === 'accountant') {
        setActiveTabState('finance');
      } else {
        setActiveTabState('dashboard');
      }

      localStorage.setItem('madrasha_active_app_user_id', foundUser.id);
      localStorage.setItem('madrasha_active_auth_session', JSON.stringify(memberRecord));
      return { success: true };
    }

    return { 
      success: false, 
      error: 'এই ইমেইল বা ফোন নম্বর দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে সঠিক তথ্য দিন।' 
    };
  };

  // Password Reset
  // Guardian PIN login (Job L7, 22 Nov 2026): Student ID + 4-digit PIN
  // for guardians without email. No Firebase account is created — the
  // session is scoped to that student only (GuardianPortal + the
  // mobile parent home read pinGuardianStudentId). The real check
  // lives in services/guardianPin (5 wrong tries lock the ID for
  // 15 minutes). Email/password guardian login is untouched.
  const loginWithGuardianPin = async (studentId: string, pin: string): Promise<{ success: boolean; error?: string }> => {
    const result = verifyGuardianPin(studentId, pin, studentsRef.current);
    if (!result.success || !result.student) {
      return { success: false, error: result.message };
    }
    setPinGuardianStudentId(result.student.id);
    setPinGuardianPin(normalizeGuardianPin(pin));
    return { success: true };
  };

  const logoutGuardianPin = () => {
    clearGuardianPinSession();
    setPinGuardianStudentId(null);
    setPinGuardianPin('');
  };

  const resetPassword = async (email: string): Promise<{ success: boolean; error?: string }> => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { success: true };
    } catch (err: any) {
      console.warn('Password reset error:', err);
      return { success: false, error: err.message || 'পাসওয়ার্ড রিসেট লিংক পাঠাতে ব্যর্থ হয়েছে।' };
    }
  };

  const logoutAdmin = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.error(e);
    }
    clearCachedGoogleAccessToken();
    setIsAdmin(false);
    setAuthUser(null);
    setAuthClaims(null);
    setAuthRole(null);
    setCurrentMember(null);
    setModeState('viewer');
    setIsAuthReady(true);
    setActiveTabState('dashboard');
    setActiveAppUserId(null);
    localStorage.removeItem('madrasha_active_app_user_id');
    localStorage.removeItem('madrasha_active_auth_session');
    clearGuardianPinSession();
    setPinGuardianStudentId(null);
    setPinGuardianPin('');
    localStorage.setItem('madrasha_app_mode', 'viewer');
    localStorage.setItem('madrasha_active_tab', 'dashboard');
  };

  // ------------------------------------------------------------------
  // Login gate (Nov 2026 — delete-effective auth, audit follow-up).
  // A Firebase account survives staff deletion (deleteTeacher removes
  // teachers[]/users[]/members but there is no deleteUser without a
  // service account), so Firebase-first login used to mint a
  // teacher-stamped session for a deleted person. Two layers close it:
  //  (A) signInWithEmail denies at login time
  //      (fresh cloud read when local lists do not back the account);
  //  (C) this effect denies restored sessions as soon as the first
  //      cloud snapshot lands. Owner always passes; users[]-matched
  //      and teacher-matched sessions are untouched; pending members
  //      never reach here (their gates block earlier). A failed cloud
  //      read fails OPEN — the snapshot gate still denies once cloud
  //      truth arrives. The message clears on the next successful
  //      Firebase sign-in (see the effect below).
  // ------------------------------------------------------------------
  const [authDeniedMessage, setAuthDeniedMessage] = useState<string | null>(null);

  const readStoredSessionUid = (): string | null => {
    try {
      const raw = localStorage.getItem('madrasha_active_auth_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed.uid === 'string') ? parsed.uid : null;
    } catch { return null; }
  };

  useEffect(() => {
    if (authUser) setAuthDeniedMessage(null);
  }, [authUser]);

  // Deliberately UNGUARDED by uid: the check re-runs on every lists
  // change, so a user deleted WHILE still logged in is denied on the
  // next snapshot too — not only on the next login. The checks are
  // cheap some() scans and no-ops for backed sessions; denial clears
  // the session, so there is no loop.
  useEffect(() => {
    // Job 16: the verdict must wait for the STAFF collections
    // (users/teachers live there now). hasLoadedRemoteRef is also set
    // by the public feed, whose document carries no users/teachers —
    // judging a fresh sign-in against that state denied every valid
    // account before the main snapshot landed. Deleted accounts are
    // still denied as soon as staff truth arrives.
    if (!hasLoadedStaffCollectionRef.current) return;
    // Case 1: Firebase session (restored or freshly signed in).
    if (authUser) {
      const email = String(authUser.email || '').toLowerCase();
      if (email === SUPER_ADMIN_EMAIL.toLowerCase()) return;
      const storedUid = readStoredSessionUid();
      const canonicalDigits = /^staff\.(\d+)@madrashasystem\.com$/.exec(email)?.[1];
      const backed =
        users.some(u => u.id === authUser.uid || (u.email && u.email.toLowerCase() === email)) ||
        teachers.some(t => t.email && t.email.toLowerCase() === email) ||
        (canonicalDigits ? (users.some(u => String(u.phone || '').replace(/[^0-9]/g, '') === canonicalDigits) || teachers.some(t => String(t.phone || '').replace(/[^0-9]/g, '') === canonicalDigits)) : false) ||
        (storedUid ? (users.some(u => u.id === storedUid) || teachers.some(t => t.id === storedUid)) : false);
      if (!backed) {
        logoutAdmin();
        setAuthDeniedMessage(ACCOUNT_LOGIN_DENIED);
      }
      return;
    }
    // Case 2: local-only session (no Firebase user) whose record is
    // gone from both lists after hydration (stale-device phone login).
    const localId = activeAppUserId || currentMember?.uid || null;
    if (!localId) return;
    const backedLocal = users.some(u => u.id === localId) || teachers.some(t => t.id === localId);
    if (!backedLocal) {
      setActiveAppUserId(null);
      setCurrentMember(null);
      try {
        localStorage.removeItem('madrasha_active_app_user_id');
        localStorage.removeItem('madrasha_active_auth_session');
      } catch {}
      setAuthDeniedMessage(ACCOUNT_LOGIN_DENIED);
    }
  }, [authUser, users, teachers, activeAppUserId, currentMember]);

  // State manipulation handlers
  const updateSchoolProfile = (profile: SchoolProfile) => {
    setSchoolProfile(profile);
    setExams(prev => prev.map(e => ({ ...e, academicYear: profile.academicYear })));
  };

  // Academic Structure handlers
  const addAcademicYear = (data: Omit<AcademicYear, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { academicYear } = buildCreateAcademicYearPayload(data, 'inst_madrasah_primary', actor, academicYears);
    if (academicYear) {
      if (academicYear.isCurrent) {
        const { updatedYears } = setCurrentAcademicYear([...academicYears, academicYear], academicYear.id, actor);
        setAcademicYears(updatedYears);
      } else {
        setAcademicYears(prev => [...prev, academicYear]);
      }
      if (authUser) {
        recordAcademicYearAuditEvent({
          action: 'ACADEMIC_YEAR_CREATED',
          academicYear,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  const updateAcademicYear = (updated: AcademicYear) => {
    const existing = academicYears.find(y => y.id === updated.id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { academicYear } = buildUpdateAcademicYearPayload(existing, updated, actor, academicYears);
    setAcademicYears(prev => prev.map(y => y.id === updated.id ? academicYear : y));
    if (authUser) {
      recordAcademicYearAuditEvent({
        action: 'ACADEMIC_YEAR_UPDATED',
        academicYear,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: { name: existing.name, status: existing.status, isCurrent: existing.isCurrent }
      });
    }
  };

  const setActiveAcademicYear = (id: string) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { updatedYears, targetYear } = setCurrentAcademicYear(academicYears, id, actor);
    setAcademicYears(updatedYears);
    if (targetYear && authUser) {
      recordAcademicYearAuditEvent({
        action: 'ACADEMIC_YEAR_ACTIVATED',
        academicYear: targetYear,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const closeAcademicYearItem = (id: string) => {
    const existing = academicYears.find(y => y.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const closed = closeAcademicYear(existing, actor);
    setAcademicYears(prev => prev.map(y => y.id === id ? closed : y));
    if (authUser) {
      recordAcademicYearAuditEvent({
        action: 'ACADEMIC_YEAR_CLOSED',
        academicYear: closed,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const addClass = (name: string, nameBn?: string, details?: Partial<SchoolClass>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { schoolClass, error } = buildCreateClassPayload({
      name,
      nameBn,
      order: classes.length + 1,
      status: 'ACTIVE',
      ...details
    }, 'inst_madrasah_primary', actor, classes);

    // 7 Nov 2026 Job 2: a builder error used to fall through to a raw
    // fallback that saved the record unvalidated (and, when the caller
    // passed an object as `name`, stored that object as the class name).
    // Refuse instead — nothing is saved, the caller shows `error`.
    if (error || !schoolClass) {
      return { schoolClass: null, classes, error: error || 'Invalid class data' };
    }
    const finalClass = schoolClass;
    const nextClasses = [...classes, finalClass];
    setClasses(prev => [...prev, finalClass]);
    if (authUser) {
      recordClassAuditEvent({
        action: 'CLASS_CREATED',
        schoolClass: finalClass,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { schoolClass: finalClass, classes: nextClasses };
  };

  const updateClass = (updatedClass: SchoolClass) => {
    const existing = classes.find(c => c.id === updatedClass.id);
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { schoolClass, error } = existing
      ? buildUpdateClassPayload(existing, updatedClass, actor, classes)
      : { schoolClass: updatedClass };
    // Job 2: a refused update saves nothing — the caller shows `error`
    // instead of closing the form as if saved.
    if (error) {
      return { schoolClass: existing || updatedClass, classes, error };
    }
    const nextClasses = classes.map(c => c.id === schoolClass.id ? schoolClass : c);
    setClasses(prev => prev.map(c => c.id === schoolClass.id ? schoolClass : c));
    if (authUser) {
      recordClassAuditEvent({
        action: 'CLASS_UPDATED',
        schoolClass,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { name: existing.name, status: existing.status, order: existing.order } : null
      });
    }
    return { schoolClass, classes: nextClasses };
  };

  const archiveClass = (id: string) => {
    const existing = classes.find(c => c.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveClassPayload(existing, actor);
    setClasses(prev => prev.map(c => c.id === id ? archived : c));
    if (authUser) {
      recordClassAuditEvent({
        action: 'CLASS_ARCHIVED',
        schoolClass: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const deleteClass = (id: string) => {
    const cls = classes.find(c => c.id === id);
    if (cls) {
      const trashEntry = { id: generateId(), type: 'class', data: cls, deletedAt: new Date().toLocaleString() };
      setTrashBin(prev => [trashEntry, ...prev]);
      setClasses(prev => prev.filter(c => c.id !== id));
      void confirmDeleteRecordsCloudSync([{ field: 'classes', ids: [id] }], [trashEntry], DELETE_CLOUD_FAILURE_MESSAGE);
      if (authUser) {
        recordClassAuditEvent({
          action: 'CLASS_ARCHIVED',
          schoolClass: cls,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  const addSection = (data: Omit<Section, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { section, error } = buildCreateSectionPayload(data, 'inst_madrasah_primary', actor, sections, classes);
    // 7 Nov 2026 Job 2: a refused build saves nothing — the caller
    // shows `error` instead of closing as if saved.
    if (error || !section) {
      return { section: null, sections, error: error || 'Invalid section data' };
    }
    const nextSections = [...sections, section];
    setSections(prev => [...prev, section]);
    if (authUser) {
      recordSectionAuditEvent({
        action: 'SECTION_CREATED',
        section,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { section, sections: nextSections };
  };

  const updateSection = (updated: Section) => {
    const existing = sections.find(s => s.id === updated.id);
    if (!existing) return { section: updated, sections, error: 'Section not found' };
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { section, error } = buildUpdateSectionPayload(existing, updated, actor, sections, classes);
    if (error) {
      return { section: existing, sections, error };
    }
    const nextSections = sections.map(s => s.id === updated.id ? section : s);
    setSections(prev => prev.map(s => s.id === updated.id ? section : s));
    if (authUser) {
      recordSectionAuditEvent({
        action: 'SECTION_UPDATED',
        section,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: { name: existing.name, classId: existing.classId, status: existing.status }
      });
    }
    return { section, sections: nextSections };
  };

  const archiveSection = (id: string) => {
    const existing = sections.find(s => s.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveSectionPayload(existing, actor);
    setSections(prev => prev.map(s => s.id === id ? archived : s));
    if (authUser) {
      recordSectionAuditEvent({
        action: 'SECTION_ARCHIVED',
        section: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const deleteSection = (id: string) => {
    const sec = sections.find(s => s.id === id);
    if (sec) {
      const trashEntry = { id: generateId(), type: 'section' as any, data: sec, deletedAt: new Date().toLocaleString() };
      setTrashBin(prev => [trashEntry, ...prev]);
      setSections(prev => prev.filter(s => s.id !== id));
      void confirmDeleteRecordsCloudSync([{ field: 'sections', ids: [id] }], [trashEntry], DELETE_CLOUD_FAILURE_MESSAGE);
      if (authUser) {
        recordSectionAuditEvent({
          action: 'SECTION_ARCHIVED',
          section: sec,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  const addStudent = (student: Omit<Student, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    // Taken = current + previous + historical IDs, live and trashed
    // (30 Dec 2026 ID rule) — an old ID is never re-issued.
    const { student: newStudent, error } = buildCreateStudentPayload(student, 'inst_madrasah_primary', actor, collectTakenStudentIds(students), collectTakenStudentIds([], trashBin.filter(t => t.type === 'student').map(t => t.data)));
    // 7 Nov 2026 Job 2 pattern (like addClass/addSubject): a builder
    // error used to fall through to a raw fallback that saved the
    // record unvalidated. Refuse instead — nothing is saved, the
    // caller shows `error`.
    if (error || !newStudent) {
      return { student: null, students, error: error || 'Invalid student data' };
    }
    const finalStudent = newStudent;
    // Truthful-save Step 2: compute the next list once, set it, and
    // return it — the caller passes it to confirmStudentsCloudSync, so
    // the cloud write carries exactly what was saved (never a stale
    // render-time list, never a re-derived one).
    const nextStudents = [...students, finalStudent];
    setStudents(nextStudents);
    // P2 (sync hardening, mirror addTeacher): queue the FULL new record
    // optimistically, in the same step as setStudents — not only inside
    // confirmStudentsCloudSync. Until the confirm clears it, the record
    // shows the amber 'cloud-এ যায়নি' badge, and a close mid-confirm
    // cannot lose it. Merges by key with the confirm's own pre-queue,
    // so no duplicate entry or write.
    queuePendingPayload({ field: 'students', op: 'upsert', records: [finalStudent], updatedBy: confirmActorName() });
    refreshPendingPayloads();
    if (authUser) {
      recordStudentAuditEvent({
        action: 'STUDENT_CREATED',
        student: finalStudent,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { student: finalStudent, students: nextStudents };
  };

  const updateStudent = (updatedStudent: Student) => {
    const existing = students.find(s => s.id === updatedStudent.id);
    // Loud refusal: no local record means the edit would save raw
    // form data — a partial (public-shaped) record the choke point
    // then refuses at write time, so the edit would die silently in
    // the queue. Refuse here, visibly, instead of pretending success.
    if (!existing) {
      throw new Error(
        `updateStudent refused — student ${updatedStudent.id} is not in the local list; ` +
          `saving the raw form data would write a partial record. Re-open the student and try again.`
      );
    }
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { student: finalStudent, error } = buildUpdateStudentPayload(existing, updatedStudent, actor);
    // Job 2 pattern (like updateSubject): a refused edit saves nothing
    // — the builder returns the unchanged record, so returning it
    // without the error would silently no-op while the UI shows
    // success. The caller shows `error`.
    if (error) {
      return { student: existing, students, error };
    }
    const nextStudents = students.map(s => s.id === finalStudent.id ? finalStudent : s);
    setStudents(nextStudents);
    // 13 Dec 2026 (audit: edit lost on immediate reload): queue the
    // edited record optimistically, mirroring addStudent. Durability
    // used to depend on confirmStudentsCloudSync's diff creating the
    // queue entry — any diff miss or fast confirm failure lost the
    // edit on reload. Merges by key with the confirm's pre-queue.
    queuePendingPayload({ field: 'students', op: 'upsert', records: [finalStudent], updatedBy: confirmActorName() });
    refreshPendingPayloads();
    if (authUser) {
      recordStudentAuditEvent({
        action: 'STUDENT_UPDATED',
        student: finalStudent,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { name: existing.name, classLevel: existing.classLevel, status: existing.status } : null
      });
    }
    return { student: finalStudent, students: nextStudents };
  };

  // Truthful-save Step 2-বাকি: single batched set for callers that
  // update MANY students in one event (StudentPromotionModal). The
  // per-student updateStudent reads render-time `students`, so calling
  // it in a loop keeps only the last student's change (last setState
  // wins) — this batched setter is the loop-safe path, and the caller
  // passes the same list to confirmStudentsCloudSync.
  const bulkUpdateStudents = (nextStudents: Student[]) => {
    setStudents(nextStudents);
    return nextStudents;
  };

  // Truthful delete (24 Nov 2026, deleteTeacher template): the cloud
  // delete is confirmed BEFORE success is reported. Previously this
  // removed the student locally and returned at once while the real
  // write lived in the dialog's confirm — on failure the record stayed
  // deleted on screen and came back on the next snapshot. On failure
  // the record is restored visibly and its queued delete payload is
  // dropped, so the next snapshot cannot hide it again.
  const deleteStudent = async (id: string): Promise<{ success: boolean; message?: string; students?: Student[]; trashBin?: TrashItem[] }> => {
    const st = students.find(s => s.id === id);
    if (!st) return { success: false, message: 'শিক্ষার্থীটি তালিকায় পাওয়া যায়নি।' };
    // Dedupe: reuse an existing trash entry for this student instead of
    // minting a duplicate on every re-delete (deleteTeacher pattern).
    // 4 Dec 2026 (Batch L): read the CONFIRMED bin, not the displayed
    // one — the displayed bin can hide an entry the reuse check needs
    // (orphan filter / stale snapshot), minting a duplicate (2026189).
    // String()-normalize both ids: data.id may be a number.
    const confirmedBin = lastConfirmedRef.current['trashBin'] || [];
    const existingEntry = confirmedBin.find(t => t.type === 'student' && t.data?.id != null && String(t.data.id) === String(id));
    const trashEntry: TrashItem = existingEntry ?? { id: generateId(), type: 'student', data: st, deletedAt: new Date().toLocaleString() };
    // 4 Dec 2026 (Batch L): carry the reused entry into the write when
    // it is absent from state — deriveStudentDeleteOp reads ONLY
    // nextTrashBin, so without this the delete silently does nothing
    // in the divergence case (confirmed entry, stale state).
    const nextTrashBin = existingEntry ? (trashBin.some(t => t.id === existingEntry.id) ? trashBin : [existingEntry, ...trashBin]) : [trashEntry, ...trashBin];
    const nextStudents = students.filter(s => s.id !== id);
    setTrashBin(nextTrashBin);
    setStudents(nextStudents);
    const result = await confirmStudentDeleteCloudSync(nextStudents, nextTrashBin);
    if (!result.success) {
      // Restore the record visibly — never a vanishing-then-returning
      // record. Functional updates: a snapshot may have re-added the
      // student meanwhile, so never duplicate it.
      setStudents(prev => (prev.some(s => s.id === id) ? prev : [...prev, st]));
      if (!existingEntry) {
        setTrashBin(prev => prev.filter(t => t.id !== trashEntry.id));
      }
      removePendingDeletePayload('students', [id]);
      // Delete-resurrection (28 Nov 2026): the record is alive
      // again, so its delete tombstone must go — otherwise the
      // next upsert loop would keep skipping it.
      unmarkRecordsDeleted('students', [id]);
      clearPendingConfirm('studentDelete');
      refreshPendingPayloads();
      setCloudStatus('error');
      return { success: false, message: result.message || STUDENT_DELETE_CLOUD_FAILURE_MESSAGE };
    }
    if (authUser) {
      recordStudentAuditEvent({
        action: 'STUDENT_ARCHIVED',
        student: st,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    setCloudStatus('connected');
    setCloudLastSynced(new Date().toLocaleTimeString());
    return { success: true, students: nextStudents, trashBin: nextTrashBin };
  };

  const bulkPromoteStudents = async (
    updatedStudentsList: Student[],
    historyRecord: PromotionHistoryRecord
  ) => {
    setStudents(updatedStudentsList);
    setPromotionHistory(prev => [historyRecord, ...prev]);

    if (authUser) {
      recordPromotionAuditEvent({
        historyRecord,
        actor: {
          uid: authUser.uid,
          email: authUser.email || '',
          role: isSuperAdmin ? 'superadmin' : (authRole || 'admin')
        }
      });
    }
  };

  const clearPromotionHistory = () => {
    const allIds = promotionHistory.map(h => h.id).filter(Boolean);
    setPromotionHistory([]);
    localStorage.removeItem('madrasha_promotion_history');
    // Phase 1: an explicit clear is a delete, not a diff — the diff
    // auto-sync never shrinks a list, so the clear travels through
    // the delete writer (otherwise the next snapshot would resurrect
    // the history).
    if (allIds.length > 0) {
      void confirmDeleteRecordsCloudSync([{ field: 'promotionHistory', ids: allIds }], [], DELETE_CLOUD_FAILURE_MESSAGE);
    }
  };

  const addSubject = (subject: Omit<Subject, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { subject: newSubject, error } = buildCreateSubjectPayload(subject, 'inst_madrasah_primary', actor, subjects);
    // 7 Nov 2026 Job 2: a builder error used to fall through to a raw
    // fallback that saved the record unvalidated. Refuse instead —
    // nothing is saved, the caller shows `error`.
    if (error || !newSubject) {
      return { subject: null, subjects, error: error || 'Invalid subject data' };
    }
    const finalSubject = newSubject;
    const nextSubjects = [...subjects, finalSubject];
    setSubjects(prev => [...prev, finalSubject]);
    if (authUser) {
      recordSubjectAuditEvent({
        action: 'SUBJECT_CREATED',
        subject: finalSubject,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { subject: finalSubject, subjects: nextSubjects };
  };

  const updateSubject = (updatedSubject: Subject) => {
    const existing = subjects.find(s => s.id === updatedSubject.id);
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { subject: finalSubject, error } = existing
      ? buildUpdateSubjectPayload(existing, updatedSubject, actor, subjects)
      : { subject: updatedSubject };
    // Job 2: a refused update saves nothing — the caller shows `error`.
    if (error) {
      return { subject: existing || updatedSubject, subjects, error };
    }
    const nextSubjects = subjects.map(s => s.id === finalSubject.id ? finalSubject : s);
    setSubjects(prev => prev.map(s => s.id === finalSubject.id ? finalSubject : s));
    if (authUser) {
      recordSubjectAuditEvent({
        action: 'SUBJECT_UPDATED',
        subject: finalSubject,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { name: existing.name, code: existing.code, fullMarks: existing.fullMarks, status: existing.status } : null
      });
    }
    return { subject: finalSubject, subjects: nextSubjects };
  };

  const archiveSubject = (id: string) => {
    const existing = subjects.find(s => s.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveSubjectPayload(existing, actor);
    setSubjects(prev => prev.map(s => s.id === id ? archived : s));
    if (authUser) {
      recordSubjectAuditEvent({
        action: 'SUBJECT_ARCHIVED',
        subject: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const deleteSubject = (id: string) => {
    const sub = subjects.find(s => s.id === id);
    if (sub) {
      const trashEntry = { id: generateId(), type: 'subject', data: sub, deletedAt: new Date().toLocaleString() };
      setTrashBin(prev => [trashEntry, ...prev]);
      setSubjects(prev => prev.filter(s => s.id !== id));
      void confirmDeleteRecordsCloudSync([{ field: 'subjects', ids: [id] }], [trashEntry], DELETE_CLOUD_FAILURE_MESSAGE);
      if (authUser) {
        recordSubjectAuditEvent({
          action: 'SUBJECT_ARCHIVED',
          subject: sub,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  // Academic Teacher handlers
  const addTeacher = async (teacherData: Omit<AcademicTeacher, 'id'>, loginRole?: UserRole): Promise<{ success: boolean; message?: string; provisioningPromise?: Promise<'synced' | 'skipped' | 'failed'>; nextTeachers?: AcademicTeacher[]; nextUsers?: AppUser[] }> => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { teacher, error } = buildCreateTeacherPayload(teacherData, 'inst_madrasah_primary', actor, teachers);
    if (!teacher) {
      // Validation failed (e.g. duplicate employee code) — surface it instead
      // of silently doing nothing while the UI shows a success toast.
      return { success: false, message: error || 'তথ্য যাচাইয়ে সমস্যা হয়েছে।' };
    }
    if (teacher) {
      // The login role comes from the explicit role chosen in the staff form;
      // without one it is derived from the designation — never hard-coded,
      // otherwise every staff member (e.g. the accountant) becomes a teacher.
      const effectiveRole: UserRole = loginRole ?? deriveRoleFromDesignation(teacher.designation);
      // Step 1: never invent default passwords. Real passwords live in Firebase Auth.
      const rawPassword = teacherData.password?.trim() || undefined;
      const cleanEmail = teacher.email?.trim().toLowerCase() || undefined;
      const cleanPhone = teacher.phone?.trim() || '';
      // Multi-role: additional roles chosen in the staff form ride on
      // teacherData.additionalRoles; they are written to the staff
      // record, the login account and the member document together so
      // the three never disagree.
      const additionalRoles = sanitizeAdditionalRoles(teacherData.additionalRoles, effectiveRole);

      const teacherWithCredentials: AcademicTeacher = {
        ...teacher,
        email: cleanEmail,
        additionalRoles: additionalRoles.length > 0 ? additionalRoles : undefined,
        status: teacherData.status || 'ACTIVE'
      };

      // Truthful-save Step 2: next lists computed once, set, and
      // returned — the caller passes them to confirmStaffCloudSync.
      const nextTeachers = [...teachers, teacherWithCredentials];
      setTeachers(nextTeachers);
      // P2 (sync hardening): queue the FULL new record optimistically,
      // in the same step as setTeachers — not only after a confirm
      // failure. If the app is killed while confirm is pending, the
      // payload already sits in the queue, so the retry replays the
      // stored record instead of losing it. Confirm success clears
      // this field exactly as before; replay logic is untouched.
      queuePendingPayload({ field: 'teachers', op: 'upsert', records: [teacherWithCredentials], updatedBy: confirmActorName() });
      refreshPendingPayloads();
      
      // Auto-sync into institution members store with teacher.id as UID
      const memberData: InstitutionMember = {
        uid: teacher.id,
        institutionId: 'inst_madrasah_primary',
        email: cleanEmail || (cleanPhone ? `teacher.${cleanPhone.replace(/[^0-9]/g, '')}@madrasha.local` : `teacher.${teacher.id}@madrasha.local`),
        displayName: teacher.nameBn || teacher.name,
        phone: cleanPhone,
        roleId: `role_${effectiveRole}`,
        additionalRoleIds: additionalRoles.map(r => roleKeyToRoleId(r)),
        requestedRole: teacher.designation || 'সহকারী শিক্ষক (Teacher)',
        status: 'active',
        assignedClasses: teacher.assignedClasses || [],
        assignedSubjects: teacher.assignedSubjects || [],
        createdAt: teacher.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      setInstitutionMember('inst_madrasah_primary', memberData, teacher.id).catch(() => {});

      // Auto-create/sync AppUser in users list for direct login
      const userObj: AppUser = {
        id: teacher.id,
        name: teacher.name,
        nameBn: teacher.nameBn || teacher.name,
        phone: cleanPhone,
        email: cleanEmail,
        role: effectiveRole,
        additionalRoles: additionalRoles.length > 0 ? [...additionalRoles] : undefined,
        designation: teacher.designation || 'মুয়াল্লিম / সহকারী শিক্ষক',
        assignedClasses: teacher.assignedClasses || [],
        status: 'active',
        createdAt: teacher.createdAt || new Date().toISOString()
      };

      const nextUsers = [
        userObj,
        ...users.filter(u => 
          u.id !== teacher.id && 
          (!cleanEmail || u.email?.toLowerCase() !== cleanEmail) &&
          (!cleanPhone || u.phone !== cleanPhone)
        )
      ];
      setUsers(nextUsers);
      // Same optimistic queue as teachers above: without this, a
      // close mid-confirm loses the login record until the person
      // logs in and it self-heals. Confirm success clears this
      // field exactly as before; replay logic is untouched.
      queuePendingPayload({ field: 'users', op: 'upsert', records: [userObj], updatedBy: confirmActorName() });
      refreshPendingPayloads();

      if (authUser) {
        recordTeacherAuditEvent({
          action: 'TEACHER_CREATED',
          teacher: teacherWithCredentials,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }

      // Auto-provisioning, creation-time (25 Oct 2026): on a secondary
      // app instance, so the admin's session is never disturbed. Real
      // email + stored password only — phone-only records (no email)
      // are skipped and self-heal on first login instead.
      // Batch D (29 Nov 2026): provisioning runs as a promise the
      // caller awaits ONLY for the toast — the cloud confirm must not
      // wait for it (it is a network Auth call with no timeout, and
      // waiting kept the amber badge up 60-120s+ live). The toast still
      // reports the real outcome once it settles, so the 25 Oct
      // truthfulness rule is kept.
      const staffCanonical = getStaffCanonicalEmail(cleanEmail, cleanPhone, teacher.id);
      const provisioningPromise: Promise<'synced' | 'skipped' | 'failed'> =
        staffCanonical && rawPassword
          ? provisionStaffFirebaseUser(staffCanonical, rawPassword, cleanPhone, teacher.id)
              .then((result) => (result === 'failed' ? 'failed' : 'synced'))
              .catch(() => 'failed')
          : Promise.resolve('skipped');
      return { success: true, provisioningPromise, nextTeachers, nextUsers };
    }
    return { success: true };
  };

  // Permanently remove a staff member everywhere at once: the staff record,
  // the linked login account and the institution-member entry. Deleting only
  // one of these used to leave the others behind, so the person kept showing
  // up in the directory and could even log back in via the teachers fallback.
  const deleteTeacher = async (teacherId: string): Promise<{ success: boolean; message?: string }> => {
    const target = teachers.find(t => t.id === teacherId);
    const linkedUser = users.find(u => u.id === teacherId);
    const email = String(target?.email || linkedUser?.email || '').toLowerCase();
    // Phase 2: id OR verified-email ONLY — phone NEVER matches. The
    // old phone rule is exactly what made Arafat undeletable (his
    // dummy number collides with the owner's) and what risked deleting
    // the wrong person on a shared or mistyped number.
    const matches = (x: { id: string; email?: string }) =>
      x.id === teacherId ||
      (email !== '' && String(x.email || '').toLowerCase() === email);

    const matchedUsers = users.filter(matches);
    // Phase 2 narrowed guard (not removed): block ONLY the owner
    // record or the admin's own record — never any other record.
    // The owner message is used ONLY when it really is the owner.
    const adminUid = authUser?.uid;
    const adminIsOwner = String(authUser?.email || adminEmail || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
    const isOwnerTarget =
      (email !== '' && email === SUPER_ADMIN_EMAIL.toLowerCase()) ||
      matchedUsers.some(u => String(u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase());
    if (isOwnerTarget || (adminUid && teacherId === adminUid && adminIsOwner)) {
      return { success: false, message: 'এটা মালিকের অ্যাকাউন্ট, মোছা যাবে না।' };
    }
    if (adminUid && teacherId === adminUid) {
      return { success: false, message: 'নিজের অ্যাকাউন্ট এখান থেকে মোছা যাবে না।' };
    }

    // Phase 1: the delete travels through the delete writer — it
    // removes EXACTLY the matched ids (never a list replacement, so a
    // stale closure can no longer wipe newer staff records) and
    // queues the named ids on failure. Phase 2 trash-first: the
    // removed staff + login-account snapshots go to the bin in the
    // SAME confirmed delete write, so a deleted teacher/user is
    // restorable from the Recycle Bin (previously: permanent, no
    // trash entry).
    const removedTeachers = teachers.filter(matches);
    const removedUsers = users.filter(matches);
    const removedTeacherIds = removedTeachers.map(t => t.id);
    const removedUserIds = removedUsers.map(u => u.id);
    const trashEntries = dedupeTrashEntries(trashBin, [
      ...removedTeachers.map(t => ({ id: generateId(), type: 'teacher', data: t, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'staff_delete' })),
      ...removedUsers.map(u => ({ id: generateId(), type: 'user', data: u, deletedAt: new Date().toLocaleString(), deletedBy: confirmActorName(), reason: 'staff_delete' })),
    ]);
    if (trashEntries.length > 0) {
      setTrashBin(prev => [...trashEntries, ...prev]);
    }

    setTeachers(prev => prev.filter(t => !matches(t)));
    setUsers(prev => prev.filter(u => !matches(u)));

    // Cloud confirmation (25 Oct 2026 follow-up, Phase 1 writer):
    // previously this returned success unconditionally while the real
    // cloud write lived in the debounced auto-sync and could fail
    // silently — so a "deleted" record came back on the next
    // hydration. Now the delete writer is awaited here and a failure
    // is reported plainly instead of a false success.
    const cloudSync = await confirmDeleteRecordsCloudSync(
      [
        { field: 'teachers', ids: removedTeacherIds },
        { field: 'users', ids: removedUserIds },
      ],
      trashEntries,
      DELETE_CLOUD_FAILURE_MESSAGE
    );
    if (!cloudSync.success) {
      // 5 Dec 2026 (audit fix, Problem 1b mechanism A): a failed trash
      // confirm restores the records visibly — deleteStudent does
      // this; deleteTeacher left them out of the lists while the cloud
      // still held them live (MDR-T019, 5 Dec audit). The queue lives
      // only in this browser's localStorage, so a failed confirm on a
      // discarded profile is unrecoverable — the user must see it failed.
      setTeachers(prev => [...prev, ...removedTeachers.filter(t => !prev.some(p => p.id === t.id))]);
      setUsers(prev => [...prev, ...removedUsers.filter(u => !prev.some(p => p.id === u.id))]);
      if (trashEntries.length > 0) {
        const mintedIds = new Set(trashEntries.map(e => e.id));
        setTrashBin(prev => prev.filter(t => !mintedIds.has(t.id)));
      }
      removePendingDeletePayload('teachers', removedTeacherIds);
      removePendingDeletePayload('users', removedUserIds);
      unmarkRecordsDeleted('teachers', removedTeacherIds);
      unmarkRecordsDeleted('users', removedUserIds);
      refreshPendingPayloads();
      setCloudStatus('error');
      return { success: false, message: cloudSync.message };
    }
    setCloudStatus('connected');
    setCloudLastSynced(new Date().toLocaleTimeString());
    // Phase 2 honest member cleanup: member docs are deleted ONLY
    // after the cloud confirm (never before), and partial failures are
    // reported instead of swallowed.
    const memberUids = Array.from(new Set([teacherId, ...matchedUsers.map(u => u.id)]));
    const memberRes = await deleteInstitutionMembers('inst_madrasah_primary', memberUids);
    try { await refreshPendingMembers(); } catch {}
    if (!memberRes.ok) {
      return { success: true, message: `শিক্ষক/কর্মী ও তার লগইন অ্যাকাউন্ট রিসাইকেল বিনে পাঠানো হয়েছে। তবে ${memberRes.failedUids.length}টি member তথ্য মোছা যায়নি — আবার চেষ্টা করুন।` };
    }
    return { success: true, message: 'শিক্ষক/কর্মী ও তার লগইন অ্যাকাউন্ট রিসাইকেল বিনে পাঠানো হয়েছে — প্রয়োজনে ফিরিয়ে আনা যাবে।' };
  };

  // Truthful-save cloud confirmation (25 Oct 2026) — teacher attendance
  // and accountant fee collections only. Both previously showed success
  // on local save while the real cloud write lived in the debounced
  // auto-sync and could fail silently. These functions await a targeted
  // one-field main_store write (deleteTeacher template) and report the
  // truth: success only on a confirmed write, otherwise a failure that
  // keeps the data local and queues it for retry. They never drop local
  // data, never touch other fields, and never change the auto-sync
  // behavior for other operations.
  const confirmActorName = () =>
    currentUser?.name || currentUser?.email || auth.currentUser?.email || authUser?.email || adminEmail || 'system_user';


  // ---------------------------------------------------------------
  // Phase 1 (sync hardening) helpers: diff, preservation, confirms.
  // ---------------------------------------------------------------

  /** Key-order-insensitive JSON compare for one record. */
  const stableStringify = (value: any): string => {
    // JSON-consistent (30 Nov 2026, teacher badge — same fix as
    // services/payloadQueue.ts): undefined-valued object keys are
    // SKIPPED and undefined array elements render as null, so a
    // record compares equal to its own JSON round-trip. Otherwise a
    // diff against a localStorage/Firestore copy reports a false
    // change for keys that are merely undefined in memory.
    if (value === undefined) return 'null';
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  };

  /** Records in `current` that are new or changed vs `confirmed`. */
  const diffRecords = (field: string, confirmed: any[] | undefined, current: any[]): any[] => {
    // Anti-resurrection guard (A6): any record present in trashBin must NEVER be
    // diffed as a new delta and pushed back to the cloud.
    const trashedIds = new Set<string>();
    (trashBin || []).forEach((t: any) => {
      if (t?.id) trashedIds.add(String(t.id));
      if (t?.data?.id) trashedIds.add(String(t.data.id));
    });
    return diffChangedRecords(confirmed, current, fieldKeyFn(field), trashedIds);
  };

  const confirmUpsertSuccess = (field: string, list: any[], legacyKind?: string) => {
    lastConfirmedRef.current[field] = mergeRecordsByKey(lastConfirmedRef.current[field] || [], list, fieldKeyFn(field));
    // Content-aware clear (edit reload-race, 26 Nov 2026): drop only
    // the records this confirm actually covered — a concurrent
    // confirm must never wipe a newer queued edit under the same key.
    clearConfirmedUpsertRecords(field, list);
    if (legacyKind) clearPendingConfirm(legacyKind as any);
    refreshPendingPayloads();
    schedulePortalRebuild();
    setCloudStatus('connected');
    setCloudLastSynced(new Date().toLocaleTimeString());
  };

  const confirmUpsertFailure = (field: string, list: any[]) => {
    const delta = diffRecords(field, lastConfirmedRef.current[field], list);
    if (delta.length > 0) {
      queuePendingPayload({ field, op: 'upsert', records: delta, updatedBy: confirmActorName() });
      refreshPendingPayloads();
    }
    setCloudStatus('error');
  };

  // Cache-first (4 Dec 2026): while the feeds have not hydrated, an
  // explicit save must queue-only — a stale full list must never
  // overwrite newer cloud records for the same id. Returns true when
  // the caller must skip its cloud write (delta already queued; the
  // hydration retry replays it). The caller returns { success: true }
  // — the save landed locally + queued, the modal stays closed and
  // the Diagnostics queue shows it pending. Never call
  // confirmUpsertSuccess on this path: it would clear the queue
  // unconfirmed and mark the local list as confirmed.
  const queueOnlyWhileCached = (field: string, list: any[]): boolean => {
    if (cloudHydratedRef.current) return false;
    const delta = diffRecords(field, lastConfirmedRef.current[field], list);
    if (delta.length > 0) {
      queuePendingPayload({ field, op: 'upsert', records: delta, updatedBy: confirmActorName() });
      refreshPendingPayloads();
    }
    return true;
  };
  const queueScalarOnlyWhileCached = (field: string, value: any): boolean => {
    if (cloudHydratedRef.current) return false;
    queuePendingPayload({ field, op: 'upsert', scalarValue: value, hasScalar: true, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    return true;
  };

  const confirmScalarSuccess = (field: string, value: any) => {
    lastConfirmedRef.current[field] = value;
    clearPendingPayloadsForField(field);
    refreshPendingPayloads();
    schedulePortalRebuild();
    setCloudStatus('connected');
    setCloudLastSynced(new Date().toLocaleTimeString());
  };

  const confirmScalarFailure = (field: string, value: any) => {
    queuePendingPayload({ field, op: 'upsert', scalarValue: value, hasScalar: true, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    setCloudStatus('error');
  };

  // Phase 1: the localStorage key each snapshot field mirrors to (the
  // same keys applyRemoteData writes). Used by preservation so a
  // merged list persists, not just renders.
  const FIELD_LOCALSTORAGE_KEY: Record<string, string> = {
    students: 'students',
    subjects: 'subjects',
    exams: 'exams',
    marks: 'marks',
    remarks: 'remarks',
    classes: 'classes',
    academicYears: 'academicYears',
    sections: 'sections',
    transactions: 'madrasha_transactions',
    feeStructures: 'madrasha_fee_structures',
    feeTypes: 'madrasha_fee_types',
    trashBin: 'madrasha_trash_bin',
    promotionHistory: 'madrasha_promotion_history',
    teachers: 'teachers',
    staffLeaves: 'madrasah_staff_leaves',
    classSubjectAssignments: 'madrasha_class_subject_assignments',
    teacherSubjectAssignments: 'madrasha_teacher_subject_assignments',
    classTeacherAssignments: 'madrasha_class_teacher_assignments',
    examSubjectAssignments: 'madrasha_exam_subject_assignments',
    users: 'madrasha_app_users',
    notices: 'madrasha_notices',
  };

  /**
   * Phase 1 (Sadia fix, snapshot side): merge queued payloads back
   * over the just-applied snapshot lists. Only fields the snapshot
   * actually touched are considered (an absent field leaves local
   * state — and its queued records — untouched already). Service-
   * backed fields (attendance, schedule) are repaired in the services
   * too, because snapshot hydration overwrote them there as well.
   */
  const preserveQueuedPayloads = (snapshotApplied: Record<string, any>) => {
    const queued = readPendingPayloads();
    if (queued.length === 0) return;
    const applyList = (field: string, merged: any[]) => {
      switch (field) {
        case 'students': setStudents(merged); break;
        case 'subjects': setSubjects(merged); break;
        case 'exams': setExams(merged); break;
        case 'marks': setMarks(visibleMarks(merged)); break;
        case 'remarks': setRemarks(merged); break;
        case 'classes': setClasses(sortClassesByOrder(merged)); break;
        case 'academicYears': setAcademicYears(merged); break;
        case 'sections': setSections(merged); break;
        case 'transactions': setTransactions(merged); break;
        case 'feeStructures': setFeeStructures(merged); break;
        case 'feeTypes': setFeeTypes(merged); break;
        case 'trashBin': setTrashBin(merged); break;
        case 'promotionHistory': setPromotionHistory(merged); break;
        case 'teachers': setTeachers(merged); break;
        case 'staffLeaves': setStaffLeaves(merged); break;
        case 'classSubjectAssignments': setClassSubjectAssignments(merged); break;
        case 'teacherSubjectAssignments': setTeacherSubjectAssignments(merged); break;
        case 'classTeacherAssignments': setClassTeacherAssignments(merged); break;
        case 'examSubjectAssignments': setExamSubjectAssignments(merged); break;
        case 'users': setUsers(merged); break;
        case 'notices': setNotices(merged); break;
        default: break;
      }
      const key = FIELD_LOCALSTORAGE_KEY[field];
      if (key) {
        try { localStorage.setItem(key, JSON.stringify(merged)); } catch {}
      }
    };
    for (const field of Object.keys(snapshotApplied)) {
      if (field === 'schoolProfile' || field === 'markEntryEnabled') continue;
      if (queuedKeysForField(field, queued).size === 0) continue;
      if (field === 'dailyStudentAttendance') {
        const deltas: any[] = [];
        queued.forEach((item) => {
          if (item.op === 'upsert' && item.field === field && item.records) deltas.push(...item.records);
        });
        if (deltas.length > 0) {
          // Snapshot merge lets cloud win on key conflict; queued
          // deltas are newer local truth, so they re-win here.
          dailyAttendanceService.mergeStudentRecords(deltas);
          setDailyStudentAttendance(dailyAttendanceService.getAllStudentRecords());
        }
        continue;
      }
      if (field === 'dailyStaffAttendance') {
        const deltas: any[] = [];
        queued.forEach((item) => {
          if (item.op === 'upsert' && item.field === field && item.records) deltas.push(...item.records);
        });
        if (deltas.length > 0) {
          dailyAttendanceService.mergeStaffRecords(deltas);
          setDailyStaffAttendance(dailyAttendanceService.getAllStaffRecords());
        }
        continue;
      }
      const merged = mergeQueuedIntoList(snapshotApplied[field], field, queued);
      if (field === 'classRoutines') {
        academicScheduleService.replaceRoutines(merged as ClassRoutineItem[]);
        setClassRoutines(merged);
      } else if (field === 'syllabusItems') {
        academicScheduleService.replaceSyllabusItems(merged as SyllabusItem[]);
        setSyllabusItems(merged);
      } else if (field === 'calendarEvents') {
        academicScheduleService.replaceCalendarEvents(merged as AcademicCalendarEvent[]);
        setCalendarEvents(merged);
      } else {
        applyList(field, merged);
      }
    }
  };

  /**
   * Phase 1 diff/union push, shared by the auto-sync effect and the
   * manual force push. Writes ONLY new/changed records (union), never
   * a list replacement, and never a deletion. Returns whether any
   * write happened and which fields failed (their deltas are queued).
   */
  const pushDiffToCloud = async (): Promise<{ wrote: boolean; failedFields: string[] }> => {
    const queued = readPendingPayloads();
    const actor = confirmActorName();
    const failedFields: string[] = [];
    let wrote = false;
    const currentByField: Record<string, any[]> = {
      students, subjects, exams, examSubjectAssignments, classSubjectAssignments,
      teacherSubjectAssignments, classTeacherAssignments, marks, remarks, classes,
      academicYears, sections, transactions, feeStructures, feeTypes,
      promotionHistory, notices, staffLeaves, dailyStudentAttendance,
      dailyStaffAttendance,
    };
    const singleWriters: Record<string, (records: any[], actor: string) => Promise<void>> = {
      students: writeStudentsFieldToCloud,
      subjects: writeSubjectsFieldToCloud,
      exams: writeExamsFieldToCloud,
      examSubjectAssignments: writeExamSubjectAssignmentsFieldToCloud,
      classSubjectAssignments: writeClassSubjectAssignmentsFieldToCloud,
      teacherSubjectAssignments: writeTeacherSubjectAssignmentsFieldToCloud,
      classTeacherAssignments: writeClassTeacherAssignmentsFieldToCloud,
      marks: writeMarksFieldToCloud,
      remarks: writeRemarksFieldToCloud,
      classes: writeClassesFieldToCloud,
      academicYears: writeAcademicYearsFieldToCloud,
      sections: writeSectionsFieldToCloud,
      transactions: writeTransactionsFieldToCloud,
      feeStructures: writeFeeStructuresFieldToCloud,
      feeTypes: writeFeeTypesFieldToCloud,
      promotionHistory: writePromotionHistoryFieldToCloud,
      notices: writeNoticesFieldToCloud,
      staffLeaves: writeStaffLeavesFieldToCloud,
      dailyStudentAttendance: writeAttendanceFieldToCloud,
      dailyStaffAttendance: writeStaffAttendanceFieldToCloud,
    };
    for (const field of Object.keys(singleWriters)) {
      // Retry owns queued fields — the diff must not fight it.
      if (queuedKeysForField(field, queued).size > 0) continue;
      const delta = diffRecords(field, lastConfirmedRef.current[field], currentByField[field] || []);
      if (delta.length === 0) continue;
      try {
        await singleWriters[field](delta, actor);
        lastConfirmedRef.current[field] = mergeRecordsByKey(lastConfirmedRef.current[field] || [], delta, fieldKeyFn(field));
        removePendingPayloadRecords(field, delta.map((r) => fieldKeyFn(field)(r)));
        wrote = true;
      } catch (e: any) {
        console.warn(`Phase 1 diff sync failed for ${field}:`, e?.message || e);
        failedFields.push(field);
        queuePendingPayload({ field, op: 'upsert', records: delta, updatedBy: actor });
      }
    }
    // Staff travels together (teachers + users in one write).
    if (queuedKeysForField('teachers', queued).size === 0 && queuedKeysForField('users', queued).size === 0) {
      const tDelta = diffRecords('teachers', lastConfirmedRef.current['teachers'], teachers);
      const uDelta = diffRecords('users', lastConfirmedRef.current['users'], users);
      if (tDelta.length > 0 || uDelta.length > 0) {
        try {
          await writeStaffFieldsToCloud(tDelta, uDelta, actor);
          lastConfirmedRef.current['teachers'] = mergeRecordsByKey(lastConfirmedRef.current['teachers'] || [], tDelta, fieldKeyFn('teachers'));
          lastConfirmedRef.current['users'] = mergeRecordsByKey(lastConfirmedRef.current['users'] || [], uDelta, fieldKeyFn('users'));
          wrote = true;
        } catch (e: any) {
          console.warn('Phase 1 diff sync failed for staff:', e?.message || e);
          failedFields.push('teachers', 'users');
          if (tDelta.length > 0) queuePendingPayload({ field: 'teachers', op: 'upsert', records: tDelta, updatedBy: actor });
          if (uDelta.length > 0) queuePendingPayload({ field: 'users', op: 'upsert', records: uDelta, updatedBy: actor });
        }
      }
    }
    // Schedule travels together (routines + syllabus + calendar).
    if (['classRoutines', 'syllabusItems', 'calendarEvents'].every((f) => queuedKeysForField(f, queued).size === 0)) {
      const rDelta = diffRecords('classRoutines', lastConfirmedRef.current['classRoutines'], classRoutines);
      const sDelta = diffRecords('syllabusItems', lastConfirmedRef.current['syllabusItems'], syllabusItems);
      const cDelta = diffRecords('calendarEvents', lastConfirmedRef.current['calendarEvents'], calendarEvents);
      if (rDelta.length > 0 || sDelta.length > 0 || cDelta.length > 0) {
        try {
          await writeScheduleFieldsToCloud(rDelta, sDelta, cDelta, actor);
          lastConfirmedRef.current['classRoutines'] = mergeRecordsByKey(lastConfirmedRef.current['classRoutines'] || [], rDelta, fieldKeyFn('classRoutines'));
          lastConfirmedRef.current['syllabusItems'] = mergeRecordsByKey(lastConfirmedRef.current['syllabusItems'] || [], sDelta, fieldKeyFn('syllabusItems'));
          lastConfirmedRef.current['calendarEvents'] = mergeRecordsByKey(lastConfirmedRef.current['calendarEvents'] || [], cDelta, fieldKeyFn('calendarEvents'));
          wrote = true;
        } catch (e: any) {
          console.warn('Phase 1 diff sync failed for schedule:', e?.message || e);
          failedFields.push('classRoutines', 'syllabusItems', 'calendarEvents');
          if (rDelta.length > 0) queuePendingPayload({ field: 'classRoutines', op: 'upsert', records: rDelta, updatedBy: actor });
          if (sDelta.length > 0) queuePendingPayload({ field: 'syllabusItems', op: 'upsert', records: sDelta, updatedBy: actor });
          if (cDelta.length > 0) queuePendingPayload({ field: 'calendarEvents', op: 'upsert', records: cDelta, updatedBy: actor });
        }
      }
    }
    // Scalars: schoolProfile (object) and markEntryEnabled (boolean).
    if (!hasQueuedUpsertForField('schoolProfile', queued) && stableStringify(lastConfirmedRef.current['schoolProfile']) !== stableStringify(schoolProfile)) {
      try {
        await writeSchoolProfileFieldToCloud(schoolProfile as any, actor);
        lastConfirmedRef.current['schoolProfile'] = schoolProfile;
        wrote = true;
      } catch (e: any) {
        console.warn('Phase 1 diff sync failed for schoolProfile:', e?.message || e);
        failedFields.push('schoolProfile');
        queuePendingPayload({ field: 'schoolProfile', op: 'upsert', scalarValue: schoolProfile, hasScalar: true, updatedBy: actor });
      }
    }
    if (!hasQueuedUpsertForField('markEntryEnabled', queued) && lastConfirmedRef.current['markEntryEnabled'] !== markEntryEnabled) {
      try {
        await writeMarkEntryEnabledFieldToCloud(markEntryEnabled, actor);
        lastConfirmedRef.current['markEntryEnabled'] = markEntryEnabled;
        wrote = true;
      } catch (e: any) {
        console.warn('Phase 1 diff sync failed for markEntryEnabled:', e?.message || e);
        failedFields.push('markEntryEnabled');
        queuePendingPayload({ field: 'markEntryEnabled', op: 'upsert', scalarValue: markEntryEnabled, hasScalar: true, updatedBy: actor });
      }
    }
    refreshPendingPayloads();
    return { wrote, failedFields };
  };

  /**
   * Phase 1 generic delete confirm: removals name their ids, trash
   * entries travel in the same write. Trash-first UI (which deletes
   * gain trash entries) is Phase 2; this writer accepts an empty
   * trash list so today's no-trash deletes keep their behavior while
   * gaining confirmation + payload queuing.
   */
  const confirmDeleteRecordsCloudSync = async (
    removals: { field: string; ids: string[] }[],
    trashEntries: { id: string }[],
    failureMessage?: string
  ): Promise<CloudConfirmResult> => {
    // 2 Dec 2026 reload-race fix (E.2i): pre-queue the delete
    // SYNCHRONOUSLY before the write — the confirmStudentDeleteCloudSync
    // pattern (25 Nov). A reload mid-confirm then leaves a queue entry
    // and the boot retry replays the delete instead of resurrecting it.
    // The failure path re-queues the same op (merged by ids, no dupes).
    queuePendingPayload({ op: 'delete', removals, trashEntries, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    if (!cloudHydratedRef.current) return { success: true };
    const result = await confirmCloudWrite(
      () => writeDeleteFieldsToCloud(removals, trashEntries, confirmActorName()),
      failureMessage || DELETE_CLOUD_FAILURE_MESSAGE
    );
    if (result.success) {
      for (const removal of removals) {
        const keyFn = fieldKeyFn(removal.field);
        lastConfirmedRef.current[removal.field] = (lastConfirmedRef.current[removal.field] || []).filter((r: any) => !removal.ids.includes(keyFn(r)));
        clearPendingPayloadsForField(removal.field);
      }
      // The pre-queued op survives the field clears with its trash
      // entries alone — drop those too once the write is confirmed
      // (the student-delete path does the same).
      if (trashEntries.length > 0) {
        clearPendingPayloadsForField('trashBin');
      }
      if (trashEntries.length > 0) {
        lastConfirmedRef.current['trashBin'] = mergeRecordsByKey(lastConfirmedRef.current['trashBin'] || [], trashEntries, (r: any) => (r.id ? String(r.id) : ''));
      }
      // Batch J (4 Dec 2026): re-evaluate the trash takeover now that
      // lastConfirmedRef moved — hidden collection entries surface
      // without waiting for the next trash snapshot.
      applyTrashTakeover(lastCollectionTrashRef.current);
      refreshPendingPayloads();
      schedulePortalRebuild();
      setCloudStatus('connected');
      setCloudLastSynced(new Date().toLocaleTimeString());
    } else {
      queuePendingPayload({ op: 'delete', removals, trashEntries, updatedBy: confirmActorName() });
      refreshPendingPayloads();
      setCloudStatus('error');
    }
    return result;
  };

  /** Phase 1 trash-op confirm: restore / permanent-delete / empty. */
  const confirmTrashOpCloudSync = async (
    removeTrashIds: string[],
    upserts: Record<string, any[]>,
    failureMessage?: string
  ): Promise<CloudConfirmResult> => {
    if (!cloudHydratedRef.current) {
      queuePendingPayload({ op: 'trashOp', removeTrashIds, upserts, updatedBy: confirmActorName() });
      refreshPendingPayloads();
      return { success: true };
    }
    const result = await confirmCloudWrite(
      () => writeTrashOpToCloud(removeTrashIds, upserts, confirmActorName()),
      failureMessage || TRASH_CLOUD_FAILURE_MESSAGE
    );
    if (result.success) {
      // 4 Dec 2026 (Batch L): mirror the writer's key-removal — the
      // cloud bin lost the stacked twins too, so the local baseline
      // must drop them as well, or a twin briefly reappears in the
      // bin until the next snapshot heals it.
      lastConfirmedRef.current['trashBin'] = computeTrashOpRemoval(lastConfirmedRef.current['trashBin'] || [], removeTrashIds).remainingTrash;
      for (const [field, records] of Object.entries(upserts)) {
        lastConfirmedRef.current[field] = mergeRecordsByKey(lastConfirmedRef.current[field] || [], records, fieldKeyFn(field));
        clearPendingPayloadsForField(field);
      }
      clearPendingPayloadsForField('trashBin');
      refreshPendingPayloads();
      // 13 Dec 2026: heal in-session like the delete path — a trash
      // snapshot that landed mid-restore re-filtered lists through
      // the old bin; re-run takeover with the updated baseline.
      applyTrashTakeover(lastCollectionTrashRef.current);
      schedulePortalRebuild();
      setCloudStatus('connected');
      setCloudLastSynced(new Date().toLocaleTimeString());
    } else {
      queuePendingPayload({ op: 'trashOp', removeTrashIds, upserts, updatedBy: confirmActorName() });
      refreshPendingPayloads();
      setCloudStatus('error');
    }
    return result;
  };

  const confirmAttendanceCloudSync = async (): Promise<CloudConfirmResult> => {
    const records = dailyAttendanceService.getAllStudentRecords();
    setDailyStudentAttendance(records);
    if (queueOnlyWhileCached('dailyStudentAttendance', records)) return { success: true };
    // Instant save (16 Dec 2026): write only the delta vs the last
    // cloud-confirmed baseline, pre-queued synchronously so a reload
    // mid-confirm replays it. The full history never re-writes.
    const delta = diffRecords('dailyStudentAttendance', lastConfirmedRef.current['dailyStudentAttendance'], records);
    if (delta.length === 0) return { success: true };
    queuePendingPayload({ field: 'dailyStudentAttendance', op: 'upsert', records: delta, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    const result = await serializeFieldConfirm('dailyStudentAttendance', () =>
      confirmCloudWrite(
        () => writeAttendanceFieldToCloud(delta as any, confirmActorName()),
        ATTENDANCE_CLOUD_FAILURE_MESSAGE,
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('dailyStudentAttendance', delta, 'attendance');
    } else {
      confirmUpsertFailure('dailyStudentAttendance', records);
    }
    return result;
  };

  const confirmStaffAttendanceCloudSync = async (): Promise<CloudConfirmResult> => {
    const records = dailyAttendanceService.getAllStaffRecords();
    setDailyStaffAttendance(records);
    if (queueOnlyWhileCached('dailyStaffAttendance', records)) return { success: true };
    // Instant save (16 Dec 2026): write only the delta vs the last
    // cloud-confirmed baseline, pre-queued synchronously so a reload
    // mid-confirm replays it. The full history never re-writes.
    const delta = diffRecords('dailyStaffAttendance', lastConfirmedRef.current['dailyStaffAttendance'], records);
    if (delta.length === 0) return { success: true };
    queuePendingPayload({ field: 'dailyStaffAttendance', op: 'upsert', records: delta, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    const result = await serializeFieldConfirm('dailyStaffAttendance', () =>
      confirmCloudWrite(
        () => writeStaffAttendanceFieldToCloud(delta as any, confirmActorName()),
        ATTENDANCE_CLOUD_FAILURE_MESSAGE,
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('dailyStaffAttendance', delta, 'staffAttendance');
    } else {
      confirmUpsertFailure('dailyStaffAttendance', records);
    }
    return result;
  };

  const confirmFeeCloudSync = async (
    nextTransactions?: FinanceTransaction[],
    failureMessage?: string
  ): Promise<CloudConfirmResult> => {
    const list = nextTransactions ?? transactionsRef.current;
    if (queueOnlyWhileCached('transactions', list)) return { success: true };
    // Instant save (16 Dec 2026): delta only, pre-queued (see attendance).
    const delta = diffRecords('transactions', lastConfirmedRef.current['transactions'], list);
    if (delta.length === 0) return { success: true };
    queuePendingPayload({ field: 'transactions', op: 'upsert', records: delta, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    const result = await serializeFieldConfirm('transactions', () =>
      confirmCloudWrite(
        () => writeTransactionsFieldToCloud(delta as any, confirmActorName()),
        failureMessage || FEE_CLOUD_FAILURE_MESSAGE,
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('transactions', delta, 'fee');
    } else {
      confirmUpsertFailure('transactions', list);
    }
    return result;
  };;

  // Truthful-save Step 2 (25 Oct 2026): the same pattern for marks,
  // students, student delete, staff, notices, and schedule. Save-time
  // callers pass explicit next-lists (state has not landed yet); the
  // no-arg retry path reads through the refs above. Schedule reads the
  // academicScheduleService singleton (always fresh, like attendance).
  const confirmMarksCloudSync = async (
    nextMarks?: MarkRecord[]
  ): Promise<CloudConfirmResult> => {
    const list = nextMarks ?? marksRef.current;
    if (queueOnlyWhileCached('marks', list)) {
      // Truthful (23 Dec night photo): queued-only is NOT cloud
      // success — the badge stays, so the UI must not show ✓.
      // Hydration completion auto-replays the queue.
      return { success: false, queued: true, message: 'নম্বর এই ডিভাইসে সংরক্ষিত আছে — cloud সংযোগ তৈরি হলেই যাবে, তখন ব্যাজ সরে যাবে।' };
    }
    // Instant save (16 Dec 2026): write only the delta vs the last
    // cloud-confirmed baseline, pre-queued synchronously so a reload
    // mid-confirm replays it. The full history never re-writes.
    const delta = diffRecords('marks', lastConfirmedRef.current['marks'], list);
    if (delta.length === 0) {
      // Baseline already matches (e.g. the write landed but its
      // confirm timed out, then the snapshot updated the baseline):
      // drop queue entries this list covers, and REPLAY any older
      // queued marks records still stuck — otherwise the amber
      // 'cloud-এ যায়নি' badge survives every successful save.
      clearConfirmedUpsertRecords('marks', list);
      const queuedMarksRecords = readPendingPayloads()
        .filter((i) => i.op === 'upsert' && i.field === 'marks')
        .flatMap((i) => i.records || []);
      refreshPendingPayloads();
      if (queuedMarksRecords.length === 0) return { success: true };
      const replay = await serializeFieldConfirm('marks', () =>
        confirmCloudWrite(
          () => writeMarksFieldToCloud(queuedMarksRecords as any, confirmActorName()),
          MARKS_CLOUD_FAILURE_MESSAGE,
          { includeRawError: true }
        )
      );
      if (replay.success) {
        confirmUpsertSuccess('marks', queuedMarksRecords, 'marks');
      } else {
        refreshPendingPayloads();
      }
      return replay.success ? replay : { ...replay, queued: true };
    }
    queuePendingPayload({ field: 'marks', op: 'upsert', records: delta, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    const result = await serializeFieldConfirm('marks', () =>
      confirmCloudWrite(
        () => writeMarksFieldToCloud(delta as any, confirmActorName()),
        MARKS_CLOUD_FAILURE_MESSAGE,
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('marks', delta, 'marks');
    } else {
      confirmUpsertFailure('marks', list);
    }
    return result;
  };

  const confirmStudentsCloudSync = async (
    nextStudents?: Student[]
  ): Promise<CloudConfirmResult> => {
    const list = nextStudents ?? studentsRef.current;
    // Queue the delta SYNCHRONOUSLY before the confirm starts: if
    // the tab/PC closes while the 90s confirm is still pending, this
    // queue entry is what saves the record (Bug 2 — queueing only on
    // failure leaves nothing behind). The success path clears it;
    // the failure path re-queues the same delta (merged by key, so
    // no duplicate writes). One funnel covers every student-save
    // path (StudentManager, admission, TC, promotion, mobile, portal).
    const delta = diffRecords('students', lastConfirmedRef.current['students'], list);
    if (delta.length > 0) {
      queuePendingPayload({ field: 'students', op: 'upsert', records: delta, updatedBy: confirmActorName() });
      refreshPendingPayloads();
    }
    // 2 Dec 2026 reload-race fix (E.1): serialize same-field confirms —
    // two concurrent full-list writes raced last-write-wins (ADD then
    // EDIT: the stale ADD write could commit after the EDIT write and
    // silently lose the edit, because the queue was already empty).
    // The chain makes the newest list commit last; the delta queued
    // above stays queued until its own write lands.
    if (!cloudHydratedRef.current) return { success: true };
    if (delta.length === 0) return { success: true };
    const result = await serializeFieldConfirm('students', () =>
      confirmCloudWrite(
        // Instant save: delta only, never the full 173-student list.
        () => writeStudentsFieldToCloud(delta as any, confirmActorName()),
        STUDENTS_CLOUD_FAILURE_MESSAGE,
        // 7 Nov 2026 emergency: the student form must SHOW the real reason
        // (timeout vs refusal) — a swallowed generic message looks exactly
        // like a dead Save button.
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('students', delta, 'students');
    } else {
      confirmUpsertFailure('students', list);
    }
    return result;
  };

  // Phase 1: the student delete now travels through the non-union
  // delete writer (rank-3 fix: the old union merged the deleted
  // student back from cloud). Ids derive ONLY from trash entries —
  // never from "cloud minus local", which would delete newer cloud
  // students a stale device never saw.
  const confirmStudentDeleteCloudSync = async (
    nextStudents?: Student[],
    nextTrashBin?: TrashItem[]
  ): Promise<CloudConfirmResult> => {
    const studentList = nextStudents ?? studentsRef.current;
    const trashList = nextTrashBin ?? trashBinRef.current;
    let op: { deletedIds: string[]; trashEntries: { id: string }[] };
    try {
      op = deriveStudentDeleteOp(studentList, trashList);
    } catch (e: any) {
      setCloudStatus('error');
      return { success: false, message: e?.message || STUDENT_DELETE_CLOUD_FAILURE_MESSAGE };
    }
    // Reload-race fix (25 Nov 2026): queue the delete SYNCHRONOUSLY
    // before the confirm starts — the confirmStudentsCloudSync
    // pattern. Until the confirm clears it, the queued entry keeps
    // the student filtered out of any snapshot and the retry replays
    // the delete, so a reload mid-confirm cannot resurrect it. The
    // failure path re-queues the same op (merged by key, so no
    // duplicate write).
    queuePendingPayload({ op: 'delete', removals: [{ field: 'students', ids: op.deletedIds }], trashEntries: op.trashEntries, updatedBy: confirmActorName() });
    refreshPendingPayloads();
    if (!cloudHydratedRef.current) return { success: true };
    const result = await confirmCloudWrite(
      () => writeDeleteFieldsToCloud([{ field: 'students', ids: op.deletedIds }], op.trashEntries, confirmActorName()),
      STUDENT_DELETE_CLOUD_FAILURE_MESSAGE
    );
    if (result.success) {
      clearPendingConfirm('studentDelete');
      lastConfirmedRef.current['students'] = (lastConfirmedRef.current['students'] || []).filter((s: any) => !op.deletedIds.includes(s.id));
      lastConfirmedRef.current['trashBin'] = mergeRecordsByKey(lastConfirmedRef.current['trashBin'] || [], op.trashEntries, (r: any) => (r.id ? String(r.id) : ''));
      clearPendingPayloadsForField('students');
      clearPendingPayloadsForField('trashBin');
      refreshPendingPayloads();
      schedulePortalRebuild();
      setCloudStatus('connected');
      setCloudLastSynced(new Date().toLocaleTimeString());
    } else {
      queuePendingPayload({ op: 'delete', removals: [{ field: 'students', ids: op.deletedIds }], trashEntries: op.trashEntries, updatedBy: confirmActorName() });
      refreshPendingPayloads();
      setCloudStatus('error');
    }
    return result;
  };

  const confirmStaffCloudSync = async (
    nextTeachers?: AcademicTeacher[],
    nextUsers?: AppUser[]
  ): Promise<CloudConfirmResult> => {
    const teacherList = nextTeachers ?? teachersRef.current;
    const userList = nextUsers ?? usersRef.current;
    // Pre-queue the delta SYNCHRONOUSLY before the confirm starts
    // (student pattern, edit reload-race 26 Nov 2026): a reload
    // mid-confirm must leave something to retry. The success path
    // clears only the confirmed records, so a newer queued edit
    // under the same key survives a concurrent confirm.
    const teacherDelta = diffRecords('teachers', lastConfirmedRef.current['teachers'], teacherList);
    if (teacherDelta.length > 0) {
      queuePendingPayload({ field: 'teachers', op: 'upsert', records: teacherDelta, updatedBy: confirmActorName() });
    }
    const userDelta = diffRecords('users', lastConfirmedRef.current['users'], userList);
    if (userDelta.length > 0) {
      queuePendingPayload({ field: 'users', op: 'upsert', records: userDelta, updatedBy: confirmActorName() });
    }
    if (teacherDelta.length > 0 || userDelta.length > 0) refreshPendingPayloads();
    // 2 Dec 2026 reload-race fix (E.1): same-field serialization as
    // the students confirm — the teachers+users write goes out as one
    // call, so one 'staff' chain orders it against other staff saves.
    if (!cloudHydratedRef.current) return { success: true };
    if (teacherDelta.length === 0 && userDelta.length === 0) return { success: true };
    const result = await serializeFieldConfirm('staff', () =>
      confirmCloudWrite(
        () => writeStaffFieldsToCloud(teacherDelta as any, userDelta as any, confirmActorName()),
        STAFF_CLOUD_FAILURE_MESSAGE,
        // 7 Nov 2026 Job 3 (staff instant save): the background confirm
        // must SHOW the real reason (timeout vs refusal) — a swallowed
        // generic message looks exactly like a dead Save button. Same as
        // the student and fee fixes.
        { includeRawError: true }
      )
    );
    if (result.success) {
      confirmUpsertSuccess('teachers', teacherDelta, 'staff');
      confirmUpsertSuccess('users', userDelta, 'staff');
    } else {
      confirmUpsertFailure('teachers', teacherList);
      confirmUpsertFailure('users', userList);
    }
    return result;
  };

  const confirmNoticesCloudSync = async (
    nextNotices?: NoticeItem[]
  ): Promise<CloudConfirmResult> => {
    const list = nextNotices ?? noticesRef.current;
    if (queueOnlyWhileCached('notices', list)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeNoticesFieldToCloud(list, confirmActorName()),
      NOTICES_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 2: the dashboard widget (and NoticeBoard) must
      // SHOW the real reason (timeout vs refusal) — same as the student
      // and salary fixes.
      { includeRawError: true }
    );
    if (result.success) {
      confirmUpsertSuccess('notices', list, 'notices');
    } else {
      confirmUpsertFailure('notices', list);
    }
    return result;
  };

  const confirmScheduleCloudSync = async (): Promise<CloudConfirmResult> => {
    if (!cloudHydratedRef.current) {
      queueOnlyWhileCached('classRoutines', academicScheduleService.getRoutines());
      queueOnlyWhileCached('syllabusItems', academicScheduleService.getSyllabusItems());
      queueOnlyWhileCached('calendarEvents', academicScheduleService.getCalendarEvents());
      return { success: true };
    }
    const result = await confirmCloudWrite(
      () => writeScheduleFieldsToCloud(
        academicScheduleService.getRoutines(),
        academicScheduleService.getSyllabusItems(),
        academicScheduleService.getCalendarEvents(),
        confirmActorName()
      ),
      SCHEDULE_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 7: the background confirm must SHOW the real reason
      // (timeout vs refusal) — same as the student/staff/fee fixes.
      { includeRawError: true }
    );
    if (result.success) {
      confirmUpsertSuccess('classRoutines', academicScheduleService.getRoutines(), 'schedule');
      confirmUpsertSuccess('syllabusItems', academicScheduleService.getSyllabusItems(), 'schedule');
      confirmUpsertSuccess('calendarEvents', academicScheduleService.getCalendarEvents(), 'schedule');
    } else {
      confirmUpsertFailure('classRoutines', academicScheduleService.getRoutines());
      confirmUpsertFailure('syllabusItems', academicScheduleService.getSyllabusItems());
      confirmUpsertFailure('calendarEvents', academicScheduleService.getCalendarEvents());
    }
    return result;
  };

  // Step 4 (25 Oct 2026): staff leave records — staff-submitted requests
  // (always PENDING) and admin approve/reject decisions share this one
  // confirmed write. Admin-entered leaves keep their existing direct
  // setStaffLeaves path; only the mobile request and the decision
  // transitions go through here.
  const confirmLeavesCloudSync = async (
    nextLeaves?: StaffLeaveRecord[]
  ): Promise<CloudConfirmResult> => {
    const list = nextLeaves ?? staffLeavesRef.current;
    if (queueOnlyWhileCached('staffLeaves', list)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeStaffLeavesFieldToCloud(list, confirmActorName()),
      LEAVE_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 7: the background confirm must SHOW the real reason
      // (timeout vs refusal) — same as the student/staff/fee fixes.
      { includeRawError: true }
    );
    if (result.success) {
      confirmUpsertSuccess('staffLeaves', list, 'leaves');
    } else {
      confirmUpsertFailure('staffLeaves', list);
    }
    return result;
  };

  // Truthful-save for Fee Setup (2 Nov 2026): fee-structure and fee-type
  // saves confirm against cloud before the UI reports success. Save-time
  // callers pass explicit next-lists (state has not landed yet); the
  // no-arg retry path reads through the refs above.
  const confirmFeeStructuresCloudSync = async (
    nextStructures?: ClassFeeStructure[]
  ): Promise<CloudConfirmResult> => {
    const list = nextStructures ?? feeStructuresRef.current;
    if (queueOnlyWhileCached('feeStructures', list)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeFeeStructuresFieldToCloud(list, confirmActorName()),
      FEE_STRUCTURES_CLOUD_FAILURE_MESSAGE
    );
    if (result.success) {
      confirmUpsertSuccess('feeStructures', list, 'feeStructures');
    } else {
      confirmUpsertFailure('feeStructures', list);
    }
    return result;
  };

  const confirmFeeTypesCloudSync = async (
    nextTypes?: FeeTypeDef[]
  ): Promise<CloudConfirmResult> => {
    const list = nextTypes ?? feeTypesRef.current;
    if (queueOnlyWhileCached('feeTypes', list)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeFeeTypesFieldToCloud(list, confirmActorName()),
      FEE_TYPES_CLOUD_FAILURE_MESSAGE
    );
    if (result.success) {
      confirmUpsertSuccess('feeTypes', list, 'feeTypes');
    } else {
      confirmUpsertFailure('feeTypes', list);
    }
    return result;
  };

  // Phase 1: confirmed writers for fields that previously depended
  // on the wholesale auto-sync. Same truthful-save shape as the Step 2
  // confirms (explicit next-list or ref, confirmed-or-payload-queued).
  const confirmExamsCloudSync = async (nextExams?: Exam[]): Promise<CloudConfirmResult> => {
    const list = nextExams ?? examsRef.current;
    if (queueOnlyWhileCached('exams', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeExamsFieldToCloud(list, confirmActorName()), EXAMS_CLOUD_FAILURE_MESSAGE, { includeRawError: true });
    if (result.success) { confirmUpsertSuccess('exams', list); } else { confirmUpsertFailure('exams', list); }
    return result;
  };

  const confirmExamSubjectAssignmentsCloudSync = async (next?: ExamSubjectAssignment[]): Promise<CloudConfirmResult> => {
    const list = next ?? examSubjectAssignmentsRef.current;
    if (queueOnlyWhileCached('examSubjectAssignments', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeExamSubjectAssignmentsFieldToCloud(list, confirmActorName()), ASSIGNMENTS_CLOUD_FAILURE_MESSAGE, { includeRawError: true });
    if (result.success) { confirmUpsertSuccess('examSubjectAssignments', list); } else { confirmUpsertFailure('examSubjectAssignments', list); }
    return result;
  };

  const confirmClassSubjectAssignmentsCloudSync = async (next?: ClassSubjectAssignment[]): Promise<CloudConfirmResult> => {
    const list = next ?? classSubjectAssignmentsRef.current;
    if (queueOnlyWhileCached('classSubjectAssignments', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeClassSubjectAssignmentsFieldToCloud(list, confirmActorName()), ASSIGNMENTS_CLOUD_FAILURE_MESSAGE);
    if (result.success) { confirmUpsertSuccess('classSubjectAssignments', list); } else { confirmUpsertFailure('classSubjectAssignments', list); }
    return result;
  };

  const confirmTeacherSubjectAssignmentsCloudSync = async (next?: TeacherSubjectAssignment[]): Promise<CloudConfirmResult> => {
    const list = next ?? teacherSubjectAssignmentsRef.current;
    if (queueOnlyWhileCached('teacherSubjectAssignments', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeTeacherSubjectAssignmentsFieldToCloud(list, confirmActorName()), ASSIGNMENTS_CLOUD_FAILURE_MESSAGE);
    if (result.success) { confirmUpsertSuccess('teacherSubjectAssignments', list); } else { confirmUpsertFailure('teacherSubjectAssignments', list); }
    return result;
  };

  const confirmClassTeacherAssignmentsCloudSync = async (next?: ClassTeacherAssignment[]): Promise<CloudConfirmResult> => {
    const list = next ?? classTeacherAssignmentsRef.current;
    if (queueOnlyWhileCached('classTeacherAssignments', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeClassTeacherAssignmentsFieldToCloud(list, confirmActorName()), ASSIGNMENTS_CLOUD_FAILURE_MESSAGE);
    if (result.success) { confirmUpsertSuccess('classTeacherAssignments', list); } else { confirmUpsertFailure('classTeacherAssignments', list); }
    return result;
  };

  const confirmPromotionHistoryCloudSync = async (next?: PromotionHistoryRecord[]): Promise<CloudConfirmResult> => {
    const list = next ?? promotionHistoryRef.current;
    // 31 Dec 2026: queue-only is NOT cloud success (marks pattern,
    // 23 Dec). Returning success here let the promotion retry look
    // done while the record was still only queued on the phone.
    if (queueOnlyWhileCached('promotionHistory', list)) {
      return { success: false, queued: true, message: 'প্রমোশনের তথ্য এই ডিভাইসে সংরক্ষিত আছে — cloud সংযোগ তৈরি হলেই যাবে।' };
    }
    const result = await confirmCloudWrite(
      () => writePromotionHistoryFieldToCloud(list, confirmActorName()),
      PROMOTION_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 7: the background confirm must SHOW the real reason
      // (timeout vs refusal) — same as the student/staff/fee fixes.
      { includeRawError: true }
    );
    if (result.success) { confirmUpsertSuccess('promotionHistory', list); } else { confirmUpsertFailure('promotionHistory', list); }
    return result;
  };

  const confirmRemarksCloudSync = async (next?: RemarkRecord[]): Promise<CloudConfirmResult> => {
    const list = next ?? remarksRef.current;
    if (queueOnlyWhileCached('remarks', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeRemarksFieldToCloud(list, confirmActorName()), REMARKS_CLOUD_FAILURE_MESSAGE);
    if (result.success) { confirmUpsertSuccess('remarks', list); } else { confirmUpsertFailure('remarks', list); }
    return result;
  };

  const confirmSubjectsCloudSync = async (next?: Subject[]): Promise<CloudConfirmResult> => {
    const list = next ?? subjectsRef.current;
    if (queueOnlyWhileCached('subjects', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeSubjectsFieldToCloud(list, confirmActorName()), SUBJECTS_CLOUD_FAILURE_MESSAGE, { includeRawError: true });
    if (result.success) { confirmUpsertSuccess('subjects', list); } else { confirmUpsertFailure('subjects', list); }
    return result;
  };

  const confirmClassesCloudSync = async (next?: SchoolClass[]): Promise<CloudConfirmResult> => {
    const list = next ?? classesRef.current;
    if (queueOnlyWhileCached('classes', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeClassesFieldToCloud(list, confirmActorName()), CLASSES_CLOUD_FAILURE_MESSAGE, { includeRawError: true });
    if (result.success) { confirmUpsertSuccess('classes', list); } else { confirmUpsertFailure('classes', list); }
    return result;
  };

  const confirmAcademicYearsCloudSync = async (next?: AcademicYear[]): Promise<CloudConfirmResult> => {
    const list = next ?? academicYearsRef.current;
    if (queueOnlyWhileCached('academicYears', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeAcademicYearsFieldToCloud(list, confirmActorName()), EXAMS_CLOUD_FAILURE_MESSAGE);
    if (result.success) { confirmUpsertSuccess('academicYears', list); } else { confirmUpsertFailure('academicYears', list); }
    return result;
  };

  const confirmSectionsCloudSync = async (next?: Section[]): Promise<CloudConfirmResult> => {
    const list = next ?? sectionsRef.current;
    if (queueOnlyWhileCached('sections', list)) return { success: true };
    const result = await confirmCloudWrite(() => writeSectionsFieldToCloud(list, confirmActorName()), SECTIONS_CLOUD_FAILURE_MESSAGE, { includeRawError: true });
    if (result.success) { confirmUpsertSuccess('sections', list); } else { confirmUpsertFailure('sections', list); }
    return result;
  };

  const confirmSchoolProfileCloudSync = async (nextProfile?: SchoolProfile): Promise<CloudConfirmResult> => {
    const profile = nextProfile ?? schoolProfileRef.current;
    if (queueScalarOnlyWhileCached('schoolProfile', profile)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeSchoolProfileFieldToCloud(profile as any, confirmActorName()),
      SCHOOL_PROFILE_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 6 (settings profile instant save): the background
      // confirm must SHOW the real reason (timeout vs refusal) — a
      // swallowed generic message looks exactly like a dead Save button.
      // Same as the student/staff/fee fixes.
      { includeRawError: true }
    );
    if (result.success) { confirmScalarSuccess('schoolProfile', profile); } else { confirmScalarFailure('schoolProfile', profile); }
    return result;
  };

  const confirmMarkEntryEnabledCloudSync = async (nextValue?: boolean): Promise<CloudConfirmResult> => {
    const value = nextValue ?? markEntryEnabledRef.current;
    if (queueScalarOnlyWhileCached('markEntryEnabled', value)) return { success: true };
    const result = await confirmCloudWrite(
      () => writeMarkEntryEnabledFieldToCloud(value, confirmActorName()),
      MARK_ENTRY_CLOUD_FAILURE_MESSAGE,
      // 7 Nov 2026 Job 7: the background confirm must SHOW the real reason
      // (timeout vs refusal) — same as the student/staff/fee fixes.
      { includeRawError: true }
    );
    if (result.success) { confirmScalarSuccess('markEntryEnabled', value); } else { confirmScalarFailure('markEntryEnabled', value); }
    return result;
  };

  // Retry for the truthful-save paths (no general sync queue).
  // Runs on app start, when the user returns to the foreground, when the
  // device comes back online, and when a signed-in session appears
  // (covers a fresh login healing a previously local-only session).
  // Silent in both directions: a failed retry stays queued for the next
  // trigger, and the user is never spammed — the save-time failure
  // notice is where the retry action lives. Skipped without an identity
  // (the write rule would deny it) or while offline.
  // Phase 1 retry: the payload queue FIRST (stored payloads, never
  // current state — the Sadia fix), then a one-time drain of the
  // legacy kind-only queue (migration: those confirms union current
  // state, which is safe, and the legacy key is then dropped for
  // good — new failures never write it). A failed legacy confirm is
  // NOT lost: its changes are still in state but not in
  // lastConfirmed, so the diff auto-sync picks them up.
  const retryInFlightRef = useRef(false);
  const retryPendingCloudConfirms = async (options?: { isManual?: boolean }): Promise<{ success: boolean; error?: string }> => {
    if (retryInFlightRef.current) return { success: false, error: 'in_flight' };
    const payloadItems = readPendingPayloads();
    const legacy = readPendingConfirms();
    if (payloadItems.length === 0 && legacy.length === 0) {
      if (options?.isManual) {
        setLastRetryError(null);
        try { localStorage.removeItem('ldsdm_last_retry_error'); } catch {}
      }
      return { success: true };
    }
    // Cache-first: never replay stored payloads before hydration — a
    // pre-hydration delta is diffed against an empty confirmed list,
    // so replaying it would write the whole stale list over newer
    // cloud records. The hydration effect below replays it instead.
    if (!cloudHydratedRef.current) {
      const errObj = {
        message: 'সার্ভার তথ্য এখনো আসেনি — সিঙ্ক হলেই আবার চেষ্টা হবে',
        timestamp: new Date().toLocaleTimeString('bn-BD')
      };
      if (options?.isManual) {
        setLastRetryError(errObj);
        try { localStorage.setItem('ldsdm_last_retry_error', JSON.stringify(errObj)); } catch {}
      }
      return { success: false, error: errObj.message };
    }
    const hasSession = !!(auth.currentUser || localStorage.getItem('madrasha_active_auth_session') || localStorage.getItem('madrasha_active_app_user_id'));
    if (!hasSession) {
      const errObj = {
        message: 'লগইন সেশন পাওয়া যায়নি (No authenticated session)',
        timestamp: new Date().toLocaleTimeString('bn-BD')
      };
      if (options?.isManual) {
        setLastRetryError(errObj);
        try { localStorage.setItem('ldsdm_last_retry_error', JSON.stringify(errObj)); } catch {}
      }
      return { success: false, error: errObj.message };
    }

    retryInFlightRef.current = true;
    setIsRetryingConfirms(true);
    let lastError: { message: string; timestamp: string; field?: string } | null = null;

    // RC (13 Nov 2026 live audit): never replay a restore for a
    // record that is trashed RIGHT NOW — a later delete superseded
    // the queued restore, and replaying it would resurrect the
    // record (and strip its trash entry) without anyone asking.
    const trashedNow = new Set<string>();
    (trashBinRef.current || []).forEach((t) => {
      if (t?.data?.id) trashedNow.add(String(t.data.id));
    });
    if (trashedNow.size > 0) voidQueuedRestoreUpsertsForKeys(Array.from(trashedNow));

    try {
      const fieldWriter: Record<string, (records: any[], actor: string) => Promise<void>> = {
        students: writeStudentsFieldToCloud,
        subjects: writeSubjectsFieldToCloud,
        exams: writeExamsFieldToCloud,
        examSubjectAssignments: writeExamSubjectAssignmentsFieldToCloud,
        classSubjectAssignments: writeClassSubjectAssignmentsFieldToCloud,
        teacherSubjectAssignments: writeTeacherSubjectAssignmentsFieldToCloud,
        classTeacherAssignments: writeClassTeacherAssignmentsFieldToCloud,
        marks: writeMarksFieldToCloud,
        remarks: writeRemarksFieldToCloud,
        classes: writeClassesFieldToCloud,
        academicYears: writeAcademicYearsFieldToCloud,
        sections: writeSectionsFieldToCloud,
        transactions: writeTransactionsFieldToCloud,
        feeStructures: writeFeeStructuresFieldToCloud,
        feeTypes: writeFeeTypesFieldToCloud,
        promotionHistory: writePromotionHistoryFieldToCloud,
        notices: writeNoticesFieldToCloud,
        staffLeaves: writeStaffLeavesFieldToCloud,
        dailyStudentAttendance: writeAttendanceFieldToCloud,
        dailyStaffAttendance: writeStaffAttendanceFieldToCloud,
        teachers: (recs, actor) => writeStaffFieldsToCloud(recs, [], actor),
        users: (recs, actor) => writeStaffFieldsToCloud([], recs, actor),
        classRoutines: (recs, actor) => writeScheduleFieldsToCloud(recs, [], [], actor),
        syllabusItems: (recs, actor) => writeScheduleFieldsToCloud([], recs, [], actor),
        calendarEvents: (recs, actor) => writeScheduleFieldsToCloud([], [], recs, actor),
      };
      for (const item of readPendingPayloads()) {
        try {
          const actor = confirmActorName();
          if (item.op === 'upsert' && item.field) {
            if (item.hasScalar) {
              if (item.field === 'schoolProfile') {
                await writeSchoolProfileFieldToCloud(item.scalarValue as any, actor);
              } else if (item.field === 'markEntryEnabled') {
                await writeMarkEntryEnabledFieldToCloud(item.scalarValue as boolean, actor);
              } else {
                continue;
              }
              lastConfirmedRef.current[item.field] = item.scalarValue;
            } else if (item.records && item.records.length > 0) {
              const writer = fieldWriter[item.field];
              if (!writer) continue;
              await writer(item.records, actor);
              lastConfirmedRef.current[item.field] = mergeRecordsByKey(lastConfirmedRef.current[item.field] || [], item.records, fieldKeyFn(item.field));
            } else {
              continue;
            }
            // 13 Dec 2026: clear content-aware, not by item id — a
            // newer edit merged into this item while the retry write
            // was in flight must stay queued (confirm path got this
            // 26 Nov; retry never did). Scalars keep the id clear.
            if (item.hasScalar) {
              clearPendingPayload(item.id);
            } else {
              clearConfirmedUpsertRecords(item.field, item.records || []);
            }
          } else if (item.op === 'delete' && item.removals) {
            await writeDeleteFieldsToCloud(item.removals, (item.trashEntries || []) as { id: string }[], actor);
            for (const removal of item.removals) {
              const keyFn = fieldKeyFn(removal.field);
              lastConfirmedRef.current[removal.field] = (lastConfirmedRef.current[removal.field] || []).filter((r: any) => !removal.ids.includes(keyFn(r)));
            }
            if (item.trashEntries && item.trashEntries.length > 0) {
              lastConfirmedRef.current['trashBin'] = mergeRecordsByKey(lastConfirmedRef.current['trashBin'] || [], item.trashEntries, (r: any) => (r.id ? String(r.id) : ''));
            }
            clearPendingPayload(item.id);
            // Batch J (4 Dec 2026): re-evaluate the trash takeover now
            // that lastConfirmedRef moved — hidden collection entries
            // surface without waiting for the next trash snapshot.
            applyTrashTakeover(lastCollectionTrashRef.current);
          } else if (item.op === 'trashOp') {
            await writeTrashOpToCloud(item.removeTrashIds || [], item.upserts || {}, actor);
            // 4 Dec 2026 (Batch L): same key-removal mirror as the
            // confirm success path above — stacked twins go too.
            lastConfirmedRef.current['trashBin'] = computeTrashOpRemoval(lastConfirmedRef.current['trashBin'] || [], item.removeTrashIds || []).remainingTrash;
            for (const [field, records] of Object.entries(item.upserts || {})) {
              lastConfirmedRef.current[field] = mergeRecordsByKey(lastConfirmedRef.current[field] || [], records, fieldKeyFn(field));
            }
            clearPendingPayload(item.id);
          }
        } catch (itemErr: any) {
          console.error('[CloudRetry] Failed to sync item:', item.field || item.op, itemErr);
          lastError = {
            message: itemErr?.message || String(itemErr) || 'Network/timeout error',
            timestamp: new Date().toLocaleTimeString('bn-BD'),
            field: item.field || item.op
          };
        }
      }
      refreshPendingPayloads();
      if (legacy.length > 0) {
        try {
          if (legacy.includes('attendance')) await confirmAttendanceCloudSync();
          if (legacy.includes('staffAttendance')) await confirmStaffAttendanceCloudSync();
          if (legacy.includes('fee')) await confirmFeeCloudSync();
          if (legacy.includes('marks')) await confirmMarksCloudSync();
          if (legacy.includes('students')) await confirmStudentsCloudSync();
          if (legacy.includes('studentDelete')) await confirmStudentDeleteCloudSync();
          if (legacy.includes('staff')) await confirmStaffCloudSync();
          if (legacy.includes('notices')) await confirmNoticesCloudSync();
          if (legacy.includes('schedule')) await confirmScheduleCloudSync();
          if (legacy.includes('leaves')) await confirmLeavesCloudSync();
          if (legacy.includes('feeStructures')) await confirmFeeStructuresCloudSync();
          if (legacy.includes('feeTypes')) await confirmFeeTypesCloudSync();
          try { localStorage.removeItem('ldsdm_pending_cloud_confirms'); } catch {}
        } catch (legErr: any) {
          console.error('[CloudRetry] Legacy sync error:', legErr);
          if (!lastError) {
            lastError = {
              message: legErr?.message || String(legErr),
              timestamp: new Date().toLocaleTimeString('bn-BD'),
              field: 'legacy_sync'
            };
          }
        }
      }

      if (lastError) {
        setLastRetryError(lastError);
        try { localStorage.setItem('ldsdm_last_retry_error', JSON.stringify(lastError)); } catch {}
      } else {
        setLastRetryError(null);
        try { localStorage.removeItem('ldsdm_last_retry_error'); } catch {}
        // Batch G (2 Dec 2026): a successful retry IS a cloud sync —
        // move the "last cloud sync" time, like confirmUpsertSuccess does.
        setCloudLastSynced(new Date().toLocaleTimeString());
      }

      return {
        success: !lastError,
        error: lastError?.message
      };
    } finally {
      retryInFlightRef.current = false;
      setIsRetryingConfirms(false);
    }
  };

  useEffect(() => {
    retryPendingCloudConfirms();
    const onVisible = () => {
      if (document.visibilityState === 'visible') retryPendingCloudConfirms();
    };
    const onOnline = () => retryPendingCloudConfirms();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
    // Intentionally once: the retry reads fresh data through the service
    // singleton / transactionsRef, never through render-time state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authUser) retryPendingCloudConfirms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser]);

  // Cache-first: replay anything queued while cached, once the feeds hydrate.
  useEffect(() => {
    if (cloudHydrated) void retryPendingCloudConfirms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudHydrated]);

  // One-time banner fee seeding (2 Nov 2026): the principal's confirmed
  // banner fee chart becomes the saved Fee Setup defaults. Runs once per
  // boot, only after the first server snapshot has settled
  // (cloudHydrated — never from an unsettled view) and only with a
  // signed-in session (main_store writes are authenticated-only).
  // Data-driven guard — it can never overwrite his later edits:
  //  - structures: seed ONLY banner classes with no saved structure,
  //    plus Play ONLY while it is still exactly the old legacy state
  //    (500 tuition, nothing else — isUnmigratedLegacyPlayStructure).
  //  - types: ensure the banner's types (admission, admission_form,
  //    exam) exist and are enabled; every other stored row is untouched
  //    (session / registration / form fillup / book / food keep their
  //    stored enabled flags and amounts exactly as they are).
  // Once seeded, every banner class has a structure and Play is no
  // longer legacy, so the guard is false forever — a Fee Setup edit +
  // Save is never reset by re-seeding. Writes go ONLY through the
  // confirmed union writers (never the wholesale auto-sync); a failure
  // queues the 'feeStructures'/'feeTypes' kinds for the existing retry
  // path and no success is claimed (this effect shows no toast).
  const bannerFeeSeedAttemptedRef = useRef(false);
  useEffect(() => {
    if (!cloudHydrated || !authUser) return;
    if (bannerFeeSeedAttemptedRef.current) return;
    bannerFeeSeedAttemptedRef.current = true;
    const seed = async () => {
      const currentStructures = feeStructuresRef.current;
      const byLevel = new Map<string, ClassFeeStructure>();
      currentStructures.forEach(s => { if (s.classLevel) byLevel.set(s.classLevel, s); });
      const toSeed: ClassFeeStructure[] = [];
      Object.entries(BANNER_CLASS_FEES).forEach(([classLevel, fees]) => {
        const existing = byLevel.get(classLevel);
        if (!existing) {
          const cls = classes.find(c => c.name === classLevel);
          if (!cls) return;
          toSeed.push({
            id: `fs-${cls.id}`,
            classLevel,
            monthlyTuition: fees.tuition,
            admissionFee: fees.admission,
            examFee: fees.exam,
            boardingFee: 0,
            bookFee: 0,
            amounts: { tuition: fees.tuition, admission: fees.admission, admission_form: fees.admission_form, exam: fees.exam },
          });
        } else if (isUnmigratedLegacyPlayStructure(existing)) {
          toSeed.push({
            id: existing.id,
            classLevel,
            monthlyTuition: fees.tuition,
            admissionFee: fees.admission,
            examFee: fees.exam,
            boardingFee: 0,
            bookFee: 0,
            amounts: { tuition: fees.tuition, admission: fees.admission, admission_form: fees.admission_form, exam: fees.exam },
          });
        }
      });
      if (toSeed.length > 0) {
        const nextStructures = currentStructures.slice();
        toSeed.forEach(s => {
          const idx = nextStructures.findIndex(f => f.classLevel === s.classLevel);
          if (idx >= 0) nextStructures[idx] = s;
          else nextStructures.push(s);
        });
        setFeeStructures(nextStructures);
        // Minimal payload: the union writer appends/replaces only these
        // classLevels, so a concurrent edit to any other class is kept.
        await confirmFeeStructuresCloudSync(toSeed);
      }

      const currentTypes = feeTypesRef.current;
      const nextTypes = currentTypes.slice();
      const touchedTypes: FeeTypeDef[] = [];
      (['admission', 'exam', 'admission_form'] as const).forEach(id => {
        const idx = nextTypes.findIndex(t => t.id === id);
        if (idx < 0) {
          const fallback = DEFAULT_FEE_TYPES.find(t => t.id === id);
          if (!fallback) return;
          nextTypes.push(fallback);
          touchedTypes.push(fallback);
        } else if (!nextTypes[idx].enabled) {
          const updated = { ...nextTypes[idx], enabled: true };
          nextTypes[idx] = updated;
          touchedTypes.push(updated);
        }
      });
      if (touchedTypes.length > 0) {
        setFeeTypes(nextTypes);
        // Minimal payload: the id-union writer keeps every other stored
        // row exactly as it is.
        await confirmFeeTypesCloudSync(touchedTypes);
      }
    };
    void seed();
    // Intentionally once per boot (ref-guarded) and gated on the settled
    // snapshot + session; the refs mirror the snapshot-applied state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudHydrated, authUser, classes]);

  // Phase 3 daily snapshot — boot-time trigger (20 Nov 2026): the
  // snapshot used to fire ONLY on the first confirmed write of the
  // day, so a day with no write before the check got no snapshot
  // (missed 18/11 + 20/11). Opening the app on a new day now
  // attempts it once per boot, after the snapshot settles. The
  // function itself guards the date key, auth and degraded state, so
  // a skipped boot still retries on the next write as before.
  const dailySnapshotBootAttemptedRef = useRef(false);
  useEffect(() => {
    if (!cloudHydrated || !authUser) return;
    if (dailySnapshotBootAttemptedRef.current) return;
    if (feedKindRef.current === 'public') return;
    dailySnapshotBootAttemptedRef.current = true;
    void maybeCreateDailyCloudSnapshot(authUser.email || adminEmail).catch(() => {});
    // Intentionally once per boot (ref-guarded) and gated on the settled
    // snapshot + session, like the banner fee seeding above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudHydrated, authUser]);

  const updateTeacher = async (updatedTeacher: AcademicTeacher, loginRole?: UserRole): Promise<{ credentialPromise: Promise<StaffCredentialSyncStatus>; nextTeachers?: AcademicTeacher[]; nextUsers?: AppUser[]; error?: string }> => {
    const existing = teachers.find(t => t.id === updatedTeacher.id);
    // Keep the login role in step with the staff form's role choice;
    // without an explicit choice, derive it from the designation.
    const effectiveRole: UserRole = loginRole ?? deriveRoleFromDesignation(updatedTeacher.designation);
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { teacher, error: validationError } = existing
      ? buildUpdateTeacherPayload(existing, updatedTeacher, actor, teachers)
      : { teacher: updatedTeacher, error: undefined };
    // Phase 2 edit validation: a payload error (duplicate code,
    // invalid email, ...) must STOP the save here. The old code
    // ignored the error, saved the OLD record, and the caller showed
    // a success toast — the edit looked saved while nothing changed.
    if (validationError) {
      return { credentialPromise: Promise.resolve({ status: 'failed', reason: 'invalid-input' }), error: validationError };
    }

    // Step 1: real credentials live in Firebase Auth. Local/cloud staff records never store passwords.
    const rawPassword = updatedTeacher.password?.trim() || '';
    const cleanEmail = teacher.email?.trim().toLowerCase() || undefined;
    const cleanPhone = teacher.phone?.trim() || '';
    // Multi-role: the form passes additionalRoles on updatedTeacher;
    // when a caller does not mention them (e.g. quick-approve), keep
    // the ones already stored on the record.
    const additionalRoles = sanitizeAdditionalRoles(
      updatedTeacher.additionalRoles ?? existing?.additionalRoles,
      effectiveRole
    );

    const teacherWithCredentials: AcademicTeacher = {
      ...teacher,
      email: cleanEmail,
      phone: cleanPhone,
      additionalRoles: additionalRoles.length > 0 ? additionalRoles : undefined,
      status: updatedTeacher.status || teacher.status || 'ACTIVE'
    };

    // Truthful-save Step 2: next lists computed once (same mapping the
    // setters used to do inline), set, and returned — the caller passes
    // them to confirmStaffCloudSync.
    const nextTeachers = teachers.map(t => t.id === teacher.id ? teacherWithCredentials : t);
    setTeachers(nextTeachers);

    // 7 Nov 2026 Job 3 (staff instant save): queue the FULL updated
    // record optimistically, in the same step as setTeachers — mirrors
    // addTeacher. If the app is killed while the background confirm is
    // pending, the payload already sits in the queue, so the retry
    // replays the stored record instead of losing it. Confirm success
    // clears this field exactly as before.
    queuePendingPayload({ field: 'teachers', op: 'upsert', records: [teacherWithCredentials], updatedBy: confirmActorName() });
    refreshPendingPayloads();

    // Update in users
    const nextUsers = users.map(u => {
      if (u.id === teacher.id || (cleanEmail && u.email?.toLowerCase() === cleanEmail) || (cleanPhone && u.phone === cleanPhone)) {
        return {
          ...u,
          name: teacher.name,
          nameBn: teacher.nameBn || teacher.name,
          email: cleanEmail,
          phone: cleanPhone,
          designation: teacher.designation,
          role: effectiveRole,
          additionalRoles: additionalRoles.length > 0 ? [...additionalRoles] : undefined,
          assignedClasses: teacher.assignedClasses || [],
          status: 'active'
        };
      }
      return u;
    });
    setUsers(nextUsers);
    // Same optimistic queue as the teachers record above (and as
    // addTeacher): without this, a close mid-confirm loses the login
    // edit while the staff edit replays from its queue. Confirm
    // success clears this field exactly as before.
    const changedUsers = nextUsers.filter(u => u.id === teacher.id || (cleanEmail && u.email?.toLowerCase() === cleanEmail) || (cleanPhone && u.phone === cleanPhone));
    if (changedUsers.length > 0) {
      queuePendingPayload({ field: 'users', op: 'upsert', records: changedUsers, updatedBy: confirmActorName() });
      refreshPendingPayloads();
    }

    // Update in institution members
    const memberData: InstitutionMember = {
      uid: teacher.id,
      institutionId: 'inst_madrasah_primary',
      email: cleanEmail || (cleanPhone ? `teacher.${cleanPhone.replace(/[^0-9]/g, '')}@madrasha.local` : `teacher.${teacher.id}@madrasha.local`),
      displayName: teacher.nameBn || teacher.name,
      phone: cleanPhone,
      roleId: `role_${effectiveRole}`,
      additionalRoleIds: additionalRoles.map(r => roleKeyToRoleId(r)),
      requestedRole: teacher.designation || 'সহকারী শিক্ষক (Teacher)',
      status: 'active',
      assignedClasses: teacher.assignedClasses || [],
      assignedSubjects: teacher.assignedSubjects || [],
      createdAt: teacher.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setInstitutionMember('inst_madrasah_primary', memberData, teacher.id).catch(() => {});

    if (authUser) {
      recordTeacherAuditEvent({
        action: 'TEACHER_UPDATED',
        teacher: teacherWithCredentials,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { name: existing.name, designation: existing.designation, status: existing.status } : null
      });
    }

    // Firebase credential sync (25 Oct 2026 follow-up): the app record
    // above is authoritative and already saved; the Firebase user still
    // holds the old credentials. Sync only when a credential actually
    // changed — the local change is never blocked and this never throws.
    const credentialPromise: Promise<StaffCredentialSyncStatus> = (async (): Promise<StaffCredentialSyncStatus> => {
      const syncNeed = resolveCredentialSyncNeed(
        existing ? { password: existing.password, email: existing.email } : undefined,
        rawPassword,
        cleanEmail,
        effectiveRole
      );
      if (syncNeed === 'not-needed') return { status: 'not-needed' };
      if (syncNeed === 'skipped-no-prior') return { status: 'skipped', reason: 'no-prior-record' };
      if (syncNeed === 'skipped-non-staff') return { status: 'skipped', reason: 'non-staff-role' };
      if (syncNeed === 'skipped-no-email') return { status: 'skipped', reason: 'no-email' };
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
        if (!token) return { status: 'failed', reason: 'admin-not-signed-in' };
        return await syncStaffCredentialToFirebase({
          idToken: token,
          oldEmail: existing?.email?.trim().toLowerCase() || undefined,
          email: cleanEmail,
          password: (rawPassword && rawPassword !== existing?.password) ? rawPassword : undefined
        });
      } catch {
        return { status: 'failed', reason: 'network' };
      }
    })();
    return { credentialPromise, nextTeachers, nextUsers };
  };

  const archiveTeacher = (id: string) => {
    const existing = teachers.find(t => t.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveTeacherPayload(existing, actor);
    setTeachers(prev => prev.map(t => t.id === id ? archived : t));
    if (authUser) {
      recordTeacherAuditEvent({
        action: 'TEACHER_ARCHIVED',
        teacher: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  // Class-Subject Assignment handlers
  const assignSubjectToClass = (assignmentData: Omit<ClassSubjectAssignment, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { assignment } = buildCreateClassSubjectPayload(
      assignmentData,
      'inst_madrasah_primary',
      actor,
      classSubjectAssignments,
      classes,
      sections,
      subjects,
      academicYears
    );
    if (assignment) {
      setClassSubjectAssignments(prev => [...prev, assignment]);
      if (authUser) {
        recordClassSubjectAuditEvent({
          action: 'CLASS_SUBJECT_ASSIGNED',
          assignment,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  const updateClassSubjectAssignment = (updated: ClassSubjectAssignment) => {
    const existing = classSubjectAssignments.find(a => a.id === updated.id);
    const now = new Date().toISOString();
    const finalAssignment: ClassSubjectAssignment = {
      ...updated,
      id: updated.id,
      updatedAt: now,
      updatedBy: authUser?.uid || 'system'
    };
    setClassSubjectAssignments(prev => prev.map(a => a.id === updated.id ? finalAssignment : a));
    if (authUser) {
      recordClassSubjectAuditEvent({
        action: 'CLASS_SUBJECT_UPDATED',
        assignment: finalAssignment,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { status: existing.status, order: existing.order } : null
      });
    }
  };

  const archiveClassSubjectAssignment = (id: string) => {
    const existing = classSubjectAssignments.find(a => a.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const archived: ClassSubjectAssignment = {
      ...existing,
      status: 'INACTIVE',
      updatedAt: now,
      updatedBy: authUser?.uid || 'system'
    };
    setClassSubjectAssignments(prev => prev.map(a => a.id === id ? archived : a));
    if (authUser) {
      recordClassSubjectAuditEvent({
        action: 'CLASS_SUBJECT_ARCHIVED',
        assignment: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  // Teacher-Subject Assignment handlers
  const assignTeacherToSubject = (assignmentData: Omit<TeacherSubjectAssignment, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { assignment } = buildCreateTeacherSubjectPayload(
      assignmentData,
      'inst_madrasah_primary',
      actor,
      teacherSubjectAssignments,
      teachers,
      subjects,
      classes,
      sections,
      academicYears
    );
    if (assignment) {
      setTeacherSubjectAssignments(prev => [...prev, assignment]);
      if (authUser) {
        recordTeacherSubjectAuditEvent({
          action: 'TEACHER_SUBJECT_ASSIGNED',
          assignment,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  const updateTeacherSubjectAssignment = (updated: TeacherSubjectAssignment) => {
    const existing = teacherSubjectAssignments.find(a => a.id === updated.id);
    const now = new Date().toISOString();
    const finalAssignment: TeacherSubjectAssignment = {
      ...updated,
      id: updated.id,
      updatedAt: now,
      updatedBy: authUser?.uid || 'system'
    };
    setTeacherSubjectAssignments(prev => prev.map(a => a.id === updated.id ? finalAssignment : a));
    if (authUser) {
      recordTeacherSubjectAuditEvent({
        action: 'TEACHER_SUBJECT_UPDATED',
        assignment: finalAssignment,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { status: existing.status } : null
      });
    }
  };

  const archiveTeacherSubjectAssignment = (id: string) => {
    const existing = teacherSubjectAssignments.find(a => a.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const archived: TeacherSubjectAssignment = {
      ...existing,
      status: 'INACTIVE',
      updatedAt: now,
      updatedBy: authUser?.uid || 'system'
    };
    setTeacherSubjectAssignments(prev => prev.map(a => a.id === id ? archived : a));
    if (authUser) {
      recordTeacherSubjectAuditEvent({
        action: 'TEACHER_SUBJECT_ARCHIVED',
        assignment: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  // Class Teacher Assignment handlers
  const assignClassTeacher = (assignmentData: Omit<ClassTeacherAssignment, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { assignment } = buildCreateClassTeacherPayload(
      assignmentData,
      'inst_madrasah_primary',
      actor,
      classTeacherAssignments,
      teachers,
      classes,
      sections,
      academicYears
    );
    if (assignment) {
      setClassTeacherAssignments(prev => [...prev, assignment]);
    }
  };

  const archiveClassTeacherAssignment = (id: string) => {
    const existing = classTeacherAssignments.find(a => a.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const archived: ClassTeacherAssignment = {
      ...existing,
      status: 'INACTIVE',
      updatedAt: now,
      updatedBy: authUser?.uid || 'system'
    };
    setClassTeacherAssignments(prev => prev.map(a => a.id === id ? archived : a));
  };

  // Marks handlers
  const updateMark = (markData: Omit<MarkRecord, 'id'> & { id?: string }) => {
    const existing = latestMarkFor(marks, markData.studentId, markData.subjectId, markData.examId);
    const sub = subjects.find(s => s.id === markData.subjectId);
    const exSub = examSubjectAssignments.find(es => es.examId === markData.examId && es.subjectId === markData.subjectId);
    const exam = exams.find(e => e.id === markData.examId);
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;

    const { mark, error } = buildUpsertMarkPayload(markData, existing, sub, exSub, exam, actor);
    // A rejected record is skipped, never saved raw — the caller shows `error`.
    if (!mark) return { error: error || 'Invalid mark record' };

    // Every duplicate copy of this triple takes the new value under
    // its own id — a stale copy left behind resurrects on snapshot.
    setMarks(prev => visibleMarks(applyBuiltMarks(prev, [mark])));
    return {};
  };

  const bulkUpdateMarks = (newMarks: (Omit<MarkRecord, 'id'> & { id?: string })[]) => {
    if (!newMarks || newMarks.length === 0) return [] as MarkRecord[];

    // Admin mark-entry gate (Nov 2026): refuse the whole merge when
    // ANY update targets a closed exam (global off, or that exam's
    // toggle off). Returning null — distinct from [] = no-op — tells
    // the caller the save was refused, so it must not confirm a write
    // that never happened. An exam missing from state is not closed
    // (only an explicit false closes). Sagor 21 Dec: the switches gate
    // principal/teacher only — the admin (owner/super_admin) always
    // saves. isAdmin is NOT used here: it also covers the principal.
    const markEntryRole = isOwnerAdmin || effectiveRoles.includes('super_admin') ? 'admin' : userRole;
    for (const nm of newMarks) {
      const ex = exams.find(e => e.id === nm.examId);
      if (!isMarkEntryAllowedForExam(ex, markEntryEnabled, markEntryRole)) return { marks: null, errors: [] };
    }

    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;

    // Truthful-save Step 2: the merged list is computed once (same
    // merge the setter used to do inline), set, and returned — the
    // caller passes it to confirmMarksCloudSync. Note: this reads the
    // render-time `marks` instead of the setter's `prev`; every caller
    // today invokes it once per save event, so the two are identical.
    // Rejected records are skipped and their errors collected — never
    // written raw. Only validated marks are built.
    const errors: string[] = [];
    let writtenCount = 0;
    const builtMarks: MarkRecord[] = [];
    newMarks.forEach(newData => {
      const existing = latestMarkFor(marks, newData.studentId, newData.subjectId, newData.examId);
      const sub = subjects.find(s => s.id === newData.subjectId);
      const exSub = examSubjectAssignments.find(es => es.examId === newData.examId && es.subjectId === newData.subjectId);
      const exam = exams.find(e => e.id === newData.examId);

      const { mark, error } = buildUpsertMarkPayload(newData, existing, sub, exSub, exam, actor);
      if (!mark) {
        errors.push(error || 'Invalid mark record');
        return;
      }
      writtenCount++;
      builtMarks.push(mark);
    });

    // Duplicate copies of a triple (same student+subject+exam,
    // different id) ALL take the new value under their own id, so
    // the delta rewrites every copy in the cloud. The old map merge
    // collapsed duplicates locally and wrote only one id — the stale
    // copy came back with the next snapshot and the correction
    // "reverted" (23 Dec 2026, Class 8 ICT/English 2nd).
    const mergedMarks = applyBuiltMarks(marks, builtMarks);
    setMarks(visibleMarks(mergedMarks));

    if (authUser && writtenCount > 0) {
      recordMarksAuditEvent({
        action: 'MARKS_UPDATED',
        examId: newMarks[0].examId,
        subjectId: newMarks[0].subjectId,
        classId: newMarks[0].classId,
        count: writtenCount,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'teacher' }
      });
    }
    return { marks: mergedMarks, errors };
  };

  // Exam handlers
  const addExam = (name: string, category: Exam['category'], nameBn?: string, details?: Partial<Exam>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { exam, error } = buildCreateExamPayload(
      {
        name,
        nameBn,
        category,
        academicYear: details?.academicYear || schoolProfile.academicYear || new Date().getFullYear().toString(),
        academicYearId: details?.academicYearId,
        classIds: details?.classIds || [],
        startDate: details?.startDate,
        endDate: details?.endDate,
        status: details?.status || 'SCHEDULED',
        examFee: details?.examFee,
        markEntryAllowed: details?.markEntryAllowed,
        contributions: details?.contributions,
        enableContributions: details?.enableContributions,
        description: details?.description
      },
      'inst_madrasah_primary',
      actor,
      exams,
      academicYears,
      classes
    );

    // 7 Nov 2026 Job 2: a builder error used to fall through to a raw
    // fallback that saved the exam unvalidated. Refuse instead —
    // nothing is saved, the caller shows `error`.
    if (error || !exam) {
      return { exam: null, exams, error: error || 'Invalid exam data' };
    }
    const finalExam = exam;
    const nextExams = [...exams, finalExam];
    setExams(prev => [...prev, finalExam]);
    if (authUser) {
      recordExamAuditEvent({
        action: 'EXAM_CREATED',
        exam: finalExam,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { exam: finalExam, exams: nextExams };
  };

  const updateExam = (updatedExam: Exam) => {
    const existing = exams.find(e => e.id === updatedExam.id);
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { exam: finalExam, error } = existing
      ? buildUpdateExamPayload(existing, updatedExam, actor, exams, academicYears, classes)
      : { exam: updatedExam };
    // Job 2: a refused update saves nothing — the caller shows `error`.
    if (error) {
      return { exam: existing || updatedExam, exams, error };
    }
    const nextExams = exams.map(e => e.id === finalExam.id ? finalExam : e);
    setExams(prev => prev.map(e => e.id === finalExam.id ? finalExam : e));
    if (authUser) {
      recordExamAuditEvent({
        action: 'EXAM_UPDATED',
        exam: finalExam,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' },
        before: existing ? { name: existing.name, status: existing.status } : null
      });
    }
    return { exam: finalExam, exams: nextExams };
  };

  const archiveExam = (id: string) => {
    const existing = exams.find(e => e.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveExamPayload(existing, actor);
    setExams(prev => prev.map(e => e.id === id ? archived : e));
    if (authUser) {
      recordExamAuditEvent({
        action: 'EXAM_ARCHIVED',
        exam: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const finalizeExam = (id: string) => {
    const existing = exams.find(e => e.id === id);
    if (!existing) return;
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const finalized = buildFinalizeExamPayload(existing, actor);
    setExams(prev => prev.map(e => e.id === id ? finalized : e));
    if (authUser) {
      recordExamAuditEvent({
        action: 'EXAM_FINALIZED',
        exam: finalized,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
  };

  const deleteExam = (id: string) => {
    const exam = exams.find(e => e.id === id);
    if (exam) {
      const trashEntry = { id: generateId(), type: 'exam', data: exam, deletedAt: new Date().toLocaleString() };
      setTrashBin(prev => [trashEntry, ...prev]);
      setExams(prev => prev.filter(e => e.id !== id));
      void confirmDeleteRecordsCloudSync([{ field: 'exams', ids: [id] }], [trashEntry], DELETE_CLOUD_FAILURE_MESSAGE);
      if (authUser) {
        recordExamAuditEvent({
          action: 'EXAM_ARCHIVED',
          exam,
          actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
        });
      }
    }
  };

  // Exam Subject Assignment handlers
  const scheduleExamSubject = (assignmentData: Omit<ExamSubjectAssignment, 'id'>) => {
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const { assignment, error } = buildCreateExamSubjectPayload(
      assignmentData,
      'inst_madrasah_primary',
      actor,
      examSubjectAssignments,
      exams,
      subjects,
      classes,
      sections,
      academicYears,
      classSubjectAssignments
    );
    // 7 Nov 2026 Job 2: a refused build used to be a silent no-op (the
    // tile flipped back with no message). Return the error instead.
    if (error || !assignment) {
      return { assignment: null, examSubjectAssignments, error: error || 'Invalid exam subject assignment' };
    }
    const nextAssignments = [...examSubjectAssignments, assignment];
    setExamSubjectAssignments(prev => [...prev, assignment]);
    if (authUser) {
      recordExamSubjectAuditEvent({
        action: 'EXAM_SUBJECT_ASSIGNED',
        assignment,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { assignment, examSubjectAssignments: nextAssignments };
  };

  const archiveExamSubject = (id: string) => {
    const existing = examSubjectAssignments.find(a => a.id === id);
    if (!existing) return { assignment: null, examSubjectAssignments };
    const actor = authUser ? { uid: authUser.uid, email: authUser.email || '' } : undefined;
    const archived = buildArchiveExamSubjectPayload(existing, actor);
    const nextAssignments = examSubjectAssignments.map(a => a.id === id ? archived : a);
    setExamSubjectAssignments(prev => prev.map(a => a.id === id ? archived : a));
    if (authUser) {
      recordExamSubjectAuditEvent({
        action: 'EXAM_SUBJECT_ARCHIVED',
        assignment: archived,
        actor: { uid: authUser.uid, email: authUser.email || '', role: authRole || 'admin' }
      });
    }
    return { assignment: archived, examSubjectAssignments: nextAssignments };
  };

  const addTransaction = (txData: Omit<FinanceTransaction, 'id' | 'createdAt'>): FinanceTransaction => {
    // A voucher number must stay unique even after its transaction was
    // deleted: the trash still holds the number, so regenerate on
    // collision instead of re-using it.
    const trashedTransactions = trashBin
      .filter(t => t.type === 'transaction')
      .map(t => t.data as FinanceTransaction);
    const newTx: FinanceTransaction = {
      ...txData,
      voucherNo: ensureUniqueVoucherNo(txData.voucherNo, txData.type, transactions, trashedTransactions),
      id: generateId(),
      createdAt: new Date().toISOString()
    };
    setTransactions(prev => [newTx, ...prev]);
    return newTx;
  };

  const updateTransaction = (updatedTx: FinanceTransaction) => {
    setTransactions(prev => prev.map(tx => tx.id === updatedTx.id ? updatedTx : tx));
  };

  const deleteTransaction = (id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx) {
      const trashEntry = { id: generateId(), type: 'transaction', data: tx, deletedAt: new Date().toLocaleString() };
      setTrashBin(prev => [trashEntry, ...prev]);
      setTransactions(prev => prev.filter(t => t.id !== id));
      void confirmDeleteRecordsCloudSync([{ field: 'transactions', ids: [id] }], [trashEntry], DELETE_CLOUD_FAILURE_MESSAGE);
    }
  };

  const updateFeeStructure = (updatedStructure: ClassFeeStructure) => {
    setFeeStructures(prev => {
      const exists = prev.find(f => f.classLevel === updatedStructure.classLevel || f.id === updatedStructure.id);
      if (exists) {
        return prev.map(f => (f.classLevel === updatedStructure.classLevel || f.id === updatedStructure.id) ? updatedStructure : f);
      } else {
        return [...prev, { ...updatedStructure, id: generateId() }];
      }
    });
  };

  const updateFeeTypes = (types: FeeTypeDef[]) => {
    setFeeTypes(types);
  };

  const restoreFromTrash = (trashId: string): { success: boolean; message?: string; pairedRestored?: boolean } => {
    const item = trashBin.find(t => t.id === trashId);
    if (!item) return { success: false };

    const trashFieldByType: Record<string, string> = {
      student: 'students',
      subject: 'subjects',
      exam: 'exams',
      class: 'classes',
      transaction: 'transactions',
      section: 'sections',
      teacher: 'teachers',
      user: 'users',
      notice: 'notices',
      calendar_event: 'calendarEvents',
    };
    if (item.type === 'member_application') {
      // Phase 2: a rejected application is a RECORD in the bin, not a
      // one-click restore — its member doc lives in the members
      // subcollection, not main_store, so bringing an applicant back
      // needs the approval flow, not the trash-op writer. Return
      // BEFORE the trash removal below, so a restore click here can
      // never silently delete the record (the Recycle Bin hides the
      // restore button for this type).
      return { success: false };
    }

    // Paired restore + duplicate check (services/trashRestore): a
    // teacher and its login were trashed as two bin items — restore
    // both in one plan, or neither when a live record already holds
    // the same id/code/email/studentId.
    const plan = planTrashRestore(trashBin, item, {
      students, teachers, users, subjects, exams, classes, sections, transactions, notices,
    });
    if (plan.clash) return { success: false, message: plan.clash };

    // Reload-race fix (25 Nov 2026): a restore undoes a delete —
    // cancel any queued delete payload for the restored records
    // FIRST, or the next retry replays it and deletes a record the
    // user was told is back (mirror of
    // voidQueuedRestoreUpsertsForKeys on re-trash / permanent
    // delete).
    for (const entry of plan.toRestore) {
      const field = trashFieldByType[entry.type];
      if (field && entry.data?.id) removePendingDeletePayload(field, [String(entry.data.id)]);
    }

    for (const entry of plan.toRestore) {
      // A trashed student whose ID is now live on another student comes
      // back with the plan's new free ID (live record keeps its ID).
      const restoredData = entry.type === 'student' && plan.reassignedStudentId?.trashId === entry.id
        ? { ...entry.data, studentId: plan.reassignedStudentId.newStudentId }
        : entry.data;
      if (entry.type === 'student') {
        setStudents(prev => [...prev, restoredData]);
      } else if (entry.type === 'subject') {
        setSubjects(prev => [...prev, entry.data]);
      } else if (entry.type === 'exam') {
        setExams(prev => [...prev, entry.data]);
      } else if (entry.type === 'class') {
        setClasses(prev => [...prev, entry.data]);
      } else if (entry.type === 'transaction') {
        setTransactions(prev => [entry.data, ...prev]);
      } else if (entry.type === 'section') {
        // Phase 1 fix: sections were dropped from trash without being
        // restored anywhere (no branch existed) — now they restore.
        setSections(prev => [...prev, entry.data]);
      } else if (entry.type === 'teacher') {
        setTeachers(prev => [...prev, entry.data]);
      } else if (entry.type === 'user') {
        setUsers(prev => [...prev, entry.data]);
      } else if (entry.type === 'notice') {
        setNotices(prev => [...prev, entry.data]);
      } else if (entry.type === 'calendar_event') {
        setCalendarEvents(prev => [...prev, entry.data]);
        academicScheduleService.saveCalendarEvent(entry.data);
      }
    }

    const restoreIds = plan.toRestore.map(t => t.id);
    setTrashBin(prev => prev.filter(t => !restoreIds.includes(t.id)));
    // Phase 1: the restore travels through the trash-op writer — the
    // trash removal is computed from CURRENT cloud trash (never a
    // stale local list) and the record is unioned back in the SAME
    // write, so a restore can never leave a record in neither place.
    // A paired teacher/login restore travels in this ONE call.
    const upserts: Record<string, any[]> = {};
    for (const entry of plan.toRestore) {
      const field = trashFieldByType[entry.type];
      // Same reassigned ID as the local restore above — the cloud copy
      // must carry the new ID too, or the next sync would bring the
      // duplicate back.
      const upsertData = entry.type === 'student' && plan.reassignedStudentId?.trashId === entry.id
        ? { ...entry.data, studentId: plan.reassignedStudentId.newStudentId }
        : entry.data;
      if (field) (upserts[field] || (upserts[field] = [])).push(upsertData);
    }
    void confirmTrashOpCloudSync(
      restoreIds,
      upserts,
      TRASH_CLOUD_FAILURE_MESSAGE
    );
    return {
      success: true,
      pairedRestored: plan.paired,
      message: plan.reassignedStudentId
        ? `পুরনো আইডিটি অন্য শিক্ষার্থীর নামে আছে, তাই নতুন আইডি ${plan.reassignedStudentId.newStudentId} দেওয়া হয়েছে।`
        : undefined,
    };
  };

  const permanentlyDeleteTrashItem = async (trashId: string) => {
    const item = trashBin.find(t => t.id === trashId);
    // RC (13 Nov 2026 live audit): a permanent delete is the user's
    // "this record must never come back" — cancel any queued restore
    // upsert for the same record FIRST, or the next retry replays it
    // and the record resurrects once its trash entry is gone.
    if (item?.data?.id) voidQueuedRestoreUpsertsForKeys([String(item.data.id)]);
    setTrashBin(prev => prev.filter(t => t.id !== trashId));
    // Phase 1: permanent deletes travel through the trash-op writer
    // (named id, computed against current cloud trash).
    // 5 Dec 2026 (audit fix, Problem 1a): the confirm is awaited and
    // returned — a failure restores the entry visibly instead of
    // silently un-hiding the record on the next snapshot.
    const result = await confirmTrashOpCloudSync([trashId], {}, TRASH_CLOUD_FAILURE_MESSAGE);
    if (!result.success && item) {
      setTrashBin(prev => (prev.some(t => t.id === trashId) ? prev : [item, ...prev]));
    }
    return result;
  };

  const restoreAllFromTrash = () => {
    const upserts: Record<string, any[]> = {};
    const pushUpsert = (field: string, data: any) => {
      (upserts[field] || (upserts[field] = [])).push(data);
    };
    // Reload-race fix (25 Nov 2026): same as restoreFromTrash — a
    // restore cancels any queued delete for the restored records.
    const restoreFieldByType: Record<string, string> = {
      student: 'students', subject: 'subjects', exam: 'exams', class: 'classes',
      transaction: 'transactions', section: 'sections', teacher: 'teachers',
      user: 'users', notice: 'notices', calendar_event: 'calendarEvents',
    };
    trashBin.forEach(item => {
      const field = restoreFieldByType[item.type];
      if (field && item.data?.id) removePendingDeletePayload(field, [String(item.data.id)]);
    });
    trashBin.forEach(item => {
      if (item.type === 'student') {
        setStudents(prev => [...prev, item.data]);
        pushUpsert('students', item.data);
      } else if (item.type === 'subject') {
        setSubjects(prev => [...prev, item.data]);
        pushUpsert('subjects', item.data);
      } else if (item.type === 'exam') {
        setExams(prev => [...prev, item.data]);
        pushUpsert('exams', item.data);
      } else if (item.type === 'class') {
        setClasses(prev => [...prev, item.data]);
        pushUpsert('classes', item.data);
      } else if (item.type === 'transaction') {
        setTransactions(prev => [item.data, ...prev]);
        pushUpsert('transactions', item.data);
      } else if (item.type === 'section') {
        setSections(prev => [...prev, item.data]);
        pushUpsert('sections', item.data);
      } else if (item.type === 'teacher') {
        setTeachers(prev => [...prev, item.data]);
        pushUpsert('teachers', item.data);
      } else if (item.type === 'user') {
        setUsers(prev => [...prev, item.data]);
        pushUpsert('users', item.data);
      } else if (item.type === 'notice') {
        setNotices(prev => [...prev, item.data]);
        pushUpsert('notices', item.data);
      } else if (item.type === 'calendar_event') {
        setCalendarEvents(prev => [...prev, item.data]);
        pushUpsert('calendarEvents', item.data);
        academicScheduleService.saveCalendarEvent(item.data);
      }
      // member_application items are records, not restores — skipped
      // here and kept in the bin below (see restoreFromTrash).
    });
    const restorableItems = trashBin.filter(t => t.type !== 'member_application');
    const allTrashIds = restorableItems.map(t => t.id);
    setTrashBin(prev => prev.filter(t => t.type === 'member_application'));
    void confirmTrashOpCloudSync(allTrashIds, upserts, TRASH_CLOUD_FAILURE_MESSAGE);
  };

  // Confirmation lives at the single call site (DataSecurityBackupCenter's
  // ConfirmDialog) — this action itself just empties the bin.
  const emptyTrash = async () => {
    const removed = trashBin;
    const allTrashIds = removed.map(t => t.id);
    // RC: same as permanentlyDeleteTrashItem, for every record.
    const dataIds = removed.map(t => t.data?.id).filter(Boolean).map(String);
    if (dataIds.length > 0) voidQueuedRestoreUpsertsForKeys(dataIds);
    setTrashBin([]);
    // Phase 1: emptying travels through the trash-op writer (named
    // ids, computed against current cloud trash — newer entries added
    // by another device after this click survive, correctly).
    // 5 Dec 2026 (audit fix, Problem 1a): awaited + returned, and a
    // failure restores the entries visibly (same as above).
    const result = await confirmTrashOpCloudSync(allTrashIds, {}, TRASH_CLOUD_FAILURE_MESSAGE);
    if (!result.success && removed.length > 0) {
      setTrashBin(prev => [...removed.filter(t => !prev.some(p => p.id === t.id)), ...prev]);
    }
    return result;
  };

  // Bulk restore (17 Dec 2026 recycle-bin upgrade): the same
  // planTrashRestore rules as a single restore — paired teacher/login,
  // duplicate clash blocks that item only, member_application stays a
  // record — planned against EVOLVING working lists so selecting both
  // halves of a pair (or two clashing records) can never duplicate.
  // One trash-op cloud write for the whole selection; failures are
  // reported per item, never claimed as restored.
  const restoreTrashItems = (trashIds: string[]) => {
    const fieldByType: Record<string, string> = {
      student: 'students', subject: 'subjects', exam: 'exams', class: 'classes',
      transaction: 'transactions', section: 'sections', teacher: 'teachers',
      user: 'users', notice: 'notices', calendar_event: 'calendarEvents',
    };
    let workingBin = trashBin.filter(t => !(t as any).removedAt);
    const live: Record<string, any[]> = {
      students: [...students], teachers: [...teachers], users: [...users],
      subjects: [...subjects], exams: [...exams], classes: [...classes],
      sections: [...sections], transactions: [...transactions], notices: [...notices],
      calendarEvents: [...calendarEvents],
    };
    const changed = new Set<string>();
    const upserts: Record<string, any[]> = {};
    const restoreIds: string[] = [];
    const failed: { id: string; message: string }[] = [];
    let restoredCount = 0;

    for (const trashId of trashIds) {
      const item = workingBin.find(t => t.id === trashId);
      if (!item) continue; // already came back as a pair partner
      if (item.type === 'member_application') {
        failed.push({ id: trashId, message: 'বাতিল আবেদন শুধু রেকর্ড — ফিরিয়ে আনা যায় না।' });
        continue;
      }
      const plan = planTrashRestore(workingBin, item, live);
      if (plan.clash) {
        failed.push({ id: trashId, message: plan.clash });
        continue;
      }
      for (const entry of plan.toRestore) {
        const field = fieldByType[entry.type];
        if (!field) continue;
        if (entry.data?.id) removePendingDeletePayload(field, [String(entry.data.id)]);
        const restoredData = entry.type === 'student' && plan.reassignedStudentId?.trashId === entry.id
          ? { ...entry.data, studentId: plan.reassignedStudentId.newStudentId }
          : entry.data;
        if (field === 'transactions') live[field].unshift(restoredData);
        else live[field].push(restoredData);
        changed.add(field);
        (upserts[field] || (upserts[field] = [])).push(restoredData);
        if (entry.type === 'calendar_event') academicScheduleService.saveCalendarEvent(restoredData);
        restoreIds.push(entry.id);
        restoredCount++;
      }
      workingBin = workingBin.filter(t => !plan.toRestore.some(p => p.id === t.id));
    }

    if (restoreIds.length > 0) {
      if (changed.has('students')) setStudents(live.students);
      if (changed.has('teachers')) setTeachers(live.teachers);
      if (changed.has('users')) setUsers(live.users);
      if (changed.has('subjects')) setSubjects(live.subjects);
      if (changed.has('exams')) setExams(live.exams);
      if (changed.has('classes')) setClasses(live.classes);
      if (changed.has('sections')) setSections(live.sections);
      if (changed.has('transactions')) setTransactions(live.transactions);
      if (changed.has('notices')) setNotices(live.notices);
      if (changed.has('calendarEvents')) setCalendarEvents(live.calendarEvents);
      setTrashBin(prev => prev.filter(t => !restoreIds.includes(t.id)));
      void confirmTrashOpCloudSync(restoreIds, upserts, TRASH_CLOUD_FAILURE_MESSAGE);
    }
    return { success: failed.length === 0, restoredCount, failed };
  };

  // Bulk permanent delete: one awaited trash-op confirm for the whole
  // selection (super-admin gate stays at the UI + Firestore Rules —
  // a denied write restores every entry visibly, same as single).
  const permanentlyDeleteTrashItems = async (trashIds: string[]) => {
    const removed = trashBin.filter(t => trashIds.includes(t.id) && !(t as any).removedAt);
    if (removed.length === 0) return { success: true, deletedCount: 0 };
    const dataIds = removed.map(t => t.data?.id).filter(Boolean).map(String);
    if (dataIds.length > 0) voidQueuedRestoreUpsertsForKeys(dataIds);
    const removedIds = removed.map(t => t.id);
    setTrashBin(prev => prev.filter(t => !removedIds.includes(t.id)));
    const result = await confirmTrashOpCloudSync(removedIds, {}, TRASH_CLOUD_FAILURE_MESSAGE);
    if (!result.success) {
      setTrashBin(prev => [...removed.filter(t => !prev.some(p => p.id === t.id)), ...prev]);
      return { ...result, deletedCount: 0 };
    }
    return { ...result, deletedCount: removed.length };
  };

  const updateRemark = (studentId: string, examId: string, data: Partial<RemarkRecord>) => {
    setRemarks(prev => {
      const existing = prev.find(r => r.studentId === studentId && r.examId === examId);
      // Master audit F10 backstop: never persist an impossible triple
      // (present + absent > working days, or any negative). The Hub
      // validates visibly before it ever calls here; this only guards
      // other callers. Remark-text-only updates are untouched, and a
      // numeric update is judged on the merged triple.
      const touchesNumbers =
        data.workingDays !== undefined || data.totalPresent !== undefined || data.totalAbsent !== undefined;
      if (touchesNumbers) {
        const merged = { ...(existing || { workingDays: undefined, totalPresent: undefined, totalAbsent: undefined }), ...data };
        if (validateRemarkAttendance(merged.workingDays, merged.totalPresent, merged.totalAbsent)) {
          console.warn('[updateRemark] refused impossible attendance triple for', studentId, examId);
          return prev;
        }
      }
      if (existing) {
        return prev.map(r => r.studentId === studentId && r.examId === examId ? { ...r, ...data } : r);
      } else {
        return [...prev, { studentId, examId, remark: '', ...data }];
      }
    });
  };

  const seedDemoMadrashaData = () => {
    // Phase 2 gating: demo data must never be seeded into a live
    // system unguarded — owner-only AND only into an empty system
    // (no students yet). Otherwise this is a silent no-op.
    if (!isOwnerAdmin) {
      console.warn('[Phase 2] seedDemoMadrashaData refused — not the owner session.');
      return;
    }
    if (students.length > 0) {
      console.warn('[Phase 2] seedDemoMadrashaData refused — system already has students.');
      return;
    }
    const { sampleStudents, sampleSubjects, sampleMarks, sampleExams } = generateSampleMadrashaData(classes, exams);
    if (sampleExams && sampleExams.length > exams.length) {
      setExams(sampleExams);
    }
    setStudents(prev => {
      const existingIds = new Set(prev.map(s => s.id));
      const toAdd = sampleStudents.filter(s => !existingIds.has(s.id));
      return [...prev, ...toAdd];
    });
    setSubjects(prev => {
      const existingIds = new Set(prev.map(s => s.id));
      const toAdd = sampleSubjects.filter(s => !existingIds.has(s.id));
      return [...prev, ...toAdd];
    });
    setMarks(prev => {
      const existingKeys = new Set(prev.map(m => `${m.studentId}-${m.subjectId}-${m.examId}`));
      const toAdd = sampleMarks.filter(m => !existingKeys.has(`${m.studentId}-${m.subjectId}-${m.examId}`));
      return [...prev, ...toAdd];
    });
    const sampleFinance = generateSampleFinanceData(sampleStudents);
    setTransactions(prev => {
      if (prev.length === 0) return sampleFinance;
      const existingIds = new Set(prev.map(t => t.id));
      const toAdd = sampleFinance.filter(t => !existingIds.has(t.id));
      return [...toAdd, ...prev];
    });
  };

  const isModuleEnabled = (module: ModuleKey): boolean => {
    return checkModuleEnabled(institutionConfig, module);
  };

  const getTerm = (term: TermKey): string => {
    return resolveTerm(institutionConfig, term, language === 'bn' ? 'bn' : 'en');
  };

  const setInstitutionType = (type: InstitutionType) => {
    setInstitutionTypeState(type);
    localStorage.setItem('institutionType', type);
    const newConfig = getDefaultInstitutionConfig(type);
    setInstitutionConfig(newConfig);
    localStorage.setItem('institutionConfig', JSON.stringify(newConfig));
  };

  const updateInstitutionConfig = (config: Partial<Institution>) => {
    setInstitutionConfig((prev) => {
      const updated = { ...prev, ...config, updatedAt: new Date().toISOString() };
      localStorage.setItem('institutionConfig', JSON.stringify(updated));
      return updated;
    });
  };

  const t = (key: keyof typeof translations['en']) => {
    const dict = (translations as Record<string, Record<string, string>>)[language];
    return dict?.[key] || translations['en'][key] || key;
  };

  return (
    <AppContext.Provider value={{
      institutionConfig,
      institutionType,
      isModuleEnabled,
      getTerm,
      setInstitutionType,
      updateInstitutionConfig,
      schoolProfile,
      academicYears,
      sections,
      students,
      subjects,
      teachers,
      classSubjectAssignments,
      teacherSubjectAssignments,
      classTeacherAssignments,
      exams,
      examSubjectAssignments,
      marks,
      remarks,
      classes,
      transactions,
      feeStructures,
      language,
      trashBin,
      cloudStatus,
      cloudLastSynced,
      cloudHydrated,
      cloudHydrationTimedOut,
      dataSource,
      cacheSavedAt,
      serverContact,
      unsettledFeeds,
      mode,
      isAdmin,
      authUser,
      authClaims,
      authRole,
      adminEmail,
      updateSchoolProfile,
      addAcademicYear,
      updateAcademicYear,
      setActiveAcademicYear,
      closeAcademicYear: closeAcademicYearItem,
      setAcademicYears,
      addSection,
      updateSection,
      archiveSection,
      deleteSection,
      setSections,
      archiveClass,
      addStudent,
      updateStudent,
      deleteStudent,
      addSubject,
      updateSubject,
      archiveSubject,
      deleteSubject,
      addTeacher,
      updateTeacher,
      archiveTeacher,
      deleteTeacher,
      staffLeaves,
      setStaffLeaves,
      dailyStudentAttendance,
      dailyStaffAttendance,
      classRoutines,
      syllabusItems,
      calendarEvents,
      setTeachers,
      assignSubjectToClass,
      updateClassSubjectAssignment,
      archiveClassSubjectAssignment,
      setClassSubjectAssignments,
      assignTeacherToSubject,
      updateTeacherSubjectAssignment,
      archiveTeacherSubjectAssignment,
      setTeacherSubjectAssignments,
      assignClassTeacher,
      archiveClassTeacherAssignment,
      setClassTeacherAssignments,
      updateMark,
      bulkUpdateMarks,
      bulkUpdateStudents,
      addExam,
      updateExam,
      archiveExam,
      finalizeExam,
      deleteExam,
      scheduleExamSubject,
      archiveExamSubject,
      setExamSubjectAssignments,
      updateRemark,
      addClass,
      updateClass,
      deleteClass,
      addTransaction,
      confirmAttendanceCloudSync,
      confirmStaffAttendanceCloudSync,
      confirmFeeCloudSync,
      confirmMarksCloudSync,
      confirmStudentsCloudSync,
      confirmStudentDeleteCloudSync,
      confirmStaffCloudSync,
      confirmNoticesCloudSync,
      confirmScheduleCloudSync,
      confirmLeavesCloudSync,
      confirmFeeStructuresCloudSync,
      confirmFeeTypesCloudSync,
      confirmExamsCloudSync,
      confirmExamSubjectAssignmentsCloudSync,
      confirmClassSubjectAssignmentsCloudSync,
      confirmTeacherSubjectAssignmentsCloudSync,
      confirmClassTeacherAssignmentsCloudSync,
      confirmPromotionHistoryCloudSync,
      confirmRemarksCloudSync,
      confirmSubjectsCloudSync,
      confirmClassesCloudSync,
      confirmAcademicYearsCloudSync,
      confirmSectionsCloudSync,
      confirmSchoolProfileCloudSync,
      confirmMarkEntryEnabledCloudSync,
      confirmDeleteRecordsCloudSync,
      confirmTrashOpCloudSync,
      retryPendingCloudConfirms,
      isRetryingConfirms,
      lastRetryError,
      pendingPayloads,
      pendingSyncCount,
      isRecordUnconfirmed,
      removePendingPayloadRecords,
      refreshPendingPayloads,
      discardPendingPayload,
      updateTransaction,
      deleteTransaction,
      setTransactions,
      updateFeeStructure,
      setFeeStructures,
      feeTypes,
      setFeeTypes,
      updateFeeTypes,
      restoreFromTrash,
      permanentlyDeleteTrashItem,
      restoreTrashItems,
      permanentlyDeleteTrashItems,
      restoreAllFromTrash,
      emptyTrash,
      bulkPromoteStudents,
      promotionHistory,
      clearPromotionHistory,
      notices,
      addNotice,
      updateNotice,
      deleteNotice,
      deleteCalendarEvent,
      setNotices,
      togglePinNotice,
      setLanguage,
      setStudents,
      setSubjects,
      setClasses,
      setExams,
      markEntryEnabled,
      setMarkEntryEnabled,
      setMarks,
      setRemarks,
      seedDemoMadrashaData,
      loginWithGoogle,
      signInWithEmail,
      loginWithGuardianPin,
      logoutGuardianPin,
      pinGuardianStudentId,
      pinGuardianPin,
      resetPassword,
      logoutAdmin,
      authDeniedMessage,
      refreshAdminClaims,
      setMode,
      forcePushToCloud,
      forcePullFromCloud,
      isRecoveryModalOpen,
      setIsRecoveryModalOpen,
      isDataSecurityModalOpen,
      setIsDataSecurityModalOpen,
      isAuthReady,
      isRoleResolved,
      activeTab,
      setActiveTab,
      selectedExamId,
      setSelectedExamId,
      isSuperAdmin,
      isOwnerAdmin,
      authContext,
      hasPermission,
      currentRole,
      effectiveRoles,
      currentMember,
      institutionRoles,
      refreshInstitutionRoles,
      users,
      setUsers,
      currentUser,
      userRole,
      pendingMembers,
      refreshPendingMembers,
      pendingMembersError,
      approveMember,
      rejectMember,
      updateAppUser,
      deleteAppUser,
      logoutUser,
      t
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
