'use client';

import React, { useState } from 'react';
import { getStatusLabel } from '@/lib/ui-badges';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const;
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

interface TimetablePeriodItem {
  id: string;
  classArmSubjectId: string;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  room: string | null;
  classArmSubject: {
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
    teacher: { id: string; name: string } | null;
  };
}

export function TimetableGrid({
  initialPeriods,
  classArmSubjects,
  editable = false,
}: {
  initialPeriods: TimetablePeriodItem[];
  classArmSubjects: Array<{
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
    teacher: { id: string; name: string } | null;
  }>;
  editable?: boolean;
}) {
  const [periods, setPeriods] = useState<TimetablePeriodItem[]>(initialPeriods);
  const [classArmSubjectId, setClassArmSubjectId] = useState(
    classArmSubjects[0]?.id ?? ''
  );
  const [dayOfWeek, setDayOfWeek] = useState<string>('MONDAY');
  const [periodNumber, setPeriodNumber] = useState<number>(1);
  const startTime = '08:00';
  const endTime = '08:45';
  const [room, setRoom] = useState('Block A');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classArmSubjectId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/timetable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classArmSubjectId,
          dayOfWeek,
          periodNumber,
          startTime,
          endTime,
          room,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not schedule period.');
      } else if (data.period) {
        setPeriods((prev) => {
          const filtered = prev.filter((p) => p.id !== data.period.id);
          return [...filtered, data.period];
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {editable && (
        <form
          onSubmit={handleSaveSlot}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Schedule period
          </h2>
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
            <div className="sm:col-span-2">
              <label
                htmlFor="tt-subject-select"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Class arm and subject
              </label>
              <select
                id="tt-subject-select"
                value={classArmSubjectId}
                onChange={(e) => setClassArmSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {classArmSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.classArm.label} — {s.subject.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="tt-day-select"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Day
              </label>
              <select
                id="tt-day-select"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {getStatusLabel(d)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="tt-period-select"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Period
              </label>
              <select
                id="tt-period-select"
                value={periodNumber}
                onChange={(e) => setPeriodNumber(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {PERIODS.map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="tt-room-input"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Room
              </label>
              <input
                id="tt-room-input"
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g. Block A"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Assign period'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="p-3 border-b border-r border-slate-200 dark:border-slate-800 w-28 font-semibold">
                Day
              </th>
              {PERIODS.map((p) => (
                <th
                  key={p}
                  className="p-3 border-b border-slate-200 dark:border-slate-800 min-w-[130px] font-semibold"
                >
                  Period {p}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {DAYS.map((day) => (
              <tr key={day}>
                <td className="p-3 font-bold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-800">
                  {getStatusLabel(day)}
                </td>
                {PERIODS.map((periodNum) => {
                  const matches = periods.filter(
                    (item) =>
                      item.dayOfWeek === day && item.periodNumber === periodNum
                  );
                  return (
                    <td key={periodNum} className="p-2 align-top">
                      {matches.length === 0 ? (
                        <span className="text-slate-300 dark:text-slate-700">
                          —
                        </span>
                      ) : (
                        <div className="space-y-1.5">
                          {matches.map((m) => (
                            <div
                              key={m.id}
                              className="p-2 rounded-lg bg-pearl-50 dark:bg-pearl-950/60 border border-pearl-200 dark:border-pearl-800"
                            >
                              <div className="font-bold text-pearl-900 dark:text-pearl-200">
                                {m.classArmSubject.subject.name}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {m.classArmSubject.classArm.label}
                                {m.room ? ` • ${m.room}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
