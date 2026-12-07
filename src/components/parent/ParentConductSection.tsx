'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, ClipboardCheck, ShieldAlert } from 'lucide-react';
import {
  ReportRemarksThread,
  type RemarkItem,
} from '@/components/parent/ReportRemarksThread';
import {
  formatDisplayDate,
  getBehaviorBadgeClass,
  getConductScopeLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';

export interface ParentConductReportItem {
  id: string;
  studentId: string;
  sessionId: string;
  termId: string | null;
  sessionLabel: string;
  termLabel: string | null;
  reportDate: string;
  reportingPeriod: string;
  reportScope: string;
  generalConduct: string;
  classroomBehaviour: string;
  peerRelationships: string;
  staffRelationships: string;
  disciplineAndRules: string;
  schoolParticipation: string;
  positiveObservations: string;
  areasForImprovement: string | null;
  teacherRecommendations: string | null;
  endOfSessionRemarks: string | null;
  authorName: string;
  authorRole: string;
  approvedByName: string | null;
  publishedAt: string | null;
  remarks: RemarkItem[];
}

interface ConductOverview {
  totalPublishedReports: number;
  continuousReportsCount: number;
  termReportsCount: number;
  consolidatedReportsCount: number;
  meritCount: number;
  disciplinaryIncidentCount: number;
  netBehaviorPoints: number;
  incidentCategories: Array<{ category: string; count: number }>;
  positiveHighlights: Array<{ source: string; text: string }>;
  recurringAreas: string[];
  latestEndOfSessionRemarks: string | null;
  overallConductSummary: string;
}

interface BehaviorLogRecord {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  points: number;
  createdAt: string;
  recordedBy?: { name: string; role: string };
}

interface AcademicSessionOption {
  id: string;
  label: string;
  terms: Array<{ id: string; label: string }>;
}

export function ParentConductSection({
  studentId,
  studentName,
}: {
  studentId: string;
  studentName: string;
}) {
  const [reports, setReports] = useState<ParentConductReportItem[]>([]);
  const [behaviorLogs, setBehaviorLogs] = useState<BehaviorLogRecord[]>([]);
  const [overview, setOverview] = useState<ConductOverview | null>(null);
  const [sessions, setSessions] = useState<AcademicSessionOption[]>([]);
  const [sessionId, setSessionId] = useState('');
  const [termId, setTermId] = useState('');
  const [scope, setScope] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadConductData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ studentId });
      if (sessionId) params.set('sessionId', sessionId);
      if (termId) params.set('termId', termId);
      if (scope) params.set('scope', scope);

      const res = await fetch(`/api/parent/conduct-reports?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not load conduct reports.');
      } else {
        setReports(data.reports ?? []);
        setBehaviorLogs(data.behaviorLogs ?? []);
        setOverview(data.overview ?? null);
        setSessions(data.sessions ?? []);
      }
    } catch {
      setError('Network error while loading conduct reports.');
    } finally {
      setLoading(false);
    }
  }, [studentId, sessionId, termId, scope]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadConductData();
    });
    return () => {
      active = false;
    };
  }, [loadConductData]);

  const handleRemarkAdded = (reportId: string, remark: RemarkItem) => {
    setReports((prev) =>
      prev.map((rep) =>
        rep.id === reportId
          ? { ...rep, remarks: [...rep.remarks, remark] }
          : rep
      )
    );
  };

  const activeSession =
    sessions.find((s) => s.id === sessionId) ?? sessions[0];
  const availableTerms = activeSession?.terms ?? [];

  return (
    <div className="space-y-6">
      {/* Consolidated Session Conduct Overview */}
      {overview && (
        <div className="p-5 rounded-xl border border-pearl-200 dark:border-pearl-900 bg-pearl-50/50 dark:bg-pearl-950/20 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-pearl-700 dark:text-pearl-300">
                Session conduct overview
              </div>
              <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                Overall standing: {overview.overallConductSummary}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold">
                {pluralise(overview.totalPublishedReports, 'report')}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
                {pluralise(overview.meritCount, 'merit')}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-semibold ${
                  overview.disciplinaryIncidentCount > 0
                    ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {pluralise(overview.disciplinaryIncidentCount, 'incident')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-white">
                Positive developments
              </div>
              {overview.positiveHighlights.length === 0 ? (
                <p className="text-slate-500">
                  Positive observations from published reports will appear here.
                </p>
              ) : (
                <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                  {overview.positiveHighlights.slice(0, 4).map((h, i) => (
                    <li key={i}>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        [{h.source}]
                      </span>{' '}
                      {h.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-white">
                Incident frequency &amp; recurring areas
              </div>
              {overview.incidentCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {overview.incidentCategories.map((c) => (
                    <span
                      key={c.category}
                      className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900 text-[11px] font-semibold tabular-nums"
                    >
                      {c.category}: {c.count}
                    </span>
                  ))}
                </div>
              )}
              {overview.recurringAreas.length === 0 ? (
                <p className="text-slate-500">
                  No recurring behavioural concerns in this session.
                </p>
              ) : (
                <ul className="space-y-1 text-slate-700 dark:text-slate-300 list-disc list-inside">
                  {overview.recurringAreas.slice(0, 3).map((area, idx) => (
                    <li key={idx}>{area}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {overview.latestEndOfSessionRemarks && (
            <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-pearl-200 dark:border-pearl-800 text-xs">
              <div className="font-bold text-pearl-800 dark:text-pearl-300 mb-1">
                Teacher&apos;s end-of-session remarks
              </div>
              <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {overview.latestEndOfSessionRemarks}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        <div>
          <label htmlFor="pcond-session" className="sr-only">
            Filter by academic session
          </label>
          <select
            id="pcond-session"
            value={sessionId}
            onChange={(e) => {
              setSessionId(e.target.value);
              setTermId('');
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="">All sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="pcond-term" className="sr-only">
            Filter by term
          </label>
          <select
            id="pcond-term"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="">All terms</option>
            {availableTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="pcond-scope" className="sr-only">
            Filter by report type
          </label>
          <select
            id="pcond-scope"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="">All report types</option>
            <option value="SESSION_CONSOLIDATED">Consolidated session reports</option>
            <option value="TERM">End-of-term reports</option>
            <option value="CONTINUOUS">Continuous reports</option>
          </select>
        </div>
      </div>

      {/* Published Structured Conduct Reports */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Loading published conduct reports for {studentName}...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      ) : (
        <div className="space-y-5">
          {reports.length === 0 ? (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-center text-xs text-slate-500">
              No published conduct reports match this filter for {studentName}.
            </div>
          ) : (
            reports.map((report) => (
              <article
                key={report.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                        <ClipboardCheck className="h-3 w-3" aria-hidden="true" />
                        {getConductScopeLabel(report.reportScope)}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {report.sessionLabel}
                        {report.termLabel ? ` • ${report.termLabel}` : ''}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                      {report.reportingPeriod} — {report.generalConduct}
                    </h3>
                  </div>

                  <div className="text-xs text-slate-500 sm:text-right tabular-nums">
                    <div>
                      Report date: {formatDisplayDate(report.reportDate)}
                    </div>
                    <div>Prepared by: {report.authorName}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      Classroom behaviour
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.classroomBehaviour}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      Peer relationships
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.peerRelationships}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      Relationships with staff
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.staffRelationships}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      Discipline &amp; rules
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.disciplineAndRules}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      School participation
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.schoolParticipation}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900">
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                      Positive observations
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {report.positiveObservations}
                    </p>
                  </div>
                </div>

                {(report.areasForImprovement ||
                  report.teacherRecommendations ||
                  report.endOfSessionRemarks) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {report.areasForImprovement && (
                      <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900">
                        <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-1">
                          Areas for improvement
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {report.areasForImprovement}
                        </p>
                      </div>
                    )}
                    {report.teacherRecommendations && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1">
                          Teacher recommendations
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {report.teacherRecommendations}
                        </p>
                      </div>
                    )}
                    {report.endOfSessionRemarks && (
                      <div className="md:col-span-2 p-3 rounded-lg bg-pearl-50/70 dark:bg-pearl-950/30 border border-pearl-200 dark:border-pearl-800">
                        <div className="text-[11px] font-semibold text-pearl-800 dark:text-pearl-300 mb-1">
                          End-of-session remarks
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {report.endOfSessionRemarks}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <ReportRemarksThread
                  remarks={report.remarks}
                  endpoint={`/api/conduct-reports/${report.id}/remarks`}
                  placeholder="Write a remark or response on this conduct report..."
                  emptyLabel="No parent or teacher remarks yet."
                  onRemarkAdded={(rem) => handleRemarkAdded(report.id, rem)}
                />
              </article>
            ))
          )}

          {/* Recorded Behaviour Logs */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {behaviorLogs.some(
                  (l) => l.type === 'INCIDENT' || l.type === 'DEMERIT'
                ) ? (
                  <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
                ) : (
                  <Award className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                )}
                <h4 className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  Behaviour logs &amp; incidents ({behaviorLogs.length})
                </h4>
              </div>
              <span className="text-[11px] text-slate-500">
                Classroom &amp; school merit log
              </span>
            </div>

            {behaviorLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No merits or behavioural incidents recorded in this period.
              </p>
            ) : (
              <div className="space-y-2">
                {behaviorLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {log.title}{' '}
                        <span className="font-normal text-slate-500">
                          ({log.category})
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {log.description}
                      </p>
                      <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        {formatDisplayDate(log.createdAt)}
                        {log.recordedBy
                          ? ` • Logged by ${log.recordedBy.name}`
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`self-start sm:self-center px-2.5 py-0.5 rounded-full font-semibold border shrink-0 tabular-nums ${getBehaviorBadgeClass(
                        log.type
                      )}`}
                    >
                      {getStatusLabel(log.type)} ({log.points >= 0 ? `+${log.points}` : log.points} pts)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
