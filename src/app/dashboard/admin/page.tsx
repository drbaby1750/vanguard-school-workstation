import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Cake, ClipboardList, Crown, DoorOpen, Package, QrCode } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { hasPermission } from '@/lib/governance-catalog';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';
import { DashboardBirthdaySpotlight } from '@/components/birthdays/DashboardBirthdaySpotlight';
import {
  formatDisplayDateTime,
  formatNairaFromKobo,
  getStatusLabel,
  isExeatOverdue,
  pluralise,
} from '@/lib/ui-badges';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const [
    school,
    totalStudents,
    boarderCount,
    activeStaffCount,
    invoices,
    openExeats,
    announcements,
    recentAttendanceCount,
  ] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true, code: true, caWeight: true, examWeight: true },
    }),
    prisma.student.count({ where: { schoolId: session.schoolId } }),
    prisma.student.count({ where: { schoolId: session.schoolId, isBoarder: true } }),
    prisma.staff.count({ where: { schoolId: session.schoolId, active: true } }),
    prisma.feeInvoice.findMany({
      where: { student: { schoolId: session.schoolId } },
      select: {
        amountDue: true,
        payments: { select: { amountPaid: true } },
      },
    }),
    prisma.exeat.findMany({
      where: {
        returnedAt: null,
        student: { schoolId: session.schoolId },
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            hostelAssignment: {
              select: { house: { select: { name: true } }, roomLabel: true },
            },
          },
        },
        approvingStaff: { select: { name: true } },
      },
      orderBy: { expectedReturnAt: 'asc' },
      take: 10,
    }),
    prisma.announcement.findMany({
      where: {
        OR: [
          { schoolId: session.schoolId },
          { schoolId: null, classArmId: null, hostelHouseId: null },
          { classArm: { schoolId: session.schoolId } },
          { hostelHouse: { schoolId: session.schoolId } },
        ],
      },
      include: {
        classArm: { select: { label: true } },
        hostelHouse: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.attendance.count({
      where: { student: { schoolId: session.schoolId } },
    }),
  ]);

  const totalDueKobo = invoices.reduce((sum, inv) => sum + inv.amountDue, 0);
  const totalPaidKobo = invoices.reduce(
    (sum, inv) =>
      sum + inv.payments.reduce((pSum, p) => pSum + p.amountPaid, 0),
    0
  );
  const outstandingKobo = Math.max(totalDueKobo - totalPaidKobo, 0);

  const overdueExeats = openExeats.filter((e) =>
    isExeatOverdue(e.returnedAt, e.expectedReturnAt)
  );

  const operationalModules = [
    {
      label: 'ID Cards',
      description: 'Generate, verify, and manage ID cards.',
      href: '/dashboard/admin/id-cards',
      icon: QrCode,
      visible: session.isSuperAdmin || hasPermission(session, 'MANAGE_ID_CARDS'),
    },
    {
      label: 'Gate Passes',
      description: 'Approve departures and scan passes at gate.',
      href: '/dashboard/admin/gate-passes',
      icon: DoorOpen,
      visible: session.isSuperAdmin || hasPermission(session, 'MANAGE_GATE_PASSES'),
    },
    {
      label: 'Birthdays',
      description: 'Birthday calendar, greeting cards, and templates.',
      href: '/dashboard/admin/birthdays',
      icon: Cake,
      visible:
        session.isSuperAdmin ||
        hasPermission(session, 'VIEW_BIRTHDAYS') ||
        hasPermission(session, 'GENERATE_BIRTHDAY_CARDS'),
    },
    {
      label: 'PTA Meetings',
      description: 'Schedule meetings, attendance, minutes, and actions.',
      href: '/dashboard/admin/pta',
      icon: ClipboardList,
      visible:
        session.isSuperAdmin ||
        hasPermission(session, 'VIEW_PTA_MEETINGS') ||
        hasPermission(session, 'CREATE_PTA_MEETINGS'),
    },
    {
      label: 'Lockers & Inventory',
      description: 'Assign lockers, issue property, and track returns.',
      href: '/dashboard/admin/inventory',
      icon: Package,
      visible:
        session.isSuperAdmin ||
        hasPermission(session, 'VIEW_LOCKERS') ||
        hasPermission(session, 'ASSIGN_LOCKERS') ||
        hasPermission(session, 'ISSUE_INVENTORY'),
    },
  ].filter((m) => m.visible);

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="Admin Overview"
      subtitle="Students, staff, fees, boarding, and notices."
    >
      <div className="space-y-6">
        {session.isSuperAdmin && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="h-8 w-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-xs font-bold text-amber-950 dark:text-amber-200">
                  Super Admin access
                </div>
                <div className="text-xs text-amber-900/80 dark:text-amber-300/80">
                  Manage permissions, module toggles, and approvals.
                </div>
              </div>
            </div>
            <Link
              href="/dashboard/admin/super-admin"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm"
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              Open Super Admin Hub
            </Link>
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold text-slate-500">
              Students enrolled
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {totalStudents}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {boarderCount} boarders &bull; {totalStudents - boarderCount} day
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold text-slate-500">
              Active staff
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {activeStaffCount}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {pluralise(recentAttendanceCount, 'attendance entry', 'attendance entries')}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold text-slate-500">
              Outstanding fees
            </div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                outstandingKobo > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatNairaFromKobo(outstandingKobo)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Collected: {formatNairaFromKobo(totalPaidKobo)} of{' '}
              {formatNairaFromKobo(totalDueKobo)}
            </div>
          </div>

          <div
            className={`rounded-xl p-5 border ${
              overdueExeats.length > 0
                ? 'bg-red-50/70 dark:bg-red-950/30 border-red-300 dark:border-red-900'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Open exeats
            </div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                overdueExeats.length > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {openExeats.length}
            </div>
            <div className="mt-1 text-xs font-medium text-red-700 dark:text-red-400">
              {overdueExeats.length > 0
                ? pluralise(overdueExeats.length, 'overdue return')
                : 'No overdue exeats'}
            </div>
          </div>
        </section>

        {operationalModules.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Modules
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {operationalModules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.href}
                    href={mod.href}
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-pearl-500 dark:hover:border-pearl-500 rounded-xl p-4 flex flex-col justify-between transition-colors shadow-sm"
                  >
                    <div>
                      <div className="h-9 w-9 rounded-lg bg-pearl-50 dark:bg-pearl-950/60 text-pearl-800 dark:text-pearl-300 flex items-center justify-center mb-3 group-hover:bg-pearl-800 group-hover:text-white transition-colors">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {mod.label}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 group-hover:underline">
                      Open
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Active boarding exeats
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Students currently signed out. Overdue returns highlight in red.
              </p>
            </div>
            <Link
              href="/dashboard/admin/boarding"
              className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
            >
              Manage boarding
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Boarding house</th>
                  <th className="px-5 py-3">Approved by</th>
                  <th className="px-5 py-3">Expected return</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {openExeats.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-6 text-center text-slate-500 text-xs"
                    >
                      No students currently on exeat.
                    </td>
                  </tr>
                ) : (
                  openExeats.map((exeat) => {
                    const overdue = isExeatOverdue(
                      exeat.returnedAt,
                      exeat.expectedReturnAt
                    );
                    return (
                      <tr
                        key={exeat.id}
                        className={
                          overdue
                            ? 'bg-red-50/70 dark:bg-red-950/25'
                            : undefined
                        }
                      >
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                          {exeat.student.firstName} {exeat.student.lastName}{' '}
                          <span className="text-xs text-slate-500 font-normal">
                            ({exeat.student.regNumber})
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {exeat.student.hostelAssignment?.house.name ?? 'Unassigned'}
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {exeat.approvingStaff.name}
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {formatDisplayDateTime(exeat.expectedReturnAt)}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              overdue
                                ? 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300 dark:border-red-800'
                                : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                            }`}
                          >
                            {getStatusLabel(overdue ? 'OVERDUE' : 'OUT')}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <DashboardBirthdaySpotlight adminManageHref="/dashboard/admin/birthdays" />

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Announcements
            </h2>
            <Link
              href="/dashboard/admin/announcements"
              className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
            >
              Post announcement
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="space-y-3">
            {announcements.length === 0 ? (
              <p className="text-sm text-slate-500">No announcements posted yet.</p>
            ) : (
              announcements.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                      {item.classArm?.label ??
                        item.hostelHouse?.name ??
                        'All school'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                    {item.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
        <DirectMessagePanel />
      </div>
    </DashboardShell>
  );
}
