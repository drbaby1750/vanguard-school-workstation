'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  Edit3,
  History,
  KeyRound,
  Package,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import {
  formatInvDate,
  inventoryBadgeClass,
  type InventoryDashboardPayload,
  type LockerAssignmentRecord,
  type LockerRecord,
} from './inventory-ui-types';
import {
  InventoryRecordsWorkspace,
  type InventoryTabKey,
} from './InventoryRecordsWorkspace';
import { StudentInventoryProfile } from './StudentInventoryProfile';
import { getStatusLabel } from '@/lib/ui-badges';

export function InventoryManager() {
  const [data, setData] = useState<InventoryDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<InventoryTabKey>('OVERVIEW');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Register Locker Form
  const [lkNumber, setLkNumber] = useState('');
  const [lkName, setLkName] = useState('');
  const [lkBuilding, setLkBuilding] = useState('Main Academic Block');
  const [lkBlock, setLkBlock] = useState('');
  const [lkFloor, setLkFloor] = useState('');
  const [lkRoom, setLkRoom] = useState('');
  const [lkHouseId, setLkHouseId] = useState('');
  const [lkType, setLkType] = useState('GENERAL');
  const [lkCondition, setLkCondition] = useState('GOOD');
  const [lkStatus, setLkStatus] = useState('AVAILABLE');
  const [lkMaintNotes, setLkMaintNotes] = useState('');

  // Edit Locker Modal
  const [editingLocker, setEditingLocker] = useState<LockerRecord | null>(null);
  const [editLkCond, setEditLkCond] = useState('GOOD');
  const [editLkStatus, setEditLkStatus] = useState('AVAILABLE');
  const [editLkNotes, setEditLkNotes] = useState('');
  const [historyLockerId, setHistoryLockerId] = useState<string | null>(null);

  // Locker Assignment Form + Transfer / End Modals
  const [asgLockerId, setAsgLockerId] = useState('');
  const [asgStudentId, setAsgStudentId] = useState('');
  const [asgKeyTag, setAsgKeyTag] = useState('');
  const [asgReason, setAsgReason] = useState('');
  const [asgExpectedEnd, setAsgExpectedEnd] = useState('');
  const [transferAsg, setTransferAsg] = useState<LockerAssignmentRecord | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [endingAsg, setEndingAsg] = useState<LockerAssignmentRecord | null>(null);
  const [endReason, setEndReason] = useState('');
  const [endCondition, setEndCondition] = useState('GOOD');

  // Student Inventory Profile selector
  const [profileStudentId, setProfileStudentId] = useState('');
  const [profileSearch, setProfileSearch] = useState('');

  const showBanner = useCallback((type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
  }, []);

  const fetchInventoryData = useCallback(async () => {
    const params = new URLSearchParams();
    if (houseFilter) params.set('hostelHouseId', houseFilter);
    if (statusFilter !== 'ALL') params.set('lockerStatus', statusFilter);
    if (search.trim()) params.set('search', search.trim());

    const res = await fetch(`/api/inventory?${params.toString()}`);
    if (res.ok) {
      const json: InventoryDashboardPayload = await res.json();
      setData(json);
      setProfileStudentId((prev) => prev || json.referenceData.students[0]?.id || '');
    } else {
      const err = await res.json().catch(() => ({}));
      showBanner('error', err.error || 'Failed to load locker & inventory workspace.');
    }
    setLoading(false);
  }, [houseFilter, statusFilter, search, showBanner]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchInventoryData();
    });
    return () => {
      active = false;
    };
  }, [fetchInventoryData]);

  const availableTabs = useMemo(() => {
    if (!data) return [];
    const p = data.permissions;
    const tabs: Array<{ key: InventoryTabKey; label: string; icon: React.ElementType }> = [
      { key: 'OVERVIEW', label: 'Overview', icon: Package },
      { key: 'LOCKERS', label: `Lockers (${data.lockers.length})`, icon: KeyRound },
    ];
    if (p.canViewLockers || p.canAssignLockers || p.canTransferLockers) {
      tabs.push({ key: 'ASSIGNMENTS', label: 'Locker Assignments', icon: Users });
      tabs.push({ key: 'STUDENT_PROFILE', label: 'Student Inventory', icon: Search });
    }
    if (p.canIssueInventory || p.canManageSettings) {
      tabs.push({ key: 'CATEGORIES', label: 'Categories', icon: Boxes });
    }
    if (p.canIssueInventory || p.canViewLockers) {
      tabs.push({ key: 'ISSUE', label: 'Issue Items', icon: Plus });
    }
    if (p.canReturnInventory || p.canViewLockers) {
      tabs.push({ key: 'RETURNS', label: 'Return Items', icon: ArchiveRestore });
    }
    if (p.canRecordDamage || p.canRecordMissing || p.canViewLockers) {
      tabs.push({ key: 'DAMAGED_MISSING', label: 'Damaged & Missing', icon: ShieldAlert });
    }
    if (p.canConductInspections || p.canViewLockers) {
      tabs.push({ key: 'INSPECTIONS', label: 'Inspections', icon: ClipboardCheck });
    }
    tabs.push({ key: 'HISTORY', label: 'History', icon: History });
    if (p.canViewReports) {
      tabs.push({ key: 'REPORTS', label: 'Reports', icon: BarChart3 });
    }
    if (p.canManageSettings) {
      tabs.push({ key: 'SETTINGS', label: 'Settings', icon: Settings });
    }
    return tabs;
  }, [data]);

  const filteredProfileStudents = useMemo(() => {
    if (!data) return [];
    const q = profileSearch.trim().toLowerCase();
    if (!q) return data.referenceData.students.slice(0, 80);
    return data.referenceData.students
      .filter((s) =>
        `${s.firstName} ${s.lastName} ${s.regNumber} ${s.classArm.label}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 80);
  }, [data, profileSearch]);

  async function apiCall(url: string, method: string, body: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showBanner('error', json.error || 'Operation failed.');
        return null;
      }
      await fetchInventoryData();
      return json;
    } finally {
      setBusy(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Loading Student Locker &amp; Inventory Management...
      </div>
    );
  }

  const perms = data.permissions;
  const stats = data.stats;
  const availableLockersForAssign = data.lockers.filter(
    (l) => l.status === 'AVAILABLE' || (data.settings.allowSharedLockers && l.status === 'ASSIGNED')
  );

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Lockers', value: stats.totalLockers, tone: 'text-slate-900 dark:text-white' },
          { label: 'Available / Assigned', value: `${stats.availableLockers} / ${stats.assignedLockers}`, tone: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'Maint / Damaged Lockers', value: `${stats.maintenanceLockers} / ${stats.damagedLockers}`, tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Outstanding / Overdue Items', value: `${stats.outstandingAllocations} / ${stats.overdueAllocations}`, tone: 'text-rose-700 dark:text-rose-400' },
          { label: 'Catalog Assets & Stock', value: stats.totalCatalogItems, tone: 'text-sky-700 dark:text-sky-400' },
          { label: 'Low Stock Items', value: stats.lowStockItems, tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Open Damage / Loss Cases', value: stats.openDamageMissing, tone: 'text-rose-700 dark:text-rose-400' },
          { label: 'Pending Inspections', value: stats.pendingInspections, tone: 'text-sky-700 dark:text-sky-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{kpi.label}</p>
            <p className={`text-xl font-bold mt-1 ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" aria-hidden="true" />
          <input
            aria-label="Search lockers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search locker number, building, room..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs"
          />
        </div>
        <select
          aria-label="Filter lockers by boarding house"
          value={houseFilter}
          onChange={(e) => setHouseFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="">All campus and boarding houses</option>
          {data.referenceData.hostelHouses.map((h) => (
            <option key={h.id} value={h.id}>{h.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter lockers by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All locker statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="ASSIGNED">Assigned</option>
          <option value="MAINTENANCE">Under maintenance</option>
          <option value="DAMAGED">Damaged</option>
          <option value="DECOMMISSIONED">Decommissioned</option>
        </select>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-700 pb-2">
        {availableTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                activeTab === t.key
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Overdue Student Property ({stats.overdueAllocations})
            </h3>
            <div className="space-y-2">
              {data.allocations.filter((a) => a.isOverdue).slice(0, 6).map((al) => (
                <div key={al.id} className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-2.5 text-xs">
                  <p className="font-bold">
                    {al.item.name} ({al.receiptNumber}) — {al.student.firstName} {al.student.lastName}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Due: {formatInvDate(al.expectedReturnDate)} • Remaining: {al.remainingQty}
                  </p>
                </div>
              ))}
              {stats.overdueAllocations === 0 && (
                <p className="text-xs text-slate-500">No overdue issued student items.</p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold">Recent Active Locker Allocations</h3>
            <div className="space-y-2">
              {data.assignments.filter((a) => a.status === 'ACTIVE').slice(0, 6).map((asg) => (
                <div key={asg.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 text-xs flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold flex flex-wrap items-center gap-1">
                      <span>{asg.locker.lockerNumber} ({asg.locker.building})</span>
                      <ArrowRight className="h-3 w-3 inline text-slate-400" aria-hidden="true" />
                      <span>{asg.student.firstName} {asg.student.lastName}</span>
                    </p>
                    <p className="text-slate-500">
                      {asg.classArmLabel} {asg.hostelHouseLabel ? `• ${asg.hostelHouseLabel}` : '• Day student'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(asg.status)}`}>
                    {getStatusLabel(asg.status)}
                  </span>
                </div>
              ))}
              {data.assignments.filter((a) => a.status === 'ACTIVE').length === 0 && (
                <p className="text-xs text-slate-500">No active locker assignments yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LOCKER MANAGEMENT */}
      {activeTab === 'LOCKERS' && (
        <div className="space-y-5">
          {perms.canRegisterLockers && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await apiCall('/api/inventory/lockers', 'POST', {
                  lockerNumber: lkNumber,
                  lockerName: lkName || undefined,
                  building: lkBuilding,
                  block: lkBlock || undefined,
                  floor: lkFloor || undefined,
                  roomOrLocation: lkRoom || undefined,
                  hostelHouseId: lkHouseId || undefined,
                  lockerType: lkType,
                  physicalCondition: lkCondition,
                  status: lkStatus,
                  maintenanceNotes: lkMaintNotes || undefined,
                });
                if (r) {
                  setLkNumber('');
                  setLkName('');
                  setLkMaintNotes('');
                  showBanner('success', `Registered locker ${r.locker?.lockerNumber ?? lkNumber}.`);
                }
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold">Register school locker</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <input
                  aria-label="Locker number"
                  required
                  value={lkNumber}
                  onChange={(e) => setLkNumber(e.target.value)}
                  placeholder="Locker number (e.g. L-101) *"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Locker name or reference"
                  value={lkName}
                  onChange={(e) => setLkName(e.target.value)}
                  placeholder="Name or reference (optional)"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Building"
                  required
                  value={lkBuilding}
                  onChange={(e) => setLkBuilding(e.target.value)}
                  placeholder="Building *"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <select
                  aria-label="Boarding house"
                  value={lkHouseId}
                  onChange={(e) => {
                    setLkHouseId(e.target.value);
                    if (e.target.value) setLkType('BOARDING_LOCKER');
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Academic / day campus (no boarding house)</option>
                  {data.referenceData.hostelHouses.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
                <input
                  aria-label="Block"
                  value={lkBlock}
                  onChange={(e) => setLkBlock(e.target.value)}
                  placeholder="Block (e.g. Wing A)"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Floor"
                  value={lkFloor}
                  onChange={(e) => setLkFloor(e.target.value)}
                  placeholder="Floor (e.g. Ground floor)"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Room or corridor location"
                  value={lkRoom}
                  onChange={(e) => setLkRoom(e.target.value)}
                  placeholder="Room or corridor location"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <select
                  aria-label="Locker type"
                  value={lkType}
                  onChange={(e) => setLkType(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="GENERAL">General locker</option>
                  <option value="DAY_LOCKER">Day student locker</option>
                  <option value="BOARDING_LOCKER">Boarding locker</option>
                  <option value="LAB_LOCKER">Lab locker</option>
                  <option value="SPORTS_LOCKER">Sports locker</option>
                </select>
                <select
                  aria-label="Physical condition"
                  value={lkCondition}
                  onChange={(e) => setLkCondition(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="EXCELLENT">Excellent</option>
                  <option value="GOOD">Good</option>
                  <option value="FAIR">Fair</option>
                  <option value="NEEDS_REPAIR">Needs repair</option>
                  <option value="DAMAGED">Damaged</option>
                </select>
                <select
                  aria-label="Initial locker status"
                  value={lkStatus}
                  onChange={(e) => setLkStatus(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="MAINTENANCE">Maintenance</option>
                  <option value="DAMAGED">Damaged</option>
                </select>
                <input
                  aria-label="Maintenance notes"
                  value={lkMaintNotes}
                  onChange={(e) => setLkMaintNotes(e.target.value)}
                  placeholder="Maintenance notes (optional)"
                  className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Register locker
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {data.lockers.map((lk) => (
              <div key={lk.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm">{lk.lockerNumber}</span>
                    {lk.lockerName && <span className="text-xs text-slate-600 dark:text-slate-300">({lk.lockerName})</span>}
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(lk.status)}`}>
                      {getStatusLabel(lk.status)}
                    </span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(lk.physicalCondition)}`}>
                      {getStatusLabel(lk.physicalCondition)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {lk.building}
                    {lk.block ? ` • ${lk.block}` : ''}
                    {lk.floor ? ` • ${lk.floor}` : ''}
                    {lk.roomOrLocation ? ` • ${lk.roomOrLocation}` : ''}
                    {lk.hostelHouse ? ` • Boarding: ${lk.hostelHouse.name}` : ' • General Campus'}
                  </p>
                  {lk.assignments.length > 0 && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      Assigned to: {lk.assignments.map((a) => `${a.student.firstName} ${a.student.lastName} (${a.classArmLabel})`).join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setHistoryLockerId(historyLockerId === lk.id ? null : lk.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                  >
                    History ({lk._count.assignments})
                  </button>
                  {perms.canEditLockers && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLocker(lk);
                        setEditLkCond(lk.physicalCondition);
                        setEditLkStatus(lk.status);
                        setEditLkNotes(lk.maintenanceNotes ?? '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Edit3 className="h-3 w-3" /> Edit / Maint
                    </button>
                  )}
                </div>

                {historyLockerId === lk.id && (
                  <div className="w-full pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 text-xs">
                    {data.assignments.filter((a) => a.lockerId === lk.id).map((h) => (
                      <div key={h.id} className="flex justify-between bg-slate-50 dark:bg-slate-800/40 px-2.5 py-1 rounded">
                        <span>{h.student.firstName} {h.student.lastName} ({h.classArmLabel}) — {h.status}</span>
                        <span className="text-slate-500">{formatInvDate(h.assignmentDate)}</span>
                      </div>
                    ))}
                    {data.assignments.filter((a) => a.lockerId === lk.id).length === 0 && (
                      <p className="text-slate-500">No assignments recorded on this locker yet.</p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LOCKER ASSIGNMENTS */}
      {activeTab === 'ASSIGNMENTS' && (
        <div className="space-y-5">
          {perms.canAssignLockers && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await apiCall('/api/inventory/locker-assignments', 'POST', {
                  lockerId: asgLockerId,
                  studentId: asgStudentId,
                  keyTag: asgKeyTag || undefined,
                  assignmentReason: asgReason || undefined,
                  expectedEndDate: asgExpectedEnd || undefined,
                });
                if (r) {
                  setAsgKeyTag('');
                  setAsgReason('');
                  showBanner('success', `Assigned locker ${r.assignment?.locker?.lockerNumber ?? ''}.`);
                }
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold">Assign available locker to student</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <select
                  aria-label="Select active student"
                  required
                  value={asgStudentId}
                  onChange={(e) => setAsgStudentId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Select active student *</option>
                  {data.referenceData.students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.lastName} {st.firstName} ({st.regNumber} • {st.classArm.label}
                      {st.isBoarder && st.hostelAssignment ? ` • ${st.hostelAssignment.house.name}` : ' • Day'})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Select available locker"
                  required
                  value={asgLockerId}
                  onChange={(e) => setAsgLockerId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Select available locker *</option>
                  {availableLockersForAssign.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.lockerNumber} — {l.building} ({l.hostelHouse?.name || 'Day/Campus'})
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Key tag or lock reference"
                  value={asgKeyTag}
                  onChange={(e) => setAsgKeyTag(e.target.value)}
                  placeholder="Key tag or lock ref (optional)"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Assignment reason"
                  value={asgReason}
                  onChange={(e) => setAsgReason(e.target.value)}
                  placeholder="Assignment reason (e.g. New term boarding storage)"
                  className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  type="date"
                  aria-label="Expected assignment end date"
                  value={asgExpectedEnd}
                  onChange={(e) => setAsgExpectedEnd(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Assign locker
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {data.assignments.map((asg) => (
              <div key={asg.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm">{asg.locker.lockerNumber}</span>
                    <span className="text-sm font-bold inline-flex items-center gap-1">
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {asg.student.firstName} {asg.student.lastName} ({asg.student.regNumber})
                    </span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(asg.status)}`}>
                      {getStatusLabel(asg.status)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {asg.classArmLabel} • {asg.locker.building} • Assigned: {formatInvDate(asg.assignmentDate)} by {asg.assignedByName}
                    {asg.actualEndDate ? ` • Ended: ${formatInvDate(asg.actualEndDate)}` : ''}
                    {asg.transferredToLocker ? ` • Transferred to ${asg.transferredToLocker.lockerNumber}` : ''}
                  </p>
                </div>

                {asg.status === 'ACTIVE' && (
                  <div className="flex gap-2">
                    {perms.canTransferLockers && (
                      <button
                        type="button"
                        onClick={() => {
                          setTransferAsg(asg);
                          setTransferTargetId('');
                          setTransferReason('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-300 text-sky-700 dark:text-sky-400 text-xs font-semibold"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" /> Transfer
                      </button>
                    )}
                    {perms.canAssignLockers && (
                      <button
                        type="button"
                        onClick={() => {
                          setEndingAsg(asg);
                          setEndReason('');
                          setEndCondition('GOOD');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400 text-xs font-semibold"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> End assignment
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STUDENT INVENTORY PROFILE LOOKUP */}
      {activeTab === 'STUDENT_PROFILE' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
            <input
              aria-label="Search student profile"
              value={profileSearch}
              onChange={(e) => setProfileSearch(e.target.value)}
              placeholder="Search student name, reg no, or class..."
              className="min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <select
              aria-label="Select student for inventory profile"
              value={profileStudentId}
              onChange={(e) => setProfileStudentId(e.target.value)}
              className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {filteredProfileStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.lastName} {st.firstName} ({st.regNumber} • {st.classArm.label})
                </option>
              ))}
            </select>
          </div>
          {profileStudentId && <StudentInventoryProfile studentId={profileStudentId} />}
        </div>
      )}

      {/* OTHER TABS */}
      <InventoryRecordsWorkspace
        activeTab={activeTab}
        data={data}
        onRefresh={fetchInventoryData}
        onBanner={showBanner}
      />

      {/* EDIT LOCKER MODAL */}
      {editingLocker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-edit-locker-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
            <h4 id="inv-edit-locker-title" className="text-sm font-bold">Update locker {editingLocker.lockerNumber}</h4>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Physical condition"
                value={editLkCond}
                onChange={(e) => setEditLkCond(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="EXCELLENT">Excellent</option>
                <option value="GOOD">Good</option>
                <option value="FAIR">Fair</option>
                <option value="NEEDS_REPAIR">Needs repair</option>
                <option value="DAMAGED">Damaged</option>
              </select>
              <select
                aria-label="Locker status"
                value={editLkStatus}
                onChange={(e) => setEditLkStatus(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="AVAILABLE">Available</option>
                <option value="ASSIGNED">Assigned</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="DAMAGED">Damaged</option>
                <option value="DECOMMISSIONED">Decommissioned</option>
              </select>
            </div>
            <textarea
              rows={2}
              aria-label="Maintenance notes"
              value={editLkNotes}
              onChange={(e) => setEditLkNotes(e.target.value)}
              placeholder="Maintenance / repair notes"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingLocker(null)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const r = await apiCall('/api/inventory/lockers', 'PATCH', {
                    id: editingLocker.id,
                    physicalCondition: editLkCond,
                    status: editLkStatus,
                    maintenanceNotes: editLkNotes,
                  });
                  if (r) {
                    setEditingLocker(null);
                    showBanner('success', `Updated locker ${editingLocker.lockerNumber}.`);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                Save locker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TRANSFER MODAL */}
      {transferAsg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-transfer-locker-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
            <h4 id="inv-transfer-locker-title" className="text-sm font-bold">
              Transfer {transferAsg.student.firstName} {transferAsg.student.lastName} from {transferAsg.locker.lockerNumber}
            </h4>
            <select
              aria-label="Target locker"
              value={transferTargetId}
              onChange={(e) => setTransferTargetId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Select target available locker *</option>
              {availableLockersForAssign
                .filter((l) => l.id !== transferAsg.lockerId)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.lockerNumber} — {l.building}
                  </option>
                ))}
            </select>
            <input
              aria-label="Transfer reason"
              value={transferReason}
              onChange={(e) => setTransferReason(e.target.value)}
              placeholder="Transfer reason (e.g. Room / house relocation)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferAsg(null)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !transferTargetId}
                onClick={async () => {
                  const r = await apiCall('/api/inventory/locker-assignments', 'PATCH', {
                    assignmentId: transferAsg.id,
                    action: 'TRANSFER',
                    targetLockerId: transferTargetId,
                    transferReason: transferReason || undefined,
                  });
                  if (r) {
                    setTransferAsg(null);
                    showBanner('success', 'Locker assignment transferred while preserving prior history.');
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold"
              >
                Confirm Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* END ASSIGNMENT MODAL */}
      {endingAsg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-locker-assignment-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
            <h4 id="end-locker-assignment-title" className="text-sm font-bold">
              End locker {endingAsg.locker.lockerNumber} assignment ({endingAsg.student.firstName} {endingAsg.student.lastName})
            </h4>
            <div>
              <label htmlFor="end-asg-condition" className="block text-xs font-medium mb-1">
                Return condition
              </label>
              <select
                id="end-asg-condition"
                value={endCondition}
                onChange={(e) => setEndCondition(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="GOOD">Returned in good condition</option>
                <option value="FAIR">Returned in fair condition</option>
                <option value="NEEDS_REPAIR">Needs repair (flags maintenance)</option>
                <option value="DAMAGED">Returned damaged</option>
              </select>
            </div>
            <div>
              <label htmlFor="end-asg-reason" className="block text-xs font-medium mb-1">
                Reason
              </label>
              <input
                id="end-asg-reason"
                value={endReason}
                onChange={(e) => setEndReason(e.target.value)}
                placeholder="e.g. End of session"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEndingAsg(null)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const r = await apiCall('/api/inventory/locker-assignments', 'PATCH', {
                    assignmentId: endingAsg.id,
                    action: 'END',
                    returnCondition: endCondition,
                    endReason: endReason || undefined,
                  });
                  if (r) {
                    setEndingAsg(null);
                    showBanner('success', 'Ended locker assignment cleanly.');
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
              >
                End Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
