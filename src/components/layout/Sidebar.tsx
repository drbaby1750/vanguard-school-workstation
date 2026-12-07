'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BedDouble,
  BookOpen,
  Building2,
  Cake,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Crown,
  DoorOpen,
  FileSpreadsheet,
  GraduationCap,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  NotebookPen,
  Package,
  QrCode,
  Settings,
  ShieldAlert,
  Stamp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { UserRole } from '@/lib/auth';
import type { ModuleKey, PermissionKey } from '@/lib/governance';
import {
  getPortalDisplayLabel,
  getPortalShortLabel,
  getRoleDisplayLabel,
} from '@/lib/ui-badges';
import { ChangePasswordModal } from '@/components/layout/ChangePasswordModal';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{
    className?: string;
    'aria-hidden'?: React.AriaAttributes['aria-hidden'];
  }>;
  moduleKey?: ModuleKey;
  permission?: PermissionKey;
  anyPermissions?: PermissionKey[];
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  ADMIN: [
    { label: 'Dashboard', href: '/dashboard/admin', icon: LayoutDashboard },
    {
      label: 'Students',
      href: '/dashboard/admin/students',
      icon: Users,
      moduleKey: 'ADMISSIONS',
      permission: 'MANAGE_STUDENTS',
    },
    {
      label: 'Staff',
      href: '/dashboard/admin/staff',
      icon: UserCog,
      permission: 'MANAGE_STAFF',
    },
    {
      label: 'Academics',
      href: '/dashboard/admin/academics',
      icon: GraduationCap,
      moduleKey: 'ACADEMICS',
      permission: 'MANAGE_ACADEMICS',
    },
    {
      label: 'Attendance',
      href: '/dashboard/admin/attendance',
      icon: CheckSquare,
      moduleKey: 'ATTENDANCE',
      permission: 'MANAGE_ATTENDANCE',
    },
    {
      label: 'Fees & Finance',
      href: '/dashboard/admin/fees',
      icon: CreditCard,
      moduleKey: 'FEES',
      permission: 'MANAGE_FEES',
    },
    {
      label: 'Boarding & Exeats',
      href: '/dashboard/admin/boarding',
      icon: BedDouble,
      moduleKey: 'BOARDING',
      permission: 'MANAGE_BOARDING',
    },
    {
      label: 'Medical Reports',
      href: '/dashboard/admin/medical',
      icon: HeartPulse,
      moduleKey: 'MEDICAL',
      permission: 'MANAGE_MEDICAL',
    },
    {
      label: 'Conduct Reports',
      href: '/dashboard/admin/conduct',
      icon: ClipboardCheck,
      moduleKey: 'CONDUCT',
      permission: 'MANAGE_CONDUCT',
    },
    {
      label: 'Announcements',
      href: '/dashboard/admin/announcements',
      icon: Megaphone,
      moduleKey: 'COMMUNICATIONS',
      permission: 'MANAGE_COMMUNICATIONS',
    },
    {
      label: 'Behaviour Logs',
      href: '/dashboard/admin/behavior',
      icon: ShieldAlert,
      moduleKey: 'CONDUCT',
      permission: 'MANAGE_CONDUCT',
    },
    {
      label: 'Question Banks',
      href: '/dashboard/admin/exam-questions',
      icon: FileSpreadsheet,
      moduleKey: 'EXAMINATIONS',
      permission: 'MANAGE_EXAMS',
    },
    {
      label: 'ID Cards',
      href: '/dashboard/admin/id-cards',
      icon: QrCode,
      moduleKey: 'ID_CARDS',
      permission: 'MANAGE_ID_CARDS',
    },
    {
      label: 'Gate Passes',
      href: '/dashboard/admin/gate-passes',
      icon: DoorOpen,
      moduleKey: 'GATE_PASS',
      permission: 'MANAGE_GATE_PASSES',
    },
    {
      label: 'Birthdays',
      href: '/dashboard/admin/birthdays',
      icon: Cake,
      moduleKey: 'BIRTHDAYS',
      anyPermissions: [
        'VIEW_BIRTHDAYS',
        'MANAGE_BIRTHDAY_TEMPLATES',
        'GENERATE_BIRTHDAY_CARDS',
        'APPROVE_BIRTHDAY_MESSAGES',
        'SCHEDULE_BIRTHDAY_MESSAGES',
        'SEND_BIRTHDAY_MESSAGES',
        'VIEW_BIRTHDAY_HISTORY',
        'MANAGE_BIRTHDAY_SETTINGS',
      ],
    },
    {
      label: 'PTA Meetings',
      href: '/dashboard/admin/pta',
      icon: ClipboardList,
      moduleKey: 'PTA',
      anyPermissions: [
        'VIEW_PTA_MEETINGS',
        'CREATE_PTA_MEETINGS',
        'EDIT_PTA_MEETINGS',
        'PUBLISH_PTA_INVITATIONS',
        'MANAGE_PTA_RSVPS',
        'RECORD_PTA_ATTENDANCE',
        'CREATE_PTA_MINUTES',
        'APPROVE_PTA_MINUTES',
        'PUBLISH_PTA_MINUTES',
        'MANAGE_PTA_RESOLUTIONS',
        'ASSIGN_PTA_ACTIONS',
        'UPDATE_PTA_ACTIONS',
        'VIEW_PTA_REPORTS',
        'EXPORT_PTA_RECORDS',
        'MANAGE_PTA_SETTINGS',
      ],
    },
    {
      label: 'Lockers & Inventory',
      href: '/dashboard/admin/inventory',
      icon: Package,
      moduleKey: 'INVENTORY',
      anyPermissions: [
        'VIEW_LOCKERS',
        'REGISTER_LOCKERS',
        'EDIT_LOCKERS',
        'ASSIGN_LOCKERS',
        'TRANSFER_LOCKERS',
        'ISSUE_INVENTORY',
        'RETURN_INVENTORY',
        'RECORD_INVENTORY_DAMAGE',
        'RECORD_INVENTORY_MISSING',
        'CONDUCT_LOCKER_INSPECTIONS',
        'VIEW_INVENTORY_REPORTS',
        'EXPORT_INVENTORY_RECORDS',
        'MANAGE_INVENTORY_SETTINGS',
      ],
    },
    {
      label: 'Timetable',
      href: '/dashboard/admin/timetable',
      icon: CalendarDays,
      moduleKey: 'ACADEMICS',
      permission: 'MANAGE_ACADEMICS',
    },
    {
      label: 'Authority Stamps',
      href: '/dashboard/admin/authority-stamps',
      icon: Stamp,
      moduleKey: 'AUTHORITY_STAMPS',
      anyPermissions: [
        'MANAGE_AUTHORITY_STAMPS',
        'ISSUE_OFFICIAL_DOCUMENTS',
        'REVIEW_OFFICIAL_DOCUMENTS',
        'APPROVE_OFFICIAL_DOCUMENTS',
        'VIEW_STAMP_HISTORY',
      ],
    },
    {
      label: 'School Settings',
      href: '/dashboard/admin/settings',
      icon: Settings,
      permission: 'CONFIGURE_SCHOOL',
    },
  ],
  TEACHER: [
    {
      label: 'Dashboard',
      href: '/dashboard/teacher',
      icon: CheckSquare,
      moduleKey: 'ATTENDANCE',
    },
    {
      label: 'Lesson Notes',
      href: '/dashboard/teacher/notes',
      icon: NotebookPen,
      moduleKey: 'EXAMINATIONS',
    },
    {
      label: 'Assignments',
      href: '/dashboard/teacher/assignments',
      icon: ClipboardList,
      moduleKey: 'EXAMINATIONS',
    },
    {
      label: 'Question Banks',
      href: '/dashboard/teacher/exam-questions',
      icon: FileSpreadsheet,
      moduleKey: 'EXAMINATIONS',
    },
    {
      label: 'Behaviour Logs',
      href: '/dashboard/teacher/behavior',
      icon: ShieldAlert,
      moduleKey: 'CONDUCT',
    },
    {
      label: 'Conduct Reports',
      href: '/dashboard/teacher/conduct',
      icon: ClipboardCheck,
      moduleKey: 'CONDUCT',
    },
    {
      label: 'Timetable',
      href: '/dashboard/teacher/timetable',
      icon: CalendarDays,
      moduleKey: 'ACADEMICS',
    },
    {
      label: 'Verify ID Card',
      href: '/dashboard/verify-id',
      icon: QrCode,
      moduleKey: 'ID_CARDS',
    },
    {
      label: 'Gate Passes',
      href: '/dashboard/gate-pass',
      icon: DoorOpen,
      moduleKey: 'GATE_PASS',
    },
    {
      label: 'PTA Meetings',
      href: '/dashboard/teacher/pta',
      icon: ClipboardList,
      moduleKey: 'PTA',
    },
    {
      label: 'Lockers & Inventory',
      href: '/dashboard/teacher/inventory',
      icon: Package,
      moduleKey: 'INVENTORY',
    },
  ],
  BOARDING_STAFF: [
    {
      label: 'Dashboard',
      href: '/dashboard/boarding',
      icon: BedDouble,
      moduleKey: 'BOARDING',
    },
    {
      label: 'Lockers & Inventory',
      href: '/dashboard/boarding/inventory',
      icon: Package,
      moduleKey: 'INVENTORY',
    },
    {
      label: 'Verify ID Card',
      href: '/dashboard/verify-id',
      icon: QrCode,
      moduleKey: 'ID_CARDS',
    },
    {
      label: 'Gate Passes',
      href: '/dashboard/gate-pass',
      icon: DoorOpen,
      moduleKey: 'GATE_PASS',
    },
  ],
  MEDICAL_STAFF: [
    {
      label: 'Medical Reports',
      href: '/dashboard/medical',
      icon: HeartPulse,
      moduleKey: 'MEDICAL',
    },
    {
      label: 'Verify ID Card',
      href: '/dashboard/verify-id',
      icon: QrCode,
      moduleKey: 'ID_CARDS',
    },
    {
      label: 'Gate Passes',
      href: '/dashboard/gate-pass',
      icon: DoorOpen,
      moduleKey: 'GATE_PASS',
    },
  ],
  PARENT: [
    { label: 'Parent Portal', href: '/dashboard/parent', icon: BookOpen },
  ],
};

