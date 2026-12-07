'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Download,
  ExternalLink,
  HeartPulse,
  ImageIcon,
  Paperclip,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  ReportRemarksThread,
  type RemarkItem,
} from '@/components/parent/ReportRemarksThread';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getMedicalPolarityBadgeClass,
  pluralise,
} from '@/lib/ui-badges';

export interface MedicalAttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  url: string;
  createdAt: string;
}

export interface ParentMedicalReportItem {
  id: string;
  studentId: string;
  sessionId: string | null;
  termId: string | null;
  sessionLabel: string | null;
  termLabel: string | null;
  occurredAt: string;
  polarity: string;
  occurrenceType: string;
  title: string;
  description: string;
  symptoms: string | null;
  actionTaken: string;
  medicationAdministered: string | null;
  outcome: string;
  reporterName: string;
  reporterDesignation: string;
  approvedByName: string | null;
  publishedAt: string | null;
  createdAt: string;
  attachments: MedicalAttachmentItem[];
  remarks: RemarkItem[];
}

interface MedicalSummary {
  totalOccurrences: number;
  negativeCount: number;
  positiveCount: number;
  recent30Days: number;
  averagePerMonth: number;
  averagePerTerm: number;
  categoryBreakdown: Array<{ category: string; count: number }>;
  monthlyBreakdown: Array<{
    monthKey: string;
    monthLabel: string;
    total: number;
    negative: number;
    positive: number;
  }>;
  termBreakdown: Array<{
    termKey: string;
    termLabel: string;
    sessionLabel: string;
    total: number;
    negative: number;
    positive: number;
  }>;
}

interface AcademicSessionOption {
  id: string;
  label: string;
  terms: Array<{ id: string; label: string }>;
}

