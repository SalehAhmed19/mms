import React, { useEffect, useState } from 'react';
import { GraduationCap, Lock, LogIn, Phone, UserPlus, X } from 'lucide-react';
import type { ExamTrackId, PublicExamProfile } from '../../types/examHub';
import { EXAM_TRACKS } from '../../lib/examQuestionBank';
import { loginExamLearner, registerExamLearner } from './examHubApi';

interface ExamAuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  lang: 'bn' | 'en';
  defaultTrack: ExamTrackId;
  onClose: () => void;
  onAuthenticated: (profile: PublicExamProfile) => void;
}

const BANGLA_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function parseClientBdMobile(raw: string): string | null {
  const ascii = raw.trim().replace(/[০-৯]/g, (c) => BANGLA_DIGITS[c] ?? c);
  if (/[a-zA-Z@]/.test(ascii)) return null;
  const digits = ascii.replace(/\D/g, '');
  let normalized = digits;
  if (digits.startsWith('880') && digits.length === 13) {
    normalized = `0${digits.slice(3)}`;
  } else if (digits.length === 10 && /^1[3-9]\d{8}$/.test(digits)) {
    normalized = `0${digits}`;
  }
  return /^01[3-9]\d{8}$/.test(normalized) ? normalized : null;
}

export function ExamAuthModal({
  open,
  initialMode = 'login',
  lang,
  defaultTrack,
  onClose,
  onAuthenticated,
}: ExamAuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [targetTrack, setTargetTrack] = useState<ExamTrackId>(defaultTrack);
  const [institutionName, setInstitutionName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  if (!open) return null;

  const isBn = lang === 'bn';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && fullName.trim().length < 2) {
      setError(
        isBn
          ? 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।'
          : 'Please enter your full name (at least 2 characters).',
      );
      return;
    }

    const normalizedMobile = parseClientBdMobile(mobileNumber);
    if (!normalizedMobile) {
      setError(
        isBn
          ? 'অনুগ্রহ করে ১১ সংখ্যার সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।'
          : 'Please enter a valid 11-digit Bangladeshi mobile number (e.g., 017XXXXXXXX).',
      );
      return;
    }

    if (password.length < 6 && mode === 'register') {
      setError(
        isBn
          ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'Password must be at least 6 characters long.',
      );
      return;
    }
    if (!password) {
      setError(isBn ? 'অনুগ্রহ করে পাসওয়ার্ড দিন।' : 'Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        mode === 'register'
          ? await registerExamLearner({
              fullName: fullName.trim(),
              identifier: normalizedMobile,
              password,
              targetTrack,
              institutionName: institutionName.trim() || undefined,
            })
          : await loginExamLearner({
              identifier: normalizedMobile,
              password,
            });
      onAuthenticated(res.profile);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'লগইন বা রেজিস্ট্রেশন সম্পন্ন করা যায়নি।'
            : 'Authentication failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/55 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[#111827]/10 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label={isBn ? 'বন্ধ করুন' : 'Close dialog'}
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111827] text-white">
            <GraduationCap className="h-5 w-5 text-[#FF7A59]" />
          </div>
          <div>
            <h2
              id="exam-auth-title"
              className="text-lg font-extrabold text-[#111827]"
              style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
            >
              {isBn ? 'মেন্টরিয়াম এক্সাম একাউন্ট' : 'Mentorium Exam Account'}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {isBn
                ? 'শুধুমাত্র মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে দ্রুত লগইন বা রেজিস্ট্রেশন করুন'
                : 'Quick sign in or sign up using only your mobile number & password'}
            </p>
          </div>
        </div>

        {/* Mode Segmented Control */}
        <div
          role="tablist"
          aria-label={isBn ? 'একাউন্ট অপশন' : 'Account mode'}
          className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#F3F4F6] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>{isBn ? 'লগইন করুন' : 'Sign In'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{isBn ? 'নতুন রেজিস্ট্রেশন' : 'Register'}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label
                htmlFor="exam-auth-name"
                className="mb-1 block text-xs font-semibold text-[#374151]"
              >
                {isBn ? 'শিক্ষার্থীর পূর্ণ নাম *' : 'Full Name *'}
              </label>
              <input
                id="exam-auth-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isBn ? 'যেমন: রাফিউল ইসলাম' : 'e.g., Rafiul Islam'}
                className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3.5 py-2.5 text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="exam-auth-mobile"
              className="mb-1 block text-xs font-semibold text-[#374151]"
            >
              {isBn ? 'মোবাইল নম্বর (১১ সংখ্যা) *' : 'Mobile Phone Number (11 digits) *'}
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="exam-auth-mobile"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] py-2.5 pl-10 pr-3.5 font-mono text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="exam-auth-track"
                  className="mb-1 block text-xs font-semibold text-[#374151]"
                >
                  {isBn ? 'লক্ষ্য / ক্যাটাগরি *' : 'Target Track *'}
                </label>
                <select
                  id="exam-auth-track"
                  value={targetTrack}
                  onChange={(e) => setTargetTrack(e.target.value as ExamTrackId)}
                  className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3 py-2.5 text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
                >
                  {EXAM_TRACKS.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {isBn ? tr.labelBn : tr.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="exam-auth-inst"
                  className="mb-1 block text-xs font-semibold text-[#374151]"
                >
                  {isBn ? 'স্কুল / কলেজ (ঐচ্ছিক)' : 'School / College (Optional)'}
                </label>
                <input
                  id="exam-auth-inst"
                  type="text"
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder={isBn ? 'যেমন: ঢাকা কলেজ' : 'e.g., Dhaka College'}
                  className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3.5 py-2.5 text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="exam-auth-pass"
              className="mb-1 block text-xs font-semibold text-[#374151]"
            >
              {isBn ? 'পাসওয়ার্ড *' : 'Password *'}
            </label>
            <input
              id="exam-auth-pass"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isBn ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড' : 'At least 6 characters'}
              className="w-full rounded-xl border border-[#111827]/15 bg-[#FFFDF8] px-3.5 py-2.5 text-sm text-[#111827] outline-none transition-colors focus:border-[#FF5A36] focus:bg-white"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#E84723] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            <span>
              {submitting
                ? isBn
                  ? 'অপেক্ষা করুন...'
                  : 'Please wait...'
                : mode === 'register'
                  ? isBn
                    ? 'মোবাইল নম্বর দিয়ে রেজিস্ট্রেশন করুন'
                    : 'Register with Mobile Number'
                  : isBn
                    ? 'মোবাইল নম্বর দিয়ে লগইন করুন'
                    : 'Sign In with Mobile Number'}
            </span>
          </button>

          <p className="text-center text-xs leading-relaxed text-[#6B7280]">
            {mode === 'register'
              ? isBn
                ? 'কোনো ওটিপি লাগবে না — শুধু মোবাইল নম্বর ও পাসওয়ার্ড দিয়েই একাউন্ট খুলুন।'
                : 'No OTP required — create your account instantly with mobile number & password.'
              : isBn
                ? 'আপনার রেজিস্টার্ড মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে লগইন করুন।'
                : 'Sign in with your registered mobile number and password.'}
          </p>
        </form>
      </div>
    </div>
  );
}