const PORTAL_SWITCHER_LINKS: Array<{
  label: string;
  href: string;
  icon: React.ComponentType<{
    className?: string;
    'aria-hidden'?: React.AriaAttributes['aria-hidden'];
  }>;
}> = [
  { label: 'Super Admin Hub', href: '/dashboard/admin/super-admin', icon: Crown },
  { label: 'Admin Portal', href: '/dashboard/admin', icon: LayoutDashboard },
  { label: 'Teacher Portal', href: '/dashboard/teacher', icon: GraduationCap },
  { label: 'Boarding Portal', href: '/dashboard/boarding', icon: Building2 },
  { label: 'Clinic Portal', href: '/dashboard/medical', icon: HeartPulse },
  { label: 'Parent Portal', href: '/dashboard/parent', icon: Users },
];

interface SidebarProps {
  role: UserRole;
  userName: string;
  schoolName?: string;
  isSuperAdmin?: boolean;
  permissions?: PermissionKey[];
  disabledModules?: ModuleKey[];
  jobTitle?: string | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  role,
  userName,
  schoolName = 'The Vanguard School Work Station',
  isSuperAdmin = false,
  permissions = [],
  disabledModules = [],
  jobTitle = null,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const disabledSet = new Set<string>(disabledModules);
  const permSet = new Set<string>(permissions);

