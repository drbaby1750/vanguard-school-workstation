'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Printer,
  Send,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  downloadCsv,
  formatShortDate,
  ptaBadgeClass,
  type PtaActionRecord,
  type PtaAttendanceRecord,
  type PtaDashboardPayload,
  type PtaMeetingRecord,
  type PtaResolutionRecord,
} from './pta-ui-types';
import { formatDisplayTime, getStatusLabel } from '@/lib/ui-badges';

export type PtaTabKey =
  | 'OVERVIEW'
  | 'CALENDAR'
  | 'SCHEDULE'
  | 'UPCOMING'
  | 'PAST'
  | 'ATTENDANCE'
  | 'AGENDAS'
  | 'MINUTES'
  | 'RESOLUTIONS'
  | 'ACTIONS'
  | 'FEEDBACK'
  | 'REPORTS'
  | 'SETTINGS';

interface PtaRecordsWorkspaceProps {
  activeTab: PtaTabKey;
  data: PtaDashboardPayload;
  selectedMeetingId: string;
  onSelectMeetingId: (id: string) => void;
  onRefresh: () => Promise<void>;
  onBanner: (type: 'success' | 'error', msg: string) => void;
}

export function PtaRecordsWorkspace({
  activeTab,
  data,
  selectedMeetingId,
  onSelectMeetingId,
  onRefresh,
  onBanner,
}: PtaRecordsWorkspaceProps) {
  const perms = data.permissions;
  const meetings = data.meetings;
  const selectedMeeting: PtaMeetingRecord | null =
    meetings.find((m) => m.id === selectedMeetingId) ?? meetings[0] ?? null;

  const [busy, setBusy] = useState(false);

  // Attendance form & correction modal state
  const [attMode, setAttMode] = useState<'PARENT' | 'STAFF' | 'REPRESENTATIVE'>('PARENT');
  const [attGuardianId, setAttGuardianId] = useState('');
  const [attStaffId, setAttStaffId] = useState('');
  const [attRepName, setAttRepName] = useState('');
  const [attStatus, setAttStatus] = useState<'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'>('PRESENT');
  const [attRemarks, setAttRemarks] = useState('');
  const [correctingRow, setCorrectingRow] = useState<PtaAttendanceRecord | null>(null);
  const [correctStatus, setCorrectStatus] = useState<'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'>('PRESENT');
  const [correctReason, setCorrectReason] = useState('');

  // Agenda form state
  const [agTitle, setAgTitle] = useState('');
  const [agDesc, setAgDesc] = useState('');
  const [agPresenterId, setAgPresenterId] = useState('');
  const [agDuration, setAgDuration] = useState('15');

  // Minutes editor state (tracked per selectedMeeting)
  const [minPresiding, setMinPresiding] = useState('');
  const [minTaker, setMinTaker] = useState('');
  const [minAttendeesSummary, setMinAttendeesSummary] = useState('');
  const [minOpening, setMinOpening] = useState('');
  const [minDiscussions, setMinDiscussions] = useState('');
  const [minObservations, setMinObservations] = useState('');
  const [minContributions, setMinContributions] = useState('');
  const [minDecisions, setMinDecisions] = useState('');
  const [minResolutions, setMinResolutions] = useState('');
  const [minClosing, setMinClosing] = useState('');
  const [minNextDate, setMinNextDate] = useState('');
  const [amendModalOpen, setAmendModalOpen] = useState(false);
  const [amendReason, setAmendReason] = useState('');

  useEffect(() => {
    const m = selectedMeeting;
    if (!m) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const min = m.minutes;
      setMinPresiding(min?.presidingOfficerName ?? m.organizerName);
      setMinTaker(min?.minuteTakerName ?? '');
      setMinAttendeesSummary(min?.attendeesSummary ?? '');
      setMinOpening(min?.openingRemarks ?? '');
      setMinDiscussions(min?.agendaDiscussions ?? '');
      setMinObservations(min?.keyObservations ?? '');
      setMinContributions(min?.parentContributions ?? '');
      setMinDecisions(min?.decisionsSummary ?? '');
      setMinResolutions(min?.resolutionsSummary ?? '');
      setMinClosing(min?.closingRemarks ?? '');
      setMinNextDate(min?.nextMeetingDate ? min.nextMeetingDate.slice(0, 10) : '');
    });
    return () => {
      active = false;
    };
  }, [selectedMeeting]);

  // Resolution state
  const [resTitle, setResTitle] = useState('');
  const [resDesc, setResDesc] = useState('');
  const [resStaffId, setResStaffId] = useState('');
  const [resDeptId, setResDeptId] = useState('');
  const [resTargetDate, setResTargetDate] = useState('');
  const [resStatus, setResStatus] = useState('PROPOSED');
  const [resVisible, setResVisible] = useState(true);
  const [editingRes, setEditingRes] = useState<PtaResolutionRecord | null>(null);

  // Follow-up action state
  const [actTitle, setActTitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actResolutionId, setActResolutionId] = useState('');
  const [actStaffId, setActStaffId] = useState('');
  const [actDeptId, setActDeptId] = useState('');
  const [actDueDate, setActDueDate] = useState('');
  const [actPriority, setActPriority] = useState('MEDIUM');
  const [actNotify, setActNotify] = useState(true);
  const [actVisibleParents, setActVisibleParents] = useState(false);
  const [editingAction, setEditingAction] = useState<PtaActionRecord | null>(null);
  const [actEditStatus, setActEditStatus] = useState('IN_PROGRESS');
  const [actEditNotes, setActEditNotes] = useState('');

  // Feedback moderation state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Attachment upload state
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadVisible, setUploadVisible] = useState(true);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState(data.settings);

  async function apiJson(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onBanner('error', json.error || `Request failed (${res.status})`);
        return null;
      }
      await onRefresh();
      return json;
    } finally {
      setBusy(false);
    }
  }

  async function uploadScopeAttachment(
    scope: 'INVITATION' | 'AGENDA' | 'MINUTES' | 'RESOLUTION' | 'ACTION',
    file: File,
    extras?: { minutesId?: string; resolutionId?: string; actionId?: string }
  ) {
    if (!selectedMeeting) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('meetingId', selectedMeeting.id);
      fd.append('scope', scope);
      fd.append('visibleToParents', String(uploadVisible));
      if (uploadCaption.trim()) fd.append('caption', uploadCaption.trim());
      if (extras?.minutesId) fd.append('minutesId', extras.minutesId);
      if (extras?.resolutionId) fd.append('resolutionId', extras.resolutionId);
      if (extras?.actionId) fd.append('actionId', extras.actionId);
      fd.append('file', file);

      const res = await fetch('/api/pta/attachments', { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onBanner('error', json.error || 'Failed to upload PTA document.');
        return;
      }
      setUploadCaption('');
      onBanner('success', `Uploaded ${file.name} (${scope}).`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  const meetingSelector = (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
      <label
        htmlFor="pta-active-meeting"
        className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
      >
        Active meeting
      </label>
      <select
        id="pta-active-meeting"
        value={selectedMeeting?.id ?? ''}
        onChange={(e) => {
          onSelectMeetingId(e.target.value);
        }}
        className="flex-1 min-w-[260px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm"
      >
        {meetings.length === 0 && <option value="">No PTA meetings match current filters</option>}
        {meetings.map((m) => (
          <option key={m.id} value={m.id}>
            {m.meetingCode} — {m.title} ({formatShortDate(m.scheduledDate)} • {getStatusLabel(m.status)})
          </option>
        ))}
      </select>
    </div>
  );

  // ---------------- TAB: ATTENDANCE ----------------
  if (activeTab === 'ATTENDANCE') {
    const meetingAttendance = selectedMeeting
      ? data.attendances.filter((a) => a.meetingId === selectedMeeting.id)
      : [];
    const meetingInvites = selectedMeeting
      ? data.invitations.filter((i) => i.meetingId === selectedMeeting.id)
      : [];

    const handleRecordAttendance = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedMeeting) return;
      const payload: Record<string, unknown> = {
        meetingId: selectedMeeting.id,
        attendeeCategory: attMode,
        status: attStatus,
        remarks: attRemarks || undefined,
      };
      if (attMode === 'PARENT') payload.guardianId = attGuardianId;
      else if (attMode === 'STAFF') payload.staffId = attStaffId;
      else payload.attendeeName = attRepName;

      const res = await apiJson('/api/pta/attendance', 'POST', payload);
      if (res) {
        onBanner('success', `Attendance recorded (${getStatusLabel(attStatus)}).`);
        setAttGuardianId('');
        setAttStaffId('');
        setAttRepName('');
        setAttRemarks('');
      }
    };

    return (
      <div className="space-y-5">
        {meetingSelector}

        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
          RSVP confirmations remain separate from physical attendance. Record parents as present, late, absent, or excused after manual staff verification below.
        </div>

        {perms.canRecordAttendance && selectedMeeting && (
          <form
            onSubmit={handleRecordAttendance}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Manual check-in and attendance
              </h3>
              <div className="flex gap-2" role="group" aria-label="Attendee category">
                {(['PARENT', 'STAFF', 'REPRESENTATIVE'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={attMode === mode}
                    onClick={() => setAttMode(mode)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                      attMode === mode
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {mode === 'PARENT' ? 'Parent' : mode === 'STAFF' ? 'Staff' : 'Representative'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {attMode === 'PARENT' && (
                <div className="md:col-span-2">
                  <label htmlFor="pta-att-parent" className="block text-xs font-medium mb-1">
                    Parent
                  </label>
                  <select
                    id="pta-att-parent"
                    required
                    value={attGuardianId}
                    onChange={(e) => setAttGuardianId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="">Select parent...</option>
                    {data.referenceData.guardians.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} (
                        {g.students
                          .map((s) => `${s.student.firstName} ${s.student.lastName} - ${s.student.classArm.label}`)
                          .join(', ')}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {attMode === 'STAFF' && (
                <div className="md:col-span-2">
                  <label htmlFor="pta-att-staff" className="block text-xs font-medium mb-1">
                    Staff member or organiser
                  </label>
                  <select
                    id="pta-att-staff"
                    required
                    value={attStaffId}
                    onChange={(e) => setAttStaffId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="">Select staff...</option>
                    {data.referenceData.staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.jobTitle || st.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {attMode === 'REPRESENTATIVE' && (
                <div className="md:col-span-2">
                  <label htmlFor="pta-att-rep" className="block text-xs font-medium mb-1">
                    Authorised representative name
                  </label>
                  <input
                    id="pta-att-rep"
                    required
                    value={attRepName}
                    onChange={(e) => setAttRepName(e.target.value)}
                    placeholder="Full name of proxy attendee"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="pta-att-status" className="block text-xs font-medium mb-1">
                  Status
                </label>
                <select
                  id="pta-att-status"
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="PRESENT">Present</option>
                  <option value="LATE">Late</option>
                  <option value="ABSENT">Absent</option>
                  <option value="EXCUSED">Excused</option>
                </select>
              </div>

              <div>
                <label htmlFor="pta-att-remarks" className="block text-xs font-medium mb-1">
                  Remarks
                </label>
                <input
                  id="pta-att-remarks"
                  value={attRemarks}
                  onChange={(e) => setAttRemarks(e.target.value)}
                  placeholder="Optional check-in note"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                Record attendance
              </button>
            </div>
          </form>
        )}

        {/* Quick Check-In from Invited Guardians */}
        {perms.canRecordAttendance && meetingInvites.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              Invited parents roll ({meetingInvites.length})
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto">
              {meetingInvites.map((inv) => {
                const already = meetingAttendance.find((a) => a.guardianId === inv.guardianId);
                return (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{inv.guardian.name}</p>
                      <p className="text-slate-500 truncate">
                        RSVP: {getStatusLabel(inv.rsvpStatus)} {inv.proxyAttendeeName ? `• Proxy: ${inv.proxyAttendeeName}` : ''}
                      </p>
                    </div>
                    {already ? (
                      <span className={`px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(already.status)}`}>
                        {getStatusLabel(already.status)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !selectedMeeting}
                        onClick={async () => {
                          if (!selectedMeeting) return;
                          const r = await apiJson('/api/pta/attendance', 'POST', {
                            meetingId: selectedMeeting.id,
                            attendeeCategory: 'PARENT',
                            guardianId: inv.guardianId,
                            studentId: inv.studentId,
                            status: 'PRESENT',
                          });
                          if (r) onBanner('success', `Checked in ${inv.guardian.name}.`);
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800 shrink-0"
                      >
                        Check In
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Attendance Register Table */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-700">
            <h4 className="text-sm font-bold">
              Verified Attendance Register ({meetingAttendance.length})
            </h4>
            {perms.canExportRecords && meetingAttendance.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `pta-attendance-${selectedMeeting?.meetingCode ?? 'register'}.csv`,
                    ['Meeting', 'Category', 'Attendee', 'Class Arm', 'Status', 'Check In', 'Check Out', 'Recorded By', 'Remarks'],
                    meetingAttendance.map((a) => [
                      a.meeting.meetingCode,
                      a.attendeeCategory,
                      a.attendeeName,
                      a.classArmLabel ?? '',
                      a.status,
                      a.checkInTime ?? '',
                      a.checkOutTime ?? '',
                      a.recordedByName,
                      a.remarks ?? '',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="text-left p-3">Attendee</th>
                  <th className="text-left p-3">Category</th>
                  <th className="text-left p-3">Class</th>
                  <th className="text-left p-3">Status</th>
                  <th className="text-left p-3">Check-In / Out</th>
                  <th className="text-left p-3">Recorded By</th>
                  <th className="text-right p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {meetingAttendance.map((att) => (
                  <tr key={att.id}>
                    <td className="p-3 font-semibold">{att.attendeeName}</td>
                    <td className="p-3">{att.attendeeCategory}</td>
                    <td className="p-3">{att.classArmLabel || '—'}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(att.status)}`}>
                        {getStatusLabel(att.status)}
                      </span>
                    </td>
                    <td className="p-3 text-slate-500 tabular-nums">
                      {att.checkInTime ? formatDisplayTime(att.checkInTime) : '—'}
                      {att.checkOutTime
                        ? ` – ${formatDisplayTime(att.checkOutTime)}`
                        : ''}
                    </td>
                    <td className="p-3">{att.recordedByName}</td>
                    <td className="p-3 text-right space-x-2">
                      {perms.canRecordAttendance && !att.checkOutTime && (att.status === 'PRESENT' || att.status === 'LATE') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const r = await apiJson('/api/pta/attendance', 'PATCH', {
                              id: att.id,
                              action: 'CHECK_OUT',
                            });
                            if (r) onBanner('success', `Checked out ${att.attendeeName}.`);
                          }}
                          className="text-sky-700 dark:text-sky-400 font-semibold hover:underline"
                        >
                          Check Out
                        </button>
                      )}
                      {perms.canRecordAttendance && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingRow(att);
                            setCorrectStatus(att.status as 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED');
                            setCorrectReason('');
                          }}
                          className="text-amber-700 dark:text-amber-400 font-semibold hover:underline"
                        >
                          Correct
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {meetingAttendance.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      No verified attendance recorded for this meeting yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {correctingRow && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pta-correct-attendance-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700">
              <h4 id="pta-correct-attendance-title" className="text-sm font-bold">
                Correct attendance: {correctingRow.attendeeName}
              </h4>
              <div>
                <label htmlFor="pta-correct-status" className="block text-xs font-medium mb-1">
                  New status
                </label>
                <select
                  id="pta-correct-status"
                  value={correctStatus}
                  onChange={(e) => setCorrectStatus(e.target.value as 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="PRESENT">Present</option>
                  <option value="LATE">Late</option>
                  <option value="ABSENT">Absent</option>
                  <option value="EXCUSED">Excused</option>
                </select>
              </div>
              <div>
                <label htmlFor="pta-correct-reason" className="block text-xs font-medium mb-1">
                  Correction reason
                </label>
                <textarea
                  id="pta-correct-reason"
                  rows={3}
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  placeholder="Explain why attendance status is being corrected"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectingRow(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !correctReason.trim()}
                  onClick={async () => {
                    const r = await apiJson('/api/pta/attendance', 'PATCH', {
                      id: correctingRow.id,
                      action: 'CORRECT',
                      status: correctStatus,
                      correctionReason: correctReason.trim(),
                    });
                    if (r) {
                      setCorrectingRow(null);
                      onBanner('success', 'Attendance correction logged in audit history.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Save Audited Correction
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: AGENDAS ----------------
  if (activeTab === 'AGENDAS') {
    const canEditAgenda = perms.canCreateMinutes || perms.canEditMeetings;
    const agendaItems = selectedMeeting?.agendaItems ?? [];
    const agendaAttachments = (selectedMeeting?.attachments ?? []).filter((a) => a.scope === 'AGENDA');

    return (
      <div className="space-y-5">
        {meetingSelector}

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">
                Meeting Agenda — {selectedMeeting?.meetingCode ?? 'None Selected'}
              </h3>
              <p className="text-xs text-slate-500">
                Published version: v{selectedMeeting?.publishedVersion ?? 0}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Agenda
              </button>
              {canEditAgenda && selectedMeeting && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const r = await apiJson('/api/pta/agendas', 'POST', {
                      action: 'PUBLISH_AGENDA',
                      meetingId: selectedMeeting.id,
                    });
                    if (r) onBanner('success', `Published agenda snapshot v${r.publishedVersion}.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Publish Agenda
                </button>
              )}
            </div>
          </div>

          {canEditAgenda && selectedMeeting && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!agTitle.trim()) return;
                const r = await apiJson('/api/pta/agendas', 'POST', {
                  meetingId: selectedMeeting.id,
                  title: agTitle.trim(),
                  description: agDesc.trim() || undefined,
                  presenterStaffId: agPresenterId || undefined,
                  durationMinutes: Number(agDuration) || undefined,
                });
                if (r) {
                  setAgTitle('');
                  setAgDesc('');
                  onBanner('success', 'Agenda item added.');
                }
              }}
              className="grid grid-cols-1 md:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg"
            >
              <input
                required
                aria-label="Agenda item title"
                value={agTitle}
                onChange={(e) => setAgTitle(e.target.value)}
                placeholder="Agenda item title *"
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                aria-label="Agenda item presenter"
                value={agPresenterId}
                onChange={(e) => setAgPresenterId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Presenter (optional)</option>
                {data.referenceData.staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                aria-label="Duration in minutes"
                min={1}
                max={240}
                value={agDuration}
                onChange={(e) => setAgDuration(e.target.value)}
                placeholder="Mins"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add item
              </button>
              <input
                aria-label="Agenda item briefing notes"
                value={agDesc}
                onChange={(e) => setAgDesc(e.target.value)}
                placeholder="Optional briefing notes or discussion context"
                className="md:col-span-5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </form>
          )}

          <div className="space-y-2">
            {agendaItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                    <span className="text-sm font-semibold">{item.title}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(item.status)}`}>
                      {getStatusLabel(item.status)}
                    </span>
                    {item.durationMinutes ? (
                      <span className="text-xs text-slate-500">{item.durationMinutes} min</span>
                    ) : null}
                  </div>
                  {item.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{item.description}</p>}
                  {item.presenterName && <p className="text-[11px] text-slate-500 mt-0.5">Presenter: {item.presenterName}</p>}
                </div>

                {canEditAgenda && (
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={`Status for agenda item ${item.title}`}
                      value={item.status}
                      onChange={async (e) => {
                        await apiJson('/api/pta/agendas', 'PATCH', {
                          id: item.id,
                          status: e.target.value,
                        });
                      }}
                      className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                    >
                      <option value="PENDING">Pending</option>
                      <option value="DISCUSSED">Discussed</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="DEFERRED">Deferred</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      onClick={() => apiJson('/api/pta/agendas', 'PATCH', { id: item.id, direction: 'UP' })}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                      title="Move up"
                      aria-label={`Move ${item.title} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === agendaItems.length - 1}
                      onClick={() => apiJson('/api/pta/agendas', 'PATCH', { id: item.id, direction: 'DOWN' })}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                      title="Move down"
                      aria-label={`Move ${item.title} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => apiJson(`/api/pta/agendas?id=${encodeURIComponent(item.id)}`, 'DELETE')}
                      className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                      title="Delete item"
                      aria-label={`Delete agenda item ${item.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))}
            {agendaItems.length === 0 && (
              <p className="text-xs text-slate-500 py-4 text-center">No agenda items yet.</p>
            )}
          </div>

          {selectedMeeting && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" /> Agenda supporting documents ({agendaAttachments.length})
                </span>
                {canEditAgenda && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Attachment caption"
                      value={uploadCaption}
                      onChange={(e) => setUploadCaption(e.target.value)}
                      placeholder="Optional caption..."
                      className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Upload className="h-3.5 w-3.5" />
                      Attach File
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.csv,.txt"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadScopeAttachment('AGENDA', f);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
              {agendaAttachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded">
                  <a href={att.url} target="_blank" rel="noreferrer" className="text-emerald-700 dark:text-emerald-400 underline font-medium">
                    {att.originalName} ({Math.round(att.sizeBytes / 1024)} KB)
                  </a>
                  {canEditAgenda && (
                    <button
                      type="button"
                      onClick={() => apiJson(`/api/pta/attachments?id=${encodeURIComponent(att.id)}`, 'DELETE')}
                      className="text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------- TAB: MINUTES ----------------
  if (activeTab === 'MINUTES') {
    const mins = selectedMeeting?.minutes ?? null;
    const isLocked = mins?.status === 'APPROVED' || mins?.status === 'PUBLISHED';
    const minutesAttachments = (selectedMeeting?.attachments ?? []).filter((a) => a.scope === 'MINUTES');

    const saveMinutesAction = async (
      action: 'DRAFT_SAVE' | 'SUBMIT_FOR_REVIEW' | 'APPROVE' | 'PUBLISH' | 'ADD_AMENDMENT',
      amendmentReasonText?: string
    ) => {
      if (!selectedMeeting) return;
      const r = await apiJson('/api/pta/minutes', 'POST', {
        meetingId: selectedMeeting.id,
        action,
        presidingOfficerName: minPresiding,
        minuteTakerName: minTaker,
        attendeesSummary: minAttendeesSummary,
        openingRemarks: minOpening,
        agendaDiscussions: minDiscussions,
        keyObservations: minObservations,
        parentContributions: minContributions,
        decisionsSummary: minDecisions,
        resolutionsSummary: minResolutions,
        closingRemarks: minClosing,
        nextMeetingDate: minNextDate || null,
        ...(amendmentReasonText ? { amendmentReason: amendmentReasonText } : {}),
      });
      if (r) {
        onBanner('success', `Minutes action ${action.replace(/_/g, ' ')} completed.`);
        setAmendModalOpen(false);
        setAmendReason('');
      }
    };

    return (
      <div className="space-y-5">
        {meetingSelector}

        {selectedMeeting && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-700" />
                  Formal Meeting Minutes — {selectedMeeting.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                  <span className={`px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(mins?.status ?? 'DRAFT')}`}>
                    {mins?.status ?? 'NOT STARTED'}
                  </span>
                  <span className="text-slate-500">Version v{mins?.version ?? 0}</span>
                  {mins?.approvedByName && (
                    <span className="text-slate-500">• Approved by {mins.approvedByName}</span>
                  )}
                  {mins?.publishedAt && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      • Published {formatShortDate(mins.publishedAt)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Minutes
                </button>
                {perms.canCreateMinutes && !isLocked && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveMinutesAction('DRAFT_SAVE')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveMinutesAction('SUBMIT_FOR_REVIEW')}
                      className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                    >
                      Submit for Review
                    </button>
                  </>
                )}
                {perms.canApproveMinutes && mins && (mins.status === 'DRAFT' || mins.status === 'UNDER_REVIEW') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveMinutesAction('APPROVE')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Approve Minutes
                  </button>
                )}
                {perms.canPublishMinutes && mins && mins.status === 'APPROVED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveMinutesAction('PUBLISH')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
                  >
                    Publish Minutes
                  </button>
                )}
                {isLocked && (perms.canApproveMinutes || perms.canPublishMinutes) && (
                  <button
                    type="button"
                    onClick={() => setAmendModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Record Formal Amendment
                  </button>
                )}
              </div>
            </div>

            {isLocked && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                These minutes are officially {getStatusLabel(mins?.status ?? '').toLowerCase()}. Direct editing is locked; authorised approvers may record an audited amendment.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="pta-min-presiding" className="block text-xs font-medium mb-1">
                  Presiding officer
                </label>
                <input
                  id="pta-min-presiding"
                  disabled={isLocked}
                  value={minPresiding}
                  onChange={(e) => setMinPresiding(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="pta-min-taker" className="block text-xs font-medium mb-1">
                  Minute taker or secretary
                </label>
                <input
                  id="pta-min-taker"
                  disabled={isLocked}
                  value={minTaker}
                  onChange={(e) => setMinTaker(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="pta-min-next-date" className="block text-xs font-medium mb-1">
                  Proposed next PTA meeting date
                </label>
                <input
                  id="pta-min-next-date"
                  type="date"
                  disabled={isLocked}
                  value={minNextDate}
                  onChange={(e) => setMinNextDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                ['Attendees summary', minAttendeesSummary, setMinAttendeesSummary],
                ['Opening remarks', minOpening, setMinOpening],
                ['Agenda discussions', minDiscussions, setMinDiscussions],
                ['Key observations', minObservations, setMinObservations],
                ['Parent contributions and Q&A', minContributions, setMinContributions],
                ['Decisions summary', minDecisions, setMinDecisions],
                ['Resolutions summary', minResolutions, setMinResolutions],
                ['Closing remarks', minClosing, setMinClosing],
              ].map(([label, val, setter], idx) => (
                <div key={String(label)}>
                  <label htmlFor={`pta-min-${idx}`} className="block text-xs font-semibold mb-1">
                    {String(label)}
                  </label>
                  <textarea
                    id={`pta-min-${idx}`}
                    rows={3}
                    disabled={isLocked && !amendModalOpen}
                    value={String(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
              ))}
            </div>

            {/* Minutes Attachments */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5" /> Signed Minutes / Attachments ({minutesAttachments.length})
                </span>
                {(perms.canCreateMinutes || perms.canApproveMinutes || perms.canPublishMinutes) && (
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={uploadVisible}
                        onChange={(e) => setUploadVisible(e.target.checked)}
                      />
                      Visible to Parents
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Minutes Document
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadScopeAttachment('MINUTES', f, { minutesId: mins?.id });
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
              {minutesAttachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded">
                  <a href={att.url} target="_blank" rel="noreferrer" className="text-emerald-700 dark:text-emerald-400 underline font-medium">
                    {att.originalName} ({att.visibleToParents ? 'Parent-visible' : 'Internal'})
                  </a>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => apiJson(`/api/pta/attachments?id=${encodeURIComponent(att.id)}`, 'DELETE')}
                      className="text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            {mins && mins.revisions.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Minutes Revision & Approval Trail
                </h4>
                <div className="space-y-1.5">
                  {mins.revisions.map((rev) => (
                    <div key={rev.id} className="text-xs flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5">
                      <span>
                        <strong>v{rev.version}</strong> • {rev.revisionType} by {rev.authorName}
                        {rev.amendmentReason ? ` — Reason: ${rev.amendmentReason}` : ''}
                      </span>
                      <span className="text-slate-500">{formatShortDate(rev.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {amendModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pta-amend-minutes-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-lg w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700">
              <h4 id="pta-amend-minutes-title" className="text-sm font-bold">
                Formal amendment to locked minutes
              </h4>
              <p className="text-xs text-slate-500">
                Amending locked minutes creates a new version and keeps the previous version in history.
              </p>
              <div>
                <label htmlFor="pta-amend-decisions" className="block text-xs font-medium mb-1">
                  Updated decisions summary
                </label>
                <textarea
                  id="pta-amend-decisions"
                  rows={3}
                  value={minDecisions}
                  onChange={(e) => setMinDecisions(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pta-amend-reason" className="block text-xs font-medium mb-1">
                  Amendment reason
                </label>
                <textarea
                  id="pta-amend-reason"
                  rows={2}
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="Why is this formal amendment required?"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAmendModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !amendReason.trim()}
                  onClick={() => saveMinutesAction('ADD_AMENDMENT', amendReason.trim())}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Submit Audited Amendment
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: RESOLUTIONS ----------------
  if (activeTab === 'RESOLUTIONS') {
    return (
      <div className="space-y-5">
        {perms.canManageResolutions && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!selectedMeeting) {
                onBanner('error', 'Select or schedule a PTA meeting first.');
                return;
              }
              const r = await apiJson('/api/pta/resolutions', 'POST', {
                meetingId: selectedMeeting.id,
                title: resTitle,
                description: resDesc,
                responsibleStaffId: resStaffId || undefined,
                responsibleDepartmentId: resDeptId || undefined,
                targetCompletionDate: resTargetDate || undefined,
                status: resStatus,
                visibleToParents: resVisible,
              });
              if (r) {
                setResTitle('');
                setResDesc('');
                setResTargetDate('');
                onBanner('success', `Recorded PTA resolution ${r.resolution?.referenceCode ?? ''}.`);
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">Record PTA resolution or decision</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                aria-label="Meeting for resolution"
                value={selectedMeeting?.id ?? ''}
                onChange={(e) => onSelectMeetingId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.meetingCode} — {m.title}
                  </option>
                ))}
              </select>
              <input
                required
                aria-label="Resolution title"
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Resolution title *"
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                aria-label="Responsible staff member"
                value={resStaffId}
                onChange={(e) => setResStaffId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Responsible staff (optional)</option>
                {data.referenceData.staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Responsible department"
                value={resDeptId}
                onChange={(e) => setResDeptId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Responsible department (optional)</option>
                {data.referenceData.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="date"
                  aria-label="Target completion date"
                  value={resTargetDate}
                  onChange={(e) => setResTargetDate(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <select
                  aria-label="Initial resolution status"
                  value={resStatus}
                  onChange={(e) => setResStatus(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="PROPOSED">Proposed</option>
                  <option value="APPROVED">Approved</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="DEFERRED">Deferred</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>
            </div>
            <textarea
              required
              aria-label="Resolution decision details"
              rows={2}
              value={resDesc}
              onChange={(e) => setResDesc(e.target.value)}
              placeholder="Resolution decision details *"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={resVisible}
                  onChange={(e) => setResVisible(e.target.checked)}
                />
                Visible to parents and teachers when published
              </label>
              <button
                type="submit"
                disabled={busy || meetings.length === 0}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Record resolution
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="text-sm font-bold">PTA resolutions register ({data.resolutions.length})</h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.resolutions.map((res) => (
              <div key={res.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 flex-1 min-w-[260px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {res.referenceCode}
                    </span>
                    <span className="font-bold text-sm">{res.title}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(res.status)}`}>
                      {getStatusLabel(res.status)}
                    </span>
                    <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      {res.visibleToParents ? <Eye className="h-3 w-3 text-emerald-600" aria-hidden="true" /> : <EyeOff className="h-3 w-3" aria-hidden="true" />}
                      {res.visibleToParents ? 'Visible to parents' : 'Internal'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{res.description}</p>
                  <p className="text-[11px] text-slate-500">
                    Meeting: {res.meeting.meetingCode} • Owner: {res.responsibleName || 'Unassigned'} • Target: {formatShortDate(res.targetCompletionDate)}
                  </p>
                </div>

                {perms.canManageResolutions && (
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Status for ${res.referenceCode}`}
                      value={res.status}
                      onChange={async (e) => {
                        const r = await apiJson('/api/pta/resolutions', 'PATCH', {
                          id: res.id,
                          status: e.target.value,
                        });
                        if (r) onBanner('success', `${res.referenceCode} status updated.`);
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                    >
                      <option value="PROPOSED">Proposed</option>
                      <option value="APPROVED">Approved</option>
                      <option value="IN_PROGRESS">In progress</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="DEFERRED">Deferred</option>
                      <option value="REJECTED">Rejected</option>
                      <option value="CANCELLED">Cancelled</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setEditingRes(res)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                    >
                      Change visibility
                    </button>
                  </div>
                )}
              </div>
            ))}
            {data.resolutions.length === 0 && (
              <p className="p-6 text-center text-xs text-slate-500">No PTA resolutions recorded yet.</p>
            )}
          </div>
        </div>

        {editingRes && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pta-res-visibility-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700">
              <h4 id="pta-res-visibility-title" className="text-sm font-bold">
                {editingRes.referenceCode} visibility
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Currently: <strong>{editingRes.visibleToParents ? 'Visible to parents and teachers' : 'Internal staff only'}</strong>.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRes(null)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const r = await apiJson('/api/pta/resolutions', 'PATCH', {
                      id: editingRes.id,
                      visibleToParents: !editingRes.visibleToParents,
                    });
                    if (r) {
                      setEditingRes(null);
                      onBanner('success', 'Updated resolution visibility.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  Confirm Switch
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: FOLLOW-UP ACTIONS ----------------
  if (activeTab === 'ACTIONS') {
    return (
      <div className="space-y-5">
        {perms.canAssignActions && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!selectedMeeting) {
                onBanner('error', 'Select a PTA meeting first.');
                return;
              }
              const r = await apiJson('/api/pta/actions', 'POST', {
                meetingId: selectedMeeting.id,
                resolutionId: actResolutionId || undefined,
                title: actTitle,
                description: actDesc || undefined,
                assignedStaffId: actStaffId || undefined,
                assignedDepartmentId: actDeptId || undefined,
                dueDate: actDueDate,
                priority: actPriority,
                visibleToParents: actVisibleParents,
                notifyAssignee: actNotify,
              });
              if (r) {
                setActTitle('');
                setActDesc('');
                setActDueDate('');
                onBanner('success', 'Follow-up action assigned.');
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold">Assign follow-up action item</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                aria-label="Meeting for follow-up action"
                value={selectedMeeting?.id ?? ''}
                onChange={(e) => onSelectMeetingId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.meetingCode} — {m.title}
                  </option>
                ))}
              </select>
              <input
                required
                aria-label="Action item title"
                value={actTitle}
                onChange={(e) => setActTitle(e.target.value)}
                placeholder="Action item title *"
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                aria-label="Assigned staff member"
                value={actStaffId}
                onChange={(e) => setActStaffId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Assign staff member...</option>
                {data.referenceData.staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Assigned department"
                value={actDeptId}
                onChange={(e) => setActDeptId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Or department...</option>
                {data.referenceData.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Linked resolution"
                value={actResolutionId}
                onChange={(e) => setActResolutionId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Link resolution (optional)</option>
                {data.resolutions
                  .filter((r) => !selectedMeeting || r.meetingId === selectedMeeting.id)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.referenceCode} — {r.title}
                    </option>
                  ))}
              </select>
              <input
                required
                aria-label="Action due date"
                type="date"
                value={actDueDate}
                onChange={(e) => setActDueDate(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                aria-label="Action priority"
                value={actPriority}
                onChange={(e) => setActPriority(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
              <input
                aria-label="Instructions or deliverable"
                value={actDesc}
                onChange={(e) => setActDesc(e.target.value)}
                placeholder="Instructions or deliverable"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={actNotify} onChange={(e) => setActNotify(e.target.checked)} />
                  Notify Assignee In-App
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={actVisibleParents}
                    onChange={(e) => setActVisibleParents(e.target.checked)}
                  />
                  Show in Parent Portal
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Assign action
              </button>
            </div>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="text-sm font-bold">Follow-up action tracker ({data.actions.length})</h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.actions.map((act) => (
              <div key={act.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-[260px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{act.title}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(act.effectiveStatus)}`}>
                      {getStatusLabel(act.effectiveStatus)}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                      {getStatusLabel(act.priority)}
                    </span>
                    {act.isOverdue && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 dark:text-rose-400 font-semibold">
                        <AlertTriangle className="h-3 w-3" /> Overdue
                      </span>
                    )}
                  </div>
                  {act.description && <p className="text-xs text-slate-600 dark:text-slate-300">{act.description}</p>}
                  <p className="text-[11px] text-slate-500">
                    Assigned: <strong>{act.assignedToName}</strong> • Due: {formatShortDate(act.dueDate)} • Meeting: {act.meeting.meetingCode}
                    {act.resolution ? ` • Resolution: ${act.resolution.referenceCode}` : ''}
                  </p>
                  {act.progressNotes && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">Note: {act.progressNotes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(perms.canAssignActions || perms.canUpdateActions) && act.assignedStaffId && act.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const r = await apiJson('/api/pta/actions', 'PATCH', {
                          id: act.id,
                          op: 'NOTIFY_DUE',
                        });
                        if (r) onBanner('success', `Sent in-app reminder to ${act.assignedToName}.`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      Remind
                    </button>
                  )}
                  {perms.canUpdateActions && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAction(act);
                        setActEditStatus(act.status);
                        setActEditNotes(act.progressNotes ?? '');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Update Progress
                    </button>
                  )}
                </div>
              </div>
            ))}
            {data.actions.length === 0 && (
              <p className="p-6 text-center text-xs text-slate-500">No follow-up actions created yet.</p>
            )}
          </div>
        </div>

        {editingAction && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pta-edit-action-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700">
              <h4 id="pta-edit-action-title" className="text-sm font-bold">
                Update action: {editingAction.title}
              </h4>
              <div>
                <label htmlFor="pta-edit-action-status" className="block text-xs font-medium mb-1">
                  Status
                </label>
                <select
                  id="pta-edit-action-status"
                  value={actEditStatus}
                  onChange={(e) => setActEditStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="PENDING">Pending</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
              <div>
                <label htmlFor="pta-edit-action-notes" className="block text-xs font-medium mb-1">
                  Progress note
                </label>
                <textarea
                  id="pta-edit-action-notes"
                  rows={3}
                  value={actEditNotes}
                  onChange={(e) => setActEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAction(null)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const r = await apiJson('/api/pta/actions', 'PATCH', {
                      id: editingAction.id,
                      op: 'UPDATE',
                      status: actEditStatus,
                      progressNotes: actEditNotes,
                    });
                    if (r) {
                      setEditingAction(null);
                      onBanner('success', 'Action progress saved.');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  Save Update
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: FEEDBACK ----------------
  if (activeTab === 'FEEDBACK') {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-700" />
            Parent Pre-Meeting Questions & Feedback ({data.feedbacks.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Parent submissions remain strictly private to staff and the submitting guardian unless explicitly approved as Public Q&A.
          </p>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {data.feedbacks.map((fb) => {
            const replyVal = replyDrafts[fb.id] ?? fb.adminReply ?? '';
            return (
              <div key={fb.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{fb.subject}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                      {getStatusLabel(fb.feedbackType)}
                    </span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(fb.status)}`}>
                      {getStatusLabel(fb.status)}
                    </span>
                    {fb.isApprovedPublic && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                        Public Q&A
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">{formatShortDate(fb.createdAt)}</span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300">{fb.message}</p>
                <p className="text-[11px] text-slate-500">
                  From: <strong>{fb.guardian.name}</strong>
                  {fb.student
                    ? ` • Child: ${fb.student.firstName} ${fb.student.lastName} (${fb.student.classArm.label})`
                    : ''}
                  {fb.meeting ? ` • Meeting: ${fb.meeting.meetingCode}` : ''}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-1">
                  <input
                    aria-label={`Reply to ${fb.subject}`}
                    value={replyVal}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))}
                    placeholder="Official school reply to parent..."
                    className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const r = await apiJson('/api/pta/feedback', 'PATCH', {
                        id: fb.id,
                        adminReply: replyVal,
                        status: replyVal.trim() ? 'RESOLVED' : fb.status,
                      });
                      if (r) onBanner('success', 'Saved reply to parent feedback.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Save reply
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const r = await apiJson('/api/pta/feedback', 'PATCH', {
                        id: fb.id,
                        isApprovedPublic: !fb.isApprovedPublic,
                      });
                      if (r)
                        onBanner(
                          'success',
                          fb.isApprovedPublic ? 'Removed from public Q&A.' : 'Approved for anonymised public Q&A.'
                        );
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                  >
                    {fb.isApprovedPublic ? 'Make private' : 'Approve for public Q&A'}
                  </button>
                </div>
              </div>
            );
          })}
          {data.feedbacks.length === 0 && (
            <p className="p-6 text-center text-xs text-slate-500">No parent questions or feedback submitted yet.</p>
          )}
        </div>
      </div>
    );
  }

  // ---------------- TAB: REPORTS ----------------
  if (activeTab === 'REPORTS') {
    const rsvp = data.reports.rsvpBreakdown;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">PTA Governance Reports & Exports</h3>
          {perms.canExportRecords && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'pta-meetings-report.csv',
                    ['Code', 'Title', 'Category', 'Format', 'Date', 'Start', 'End', 'Venue', 'Status', 'Invitations', 'Attendance', 'Minutes Status'],
                    data.meetings.map((m) => [
                      m.meetingCode,
                      m.title,
                      m.category,
                      m.format,
                      m.scheduledDate.slice(0, 10),
                      m.startTime,
                      m.endTime,
                      m.venue,
                      m.status,
                      m._count.invitations,
                      m._count.attendances,
                      m.minutes?.status ?? 'NONE',
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Export Meetings CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'pta-resolutions-actions.csv',
                    ['Type', 'Code / Ref', 'Meeting', 'Title', 'Owner', 'Due / Target', 'Status'],
                    [
                      ...data.resolutions.map((r) => [
                        'RESOLUTION',
                        r.referenceCode,
                        r.meeting.meetingCode,
                        r.title,
                        r.responsibleName ?? '',
                        r.targetCompletionDate?.slice(0, 10) ?? '',
                        r.status,
                      ]),
                      ...data.actions.map((a) => [
                        'FOLLOW_UP_ACTION',
                        a.resolution?.referenceCode ?? '-',
                        a.meeting.meetingCode,
                        a.title,
                        a.assignedToName,
                        a.dueDate.slice(0, 10),
                        a.effectiveStatus,
                      ]),
                    ]
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Export Resolutions & Actions CSV
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Meetings by Term</h4>
            {data.reports.meetingsByTerm.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span>{row.label}</span>
                <span className="font-bold">
                  {row.total} total ({row.completed} completed)
                </span>
              </div>
            ))}
            {data.reports.meetingsByTerm.length === 0 && <p className="text-xs text-slate-500">No term records yet.</p>}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Verified Attendance by Class</h4>
            {data.reports.attendanceByClass.map((row) => (
              <div key={row.classArmLabel} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="font-semibold">{row.classArmLabel}</span>
                <span>
                  {row.present} Present • {row.late} Late • {row.absent} Absent
                </span>
              </div>
            ))}
            {data.reports.attendanceByClass.length === 0 && <p className="text-xs text-slate-500">No verified parent attendance yet.</p>}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">RSVP confirmation breakdown</h4>
            {Object.entries(rsvp).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span>{getStatusLabel(k)}</span>
                <span className="font-bold">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------- TAB: SETTINGS ----------------
  if (activeTab === 'SETTINGS') {
    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Settings className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            PTA policy and governance settings
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label htmlFor="pta-inv-policy" className="block text-xs font-semibold mb-1">
                Parent invitation policy (per student)
              </label>
              <select
                id="pta-inv-policy"
                value={settingsForm.guardianInvitationPolicy}
                onChange={(e) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    guardianInvitationPolicy: e.target.value as 'ALL_LINKED_GUARDIANS' | 'PRIMARY_GUARDIAN_ONLY',
                  }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="ALL_LINKED_GUARDIANS">Invite all active linked parents (deduplicated)</option>
                <option value="PRIMARY_GUARDIAN_ONLY">Primary linked parent only</option>
              </select>
            </div>
            <div>
              <label htmlFor="pta-overdue-reminder-days" className="block text-xs font-semibold mb-1">
                Overdue action reminder lead days
              </label>
              <input
                id="pta-overdue-reminder-days"
                type="number"
                min={0}
                max={14}
                value={settingsForm.overdueReminderDaysBefore}
                onChange={(e) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    overdueReminderDaysBefore: Number(e.target.value) || 0,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {[
              ['allowProxyRepresentative', 'Allow parents to nominate an authorised proxy representative in RSVP'],
              ['allowPreMeetingQuestions', 'Allow parents to submit pre-meeting questions in Parent portal'],
              ['allowPostMeetingFeedback', 'Allow parents to submit post-meeting feedback and responses'],
              ['autoNotifyActionAssignees', 'Automatically send in-app notification when assigning a follow-up action'],
            ].map(([field, label]) => (
              <label key={field} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm[field as keyof typeof settingsForm])}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, [field]: e.target.checked }))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {perms.canManageSettings && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const r = await apiJson('/api/pta/settings', 'PUT', settingsForm);
                  if (r) onBanner('success', 'Saved school PTA settings.');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Save PTA Settings
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="text-sm font-bold">Configured Notification Channel Capabilities</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.channelCapabilities.map((ch) => (
              <div key={ch.channel} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs">{ch.label}</span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                      ch.configured
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {ch.configured ? 'Configured / Live' : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{ch.note}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
