'use client';

import React from 'react';
import Link from 'next/link';
import { Crown, Menu, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { NotificationBell } from '@/components/layout/NotificationBell';
import type { UserRole } from '@/lib/auth';
import { getRoleDisplayLabel } from '@/lib/ui-badges';

interface HeaderProps {
  title: string;
  subtitle?: string;
  userName: string;
  role: UserRole;
  isSuperAdmin?: boolean;
  mobileMenuOpen?: boolean;
  onOpenMobileMenu?: () => void;
}

export function Header({
  title,
  subtitle,
  userName,
  role,
  isSuperAdmin = false,
  mobileMenuOpen = false,
  onOpenMobileMenu,
}: HeaderProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <>
      <header className="no-print sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="primary-sidebar"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {isSuperAdmin && (
            <Link
              href="/dashboard/admin/super-admin"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/70 dark:hover:bg-amber-900/70 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 text-[11px] font-bold transition-colors"
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Super Admin Hub</span>
              <span className="sm:hidden">Hub</span>
            </Link>
          )}

          <NotificationBell />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-pearl-800" aria-hidden="true" />
            )}
          </button>

          <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-slate-200 dark:border-slate-800">
            <div
              className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold ${
                isSuperAdmin
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-pearl-800 text-white'
              }`}
              aria-hidden="true"
            >
              {userName
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase())
                .join('') || 'PV'}
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                {userName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {getRoleDisplayLabel(role, isSuperAdmin)}
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