  // If Super Admin is inspecting a sub-portal (e.g. /dashboard/teacher), show that portal's nav
  const activeNavRole: UserRole = isSuperAdmin
    ? pathname.startsWith('/dashboard/teacher')
      ? 'TEACHER'
      : pathname.startsWith('/dashboard/boarding')
      ? 'BOARDING_STAFF'
      : pathname.startsWith('/dashboard/medical')
      ? 'MEDICAL_STAFF'
      : pathname.startsWith('/dashboard/parent')
      ? 'PARENT'
      : 'ADMIN'
    : role;

  const rawNavItems = ROLE_NAV[activeNavRole] ?? [];
  const navItems = isSuperAdmin
    ? rawNavItems
    : rawNavItems.filter((item) => {
        if (item.moduleKey && disabledSet.has(item.moduleKey)) {
          return false;
        }
        if (role === 'ADMIN' && item.anyPermissions) {
          return item.anyPermissions.some((p) => permSet.has(p));
        }
        if (role === 'ADMIN' && item.permission && permissions.length > 0) {
          return permSet.has(item.permission);
        }
        return true;
      });

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      try {
        const keys = Object.keys(localStorage);
        for (const k of keys) {
          if (
            k.startsWith('pv_offline_') ||
            k.startsWith('pv_classroom_')
          ) {
            localStorage.removeItem(k);
          }
        }
      } catch {
        // ignore storage access errors
      }
      window.location.assign('/login');
    }
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        id="primary-sidebar"
        className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-64 flex flex-col bg-pearl-900 text-white border-r border-pearl-800 transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-9 w-9 shrink-0 rounded-lg font-bold flex items-center justify-center text-sm shadow-sm ${
                isSuperAdmin
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-pearl-500 text-white'
              }`}
              aria-hidden="true"
            >
              {isSuperAdmin ? (
                <Crown className="h-4 w-4" aria-hidden="true" />
              ) : (
                schoolName
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase())
                  .join('') || 'PV'
              )}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm leading-tight truncate">
                {schoolName}
              </div>
              <div className="text-[11px] text-pearl-200 mt-0.5 truncate">
                {getPortalDisplayLabel(role, isSuperAdmin)}
              </div>
            </div>
          </div>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-pearl-200 hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {isSuperAdmin && (
            <div className="mb-3 pb-3 border-b border-white/10 space-y-1">
              <div className="px-3 pb-1 text-[11px] font-semibold text-amber-300">
                Switch portal
              </div>
              {PORTAL_SWITCHER_LINKS.map((portalLink) => {
                const Icon = portalLink.icon;
                const isActivePortal =
                  portalLink.href === '/dashboard/admin/super-admin'
                    ? pathname === '/dashboard/admin/super-admin'
                    : portalLink.href === '/dashboard/admin'
                    ? pathname.startsWith('/dashboard/admin') &&
                      !pathname.startsWith('/dashboard/admin/super-admin')
                    : pathname.startsWith(portalLink.href);

                return (
                  <Link
                    key={portalLink.href}
                    href={portalLink.href}
                    onClick={onCloseMobile}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      isActivePortal
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-amber-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{portalLink.label}</span>
                  </Link>
                );
              })}
            </div>
          )}

          {isSuperAdmin && (
            <div className="px-3 pt-1 pb-1 text-[11px] font-semibold text-pearl-200/75">
              {getPortalShortLabel(activeNavRole)} Menu
            </div>
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isExact = pathname === item.href;
            const isNested =
              item.href !== '/dashboard/admin' &&
              item.href !== '/dashboard/teacher' &&
              item.href !== '/dashboard/medical' &&
              pathname.startsWith(`${item.href}/`);
            const active = isExact || isNested;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-pearl-500 text-white shadow-sm'
                    : 'text-pearl-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="px-2">
            <div className="text-xs font-semibold text-white truncate">{userName}</div>
            <div className="text-[11px] text-pearl-200/80 truncate">
              {jobTitle || getRoleDisplayLabel(role, isSuperAdmin)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Change password
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-red-700/80 text-xs font-semibold text-white transition-colors"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>
      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
    </>
  );
}
