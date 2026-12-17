/**
 * শিক্ষক মূল্যায়ন পেজ (চুক্তিপত্র ২০২৭) — মোবাইল ও ডেস্কটপ দুটোতেই
 * একই পেজ। অধ্যক্ষ/অ্যাডমিন সব শিক্ষকের তালিকা + ফর্ম দেখেন;
 * শিক্ষক শুধু নিজেরটা (ownTeacherId) দেখেন, সম্পাদনা নয়।
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { toBengali } from '../services/utils';
import {
  DEFAULT_ADMISSION_TARGET,
  EVALUATION_PARTS,
  admissionCountForTeacher,
  admissionScoreFromCount,
  capScore,
  contractRenewalsDue,
  leaveUsedDays,
  defaultIncrementPercent,
  evaluationBand,
  evaluationRecordId,
  evaluationTotal,
  mergeEvaluationRecords,
  newSalaryAfterIncrement,
  queuedTeacherEvaluationRecords,
  regularityFromAttendance,
  retryQueuedTeacherEvaluationSaves,
  saveTeacherEvaluation,
  subscribeTeacherEvaluations,
  type TeacherEvaluationRecord,
} from '../services/teacherEvaluation';

const cardCls = 'rounded-3xl bg-white dark:bg-[#161d1a] text-[#14201d] dark:text-[#e8ece9] border border-[#e7e2d9] dark:border-white/10 p-5 space-y-4';
const inputCls = 'w-full min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-semibold text-[#14201d] dark:text-[#e8ece9] focus:outline-none';
const labelCls = 'text-[11px] font-black uppercase tracking-[0.08em] text-[#7a847e] dark:text-slate-400 block mb-1.5';
const bn = (n: number | string) => toBengali(n);

export function useTeacherEvaluations(): TeacherEvaluationRecord[] {
  const [records, setRecords] = useState<TeacherEvaluationRecord[]>(() => mergeEvaluationRecords([]));
  useEffect(() => subscribeTeacherEvaluations(setRecords), []);
  return records;
}

interface Props {
  /** শিক্ষকের নিজের দেখা: শুধু এই শিক্ষক, read-only। */
  ownTeacherId?: string;
}

