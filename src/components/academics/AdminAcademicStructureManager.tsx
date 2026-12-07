'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

export function AdminAcademicStructureManager({
  sessions,
  classArms,
  subjects,
  teachers,
}: {
  sessions: Array<{ id: string; label: string }>;
  classArms: Array<{ id: string; label: string }>;
  subjects: Array<{ id: string; name: string; code: string | null }>;
  teachers: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [sessionLabel, setSessionLabel] = useState('');
  const [termSessionId, setTermSessionId] = useState(sessions[0]?.id ?? '');
  const [termLabel, setTermLabel] = useState('');
  const [termStart, setTermStart] = useState('2026-01-10');
  const [termEnd, setTermEnd] = useState('2026-04-10');

  const [armLabel, setArmLabel] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');

  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');

  const [assignArmId, setAssignArmId] = useState(classArms[0]?.id ?? '');
  const [assignSubjectId, setAssignSubjectId] = useState(subjects[0]?.id ?? '');
  const [assignTeacherId, setAssignTeacherId] = useState(teachers[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const postAction = async (
    payload: Record<string, unknown>,
    msg: string
  ): Promise<boolean> => {
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/academics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setFeedback(msg);
        router.refresh();
        return true;
      } else {
        setError(data?.error || 'Could not save academic settings. Try again.');
        return false;
      }
    } catch {
      setError('Could not connect while saving academic settings.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Academic structure and allocations
          </h2>
          <p className="text-xs text-slate-500">
            Create sessions, terms, class arms, and subject allocations.
          </p>
        </div>
        {feedback && (
          <span
            role="status"
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
          >
            {feedback}
          </span>
        )}
      </div>
      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Session and term */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Academic session and term
          </div>
          <div>
            <label
              htmlFor="aca-session-label"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Session name
            </label>
            <div className="flex gap-1.5">
              <input
                id="aca-session-label"
                type="text"
                placeholder="e.g. 2026/2027"
                value={sessionLabel}
                onChange={(e) => setSessionLabel(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <button
                type="button"
                disabled={busy || !sessionLabel.trim()}
                onClick={async () => {
                  const ok = await postAction(
                    { action: 'CREATE_SESSION', label: sessionLabel },
                    'Academic session created.'
                  );
                  if (ok) setSessionLabel('');
                }}
                className="px-2.5 py-1.5 rounded bg-pearl-800 text-white text-xs font-semibold whitespace-nowrap"
              >
                Add
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="aca-term-session"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Session
            </label>
            <select
              id="aca-term-session"
              value={termSessionId}
              onChange={(e) => setTermSessionId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="aca-term-label"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Term name
            </label>
            <input
              id="aca-term-label"
              type="text"
              placeholder="e.g. First Term"
              value={termLabel}
              onChange={(e) => setTermLabel(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label
                htmlFor="aca-term-start"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
              >
                Start date
              </label>
              <input
                id="aca-term-start"
                type="date"
                value={termStart}
                onChange={(e) => setTermStart(e.target.value)}
                className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
              />
            </div>
            <div>
              <label
                htmlFor="aca-term-end"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
              >
                End date
              </label>
              <input
                id="aca-term-end"
                type="date"
                value={termEnd}
                onChange={(e) => setTermEnd(e.target.value)}
                className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !termLabel.trim() || !termSessionId}
            onClick={async () => {
              const ok = await postAction(
                {
                  action: 'CREATE_TERM',
                  sessionId: termSessionId,
                  label: termLabel,
                  startDate: termStart,
                  endDate: termEnd,
                },
                'Term added to session.'
              );
              if (ok) setTermLabel('');
            }}
            className="w-full py-1.5 rounded bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold"
          >
            Add term
          </button>
        </div>

        {/* Create Class Arm */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Create class arm
          </div>
          <div>
            <label
              htmlFor="aca-arm-label"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Class arm
            </label>
            <input
              id="aca-arm-label"
              type="text"
              placeholder="e.g. JSS 2A"
              value={armLabel}
              onChange={(e) => setArmLabel(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="aca-form-teacher"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Form teacher
            </label>
            <select
              id="aca-form-teacher"
              value={formTeacherId}
              onChange={(e) => setFormTeacherId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">None assigned (optional)</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy || !armLabel.trim()}
            onClick={async () => {
              const ok = await postAction(
                {
                  action: 'CREATE_CLASS_ARM',
                  label: armLabel,
                  formTeacherId: formTeacherId || null,
                },
                'Class arm created.'
              );
              if (ok) setArmLabel('');
            }}
            className="w-full py-1.5 rounded bg-pearl-800 text-white text-xs font-semibold"
          >
            Create class arm
          </button>
        </div>

        {/* Create Subject */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Add subject
          </div>
          <div>
            <label
              htmlFor="aca-subject-name"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Subject name
            </label>
            <input
              id="aca-subject-name"
              type="text"
              placeholder="e.g. Biology"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="aca-subject-code"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Subject code
            </label>
            <input
              id="aca-subject-code"
              type="text"
              placeholder="e.g. BIO"
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={busy || !subjectName.trim()}
            onClick={async () => {
              const ok = await postAction(
                {
                  action: 'CREATE_SUBJECT',
                  name: subjectName,
                  code: subjectCode,
                },
                'Subject created.'
              );
              if (ok) {
                setSubjectName('');
                setSubjectCode('');
              }
            }}
            className="w-full py-1.5 rounded bg-pearl-800 text-white text-xs font-semibold"
          >
            Create subject
          </button>
        </div>

        {/* Assign Subject & Teacher */}
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Assign subject teacher
          </div>
          <div>
            <label
              htmlFor="aca-assign-arm"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Class arm
            </label>
            <select
              id="aca-assign-arm"
              value={assignArmId}
              onChange={(e) => setAssignArmId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {classArms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="aca-assign-subject"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Subject
            </label>
            <select
              id="aca-assign-subject"
              value={assignSubjectId}
              onChange={(e) => setAssignSubjectId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="aca-assign-teacher"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
            >
              Teacher
            </label>
            <select
              id="aca-assign-teacher"
              value={assignTeacherId}
              onChange={(e) => setAssignTeacherId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">Select teacher</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy || !assignArmId || !assignSubjectId}
            onClick={() =>
              postAction(
                {
                  action: 'ASSIGN_SUBJECT',
                  classArmId: assignArmId,
                  subjectId: assignSubjectId,
                  teacherId: assignTeacherId || null,
                },
                'Subject teacher assigned.'
              )
            }
            className="w-full py-1.5 rounded bg-pearl-800 text-white text-xs font-semibold"
          >
            Save allocation
          </button>
        </div>
      </div>
    </div>
  );
}
