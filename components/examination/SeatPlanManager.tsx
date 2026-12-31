import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  CheckCircle2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { SeatPlanMasterPrint } from './SeatPlanMasterPrint';
import { SeatPlanBenchCards } from './SeatPlanBenchCards';
import { useApp } from '../../context/AppContext';
import { filterStudents, toAsciiDigits } from '../../services/studentService';
import { formatNumber, getStudentRoll } from '../../services/utils';
import {
  DEFAULT_SEATS_PER_BENCH,
  countSameClassBenches,
  generateSeatPlan,
  moveSeatAssignment,
  removeStudentFromSeat,
  seatPlanCapacity,
  seatPlanClassSelection,
  seatUnseatedStudent,
  swapSeatAssignments,
} from '../../services/seatPlanService';
import {
  buildSeatPlanRecord,
  confirmSeatPlanSave,
  queuedSeatPlanRecord,
  queueSeatPlanSave,
  readSeatPlanCache,
  removeQueuedSeatPlanRecord,
  retryQueuedSeatPlanSaves,
  seatPlanPreviewMatchesRecord,
  seatPlanResultFromRecord,
  seatPlanRoomsMatch,
  subscribeSeatPlan,
  writeSeatPlanCache,
} from '../../services/seatPlanStore';
import type {
  ExamRoom,
  SeatPlanRecord,
  SeatPlanResult,
  SeatPlanSaveStatus,
  SeatPlanStudentInput,
} from '../../types/seatPlan';
import type { Exam, SchoolClass, Student } from '../../types';

/**
 * সিট প্ল্যান — admin সেটআপ + প্রিভিউ + সেভ/হাতে বদল (Job S2 + S5)।
 *
 * S5: প্রিভিউতে আসন বদলানো যায় (move/swap) আর সেভ করা যায় — নতুন
 * `seatPlans` collection-এ, পরীক্ষায় একটা doc। সেভ confirmed-write
 * ধাঁচে: local apply সাথে সাথে, cloud confirm background-এ payload
 * queue দিয়ে; confirm না হলে amber badge + retry, কখনো মিথ্যা
 * cloud-success নয়। পরীক্ষা/ছাত্রের কোনো ডেটা বদলায় না।
 */

/** Annual Exam 2026 চেনা — নামে 'annual'/'বার্ষিক' + '2026'/'২০২৬'। */
export function isAnnualExam2026(exam: Exam): boolean {
  const hay = `${exam.name || ''} ${exam.nameBn || ''} ${exam.academicYear || ''}`.toLowerCase();
  const hasAnnual = hay.includes('annual') || hay.includes('বার্ষিক');
  const hasYear = hay.includes('2026') || hay.includes('২০২৬');
  return hasAnnual && hasYear;
}

/**
 * সিট প্ল্যানের ডিফল্ট পরীক্ষা: Annual Exam 2026 (SCHEDULED/FINALIZED)
 * → প্রথম SCHEDULED/FINALIZED → প্রথম ARCHIVED-ছাড়া পরীক্ষা।
 */
export function findSeatPlanDefaultExam(exams: Exam[]): Exam | undefined {
  const open = (exams || []).filter((e) => e.status === 'SCHEDULED' || e.status === 'FINALIZED');
  return (
    open.find(isAnnualExam2026) ||
    open[0] ||
    (exams || []).find((e) => e.status !== 'ARCHIVED')
  );
}

