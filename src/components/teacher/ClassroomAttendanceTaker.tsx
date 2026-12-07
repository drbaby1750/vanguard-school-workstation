'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { getAttendanceBadgeClass, getStatusLabel, pluralise } from '@/lib/ui-badges';
import { useCurrentUser } from '@/lib/use-current-user';

interface SubjectOption {
  id: string;
  classArm: { id: string; label: string };
  subject: { id: string; name: string; code: string | null };
}

interface RosterStudent {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  isBoarder: boolean;
}

interface QueuedBatch {
  id: string;
  classArmSubjectId: string;
  classLabel: string;
  date: string;
  queuedAt: string;
  records: Array<{
    studentId: string;
    classArmSubjectId: string;
    date: string;
    status: 'PRESENT' | 'ABSENT' | 'LATE';
    recordedOffline: boolean;
  }>;
}

export function ClassroomAttendanceTaker({
  subjectAssignments,
  userId: propUserId,
}: {
  subjectAssignments: SubjectOption[];
  userId?: string;
}) {
  const currentUser = useCurrentUser('');
  const effectiveUserId = propUserId || currentUser.userId;
  const storageKey = effectiveUserId
    ? `pv_offline_classroom_attendance_queue_v2_${effectiveUserId}`
    : '';
  const draftKeyPrefix = effectiveUserId
    ? `pv_classroom_attendance_draft_v2_${effectiveUserId}_`
    : '';

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    subjectAssignments[0]?.id ?? ''
  );
  const [date, setDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [statuses, setStatuses] = useState<
    Record<string, 'PRESENT' | 'ABSENT' | 'LATE'>
  >({});
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<QueuedBatch[]>([]);
  const [loadingRoster, setLoadingRoster] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadQueueFromStorage = useCallback(() => {
    if (!storageKey) {
      setPendingQueue([]);
      return [];
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        setPendingQueue([]);
        return [];
      }
      const parsed = JSON.parse(raw) as QueuedBatch[];
      setPendingQueue(Array.isArray(parsed) ? parsed : []);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      setPendingQueue([]);
      return [];
    }
  }, [storageKey]);

  const flushOfflineQueue = useCallback(async () => {
    const queue = loadQueueFromStorage();
    if (!storageKey || queue.length === 0 || !navigator.onLine) return;

    setSubmitting(true);
    const remaining: QueuedBatch[] = [];
    let syncedBatches = 0;

    for (const batch of queue) {
      try {
        const res = await fetch('/api/teacher/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classArmSubjectId: batch.classArmSubjectId,
            date: batch.date,
            recordedOffline: true,
            records: batch.records,
          }),
        });
        if (res.ok) {
          syncedBatches++;
        } else {
          remaining.push(batch);
        }
      } catch {
        remaining.push(batch);
      }
    }

    localStorage.setItem(storageKey, JSON.stringify(remaining));
    setPendingQueue(remaining);
    setSubmitting(false);

    if (syncedBatches > 0) {
      setFeedback(
        `Synced ${pluralise(syncedBatches, 'offline attendance batch', 'offline attendance batches')}.`
      );
    }
  }, [loadQueueFromStorage, storageKey]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
      loadQueueFromStorage();
    });

    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue, loadQueueFromStorage]);

  useEffect(() => {
    if (!selectedSubjectId) return;
    let active = true;

    async function fetchRoster() {
      setLoadingRoster(true);
      setFeedback(null);
      const draftKey = draftKeyPrefix
        ? `${draftKeyPrefix}${selectedSubjectId}_${date}`
        : '';

      try {
        const res = await fetch(
          `/api/teacher/attendance/roster?classArmSubjectId=${encodeURIComponent(
            selectedSubjectId
          )}&date=${encodeURIComponent(date)}`
        );
        if (!res.ok) throw new Error('Failed to load roster');
        const data = await res.json();
        if (!active) return;

        const rosterList: RosterStudent[] = data.students ?? [];
        setStudents(rosterList);

        const initialMap: Record<string, 'PRESENT' | 'ABSENT' | 'LATE'> = {};
        for (const s of rosterList) {
          initialMap[s.id] = 'PRESENT';
        }
        for (const rec of data.existingRecords ?? []) {
          if (
            rec.status === 'PRESENT' ||
            rec.status === 'ABSENT' ||
            rec.status === 'LATE'
          ) {
            initialMap[rec.studentId] = rec.status;
          }
        }

        // Overlay any unsaved user-scoped local draft from localStorage
        const localDraft = draftKey ? localStorage.getItem(draftKey) : null;
        if (localDraft) {
          try {
            const parsed = JSON.parse(localDraft);
            Object.assign(initialMap, parsed);
          } catch {
            // ignore bad draft
          }
        }

        setStatuses(initialMap);
      } catch {
        // Offline fallback: restore cached user-scoped draft if available
        const localDraft = draftKey ? localStorage.getItem(draftKey) : null;
        if (localDraft) {
          try {
            setStatuses(JSON.parse(localDraft));
          } catch {
            // ignore
          }
        }
      } finally {
        if (active) setLoadingRoster(false);
      }
    }

    fetchRoster();
    return () => {
      active = false;
    };
  }, [selectedSubjectId, date, draftKeyPrefix]);

  const updateStudentStatus = (
    studentId: string,
    status: 'PRESENT' | 'ABSENT' | 'LATE'
  ) => {
    setStatuses((prev) => {
      const next = { ...prev, [studentId]: status };
      try {
        if (draftKeyPrefix) {
          localStorage.setItem(
            `${draftKeyPrefix}${selectedSubjectId}_${date}`,
            JSON.stringify(next)
          );
        }
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const markAllPresent = () => {
    const next: Record<string, 'PRESENT' | 'ABSENT' | 'LATE'> = {};
    for (const s of students) next[s.id] = 'PRESENT';
    setStatuses(next);
    try {
      if (draftKeyPrefix) {
        localStorage.setItem(
          `${draftKeyPrefix}${selectedSubjectId}_${date}`,
          JSON.stringify(next)
        );
      }
    } catch {
      // ignore
    }
  };

  const handleSubmit = async () => {
    if (!selectedSubjectId || students.length === 0) return;
    setFeedback(null);
    setSubmitting(true);

    const activeSubject = subjectAssignments.find(
      (s) => s.id === selectedSubjectId
    );
    const classLabel = activeSubject
      ? `${activeSubject.classArm.label} - ${activeSubject.subject.name}`
      : selectedSubjectId;

    const batchRecords = students.map((s) => ({
      studentId: s.id,
      classArmSubjectId: selectedSubjectId,
      date,
      status: statuses[s.id] ?? 'PRESENT',
      recordedOffline: !navigator.onLine,
    }));

    // 1. Write immediately to user-scoped localStorage first (FR9 Offline-First Contract)
    const draftKey = draftKeyPrefix
      ? `${draftKeyPrefix}${selectedSubjectId}_${date}`
      : '';
    if (draftKey) {
      localStorage.setItem(draftKey, JSON.stringify(statuses));
    }

    const queueBatch = () => {
      if (!storageKey) {
        setFeedback('Unable to save offline draft until your session loads.');
        return;
      }
      const current = loadQueueFromStorage().filter(
        (b) =>
          !(
            b.classArmSubjectId === selectedSubjectId &&
            b.date === date
          )
      );
      const nextQueue: QueuedBatch[] = [
        ...current,
        {
          id: `${selectedSubjectId}_${date}`,
          classArmSubjectId: selectedSubjectId,
          classLabel,
          date,
          queuedAt: new Date().toISOString(),
          records: batchRecords.map((r) => ({ ...r, recordedOffline: true })),
        },
      ];
      localStorage.setItem(storageKey, JSON.stringify(nextQueue));
      setPendingQueue(nextQueue);
      setFeedback(
        'Saved on this device (offline). Attendance will sync automatically when connection returns.'
      );
    };

    if (!navigator.onLine) {
      queueBatch();
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch('/api/teacher/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classArmSubjectId: selectedSubjectId,
          date,
          recordedOffline: false,
          records: batchRecords,
        }),
      });

      if (!res.ok) {
        queueBatch();
      } else {
        if (draftKey) {
          localStorage.removeItem(draftKey);
        }
        setFeedback(
          `Attendance saved and synced for ${pluralise(students.length, 'student')}.`
        );
      }
    } catch {
      queueBatch();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Classroom attendance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Saves offline and syncs automatically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
              isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
            }`}
          >
            {isOnline ? (
              <>
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                Online
              </>
            ) : (
              <>
                <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                Offline queue active
              </>
            )}
          </span>

          {pendingQueue.length > 0 && (
            <button
              type="button"
              onClick={flushOfflineQueue}
              disabled={!isOnline || submitting}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync {pendingQueue.length} queued
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="class-att-subject"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Class arm and subject
            </label>
            <select
              id="class-att-subject"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {subjectAssignments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.classArm.label} — {s.subject.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="class-att-date"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Date
            </label>
            <input
              id="class-att-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={markAllPresent}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              Mark all present
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || students.length === 0}
              className="flex-1 py-2 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
            >
              {submitting ? 'Saving...' : 'Save attendance'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        )}

        {loadingRoster ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Loading class roster...
          </div>
        ) : students.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No students enrolled in this class arm.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Reg No</th>
                  <th className="px-4 py-2.5 font-semibold">Student</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Mark attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {students.map((student) => {
                  const current = statuses[student.id] ?? 'PRESENT';
                  return (
                    <tr key={student.id}>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                        {student.regNumber}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                        {student.firstName} {student.lastName}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getAttendanceBadgeClass(
                            current
                          )}`}
                        >
                          {getStatusLabel(current)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                          {(['PRESENT', 'LATE', 'ABSENT'] as const).map(
                            (opt) => (
                              <button
                                key={opt}
                                type="button"
                                aria-pressed={current === opt}
                                onClick={() =>
                                  updateStudentStatus(student.id, opt)
                                }
                                className={`px-2.5 py-1 text-xs font-semibold transition-colors ${
                                  current === opt
                                    ? 'bg-pearl-800 text-white'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {getStatusLabel(opt)}
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
