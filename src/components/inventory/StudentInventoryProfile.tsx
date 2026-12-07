'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  History,
  KeyRound,
  Package,
} from 'lucide-react';
import { formatInvDate, inventoryBadgeClass } from './inventory-ui-types';
import { getStatusLabel } from '@/lib/ui-badges';

interface StudentInventoryProfilePayload {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    status: string;
    classArm: { label: string };
    hostelAssignment: {
      roomLabel: string;
      bedLabel: string;
      house: { name: string };
    } | null;
  };
  activeLockerAssignment: {
    id: string;
    keyTag: string | null;
    assignmentDate: string;
    expectedEndDate: string | null;
    assignmentReason: string | null;
    locker: {
      lockerNumber: string;
      lockerName: string | null;
      building: string;
      block: string | null;
      floor: string | null;
      roomOrLocation: string | null;
      physicalCondition: string;
      hostelHouse: { name: string } | null;
    };
  } | null;
  lockerHistory: Array<{
    id: string;
    status: string;
    assignmentDate: string;
    actualEndDate: string | null;
    endReason: string | null;
    locker: { lockerNumber: string; building: string };
    transferredToLocker: { lockerNumber: string; building: string } | null;
  }>;
  allocations: Array<{
    id: string;
    receiptNumber: string;
    quantityIssued: number;
    quantityReturned: number;
    quantityDamaged: number;
    quantityMissing: number;
    remainingQty: number;
    isOverdue: boolean;
    issueCondition: string;
    issueDate: string;
    expectedReturnDate: string | null;
    actualReturnDate: string | null;
    status: string;
    item: { name: string; assetReference: string | null; trackingType: string };
    category: { name: string };
  }>;
  damageReports: Array<{
    id: string;
    reportCode: string;
    reportType: string;
    reportedDate: string;
    reportedCondition: string;
    description: string;
    investigationStatus: string;
    resolution: string | null;
    item: { name: string; assetReference: string | null };
  }>;
  transactions: Array<{
    id: string;
    transactionType: string;
    quantity: number;
    notes: string | null;
    performedByName: string;
    transactionDate: string;
    item: { name: string };
  }>;
}

