'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  Cake,
  CheckSquare,
  Crown,
  GraduationCap,
  HeartPulse,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Stamp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatDisplayTime,
  formatNairaFromKobo,
  getAuditActionLabel,
  pluralise,
} from '@/lib/ui-badges';

const MODULE_SHORT_LABELS: Record<string, string> = {
  ADMISSIONS: 'Admissions',
  ACADEMICS: 'Academics',
  ATTENDANCE: 'Attendance',
  EXAMINATIONS: 'Exams & Notes',
  RESULTS: 'Results',
  FEES: 'Fees',
  BOARDING: 'Boarding',
  MEDICAL: 'Medical',
  CONDUCT: 'Conduct',
  COMMUNICATIONS: 'Announcements',
  ID_CARDS: 'ID Cards',
  GATE_PASS: 'Gate Passes',
  BIRTHDAYS: 'Birthdays',
  PTA: 'PTA Meetings',
  INVENTORY: 'Lockers & Inventory',
  AUTHORITY_STAMPS: 'Authority Stamps',
};
import type { SuperAdminOverviewPayload } from './types';
import { SuperAdminApprovalsPanel } from './SuperAdminApprovalsPanel';
import { SuperAdminAnalyticsPanel } from './SuperAdminAnalyticsPanel';
import { SuperAdminGovernancePanel } from './SuperAdminGovernancePanel';
import { SuperAdminAccountsPanel } from './SuperAdminAccountsPanel';
import { SuperAdminAuditLogsPanel } from './SuperAdminAuditLogsPanel';

type CommandTab =
  | 'OVERVIEW'
  | 'APPROVALS'
  | 'ACCOUNTS'
  | 'GOVERNANCE'
  | 'ANALYTICS'
  | 'AUDIT_LOGS';

