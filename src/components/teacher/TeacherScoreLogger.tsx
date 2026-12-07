'use client';

import React, { useEffect, useState } from 'react';
import { calculateGrade } from '@/lib/grading';
import { pluralise } from '@/lib/ui-badges';

interface SubjectOption {
  id: string;
  classArm: {
    id: string;
    label: string;
    students: Array<{
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
    }>;
  };
  subject: { id: string; name: string; code: string | null };
}

interface TermOption {
  id: string;
  label: string;
  session: { id: string; label: string };
}

interface ScoreRow {
  continuousScore: number;
  examScore: number;
  teacherComment: string;
}

export function TeacherScoreLogger({
  subjectAssignments,
  terms,
  caWeight,
  examWeight,
}: {
  subjectAssignments: SubjectOption[];
  terms: TermOption[];
  caWeight: number;
  examWeight: number;
}) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    subjectAssignments[0]?.id ?? ''
  );
  const [selectedTermId, setSelectedTermId] = useState<string>(
    terms[0]?.id ?? ''
  );
  const [scores, setScores] = useState<Record<string, ScoreRow>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeSubject = subjectAssignments.find(
    (s) => s.id === selectedSubjectId
  );
  const students = activeSubject?.classArm.students ?? [];

  useEffect(() => {
    if (!selectedSubjectId || !selectedTermId) return;
    let active = true;

    async function loadExistingScores() {
      setMessage(null);
      setError(null);
      try {
        const res = await fetch(
          `/api/teacher/results?classArmSubjectId=${encodeURIComponent(
            selectedSubjectId
          )}&termId=${encodeURIComponent(selectedTermId)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        const map: Record<string, ScoreRow> = {};
        for (const r of data.results ?? []) {
          map[r.studentId] = {
            continuousScore: Number(r.continuousScore ?? 0),
            examScore: Number(r.examScore ?? 0),
            teacherComment: r.teacherComment ?? '',
          };
        }
        setScores(map);
      } catch {
        // ignore
      }
    }

    loadExistingScores();
    return () => {
      active = false;
    };
  }, [selectedSubjectId, selectedTermId]);

  const updateRow = (studentId: string, patch: Partial<ScoreRow>) => {
    setScores((prev) => ({
      ...prev,
      [studentId]: {
        continuousScore: prev[studentId]?.continuousScore ?? 0,
        examScore: prev[studentId]?.examScore ?? 0,
        teacherComment: prev[studentId]?.teacherComment ?? '',
        ...patch,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubjectId || !selectedTermId || students.length === 0) return;

    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      const entries = students.map((s) => ({
        studentId: s.id,
        continuousScore: Number(scores[s.id]?.continuousScore ?? 0),
        examScore: Number(scores[s.id]?.examScore ?? 0),
        teacherComment: scores[s.id]?.teacherComment ?? '',
      }));

      const res = await fetch('/api/teacher/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classArmSubjectId: selectedSubjectId,
          termId: selectedTermId,
          entries,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not save scores.');
      } else {
        setMessage(
          `Saved scores for ${pluralise(data.savedCount, 'student')}. Results remain in draft until published by an administrator.`
        );
      }
    } catch {
      setError('Could not connect while saving scores.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            CA and exam scores
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Weighting: CA max {caWeight} &bull; Exam max {examWeight}
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || students.length === 0}
          className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save scores'}
        </button>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="score-subject-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Class arm and subject
            </label>
            <select
              id="score-subject-select"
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
              htmlFor="score-term-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Term
            </label>
            <select
              id="score-term-select"
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.session.label})
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}
        {message && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300"
          >
            {message}
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Student</th>
                <th className="px-4 py-2.5 w-28 font-semibold">CA (/{caWeight})</th>
                <th className="px-4 py-2.5 w-28 font-semibold">Exam (/{examWeight})</th>
                <th className="px-4 py-2.5 w-24 font-semibold">Total</th>
                <th className="px-4 py-2.5 w-20 font-semibold">Grade</th>
                <th className="px-4 py-2.5 font-semibold">Teacher comment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {students.map((student) => {
                const row = scores[student.id] ?? {
                  continuousScore: 0,
                  examScore: 0,
                  teacherComment: '',
                };
                const total = Number(
                  (
                    Number(row.continuousScore || 0) +
                    Number(row.examScore || 0)
                  ).toFixed(1)
                );
                const { grade } = calculateGrade(total);

                return (
                  <tr key={student.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {student.firstName} {student.lastName}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {student.regNumber}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={caWeight}
                        aria-label={`CA score for ${student.firstName} ${student.lastName}`}
                        value={row.continuousScore}
                        onChange={(e) =>
                          updateRow(student.id, {
                            continuousScore: Number(e.target.value),
                          })
                        }
                        className="w-24 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={examWeight}
                        aria-label={`Exam score for ${student.firstName} ${student.lastName}`}
                        value={row.examScore}
                        onChange={(e) =>
                          updateRow(student.id, {
                            examScore: Number(e.target.value),
                          })
                        }
                        className="w-24 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white tabular-nums">
                      {total}%
                    </td>
                    <td className="px-4 py-2.5 font-bold text-pearl-800 dark:text-pearl-300">
                      {grade}
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="text"
                        aria-label={`Comment for ${student.firstName} ${student.lastName}`}
                        placeholder="Optional comment"
                        value={row.teacherComment}
                        onChange={(e) =>
                          updateRow(student.id, {
                            teacherComment: e.target.value,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </form>
  );
}