export const TeacherEvaluationPage: React.FC<Props> = ({ ownTeacherId }) => {
  const { teachers = [], students = [], staffLeaves = [], dailyStaffAttendance = [], subjects = [], marks = [], exams = [], authUser, currentUser } = useApp() as any;
  const records = useTeacherEvaluations();
  const currentYear = String(new Date().getFullYear());
  const [year, setYear] = useState(currentYear);
  const [selectedId, setSelectedId] = useState<string | null>(ownTeacherId ?? null);
  const [draft, setDraft] = useState<Partial<TeacherEvaluationRecord>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [queuedIds, setQueuedIds] = useState<string[]>(() => queuedTeacherEvaluationRecords().map((r) => r.id));

  const visibleTeachers = useMemo(
    () => (teachers as any[]).filter((t) => t && (!ownTeacherId || t.id === ownTeacherId)),
    [teachers, ownTeacherId],
  );
  const recordFor = (teacherId: string) =>
    records.find((r) => r.id === evaluationRecordId(year, teacherId));
  const regularityFor = (teacherId: string) =>
    regularityFromAttendance(dailyStaffAttendance, teacherId, year);
  const admissionAutoFor = (teacherId: string, rec?: Partial<TeacherEvaluationRecord>) =>
    admissionScoreFromCount(admissionCountForTeacher(students, teacherId, year), rec?.admissionTarget);

  const selected = visibleTeachers.find((t) => t.id === selectedId) || null;
  const saved = selected ? recordFor(selected.id) : undefined;
  useEffect(() => { setDraft(saved ? { ...saved } : {}); setNotice(null); }, [selectedId, year]); // eslint-disable-line

  // পাঠদানের প্রমাণ: নিজের বিষয়ে গড় নম্বর, সর্বশেষ ও আগের পরীক্ষা।
  const teachingEvidence = useMemo(() => {
    if (!selected) return null;
    const assigned: string[] = selected.assignedSubjects || [];
    if (!assigned.length) return null;
    const subjectIds = new Set(
      (subjects as any[])
        .filter((s) => assigned.includes(s.id) || assigned.includes(s.name) || assigned.includes(s.nameBn))
        .map((s) => s.id),
    );
    if (!subjectIds.size) return null;
    const byExam = new Map<string, { sum: number; count: number }>();
    for (const m of marks as any[]) {
      if (!subjectIds.has(m.subjectId) || m.isAbsent) continue;
      const full = m.fullMarks || m.total || 0;
      if (!full) continue;
      const row = byExam.get(m.examId) || { sum: 0, count: 0 };
      row.sum += (m.obtained / full) * 100;
      row.count += 1;
      byExam.set(m.examId, row);
    }
    const ordered = (exams as any[])
      .filter((e) => byExam.has(e.id))
      .map((e) => ({ name: e.nameBn || e.name, avg: Math.round(byExam.get(e.id)!.sum / byExam.get(e.id)!.count) }));
    if (!ordered.length) return null;
    const latest = ordered[ordered.length - 1];
    const previous = ordered.length > 1 ? ordered[ordered.length - 2] : null;
    return { latest, previous, diff: previous ? latest.avg - previous.avg : null };
  }, [selected, subjects, marks, exams]);

  const reg = selected ? regularityFor(selected.id) : null;
  const admCount = selected ? admissionCountForTeacher(students, selected.id, year) : 0;
  const admTarget = draft.admissionTarget && draft.admissionTarget > 0 ? draft.admissionTarget : DEFAULT_ADMISSION_TARGET;
  const admAuto = admissionScoreFromCount(admCount, admTarget);
  const leaveUsed = selected ? leaveUsedDays(staffLeaves, selected.id, year) : 0;
  const renewal = selected
    ? contractRenewalsDue([{ teacherId: selected.id, contractEnd: draft.contractEnd }], new Date().toISOString().slice(0, 10), 36500)[0]
    : undefined;
  const subjectNames = selected
    ? (selected.assignedSubjects || []).map((a: string) =>
        (subjects as any[]).find((x) => x.id === a)?.nameBn
        || (subjects as any[]).find((x) => x.id === a)?.name || a)
    : [];
  const totalInfo = evaluationTotal(draft, reg?.score ?? null, admAuto);
  const band = totalInfo.complete ? evaluationBand(totalInfo.total) : null;
  const incrementPercent = draft.incrementPercent ?? (band ? defaultIncrementPercent(totalInfo.total) : 10);
  const newSalary = newSalaryAfterIncrement(draft.currentSalary || 0, incrementPercent);
  const readOnly = !!ownTeacherId;

  const numField = (key: keyof TeacherEvaluationRecord, max?: number) => ({
    value: (draft[key] as number | undefined) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value === '' ? undefined : Number(e.target.value);
      setDraft((d) => ({ ...d, [key]: max ? capScore(v, max) : v }));
    },
  });

  const handleSave = async () => {
    if (!selected || readOnly) return;
    setSaving(true);
    const record: TeacherEvaluationRecord = {
      ...draft,
      id: evaluationRecordId(year, selected.id),
      academicYear: year,
      teacherId: selected.id,
      admissionScore: capScore(draft.admissionScore, 20),
      disciplineScore: capScore(draft.disciplineScore, 20),
      teachingScore: capScore(draft.teachingScore, 25),
      popularityScore: capScore(draft.popularityScore, 15),
      incrementPercent,
      updatedAt: new Date().toISOString(),
      updatedBy: authUser?.email || currentUser?.email || currentUser?.id || '',
    };
    const res = await saveTeacherEvaluation(record);
    setQueuedIds(queuedTeacherEvaluationRecords().map((r) => r.id));
    setSaving(false);
    setNotice(res.success
      ? { ok: true, text: 'মূল্যায়ন cloud-এ সেভ হয়েছে।' }
      : { ok: false, text: res.message || 'cloud-এ সেভ হয়নি — শুধু এই ডিভাইসে আছে।' });
  };

  const handleRetry = async () => {
    setSaving(true);
    const res = await retryQueuedTeacherEvaluationSaves();
    setQueuedIds(queuedTeacherEvaluationRecords().map((r) => r.id));
    setSaving(false);
    setNotice(res.failed.length
      ? { ok: false, text: 'এখনো cloud-এ যায়নি — আবার চেষ্টা করুন।' }
      : { ok: true, text: 'মূল্যায়ন cloud-এ সেভ হয়েছে।' });
  };

  const years = [...new Set([currentYear, '2027', year])].sort();

  return (
    <div className="space-y-4">
      <div className={cardCls}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-black">শিক্ষক মূল্যায়ন</h2>
            <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400">
              মোট ১০০ · ভর্তি ২০ · নিয়ম-শৃঙ্খলা ২০ · নিয়মিততা ২০ · পাঠদানের মান ২৫ · জনপ্রিয়তা ১৫
            </p>
          </div>
          <div className="flex gap-1.5">
            {years.map((y) => (
              <button key={y} type="button" onClick={() => setYear(y)}
                className={`min-h-[44px] px-4 rounded-full text-[13px] font-black cursor-pointer border ${year === y ? 'brand-flat text-white border-transparent' : 'bg-white dark:bg-white/5 border-[#e7e2d9] dark:border-white/10'}`}>
                {bn(y)}
              </button>
            ))}
          </div>
        </div>
        {queuedIds.length > 0 && !readOnly && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 flex items-center justify-between gap-3">
            <p className="text-[12px] font-bold text-amber-800 dark:text-amber-200">
              {bn(queuedIds.length)}টি মূল্যায়ন cloud-এ যায়নি — শুধু এই ডিভাইসে আছে।
            </p>
            <button type="button" onClick={handleRetry} disabled={saving}
              className="min-h-[44px] px-4 rounded-full bg-amber-500 text-white text-[12px] font-black cursor-pointer shrink-0">
              আবার চেষ্টা করুন
            </button>
          </div>
        )}
      </div>

      {!ownTeacherId && (
        <div className={cardCls}>
          <p className={labelCls}>শিক্ষক তালিকা · {bn(year)}</p>
          <div className="space-y-2">
            {visibleTeachers.map((t) => {
              const rec = recordFor(t.id);
              const info = evaluationTotal(rec, regularityFor(t.id).score, admissionAutoFor(t.id, rec));
              const b = info.complete ? evaluationBand(info.total) : null;
              return (
                <button key={t.id} type="button" onClick={() => setSelectedId(t.id)}
                  className={`w-full min-h-[52px] rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer ${selectedId === t.id ? 'border-[var(--color-brand)] bg-[#faf8f4] dark:bg-white/5' : 'border-[#e7e2d9] dark:border-white/10 bg-white dark:bg-white/5'}`}>
                  <span className="min-w-0">
                    <span className="block text-sm font-black truncate text-[#14201d] dark:text-[#e8ece9]">{t.nameBn || t.name}</span>
                    <span className="block text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 truncate">
                      {[t.designation, t.employeeCode].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-black tabular-nums whitespace-nowrap">
                      {rec || info.total > 0 ? `${bn(info.total)} / ${bn(100)}` : '—'}
                    </span>
                    <span className="block text-[11px] font-bold text-[#7a847e] dark:text-slate-400">
                      {b ? b.labelBn : `বাকি: ${info.pending.join(', ')}`}
                    </span>
                  </span>
                </button>
              );
            })}
            {visibleTeachers.length === 0 && (
              <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">শিক্ষকের রেকর্ড নেই।</p>
            )}
          </div>
        </div>
      )}

      {selected && reg && (
        <div className={cardCls}>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="text-sm font-black text-[#14201d] dark:text-[#e8ece9]">{selected.nameBn || selected.name}</h3>
            <p className="text-sm font-black tabular-nums whitespace-nowrap">
              মোট {bn(totalInfo.total)} / {bn(100)}{band ? ` · ${band.labelBn}` : ''}
            </p>
          </div>
          <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
            {[selected.designation, selected.employeeCode,
              subjectNames.length ? `বিষয়: ${subjectNames.join(', ')}` : '',
              draft.workHours ? `কর্মসময়: ${draft.workHours}` : '',
            ].filter(Boolean).join(' · ') || 'পদবি/বিষয় রেকর্ডে নেই'}
          </p>
          {!totalInfo.complete && (
            <p className="text-[12px] font-semibold text-[#7a847e] dark:text-slate-400">
              এখনো বাকি: {totalInfo.pending.join(', ')} — সব অংশ পূর্ণ হলে ধাপ ঠিক হবে।
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>শিক্ষার্থী ভর্তি (সর্বোচ্চ ২০) · সংখ্যা থেকে নিজে</label>
              <p className="min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black flex items-center tabular-nums">
                {bn(draft.admissionScore ?? admAuto)} / {bn(20)}
                {draft.admissionScore !== undefined && <span className="ml-2 text-[11px] font-bold text-[#7a847e] dark:text-slate-400">অধ্যক্ষের বসানো</span>}
              </p>
              <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1 tabular-nums">
                ভর্তির সংখ্যা: এই শিক্ষকের মাধ্যমে {bn(year)} সালে {bn(admCount)} জন · লক্ষ্য {bn(admTarget)} জন = {bn(20)} নম্বর।
                পুরনো শিক্ষার্থী গোনা হয় না।
              </p>
              {!readOnly && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div>
                    <label className={labelCls}>লক্ষ্য (জন)</label>
                    <input type="number" min={1} className={inputCls} placeholder={bn(DEFAULT_ADMISSION_TARGET)} {...numField('admissionTarget')} />
                  </div>
                  <div>
                    <label className={labelCls}>নম্বর বদলে দিন (খালি = নিজে)</label>
                    <input type="number" min={0} max={20} className={inputCls} placeholder={bn(admAuto)} {...numField('admissionScore', 20)} />
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className={labelCls}>নিয়ম-শৃঙ্খলা (সর্বোচ্চ ২০)</label>
              <input type="number" min={0} max={20} disabled={readOnly} className={inputCls} {...numField('disciplineScore', 20)} />
            </div>
            <div>
              <label className={labelCls}>নিয়মিততা (সর্বোচ্চ ২০) · হাজিরা থেকে নিজে</label>
              <p className="min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black flex items-center tabular-nums">
                {reg.score === null ? 'রেকর্ড নেই — হাজিরা নেওয়া হয়নি' : `${bn(reg.score)} / ${bn(20)}`}
              </p>
              {reg.total > 0 && (
                <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1 tabular-nums">
                  উপস্থিত {bn(reg.present)} · দেরি {bn(reg.late)} · অনুপস্থিত {bn(reg.absent)} · ছুটি {bn(reg.leave)} · মোট {bn(reg.total)} দিন
                </p>
              )}
            </div>
            <div>
              <label className={labelCls}>পাঠদানের মান (সর্বোচ্চ ২৫)</label>
              <input type="number" min={0} max={25} disabled={readOnly} className={inputCls} {...numField('teachingScore', 25)} />
              <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1 tabular-nums">
                {teachingEvidence
                  ? `বিষয়ে গড় নম্বর: ${teachingEvidence.latest.name} ${bn(teachingEvidence.latest.avg)}%${teachingEvidence.diff !== null ? ` · আগের পরীক্ষার তুলনায় ${teachingEvidence.diff >= 0 ? '+' : ''}${bn(teachingEvidence.diff)}` : ''}`
                  : 'বিষয়ে গড় নম্বর: রেকর্ড নেই'}
              </p>
            </div>
            <div>
              <label className={labelCls}>জনপ্রিয়তা (সর্বোচ্চ ১৫)</label>
              <input type="number" min={0} max={15} disabled={readOnly} className={inputCls} {...numField('popularityScore', 15)} />
            </div>
            <div>
              <label className={labelCls}>মন্তব্য</label>
              <input type="text" disabled={readOnly} className={inputCls}
                value={draft.comment ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>বর্তমান মাসিক বেতন (৳)</label>
              <input type="number" min={0} disabled={readOnly} className={inputCls} {...numField('currentSalary')} />
            </div>
            <div>
              <label className={labelCls}>বেতন বৃদ্ধি (%)</label>
              <input type="number" min={0} disabled={readOnly} className={inputCls}
                value={incrementPercent}
                onChange={(e) => setDraft((d) => ({ ...d, incrementPercent: e.target.value === '' ? undefined : Number(e.target.value) }))} />
              <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1">
                সাধারণত ১০% · অতি ভালোতে বেশি, দুর্বলে কম বা নাও হতে পারে
              </p>
            </div>
            <div>
              <label className={labelCls}>নতুন বেতন (৳)</label>
              <p className="min-h-[48px] px-3.5 rounded-2xl bg-[#faf8f4] dark:bg-white/5 border border-[#e7e2d9] dark:border-white/10 text-sm font-black flex items-center tabular-nums whitespace-nowrap overflow-hidden">
                {newSalary ? `৳${bn(newSalary.toLocaleString('en-IN'))}` : '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ['eidBonusPaid', 'eidBonusAmount', 'ঈদুল ফিতর বোনাস'],
              ['mahfilBonusPaid', 'mahfilBonusAmount', 'বার্ষিক মাহফিল বোনাস'],
            ] as const).map(([paidKey, amountKey, label]) => (
              <div key={paidKey} className="flex items-end gap-2">
                <label className="flex items-center gap-2 min-h-[48px] text-[13px] font-bold cursor-pointer shrink-0">
                  <input type="checkbox" disabled={readOnly} className="w-5 h-5"
                    checked={!!draft[paidKey]}
                    onChange={(e) => setDraft((d) => ({ ...d, [paidKey]: e.target.checked }))} />
                  {label} দেওয়া হয়েছে
                </label>
                <input type="number" min={0} disabled={readOnly} placeholder="টাকা" className={inputCls} {...numField(amountKey)} />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>চুক্তি শুরু</label>
              <input type="date" disabled={readOnly} className={inputCls}
                value={draft.contractStart ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, contractStart: e.target.value || undefined }))} />
            </div>
            <div>
              <label className={labelCls}>চুক্তি শেষ / নবায়ন</label>
              <input type="date" disabled={readOnly} className={inputCls}
                value={draft.contractEnd ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, contractEnd: e.target.value || undefined }))} />
            </div>
            <div>
              <label className={labelCls}>বছরে ছুটি (দিন)</label>
              <input type="number" min={0} disabled={readOnly} className={inputCls} {...numField('leaveAllowanceDays')} />
              <p className="text-[11px] font-semibold text-[#7a847e] dark:text-slate-400 mt-1 tabular-nums">
                {bn(year)} সালে অনুমোদিত ছুটি নিয়েছেন {bn(leaveUsed)} দিন
                {draft.leaveAllowanceDays ? ` · বাকি ${bn(Math.max(0, draft.leaveAllowanceDays - leaveUsed))} দিন` : ' · বছরের ছুটি ঠিক করা নেই'}
              </p>
            </div>
            <div>
              <label className={labelCls}>কর্মসময়</label>
              <input type="text" disabled={readOnly} className={inputCls} placeholder="সকাল ৮টা – দুপুর ২টা"
                value={draft.workHours ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, workHours: e.target.value || undefined }))} />
            </div>
          </div>
          {draft.contractEnd && renewal && (
            <p className={`text-[12px] font-bold rounded-2xl p-3 ${renewal.daysLeft <= 60 ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200' : 'bg-[#faf8f4] dark:bg-white/5 text-[#7a847e] dark:text-slate-400'}`}>
              চুক্তি শেষ {bn(draft.contractEnd)} — {renewal.daysLeft < 0
                ? `মেয়াদ শেষ হয়েছে ${bn(-renewal.daysLeft)} দিন আগে, নবায়ন বাকি।`
                : `আর ${bn(renewal.daysLeft)} দিন বাকি${renewal.daysLeft <= 60 ? ', নবায়নের সময় হয়েছে।' : '।'}`}
            </p>
          )}

          {notice && (
            <p className={`text-[12px] font-bold rounded-2xl p-3 ${notice.ok ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200' : 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200'}`}>
              {notice.text}
            </p>
          )}
          {!readOnly && (
            <button type="button" onClick={handleSave} disabled={saving}
              className="w-full min-h-[52px] rounded-2xl brand-flat text-white text-sm font-black cursor-pointer disabled:opacity-60">
              {saving ? 'সেভ হচ্ছে…' : 'মূল্যায়ন সেভ করুন'}
            </button>
          )}
        </div>
      )}
      {ownTeacherId && !selected && (
        <div className={cardCls}>
          <p className="text-center text-xs font-bold text-[#7a847e] dark:text-slate-400 py-4">
            আপনার শিক্ষক রেকর্ড পাওয়া যায়নি — অফিসে যোগাযোগ করুন।
          </p>
        </div>
      )}
    </div>
  );
};

/** অধ্যক্ষ ড্যাশবোর্ডের সারসংক্ষেপ কার্ডের হিসাব। */
export function evaluationSummary(
  records: TeacherEvaluationRecord[],
  teachers: { id: string }[],
  attendance: { staffId: string; status: string; date?: string }[],
  year: string,
  students: { referredByTeacherId?: string; admissionDate?: string; createdAt?: string }[] = [],
) {
  let evaluated = 0;
  const bands = { excellent: 0, good: 0, weak: 0 };
  for (const t of teachers) {
    const rec = records.find((r) => r.id === evaluationRecordId(year, t.id));
    const info = evaluationTotal(rec, regularityFromAttendance(attendance, t.id, year).score,
      admissionScoreFromCount(admissionCountForTeacher(students, t.id, year), rec?.admissionTarget));
    if (info.complete) {
      evaluated += 1;
      bands[evaluationBand(info.total).key] += 1;
    }
  }
  return { evaluated, totalTeachers: teachers.length, bands };
}

export { EVALUATION_PARTS };