export function StudentInventoryProfile({ studentId }: { studentId: string }) {
  const [data, setData] = useState<StudentInventoryProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/students/${encodeURIComponent(studentId)}/inventory`);
    if (res.ok) {
      const json: StudentInventoryProfilePayload = await res.json();
      setData(json);
    } else {
      const err = await res.json().catch(() => ({}));
      setError(err.error || 'Unable to load student inventory profile.');
    }
    setLoading(false);
  }, [studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadProfile();
    });
    return () => {
      active = false;
    };
  }, [loadProfile]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs text-slate-500">
        Loading locker assignment &amp; student inventory profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-xs text-slate-500">
        {error || 'Student inventory profile is unavailable.'}
      </div>
    );
  }

  const outstanding = data.allocations.filter((a) => a.remainingQty > 0);
  const returned = data.allocations.filter((a) => a.remainingQty === 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Package className="h-4 w-4 text-emerald-700" />
            Locker &amp; School Property Inventory Profile
          </h2>
          <p className="text-xs text-slate-500">
            {data.student.firstName} {data.student.lastName} ({data.student.regNumber}) •{' '}
            {data.student.classArm.label} •{' '}
            {data.student.isBoarder && data.student.hostelAssignment
              ? `Boarder — ${data.student.hostelAssignment.house.name} (${data.student.hostelAssignment.roomLabel})`
              : data.student.isBoarder
                ? 'Boarding Student'
                : 'Day Student'}
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
            Outstanding Items: {outstanding.length}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
            Damage / Loss Cases: {data.damageReports.length}
          </span>
        </div>
      </div>

      {/* Active Locker & History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-emerald-700" /> Assigned Locker
          </h3>
          {data.activeLockerAssignment ? (
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold">
                  Locker {data.activeLockerAssignment.locker.lockerNumber}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(
                    data.activeLockerAssignment.locker.physicalCondition
                  )}`}
                >
                  {data.activeLockerAssignment.locker.physicalCondition}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Location: {data.activeLockerAssignment.locker.building}
                {data.activeLockerAssignment.locker.block
                  ? ` • Block ${data.activeLockerAssignment.locker.block}`
                  : ''}
                {data.activeLockerAssignment.locker.floor
                  ? ` • Floor ${data.activeLockerAssignment.locker.floor}`
                  : ''}
                {data.activeLockerAssignment.locker.roomOrLocation
                  ? ` • ${data.activeLockerAssignment.locker.roomOrLocation}`
                  : ''}
              </p>
              {data.activeLockerAssignment.locker.hostelHouse && (
                <p className="text-slate-500">
                  Boarding house: {data.activeLockerAssignment.locker.hostelHouse.name}
                </p>
              )}
              <p className="text-slate-500 tabular-nums">
                Assigned: {formatInvDate(data.activeLockerAssignment.assignmentDate)}
                {data.activeLockerAssignment.keyTag
                  ? ` • Key tag: ${data.activeLockerAssignment.keyTag}`
                  : ''}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No active locker assigned.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1.5 tabular-nums">
            <History className="h-3.5 w-3.5" aria-hidden="true" /> Locker assignment history ({data.lockerHistory.length})
          </h3>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {data.lockerHistory.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/40 px-2.5 py-1.5 rounded"
              >
                <span className="inline-flex flex-wrap items-center gap-1">
                  <strong>{h.locker.lockerNumber}</strong> ({h.locker.building})
                  {h.transferredToLocker && (
                    <span className="inline-flex items-center gap-1">
                      <ArrowRight className="h-3 w-3 inline text-slate-400" aria-hidden="true" />
                      Transferred to {h.transferredToLocker.lockerNumber}
                    </span>
                  )}
                </span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(h.status)}`}>
                  {getStatusLabel(h.status)}
                </span>
              </div>
            ))}
            {data.lockerHistory.length === 0 && (
              <p className="text-xs text-slate-500">No past or current locker records.</p>
            )}
          </div>
        </div>
      </div>

      {/* Currently Held vs Returned Items */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            <Archive className="h-3.5 w-3.5 text-sky-700" /> Outstanding Issued Property ({outstanding.length})
          </h3>
          <div className="space-y-2">
            {outstanding.map((al) => (
              <div key={al.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {al.item.name} (Rem: {al.remainingQty}/{al.quantityIssued})
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(
                      al.isOverdue ? 'OVERDUE' : al.status
                    )}`}
                  >
                    {al.isOverdue ? 'OVERDUE' : al.status}
                  </span>
                </div>
                <p className="text-slate-500 mt-0.5">
                  Receipt: {al.receiptNumber} • Issued: {formatInvDate(al.issueDate)} • Due:{' '}
                  {formatInvDate(al.expectedReturnDate)}
                </p>
              </div>
            ))}
            {outstanding.length === 0 && (
              <p className="text-xs text-slate-500">No outstanding school property held.</p>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" /> Returned &amp; Settled Items ({returned.length})
          </h3>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {returned.map((al) => (
              <div key={al.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{al.item.name}</span> ({al.quantityIssued} issued)
                  <p className="text-[11px] text-slate-500">
                    Settled: {formatInvDate(al.actualReturnDate)} • {al.receiptNumber}
                  </p>
                </div>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(al.status)}`}>
                  {getStatusLabel(al.status)}
                </span>
              </div>
            ))}
            {returned.length === 0 && (
              <p className="text-xs text-slate-500">No returned item history yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Damaged/Missing & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Damaged / Missing Item Reports ({data.damageReports.length})
          </h3>
          <div className="space-y-2">
            {data.damageReports.map((d) => (
              <div key={d.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {d.reportCode} — {d.item.name}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(d.investigationStatus)}`}>
                    {d.investigationStatus}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300">{d.description}</p>
              </div>
            ))}
            {data.damageReports.length === 0 && (
              <p className="text-xs text-slate-500">No damaged or missing property reports.</p>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Recent Inventory Transactions ({data.transactions.length})
          </h3>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {data.transactions.map((tx) => (
              <div key={tx.id} className="text-xs bg-slate-50 dark:bg-slate-800/40 px-2.5 py-1.5 rounded flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold">{tx.transactionType}</span>: {tx.item.name} ({tx.quantity})
                  {tx.notes ? <p className="text-[11px] text-slate-500 truncate">{tx.notes}</p> : null}
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">{formatInvDate(tx.transactionDate)}</span>
              </div>
            ))}
            {data.transactions.length === 0 && (
              <p className="text-xs text-slate-500">No inventory transactions recorded.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
