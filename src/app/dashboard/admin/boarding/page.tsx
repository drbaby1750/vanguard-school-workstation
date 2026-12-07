'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import {
  formatDisplayDateTime,
  getStatusLabel,
  isExeatOverdue,
  pluralise,
} from '@/lib/ui-badges';
import { useCurrentUser } from '@/lib/use-current-user';

export default function AdminBoardingPage() {
  const { userName, schoolName } = useCurrentUser('School Admin');
  const [houses, setHouses] = useState<
    Array<{
      id: string;
      name: string;
      assignments: Array<{
        id: string;
        roomLabel: string;
        bedLabel: string;
        student: {
          id: string;
          firstName: string;
          lastName: string;
          regNumber: string;
          medicalNotes: string | null;
          classArm: { label: string };
        };
      }>;
    }>
  >([]);
  const [boarders, setBoarders] = useState<
    Array<{
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
      classArm: { label: string };
    }>
  >([]);
  const [exeats, setExeats] = useState<
    Array<{
      id: string;
      requestedBy: string;
      departedAt: string;
      expectedReturnAt: string;
      returnedAt: string | null;
      student: { firstName: string; lastName: string; regNumber: string };
      approvingStaff: { name: string };
    }>
  >([]);
  const [studentId, setStudentId] = useState('');
  const [houseId, setHouseId] = useState('');
  const [roomLabel, setRoomLabel] = useState('Room 101');
  const [bedLabel, setBedLabel] = useState('Bed A1');
  const [newHouseName, setNewHouseName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/boarding/houses');
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setHouses(data.houses ?? []);
        setBoarders(data.boarders ?? []);
        setExeats(data.exeats ?? []);
        if (!studentId && data.boarders?.[0]?.id) setStudentId(data.boarders[0].id);
        if (!houseId && data.houses?.[0]?.id) setHouseId(data.houses[0].id);
      } else {
        setError(data?.error || 'Could not load boarding house data.');
      }
    } catch {
      setError('Network error while loading boarding house data.');
    }
  }, [houseId, studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const handleAssignBed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !houseId || !roomLabel || !bedLabel) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/boarding/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, houseId, roomLabel, bedLabel }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not assign room and bed.');
      } else {
        setNotice('Room and bed allocation saved.');
        await loadData();
      }
    } catch {
      setError('Network error while assigning room and bed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHouseName.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/boarding/houses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newHouseName }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not create boarding house.');
      } else {
        setNewHouseName('');
        setNotice('Boarding house created.');
        await loadData();
      }
    } catch {
      setError('Network error while creating boarding house.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReturned = async (exeatId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/boarding/exeats/${exeatId}/return`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not log exeat return.');
      } else {
        setNotice('Student return logged on exeat register.');
        await loadData();
      }
    } catch {
      setError('Network error while logging exeat return.');
    }
  };

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={schoolName}
      title="Boarding & Exeats"
      subtitle="Boarding houses, beds, exeats and welfare"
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
        {notice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium"
          >
            {notice}
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleAssignBed}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Allocate room and bed
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="board-student"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Boarder
                </label>
                <select
                  id="board-student"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {boarders.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.firstName} {b.lastName} ({b.classArm.label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="board-house"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Boarding house
                </label>
                <select
                  id="board-house"
                  value={houseId}
                  onChange={(e) => setHouseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="board-room"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Room
                </label>
                <input
                  id="board-room"
                  type="text"
                  required
                  value={roomLabel}
                  onChange={(e) => setRoomLabel(e.target.value)}
                  placeholder="Room 104"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="board-bed"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Bed
                </label>
                <input
                  id="board-bed"
                  type="text"
                  required
                  value={bedLabel}
                  onChange={(e) => setBedLabel(e.target.value)}
                  placeholder="Bed B2"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              Assign room and bed
            </button>
          </form>

          <form
            onSubmit={handleCreateHouse}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Create boarding house
            </h2>
            <div>
              <label
                htmlFor="board-new-house"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                House name
              </label>
              <div className="flex gap-2">
                <input
                  id="board-new-house"
                  type="text"
                  required
                  value={newHouseName}
                  onChange={(e) => setNewHouseName(e.target.value)}
                  placeholder="e.g., Sapphire House (Girls Boarding)"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
                >
                  Create house
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {houses.map((house) => (
            <div
              key={house.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  {house.name}
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {pluralise(house.assignments.length, 'bed')} allocated
                </span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {house.assignments.map((a) => (
                  <div key={a.id} className="p-4 text-xs space-y-1">
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span>
                        {a.student.firstName} {a.student.lastName} (
                        {a.student.classArm.label})
                      </span>
                      <span className="text-pearl-700 dark:text-pearl-300">
                        {a.roomLabel} &bull; {a.bedLabel}
                      </span>
                    </div>
                    {a.student.medicalNotes && (
                      <div className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded">
                        Confidential medical note: {a.student.medicalNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Exeat register &amp; return verification
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-5 py-3">Boarder</th>
                  <th className="px-5 py-3">Requested by</th>
                  <th className="px-5 py-3">Approving staff</th>
                  <th className="px-5 py-3">Expected return</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {exeats.map((ex) => {
                  const overdue = isExeatOverdue(
                    ex.returnedAt,
                    ex.expectedReturnAt
                  );
                  return (
                    <tr
                      key={ex.id}
                      className={
                        overdue ? 'bg-red-50/70 dark:bg-red-950/25' : undefined
                      }
                    >
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                        {ex.student.firstName} {ex.student.lastName}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {ex.requestedBy}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {ex.approvingStaff.name}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {formatDisplayDateTime(ex.expectedReturnAt)}
                      </td>
                      <td className="px-5 py-3">
                        {ex.returnedAt ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {getStatusLabel('RETURNED')}
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${
                              overdue
                                ? 'bg-red-100 text-red-800 border-red-300'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {getStatusLabel(overdue ? 'OVERDUE' : 'OUT')}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {!ex.returnedAt && (
                          <button
                            type="button"
                            onClick={() => handleMarkReturned(ex.id)}
                            className="px-2.5 py-1 rounded bg-pearl-800 text-white text-xs font-semibold"
                          >
                            Log return
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
