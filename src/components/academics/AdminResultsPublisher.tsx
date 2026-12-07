'use client';

import React, { useState } from 'react';
import { CheckCircle2, Eye, Send } from 'lucide-react';
import { calculateGrade, parseSnapshotJson, ReportCardSnapshot } from '@/lib/grading';
import { formatDisplayDate, pluralise } from '@/lib/ui-badges';
import { ReportCardModal } from '@/components/academics/ReportCardModal';

interface ResultItem {
  id: string;
  continuousScore: number;
  examScore: number;
  publishedAt: string | null;
  snapshotJson: string | null;
  teacherComment: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { id: string; label: string };
  };
  classArmSubject: {
    subject: { id: string; name: string; code: string | null };
    classArm: { id: string; label: string };
  };
  term: {
    id: string;
    label: string;
    session: { id: string; label: string };
  };
}

export function AdminResultsPublisher({
  initialResults,
  schoolName,
}: {
  initialResults: ResultItem[];
  schoolName?: string;
}) {
  const [results, setResults] = useState<ResultItem[]>(initialResults);
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewStudent, setPreviewStudent] = useState<{
    studentName: string;
    regNumber: string;
    classArmLabel: string;
    termLabel: string;
    sessionLabel: string;
    snapshots: ReportCardSnapshot[];
  } | null>(null);

  const reloadResults = async () => {
    const res = await fetch('/api/admin/results');
    if (res.ok) {
      const data = await res.json();
      setResults(data.results ?? []);
    }
  };

  const handlePublish = async (resultIds?: string[]) => {
    setPublishing(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resultIds: resultIds ?? results.map((r) => r.id),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setFeedback(
          `Published ${pluralise(data.publishedCount, 'result snapshot')}. Parents can now view frozen report cards.`
        );
        await reloadResults();
      } else {
        setErrorMsg(data?.error || 'Could not publish results.');
      }
    } finally {
      setPublishing(false);
    }
  };

  const openSnapshotModal = (row: ResultItem) => {
    const studentRows = results.filter(
      (r) => r.student.id === row.student.id && r.term.id === row.term.id
    );
    const snapshots: ReportCardSnapshot[] = studentRows.map((r) => {
      const parsed = parseSnapshotJson(r.snapshotJson);
      if (parsed) return parsed;
      const totalScore = Number((r.continuousScore + r.examScore).toFixed(2));
      const { grade, remark } = calculateGrade(totalScore);
      return {
        version: 1,
        publishedAt: r.publishedAt ?? new Date().toISOString(),
        subjectId: r.classArmSubject.subject.id,
        subjectName: r.classArmSubject.subject.name,
        subjectCode: r.classArmSubject.subject.code,
        classArmLabel: r.classArmSubject.classArm.label,
        termLabel: r.term.label,
        sessionLabel: r.term.session.label,
        continuousAssessment: r.continuousScore,
        examScore: r.examScore,
        totalScore,
        caWeight: 40,
        examWeight: 60,
        grade,
        remark,
        teacherComment: r.teacherComment,
        attendanceSummary: { present: 0, absent: 0, late: 0, totalSessions: 0 },
      };
    });

    setPreviewStudent({
      studentName: `${row.student.firstName} ${row.student.lastName}`,
      regNumber: row.student.regNumber,
      classArmLabel: row.student.classArm.label,
      termLabel: row.term.label,
      sessionLabel: row.term.session.label,
      snapshots,
    });
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Term results and report cards
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Publishing locks report card snapshots for parents.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handlePublish()}
          disabled={publishing || results.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {publishing ? 'Publishing...' : 'Publish all results'}
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="m-5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="m-5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Student</th>
              <th className="px-5 py-3 font-semibold">Class arm and subject</th>
              <th className="px-5 py-3 font-semibold">Term</th>
              <th className="px-5 py-3 font-semibold">CA + exam</th>
              <th className="px-5 py-3 font-semibold">Status</th>
              <th className="px-5 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {results.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-center text-xs text-slate-500">
                  No subject scores entered by teachers yet.
                </td>
              </tr>
            ) : (
              results.map((r) => {
                const total = Number((r.continuousScore + r.examScore).toFixed(1));
                const { grade } = calculateGrade(total);
                return (
                  <tr key={r.id}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                      {r.student.firstName} {r.student.lastName}
                      <span className="block text-xs text-slate-500 font-mono">
                        {r.student.regNumber}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-700 dark:text-slate-300">
                      {r.classArmSubject.classArm.label} &mdash;{' '}
                      {r.classArmSubject.subject.name}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {r.term.label}
                    </td>
                    <td className="px-5 py-3 tabular-nums">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {total}% ({grade})
                      </span>
                      <span className="block text-xs text-slate-500">
                        CA {r.continuousScore} / Exam {r.examScore}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {r.publishedAt ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                          Published ({formatDisplayDate(r.publishedAt)})
                        </span>
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                          Draft (hidden from parents)
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openSnapshotModal(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Report card
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePublish([r.id])}
                        disabled={publishing}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-pearl-800 text-white text-xs font-semibold hover:bg-pearl-700"
                      >
                        {r.publishedAt ? 'Republish' : 'Publish'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {previewStudent && (
        <ReportCardModal
          open={true}
          onClose={() => setPreviewStudent(null)}
          schoolName={schoolName}
          studentName={previewStudent.studentName}
          regNumber={previewStudent.regNumber}
          classArmLabel={previewStudent.classArmLabel}
          termLabel={previewStudent.termLabel}
          sessionLabel={previewStudent.sessionLabel}
          snapshots={previewStudent.snapshots}
        />
      )}
    </div>
  );
}
