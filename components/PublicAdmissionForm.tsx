import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, FileText, GraduationCap, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateAdmissionPayload } from '../services/admissionApplicationIdentity';
import { ONLINE_ADMISSION_ENABLED } from '../services/onlineAdmission';
import { autoGenderForForm } from '../services/studentGender';

/**
 * Public admission form (Guardian automation Flow 1, 4 Dec 2026).
 *
 * Login-free: anyone on the landing page can apply. The form NEVER
 * writes to Firestore or the browser store directly — the deployed
 * rules deny unauthenticated writes — it POSTs to /api/admission/apply,
 * which validates, dedupes and writes server-side. On success it
 * shows the application number (ADM-year-001) with status pending.
 * A duplicate (same phone+name+class+date) shows the existing
 * application number instead of minting a second one.
 */
export const PublicAdmissionForm: React.FC<{
  onBack?: () => void;
}> = ({ onBack }) => {
  const { classes, language } = useApp();
  const isBn = language === 'bn';

  const [formData, setFormData] = useState({
    applicantName: '',
    applicantNameBn: '',
    gender: '' as 'male' | 'female' | '',
    dateOfBirth: '',
    desiredClass: classes[0]?.name || 'Play',
    fatherName: '',
    motherName: '',
    guardianPhone: '',
    previousSchool: '',
    address: '',
    isResidential: false,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [genderTouched, setGenderTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ applicationNo: string } | null>(null);
  const [duplicateNo, setDuplicateNo] = useState<string | null>(null);

  // অনলাইন ভর্তি আপাতত বন্ধ (16 Dec 2026): ফর্মের কোড রয়ে গেছে,
  // ONLINE_ADMISSION_ENABLED true হলেই আবার চালু হবে।
  if (!ONLINE_ADMISSION_ENABLED) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex items-center justify-center px-4 font-sans">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-4">
          <div
            className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center font-bold text-white"
            style={{ backgroundColor: 'var(--color-brand)' }}
          >
            <GraduationCap size={22} />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {isBn ? 'অনলাইন ভর্তি আপাতত বন্ধ আছে' : 'Online admission is currently closed'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isBn
              ? 'ভর্তির জন্য অনুগ্রহ করে মাদ্রাসার অফিসে যোগাযোগ করুন।'
              : 'Please contact the madrasa office for admission.'}
          </p>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              <ArrowLeft size={14} />
              <span>{isBn ? 'ফিরে যান' : 'Go back'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const inputCls =
    'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-teal-500';
  const labelCls = 'text-slate-700 dark:text-slate-200 block mb-1';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDuplicateNo(null);
    if (!formData.gender) {
      setError(isBn ? 'ছেলে না মেয়ে, বাছুন।' : 'Choose boy or girl.');
      return;
    }
    const validation = validateAdmissionPayload(formData);
    if (!validation.ok) {
      setError(isBn ? 'অনুগ্রহ করে নাম, শ্রেণি ও সঠিক মোবাইল নম্বর দিন।' : 'Please enter the name, class and a valid mobile number.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/admission/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.applicationNo) {
        setSubmitted({ applicationNo: String(data.applicationNo) });
        return;
      }
      if (data?.code === 'DUPLICATE_APPLICATION' && data?.applicationNo) {
        setDuplicateNo(String(data.applicationNo));
        return;
      }
      setError(isBn ? 'আবেদন জমা হয়নি — আবার চেষ্টা করুন।' : 'Could not submit the application — please try again.');
    } catch {
      setError(isBn ? 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না — আবার চেষ্টা করুন।' : 'No internet connection — please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForAnother = () => {
    setSubmitted(null);
    setDuplicateNo(null);
    setError(null);
    setFormData({
      applicantName: '',
      applicantNameBn: '',
      gender: '',
      dateOfBirth: '',
      desiredClass: classes[0]?.name || 'Play',
      fatherName: '',
      motherName: '',
      guardianPhone: '',
      previousSchool: '',
      address: '',
      isResidential: false,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col font-sans">
      <header className="border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/70 backdrop-blur-md px-3 sm:px-8 py-3 flex items-center gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-300 cursor-pointer"
            title={isBn ? 'ফিরে যান' : 'Back'}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center font-bold text-white shrink-0"
            style={{ backgroundColor: 'var(--color-brand)' }}
          >
            <GraduationCap size={18} />
          </div>
          <h1 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
            {isBn ? 'ভর্তির আবেদন' : 'Admission Application'}
          </h1>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 sm:py-8">
        {submitted ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-4">
            <CheckCircle2 size={48} className="mx-auto text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isBn ? 'আবেদন জমা হয়েছে' : 'Application submitted'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isBn
                ? 'আপনার আবেদনটি অফিসে পৌঁছেছে। অনুমোদনের পর অফিস থেকে জানানো হবে। আবেদন নম্বরটি সংরক্ষণ করুন।'
                : 'Your application has reached the office. The office will inform you after approval. Please save your application number.'}
            </p>
            <div className="inline-block px-5 py-3 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-2xl">
              <p className="text-[11px] font-bold text-teal-700 dark:text-teal-300 uppercase">
                {isBn ? 'আবেদন নম্বর' : 'Application No'}
              </p>
              <p className="text-xl font-black font-mono text-teal-800 dark:text-teal-200">{submitted.applicationNo}</p>
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-1">
                {isBn ? 'অবস্থা: অপেক্ষমাণ' : 'Status: Pending'}
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={resetForAnother}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {isBn ? 'আরেকটি আবেদন করুন' : 'Submit another application'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="p-2 bg-teal-50 dark:bg-teal-950/50 rounded-xl">
                <FileText size={20} className="text-teal-600 dark:text-teal-400" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 dark:text-white">
                  {isBn ? 'নতুন ভর্তি আবেদন ফরম' : 'New Admission Application Form'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isBn ? 'লগইন ছাড়াই আবেদন করা যাবে — * চিহ্নিত ঘরগুলো আবশ্যক।' : 'No login needed — fields marked * are required.'}
                </p>
              </div>
            </div>

            {duplicateNo && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-xl text-xs font-semibold leading-relaxed">
                {isBn
                  ? `এই আবেদনটি আগেই জমা হয়েছে — আবেদন নম্বর: ${duplicateNo}। নতুন করে জমা দেওয়ার দরকার নেই।`
                  : `This application was already submitted — application no: ${duplicateNo}. No need to submit again.`}
              </div>
            )}
            {error && (
              <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 rounded-xl text-xs font-semibold leading-relaxed">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-semibold">
              <div>
                <label className={labelCls}>{isBn ? 'প্রার্থীর নাম (বাংলায়) *' : 'Applicant Name (BN) *'}</label>
                <input
                  type="text"
                  required
                  value={formData.applicantNameBn}
                  onChange={(e) => setFormData((prev) => ({ ...prev, applicantNameBn: e.target.value, gender: autoGenderForForm(e.target.value, prev.applicantName, prev.gender, genderTouched) as any }))}
                  placeholder="আব্দুল্লাহ আল মাহমুদ"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'প্রার্থীর নাম (English) *' : 'Applicant Name (EN) *'}</label>
                <input
                  type="text"
                  required
                  value={formData.applicantName}
                  onChange={(e) => setFormData((prev) => ({ ...prev, applicantName: e.target.value, gender: autoGenderForForm(prev.applicantNameBn, e.target.value, prev.gender, genderTouched) as any }))}
                  placeholder="Abdullah Al Mahmud"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'আবেদিত শ্রেণি *' : 'Desired Class *'}</label>
                <select
                  value={formData.desiredClass}
                  onChange={(e) => setFormData((prev) => ({ ...prev, desiredClass: e.target.value }))}
                  className={inputCls}
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'লিঙ্গ' : 'Gender'}</label>
                <select
                  value={formData.gender}
                  onChange={(e) => { setGenderTouched(true); setFormData((prev) => ({ ...prev, gender: e.target.value as 'male' | 'female' | '' })); }}
                  className={inputCls}
                >
                  <option value="">{isBn ? 'বাছুন (নামে দ্বিধা)' : 'Choose'}</option>
                  <option value="male">{isBn ? 'ছাত্র (Male)' : 'Male'}</option>
                  <option value="female">{isBn ? 'ছাত্রী (Female)' : 'Female'}</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'জন্ম তারিখ' : 'Date of Birth'}</label>
                <input
                  type="date"
                  value={formData.dateOfBirth}
                  onChange={(e) => setFormData((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'পিতার নাম' : "Father's Name"}</label>
                <input
                  type="text"
                  value={formData.fatherName}
                  onChange={(e) => setFormData((prev) => ({ ...prev, fatherName: e.target.value }))}
                  placeholder="পিতার নাম"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'মাতার নাম' : "Mother's Name"}</label>
                <input
                  type="text"
                  value={formData.motherName}
                  onChange={(e) => setFormData((prev) => ({ ...prev, motherName: e.target.value }))}
                  placeholder="মাতার নাম"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'অভিভাবকের মোবাইল নম্বর *' : 'Guardian Phone *'}</label>
                <input
                  type="tel"
                  required
                  value={formData.guardianPhone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, guardianPhone: e.target.value }))}
                  placeholder="017XXXXXXXX"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>{isBn ? 'পূর্ববর্তী মাদ্রাসা / স্কুল' : 'Previous School'}</label>
                <input
                  type="text"
                  value={formData.previousSchool}
                  onChange={(e) => setFormData((prev) => ({ ...prev, previousSchool: e.target.value }))}
                  placeholder="নূরানী মাদ্রাসা..."
                  className={inputCls}
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isResidential}
                    onChange={(e) => setFormData((prev) => ({ ...prev, isResidential: e.target.checked }))}
                    className="w-4 h-4 accent-teal-700"
                  />
                  {isBn ? 'আবাসিক (হোস্টেলে থাকবে)' : 'Residential (will stay in hostel)'}
                </label>
              </div>
            </div>

            <div className="text-xs font-semibold">
              <label className={labelCls}>{isBn ? 'স্থায়ী ঠিকানা' : 'Address'}</label>
              <textarea
                rows={2}
                value={formData.address}
                onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="গ্রাম, ডাকঘর, উপজেলা, জেলা..."
                className={inputCls}
              />
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'ফিরে যান' : 'Back'}
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <UserPlus size={15} />
                <span>{isSubmitting ? (isBn ? 'জমা হচ্ছে…' : 'Submitting…') : (isBn ? 'আবেদন জমা দিন' : 'Submit Application')}</span>
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
