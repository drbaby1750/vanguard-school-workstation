'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Package } from 'lucide-react';
import { formatInvDate, inventoryBadgeClass } from '@/components/inventory/inventory-ui-types';
import { getStatusLabel } from '@/lib/ui-badges';

interface ParentInventoryPayload {
  lockerAssignments: Array<{
    id: string;
    keyTag: string | null;
    assignmentDate: string;
    expectedEndDate: string | null;
    locker: {
      lockerNumber: string;
      lockerName: string | null;
      building: string;
      block: string | null;
      floor: string | null;
      roomOrLocation: string | null;
      lockerType: string;
      physicalCondition: string;
      hostelHouse: { name: string } | null;
    };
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
    item: { name: string; assetReference: string | null };
    category: { name: string };
  }>;
  damageReports: Array<{
    id: string;
    reportCode: string;
    reportType: string;
    reportedDate: string;
    investigationStatus: string;
    resolution: string | null;
    item: { name: string };
  }>;
}

export function ParentInventorySection({ studentId }: { studentId: string }) {
  const [data, setData] = useState<ParentInventoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const loadWardInventory = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    const res = await fetch(
      `/api/parent/inventory?studentId=${encodeURIComponent(studentId)}`
    );
    if (res.ok) {
      const json: ParentInventoryPayload = await res.json();
      setData(json);
    } else {
      const err = await res.json().catch(() => ({}));
      setNotice(err.error || 'Locker and inventory records are unavailable.');
    }
    setLoading(false);
  }, [studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadWardInventory();
    });
    return () => {
      active = false;
    };
  }, [loadWardInventory]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
        Loading locker and inventory records...
      </div>
    );
  }

  if (notice || !data) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500"
      >
        {notice || 'No locker or inventory records available.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          Assigned lockers
        </h3>
        {data.lockerAssignments.map((a) => (
          <div key={a.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm">Locker {a.locker.lockerNumber}</span>
              <span className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(a.locker.physicalCondition)}`}>
                {getStatusLabel(a.locker.physicalCondition)}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              Location: {a.locker.building}
              {a.locker.roomOrLocation ? ` • ${a.locker.roomOrLocation}` : ''}
              {a.locker.hostelHouse ? ` • ${a.locker.hostelHouse.name}` : ''}
            </p>
            <p className="text-slate-500 tabular-nums">
              Assigned: {formatInvDate(a.assignmentDate)}
              {a.keyTag ? ` • Key tag: ${a.keyTag}` : ''}
            </p>
          </div>
        ))}
        {data.lockerAssignments.length === 0 && (
          <p className="text-xs text-slate-500">No school locker assigned to this child.</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
        <h3 className="text-sm font-bold flex items-center gap-2 tabular-nums">
          <Package className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          School property issued ({data.allocations.length})
        </h3>
        {data.allocations.map((al) => (
          <div key={al.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold">{al.item.name} ({al.category.name})</p>
              <p className="text-slate-500 tabular-nums">
                Receipt: {al.receiptNumber} • Qty: {al.quantityIssued} (Remaining: {al.remainingQty}) • Due: {formatInvDate(al.expectedReturnDate)}
              </p>
            </div>
            <span className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(al.isOverdue ? 'OVERDUE' : al.status)}`}>
              {getStatusLabel(al.isOverdue ? 'OVERDUE' : al.status)}
            </span>
          </div>
        ))}
        {data.allocations.length === 0 && (
          <p className="text-xs text-slate-500">No school property issued to this child.</p>
        )}
      </div>

      {data.damageReports.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h3 className="text-sm font-bold flex items-center gap-2 tabular-nums">
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Damaged / missing property ({data.damageReports.length})
          </h3>
          {data.damageReports.map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs flex items-center justify-between gap-2">
              <div>
                <p className="font-bold">{d.reportCode} — {d.item.name}</p>
                <p className="text-slate-500 tabular-nums">Reported: {formatInvDate(d.reportedDate)} {d.resolution ? `• ${d.resolution}` : ''}</p>
              </div>
              <span className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(d.investigationStatus)}`}>
                {getStatusLabel(d.investigationStatus)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
