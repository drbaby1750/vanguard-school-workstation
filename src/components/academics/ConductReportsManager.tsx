'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Sparkles,
} from 'lucide-react';
import {
  ReportRemarksThread,
  type RemarkItem,
} from '@/components/parent/ReportRemarksThread';
import {
  formatDisplayDate,
  getConductScopeLabel,
  getPublishStatusBadgeClass,
  getRoleDisplayLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  classArm: { id: string; label: string };
}

interface AcademicSessionOption {
  id: string;
  label: string;
  terms: Array<{ id: string; label: string }>;
}

interface StaffConductReportItem {
  id: string;
  studentId: string;
  sessionId: string;
  termId: string | null;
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
  internalNotes: string | null;
  status: string;
  publishedAt: string | null;
  student: StudentOption;
  session: { id: string; label: string };
  term?: { id: string; label: string } | null;
  author: { id: string; name: string; role: string };
  remarks: RemarkItem[];
}

export function ConductReportsManager({
  userRole,
}: {
  userRole: 'ADMIN' | 'TEACHER';
}) {
  const [reports, setReports] = useState<StaffConductReportItem[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [filterStudentId, setFilterStudentId] = useState('');
  const [filterScope, setFilterScope] = useState('');

  // Form state
  const [studentId, setStudentId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [termId, setTermId] = useState('');
  const [reportDate, setReportDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [reportScope, setReportScope] = useState<
    'CONTINUOUS' | 'TERM' | 'SESSION_CONSOLIDATED'
  >('CONTINUOUS');
  const [reportingPeriod, setReportingPeriod] = useState('Mid-Term Check-in');
  const [generalConduct, setGeneralConduct] = useState('Very Good');
  const [classroomBehaviour, setClassroomBehaviour] = useState('');
  const [peerRelationships, setPeerRelationships] = useState('');
  const [staffRelationships, setStaffRelationships] = useState('');
  const [disciplineAndRules, setDisciplineAndRules] = useState('');
  const [schoolParticipation, setSchoolParticipation] = useState('');
  const [positiveObservations, setPositiveObservations] = useState('');
  const [areasForImprovement, setAreasForImprovement] = useState('');
  const [teacherRecommendations, setTeacherRecommendations] = useState('');
  const [endOfSessionRemarks, setEndOfSessionRemarks] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [publishNow, setPublishNow] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/conduct-reports');
      const data = await res.json();
      if (res.ok) {
        setReports(data.reports ?? []);
        const stuList: StudentOption[] = data.students ?? [];
        const sessList: AcademicSessionOption[] = data.sessions ?? [];
        setStudents(stuList);
        setSessions(sessList);
        if (!studentId && stuList[0]?.id) setStudentId(stuList[0].id);
        if (!sessionId && sessList[0]?.id) {
          setSessionId(sessList[0].id);
          if (!termId && sessList[0].terms?.[0]?.id) {
            setTermId(sessList[0].terms[0].id);
          }
        }
      } else {
        setError(data?.error || 'Failed to load conduct reports.');
      }
    } catch {
      setError('Network error while loading conduct reports.');
    } finally {
      setLoading(false);
    }
  }, [studentId, sessionId, termId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const activeSession =
    sessions.find((s) => s.id === sessionId) ?? sessions[0];
  const terms = activeSession?.terms ?? [];

  const handleAutoBuildConsolidated = async () => {
    if (!studentId || !sessionId) return;
    setGeneratingDraft(true);
    setError(null);
    setNotice(null);

    try {
      const params = new URLSearchParams({
        action: 'consolidate-preview',
        studentId,
        sessionId,
      });
      if (reportScope !== 'SESSION_CONSOLIDATED' && termId) {
        params.set('termId', termId);
      }

      const res = await fetch(`/api/conduct-reports?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not generate consolidated draft.');
      } else if (data?.draft) {
        const d = data.draft;
        setReportingPeriod(d.reportingPeriod);
        setGeneralConduct(d.generalConduct);
        setClassroomBehaviour(d.classroomBehaviour);
        setPeerRelationships(d.peerRelationships);
        setStaffRelationships(d.staffRelationships);
        setDisciplineAndRules(d.disciplineAndRules);
        setSchoolParticipation(d.schoolParticipation);
        setPositiveObservations(d.positiveObservations);
        setAreasForImprovement(d.areasForImprovement ?? '');
        setTeacherRecommendations(d.teacherRecommendations ?? '');
        if (d.endOfSessionRemarks) {
          setEndOfSessionRemarks(d.endOfSessionRemarks);
        }
        setNotice(
          `Consolidated draft pre-filled from ${pluralise(data.metrics.continuousCount, 'continuous report')}, ${pluralise(data.metrics.meritsCount, 'merit')}, and ${pluralise(data.metrics.incidentsCount, 'incident')}.`
        );
      }
    } catch {
      setError('Network error while building consolidated draft.');
    } finally {
      setGeneratingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/conduct-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          sessionId,
          termId:
            reportScope === 'SESSION_CONSOLIDATED' ? null : termId || null,
          reportDate,
          reportingPeriod,
          reportScope,
          generalConduct,
          classroomBehaviour,
          peerRelationships,
          staffRelationships,
          disciplineAndRules,
          schoolParticipation,
          positiveObservations,
          areasForImprovement,
          teacherRecommendations,
          endOfSessionRemarks,
          internalNotes,
          publishNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Failed to save conduct report.');
      } else {
        setClassroomBehaviour('');
        setPeerRelationships('');
        setStaffRelationships('');
        setDisciplineAndRules('');
        setSchoolParticipation('');
        setPositiveObservations('');
        setAreasForImprovement('');
        setTeacherRecommendations('');
        setEndOfSessionRemarks('');
        setInternalNotes('');
        setNotice(
          publishNow
            ? 'Conduct report published to parent portal.'
            : 'Conduct report saved as draft.'
        );
        await loadData();
      }
    } catch {
      setError('Network error while saving conduct report.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToggle = async (
    id: string,
    action: 'PUBLISH' | 'UNPUBLISH'
  ) => {
    setError(null);
    const res = await fetch(`/api/conduct-reports/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await loadData();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.error || 'Could not update conduct report status.');
    }
  };

  const handleRemarkAdded = (reportId: string, remark: RemarkItem) => {
    setReports((prev) =>
      prev.map((rep) =>
        rep.id === reportId
          ? { ...rep, remarks: [...rep.remarks, remark] }
          : rep
      )
    );
  };

  const visibleReports = reports.filter((r) => {
    if (filterStudentId && r.studentId !== filterStudentId) return false;
    if (filterScope && r.reportScope !== filterScope) return false;
    return true;
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Prepare conduct report
            </h2>
          </div>

          <button
            type="button"
            disabled={generatingDraft || !studentId || !sessionId}
            onClick={handleAutoBuildConsolidated}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-50 text-pearl-800 border border-pearl-200 dark:bg-pearl-950/40 dark:text-pearl-200 dark:border-pearl-800 text-[11px] font-semibold hover:border-pearl-500"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {generatingDraft ? 'Consolidating...' : 'Build consolidated draft'}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300"
          >
            {notice}
          </div>
        )}

        <div>
          <label
            htmlFor="conduct-student"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Student
          </label>
          <select
            id="conduct-student"
            required
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.firstName} {s.lastName} ({s.regNumber} • {s.classArm.label})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="conduct-session"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Academic session
            </label>
            <select
              id="conduct-session"
              required
              value={sessionId}
              onChange={(e) => {
                setSessionId(e.target.value);
                const s = sessions.find((item) => item.id === e.target.value);
                setTermId(s?.terms[0]?.id ?? '');
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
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
              htmlFor="conduct-scope"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Report scope
            </label>
            <select
              id="conduct-scope"
              value={reportScope}
              onChange={(e) =>
                setReportScope(
                  e.target.value as
                    | 'CONTINUOUS'
                    | 'TERM'
                    | 'SESSION_CONSOLIDATED'
                )
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="CONTINUOUS">Continuous in-term report</option>
              <option value="TERM">End-of-term report</option>
              <option value="SESSION_CONSOLIDATED">
                Consolidated session report
              </option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="conduct-term"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Term {reportScope === 'SESSION_CONSOLIDATED' ? '(session-wide)' : ''}
            </label>
            <select
              id="conduct-term"
              disabled={reportScope === 'SESSION_CONSOLIDATED'}
              value={reportScope === 'SESSION_CONSOLIDATED' ? '' : termId}
              onChange={(e) => setTermId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs disabled:opacity-60"
            >
              <option value="">Session-wide / no term</option>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="conduct-date"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Report date
            </label>
            <input
              id="conduct-date"
              type="date"
              required
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="conduct-period"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Reporting period
            </label>
            <input
              id="conduct-period"
              type="text"
              required
              placeholder="e.g. Week 6, First Term"
              value={reportingPeriod}
              onChange={(e) => setReportingPeriod(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="conduct-general"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Overall conduct
            </label>
            <input
              id="conduct-general"
              type="text"
              required
              placeholder="e.g. Excellent, Very good"
              value={generalConduct}
              onChange={(e) => setGeneralConduct(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="conduct-classroom"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Classroom behaviour
          </label>
          <textarea
            id="conduct-classroom"
            rows={2}
            required
            value={classroomBehaviour}
            onChange={(e) => setClassroomBehaviour(e.target.value)}
            placeholder="Attentiveness, preparedness, classroom focus..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="conduct-peers"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Peer relationships
            </label>
            <textarea
              id="conduct-peers"
              rows={2}
              required
              value={peerRelationships}
              onChange={(e) => setPeerRelationships(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="conduct-staff"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Relationships with staff
            </label>
            <textarea
              id="conduct-staff"
              rows={2}
              required
              value={staffRelationships}
              onChange={(e) => setStaffRelationships(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="conduct-discipline"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Discipline &amp; school rules
            </label>
            <textarea
              id="conduct-discipline"
              rows={2}
              required
              value={disciplineAndRules}
              onChange={(e) => setDisciplineAndRules(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="conduct-participation"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              School participation
            </label>
            <textarea
              id="conduct-participation"
              rows={2}
              required
              value={schoolParticipation}
              onChange={(e) => setSchoolParticipation(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="conduct-positives"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Positive observations
          </label>
          <textarea
            id="conduct-positives"
            rows={2}
            required
            value={positiveObservations}
            onChange={(e) => setPositiveObservations(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>

        <div>
          <label
            htmlFor="conduct-improvements"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Areas for improvement (optional)
          </label>
          <textarea
            id="conduct-improvements"
            rows={2}
            value={areasForImprovement}
            onChange={(e) => setAreasForImprovement(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>

        <div>
          <label
            htmlFor="conduct-recommendations"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Teacher recommendations
          </label>
          <textarea
            id="conduct-recommendations"
            rows={2}
            value={teacherRecommendations}
            onChange={(e) => setTeacherRecommendations(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>

        <div>
          <label
            htmlFor="conduct-session-remarks"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            End-of-session remarks
          </label>
          <textarea
            id="conduct-session-remarks"
            rows={2}
            value={endOfSessionRemarks}
            onChange={(e) => setEndOfSessionRemarks(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>

        <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 space-y-1">
          <label
            htmlFor="conduct-internal-notes"
            className="block text-xs font-bold text-amber-900 dark:text-amber-300"
          >
            Internal staff notes (never shown to parents)
          </label>
          <textarea
            id="conduct-internal-notes"
            rows={2}
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs"
          />
        </div>

        <label
          htmlFor="conduct-publish-now"
          className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <input
            id="conduct-publish-now"
            type="checkbox"
            checked={publishNow}
            onChange={(e) => setPublishNow(e.target.checked)}
          />
          Publish immediately to Parent Portal
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
        >
          {saving
            ? 'Saving...'
            : publishNow
            ? 'Save & publish report'
            : 'Save draft'}
        </button>
      </form>

      {/* Conduct Reports Feed */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 tabular-nums">
            Conduct reports ({visibleReports.length})
          </div>
          <div className="flex flex-wrap gap-2">
            <div>
              <label htmlFor="conduct-filter-student" className="sr-only">
                Filter by student
              </label>
              <select
                id="conduct-filter-student"
                value={filterStudentId}
                onChange={(e) => setFilterStudentId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">All students</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.classArm.label})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="conduct-filter-scope" className="sr-only">
                Filter by report scope
              </label>
              <select
                id="conduct-filter-scope"
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">All scopes</option>
                <option value="CONTINUOUS">Continuous</option>
                <option value="TERM">End-of-term</option>
                <option value="SESSION_CONSOLIDATED">Session consolidated</option>
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Loading conduct reports...
          </div>
        ) : visibleReports.length === 0 ? (
          <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
            No conduct reports recorded yet.
          </div>
        ) : (
          <div className="space-y-4">
            {visibleReports.map((rep) => (
              <article
                key={rep.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getPublishStatusBadgeClass(
                          rep.status
                        )}`}
                      >
                        {getStatusLabel(rep.status)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                        {getConductScopeLabel(rep.reportScope)}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatDisplayDate(rep.reportDate)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                      {rep.student.firstName} {rep.student.lastName} —{' '}
                      {rep.reportingPeriod} ({rep.generalConduct})
                    </h3>
                    <div className="text-xs text-slate-500">
                      {rep.student.regNumber} &bull; {rep.student.classArm.label}{' '}
                      &bull; {rep.session.label}
                      {rep.term ? ` • ${rep.term.label}` : ''} &bull; Prepared by{' '}
                      {rep.author.name} ({userRole === 'ADMIN' ? getRoleDisplayLabel(rep.author.role) : 'Staff'})
                    </div>
                  </div>

                  {rep.status === 'DRAFT' ? (
                    <button
                      type="button"
                      onClick={() => handlePublishToggle(rep.id, 'PUBLISH')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Publish to parents
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handlePublishToggle(rep.id, 'UNPUBLISH')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Unpublish
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <p>
                    <strong>Classroom:</strong> {rep.classroomBehaviour}
                  </p>
                  <p>
                    <strong>Peers:</strong> {rep.peerRelationships}
                  </p>
                  <p>
                    <strong>Teachers / staff:</strong> {rep.staffRelationships}
                  </p>
                  <p>
                    <strong>Discipline &amp; rules:</strong> {rep.disciplineAndRules}
                  </p>
                  <p>
                    <strong>Participation:</strong> {rep.schoolParticipation}
                  </p>
                  <p>
                    <strong>Positives:</strong> {rep.positiveObservations}
                  </p>
                </div>

                {rep.areasForImprovement && (
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    <strong>Areas for improvement:</strong> {rep.areasForImprovement}
                  </p>
                )}
                {rep.teacherRecommendations && (
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    <strong>Recommendations:</strong> {rep.teacherRecommendations}
                  </p>
                )}
                {rep.endOfSessionRemarks && (
                  <p className="text-xs text-pearl-800 dark:text-pearl-300">
                    <strong>End-of-session remarks:</strong> {rep.endOfSessionRemarks}
                  </p>
                )}
                {rep.internalNotes && (
                  <div className="p-2.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <strong>Internal staff notes:</strong> {rep.internalNotes}
                  </div>
                )}

                <ReportRemarksThread
                  remarks={rep.remarks}
                  endpoint={`/api/conduct-reports/${rep.id}/remarks`}
                  placeholder="Reply to parent remarks on this conduct report..."
                  emptyLabel="No parent or teacher remarks yet."
                  onRemarkAdded={(rem) => handleRemarkAdded(rep.id, rem)}
                />
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
