/**
 * Class Promotion Domain Types
 * Supports both School and Madrasah institutions.
 */

import { Student } from './student';

// CORRECTION: a double promotion brought back to the first
// promotion's placement (31 Dec 2026 repair) — history only,
// never a promotion action a student can be given in the wizard.
export type PromotionAction = 'PROMOTE' | 'RETAIN' | 'GRADUATE' | 'SKIP' | 'CORRECTION';
export type RollAssignmentMode = 'merit' | 'keep_existing' | 'manual';
export type PromotionRuleMode = 'passed_only' | 'all' | 'custom' | 'min_gpa';

export interface StudentExamPerformance {
  studentId: string;
  totalObtained: number;
  totalFullMarks: number;
  percentage: number;
  gpa: number;
  overallGrade: string;
  isPassed: boolean;
  failedSubjectCount: number;
  failedSubjectNames?: string[];
  isAbsent: boolean;
  meritRank: number;
  // Absence/entry detail (31 Dec 2026 eligibility rule): a missing
  // mark record reads as absent in the summary, so promotion needs
  // the raw counts to tell "did not sit" from "marks not entered".
  absentSubjectCount?: number; // absent incl. missing records
  explicitAbsentCount?: number; // records actually marked absent
  enteredSubjectCount?: number; // mark records present for the exam
  totalSubjectCount?: number;
}

/**
 * Why a student must not be (auto-)promoted in this run.
 * - already_promoted: already promoted/retained for this target
 *   academic year — one promotion per student per year.
 * - did_not_sit: absent in more than 3 subjects (existing absent
 *   rule) with the absences actually recorded.
 * - no_marks_entered: no mark records at all — entry may simply be
 *   incomplete, so the student stays listed and flagged; auto modes
 *   never promote them, the decision stays with the principal.
 */
export type PromotionBlock = 'already_promoted' | 'did_not_sit' | 'no_marks_entered';

export interface StudentPromotionItem {
  studentId: string;
  student: Student;
  sourceClassLevel: string;
  sourceClassId?: string;
  targetClassLevel: string;
  targetClassId?: string;
  targetSectionId?: string;
  targetAcademicYearId?: string;
  currentRoll?: string;
  newRoll?: string;
  action: PromotionAction;
  selected: boolean;
  examSummary?: StudentExamPerformance;
  promotionBlock?: PromotionBlock;
  note?: string;
}

export interface PromotionSessionConfig {
  sourceClassLevel: string;
  sourceClassId?: string;
  targetClassLevel: string;
  targetClassId?: string;
  examId?: string;
  examName?: string;
  academicYearId?: string;
  targetAcademicYearId?: string;
  targetAcademicYear?: string;
  promotionHistory?: PromotionHistoryRecord[];
  ruleMode: PromotionRuleMode;
  minGpa?: number;
  maxFailedSubjects?: number;
  rollAssignmentMode: RollAssignmentMode;
}

export interface PromotionHistoryRecord {
  id: string;
  timestamp: string;
  date: string;
  sourceClass: string;
  targetClass: string;
  examId?: string;
  examName?: string;
  academicYear: string;
  targetAcademicYear: string;
  totalEvaluated: number;
  totalPromoted: number;
  totalRetained: number;
  totalGraduated: number;
  // CORRECTION records only: how many double-promoted students
  // were brought back. Older correction records have no such
  // field (written with totalPromoted 0) — the card then counts
  // the CORRECTION rows in `students` instead.
  totalCorrected?: number;
  promotedBy: string;
  promotedByEmail?: string;
  students: {
    studentId: string;
    studentName: string;
    studentNameBn?: string;
    action: PromotionAction;
    oldRoll?: string;
    newRoll?: string;
    gpa?: number;
    grade?: string;
    totalMarks?: number;
    meritRank?: number;
    targetClass: string;
    oldStudentId?: string; // public ID before promotion re-assignment
    newStudentId?: string; // public ID after (year+class+roll)
  }[];
  // Students whose ID could not be re-assigned safely (kept old ID)
  // or whose roll collided (next serial given) — shown to the office.
  idWarnings?: string[];
  // Students the eligibility guard refused to move (already
  // promoted this target year / did not sit) — shown to the office.
  skippedWarnings?: string[];
}
