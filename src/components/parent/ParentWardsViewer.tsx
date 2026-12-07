'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Cake,
  CalendarCheck,
  ClipboardCheck,
  CreditCard,
  DoorOpen,
  FileText,
  GraduationCap,
  HeartPulse,
  LayoutDashboard,
  Megaphone,
  Package,
  UserPlus,
  Users,
} from 'lucide-react';
import { ParentWardTabs } from '@/components/parent/ParentWardTabs';
import { LinkWardModal } from '@/components/parent/LinkWardModal';
import { ReportCardModal } from '@/components/academics/ReportCardModal';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';
import { ParentMedicalSection } from '@/components/parent/ParentMedicalSection';
import { ParentConductSection } from '@/components/parent/ParentConductSection';
import { ParentGatePassSection } from '@/components/parent/ParentGatePassSection';
import { ParentBirthdaySection } from '@/components/parent/ParentBirthdaySection';
import { ParentPtaSection } from '@/components/parent/ParentPtaSection';
import { ParentInventorySection } from '@/components/parent/ParentInventorySection';
import type { ReportCardSnapshot } from '@/lib/grading';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatNairaFromKobo,
  getAttendanceBadgeClass,
  getBehaviorBadgeClass,
  getStatusLabel,
  isExeatOverdue,
  pluralise,
} from '@/lib/ui-badges';

export type ParentSectionKey =
  | 'overview'
  | 'academics'
  | 'attendance'
  | 'fees'
  | 'boarding'
  | 'medical'
  | 'conduct'
  | 'gate_passes'
  | 'birthdays'
  | 'pta'
  | 'inventory'
  | 'announcements';

export interface ParentAnnouncementItem {
  id: string;
  title: string;
  body: string;
  classArmId: string | null;
  hostelHouseId: string | null;
  classArmLabel: string | null;
  hostelHouseName: string | null;
  authorName: string | null;
  createdAt: string;
}

export interface ParentWardRecord {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  dateOfBirth?: string;
  isBoarder: boolean;
  classArmId: string;
  classArm: { label: string };
  hostelAssignment?: {
    houseId?: string;
    roomLabel: string;
    bedLabel: string;
    house: { name: string };
  } | null;
  attendance: Array<{
    id: string;
    date: string;
    status: string;
    recordedOffline?: boolean;
    classArmSubjectId: string | null;
    subjectName?: string | null;
  }>;
  publishedSnapshots: Array<{
    resultId: string;
    termId?: string;
    termLabel: string;
    sessionLabel: string;
    publishedAt: string | null;
    snapshot: ReportCardSnapshot;
  }>;
  invoices: Array<{
    id: string;
    amountDue: number;
    createdAt?: string;
    term: { label: string; session?: { label: string } };
    payments: Array<{
      id: string;
      amountPaid: number;
      method: string;
      reference: string | null;
      recordedAt: string;
    }>;
  }>;
  exeats?: Array<{
    id: string;
    requestedBy: string;
    departedAt: string;
    expectedReturnAt: string;
    returnedAt: string | null;
    approvingStaffName: string;
  }>;
  behaviorLogs?: Array<{
    id: string;
    type: string;
    category: string;
    title: string;
    description: string;
    points: number;
    createdAt: string;
  }>;
  publishedMedicalCount?: number;
  publishedConductCount?: number;
  medicalRestricted?: boolean;
}

const SECTIONS: Array<{
  key: ParentSectionKey;
  label: string;
  icon: React.ComponentType<{
    className?: string;
    'aria-hidden'?: React.AriaAttributes['aria-hidden'];
  }>;
}> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'academics', label: 'Academics', icon: GraduationCap },
  { key: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { key: 'fees', label: 'Fees', icon: CreditCard },
  { key: 'boarding', label: 'Boarding', icon: BedDouble },
  { key: 'medical', label: 'Medical', icon: HeartPulse },
  { key: 'conduct', label: 'Conduct', icon: ClipboardCheck },
  { key: 'gate_passes', label: 'Gate Passes', icon: DoorOpen },
  { key: 'birthdays', label: 'Birthdays', icon: Cake },
  { key: 'pta', label: 'PTA', icon: Users },
  { key: 'inventory', label: 'Lockers & Inventory', icon: Package },
  { key: 'announcements', label: 'Announcements', icon: Megaphone },
];