/** পরীক্ষার শ্রেণি — classIds-কে শ্রেণির id বা নামে মিলিয়ে, SchoolClass.order ক্রমে। */
export function getExamClasses(exam: Exam | undefined, classes: SchoolClass[]): SchoolClass[] {
  if (!exam || !Array.isArray(exam.classIds) || exam.classIds.length === 0) return [];
  const wanted = new Set(exam.classIds);
  return (classes || [])
    .filter((c) => wanted.has(c.id) || wanted.has(c.name))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** ছাত্রের শ্রেণি চেনা — শ্রেণির id-তে normalise (classId না থাকলে classLevel দিয়ে)। */
export function resolveStudentClassId(student: Student, classes: SchoolClass[]): string {
  const found = (classes || []).find(
    (c) =>
      (student.classId && c.id === student.classId) ||
      (student.classLevel && c.name === student.classLevel),
  );
  if (found) return found.id;
  return student.classId || student.classLevel || '';
}

/**
 * পরীক্ষার ছাত্র — active + বাছা শ্রেণি + (exam-এ sectionIds থাকলে) শাখা।
 * শাখা নেই এমন ছাত্র বাদ পড়ে না — sectionId খালি থাকলে শাখা-ফিল্টার ধরে না।
 */
export function getExamStudents(args: {
  exam: Exam | undefined;
  checkedClassIds: Set<string>;
  students: Student[];
  classes: SchoolClass[];
}): Student[] {
  const { exam, checkedClassIds, students, classes } = args;
  if (!exam) return [];
  const active = filterStudents(students || [], { status: 'Active' });
  const sectionIds =
    Array.isArray(exam.sectionIds) && exam.sectionIds.length > 0
      ? new Set(exam.sectionIds)
      : null;
  return active.filter((s) => {
    if (!checkedClassIds.has(resolveStudentClassId(s, classes))) return false;
    if (sectionIds && s.sectionId && !sectionIds.has(s.sectionId)) return false;
    return true;
  });
}

/** ইঞ্জিনের ইনপুট — ছাত্রের id + normalise করা শ্রেণি + রোল (রোল না থাকলে null)। */
export function buildSeatPlanInputs(
  students: Student[],
  classes: SchoolClass[],
): SeatPlanStudentInput[] {
  return (students || []).map((s) => ({
    studentId: s.id,
    classId: resolveStudentClassId(s, classes),
    roll: getStudentRoll(s) || null,
  }));
}

export const SeatPlanManager: React.FC = () => {
  const { exams = [], classes = [], students = [], sections = [], schoolProfile, language, authUser, currentUser } = useApp();
  const isBn = language === 'bn';

  const openExams = useMemo(
    () => (exams || []).filter((e) => e.status === 'SCHEDULED' || e.status === 'FINALIZED'),
    [exams],
  );
  const defaultExam = useMemo(() => findSeatPlanDefaultExam(exams), [exams]);
  const [examId, setExamId] = useState<string>('');
  const [checkedClassIds, setCheckedClassIds] = useState<Set<string>>(new Set());
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [preview, setPreview] = useState<SeatPlanResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // প্রিন্টের লক্ষ্য — মাস্টার কপি নাকি বেঞ্চ কার্ড (Job S4)।
  // দুটো বোতামই window.print() ডাকে, কিন্তু ছাপার আগে লক্ষ্য বদলে
  // অন্যটাকে print:hidden করা হয় — নইলে দুটোই একসাথে ছাপা হতো।
  const [printTarget, setPrintTarget] = useState<'master' | 'bench'>('master');

  // --- S5: সেভ করা প্ল্যান + হাতে বদল ---
  const [savedRecord, setSavedRecord] = useState<SeatPlanRecord | null>(null);
  const [saveStatus, setSaveStatus] = useState<SeatPlanSaveStatus>('none');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [savedFromCache, setSavedFromCache] = useState(false);
  const [droppedStudentIds, setDroppedStudentIds] = useState<string[]>([]);
  const [editSelection, setEditSelection] = useState<
    | { kind: 'seated'; studentId: string; roomNo: string; benchNo: number; seatNo: number }
    | { kind: 'unseated'; studentId: string }
    | null
  >(null);
  const [prevPreview, setPrevPreview] = useState<SeatPlanResult | null>(null);
  // Snapshot callback-এর stale closure এড়াতে বর্তমান মানের ref।
  const studentsRef = useRef(students);
  const classesRef = useRef(classes);
  const classOrderRef = useRef<string[]>([]);
  const dirtyRef = useRef(false);
  const loadedExamIdRef = useRef('');
  studentsRef.current = students;
  classesRef.current = classes;

  const effectiveExamId = examId || defaultExam?.id || '';
  const selectedExam = openExams.find((e) => e.id === effectiveExamId);
  const examClasses = useMemo(
    () => getExamClasses(selectedExam, classes),
    [selectedExam, classes],
  );
  // সব শ্রেণিই বাছা যায়; পরীক্ষায় শ্রেণি না থাকলে সব টিক থাকে
  // (12 Dec 2026 — আগে বাছার অপশনই আসত না, 0 শ্রেণি · 0 ছাত্র)।
  const { available: availableClasses, defaultChecked } = useMemo(
    () => seatPlanClassSelection(selectedExam?.classIds, classes),
    [selectedExam, classes],
  );
  const examClassKey = `${availableClasses.map((c) => c.id).join(',')}|${[...defaultChecked].join(',')}`;

  // পরীক্ষা বদলালে শ্রেণি সব টিক দেওয়া হয়। শুধু পরীক্ষার id বদলালে
  // পুরনো প্রিভিউ/সেভ-অবস্থা মুছে যায় — শ্রেণি-তালিকা দেরিতে এলে
  // (examClassKey বদলে) চলমান বদল মুছে যাবে না (S5)।
  useEffect(() => {
    setCheckedClassIds(new Set(defaultChecked));
    if (selectedExam?.id === loadedExamIdRef.current) return;
    loadedExamIdRef.current = selectedExam?.id || '';
    setPreview(null);
    setPreviewError(null);
    setSavedRecord(null);
    setSaveStatus('none');
    setSaveError(null);
    setLastSavedAt(null);
    setSavedFromCache(false);
    setDroppedStudentIds([]);
    setEditSelection(null);
    setPrevPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExam?.id, examClassKey]);

  const classCounts = useMemo(() => {
    const all = getExamStudents({
      exam: selectedExam,
      checkedClassIds: new Set(availableClasses.map((c) => c.id)),
      students,
      classes,
    });
    const map = new Map<string, number>();
    all.forEach((s) => {
      const key = resolveStudentClassId(s, classes);
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [selectedExam, availableClasses, students, classes]);

  const examStudents = useMemo(
    () => getExamStudents({ exam: selectedExam, checkedClassIds, students, classes }),
    [selectedExam, checkedClassIds, students, classes],
  );

  const totalSeats = useMemo(() => seatPlanCapacity(rooms), [rooms]);
  const classOrder = useMemo(() => availableClasses.map((c) => c.id), [availableClasses]);
  const studentById = useMemo(
    () => new Map(examStudents.map((s) => [s.id, s])),
    [examStudents],
  );
  const classLabelById = useMemo(() => {
    const map = new Map<string, string>();
    (classes || []).forEach((c) => map.set(c.id, isBn ? c.nameBn || c.name : c.name));
    return map;
  }, [classes, isBn]);

  const sectionLabelById = useMemo(() => {
    const map = new Map<string, string>();
    (sections || []).forEach((sec) => map.set(sec.id, isBn ? sec.displayName || sec.name : sec.name));
    return map;
  }, [sections, isBn]);

  // --- S5: dirty / সতর্কবার্তা / খালি আসন (প্রিভিউ থেকে derived) ---
  const dirty = useMemo(() => {
    if (!preview) return false;
    if (!savedRecord) return true;
    return (
      !seatPlanPreviewMatchesRecord(preview, savedRecord) ||
      !seatPlanRoomsMatch(rooms, savedRecord.rooms)
    );
  }, [preview, savedRecord, rooms]);

  const sameClassBenches = useMemo(
    () => (preview ? countSameClassBenches(preview) : 0),
    [preview],
  );

  const selectedStudent = editSelection ? studentById.get(editSelection.studentId) : undefined;

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    classOrderRef.current = classOrder;
  }, [classOrder]);

  /**
   * সেভ করা রেকর্ড প্রিভিউতে বসাও (cache / snapshot / revert — একই পথ)।
   * রেকর্ডের classIds-এর ছাত্রই ইনপুট — সেভের সময় যে শ্রেণি বাদ ছিল,
   * খোলার সময়ও তারা আসবে না।
   */
  const applyRecordToView = (record: SeatPlanRecord, fromCache: boolean) => {
    if (!selectedExam) return;
    const wanted: Set<string> = new Set(
      (record.classIds || []).filter((id) => availableClasses.some((c) => c.id === id)),
    );
    const classIdsForLoad: Set<string> =
      wanted.size > 0 ? wanted : new Set(defaultChecked);
    const inputs = buildSeatPlanInputs(
      getExamStudents({
        exam: selectedExam,
        checkedClassIds: classIdsForLoad,
        students,
        classes,
      }),
      classes,
    );
    const { result, droppedStudentIds: dropped } = seatPlanResultFromRecord(
      record,
      inputs,
      classOrder,
    );
    setSavedRecord(record);
    setPreview(result);
    setDroppedStudentIds(dropped);
    setRooms(record.rooms || []);
    setCheckedClassIds(classIdsForLoad);
    setSavedFromCache(fromCache);
    setLastSavedAt(record.updatedAt);
  };

  // --- S5: সেভ করা প্ল্যান খোলা (cache → queue → live snapshot) ---
  // Cache-first: সেভ করা প্ল্যান থাকলে সাথে সাথে দেখায়, snapshot এলে
  // সার্ভারেরটা বদলে যায়। Queue-তে সেভ-না-হওয়া প্ল্যান থাকলে সেটাই
  // দেখায় + amber badge (snapshot-এর পুরনো রেকর্ড ওটা হারাতে পারে না)।
  // শ্রেণি-তালিকা না আসা পর্যন্ত (examClasses খালি) কিছু বসানো হয় না —
  // নইলে অসম্পূর্ণ ছাত্র-তালিকায় সেভের assignment বাদ পড়ে যেত।
  useEffect(() => {
    const exam = selectedExam;
    if (!exam || availableClasses.length === 0) return;
    let cancelled = false;

    // ১. Cache + queue (sync — সাথে সাথে), শুধু প্রিভিউ না থাকলে।
    if (!preview) {
      const queued = queuedSeatPlanRecord(exam.id);
      const cached = queued ? null : readSeatPlanCache(exam.id);
      const initial = queued || cached;
      if (initial) {
        applyRecordToView(initial, !queued);
        if (queued) {
          setSaveStatus('failed');
          // খোলার সময় নীরব retry — AppContext-এর boot retry-এর মতো।
          retryQueuedSeatPlanSaves().then(() => {
            if (cancelled || loadedExamIdRef.current !== exam.id) return;
            if (!queuedSeatPlanRecord(exam.id)) {
              setSaveStatus('confirmed');
            }
          });
        }
      }
    }

    // ২. Live snapshot — সার্ভারের প্ল্যান এলে, অসংরক্ষিত বদল না থাকলে নাও।
    const unsubscribe = subscribeSeatPlan(
      exam.id,
      (record) => {
        if (cancelled) return;
        if (!record) {
          setSavedRecord(null);
          setSavedFromCache(false);
          if (!dirtyRef.current && !queuedSeatPlanRecord(exam.id)) {
            setPreview(null);
          }
          return;
        }
        // Queue-তে নতুন সেভ থাকলে snapshot-এর পুরনো রেকর্ড জিতবে না।
        if (queuedSeatPlanRecord(exam.id)) return;
        setSavedRecord(record);
        setSavedFromCache(false);
        setLastSavedAt(record.updatedAt);
        if (!dirtyRef.current) {
          applyRecordToView(record, false);
        }
      },
      (err) => {
        console.warn('[SeatPlan] saved plan snapshot failed:', err);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExam?.id, examClassKey]);

  const clearPreview = () => {
    setPreview(null);
    setPreviewError(null);
  };

  const toggleClass = (classId: string) => {
    setCheckedClassIds((prev) => {
      const next = new Set(prev);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
    clearPreview();
  };

  const updateRoom = (index: number, patch: Partial<ExamRoom>) => {
    setRooms((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    clearPreview();
  };

  const addRoom = () => {
    setRooms((prev) => [
      ...prev,
      { roomNo: '', benches: 10, seatsPerBench: DEFAULT_SEATS_PER_BENCH },
    ]);
    clearPreview();
  };

  const removeRoom = (index: number) => {
    setRooms((prev) => prev.filter((_, i) => i !== index));
    clearPreview();
  };

  const handleBuild = () => {
    setPreviewError(null);
    if (!selectedExam) {
      setPreviewError(isBn ? 'পরীক্ষা বাছুন।' : 'Select an exam.');
      return;
    }
    if (examStudents.length === 0) {
      setPreviewError(
        isBn ? 'এই পরীক্ষায় কোনো ছাত্র নেই।' : 'No students in this exam.',
      );
      return;
    }
    if (rooms.length === 0) {
      setPreviewError(isBn ? 'রুম যোগ করুন।' : 'Add a room first.');
      return;
    }
    try {
      const result = generateSeatPlan({
        students: buildSeatPlanInputs(examStudents, classes),
        rooms,
        classOrder,
      });
      setPreview(result);
      setEditSelection(null);
      setPrevPreview(null);
      setDroppedStudentIds([]);
    } catch (err) {
      setPreview(null);
      setPreviewError(err instanceof Error ? err.message : String(err));
    }
  };

  // --- S5: হাতে বদল (move / swap / seat / unseat) ---
  const editInputs = (): SeatPlanStudentInput[] =>
    buildSeatPlanInputs(examStudents, classes);

  const applyEdit = (next: SeatPlanResult) => {
    setPrevPreview(preview);
    setPreview(next);
    setEditSelection(null);
    setPreviewError(null);
  };

  /** বসা আসনে চাপ — প্রথম চাপে বাছা হয়, দ্বিতীয় চাপে অদলবদল হয়। */
  const handleSeatClick = (seat: {
    roomNo: string;
    benchNo: number;
    seatNo: number;
    studentId: string;
  }) => {
    if (!preview) return;
    try {
      if (!editSelection) {
        setEditSelection({
          kind: 'seated',
          studentId: seat.studentId,
          roomNo: seat.roomNo,
          benchNo: seat.benchNo,
          seatNo: seat.seatNo,
        });
        return;
      }
      const inputs = editInputs();
      if (editSelection.kind === 'seated') {
        if (editSelection.studentId === seat.studentId) {
          setEditSelection(null);
          return;
        }
        applyEdit(
          swapSeatAssignments({
            result: preview,
            students: inputs,
            rooms,
            studentIdA: editSelection.studentId,
            studentIdB: seat.studentId,
            classOrder,
          }),
        );
      } else {
        // "জায়গা হয়নি" ছাত্র বসা আসনে চাপ দিলে — ওই আসনের ছাত্র জায়গা ছাড়ে।
        const withoutOccupant = removeStudentFromSeat({
          result: preview,
          students: inputs,
          rooms,
          studentId: seat.studentId,
          classOrder,
        });
        applyEdit(
          seatUnseatedStudent({
            result: withoutOccupant,
            students: inputs,
            rooms,
            studentId: editSelection.studentId,
            target: { roomNo: seat.roomNo, benchNo: seat.benchNo, seatNo: seat.seatNo },
            classOrder,
          }),
        );
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    }
  };

  /** খালি আসনে চাপ — বাছা ছাত্র সেখানে বসে (move / seat)। */
  const handleEmptySeatClick = (target: { roomNo: string; benchNo: number; seatNo: number }) => {
    if (!preview || !editSelection) return;
    try {
      const inputs = editInputs();
      const next =
        editSelection.kind === 'seated'
          ? moveSeatAssignment({
              result: preview,
              students: inputs,
              rooms,
              studentId: editSelection.studentId,
              target,
              classOrder,
            })
          : seatUnseatedStudent({
              result: preview,
              students: inputs,
              rooms,
              studentId: editSelection.studentId,
              target,
              classOrder,
            });
      applyEdit(next);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    }
  };

  /** "জায়গা হয়নি" ছাত্রে চাপ — বাছা হয়, তারপর খালি/বসা আসনে চাপ দিলে বসে। */
  const handleUnseatedClick = (studentId: string) => {
    if (!preview) return;
    if (editSelection?.kind === 'unseated' && editSelection.studentId === studentId) {
      setEditSelection(null);
      return;
    }
    setEditSelection({ kind: 'unseated', studentId });
  };

  /** বাছা বসা ছাত্রকে আসন থেকে সরাও — "জায়গা হয়নি" তালিকায় ফেরে। */
  const handleUnseatSelected = () => {
    if (!preview || editSelection?.kind !== 'seated') return;
    try {
      applyEdit(
        removeStudentFromSeat({
          result: preview,
          students: editInputs(),
          rooms,
          studentId: editSelection.studentId,
          classOrder,
        }),
      );
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    }
  };

  /** শেষ বদলটা ফেরাও (এক ধাপ undo)। */
  const handleUndoEdit = () => {
    if (!prevPreview) return;
    setPreview(prevPreview);
    setPrevPreview(null);
    setEditSelection(null);
  };

  /** সেভ করা প্ল্যানে ফেরাও — অসংরক্ষিত বদল মুছে যায়। */
  const handleRevertToSaved = () => {
    if (!savedRecord) return;
    applyRecordToView(savedRecord, false);
    setEditSelection(null);
    setPrevPreview(null);
  };

  // --- S5: সেভ — local apply সাথে সাথে, cloud confirm background-এ ---
  const handleSave = async () => {
    if (!preview || !selectedExam) return;
    const record = buildSeatPlanRecord({
      exam: selectedExam,
      rooms,
      result: preview,
      classIds: [...checkedClassIds],
      updatedBy: authUser?.email || currentUser?.email || '',
      createdAt: savedRecord?.createdAt,
    });
    // Local apply সাথে সাথে — বোতাম আটকে থাকে না, প্ল্যান এখনই "সেভ করা" দেখায়।
    setSavedRecord(record);
    setSaveStatus('saving');
    setSaveError(null);
    writeSeatPlanCache(record);
    queueSeatPlanSave(record); // intent FIRST — ট্যাব বন্ধ হলেও বদল হারাবে না।
    const res = await confirmSeatPlanSave(record);
    if (loadedExamIdRef.current !== selectedExam.id) return;
    if (res.success) {
      removeQueuedSeatPlanRecord(record.id);
      setSaveStatus('confirmed');
      setLastSavedAt(record.updatedAt);
    } else {
      setSaveStatus('failed');
      setSaveError(res.rawMessage || res.message || null);
    }
  };

  /** Queue-তে থাকা সেভ আবার চেষ্টা করো (amber badge-এর বোতাম)। */
  const handleRetrySave = async () => {
    if (!selectedExam) return;
    setSaveStatus('saving');
    setSaveError(null);
    const { failed } = await retryQueuedSeatPlanSaves();
    if (loadedExamIdRef.current !== selectedExam.id) return;
    if (!queuedSeatPlanRecord(selectedExam.id)) {
      setSaveStatus('confirmed');
      if (savedRecord) setLastSavedAt(savedRecord.updatedAt);
    } else {
      setSaveStatus('failed');
      const f = failed.find((x) => x.id === selectedExam.id);
      setSaveError(f?.message || null);
    }
  };

  const examName = (e: Exam) => (isBn ? e.nameBn || e.name : e.name);
  const displayName = (s: Student) => (isBn ? s.nameBn || s.name : s.name);
  const displayRoll = (s: Student) => getStudentRoll(s) || '—';
  const displayClass = (s: Student) =>
    classLabelById.get(resolveStudentClassId(s, classes)) || s.classLevel || '—';
  const fmt = (n: number) => formatNumber(n, isBn ? 'bn' : 'en');

  const matchesSearch = (s: Student) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const asciiQ = toAsciiDigits(q);
    return (
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.nameBn || '').includes(search.trim()) ||
      String(s.studentId || '').toLowerCase().includes(q) ||
      toAsciiDigits(getStudentRoll(s)).includes(asciiQ) ||
      String(s.classLevel || '').toLowerCase().includes(q)
    );
  };

  const seatsShort = totalSeats < examStudents.length;

  return (
    <div className="space-y-4">
      {/* সেটআপ — প্রিন্টে আসবে না, শুধু মাস্টার কপি ছাপা হবে */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-4 print:hidden">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Armchair size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isBn ? 'সিট প্ল্যান' : 'Seat Plan'}
            </h3>
            <p className="text-xs text-slate-500 font-medium">
              {isBn
                ? 'পরীক্ষার ছাত্রদের আসন অটোমেটিক বসানো হবে — ক্লাস মিশিয়ে, রোল ক্রমে। প্রিভিউতে আসন বদলানো যায়, সেভ করলে সব ডিভাইসে দেখা যাবে।'
                : 'Seats are assigned automatically — mixed classes, roll order. Edit seats in the preview and save to share it on all devices.'}
            </p>
          </div>
        </div>

        {/* পরীক্ষা বাছা */}
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">
            {isBn ? 'পরীক্ষা নির্বাচন:' : 'Select Exam:'}
          </label>
          <select
            className="w-full sm:w-auto border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold min-w-[240px] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
            value={effectiveExamId}
            onChange={(e) => {
              setExamId(e.target.value);
              clearPreview();
            }}
          >
            {openExams.length === 0 && (
              <option value="">{isBn ? 'কোনো পরীক্ষা নেই' : 'No exams'}</option>
            )}
            {openExams.map((e) => (
              <option key={e.id} value={e.id}>
                {examName(e)}
              </option>
            ))}
          </select>
          {selectedExam && (
            <p className="text-[11px] text-slate-500 font-semibold mt-1.5">
              {isBn
                ? `${checkedClassIds.size} টি শ্রেণি · ${fmt(examStudents.length)} জন ছাত্র`
                : `${checkedClassIds.size} classes · ${fmt(examStudents.length)} students`}
            </p>
          )}
        </div>

        {/* শ্রেণি চেকলিস্ট */}
        {selectedExam && availableClasses.length > 0 && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="text-[11px] font-bold text-slate-500">
                {isBn ? 'শ্রেণি বাছুন (টিক উঠালে ওই শ্রেণি বাদ যাবে):' : 'Select classes (untick to exclude):'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => { setCheckedClassIds(new Set(availableClasses.map((c) => c.id))); clearPreview(); }}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition-all cursor-pointer"
                >
                  {isBn ? 'সব শ্রেণি টিক দিন' : 'Tick all classes'}
                </button>
                <button
                  type="button"
                  onClick={() => { setCheckedClassIds(new Set()); clearPreview(); }}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition-all cursor-pointer"
                >
                  {isBn ? 'সব টিক উঠান' : 'Untick all'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableClasses.map((c) => {
                const checked = checkedClassIds.has(c.id);
                const count = classCounts.get(c.id) ?? 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleClass(c.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                      checked
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center text-[10px] ${
                        checked ? 'bg-white text-teal-700' : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {checked ? '✓' : ''}
                    </span>
                    <span>{isBn ? c.nameBn || c.name : c.name}</span>
                    <span className={checked ? 'text-teal-100' : 'text-slate-400'}>
                      {fmt(count)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {selectedExam && examClasses.length === 0 && availableClasses.length > 0 && (
          <div className="p-3 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold">
            {isBn
              ? 'এই পরীক্ষায় শ্রেণি বসানো নেই — তাই সব শ্রেণি টিক দেওয়া আছে, সব active ছাত্র বসবে। দরকার হলে টিক উঠিয়ে দিন।'
              : 'No classes assigned to this exam — all classes are ticked, so all active students will be seated. Untick any you do not need.'}
          </div>
        )}

        {/* রুম কনফিগ */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="text-[11px] font-bold text-slate-500">
              {isBn ? 'রুম (পরীক্ষার হল):' : 'Rooms (exam halls):'}
            </div>
            <button
              type="button"
              onClick={addRoom}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>{isBn ? 'রুম যোগ করুন' : 'Add Room'}</span>
            </button>
          </div>
          {rooms.length === 0 && (
            <p className="text-xs text-slate-500 font-medium">
              {isBn ? 'এখনো কোনো রুম যোগ করা হয়নি।' : 'No rooms added yet.'}
            </p>
          )}
          <div className="space-y-2">
            {rooms.map((room, i) => (
              <div
                key={i}
                className="flex flex-wrap items-end gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200"
              >
                <div className="flex-1 min-w-[110px]">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    {isBn ? 'রুম নম্বর' : 'Room No.'}
                  </label>
                  <input
                    type="text"
                    value={room.roomNo}
                    placeholder={isBn ? 'যেমন ১০১' : 'e.g. 101'}
                    onChange={(e) => updateRoom(i, { roomNo: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>
                <div className="w-[104px]">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    {isBn ? 'বেঞ্চ সংখ্যা' : 'Benches'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={room.benches}
                    onChange={(e) =>
                      updateRoom(i, { benches: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>
                <div className="w-[104px]">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    {isBn ? 'প্রতি বেঞ্চে আসন' : 'Seats / Bench'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={room.seatsPerBench ?? DEFAULT_SEATS_PER_BENCH}
                    onChange={(e) =>
                      updateRoom(i, {
                        seatsPerBench: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeRoom(i)}
                  title={isBn ? 'রুম মুছুন' : 'Remove room'}
                  className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-all cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* live আসন-হিসাব */}
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex flex-wrap items-center gap-x-4 gap-y-1 ${
            seatsShort
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {seatsShort ? (
            <AlertTriangle size={16} className="shrink-0" />
          ) : (
            <CheckCircle2 size={16} className="shrink-0" />
          )}
          <span>
            {isBn ? 'মোট আসন' : 'Total seats'}: {fmt(totalSeats)}
          </span>
          <span>
            {isBn ? 'মোট ছাত্র' : 'Total students'}: {fmt(examStudents.length)}
          </span>
          {seatsShort && examStudents.length > 0 && (
            <span>
              {isBn
                ? `${fmt(examStudents.length - totalSeats)} জনের জায়গা হবে না — রুম/বেঞ্চ বাড়ান।`
                : `${fmt(examStudents.length - totalSeats)} will not get seats — add rooms/benches.`}
            </span>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={handleBuild}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all flex items-center gap-2 cursor-pointer"
          >
            <Armchair size={15} />
            <span>{isBn ? 'অটো সিট প্ল্যান বানাও' : 'Generate Seat Plan'}</span>
          </button>
        </div>

        {previewError && (
          <div className="p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>{previewError}</span>
          </div>
        )}

        {savedRecord && !preview && (
          <div className="p-3 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold">
            {isBn
              ? 'এই পরীক্ষার সেভ করা প্ল্যান আছে — [অটো সিট প্ল্যান বানাও] চাপলে সেটা দেখা যাবে।'
              : 'This exam has a saved plan — generate to view it.'}
          </div>
        )}
      </div>

      {/* প্রিভিউ */}
      {preview && (
        <div className="space-y-4 print:hidden">
          {/* সেভ (Job S5) — প্রিন্টে আসবে না */}
          <div className="bg-white p-4 rounded-3xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {isBn ? 'সেভ করা প্ল্যান' : 'Saved Plan'}
                </h3>
                {savedRecord ? (
                  saveStatus === 'failed' ? (
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5">
                      {isBn ? 'cloud-এ যায়নি — শুধু এই ডিভাইসে' : 'Not in cloud — this device only'}
                    </span>
                  ) : saveStatus === 'saving' ? (
                    <span className="text-[10px] font-bold text-sky-800 bg-sky-100 border border-sky-300 rounded-full px-2 py-0.5">
                      {isBn ? 'সেভ হচ্ছে…' : 'Saving…'}
                    </span>
                  ) : saveStatus === 'confirmed' ? (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-full px-2 py-0.5">
                      {isBn ? 'cloud-এ সেভ হয়েছে' : 'Saved in cloud'}
                    </span>
                  ) : dirty ? (
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5">
                      {isBn ? 'অসংরক্ষিত বদল আছে' : 'Unsaved changes'}
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-full px-2 py-0.5">
                      {isBn ? 'সব বদল সেভ করা হয়েছে' : 'All changes saved'}
                    </span>
                  )
                ) : (
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-full px-2 py-0.5">
                    {isBn ? 'এখনো সেভ করা হয়নি' : 'Not saved yet'}
                  </span>
                )}
                {savedFromCache && savedRecord && (
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 rounded-full px-2 py-0.5">
                    {isBn ? 'সংরক্ষিত তথ্য' : 'Saved copy'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1">
                {savedRecord && lastSavedAt
                  ? isBn
                    ? `শেষ সেভ: ${new Date(lastSavedAt).toLocaleString('bn-BD')}${savedRecord.updatedBy ? ` · ${savedRecord.updatedBy}` : ''}`
                    : `Last saved: ${new Date(lastSavedAt).toLocaleString('en-GB')}${savedRecord.updatedBy ? ` · ${savedRecord.updatedBy}` : ''}`
                  : isBn
                    ? 'সেভ করলে এই পরীক্ষার প্ল্যান সব ডিভাইসে দেখা যাবে।'
                    : 'Save to share this exam plan on all devices.'}
              </p>
              {saveStatus === 'failed' && saveError && (
                <p className="text-[11px] text-amber-800 font-semibold mt-1">{saveError}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {prevPreview && (
                <button
                  type="button"
                  onClick={handleUndoEdit}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={15} />
                  <span>{isBn ? 'পূর্বাবস্থায় ফেরান' : 'Undo'}</span>
                </button>
              )}
              {dirty && savedRecord && (
                <button
                  type="button"
                  onClick={handleRevertToSaved}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={15} />
                  <span>{isBn ? 'সেভ করা প্ল্যানে ফেরান' : 'Revert to saved'}</span>
                </button>
              )}
              {saveStatus === 'failed' && (
                <button
                  type="button"
                  onClick={handleRetrySave}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white transition-all flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw size={15} />
                  <span>{isBn ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={!dirty && saveStatus === 'confirmed'}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save size={15} />
                <span>{isBn ? 'সিট প্ল্যান সেভ করুন' : 'Save Seat Plan'}</span>
              </button>
            </div>
          </div>

          {/* মোট হিসাব */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: isBn ? 'মোট ছাত্র' : 'Students', value: preview.totals.students, tone: 'text-slate-900' },
              { label: isBn ? 'আসন পেয়েছে' : 'Seated', value: preview.totals.seated, tone: 'text-emerald-600' },
              { label: isBn ? 'জায়গা হয়নি' : 'Unseated', value: preview.totals.unseated, tone: 'text-rose-600' },
              { label: isBn ? 'রুম' : 'Rooms', value: preview.totals.rooms, tone: 'text-slate-900' },
              { label: isBn ? 'বেঞ্চ' : 'Benches', value: preview.totals.benches, tone: 'text-slate-900' },
              { label: isBn ? 'আসন' : 'Seats', value: preview.totals.seats, tone: 'text-slate-900' },
            ].map((tile) => (
              <div
                key={tile.label}
                className="bg-white p-3 rounded-2xl border border-slate-200"
              >
                <div className="text-[11px] text-slate-500 font-semibold">{tile.label}</div>
                <div className={`text-xl font-black mt-0.5 ${tile.tone}`}>{fmt(tile.value)}</div>
              </div>
            ))}
          </div>

          {/* খোঁজা */}
          <div className="bg-white p-3 rounded-2xl border border-slate-200 flex items-center gap-2">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isBn ? 'নাম / রোল / ID দিয়ে খুঁজুন' : 'Search by name / roll / ID'}
              className="w-full text-xs font-semibold text-slate-800 focus:outline-none placeholder:text-slate-400"
            />
          </div>

          {/* হাতে বদল (Job S5) — আসনে চাপ দিয়ে বাছুন, গন্তব্য আসনে চাপ দিয়ে সরান */}
          <div className="bg-white p-3 rounded-2xl border border-slate-200 text-xs font-semibold text-slate-600">
            {editSelection ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isBn
                    ? `${selectedStudent ? displayName(selectedStudent) : ''}-কে সরানো হচ্ছে — গন্তব্য আসনে চাপ দিন। খালি আসনে বসবে, বসা আসনে চাপ দিলে অদলবদল হবে।`
                    : `Moving ${selectedStudent ? displayName(selectedStudent) : ''} — tap a destination seat. An empty seat moves, an occupied seat swaps.`}
                </span>
                <span className="flex flex-wrap gap-2">
                  {editSelection.kind === 'seated' && (
                    <button
                      type="button"
                      onClick={handleUnseatSelected}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                    >
                      {isBn ? 'আসন থেকে সরান' : 'Remove from seat'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditSelection(null)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                </span>
              </div>
            ) : (
              <span>
                {isBn
                  ? 'আসন বদলাতে ছাত্রের আসনে চাপ দিন, তারপর গন্তব্য আসনে চাপ দিন। "জায়গা হয়নি" ছাত্রকেও খালি আসনে বসানো যাবে।'
                  : 'To move a seat, tap a student seat, then tap the destination seat. Unseated students can be seated too.'}
              </span>
            )}
          </div>

          {sameClassBenches > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                {isBn
                  ? `${fmt(sameClassBenches)}টি বেঞ্চে একই শ্রেণির দুজন বসেছে — নকল রোধের নিয়ম ভাঙছে।`
                  : `${fmt(sameClassBenches)} benches have two students of the same class.`}
              </span>
            </div>
          )}

          {droppedStudentIds.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                {isBn
                  ? `${fmt(droppedStudentIds.length)} জন ছাত্র আর এই পরীক্ষায় নেই — তাদের আসন বাদ দেওয়া হয়েছে।`
                  : `${fmt(droppedStudentIds.length)} students are no longer in this exam — their seats were removed.`}
              </span>
            </div>
          )}

          {/* রুমভিত্তিক তালিকা */}
          {preview.rooms.map((room) => {
            const visibleBenches = room.benches
              .map((bench) => ({
                ...bench,
                allSeats: bench.seats,
                seats: bench.seats.filter((seat) => {
                  const st = studentById.get(seat.studentId);
                  return st ? matchesSearch(st) : false;
                }),
              }))
              .filter((bench) => bench.seats.length > 0);
            if (search.trim() && visibleBenches.length === 0) return null;
            // খালি বেঞ্চ (একজনও বসেনি) — শুধু বদলের সময় গন্তব্য হিসেবে।
            const roomCfg = rooms.find((r) => r.roomNo === room.roomNo);
            const emptyBenchNos = editSelection
              ? Array.from({ length: roomCfg?.benches ?? 0 }, (_, i) => i + 1).filter(
                  (n) => !room.benches.some((b) => b.benchNo === n),
                )
              : [];
            return (
              <div key={room.roomNo} className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Users size={16} className="text-teal-600" />
                    <span>
                      {isBn ? 'রুম' : 'Room'} {room.roomNo}
                    </span>
                  </h4>
                  <span className="text-xs font-bold text-slate-500">
                    {fmt(room.seatedCount)} {isBn ? 'জন' : 'students'}
                  </span>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleBenches.map((bench) => {
                    const seatsPerBench =
                      roomCfg?.seatsPerBench ?? DEFAULT_SEATS_PER_BENCH;
                    const occupiedSeatNos = new Set(bench.allSeats.map((s) => s.seatNo));
                    const emptySeatNos = editSelection
                      ? Array.from({ length: seatsPerBench }, (_, i) => i + 1).filter(
                          (n) => !occupiedSeatNos.has(n),
                        )
                      : [];
                    return (
                    <div
                      key={bench.benchNo}
                      className="bg-slate-50 rounded-2xl border border-slate-200 p-3"
                    >
                      <div className="text-[11px] font-bold text-slate-500 mb-2">
                        {isBn ? 'বেঞ্চ' : 'Bench'} {fmt(bench.benchNo)}
                      </div>
                      <div className="space-y-1.5">
                        {bench.seats.map((seat) => {
                          const st = studentById.get(seat.studentId);
                          if (!st) return null;
                          const isSelected = editSelection?.studentId === seat.studentId;
                          return (
                            <button
                              key={seat.seatNo}
                              type="button"
                              onClick={() =>
                                handleSeatClick({
                                  roomNo: room.roomNo,
                                  benchNo: bench.benchNo,
                                  seatNo: seat.seatNo,
                                  studentId: seat.studentId,
                                })
                              }
                              className={`w-full text-left flex items-center justify-between gap-2 bg-white rounded-xl border px-2.5 py-2 cursor-pointer transition-all ${
                                isSelected
                                  ? 'border-teal-600 ring-2 ring-teal-600'
                                  : 'border-slate-200 hover:border-teal-300'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {displayName(st)}
                                </div>
                                <div className="text-[10px] text-slate-500 font-semibold">
                                  {isBn ? 'রোল' : 'Roll'} {displayRoll(st)} · {displayClass(st)}
                                </div>
                              </div>
                              <span className="text-[10px] font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded-full px-2 py-0.5 shrink-0">
                                {isBn ? 'সিট' : 'Seat'} {fmt(seat.seatNo)}
                              </span>
                            </button>
                          );
                        })}
                        {emptySeatNos.map((seatNo) => (
                          <button
                            key={`empty-${seatNo}`}
                            type="button"
                            onClick={() =>
                              handleEmptySeatClick({
                                roomNo: room.roomNo,
                                benchNo: bench.benchNo,
                                seatNo,
                              })
                            }
                            className="w-full flex items-center justify-between gap-2 bg-white rounded-xl border border-dashed border-teal-400 px-2.5 py-2 cursor-pointer hover:bg-teal-50 transition-all"
                          >
                            <span className="text-xs font-bold text-teal-700">
                              {isBn ? 'খালি' : 'Empty'} · {isBn ? 'সিট' : 'Seat'} {fmt(seatNo)}
                            </span>
                            <span className="text-[10px] font-bold text-teal-600">
                              {isBn ? 'বসান' : 'Seat here'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                    );
                  })}
                </div>
                {emptyBenchNos.length > 0 && (
                  <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">
                      {isBn ? 'খালি বেঞ্চ (১ নম্বর সিটে বসবে):' : 'Empty benches (seat 1):'}
                    </span>
                    {emptyBenchNos.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          handleEmptySeatClick({ roomNo: room.roomNo, benchNo: n, seatNo: 1 })
                        }
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white border border-dashed border-teal-400 text-teal-700 hover:bg-teal-50 cursor-pointer"
                      >
                        {isBn ? 'বেঞ্চ' : 'Bench'} {fmt(n)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* জায়গা হয়নি */}
          {preview.unseated.length > 0 && (
            <div className="bg-amber-50 rounded-3xl border border-amber-200 overflow-hidden">
              <div className="p-4 border-b border-amber-200/70 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-amber-900 flex items-center gap-2">
                  <AlertTriangle size={16} />
                  <span>{isBn ? 'জায়গা হয়নি' : 'No seats left'}</span>
                </h4>
                <span className="text-xs font-bold text-amber-800">
                  {fmt(preview.unseated.length)} {isBn ? 'জন' : 'students'}
                </span>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {preview.unseated
                  .filter((u) => {
                    // নামে খুঁজতে Student লাগে — input-এ (S2) নাম নেই বলে
                    // সরাসরি filter করলে নামে মিলত না।
                    const st = studentById.get(u.studentId);
                    return st ? matchesSearch(st) : false;
                  })
                  .map((u) => {
                    const st = studentById.get(u.studentId);
                    if (!st) return null;
                    const isSelected =
                      editSelection?.kind === 'unseated' && editSelection.studentId === u.studentId;
                    return (
                      <button
                        key={u.studentId}
                        type="button"
                        onClick={() => handleUnseatedClick(u.studentId)}
                        className={`w-full text-left bg-white rounded-xl border px-3 py-2 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-teal-600 ring-2 ring-teal-600'
                            : 'border-amber-200 hover:border-teal-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {displayName(st)}
                        </div>
                        <div className="text-[10px] text-slate-500 font-semibold">
                          {isBn ? 'রোল' : 'Roll'} {displayRoll(st)} · {displayClass(st)}
                        </div>
                      </button>
                    );
                  })}
              </div>
              <p className="px-4 pb-4 text-[11px] text-amber-800 font-semibold">
                {isBn
                  ? 'রুম/বেঞ্চ বাড়িয়ে আবার বানালে এরা আসন পাবে।'
                  : 'Add rooms/benches and generate again to seat them.'}
              </p>
            </div>
          )}
          {preview.unseated.length === 0 && (
            <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 size={15} />
              <span>
                {isBn ? 'সব ছাত্র আসন পেয়েছে।' : 'Every student has a seat.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* মাস্টার কপি — প্রিন্ট প্রিভিউ (Job S3, plan §২.৩)। প্রিন্টের লক্ষ্য 'master' হলে শুধু এটাই ছাপা হবে (printTarget, Job S4)। */}
      {preview && selectedExam && (
        <div className="space-y-4">
          <div className="print:hidden bg-white p-4 rounded-3xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isBn ? 'মাস্টার কপি — প্রিন্ট প্রিভিউ' : 'Master Copy — Print Preview'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {isBn
                  ? 'প্রিন্ট করলে শুধু মাস্টার কপিটাই ছাপা হবে — সেটআপ ও প্রিভিউ ছাপায় আসবে না।'
                  : 'Printing prints only the master copy — setup and preview are excluded.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPrintTarget('master');
                setTimeout(() => window.print(), 100);
              }}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all flex items-center gap-2 cursor-pointer"
            >
              <Printer size={15} />
              <span>{isBn ? 'মাস্টার কপি প্রিন্ট' : 'Print Master Copy'}</span>
            </button>
          </div>
          <div className={printTarget === 'bench' ? 'print:hidden' : ''}>
            <SeatPlanMasterPrint
              exam={selectedExam}
              preview={preview}
              rooms={rooms}
              studentById={studentById}
              classLabelById={classLabelById}
              displayName={displayName}
              isBn={isBn}
              schoolName={isBn ? schoolProfile.nameBn || schoolProfile.name : schoolProfile.name}
              schoolAddress={isBn ? schoolProfile.addressBn || schoolProfile.address : schoolProfile.address}
            />
          </div>
        </div>
      )}

      {/* বেঞ্চ কার্ড — প্রিন্ট (Job S4, plan §২.৪)। প্রিন্টের লক্ষ্য 'bench' হলে শুধু এটাই ছাপা হবে। */}
      {preview && selectedExam && preview.totals.seated > 0 && (
        <div className="space-y-4">
          <div className="print:hidden bg-white p-4 rounded-3xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isBn ? 'বেঞ্চ কার্ড — প্রিন্ট প্রিভিউ' : 'Bench Cards — Print Preview'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {isBn
                  ? `প্রিন্ট করলে শুধু বেঞ্চ কার্ডই ছাপা হবে — ${fmt(preview.totals.seated)}টি কার্ড, এক পাতায় ৮টি। সেটআপ, প্রিভিউ ও মাস্টার কপি ছাপায় আসবে না।`
                  : `Printing prints only the bench cards — ${fmt(preview.totals.seated)} cards, 8 per page. Setup, preview and master copy are excluded.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPrintTarget('bench');
                setTimeout(() => window.print(), 100);
              }}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white transition-all flex items-center gap-2 cursor-pointer"
            >
              <Printer size={15} />
              <span>{isBn ? 'বেঞ্চ কার্ড প্রিন্ট' : 'Print Bench Cards'}</span>
            </button>
          </div>
          <div className={printTarget === 'master' ? 'print:hidden' : ''}>
            <SeatPlanBenchCards
              exam={selectedExam}
              preview={preview}
              studentById={studentById}
              classLabelById={classLabelById}
              sectionLabelById={sectionLabelById}
              displayName={displayName}
              isBn={isBn}
              schoolName={isBn ? schoolProfile.nameBn || schoolProfile.name : schoolProfile.name}
            />
          </div>
        </div>
      )}
    </div>
  );
};
