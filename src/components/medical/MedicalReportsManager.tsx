'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ReportRemarksThread,
  type RemarkItem,
} from '@/components/parent/ReportRemarksThread';
import { DEFAULT_OCCURRENCE_TYPES } from '@/lib/medical-access';
import {
  formatDisplayDateTime,
  getMedicalPolarityBadgeClass,
  getPublishStatusBadgeClass,
  getStatusLabel,
} from '@/lib/ui-badges';

interface StudentItem {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  isBoarder: boolean;
  medicalNotes: string | null;
  classArm: { id: string; label: string };
}

interface AcademicSessionOption {
  id: string;
  label: string;
  terms: Array<{ id: string; label: string }>;
}

interface StaffMedicalReportItem {
  id: string;
  studentId: string;
  sessionId: string | null;
  termId: string | null;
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
  internalNotes: string | null;
  status: string;
  publishedAt: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    classArm: { id: string; label: string };
  };
  session?: { id: string; label: string } | null;
  term?: { id: string; label: string } | null;
  approvedBy?: { id: string; name: string } | null;
  attachments: Array<{
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    caption: string | null;
    url: string;
  }>;
  remarks: RemarkItem[];
}

export function MedicalReportsManager({
  userRole,
}: {
  userRole: 'ADMIN' | 'MEDICAL_STAFF';
}) {
  const [reports, setReports] = useState<StaffMedicalReportItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [filterTab, setFilterTab] = useState<
    'ALL' | 'PENDING_APPROVAL' | 'PUBLISHED' | 'DRAFT' | 'REMARKS'
  >('ALL');
  const [filterStudentId, setFilterStudentId] = useState('');

  // Form fields
  const [studentId, setStudentId] = useState('');
  const [occurredAt, setOccurredAt] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [polarity, setPolarity] = useState<'NEGATIVE' | 'POSITIVE'>('NEGATIVE');
  const [occurrenceType, setOccurrenceType] = useState(DEFAULT_OCCURRENCE_TYPES[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [medicationAdministered, setMedicationAdministered] = useState('');
  const [outcome, setOutcome] = useState('');
  const [reporterDesignation, setReporterDesignation] = useState(
    userRole === 'MEDICAL_STAFF' ? 'School Nurse' : 'School Administrator'
  );
  const [termId, setTermId] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [publishMode, setPublishMode] = useState<'PENDING' | 'URGENT' | 'DRAFT'>(
    userRole === 'ADMIN' ? 'URGENT' : 'PENDING'
  );
  const [files, setFiles] = useState<File[]>([]);
  const [attachmentCaption, setAttachmentCaption] = useState('');
  const [fileInputKey, setFileInputKey] = useState(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/medical-reports');
      const data = await res.json();
      if (res.ok) {
        setReports(data.reports ?? []);
        const stuList: StudentItem[] = data.students ?? [];
        setStudents(stuList);
        setSessions(data.sessions ?? []);
        if (!studentId && stuList[0]?.id) {
          setStudentId(stuList[0].id);
        }
      } else {
        setError(data?.error || 'Could not load medical reports');
      }
    } catch {
      setError('Network error while loading medical reports.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const selectedStudent = students.find((s) => s.id === studentId);
  const allTerms = sessions.flatMap((s) =>
    s.terms.map((t) => ({ id: t.id, label: `${t.label} (${s.label})` }))
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !title.trim() || !description.trim() || !actionTaken.trim() || !outcome.trim()) {
      setError('Please fill in all required medical report fields.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/medical-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          occurredAt: new Date(occurredAt).toISOString(),
          polarity,
          occurrenceType,
          title,
          description,
          symptoms,
          actionTaken,
          medicationAdministered,
          outcome,
          reporterDesignation,
          termId: termId || undefined,
          internalNotes,
          saveAsDraft: publishMode === 'DRAFT',
          publishImmediately: publishMode === 'URGENT',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Failed to save medical report.');
        setSubmitting(false);
        return;
      }

      const reportId: string = data.report.id;

      if (files.length > 0) {
        const fd = new FormData();
        for (const f of files) {
          fd.append('files', f);
        }
        if (attachmentCaption.trim()) {
          fd.append('caption', attachmentCaption.trim());
        }
        const uploadRes = await fetch(`/api/medical-reports/${reportId}/attachments`, {
          method: 'POST',
          body: fd,
        });
        if (!uploadRes.ok) {
          const uploadErr = await uploadRes.json().catch(() => null);
          setError(
            uploadErr?.error ||
              'Report created, but one or more attachments failed to upload.'
          );
        }
      }

      setTitle('');
      setDescription('');
      setSymptoms('');
      setActionTaken('');
      setMedicationAdministered('');
      setOutcome('');
      setInternalNotes('');
      setFiles([]);
      setAttachmentCaption('');
      setFileInputKey((k) => k + 1);
      setNotice(
        publishMode === 'URGENT'
          ? 'Medical report published to parent portal.'
          : publishMode === 'DRAFT'
          ? 'Medical report saved as draft.'
          : 'Medical report submitted for Administrator approval.'
      );
      await loadData();
    } catch {
      setError('Network error while saving medical report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusAction = async (
    reportId: string,
    action: 'APPROVE_PUBLISH' | 'URGENT_PUBLISH' | 'UNPUBLISH' | 'SUBMIT_FOR_APPROVAL'
  ) => {
    setError(null);
    const res = await fetch(`/api/medical-reports/${reportId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error || 'Status update failed.');
      return;
    }
    await loadData();
  };

  const handleUploadExtraAttachment = async (
    reportId: string,
    fileList: FileList | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const fd = new FormData();
    Array.from(fileList).forEach((f) => fd.append('files', f));
    const res = await fetch(`/api/medical-reports/${reportId}/attachments`, {
      method: 'POST',
      body: fd,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || 'Attachment upload failed.');
      return;
    }
    await loadData();
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    const res = await fetch(`/api/medical-reports/media/${attachmentId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadData();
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

  const pendingCount = reports.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const publishedCount = reports.filter((r) => r.status === 'PUBLISHED').length;
  const withRemarksCount = reports.filter((r) => r.remarks.length > 0).length;

  const visibleReports = reports.filter((r) => {
    if (filterStudentId && r.studentId !== filterStudentId) return false;
    if (filterTab === 'PENDING_APPROVAL') return r.status === 'PENDING_APPROVAL';
    if (filterTab === 'PUBLISHED') return r.status === 'PUBLISHED';
    if (filterTab === 'DRAFT') return r.status === 'DRAFT';
    if (filterTab === 'REMARKS') return r.remarks.length > 0;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Operational Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-500">
            Total medical records
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {reports.length}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900">
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Pending approval
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-800 dark:text-amber-300 tabular-nums">
            {pendingCount}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Published to parents
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {publishedCount}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-pearl-50/70 dark:bg-pearl-950/20 border border-pearl-200 dark:border-pearl-900">
          <div className="text-xs font-semibold text-pearl-800 dark:text-pearl-300">
            With remarks
          </div>
          <div className="mt-1 text-2xl font-bold text-pearl-800 dark:text-pearl-300 tabular-nums">
            {withRemarksCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Create Medical Report Form */}
        <form
          onSubmit={handleCreate}
          className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Log medical report
            </h2>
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
              htmlFor="med-student"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Student (day &amp; boarders)
            </label>
            <select
              id="med-student"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} ({s.regNumber} • {s.classArm.label} •{' '}
                  {s.isBoarder ? 'Boarder' : 'Day'})
                </option>
              ))}
            </select>
          </div>

          {selectedStudent?.medicalNotes && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-bold">
                  Confidential student alert (staff only)
                </div>
                <p className="mt-0.5">{selectedStudent.medicalNotes}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="med-occurred-at"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Date &amp; time of occurrence
              </label>
              <input
                id="med-occurred-at"
                type="datetime-local"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="med-polarity"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Observation type
              </label>
              <select
                id="med-polarity"
                value={polarity}
                onChange={(e) =>
                  setPolarity(e.target.value === 'POSITIVE' ? 'POSITIVE' : 'NEGATIVE')
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="NEGATIVE">Negative medical occurrence</option>
                <option value="POSITIVE">Positive health observation</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="med-type"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Category
              </label>
              <select
                id="med-type"
                value={occurrenceType}
                onChange={(e) => setOccurrenceType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {DEFAULT_OCCURRENCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="med-term"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Term (optional)
              </label>
              <select
                id="med-term"
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">Auto-detect from date</option>
                {allTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="med-title"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Title
              </label>
              <input
                id="med-title"
                type="text"
                required
                placeholder="e.g., Minor playground abrasion"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="med-designation"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Staff designation
              </label>
              <input
                id="med-designation"
                type="text"
                required
                value={reporterDesignation}
                onChange={(e) => setReporterDesignation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="med-description"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Description
            </label>
            <textarea
              id="med-description"
              rows={2}
              required
              placeholder="Factual description visible to parents once published..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="med-symptoms"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Symptoms or observations
            </label>
            <textarea
              id="med-symptoms"
              rows={2}
              placeholder="Temperature, vital signs, or observations..."
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="med-action-taken"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Action taken
            </label>
            <textarea
              id="med-action-taken"
              rows={2}
              required
              placeholder="Wound cleansing, rest in sick bay, observation..."
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="med-medication"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Medication administered
              </label>
              <input
                id="med-medication"
                type="text"
                placeholder="e.g., Paracetamol 500mg or None"
                value={medicationAdministered}
                onChange={(e) => setMedicationAdministered(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="med-outcome"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Current condition / outcome
              </label>
              <input
                id="med-outcome"
                type="text"
                required
                placeholder="e.g., Stable, returned to class"
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 space-y-1.5">
            <label
              htmlFor="med-internal-notes"
              className="block text-xs font-bold text-amber-900 dark:text-amber-300"
            >
              Internal staff-only notes (never visible to parents or teachers)
            </label>
            <textarea
              id="med-internal-notes"
              rows={2}
              placeholder="Internal handoff notes for clinic or admin staff only..."
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          {/* Protected Media Upload */}
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 space-y-2">
            <label
              htmlFor="med-attachments"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Supporting attachments (max 10 MB)
            </label>
            <input
              id="med-attachments"
              key={fileInputKey}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              className="w-full text-xs text-slate-600 dark:text-slate-300"
            />
            {files.length > 0 && (
              <div>
                <label htmlFor="med-attachment-caption" className="sr-only">
                  Attachment caption
                </label>
                <input
                  id="med-attachment-caption"
                  type="text"
                  placeholder="Optional caption..."
                  value={attachmentCaption}
                  onChange={(e) => setAttachmentCaption(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            )}
          </div>

          {/* Publication Workflow Choice */}
          <div className="space-y-1.5">
            <label
              htmlFor="med-workflow"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Publication workflow
            </label>
            <select
              id="med-workflow"
              value={userRole !== 'ADMIN' && publishMode === 'URGENT' ? 'PENDING' : publishMode}
              onChange={(e) =>
                setPublishMode(e.target.value as 'PENDING' | 'URGENT' | 'DRAFT')
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
            >
              <option value="PENDING">
                Submit for Admin approval
              </option>
              {userRole === 'ADMIN' && (
                <option value="URGENT">
                  Urgent: publish immediately to parents
                </option>
              )}
              <option value="DRAFT">Save as draft</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
          >
            {submitting
              ? 'Saving report...'
              : userRole === 'ADMIN' && publishMode === 'URGENT'
              ? 'Save & publish'
              : publishMode === 'DRAFT'
              ? 'Save draft'
              : 'Submit for approval'}
          </button>
        </form>

        {/* Medical Reports List & Parent Remarks Queue */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['ALL', 'All'],
                  ['PENDING_APPROVAL', `Pending (${pendingCount})`],
                  ['PUBLISHED', `Published (${publishedCount})`],
                  ['DRAFT', 'Drafts'],
                  ['REMARKS', `With remarks (${withRemarksCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filterTab === key}
                  onClick={() => setFilterTab(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border tabular-nums ${
                    filterTab === key
                      ? 'bg-pearl-800 text-white border-pearl-800'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="med-filter-student" className="sr-only">
                Filter by student
              </label>
              <select
                id="med-filter-student"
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
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading medical records...
            </div>
          ) : visibleReports.length === 0 ? (
            <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500">
              No medical reports match the selected filter.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleReports.map((rep) => (
                <article
                  key={rep.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getPublishStatusBadgeClass(
                            rep.status
                          )}`}
                        >
                          {getStatusLabel(rep.status)}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getMedicalPolarityBadgeClass(
                            rep.polarity
                          )}`}
                        >
                          {rep.polarity === 'POSITIVE' ? 'Positive' : 'Occurrence'}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {rep.occurrenceType}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                        {rep.title}
                      </h3>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {rep.student.firstName} {rep.student.lastName} (
                        {rep.student.regNumber} &bull; {rep.student.classArm.label})
                        {' • '}Occurred {formatDisplayDateTime(rep.occurredAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {rep.status !== 'PUBLISHED' && userRole === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusAction(rep.id, 'APPROVE_PUBLISH')
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve &amp; publish
                        </button>
                      )}
                      {rep.status === 'DRAFT' && userRole !== 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusAction(rep.id, 'SUBMIT_FOR_APPROVAL')
                          }
                          className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                        >
                          Submit for approval
                        </button>
                      )}
                      {rep.status === 'PUBLISHED' && userRole === 'ADMIN' && (
                        <button
                          type="button"
                          onClick={() => handleStatusAction(rep.id, 'UNPUBLISH')}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Unpublish
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                    <p>
                      <strong>Description:</strong> {rep.description}
                    </p>
                    {rep.symptoms && (
                      <p>
                        <strong>Symptoms / observations:</strong> {rep.symptoms}
                      </p>
                    )}
                    <p>
                      <strong>Action taken:</strong> {rep.actionTaken}
                    </p>
                    <p>
                      <strong>Medication:</strong>{' '}
                      {rep.medicationAdministered || 'None'} &bull;{' '}
                      <strong>Outcome:</strong> {rep.outcome}
                    </p>
                    <p className="text-slate-500">
                      Logged by {rep.reporterName} ({rep.reporterDesignation})
                      {rep.term?.label ? ` • ${rep.term.label}` : ''}
                    </p>
                  </div>

                  {rep.internalNotes && (
                    <div className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                      <span className="font-bold">Internal staff-only notes: </span>
                      {rep.internalNotes}
                    </div>
                  )}

                  {/* Attachments + Add Attachment Control */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 tabular-nums">
                        <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                        Attachments ({rep.attachments.length})
                      </span>
                      {rep.status !== 'PUBLISHED' && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                          <Upload className="h-3 w-3" aria-hidden="true" />
                          Attach media
                          <input
                            type="file"
                            multiple
                            className="hidden"
                            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm"
                            onChange={(e) => {
                              handleUploadExtraAttachment(rep.id, e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>

                    {rep.attachments.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {rep.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                          >
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noreferrer"
                              className="truncate font-medium text-pearl-700 dark:text-pearl-300 hover:underline"
                            >
                              {att.caption || att.originalName}
                            </a>
                            {rep.status !== 'PUBLISHED' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAttachment(att.id)}
                                aria-label={`Remove ${att.originalName}`}
                                className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Report-Scoped Parent Remarks & Staff Replies */}
                  <ReportRemarksThread
                    remarks={rep.remarks}
                    endpoint={`/api/medical-reports/${rep.id}/remarks`}
                    placeholder="Reply to parent remarks on this medical report..."
                    emptyLabel="No parent or staff remarks yet."
                    onRemarkAdded={(rem) => handleRemarkAdded(rep.id, rem)}
                  />
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