export function ParentWardsViewer({
  wards,
  announcements = [],
  schoolName,
  gatePassEnabled = true,
  birthdaysEnabled = true,
  ptaEnabled = true,
  inventoryEnabled = false,
}: {
  wards: ParentWardRecord[];
  announcements?: ParentAnnouncementItem[];
  schoolName?: string;
  gatePassEnabled?: boolean;
  birthdaysEnabled?: boolean;
  ptaEnabled?: boolean;
  inventoryEnabled?: boolean;
}) {
  const [selectedWardId, setSelectedWardId] = useState<string>(
    wards[0]?.id ?? ''
  );
  const [activeSection, setActiveSection] = useState<ParentSectionKey>('overview');
  const [attendanceFilter, setAttendanceFilter] = useState<'ALL' | 'CLASS' | 'BOARDING'>('ALL');
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);

  const activeWard =
    wards.find((w) => w.id === selectedWardId) ?? wards[0];

  if (!activeWard) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          No children linked to your account yet.
        </p>
        <button
          type="button"
          onClick={() => setLinkModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Link child
        </button>
        <LinkWardModal
          open={linkModalOpen}
          onClose={() => setLinkModalOpen(false)}
        />
      </div>
    );
  }

  const termGroupMap = new Map<
    string,
    {
      key: string;
      termLabel: string;
      sessionLabel: string;
      items: ParentWardRecord['publishedSnapshots'];
    }
  >();
  for (const snap of activeWard.publishedSnapshots) {
    const key = snap.termId || `${snap.sessionLabel}::${snap.termLabel}`;
    const existing = termGroupMap.get(key);
    if (existing) {
      existing.items.push(snap);
    } else {
      termGroupMap.set(key, {
        key,
        termLabel: snap.termLabel,
        sessionLabel: snap.sessionLabel,
        items: [snap],
      });
    }
  }
  const termGroups = Array.from(termGroupMap.values());
  const activeTermGroup =
    termGroups.find((g) => g.key === selectedTermKey) ?? termGroups[0] ?? null;

  const fullName = `${activeWard.firstName} ${activeWard.lastName}`;
  const totalDue = activeWard.invoices.reduce((s, i) => s + i.amountDue, 0);
  const totalPaid = activeWard.invoices.reduce(
    (s, i) => s + i.payments.reduce((ps, p) => ps + p.amountPaid, 0),
    0
  );
  const balance = Math.max(totalDue - totalPaid, 0);

  const presentCount = activeWard.attendance.filter((a) => a.status === 'PRESENT').length;
  const lateCount = activeWard.attendance.filter((a) => a.status === 'LATE').length;
  const absentCount = activeWard.attendance.filter((a) => a.status === 'ABSENT').length;

  const wardAnnouncements = announcements.filter((a) => {
    if (!a.classArmId && !a.hostelHouseId) return true;
    if (a.classArmId && a.classArmId === activeWard.classArmId) return true;
    if (
      activeWard.isBoarder &&
      a.hostelHouseId &&
      a.hostelHouseId === activeWard.hostelAssignment?.houseId
    ) {
      return true;
    }
    return false;
  });

  const filteredAttendance = activeWard.attendance.filter((a) => {
    if (attendanceFilter === 'CLASS') return Boolean(a.classArmSubjectId);
    if (attendanceFilter === 'BOARDING') return !a.classArmSubjectId;
    return true;
  });

  const exeats = activeWard.exeats ?? [];

  return (
    <div className="space-y-5">
      {/* Multi-Ward Selector + Sibling Link Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <ParentWardTabs
            wards={wards}
            selectedWardId={activeWard.id}
            onSelectWard={setSelectedWardId}
          />
        </div>
        <button
          type="button"
          onClick={() => setLinkModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-pearl-400 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0"
        >
          <UserPlus className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          Link another child
        </button>
      </div>

      <LinkWardModal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
      />

      {/* Selected Child Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {fullName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeWard.regNumber} &bull; {activeWard.classArm.label} &bull;{' '}
              {activeWard.isBoarder
                ? `Boarder (${activeWard.hostelAssignment?.house.name ?? 'Assigned'}${
                    activeWard.hostelAssignment?.roomLabel
                      ? ` • ${activeWard.hostelAssignment.roomLabel}`
                      : ''
                  })`
                : 'Day student'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeWard.publishedSnapshots.length > 0 && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                View report card
              </button>
            )}
            <div
              className={`px-3.5 py-2 rounded-lg border text-right ${
                balance > 0
                  ? 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900'
                  : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Outstanding fees
              </div>
              <div
                className={`text-sm font-bold tabular-nums ${
                  balance > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatNairaFromKobo(balance)}
              </div>
            </div>
          </div>
        </div>

        {/* Parent Portal Section Bar */}
        <nav
          aria-label="Parent portal sections"
          className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto"
        >
          {SECTIONS.filter(
            (sec) =>
              (sec.key !== 'gate_passes' || gatePassEnabled) &&
              (sec.key !== 'birthdays' || birthdaysEnabled) &&
              (sec.key !== 'pta' || ptaEnabled) &&
              (sec.key !== 'inventory' || inventoryEnabled)
          ).map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.key;
            const badge =
              sec.key === 'medical' && (activeWard.publishedMedicalCount ?? 0) > 0
                ? activeWard.publishedMedicalCount
                : sec.key === 'conduct' && (activeWard.publishedConductCount ?? 0) > 0
                ? activeWard.publishedConductCount
                : sec.key === 'announcements' && wardAnnouncements.length > 0
                ? wardAnnouncements.length
                : null;

            return (
              <button
                key={sec.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(sec.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? 'bg-pearl-800 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{sec.label}</span>
                {badge !== null && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Section Body */}
        <div className="p-5">
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveSection('academics')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-pearl-500 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-slate-500">
                    Published results
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {pluralise(activeWard.publishedSnapshots.length, 'subject')}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-pearl-700 dark:text-pearl-300 font-medium">
                    View academics
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('attendance')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-pearl-500 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-slate-500">
                    Recent attendance
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {presentCount} present
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {lateCount} late &bull; {absentCount} absent
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('medical')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-pearl-500 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-slate-500">
                    Medical reports
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {pluralise(activeWard.publishedMedicalCount ?? 0, 'report')}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-pearl-700 dark:text-pearl-300 font-medium">
                    View medical
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('conduct')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-pearl-500 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-slate-500">
                    Conduct reports
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {pluralise(activeWard.publishedConductCount ?? 0, 'report')}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-pearl-700 dark:text-pearl-300 font-medium">
                    View conduct
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                    Latest published results
                  </h3>
                  {activeWard.publishedSnapshots.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Published results will appear here when released.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeWard.publishedSnapshots.slice(0, 4).map((item) => (
                        <div
                          key={item.resultId}
                          className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white">
                              {item.snapshot.subjectName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {item.termLabel} &bull; CA{' '}
                              {item.snapshot.continuousAssessment} + Exam{' '}
                              {item.snapshot.examScore}
                            </div>
                          </div>
                          <span className="text-sm font-bold text-pearl-800 dark:text-pearl-300 tabular-nums">
                            {item.snapshot.totalScore}% ({item.snapshot.grade})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                    Recent attendance &amp; behaviour
                  </h3>
                  <div className="space-y-2">
                    {activeWard.attendance.slice(0, 4).map((att) => (
                      <div
                        key={att.id}
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>
                          {formatDisplayDate(att.date)} &bull;{' '}
                          {att.subjectName ??
                            (att.classArmSubjectId ? 'Classroom' : 'Boarding roll call')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold border ${getAttendanceBadgeClass(
                            att.status
                          )}`}
                        >
                          {getStatusLabel(att.status)}
                        </span>
                      </div>
                    ))}
                    {(activeWard.behaviorLogs ?? []).slice(0, 3).map((log) => (
                      <div
                        key={log.id}
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <span>
                          <strong>{log.title}</strong> ({log.category})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold border ${getBehaviorBadgeClass(
                            log.type
                          )}`}
                        >
                          {getStatusLabel(log.type)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <DirectMessagePanel />
            </div>
          )}

          {activeSection === 'academics' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Published results
                  </h3>
                  <p className="text-xs text-slate-500">
                    Official published report cards.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {termGroups.length > 1 && (
                    <select
                      aria-label="Select academic term"
                      value={activeTermGroup?.key ?? ''}
                      onChange={(e) => setSelectedTermKey(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
                    >
                      {termGroups.map((g) => (
                        <option key={g.key} value={g.key}>
                          {g.termLabel} — {g.sessionLabel}
                        </option>
                      ))}
                    </select>
                  )}
                  {activeTermGroup && activeTermGroup.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
                    >
                      <FileText className="h-4 w-4" aria-hidden="true" />
                      Print / view {activeTermGroup.termLabel} report card
                    </button>
                  )}
                </div>
              </div>

              {!activeTermGroup || activeTermGroup.items.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  No published term results are available for {fullName} yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeTermGroup.items.map((item) => (
                    <div
                      key={item.resultId}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.snapshot.subjectName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.termLabel} &bull; {item.sessionLabel}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200 text-xs font-bold">
                          {item.snapshot.totalScore}% ({item.snapshot.grade})
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        Continuous Assessment: <strong>{item.snapshot.continuousAssessment}</strong>{' '}
                        &bull; Exam Score: <strong>{item.snapshot.examScore}</strong>
                      </div>
                      {item.snapshot.teacherComment && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 italic border-t border-slate-200 dark:border-slate-700 pt-2">
                          &ldquo;{item.snapshot.teacherComment}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'attendance' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Attendance &amp; roll-call history
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {presentCount} present &bull; {lateCount} late &bull; {absentCount} absent
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {(['ALL', 'CLASS', 'BOARDING'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={attendanceFilter === f}
                      onClick={() => setAttendanceFilter(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        attendanceFilter === f
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {f === 'ALL'
                        ? 'All'
                        : f === 'CLASS'
                        ? 'Classroom'
                        : 'Boarding roll call'}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAttendance.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  No attendance entries recorded for this filter.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAttendance.map((att) => (
                    <div
                      key={att.id}
                      className="px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatDisplayDate(att.date)}
                        </span>{' '}
                        <span className="text-slate-500">
                          &bull;{' '}
                          {att.subjectName
                            ? `Classroom (${att.subjectName})`
                            : att.classArmSubjectId
                            ? 'Classroom session'
                            : 'Boarding house roll call'}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-semibold border ${getAttendanceBadgeClass(
                          att.status
                        )}`}
                      >
                        {getStatusLabel(att.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'fees' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-medium text-slate-500">
                    Total billed
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatNairaFromKobo(totalDue)}
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20">
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Total paid
                  </div>
                  <div className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {formatNairaFromKobo(totalPaid)}
                  </div>
                </div>
                <div
                  className={`p-4 rounded-xl border ${
                    balance > 0
                      ? 'border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20'
                      : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-500">
                    Outstanding balance
                  </div>
                  <div
                    className={`mt-1 text-lg font-bold tabular-nums ${
                      balance > 0
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {formatNairaFromKobo(balance)}
                  </div>
                </div>
              </div>

              {activeWard.invoices.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  No fee invoices generated for {fullName} yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeWard.invoices.map((inv) => {
                    const invPaid = inv.payments.reduce((s, p) => s + p.amountPaid, 0);
                    const invBalance = Math.max(inv.amountDue - invPaid, 0);
                    return (
                      <div
                        key={inv.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {inv.term.label}
                              {inv.term.session?.label
                                ? ` • ${inv.term.session.label}`
                                : ''}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              Billed: {formatNairaFromKobo(inv.amountDue)} &bull; Paid:{' '}
                              {formatNairaFromKobo(invPaid)}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums ${
                              invBalance > 0
                                ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
                            }`}
                          >
                            {invBalance > 0
                              ? `Balance: ${formatNairaFromKobo(invBalance)}`
                              : 'Paid in full'}
                          </span>
                        </div>

                        {inv.payments.length > 0 && (
                          <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                            <div className="text-[11px] font-semibold text-slate-500">
                              Payment history
                            </div>
                            {inv.payments.map((p) => (
                              <div
                                key={p.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                              >
                                <span>
                                  {formatDisplayDate(p.recordedAt)} &bull;{' '}
                                  {p.method}
                                  {p.reference ? ` (Ref: ${p.reference})` : ''}
                                </span>
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {formatNairaFromKobo(p.amountPaid)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeSection === 'boarding' && (
            <div className="space-y-4">
              {!activeWard.isBoarder ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs text-slate-600 dark:text-slate-300">
                  <strong>{fullName}</strong> is currently enrolled as a{' '}
                  <strong>Day student</strong>. Boarding allocations and exeat
                  passes apply to boarding students only.
                </div>
              ) : (
                <>
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">
                        Boarding house
                      </div>
                      <div className="mt-1 font-bold text-slate-900 dark:text-white">
                        {activeWard.hostelAssignment?.house.name ?? 'Allocation pending'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">
                        Room &amp; bed
                      </div>
                      <div className="mt-1 font-bold text-slate-900 dark:text-white">
                        {activeWard.hostelAssignment
                          ? `${activeWard.hostelAssignment.roomLabel} • ${activeWard.hostelAssignment.bedLabel}`
                          : 'Unassigned'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-500">
                        Exeat passes logged
                      </div>
                      <div className="mt-1 font-bold text-slate-900 dark:text-white tabular-nums">
                        {exeats.length}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Boarding exeat history
                    </h3>
                    {exeats.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No exeats issued for {fullName}.
                      </p>
                    ) : (
                      exeats.map((ex) => {
                        const overdue = isExeatOverdue(
                          ex.returnedAt,
                          ex.expectedReturnAt
                        );
                        return (
                          <div
                            key={ex.id}
                            className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
                              overdue
                                ? 'bg-red-50/70 dark:bg-red-950/30 border-red-300 dark:border-red-900'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="space-y-0.5 tabular-nums">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                Requested by: {ex.requestedBy}
                              </div>
                              <div className="text-slate-500">
                                Approved by: {ex.approvingStaffName} &bull; Departed{' '}
                                {formatDisplayDateTime(ex.departedAt)}
                              </div>
                              <div className="text-slate-500">
                                Expected return:{' '}
                                {formatDisplayDateTime(ex.expectedReturnAt)}
                              </div>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-full font-semibold border ${
                                ex.returnedAt
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                  : overdue
                                  ? 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-300 dark:border-red-800'
                                  : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              }`}
                            >
                              {ex.returnedAt
                                ? `Returned ${formatDisplayDate(ex.returnedAt)}`
                                : getStatusLabel(overdue ? 'OVERDUE' : 'OUT')}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activeSection === 'medical' && (
            <ParentMedicalSection
              key={activeWard.id}
              studentId={activeWard.id}
              studentName={fullName}
              medicalRestricted={activeWard.medicalRestricted}
            />
          )}

          {activeSection === 'conduct' && (
            <ParentConductSection
              key={activeWard.id}
              studentId={activeWard.id}
              studentName={fullName}
            />
          )}

          {activeSection === 'gate_passes' && gatePassEnabled && (
            <ParentGatePassSection
              key={activeWard.id}
              studentId={activeWard.id}
              studentName={fullName}
              schoolName={schoolName}
            />
          )}

          {activeSection === 'birthdays' && birthdaysEnabled && (
            <ParentBirthdaySection key={activeWard.id} studentId={activeWard.id} />
          )}

          {activeSection === 'pta' && ptaEnabled && <ParentPtaSection />}

          {activeSection === 'inventory' && inventoryEnabled && (
            <ParentInventorySection key={activeWard.id} studentId={activeWard.id} />
          )}

          {activeSection === 'announcements' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Announcements for {fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  School notices and {activeWard.classArm.label} updates
                  {activeWard.hostelAssignment
                    ? ` & ${activeWard.hostelAssignment.house.name}`
                    : ''}
                  .
                </p>
              </div>

              {wardAnnouncements.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  No announcements for {fullName} at this time.
                </div>
              ) : (
                <div className="space-y-3">
                  {wardAnnouncements.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                          {item.title}
                        </h4>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                          {item.classArmLabel ??
                            item.hostelHouseName ??
                            'Whole school'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {item.body}
                      </p>
                      <div className="mt-2 text-[11px] text-slate-500 tabular-nums">
                        {formatDisplayDateTime(item.createdAt)}
                        {item.authorName ? ` • Posted by ${item.authorName}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ReportCardModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        schoolName={schoolName}
        studentName={fullName}
        regNumber={activeWard.regNumber}
        classArmLabel={activeWard.classArm.label}
        termLabel={activeTermGroup?.termLabel ?? 'First Term'}
        sessionLabel={
          activeTermGroup?.sessionLabel ?? '2025/2026 Academic Session'
        }
        snapshots={(activeTermGroup?.items ?? []).map((s) => s.snapshot)}
      />
    </div>
  );
}
