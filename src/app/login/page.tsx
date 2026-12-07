'use client';

import React, { Suspense, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronDown, Crown, Eye, EyeOff, Lock, Mail, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';

type PortalKey = 'super-admin' | 'admin' | 'teacher' | 'boarding' | 'medical' | 'parent';

const PORTALS: Array<{
  key: PortalKey;
  label: string;
  description: string;
}> = [
  {
    key: 'super-admin',
    label: 'Super Admin',
    description: 'Governance, approvals, and all portals',
  },
  {
    key: 'admin',
    label: 'Admin',
    description: 'Students, staff, fees, and modules',
  },
  {
    key: 'teacher',
    label: 'Teacher',
    description: 'Attendance, grades, and lessons',
  },
  {
    key: 'boarding',
    label: 'Boarding',
    description: 'Roll call, exeats, and student welfare',
  },
  {
    key: 'medical',
    label: 'Clinic',
    description: 'Medical reports and student health',
  },
  {
    key: 'parent',
    label: 'Parent',
    description: 'Results, attendance, and fees',
  },
];

function LoginContent() {
  const searchParams = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  const paramPortal = searchParams.get('portal') as PortalKey | null;
  const defaultPortal: PortalKey =
    paramPortal && PORTALS.some((p) => p.key === paramPortal)
      ? paramPortal
      : 'admin';
  const [portalOverride, setPortalOverride] = useState<PortalKey | null>(null);
  const selectedPortal = portalOverride ?? defaultPortal;
  const setSelectedPortal = (portal: PortalKey) => setPortalOverride(portal);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePortal =
    PORTALS.find((p) => p.key === selectedPortal) ?? PORTALS[0];

  const performLogin = async (
    loginEmail: string,
    loginPassword: string,
    portal: PortalKey
  ) => {
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          portal,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Invalid email or password.');
        setLoading(false);
        return;
      }

      const target = data?.redirectTo || '/dashboard/admin';
      window.location.assign(target);
    } catch {
      setError('Unable to sign in. Check your connection and try again.');
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password, selectedPortal);
  };

  return (
    <div className="min-h-screen flex bg-pearl-50 dark:bg-slate-950">
      {/* Left Campus Panel */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-pearl-900 text-white">
        <img
          src="/login-bg.png"
          alt="School campus"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-pearl-950/90 via-pearl-900/80 to-pearl-800/75" />
        <div className="relative z-10 flex flex-col justify-center p-12 w-full">
          <div>
            <h1 className="text-4xl font-bold tracking-tight leading-tight">
              The Vanguard School Work Station
            </h1>
            <p className="mt-4 text-base text-pearl-100/90 max-w-md leading-relaxed">
              Academics, attendance, boarding, fees, and parent updates in one place.
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div
              className="h-9 w-9 rounded-lg bg-pearl-800 text-white flex items-center justify-center font-bold text-sm"
              aria-hidden="true"
            >
              VWS
            </div>
            <div>
              <div className="font-bold text-slate-900 dark:text-white text-sm">
                The Vanguard School
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                School Portal
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle colour theme"
            className="ml-auto inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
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

        <div className="mx-auto w-full max-w-md my-auto py-8">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Sign in
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Choose your portal to sign in.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPortal('super-admin');
                setError(null);
                emailInputRef.current?.focus();
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                selectedPortal === 'super-admin'
                  ? 'bg-amber-500 border-amber-500 text-slate-950 shadow-sm'
                  : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
              }`}
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              Super Admin
            </button>
          </div>

          {selectedPortal === 'super-admin' && (
            <div className="mt-4 p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                Signing in opens the <strong>Super Admin Hub</strong> with full access to all portals and modules.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="portal-select"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Portal
              </label>
              <div className="relative">
                <select
                  id="portal-select"
                  value={selectedPortal}
                  onChange={(e) => {
                    setSelectedPortal(e.target.value as PortalKey);
                    setError(null);
                  }}
                  className="w-full appearance-none pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
                >
                  {PORTALS.map((portal) => (
                    <option key={portal.key} value={portal.key}>
                      {portal.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-4 w-4 text-slate-400 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {activePortal.description}
              </p>
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  ref={emailInputRef}
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com or name@school.edu.ng"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-pearl-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-pearl-500 focus:outline-none"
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
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>

            {selectedPortal === 'parent' && (
              <p className="text-center text-xs text-slate-600 dark:text-slate-400">
                New parent?{' '}
                <Link
                  href="/register"
                  className="font-semibold text-pearl-800 dark:text-pearl-300 hover:underline"
                >
                  Register or activate invite code
                </Link>
              </p>
            )}
          </form>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 text-center space-y-1">
          <p>
            The Vanguard School Work Station &bull; Authorised staff and parents only
          </p>
          <p className="flex items-center justify-center gap-3">
            <Link href="/privacy" className="hover:underline">
              Privacy Notice (NDPA)
            </Link>
            <span>&bull;</span>
            <Link href="/terms" className="hover:underline">
              Terms of Use
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-pearl-50 dark:bg-slate-950 text-sm text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
