'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';

type RegistrationMode = 'INVITE_CODE' | 'APPROVAL_REQUEST';

export default function ParentRegisterPage() {
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<RegistrationMode>('INVITE_CODE');
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [relationship, setRelationship] = useState('Mother');
  const [studentRegNumber, setStudentRegNumber] = useState('');
  const [studentName, setStudentName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingSuccess, setPendingSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!consentAccepted) {
      setError('Accept the Privacy Notice and Terms of Use to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register-parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          guardianName,
          guardianEmail,
          guardianPhone,
          relationship,
          studentRegNumber,
          studentName,
          inviteCode,
          password,
          consentAccepted: true,
          consentPolicyVersion: '2026-11-v1',
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to complete registration. Check your details and try again.');
        setSubmitting(false);
        return;
      }

      if (data?.status === 'ACTIVATED') {
        const target = data.redirectTo || '/dashboard/parent';
        window.location.assign(target);
        return;
      }

      setPendingSuccess(
        data?.message ||
          'Request submitted. Once school administration verifies your details, you can sign in with your email and password.'
      );
      setSubmitting(false);
    } catch {
      setError('Unable to submit registration. Check your connection and try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-pearl-50 dark:bg-slate-950">
      {/* Left Campus Panel */}
      <div className="hidden lg:flex lg:w-5/12 relative overflow-hidden bg-pearl-900 text-white">
        <img
          src="/login-bg.png"
          alt="School campus"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-pearl-950/95 via-pearl-900/85 to-pearl-800/80" />
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-white/10 border border-white/15 backdrop-blur-sm text-xs font-semibold">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Verified Parent Portal Access
            </div>
            <h1 className="mt-8 text-3xl font-bold tracking-tight leading-tight">
              Parent Registration
            </h1>
            <p className="mt-4 text-sm text-pearl-100/90 max-w-md leading-relaxed">
              Create your account to view results, attendance, fees, medical reports, and conduct updates.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-4 rounded-xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <div className="font-semibold text-white">
                Instant activation with invite code
              </div>
              <p className="mt-1 text-pearl-100/80">
                Enter your invite code and your child&apos;s registration number for immediate access.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <div className="font-semibold text-white">
                Verification without an invite code
              </div>
              <p className="mt-1 text-pearl-100/80">
                Submit your details and child&apos;s registration number for administrator approval.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Registration Panel */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link
            href="/login?portal=parent"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pearl-800 dark:text-pearl-300 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to sign in
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle colour theme"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Light mode
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-pearl-800" aria-hidden="true" />
                Dark mode
              </>
            )}
          </button>
        </div>

        <div className="mx-auto w-full max-w-lg my-auto py-6">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Create parent account
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Use any email address you have access to.
          </p>

          {pendingSuccess ? (
            <div className="mt-6 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-6 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
                    Request submitted
                  </h3>
                  <p className="mt-1.5 text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    {pendingSuccess}
                  </p>
                </div>
              </div>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  href="/login?portal=parent"
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
                >
                  Go to sign in
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSuccess(null);
                    setStudentRegNumber('');
                    setStudentName('');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100/60 dark:hover:bg-emerald-900/30"
                >
                  Submit another request
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Registration Mode Toggle */}
              <div className="mt-5 grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  aria-pressed={mode === 'INVITE_CODE'}
                  onClick={() => {
                    setMode('INVITE_CODE');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    mode === 'INVITE_CODE'
                      ? 'bg-pearl-800 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Use invite code
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'APPROVAL_REQUEST'}
                  onClick={() => {
                    setMode('APPROVAL_REQUEST');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    mode === 'APPROVAL_REQUEST'
                      ? 'bg-pearl-800 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Request approval
                </button>
              </div>

              <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                {mode === 'INVITE_CODE'
                  ? 'Enter your invite code for instant account activation.'
                  : 'Enter your child’s details for administrator review.'}
              </p>

              <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                  >
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="guardianName"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="guardianName"
                        type="text"
                        required
                        placeholder="e.g. Mrs Chioma Okafor"
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="guardianPhone"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Phone number
                    </label>
                    <div className="relative">
                      <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="guardianPhone"
                        type="tel"
                        required
                        placeholder="e.g. +234 803 000 0000"
                        value={guardianPhone}
                        onChange={(e) => setGuardianPhone(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="guardianEmail"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="guardianEmail"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="name@gmail.com"
                      value={guardianEmail}
                      onChange={(e) => setGuardianEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="studentRegNumber"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Child registration number
                    </label>
                    <input
                      id="studentRegNumber"
                      type="text"
                      required
                      placeholder="e.g. VSW/2025/001"
                      value={studentRegNumber}
                      onChange={(e) => setStudentRegNumber(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono uppercase text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                    />
                  </div>

                  {mode === 'INVITE_CODE' ? (
                    <div>
                      <label
                        htmlFor="inviteCode"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Invite code
                      </label>
                      <input
                        id="inviteCode"
                        type="text"
                        required
                        placeholder="e.g. VW-8H4K-2M9N"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono uppercase text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="relationship"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Relationship to child
                      </label>
                      <select
                        id="relationship"
                        value={relationship}
                        onChange={(e) => setRelationship(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                      >
                        <option value="Mother">Mother</option>
                        <option value="Father">Father</option>
                        <option value="Guardian">Legal Guardian</option>
                        <option value="Sponsor">
                          Sponsor / Relative (no medical records)
                        </option>
                      </select>
                    </div>
                  )}
                </div>

                {mode === 'APPROVAL_REQUEST' && (
                  <div>
                    <label
                      htmlFor="studentName"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Child full name
                    </label>
                    <input
                      id="studentName"
                      type="text"
                      required
                      placeholder="e.g. Chinedu Okafor"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Create password
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        aria-describedby="reg-password-hint"
                        placeholder="At least 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <p id="reg-password-hint" className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      At least 8 characters.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="confirmPassword"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Confirm password
                    </label>
                    <input
                      id="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                    />
                  </div>
                </div>

                <label
                  htmlFor="consentAccepted"
                  className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <input
                    id="consentAccepted"
                    type="checkbox"
                    required
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-pearl-800 focus:ring-pearl-500"
                  />
                  <span>
                    I confirm I am an authorised parent, legal guardian, or approved sponsor for this student and consent to the processing of school records under the{' '}
                    <Link
                      href="/privacy"
                      className="font-semibold text-pearl-800 dark:text-pearl-300 underline"
                    >
                      Privacy Notice (NDPA 2023)
                    </Link>{' '}
                    and{' '}
                    <Link
                      href="/terms"
                      className="font-semibold text-pearl-800 dark:text-pearl-300 underline"
                    >
                      Terms of Use
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting || !consentAccepted}
                  className="w-full py-2.5 px-4 rounded-xl bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm"
                >
                  {submitting
                    ? 'Submitting...'
                    : mode === 'INVITE_CODE'
                    ? 'Activate account'
                    : 'Submit request'}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
                Already registered?{' '}
                <Link
                  href="/login?portal=parent"
                  className="font-semibold text-pearl-800 dark:text-pearl-300 hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
          Verified parent access only &bull;{' '}
          <Link href="/privacy" className="hover:underline">
            Privacy Notice
          </Link>{' '}
          &bull;{' '}
          <Link href="/terms" className="hover:underline">
            Terms of Use
          </Link>
        </p>
      </div>
    </div>
  );
}
