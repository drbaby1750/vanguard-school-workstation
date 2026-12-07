'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import {
  formatDisplayDate,
  getAttendanceBadgeClass,
  getStatusLabel,
} from '@/lib/ui-badges';
import { useCurrentUser } from '@/lib/use-current-user';

interface AttendanceRow {
  id: string;
  date: string;
  status: string;
  recordedOffline: boolean;
  classArmSubjectId: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { id: string; label: string };
    hostelAssignment?: { house: { id: string; name: string } } | null;
  };
  classArmSubject?: {
    classArm: { label: string };
    subject: { name: string };
  } | null;
}

export default function AdminAttendancePage() {
  const { userName, schoolName } = useCurrentUser('School Admin');
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string }>>([]);
  const [hostelHouses, setHostelHouses] = useState<Array<{ id: string; name: string }>>([]);
  const [classArmId, setClassArmId] = useState('');
  const [hostelHouseId, setHostelHouseId] = useState('');
  const [mode, setMode] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (classArmId) params.set('classArmId', classArmId);
    if (hostelHouseId) params.set('hostelHouseId', hostelHouseId);
    if (mode) params.set('mode', mode);
    if (from) params.set('from', from);
    if (to) params.set('to', to);

    try {
      const res = await fetch(`/api/admin/attendance?${params.toString()}`);
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setRecords(data.records ?? []);
        setClassArms(data.classArms ?? []);
        setHostelHouses(data.hostelHouses ?? []);
      } else {
        setError(data?.error || 'Could not load attendance logs.');
      }
    } catch {
      setError('Could not connect while loading attendance logs.');
    }
    setLoading(false);
  }, [classArmId, hostelHouseId, mode, from, to]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchAttendance();
    });
    return () => {
      active = false;
    };
  }, [fetchAttendance]);

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={schoolName}
      title="Attendance"
      subtitle="Classroom and boarding attendance logs"
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-medium"
          >
            {error}
          </div>
        )}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label
              htmlFor="att-mode-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Type
            </label>
            <select
              id="att-mode-select"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All (classroom and boarding)</option>
              <option value="classroom">Classroom only</option>
              <option value="boarding">Boarding roll call only</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="att-class-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Class arm
            </label>
            <select
              id="att-class-select"
              value={classArmId}
              onChange={(e) => setClassArmId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All class arms</option>
              {classArms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="att-house-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Boarding house
            </label>
            <select
              id="att-house-select"
              value={hostelHouseId}
              onChange={(e) => setHostelHouseId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All boarding houses</option>
              {hostelHouses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="att-from-date"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              From date
            </label>
            <input
              id="att-from-date"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="att-to-date"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              To date
            </label>
            <input
              id="att-to-date"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Attendance log ({records.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Date</th>
                  <th className="px-5 py-3 font-semibold">Student</th>
                  <th className="px-5 py-3 font-semibold">Context</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Sync status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-500">
                      Loading attendance records...
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-500">
                      No matching attendance records found.
                    </td>
                  </tr>
                ) : (
                  records.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {formatDisplayDate(rec.date)}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                        {rec.student.firstName} {rec.student.lastName}{' '}
                        <span className="text-xs font-mono text-slate-500">
                          ({rec.student.regNumber})
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {rec.classArmSubject
                          ? `Classroom: ${rec.classArmSubject.classArm.label} — ${rec.classArmSubject.subject.name}`
                          : `Boarding roll call: ${rec.student.hostelAssignment?.house.name ?? 'Boarding house'}`}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getAttendanceBadgeClass(
                            rec.status
                          )}`}
                        >
                          {getStatusLabel(rec.status)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        {rec.recordedOffline ? (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 font-semibold">
                            Synced from offline
                          </span>
                        ) : (
                          <span className="text-slate-500">Online</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