export function SuperAdminCommandCenter() {
  const [activeTab, setActiveTab] = useState<CommandTab>('OVERVIEW');
  const [overview, setOverview] = useState<SuperAdminOverviewPayload | null>(null);
  const [sessionFilter, setSessionFilter] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async (sessId = sessionFilter, tId = termFilter) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (sessId) params.set('sessionId', sessId);
      if (tId) params.set('termId', tId);
      const res = await fetch(`/api/admin/super-admin/overview?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || 'Unable to load Super Admin overview.');
        return;
      }
      const data: SuperAdminOverviewPayload = await res.json();
      setOverview(data);
    } catch {
      setError('Unable to load Super Admin overview. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [sessionFilter, termFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadOverview();
    });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const handleAnalyticsFilter = (nextSessionId: string, nextTermId: string) => {
    setSessionFilter(nextSessionId);
    setTermFilter(nextTermId);
    void loadOverview(nextSessionId, nextTermId);
  };

  if (loading && !overview) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-sm text-slate-500">
        Loading Super Admin Hub...
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div
        role="alert"
        className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-6 text-sm text-red-700 dark:text-red-300"
      >
        {error}
      </div>
    );
  }

  if (!overview) return null;

  const { counts, operationalMonitors, pendingApprovals, modules, school } = overview;

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-pearl-950 via-pearl-900 to-slate-900 text-white rounded-2xl p-5 border border-pearl-800 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-200 text-[11px] font-semibold">
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              Super Admin
            </div>
            <h2 className="text-lg font-bold tracking-tight">
              {school?.name ?? 'School Administration'} ({school?.code ?? 'SCH'})
            </h2>
            <p className="text-xs text-pearl-100/80">
              Manage portals, permissions, approvals, and school modules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/dashboard/admin"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
            >
              Admin Portal
            </Link>
            <Link
              href="/dashboard/teacher"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
            >
              Teacher Portal
            </Link>
            <Link
              href="/dashboard/boarding"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
            >
              Boarding Portal
            </Link>
            <Link
              href="/dashboard/medical"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
            >
              Clinic Portal
            </Link>
            <Link
              href="/dashboard/parent"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-semibold"
            >
              Parent Portal
            </Link>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-300 font-bold"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>
      </div>

      {/* Command Tabs */}
      <div
        role="tablist"
        aria-label="Super Admin sections"
        className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2"
      >
        {(
          [
            ['OVERVIEW', 'Overview', ShieldCheck],
            [
              'APPROVALS',
              `Approvals (${pendingApprovals.totalCount})`,
              CheckSquare,
            ],
            ['ACCOUNTS', 'Accounts', Users],
            ['GOVERNANCE', 'Permissions & Modules', Sliders],
            ['ANALYTICS', 'Analytics', BarChart3],
            ['AUDIT_LOGS', 'Activity Log', Activity],
          ] as Array<
            [
              CommandTab,
              string,
              React.ComponentType<{
                className?: string;
                'aria-hidden'?: React.AriaAttributes['aria-hidden'];
              }>,
            ]
          >
        ).map(([tabKey, label, Icon]) => {
          const active = activeTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tabKey)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-pearl-800 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW & OPERATIONAL MONITORS TAB */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Students enrolled</span>
                <GraduationCap className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {counts.students.total}
              </div>
              <div className="text-[11px] text-slate-500">
                {counts.students.active} active &bull; {counts.students.suspended} suspended &bull;{' '}
                {counts.students.boarders} boarders / {counts.students.day} day
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Active staff</span>
                <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {counts.staff.active} / {counts.staff.total}
              </div>
              <div className="text-[11px] text-slate-500">
                {counts.staff.teaching} teachers &bull; {counts.staff.nonTeaching} non-teaching &bull;{' '}
                {counts.staff.admins} admins
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Parent accounts</span>
                <Building2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {counts.guardians.active} / {counts.guardians.total}
              </div>
              <div className="text-[11px] text-slate-500">
                {counts.guardians.suspended} suspended &bull;{' '}
                {pluralise(counts.guardians.activeInvites, 'open invite code')}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Fees collected</span>
                <Wallet className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatNairaFromKobo(operationalMonitors.totalCollectedKobo)}
              </div>
              <div className="text-[11px] text-slate-500">
                {formatNairaFromKobo(operationalMonitors.outstandingKobo)} unpaid across{' '}
                {pluralise(operationalMonitors.unpaidOrPartialInvoicesCount, 'invoice')}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  Operational status
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('APPROVALS')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                >
                  View approvals ({pendingApprovals.totalCount})
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Classroom attendance</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {operationalMonitors.todayClassPresentRate !== null
                      ? `${operationalMonitors.todayClassPresentRate}%`
                      : 'Not logged yet'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {operationalMonitors.offlineQueuedAttendance7d} synced offline (7d)
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Boarding &amp; exeats</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {operationalMonitors.overdueExeatsCount} overdue /{' '}
                    {operationalMonitors.activeExeatsCount} out
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Roll call:{' '}
                    {operationalMonitors.todayBoardingPresentRate !== null
                      ? `${operationalMonitors.todayBoardingPresentRate}% present`
                      : 'Pending'}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Sign-in alerts (7d)</div>
                  <div
                    className={`text-lg font-bold mt-0.5 ${
                      operationalMonitors.failedLogins7d > 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {operationalMonitors.failedLogins7d} failed
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Last 7 days sign-in activity
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>Recent activity</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('AUDIT_LOGS')}
                    className="inline-flex items-center gap-1 text-pearl-700 dark:text-pearl-300 font-semibold hover:underline"
                  >
                    View full log
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {operationalMonitors.recentAuditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 mr-2">
                          {getAuditActionLabel(log.action)}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">{log.summary}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">
                        {log.actorName} &bull; {formatDisplayTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Settings className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                School structure
              </h3>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <div className="text-slate-500">Departments</div>
                  <div className="text-base font-bold">{counts.structure.departments}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <div className="text-slate-500">Class arms</div>
                  <div className="text-base font-bold">{counts.structure.classArms}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <div className="text-slate-500">Subjects</div>
                  <div className="text-base font-bold">{counts.structure.subjects}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                  <div className="text-slate-500">Boarding houses</div>
                  <div className="text-base font-bold">{counts.structure.hostelHouses}</div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Modules ({modules.filter((m) => m.enabled).length} of {modules.length} active)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {modules.map((m) => (
                    <span
                      key={m.moduleKey}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                        m.enabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300'
                      }`}
                    >
                      {MODULE_SHORT_LABELS[m.moduleKey] ?? m.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 gap-2 text-xs">
                <Link
                  href="/dashboard/admin/settings"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>School settings</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/academics"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>Academics &amp; results</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/fees"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>Fees &amp; finance</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/announcements"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>Announcements</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/id-cards"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>
                    ID cards ({counts.idCards?.active ?? 0} active)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/gate-passes"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span>
                    Gate passes ({counts.gatePasses?.checkedOut ?? 0} out /{' '}
                    {counts.gatePasses?.overdue ?? 0} overdue)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/birthdays"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cake className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Birthdays ({counts.birthdays?.today ?? 0} today /{' '}
                    {counts.birthdays?.thisWeek ?? 0} wk)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/pta"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    PTA meetings ({counts.pta?.upcomingMeetings ?? 0} upcoming /{' '}
                    {counts.pta?.overdueActions ?? 0} overdue)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/inventory"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                    Lockers &amp; inventory ({counts.inventory?.assignedLockers ?? 0}/
                    {counts.inventory?.totalLockers ?? 0} lockers &bull;{' '}
                    {counts.inventory?.overdueItems ?? 0} overdue)
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/authority-stamps"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Stamp className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                    Authority stamps
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/dashboard/admin/medical"
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <HeartPulse className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                    Medical reports
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'APPROVALS' && (
        <SuperAdminApprovalsPanel
          pending={pendingApprovals}
          onActionCompleted={() => loadOverview()}
        />
      )}

      {activeTab === 'ACCOUNTS' && (
        <SuperAdminAccountsPanel onChanged={() => loadOverview()} />
      )}

      {activeTab === 'GOVERNANCE' && (
        <SuperAdminGovernancePanel onChanged={() => loadOverview()} />
      )}

      {activeTab === 'ANALYTICS' && (
        <SuperAdminAnalyticsPanel
          overview={overview}
          selectedSessionId={sessionFilter}
          selectedTermId={termFilter}
          onFilterChange={handleAnalyticsFilter}
        />
      )}

      {activeTab === 'AUDIT_LOGS' && <SuperAdminAuditLogsPanel />}
    </div>
  );
}
