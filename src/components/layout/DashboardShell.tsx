'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { ChangePasswordModal } from '@/components/layout/ChangePasswordModal';
import type { UserRole } from '@/lib/auth';
import type { ModuleKey, PermissionKey } from '@/lib/governance';
import { useCurrentUser } from '@/lib/use-current-user';

interface DashboardShellProps {
  role: UserRole;
  userName: string;
  schoolName?: string;
  isSuperAdmin?: boolean;
  permissions?: PermissionKey[];
  disabledModules?: ModuleKey[];
  jobTitle?: string | null;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function DashboardShell({
  role,
  userName,
  schoolName,
  isSuperAdmin: propIsSuperAdmin,
  permissions: propPermissions,
  disabledModules: propDisabledModules,
  jobTitle: propJobTitle,
  title,
  subtitle,
  children,
}: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [forcePwModalOpen, setForcePwModalOpen] = useState(false);
  const currentUser = useCurrentUser(userName);

  const isSuperAdmin = propIsSuperAdmin ?? currentUser.isSuperAdmin;
  const permissions = propPermissions ?? currentUser.permissions;
  const disabledModules = propDisabledModules ?? currentUser.disabledModules;
  const jobTitle = propJobTitle ?? currentUser.jobTitle;
  const effectiveSchoolName = schoolName ?? currentUser.schoolName;
  const effectiveUserName = currentUser.loaded && currentUser.userName ? currentUser.userName : userName;

  return (
    <div className="min-h-screen flex bg-pearl-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-pearl-800 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      <Sidebar
        role={role}
        userName={effectiveUserName}
        schoolName={effectiveSchoolName}
        isSuperAdmin={isSuperAdmin}
        permissions={permissions}
        disabledModules={disabledModules}
        jobTitle={jobTitle}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          title={title}
          subtitle={subtitle}
          userName={effectiveUserName}
          role={role}
          isSuperAdmin={isSuperAdmin}
          mobileMenuOpen={mobileOpen}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        {currentUser.loaded && currentUser.mustChangePassword && (
          <div
            role="alert"
            className="no-print mx-4 sm:mx-6 mt-4 p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                You signed in with a temporary password. Update your password now to keep your account secure.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setForcePwModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white font-semibold transition-colors"
            >
              Update password
            </button>
          </div>
        )}
        <main id="main-content" className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
        <footer className="no-print px-4 sm:px-6 py-3 border-t border-slate-200/70 dark:border-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 max-w-7xl w-full mx-auto">
          <span>{effectiveSchoolName || 'The Vanguard School Work Station'}</span>
          <div className="flex items-center gap-3">
            <Link href="/privacy" className="hover:underline">
              Privacy Notice (NDPA)
            </Link>
            <Link href="/terms" className="hover:underline">
              Terms of Use
            </Link>
          </div>
        </footer>
      </div>
      <ChangePasswordModal
        open={forcePwModalOpen}
        onClose={() => setForcePwModalOpen(false)}
      />
    </div>
  );
}
