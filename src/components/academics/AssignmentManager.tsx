'use client';

import React, { useState } from 'react';
import { formatDisplayDate, pluralise } from '@/lib/ui-badges';

interface AssignmentItem {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  totalPoints: number;
  term: { id: string; label: string };
  classArmSubject: {
    id: string;
    classArm: {
      id: string;
      label: string;
      students?: Array<{
        id: string;
        firstName: string;
        lastName: string;
        regNumber: string;
      }>;
    };
    subject: { id: string; name: string; code: string | null };
  };
  submissions: Array<{
    id: string;
    studentId: string;
    submissionText: string;
    grade: number | null;
    feedback: string | null;
    student?: {
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
    };
  }>;
}

export function AssignmentManager({
  initialAssignments,
  subjectAssignments,
  terms,
}: {
  initialAssignments: AssignmentItem[];
  subjectAssignments: Array<{
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
  }>;
  terms: Array<{ id: string; label: string; session: { label: string } }>;
}) {
  const [assignments, setAssignments] =
    useState<AssignmentItem[]>(initialAssignments);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [classArmSubjectId, setClassArmSubjectId] = useState(
    subjectAssignments[0]?.id ?? ''
  );
  const [termId, setTermId] = useState(terms[0]?.id ?? '');
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [totalPoints, setTotalPoints] = useState(100);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          classArmSubjectId,
          termId,
          dueDate,
          totalPoints,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.assignment) {
        setAssignments((prev) => [data.assignment, ...prev]);
        setTitle('');
        setDescription('');
      } else {
        setError(data?.error || 'Could not create assignment.');
      }
    } catch {
      setError('Could not connect while creating assignment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Create assignment
        </h2>

        {error && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="asg-subject-select"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Class arm and subject
          </label>
          <select
            id="asg-subject-select"
            value={classArmSubjectId}
            onChange={(e) => setClassArmSubjectId(e.target.value)}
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
            htmlFor="asg-term-select"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Term
          </label>
          <select
            id="asg-term-select"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.session.label})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="asg-title-input"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Assignment title
          </label>
          <input
            id="asg-title-input"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Factoring practice set"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="asg-due-date"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Due date
            </label>
            <input
              id="asg-due-date"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="asg-total-points"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Maximum marks
            </label>
            <input
              id="asg-total-points"
              type="number"
              min={1}
              max={100}
              value={totalPoints}
              onChange={(e) => setTotalPoints(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="asg-description-textarea"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Instructions
          </label>
          <textarea
            id="asg-description-textarea"
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving || subjectAssignments.length === 0}
          className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Create assignment'}
        </button>
      </form>

      <div className="lg:col-span-2 space-y-4">
        {assignments.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-xs text-slate-500">
            No assignments created yet.
          </div>
        ) : (
          assignments.map((a) => (
            <div
              key={a.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {a.title}
                </h3>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                  {a.classArmSubject.classArm.label} &bull;{' '}
                  {a.classArmSubject.subject.name}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Due {formatDisplayDate(a.dueDate)} &bull; Max {a.totalPoints} marks &bull;{' '}
                {pluralise(a.submissions.length, 'submission')}
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {a.description}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
