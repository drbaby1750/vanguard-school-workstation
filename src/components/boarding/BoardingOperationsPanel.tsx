'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import {
  formatDisplayDateTime,
  getAttendanceBadgeClass,
  getStatusLabel,
  isExeatOverdue,
  pluralise,
} from '@/lib/ui-badges';
import { useCurrentUser } from '@/lib/use-current-user';

interface BoarderAssignment {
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
}

interface ExeatItem {
  id: string;
  requestedBy: string;
  departedAt: string;
  expectedReturnAt: string;
  returnedAt: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
  };
  approvingStaff: { name: string };
}

export function BoardingOperationsPanel({
  houseId,
  houseName,
  userId: propUserId,
  initialAssignments,
  initialExeats,
}: {
  houseId: string;
  houseName: string;
  userId?: string;
  initialAssignments: BoarderAssignment[];
  initialExeats: ExeatItem[];
}) {
  const currentUser = useCurrentUser('');
  const effectiveUserId = propUserId || currentUser.userId;
  const rollCallQueueKey = effectiveUserId
    ? `pv_offline_boarding_rollcall_queue_v2_${effectiveUserId}`
    : '';

  const [assignments] = useState<BoarderAssignment[]>(initialAssignments);
  const [exeats, setExeats] = useState<ExeatItem[]>(initialExeats);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [statuses, setStatuses] = useState<
    Record<string, 'PRESENT' | 'ABSENT' | 'LATE'>
  >(() => {
    const map: Record<string, 'PRESENT' | 'ABSENT' | 'LATE'> = {};
    for (const a of initialAssignments) map[a.student.id] = 'PRESENT';
    return map;
  });
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [exeatError, setExeatError] = useState<string | null>(null);

  const [studentId, setStudentId] = useState(
    initialAssignments[0]?.student.id ?? ''
  );
  const [requestedBy, setRequestedBy] = useState('');
  const [expectedReturnAt, setExpectedReturnAt] = useState(() =>
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16)
  );
  const [saving, setSaving] = useState(false);

  const flushRollCallQueue = useCallback(async () => {
    if (!rollCallQueueKey) return;
    try {
      const raw = localStorage.getItem(rollCallQueueKey);
      if (!raw || !navigator.onLine) return;
      const queue = JSON.parse(raw) as Array<{
        houseId: string;
        date: string;
        records: Array<{
          studentId: string;
          date: string;
          status: string;
          recordedOffline: boolean;
        }>;
      }>;
      if (!Array.isArray(queue) || queue.length === 0) return;

      const remaining = [];
      for (const batch of queue) {
        try {
          const res = await fetch('/api/boarding/attendance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              houseId: batch.houseId,
              date: batch.date,
              recordedOffline: true,
              records: batch.records,
            }),
          });
          if (!res.ok) remaining.push(batch);
        } catch {
          remaining.push(batch);
        }
      }
      localStorage.setItem(rollCallQueueKey, JSON.stringify(remaining));
      setQueuedCount(remaining.length);
    } catch {
      // ignore
    }
  }, [rollCallQueueKey]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
      if (!rollCallQueueKey) {
        setQueuedCount(0);
        return;
      }
      try {
        const q = JSON.parse(localStorage.getItem(rollCallQueueKey) || '[]');
        setQueuedCount(Array.isArray(q) ? q.length : 0);
      } catch {
        setQueuedCount(0);
      }
    });

    const onOnline = () => {
      setIsOnline(true);
      flushRollCallQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushRollCallQueue, rollCallQueueKey]);

  const handleSaveRollCall = async () => {
    setSaving(true);
    setFeedback(null);
    const records = assignments.map((a) => ({
      studentId: a.student.id,
      date,
      status: statuses[a.student.id] ?? 'PRESENT',
      recordedOffline: !navigator.onLine,
    }));

    const enqueueOffline = () => {
      if (!rollCallQueueKey) return;
      try {
        const prev = JSON.parse(
          localStorage.getItem(rollCallQueueKey) || '[]'
        );
        const next = [
          ...(Array.isArray(prev) ? prev : []),
          {
            houseId,
            date,
            records: records.map((r) => ({ ...r, recordedOffline: true })),
          },
        ];
        localStorage.setItem(rollCallQueueKey, JSON.stringify(next));
        setQueuedCount(next.length);
        setFeedback('Saved roll call on this device. It will sync automatically online.');
      } catch {
        // ignore
      }
    };

    if (!navigator.onLine) {
      enqueueOffline();
      setSaving(false);
      return;
    }

    try {
      const res = await fetch('/api/boarding/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          houseId,
          date,
          recordedOffline: false,
          records,
        }),
      });
      if (res.ok) {
        setFeedback(`Daily roll call saved for ${houseName}.`);
      } else {
        enqueueOffline();
      }
    } catch {
      enqueueOffline();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateExeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !requestedBy.trim() || !expectedReturnAt) return;
    setSaving(true);
    setExeatError(null);
    try {
      const res = await fetch('/api/boarding/exeats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          requestedBy,
          departedAt: new Date().toISOString(),
          expectedReturnAt: new Date(expectedReturnAt).toISOString(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.exeat) {
        setExeats((prev) => [data.exeat, ...prev]);
        setRequestedBy('');
      } else {
        setExeatError(data?.error || 'Could not log exeat.');
      }
    } catch {
      setExeatError('Network error while logging exeat.');
    } finally {
      setSaving(false);
    }
  };

  const handleReturnExeat = async (id: string) => {
    setExeatError(null);
    try {
      const res = await fetch(`/api/boarding/exeats/${id}/return`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.exeat) {
        setExeats((prev) => prev.map((e) => (e.id === id ? data.exeat : e)));
      } else {
        setExeatError(data?.error || 'Could not log exeat return.');
      }
    } catch {
      setExeatError('Network error while logging exeat return.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Daily Boarding Roll Call (Offline-First) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Daily roll call &amp; welfare ({houseName})
            </h2>
            <p className="text-xs text-slate-500">
              Works offline and syncs on reconnect.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> Online
                </>
              ) : (
                <>
                  <CloudOff className="h-3.5 w-3.5" aria-hidden="true" /> Offline
                </>
              )}
            </span>
            {queuedCount > 0 && (
              <button
                type="button"
                onClick={flushRollCallQueue}
                title={`Sync ${pluralise(queuedCount, 'queued roll call')}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-semibold tabular-nums"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Sync ({queuedCount})
              </button>
            )}
            <label htmlFor="rollcall-date" className="sr-only">
              Roll call date
            </label>
            <input
              id="rollcall-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <button
              type="button"
              onClick={handleSaveRollCall}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              Save roll call
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className="m-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-200"
          >
            {feedback}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-5 py-3">Boarder</th>
                <th className="px-5 py-3">Room / bed</th>
                <th className="px-5 py-3">Medical notes (confidential)</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {assignments.map((row) => {
                const st = statuses[row.student.id] ?? 'PRESENT';
                return (
                  <tr key={row.id}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                      {row.student.firstName} {row.student.lastName}
                      <span className="block text-xs text-slate-500">
                        {row.student.regNumber} &bull; {row.student.classArm.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {row.roomLabel} &bull; {row.bedLabel}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {row.student.medicalNotes ? (
                        <span className="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200">
                          {row.student.medicalNotes}
                        </span>
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${getAttendanceBadgeClass(
                          st
                        )}`}
                      >
                        {getStatusLabel(st)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                        {(['PRESENT', 'LATE', 'ABSENT'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={st === opt}
                            onClick={() =>
                              setStatuses((prev) => ({
                                ...prev,
                                [row.student.id]: opt,
                              }))
                            }
                            className={`px-2 py-1 text-xs font-semibold ${
                              st === opt
                                ? 'bg-pearl-800 text-white'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {getStatusLabel(opt)}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {assignments.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-500">
                    No boarders assigned to this house yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exeat Request & Return Management */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleCreateExeat}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Approve &amp; log exeat
          </h2>
          <p className="text-xs text-slate-500">
            Your account is recorded as the approving staff member.
          </p>
          {exeatError && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {exeatError}
            </div>
          )}
          <div>
            <label
              htmlFor="exeat-student"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Boarder
            </label>
            <select
              id="exeat-student"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {assignments.map((a) => (
                <option key={a.student.id} value={a.student.id}>
                  {a.student.firstName} {a.student.lastName} ({a.roomLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="exeat-requested-by"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Requested by
            </label>
            <input
              id="exeat-requested-by"
              type="text"
              required
              placeholder="e.g., Chief Balogun — Father"
              value={requestedBy}
              onChange={(e) => setRequestedBy(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="exeat-expected-return"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Expected return
            </label>
            <input
              id="exeat-expected-return"
              type="datetime-local"
              required
              value={expectedReturnAt}
              onChange={(e) => setExpectedReturnAt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
          >
            Approve &amp; sign out
          </button>
        </form>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              House exeat log &amp; overdue alerts
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Requested by</th>
                  <th className="px-4 py-3">Expected return</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Return</th>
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
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {ex.student.firstName} {ex.student.lastName}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {ex.requestedBy}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatDisplayDateTime(ex.expectedReturnAt)}
                      </td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3 text-right">
                        {!ex.returnedAt && (
                          <button
                            type="button"
                            onClick={() => handleReturnExeat(ex.id)}
                            className="px-2.5 py-1 rounded bg-pearl-800 text-white text-xs font-semibold"
                          >
                            Log return
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {exeats.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">
                      No exeat records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
