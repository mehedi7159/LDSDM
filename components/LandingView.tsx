import React from 'react';
import { 
  Award, 
  LogIn, 
  Building2, 
  Search, 
  Shield, 
  CheckCircle2, 
  ChevronRight, 
  BookOpen, 
  GraduationCap, 
  Calendar, 
  ArrowRight,
  Sparkles,
  Users,
  User,
  FileText
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PWAInstallButton } from './ui/PWAInstallButton';
import { OfflineIndicator } from './ui/OfflineIndicator';
import { NoticeBoardAlertBanner } from './NoticeBoard';

interface LandingViewProps {
  onViewResults?: () => void;
  onAdminLogin?: () => void;
  onStudentProfile?: () => void;
  onAdmissionApply?: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({ 
  onViewResults, 
  onAdminLogin,
  onStudentProfile,
  onAdmissionApply
}) => {
  const { 
    schoolProfile, 
    language, 
    setLanguage,
    exams = []
  } = useApp();

  // Convert digits to Bengali if Bengali language is active
  const toBn = (num: number | string | undefined | null) => {
    if (num === undefined || num === null || num === '') return '';
    const str = String(num);
    if (language !== 'bn') return str;
    const bnDigits: Record<string, string> = {
      '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
      '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯', '.': '.'
    };
    return str.split('').map(c => bnDigits[c] || c).join('');
  };

  const academicYear = schoolProfile.academicYear || '২০২৬';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col justify-between font-sans selection:bg-[var(--color-brand)] selection:text-white relative overflow-x-hidden">
      
      {/* Background Subtle Ambient Glow */}

      {/* 1. Header / Navbar */}
      <header className="relative z-10 border-b border-slate-200 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/70 backdrop-blur-md px-3 sm:px-8 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {schoolProfile.logoUrl ? (
 <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
              <img src={schoolProfile.logoUrl} alt="School Logo" className="w-full h-full object-contain p-0.5" referrerPolicy="no-referrer" />
            </div>
          ) : (
            <div
 className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl flex items-center justify-center font-bold text-white shrink-0"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              <Building2 size={18} />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-bold text-xs sm:text-base text-slate-900 dark:text-white tracking-tight leading-tight truncate">
              {schoolProfile.nameBn || schoolProfile.name}
            </h1>
            <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {schoolProfile.addressBn || schoolProfile.address || 'স্মার্ট মাদ্রাসা ও শিক্ষা ব্যবস্থাপনা প্ল্যাটফর্ম'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {onStudentProfile && (
            <button
              onClick={onStudentProfile}
 className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1 sm:gap-1.5 transition cursor-pointer hover:brightness-110"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              <GraduationCap size={14} />
              <span className="hidden sm:inline">{language === 'bn' ? 'শিক্ষার্থী পোর্টাল' : 'Student Portal'}</span>
              <span className="sm:hidden">{language === 'bn' ? 'পোর্টাল' : 'Portal'}</span>
            </button>
          )}

          <PWAInstallButton />

          <button
            onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
 className="px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
          >
            {language === 'bn' ? 'EN' : 'বাং'}
          </button>
        </div>
      </header>

      {/* 1.5 Urgent Announcements & Live Notice Marquee */}
      <div className="relative z-20 max-w-5xl mx-auto w-full px-4 pt-3">
        <NoticeBoardAlertBanner />
      </div>

      {/* 2. Main Hero & Prominent Choices */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10 my-auto">
        <div className="w-full max-w-4xl mx-auto space-y-8 sm:space-y-10 animate-in fade-in duration-300">
          
          {/* Hero Intro */}
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            {/* Brand Mark */}
            {schoolProfile.logoUrl ? (
 <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center overflow-hidden mx-auto">
                <img src={schoolProfile.logoUrl} alt="School Logo" className="w-full h-full object-contain p-2" referrerPolicy="no-referrer" />
              </div>
            ) : (
              <div
 className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl flex items-center justify-center text-white mx-auto"
                style={{ backgroundColor: 'var(--color-brand)' }}
              >
                <Building2 className="w-9 h-9 sm:w-11 sm:h-11" />
              </div>
            )}

            <div
 className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-medium"
              style={{ backgroundColor: 'var(--color-brand-light)', color: 'var(--color-brand)', borderColor: 'var(--color-brand-ring)' }}
            >
              <Sparkles size={13} className="text-amber-500" />
              <span>{language === 'bn' ? 'মাদ্রাসার উন্মুক্ত পাবলিক পোর্টাল' : 'Public Institutional Portal'}</span>
              <span className="opacity-40">·</span>
              <span className="text-slate-500 dark:text-slate-400 font-mono">
                {language === 'bn' ? `শিক্ষাবর্ষ ${toBn(academicYear)}` : `Session ${academicYear}`}
              </span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight text-balance">
              {schoolProfile.nameBn || schoolProfile.name}
            </h2>

            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl mx-auto">
              {language === 'bn' 
                ? 'শিক্ষার্থী ও অভিভাবকগণের জন্য সরাসরি পরীক্ষার ফলাফল অনুসন্ধান এবং শিক্ষক ও কর্মকর্তা-কর্মচারীদের জন্য প্রাতিষ্ঠানিক অ্যাডমিন লগইন।'
                : 'Direct online exam result lookup for students & guardians, and secure administrative login for faculty and staff.'}
            </p>
          </div>

          {/* THREE PROMINENT ACTION CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
            
            {/* CARD 1: STUDENT PROFILE PORTAL */}
            <div 
              onClick={onStudentProfile}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onStudentProfile?.(); }}
 className="group relative bg-white dark:bg-slate-900 hover:bg-white border border-slate-200/80 dark:border-slate-800 hover:border-[var(--color-brand-ring)] dark:hover:border-teal-500/60 rounded-3xl p-6 sm:p-7 transition-all duration-300 cursor-pointer flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
 <div className="w-14 h-14 rounded-2xl bg-[var(--color-brand-light)] dark:bg-teal-950/50 border border-[var(--color-brand-ring)] dark:border-teal-800 text-[var(--color-brand)] dark:text-teal-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <GraduationCap size={28} />
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 border border-[var(--color-brand-ring)] dark:border-teal-800/60 px-2.5 py-1 rounded-full">
                    {language === 'bn' ? 'শিক্ষার্থী পোর্টাল' : 'Student Portal'}
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white group-hover:text-[var(--color-brand)] dark:group-hover:text-teal-300 transition-colors flex items-center justify-between">
                    <span>{language === 'bn' ? 'শিক্ষার্থী প্রোফাইল' : 'Student Profile'}</span>
                    <ChevronRight size={20} className="text-slate-400 group-hover:text-[var(--color-brand)] group-hover:translate-x-1 transition-all" />
                  </h3>
                </div>

                {/* Key Points */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'মাসভিত্তিক দিনওয়ারি হাজিরা খতিয়ান' : 'Daily & monthly attendance log'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'বিষয়ভিত্তিক নম্বর ও জিপিএ মূল্যায়ন' : 'Subject marks & GPA breakdown'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'আসন্ন পরীক্ষার রুটিন ও সিডিউল' : 'Upcoming exam routine & countdown'}</span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onStudentProfile?.(); }}
 className="w-full py-3 rounded-2xl text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer hover:brightness-110"
                  style={{ backgroundColor: 'var(--color-brand)' }}
                >
                  <User size={16} />
                  <span>{language === 'bn' ? 'আইডি দিয়ে প্রবেশ করুন' : 'Sign In With Student ID'}</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>

            {/* CARD 2: VIEW RESULTS */}
            <div 
              onClick={onViewResults}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onViewResults?.(); }}
 className="group relative bg-white dark:bg-slate-900 hover:bg-white border border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/60 rounded-3xl p-6 sm:p-7 transition-all duration-300 cursor-pointer flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
 <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Award size={28} />
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1 rounded-full">
                    {language === 'bn' ? 'পাবলিক এক্সেস' : 'Public Access'}
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors flex items-center justify-between">
                    <span>{language === 'bn' ? 'ফলাফল দেখুন' : 'View Results'}</span>
                    <ChevronRight size={20} className="text-slate-400 group-hover:text-emerald-500 group-hover:translate-x-1 transition-all" />
                  </h3>
                </div>

                {/* Key Points */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <span>{language === 'bn' ? 'লগইন ছাড়াই সরাসরি ফলাফল অনুসন্ধান' : 'No account login required'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <span>{language === 'bn' ? 'ডিজিটাল মার্কশিট ও ফলাফল প্রিন্ট' : 'Download and print marksheets'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                    <span>{language === 'bn' ? 'কিউআর কোড ভেরিফিকেশন সুবিধা' : 'QR code result verification'}</span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onViewResults?.(); }}
 className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Search size={16} />
                  <span>{language === 'bn' ? 'ফলাফল অনুসন্ধান' : 'Search Exam Results'}</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>

            {/* CARD 3: ADMIN & STAFF LOGIN */}
            <div 
              onClick={onAdminLogin}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onAdminLogin?.(); }}
 className="group relative bg-white dark:bg-slate-900 hover:bg-white border border-slate-200/80 dark:border-slate-800 hover:border-[var(--color-brand-ring)] dark:hover:border-teal-500/60 rounded-3xl p-6 sm:p-7 transition-all duration-300 cursor-pointer flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-ring)]"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
 <div className="w-14 h-14 rounded-2xl bg-[var(--color-brand-light)] dark:bg-teal-950/50 border border-[var(--color-brand-ring)] dark:border-teal-800 text-[var(--color-brand)] dark:text-teal-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <LogIn size={28} />
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--color-brand)] dark:text-teal-300 bg-[var(--color-brand-light)] dark:bg-teal-950/50 border border-[var(--color-brand-ring)] dark:border-teal-800/60 px-2.5 py-1 rounded-full">
                    {language === 'bn' ? 'অফিসিয়াল' : 'Staff Portal'}
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white group-hover:text-[var(--color-brand)] dark:group-hover:text-teal-300 transition-colors flex items-center justify-between">
                    <span>{language === 'bn' ? 'অ্যাডমিন লগইন' : 'Admin Login'}</span>
                    <ChevronRight size={20} className="text-slate-400 group-hover:text-[var(--color-brand)] group-hover:translate-x-1 transition-all" />
                  </h3>
                </div>

                {/* Key Points */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'রোল-ভিত্তিক সিকিউর লগইন সিস্টেম' : 'Role-based access & permissions'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'মার্কস এন্ট্রি, হাজিরা ও হিসাব খতিয়ান' : 'Grade entry, attendance & finance'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-[var(--color-brand)] dark:text-teal-300 shrink-0" />
                    <span>{language === 'bn' ? 'ক্লাউড ও লোকাল ডাটা ব্যাকআপ' : 'Cloud and local backup system'}</span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onAdminLogin?.(); }}
 className="w-full py-3 rounded-2xl text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer hover:brightness-110"
                  style={{ backgroundColor: 'var(--color-brand)' }}
                >
                  <Shield size={16} />
                  <span>{language === 'bn' ? 'অ্যাডমিন প্রবেশ' : 'Sign In to Portal'}</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>

            {/* CARD 4: ADMISSION APPLICATION (Guardian automation Flow 1) —
                hidden while online admission is paused (App passes no
                handler when ONLINE_ADMISSION_ENABLED is false). */}
            {onAdmissionApply && (
            <div
              onClick={onAdmissionApply}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onAdmissionApply?.(); }}
 className="group relative bg-white dark:bg-slate-900 hover:bg-white border border-slate-200/80 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-500/60 rounded-3xl p-6 sm:p-7 transition-all duration-300 cursor-pointer flex flex-col justify-between focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-600 dark:text-teal-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <GraduationCap size={28} />
                  </div>
                  <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 px-2.5 py-1 rounded-full">
                    {language === 'bn' ? 'লগইন ছাড়াই' : 'No Login Needed'}
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors flex items-center justify-between">
                    <span>{language === 'bn' ? 'ভর্তির আবেদন' : 'Apply for Admission'}</span>
                    <ChevronRight size={20} className="text-slate-400 group-hover:text-teal-500 group-hover:translate-x-1 transition-all" />
                  </h3>
                </div>

                {/* Key Points */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-teal-500 dark:text-teal-400 shrink-0" />
                    <span>{language === 'bn' ? 'অনলাইনে ভর্তির আবেদন জমা দিন' : 'Submit an admission application online'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-teal-500 dark:text-teal-400 shrink-0" />
                    <span>{language === 'bn' ? 'আবেদন নম্বর সাথে সাথে পাবেন' : 'Get your application number at once'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-teal-500 dark:text-teal-400 shrink-0" />
                    <span>{language === 'bn' ? 'অফিস অনুমোদনের পর জানাবে' : 'The office informs you after approval'}</span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onAdmissionApply?.(); }}
 className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <GraduationCap size={16} />
                  <span>{language === 'bn' ? 'ভর্তির আবেদন করুন' : 'Apply for Admission'}</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>
            )}

          </div>

          {/* Quick Informational Notice */}
 <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
            <div className="flex items-center gap-2">
              <Calendar size={14} style={{ color: 'var(--color-brand)' }} />
              <span>
                {language === 'bn' ? 'বর্তমান সক্রিয় সেশন: ' : 'Active Academic Session: '}
                <strong className="text-slate-700 dark:text-slate-200">{toBn(academicYear)}</strong>
              </span>
            </div>
            <div>
              {language === 'bn' 
                ? 'যেকোনো সহায়তার জন্য মাদ্রাসার অফিসে যোগাযোগ করুন।' 
                : 'For technical support, contact the administrative office.'}
            </div>
          </div>

        </div>
      </main>

      {/* 3. Footer */}
      <footer className="relative z-10 border-t border-slate-200 dark:border-slate-800/60 bg-white/70 dark:bg-slate-950/80 py-3.5 text-center text-[11px] text-slate-500">
        © {new Date().getFullYear()} {schoolProfile.nameBn || schoolProfile.name}. {language === 'bn' ? 'সর্বস্বত্ব সংরক্ষিত।' : 'All rights reserved.'}
      </footer>

      {/* Offline Status Toast */}
      <OfflineIndicator />
    </div>
  );
};