export function ParentMedicalSection({
  studentId,
  studentName,
  medicalRestricted = false,
}: {
  studentId: string;
  studentName: string;
  medicalRestricted?: boolean;
}) {
  const [reports, setReports] = useState<ParentMedicalReportItem[]>([]);
  const [summary, setSummary] = useState<MedicalSummary | null>(null);
  const [sessions, setSessions] = useState<AcademicSessionOption[]>([]);
  const [loading, setLoading] = useState(!medicalRestricted);
  const [error, setError] = useState<string | null>(null);

  const [sessionId, setSessionId] = useState('');
  const [termId, setTermId] = useState('');
  const [polarity, setPolarity] = useState('');
  const [category, setCategory] = useState('');
  const [lightboxMedia, setLightboxMedia] = useState<MedicalAttachmentItem | null>(
    null
  );

  const loadMedicalData = useCallback(async () => {
    if (medicalRestricted) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ studentId });
      if (sessionId) params.set('sessionId', sessionId);
      if (termId) params.set('termId', termId);
      if (polarity) params.set('polarity', polarity);
      if (category) params.set('category', category);

      const res = await fetch(`/api/parent/medical-reports?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not load medical records.');
      } else {
        setReports(data.reports ?? []);
        setSummary(data.summary ?? null);
        setSessions(data.sessions ?? []);
      }
    } catch {
      setError('Network error while loading medical records.');
    } finally {
      setLoading(false);
    }
  }, [medicalRestricted, studentId, sessionId, termId, polarity, category]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadMedicalData();
    });
    return () => {
      active = false;
    };
  }, [loadMedicalData]);

  const handleRemarkAdded = (reportId: string, remark: RemarkItem) => {
    setReports((prev) =>
      prev.map((rep) =>
        rep.id === reportId
          ? { ...rep, remarks: [...rep.remarks, remark] }
          : rep
      )
    );
  };

  const activeSession = sessions.find((s) => s.id === sessionId);
  const availableTerms = activeSession
    ? activeSession.terms
    : sessions.flatMap((s) => s.terms);

  if (medicalRestricted) {
    return (
      <div className="p-6 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 space-y-1.5">
        <div className="font-bold flex items-center gap-2">
          <HeartPulse className="h-4 w-4 shrink-0" aria-hidden="true" />
          Confidential medical records restricted
        </div>
        <p className="text-xs leading-relaxed">
          Your link for <strong>{studentName}</strong> is registered as a{' '}
          <strong>Sponsor / Relative</strong>. Under NDPA 2023 child-health confidentiality rules,
          clinic reports and medical attachments are restricted exclusively to verified parents /
          legal guardians and authorised school clinic staff.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Historical Overview Cards */}
      {summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-xs font-semibold text-slate-500">
                Total medical reports
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {summary.totalOccurrences}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {summary.recent30Days} in last 30 days
              </div>
            </div>

            <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20">
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                Medical occurrences
              </div>
              <div className="mt-1.5 text-2xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                {summary.negativeCount}
              </div>
              <div className="mt-0.5 text-[11px] text-rose-600/80 dark:text-rose-400">
                Illness, injury or symptoms
              </div>
            </div>

            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/20">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Positive health notes
              </div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {summary.positiveCount}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-600/80 dark:text-emerald-400">
                Wellness checks &amp; recovery
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-xs font-semibold text-slate-500">
                Frequency overview
              </div>
              <div className="mt-1.5 text-2xl font-bold text-pearl-800 dark:text-pearl-300 tabular-nums">
                {summary.averagePerTerm}/term
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                ~{summary.averagePerMonth} per active month
              </div>
            </div>
          </div>

          {(summary.termBreakdown.length > 0 ||
            summary.monthlyBreakdown.length > 0 ||
            summary.categoryBreakdown.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* By Term */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                  Occurrences by term
                </div>
                {summary.termBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No term history yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {summary.termBreakdown.map((t) => (
                      <div
                        key={t.termKey}
                        className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {t.termLabel}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            {t.sessionLabel}
                          </span>
                        </div>
                        <div className="text-right tabular-nums">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {t.total}
                          </span>
                          <span className="text-[10px] text-slate-500 block">
                            {t.negative} occ / {t.positive} pos
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* By Month */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <HeartPulse className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                  Monthly frequency
                </div>
                {summary.monthlyBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No monthly data yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {summary.monthlyBreakdown.map((m) => (
                      <div
                        key={m.monthKey}
                        className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {m.monthLabel}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {pluralise(m.total, 'report')}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            ({m.negative} occ, {m.positive} pos)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Categories */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Stethoscope className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                  Categories recorded
                </div>
                {summary.categoryBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">No categories recorded.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {summary.categoryBreakdown.map((cat) => {
                      const active = category === cat.category;
                      return (
                        <button
                          key={cat.category}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setCategory((prev) =>
                              prev === cat.category ? '' : cat.category
                            )
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors tabular-nums ${
                            active
                              ? 'bg-pearl-800 text-white border-pearl-800'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-pearl-500'
                          }`}
                        >
                          {cat.category} ({cat.count})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        <div>
          <label htmlFor="parent-med-session" className="sr-only">
            Filter by academic session
          </label>
          <select
            id="parent-med-session"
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
          <label htmlFor="parent-med-term" className="sr-only">
            Filter by term
          </label>
          <select
            id="parent-med-term"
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
          <label htmlFor="parent-med-polarity" className="sr-only">
            Filter by observation type
          </label>
          <select
            id="parent-med-polarity"
            value={polarity}
            onChange={(e) => setPolarity(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="">All observations</option>
            <option value="NEGATIVE">Medical occurrences only</option>
            <option value="POSITIVE">Positive observations only</option>
          </select>
        </div>

        {(sessionId || termId || polarity || category) && (
          <button
            type="button"
            onClick={() => {
              setSessionId('');
              setTermId('');
              setPolarity('');
              setCategory('');
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Reports List */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Loading medical reports for {studentName}...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      ) : reports.length === 0 ? (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-center text-xs text-slate-500">
          No published medical reports match your filters for {studentName}.
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => (
            <article
              key={report.id}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getMedicalPolarityBadgeClass(
                        report.polarity
                      )}`}
                    >
                      {report.polarity === 'POSITIVE'
                        ? 'Positive observation'
                        : 'Medical occurrence'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pearl-50 text-pearl-800 border border-pearl-200 dark:bg-pearl-950/50 dark:text-pearl-300 dark:border-pearl-800">
                      {report.occurrenceType}
                    </span>
                    {report.termLabel && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {report.termLabel}
                        {report.sessionLabel ? ` • ${report.sessionLabel}` : ''}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                    {report.title}
                  </h3>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 sm:text-right tabular-nums">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    Occurred: {formatDisplayDateTime(report.occurredAt)}
                  </div>
                  <div>
                    Submitted by: {report.reporterName} ({report.reporterDesignation})
                  </div>
                  {report.publishedAt && (
                    <div className="text-[11px]">
                      Published: {formatDisplayDate(report.publishedAt)}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-[11px] text-slate-500 mb-1">
                    Description
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {report.description}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-[11px] text-slate-500 mb-1">
                    Symptoms / observations
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {report.symptoms || 'No adverse symptoms recorded.'}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="font-semibold text-[11px] text-slate-500 mb-1">
                    Action taken
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {report.actionTaken}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2">
                  <div>
                    <div className="font-semibold text-[11px] text-slate-500 mb-0.5">
                      Medication administered
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">
                      {report.medicationAdministered || 'None administered'}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-[11px] text-slate-500 mb-0.5">
                      Current condition / outcome
                    </div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      {report.outcome}
                    </p>
                  </div>
                </div>
              </div>

              {/* Protected Media Attachments */}
              {report.attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 tabular-nums">
                    <Paperclip className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                    Supporting attachments ({report.attachments.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {report.attachments.map((att) => {
                      const isImage = att.mimeType.startsWith('image/');
                      const isVideo = att.mimeType.startsWith('video/');
                      return (
                        <div
                          key={att.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800/60 flex flex-col"
                        >
                          {isImage ? (
                            <button
                              type="button"
                              onClick={() => setLightboxMedia(att)}
                              className="relative group block w-full h-36 overflow-hidden bg-slate-200 dark:bg-slate-800"
                            >
                              <img
                                src={att.url}
                                alt={att.caption || att.originalName}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                                <ImageIcon className="h-3 w-3" aria-hidden="true" />
                                View full
                              </span>
                            </button>
                          ) : isVideo ? (
                            <video
                              controls
                              preload="metadata"
                              className="w-full h-36 bg-black object-contain"
                              src={att.url}
                            />
                          ) : (
                            <div className="h-24 flex items-center justify-center text-xs text-slate-600 dark:text-slate-300 px-3 text-center">
                              Document: {att.originalName}
                            </div>
                          )}
                          <div className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {att.caption || att.originalName}
                              </div>
                              <div className="text-slate-500 tabular-nums">
                                {(att.sizeBytes / 1024).toFixed(0)} KB
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Open ${att.originalName}`}
                                className="p-1.5 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                              <a
                                href={`${att.url}?download=1`}
                                aria-label={`Download ${att.originalName}`}
                                className="p-1.5 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Parent Remarks Thread */}
              <ReportRemarksThread
                remarks={report.remarks}
                endpoint={`/api/medical-reports/${report.id}/remarks`}
                placeholder="Add a question or note for clinic staff..."
                emptyLabel="No parent or clinic remarks yet."
                onRemarkAdded={(rem) => handleRemarkAdded(report.id, rem)}
              />
            </article>
          ))}
        </div>
      )}

      {/* Responsive Image Lightbox Modal */}
      {lightboxMedia && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="med-lightbox-title"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div
                id="med-lightbox-title"
                className="text-xs font-semibold text-slate-900 dark:text-white truncate"
              >
                {lightboxMedia.caption || lightboxMedia.originalName}
              </div>
              <button
                type="button"
                onClick={() => setLightboxMedia(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxMedia.url}
                alt={lightboxMedia.caption || lightboxMedia.originalName}
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
