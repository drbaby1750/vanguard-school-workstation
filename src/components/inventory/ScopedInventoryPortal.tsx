'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, KeyRound, Package, Paperclip, ShieldCheck, Upload } from 'lucide-react';
import {
  formatInvDate,
  inventoryBadgeClass,
  type InventoryDashboardPayload,
} from './inventory-ui-types';
import { StudentInventoryProfile } from './StudentInventoryProfile';
import { getStatusLabel } from '@/lib/ui-badges';

export function ScopedInventoryPortal({ mode }: { mode: 'BOARDING' | 'TEACHER' }) {
  const [data, setData] = useState<InventoryDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Boarding locker inspection form state
  const [inspLockerId, setInspLockerId] = useState('');
  const [inspCond, setInspCond] = useState('GOOD');
  const [inspFindings, setInspFindings] = useState('');
  const [inspMaint, setInspMaint] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch('/api/inventory');
    if (res.ok) {
      const json: InventoryDashboardPayload = await res.json();
      setData(json);
      setSelectedStudentId((prev) => prev || json.referenceData.students[0]?.id || '');
    } else {
      const err = await res.json().catch(() => ({}));
      setBanner({ type: 'error', msg: err.error || 'Access restricted.' });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
        Loading {mode === 'BOARDING' ? 'Boarding House' : 'Class'} Lockers &amp; Inventory...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
        {banner?.msg || 'Inventory portal is not enabled for your role.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {banner.msg}
        </div>
      )}

      {/* House / Class Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-semibold text-slate-500">Scoped lockers</p>
          <p className="text-xl font-bold mt-1 tabular-nums">{data.lockers.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-semibold text-slate-500">Active assignments</p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {data.assignments.filter((a) => a.status === 'ACTIVE').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-semibold text-slate-500">Outstanding items</p>
          <p className="text-xl font-bold text-sky-700 dark:text-sky-400 mt-1 tabular-nums">
            {data.allocations.filter((a) => a.remainingQty > 0).length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-semibold text-slate-500">Damage / loss cases</p>
          <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
            {data.damageReports.length}
          </p>
        </div>
      </div>

      {/* Lockers List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2 tabular-nums">
          <KeyRound className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          {mode === 'BOARDING' ? 'Boarding house lockers' : 'Class lockers'} ({data.lockers.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {data.lockers.map((lk) => (
            <div key={lk.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold">{lk.lockerNumber}</span>
                <span className={`px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(lk.status)}`}>
                  {getStatusLabel(lk.status)}
                </span>
              </div>
              <p className="text-slate-500">
                {lk.building} {lk.hostelHouse ? `• ${lk.hostelHouse.name}` : ''} • Condition: {getStatusLabel(lk.physicalCondition)}
              </p>
              {lk.assignments.length > 0 && (
                <p className="text-emerald-700 dark:text-emerald-400">
                  Holder: {lk.assignments.map((a) => `${a.student.firstName} ${a.student.lastName}`).join(', ')}
                </p>
              )}
            </div>
          ))}
          {data.lockers.length === 0 && (
            <p className="text-xs text-slate-500">No lockers assigned in your scope.</p>
          )}
        </div>
      </div>

      {/* Boarding Staff Structural Inspection Form */}
      {mode === 'BOARDING' && data.lockers.length > 0 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-3 text-xs text-sky-900 dark:text-sky-200 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{data.settings.inspectionPolicyNote}</span>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const res = await fetch('/api/inventory/inspections', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    lockerId: inspLockerId,
                    conditionObserved: inspCond,
                    findings: inspFindings,
                    maintenanceRequired: inspMaint,
                    policyAcknowledged: true,
                  }),
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok) {
                  setBanner({ type: 'error', msg: json.error || 'Failed to log inspection.' });
                  return;
                }
                setInspFindings('');
                setBanner({ type: 'success', msg: 'Logged boarding house locker inspection.' });
                await loadData();
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Inspect boarding house locker
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <select
                required
                aria-label="Select house locker"
                value={inspLockerId}
                onChange={(e) => setInspLockerId(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Select house locker *</option>
                {data.lockers.map((lk) => (
                  <option key={lk.id} value={lk.id}>{lk.lockerNumber} — {lk.building}</option>
                ))}
              </select>
              <select
                aria-label="Observed locker condition"
                value={inspCond}
                onChange={(e) => setInspCond(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="EXCELLENT">Excellent</option>
                <option value="GOOD">Good</option>
                <option value="FAIR">Fair</option>
                <option value="NEEDS_REPAIR">Needs repair</option>
                <option value="DAMAGED">Damaged</option>
              </select>
            </div>
            <textarea
              aria-label="Structural condition findings"
              required
              rows={2}
              value={inspFindings}
              onChange={(e) => setInspFindings(e.target.value)}
              placeholder="Structural condition findings..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={inspMaint} onChange={(e) => setInspMaint(e.target.checked)} />
                Flag maintenance needed
              </label>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
              >
                Record inspection
              </button>
            </div>
          </form>

          {data.inspections.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase text-slate-500">Recent house locker inspections</h4>
              {data.inspections.slice(0, 6).map((ins) => (
                <div key={ins.id} className="text-xs flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <div>
                    <strong>{ins.locker.lockerNumber}</strong> ({ins.conditionObserved.toLowerCase().replace(/_/g, ' ')}) — {ins.findings} • {formatInvDate(ins.inspectionDate)}
                    {ins.attachments.map((att) => (
                      <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-emerald-700 underline">
                        <Paperclip className="h-3 w-3" aria-hidden="true" /> {att.originalName}
                      </a>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1 border border-slate-300 dark:border-slate-600 px-2 py-1 rounded cursor-pointer">
                    <Upload className="h-3 w-3" aria-hidden="true" /> Photo
                    <input
                      type="file"
                      className="hidden"
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const fd = new FormData();
                        fd.append('scope', 'LOCKER_INSPECTION');
                        fd.append('inspectionId', ins.id);
                        fd.append('file', f);
                        await fetch('/api/inventory/attachments', { method: 'POST', body: fd });
                        await loadData();
                      }}
                    />
                  </label>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scoped Student Inventory Profile Lookup */}
      {data.referenceData.students.length > 0 && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3">
            <label
              htmlFor="scoped-inventory-student-select"
              className="text-xs font-bold flex items-center gap-1.5"
            >
              <Package className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Student locker and inventory profile
            </label>
            <select
              id="scoped-inventory-student-select"
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {data.referenceData.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.lastName} {s.firstName} ({s.regNumber} • {s.classArm.label})
                </option>
              ))}
            </select>
          </div>
          {selectedStudentId && <StudentInventoryProfile studentId={selectedStudentId} />}
        </div>
      )}
    </div>
  );
}
