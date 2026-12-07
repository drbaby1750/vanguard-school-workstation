'use client';

import React, { useState } from 'react';
import {
  formatDisplayDate,
  getBehaviorBadgeClass,
  getStatusLabel,
} from '@/lib/ui-badges';

interface BehaviorLogItem {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  points: number;
  createdAt: string;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { id: string; label: string };
  };
  recordedBy: { id: string; name: string; role: string };
}

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  classArm: { id: string; label: string };
}

export function BehaviorLogManager({
  initialLogs,
  students,
  apiPath,
}: {
  initialLogs: BehaviorLogItem[];
  students: StudentOption[];
  apiPath: '/api/admin/behavior' | '/api/teacher/behavior';
}) {
  const [logs, setLogs] = useState<BehaviorLogItem[]>(initialLogs);
  const [studentId, setStudentId] = useState(students[0]?.id ?? '');
  const [type, setType] = useState<'MERIT' | 'DEMERIT' | 'INCIDENT'>('MERIT');
  const [category, setCategory] = useState('Academic Distinction');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [points, setPoints] = useState(5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !title.trim() || !description.trim()) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(apiPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          type,
          category,
          title,
          description,
          points: type === 'MERIT' ? Math.abs(points) : -Math.abs(points),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not record behaviour entry.');
      } else {
        setLogs((prev) => [data.log, ...prev]);
        setTitle('');
        setDescription('');
      }
    } catch {
      setError('Network error while logging behaviour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Log student behaviour
        </h2>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="beh-student"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Student
          </label>
          <select
            id="beh-student"
            required
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName} ({s.classArm.label})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="beh-type"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Type
            </label>
            <select
              id="beh-type"
              value={type}
              onChange={(e) =>
                setType(e.target.value as 'MERIT' | 'DEMERIT' | 'INCIDENT')
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="MERIT">Merit</option>
              <option value="DEMERIT">Demerit</option>
              <option value="INCIDENT">Incident</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="beh-points"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Points
            </label>
            <input
              id="beh-points"
              type="number"
              min={0}
              max={50}
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="beh-category"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Category
          </label>
          <input
            id="beh-category"
            type="text"
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Leadership, Punctuality, Dress code..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="beh-title"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Summary title
          </label>
          <input
            id="beh-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Brief title"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="beh-details"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Observation details
          </label>
          <textarea
            id="beh-details"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving || students.length === 0}
          className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save behaviour entry'}
        </button>
      </form>

      <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
            Behaviour register ({logs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Summary</th>
                <th className="px-5 py-3">Points</th>
                <th className="px-5 py-3">Logged by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-500">
                    No behaviour entries logged yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                      {log.student.firstName} {log.student.lastName}
                      <span className="block text-xs text-slate-500">
                        {log.student.classArm.label}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getBehaviorBadgeClass(
                          log.type
                        )}`}
                      >
                        {getStatusLabel(log.type)}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {log.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {log.category} &bull; {log.description}
                      </div>
                    </td>
                    <td className="px-5 py-3 font-bold tabular-nums">
                      {log.points > 0 ? `+${log.points}` : log.points}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {log.recordedBy.name}
                      <span className="block tabular-nums">
                        {formatDisplayDate(log.createdAt)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
