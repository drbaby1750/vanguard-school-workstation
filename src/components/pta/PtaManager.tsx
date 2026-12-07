'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Edit3,
  FileText,
  History,
  ListChecks,
  Mail,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {
  formatShortDate,
  ptaBadgeClass,
  type PtaDashboardPayload,
  type PtaMeetingRecord,
} from './pta-ui-types';
import { PtaRecordsWorkspace, type PtaTabKey } from './PtaRecordsWorkspace';
import { getStatusLabel, pluralise } from '@/lib/ui-badges';

export function PtaManager() {
  const [data, setData] = useState<PtaDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<PtaTabKey>('OVERVIEW');
  const [selectedMeetingId, setSelectedMeetingId] = useState('');

  // Top filters
  const [search, setSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [termFilter, setTermFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Safe static initial date without calling Date.now() in render
  const [todayState] = useState(() => {
    const now = new Date();
    return {
      iso: now.toISOString().slice(0, 10),
      year: now.getFullYear(),
      month: now.getMonth(), // 0-indexed
    };
  });

  const [calYear, setCalYear] = useState(todayState.year);
  const [calMonth, setCalMonth] = useState(todayState.month);

  // Schedule meeting form
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('GENERAL_PTA');
  const [formFormat, setFormFormat] = useState('IN_PERSON');
  const [formDate, setFormDate] = useState(todayState.iso);
  const [formStart, setFormStart] = useState('10:00');
  const [formEnd, setFormEnd] = useState('12:00');
  const [formVenue, setFormVenue] = useState('School Assembly Hall');
  const [formVirtualLink, setFormVirtualLink] = useState('');
  const [formAudience, setFormAudience] = useState('ALL_PARENTS');
  const [formClassArmId, setFormClassArmId] = useState('');
  const [formSessionId, setFormSessionId] = useState('');
  const [formTermId, setFormTermId] = useState('');
  const [formOrganizerId, setFormOrganizerId] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [formPublishNow, setFormPublishNow] = useState(true);
  const [formAgendaDrafts, setFormAgendaDrafts] = useState<Array<{ title: string; durationMinutes: string }>>([
    { title: 'Opening Prayer & Welcome Remarks', durationMinutes: '10' },
  ]);

  // Detail / Edit / Reschedule / Cancel / Invite modal states
  const [detailMeetingId, setDetailMeetingId] = useState<string | null>(null);
  const [editModalMeeting, setEditModalMeeting] = useState<PtaMeetingRecord | null>(null);
  const [editMode, setEditMode] = useState<'EDIT' | 'RESCHEDULE'>('EDIT');
  const [editTitle, setEditTitle] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editChangeNote, setEditChangeNote] = useState('');
  const [cancelModalMeeting, setCancelModalMeeting] = useState<PtaMeetingRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Invite modal state
  const [inviteModalMeeting, setInviteModalMeeting] = useState<PtaMeetingRecord | null>(null);
  const [inviteScope, setInviteScope] = useState<'ALL_ELIGIBLE' | 'CLASS_ARMS' | 'GUARDIANS'>('ALL_ELIGIBLE');
  const [inviteChannel, setInviteChannel] = useState<'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP'>('IN_APP');
  const [inviteClassArmIds, setInviteClassArmIds] = useState<string[]>([]);
  const [inviteGuardianIds, setInviteGuardianIds] = useState<string[]>([]);

  const showBanner = useCallback((type: 'success' | 'error', msg: string) => {
    setBanner({ type, msg });
  }, []);

  const fetchPtaData = useCallback(async () => {
    const params = new URLSearchParams();
    if (sessionFilter) params.set('sessionId', sessionFilter);
    if (termFilter) params.set('termId', termFilter);
    if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());

    const res = await fetch(`/api/pta?${params.toString()}`);
    if (res.ok) {
      const json: PtaDashboardPayload = await res.json();
      setData(json);
      setSelectedMeetingId((prev) => prev || json.meetings[0]?.id || '');
    } else {
      const err = await res.json().catch(() => ({}));
      showBanner('error', err.error || 'Failed to load PTA workspace.');
    }
    setLoading(false);
  }, [sessionFilter, termFilter, categoryFilter, statusFilter, search, showBanner]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchPtaData();
    });
    return () => {
      active = false;
    };
  }, [fetchPtaData]);

  const upcomingMeetings = useMemo(() => {
    if (!data) return [];
    return data.meetings.filter(
      (m) =>
        m.scheduledDate.slice(0, 10) >= todayState.iso &&
        m.status !== 'CANCELLED' &&
        m.status !== 'COMPLETED'
    );
  }, [data, todayState.iso]);

  const pastMeetings = useMemo(() => {
    if (!data) return [];
    return data.meetings.filter(
      (m) =>
        m.status === 'COMPLETED' ||
        m.status === 'CANCELLED' ||
        m.scheduledDate.slice(0, 10) < todayState.iso
    );
  }, [data, todayState.iso]);

  const overdueActions = useMemo(
    () => (data?.actions ?? []).filter((a) => a.isOverdue),
    [data]
  );

  const detailMeeting = useMemo(
    () => (data?.meetings ?? []).find((m) => m.id === detailMeetingId) ?? null,
    [data, detailMeetingId]
  );

  const availableTabs = useMemo(() => {
    if (!data) return [];
    const p = data.permissions;
    const list: Array<{ key: PtaTabKey; label: string; icon: React.ElementType }> = [
      { key: 'OVERVIEW', label: 'Overview', icon: Users },
      { key: 'CALENDAR', label: 'Calendar', icon: Calendar },
    ];
    if (p.canCreateMeetings) {
      list.push({ key: 'SCHEDULE', label: 'Schedule Meeting', icon: CalendarPlus });
    }
    list.push({ key: 'UPCOMING', label: `Upcoming (${upcomingMeetings.length})`, icon: Clock });
    list.push({ key: 'PAST', label: `Past (${pastMeetings.length})`, icon: History });
    if (p.canRecordAttendance || p.canViewMeetings || p.canViewReports) {
      list.push({ key: 'ATTENDANCE', label: 'Attendance', icon: ClipboardCheck });
    }
    if (p.canViewMeetings || p.canCreateMinutes || p.canEditMeetings) {
      list.push({ key: 'AGENDAS', label: 'Agendas', icon: ListChecks });
    }
    if (p.canViewMeetings || p.canCreateMinutes || p.canApproveMinutes || p.canPublishMinutes) {
      list.push({ key: 'MINUTES', label: 'Minutes', icon: FileText });
    }
    if (p.canViewMeetings || p.canManageResolutions) {
      list.push({ key: 'RESOLUTIONS', label: 'Resolutions', icon: CheckCircle2 });
    }
    if (p.canViewMeetings || p.canAssignActions || p.canUpdateActions) {
      list.push({ key: 'ACTIONS', label: 'Follow-Up Actions', icon: AlertTriangle });
    }
    if (p.canViewReports || p.canManageRsvps || p.canEditMeetings || p.canViewMeetings) {
      list.push({ key: 'FEEDBACK', label: 'Parent Feedback', icon: MessageSquare });
    }
    if (p.canViewReports) {
      list.push({ key: 'REPORTS', label: 'Reports & Export', icon: BarChart3 });
    }
    if (p.canManageSettings) {
      list.push({ key: 'SETTINGS', label: 'Settings', icon: Settings });
    }
    return list;
  }, [data, upcomingMeetings.length, pastMeetings.length]);

  const handleMeetingAction = async (
    meeting: PtaMeetingRecord,
    action: 'PUBLISH' | 'START' | 'COMPLETE'
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/pta/meetings/${meeting.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showBanner('error', json.error || 'Failed to update meeting status.');
        return;
      }
      showBanner('success', `Meeting ${meeting.meetingCode} updated (${action}).`);
      await fetchPtaData();
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (m: PtaMeetingRecord, mode: 'EDIT' | 'RESCHEDULE') => {
    setEditModalMeeting(m);
    setEditMode(mode);
    setEditTitle(m.title);
    setEditVenue(m.venue);
    setEditDate(m.scheduledDate.slice(0, 10));
    setEditStart(m.startTime);
    setEditEnd(m.endTime);
    setEditChangeNote('');
  };

  const submitScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/pta/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formTitle,
          category: formCategory,
          format: formFormat,
          scheduledDate: formDate,
          startTime: formStart,
          endTime: formEnd,
          venue: formVenue,
          virtualMeetingLink: formVirtualLink || undefined,
          audienceType: formAudience,
          targetClassArmId: formClassArmId || undefined,
          sessionId: formSessionId || undefined,
          termId: formTermId || undefined,
          organizerId: formOrganizerId || undefined,
          description: formDescription || undefined,
          additionalInstructions: formInstructions || undefined,
          publishImmediately: formPublishNow,
          saveAsDraft: !formPublishNow,
          agendaItems: formAgendaDrafts
            .filter((a) => a.title.trim())
            .map((a) => ({
              title: a.title.trim(),
              durationMinutes: Number(a.durationMinutes) || undefined,
            })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showBanner('error', json.error || 'Failed to create PTA meeting.');
        return;
      }
      setFormTitle('');
      setFormDescription('');
      setFormInstructions('');
      setSelectedMeetingId(json.meeting?.id ?? '');
      setDetailMeetingId(json.meeting?.id ?? null);
      setActiveTab('UPCOMING');
      showBanner('success', `Created PTA meeting ${json.meeting?.meetingCode ?? ''}.`);
      await fetchPtaData();
    } finally {
      setBusy(false);
    }
  };

  const submitInvitations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteModalMeeting) return;
    setBusy(true);
    try {
      const res = await fetch('/api/pta/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          meetingId: inviteModalMeeting.id,
          targetScope: inviteScope,
          classArmIds: inviteScope === 'CLASS_ARMS' ? inviteClassArmIds : [],
          guardianIds: inviteScope === 'GUARDIANS' ? inviteGuardianIds : [],
          channel: inviteChannel,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showBanner('error', json.error || 'Failed to publish invitations.');
        return;
      }
      setInviteModalMeeting(null);
      showBanner(
        'success',
        `Invitations via ${inviteChannel}: ${json.sentCount ?? 0} sent, ${json.failedCount ?? 0} failed/unconfigured, ${pluralise(json.skippedDuplicateCount ?? 0, 'duplicate')} skipped.`
      );
      await fetchPtaData();
    } finally {
      setBusy(false);
    }
  };

  const uploadMeetingAttachment = async (meetingId: string, file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('meetingId', meetingId);
      fd.append('scope', 'INVITATION');
      fd.append('visibleToParents', 'true');
      fd.append('file', file);
      const res = await fetch('/api/pta/attachments', { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showBanner('error', json.error || 'Upload failed.');
        return;
      }
      showBanner('success', `Uploaded ${file.name}.`);
      await fetchPtaData();
    } finally {
      setBusy(false);
    }
  };

  // Calendar calculation
  const calendarDays = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const startWeekday = firstDay.getUTCDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const cells: Array<{ dateIso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push({ dateIso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mStr = String(calMonth + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ dateIso: `${calYear}-${mStr}-${dStr}`, dayNum: d });
    }
    return cells;
  }, [calYear, calMonth]);

  if (loading || !data) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Loading PTA Meetings & Records Management...
      </div>
    );
  }

  const perms = data.permissions;
  const stats = data.stats;

  const renderMeetingList = (list: PtaMeetingRecord[], emptyMsg: string) => (
    <div className="space-y-3">
      {list.map((m) => (
        <div
          key={m.id}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {m.meetingCode}
                </span>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">{m.title}</h4>
                <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(m.status)}`}>
                  {getStatusLabel(m.status)}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {getStatusLabel(m.category)} • {getStatusLabel(m.format)}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {formatShortDate(m.scheduledDate)} • {m.startTime}–{m.endTime} • Venue: {m.venue} • Organiser: {m.organizerName}
              </p>
              <p className="text-[11px] text-slate-500">
                Invitations: {m._count.invitations} • Attendance: {m._count.attendances} • Agenda items: {m.agendaItems.length} • Resolutions: {m._count.resolutions} • Minutes: {m.minutes?.status ? getStatusLabel(m.minutes.status) : 'Not started'}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedMeetingId(m.id);
                  setDetailMeetingId(detailMeetingId === m.id ? null : m.id);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {detailMeetingId === m.id ? 'Hide Details' : 'Details & RSVPs'}
              </button>
              {perms.canPublishInvitations && m.status !== 'CANCELLED' && (
                <button
                  type="button"
                  onClick={() => {
                    setInviteModalMeeting(m);
                    setInviteScope(m.targetClassArmId ? 'CLASS_ARMS' : 'ALL_ELIGIBLE');
                    setInviteClassArmIds(m.targetClassArmId ? [m.targetClassArmId] : []);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Send Invites
                </button>
              )}
              {perms.canEditMeetings && m.status === 'DRAFT' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleMeetingAction(m, 'PUBLISH')}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold"
                >
                  Publish
                </button>
              )}
              {perms.canEditMeetings && (m.status === 'PUBLISHED' || m.status === 'RESCHEDULED' || m.status === 'SCHEDULED') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleMeetingAction(m, 'START')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold"
                >
                  <Play className="h-3 w-3" /> Start
                </button>
              )}
              {perms.canEditMeetings && m.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleMeetingAction(m, 'COMPLETE')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
                >
                  Mark Completed
                </button>
              )}
              {perms.canEditMeetings && m.status !== 'CANCELLED' && m.status !== 'COMPLETED' && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditModal(m, 'EDIT')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                  >
                    <Edit3 className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(m, 'RESCHEDULE')}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                  >
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelModalMeeting(m);
                      setCancelReason('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-400 text-xs font-semibold"
                  >
                    <XCircle className="h-3 w-3" /> Cancel
                  </button>
                </>
              )}
            </div>
          </div>

          {m.cancelReason && (
            <p className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 rounded">
              Cancellation reason: {m.cancelReason}
            </p>
          )}
        </div>
      ))}
      {list.length === 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
          {emptyMsg}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800'
          }`}
        >
          <span>{banner.msg}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Upcoming Meetings', value: stats.upcomingMeetings, tone: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'Completed Meetings', value: stats.completedMeetings, tone: 'text-slate-900 dark:text-white' },
          { label: 'Awaiting Minutes', value: stats.awaitingMinutes, tone: 'text-amber-700 dark:text-amber-400' },
          {
            label: 'Attending RSVPs / Invited',
            value: `${stats.attendingRsvps} / ${stats.totalInvited}`,
            tone: 'text-sky-700 dark:text-sky-400',
          },
          {
            label: 'Verified Parent Attendance',
            value:
              stats.parentAttendanceRatePct !== null
                ? `${stats.checkedInParents} (${stats.parentAttendanceRatePct}%)`
                : stats.checkedInParents,
            tone: 'text-emerald-700 dark:text-emerald-400',
          },
          { label: 'Outstanding Resolutions', value: stats.outstandingResolutions, tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Pending Actions', value: stats.pendingActions, tone: 'text-sky-700 dark:text-sky-400' },
          { label: 'Overdue Actions', value: stats.overdueActions, tone: 'text-rose-700 dark:text-rose-400' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {kpi.label}
            </p>
            <p className={`text-xl font-bold mt-1 ${kpi.tone}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" aria-hidden="true" />
          <input
            aria-label="Search PTA meetings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meeting title, code, venue, organiser..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs"
          />
        </div>
        <select
          aria-label="Filter meetings by academic session"
          value={sessionFilter}
          onChange={(e) => setSessionFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="">All sessions</option>
          {data.referenceData.sessions.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter meetings by term"
          value={termFilter}
          onChange={(e) => setTermFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="">All terms</option>
          {data.referenceData.terms.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter meetings by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All categories</option>
          <option value="GENERAL_PTA">General PTA</option>
          <option value="CLASS_SPECIFIC">Class-specific</option>
          <option value="EMERGENCY">Emergency</option>
          <option value="ACADEMIC_PROGRESS">Academic progress</option>
          <option value="SPECIAL">Special</option>
        </select>
        <select
          aria-label="Filter meetings by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value="ALL">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="PUBLISHED">Published</option>
          <option value="RESCHEDULED">Rescheduled</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-700 pb-2">
        {availableTabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Upcoming PTA Meetings</h3>
              {perms.canCreateMeetings && (
                <button
                  type="button"
                  onClick={() => setActiveTab('SCHEDULE')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" /> Schedule PTA Meeting
                </button>
              )}
            </div>
            {renderMeetingList(upcomingMeetings.slice(0, 5), 'No upcoming PTA meetings scheduled yet.')}
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                Overdue Follow-Up Actions ({overdueActions.length})
              </h3>
              <div className="space-y-2">
                {overdueActions.slice(0, 5).map((act) => (
                  <div key={act.id} className="rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-2.5 text-xs">
                    <p className="font-bold">{act.title}</p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Owner: {act.assignedToName} • Due: {formatShortDate(act.dueDate)}
                    </p>
                  </div>
                ))}
                {overdueActions.length === 0 && (
                  <p className="text-xs text-slate-500">No overdue follow-up actions.</p>
                )}
              </div>
              {perms.canAssignActions && (
                <button
                  type="button"
                  onClick={() => setActiveTab('ACTIONS')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <span>Open follow-up tracker</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <h3 className="text-sm font-bold">Recent Unreviewed Parent Questions</h3>
              {data.feedbacks.filter((f) => f.status === 'OPEN').slice(0, 4).map((fb) => (
                <div key={fb.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
                  <p className="font-semibold">{fb.subject}</p>
                  <p className="text-slate-500">{fb.guardian.name} • {formatShortDate(fb.createdAt)}</p>
                </div>
              ))}
              {data.feedbacks.filter((f) => f.status === 'OPEN').length === 0 && (
                <p className="text-xs text-slate-500">All parent questions reviewed.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CALENDAR TAB */}
      {activeTab === 'CALENDAR' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">
              {new Date(Date.UTC(calYear, calMonth, 1)).toLocaleDateString('en-GB', {
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 0) {
                    setCalMonth(11);
                    setCalYear((y) => y - 1);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                }}
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-600"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 11) {
                    setCalMonth(0);
                    setCalYear((y) => y + 1);
                  } else {
                    setCalMonth((m) => m + 1);
                  }
                }}
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-600"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[560px] space-y-2">
              <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold text-slate-500 uppercase">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {calendarDays.map((cell, idx) => {
                  const dayMeetings = cell.dateIso
                    ? data.meetings.filter((m) => m.scheduledDate.slice(0, 10) === cell.dateIso)
                    : [];
                  return (
                    <div
                      key={cell.dateIso ?? `empty-${idx}`}
                      className={`min-h-[92px] rounded-lg border p-1.5 text-left ${
                        cell.dateIso
                          ? 'border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/30'
                          : 'border-transparent'
                      }`}
                    >
                      {cell.dayNum !== null && (
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={`text-xs font-bold ${
                              cell.dateIso === todayState.iso
                                ? 'text-emerald-700 dark:text-emerald-400 underline'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {perms.canCreateMeetings && cell.dateIso && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormDate(cell.dateIso!);
                                setActiveTab('SCHEDULE');
                              }}
                              className="text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline px-1"
                              title="Schedule meeting on this date"
                              aria-label={`Schedule meeting on ${cell.dateIso}`}
                            >
                              +
                            </button>
                          )}
                        </div>
                      )}
                      <div className="space-y-1">
                        {dayMeetings.map((dm) => (
                          <button
                            key={dm.id}
                            type="button"
                            onClick={() => {
                              setSelectedMeetingId(dm.id);
                              setDetailMeetingId(dm.id);
                              setActiveTab(dm.status === 'COMPLETED' || dm.status === 'CANCELLED' ? 'PAST' : 'UPCOMING');
                            }}
                            className={`w-full text-left text-[10px] px-1.5 py-0.5 rounded truncate font-semibold border ${ptaBadgeClass(dm.status)}`}
                            title={`${dm.title} (${dm.startTime})`}
                          >
                            {dm.startTime} {dm.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE TAB */}
      {activeTab === 'SCHEDULE' && perms.canCreateMeetings && (
        <form
          onSubmit={submitScheduleMeeting}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-bold flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-emerald-700" />
            Schedule New PTA Meeting
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label htmlFor="pta-form-title" className="block text-xs font-medium mb-1">
                Meeting title *
              </label>
              <input
                id="pta-form-title"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Second Term General PTA Consultative Forum"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pta-form-category" className="block text-xs font-medium mb-1">
                Category
              </label>
              <select
                id="pta-form-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="GENERAL_PTA">General PTA meeting</option>
                <option value="CLASS_SPECIFIC">Class-specific meeting</option>
                <option value="EMERGENCY">Emergency PTA meeting</option>
                <option value="ACADEMIC_PROGRESS">Academic progress briefing</option>
                <option value="SPECIAL">Special meeting</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-date" className="block text-xs font-medium mb-1">
                Date *
              </label>
              <input
                id="pta-form-date"
                required
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <span className="block text-xs font-medium mb-1">Start and end time *</span>
              <div className="flex gap-2">
                <input
                  aria-label="Meeting start time"
                  required
                  type="time"
                  value={formStart}
                  onChange={(e) => setFormStart(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-sm"
                />
                <input
                  aria-label="Meeting end time"
                  required
                  type="time"
                  value={formEnd}
                  onChange={(e) => setFormEnd(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="pta-form-format" className="block text-xs font-medium mb-1">
                Format
              </label>
              <select
                id="pta-form-format"
                value={formFormat}
                onChange={(e) => setFormFormat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="IN_PERSON">In-person</option>
                <option value="VIRTUAL">Virtual</option>
                <option value="HYBRID">Hybrid</option>
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-venue" className="block text-xs font-medium mb-1">
                Venue or location *
              </label>
              <input
                id="pta-form-venue"
                required
                value={formVenue}
                onChange={(e) => setFormVenue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pta-form-virtual-link" className="block text-xs font-medium mb-1">
                Virtual link (if virtual or hybrid)
              </label>
              <input
                id="pta-form-virtual-link"
                value={formVirtualLink}
                onChange={(e) => setFormVirtualLink(e.target.value)}
                placeholder="https://meet..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pta-form-audience" className="block text-xs font-medium mb-1">
                Audience scope
              </label>
              <select
                id="pta-form-audience"
                value={formAudience}
                onChange={(e) => setFormAudience(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="ALL_PARENTS">All parents</option>
                <option value="SELECTED_CLASSES">Selected class arms</option>
                <option value="SELECTED_STUDENTS">Parents of selected students</option>
                <option value="SELECTED_GUARDIANS">Selected parents</option>
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-class-arm" className="block text-xs font-medium mb-1">
                Target class arm (optional)
              </label>
              <select
                id="pta-form-class-arm"
                value={formClassArmId}
                onChange={(e) => setFormClassArmId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">All classes / none</option>
                {data.referenceData.classArms.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-session" className="block text-xs font-medium mb-1">
                Academic session
              </label>
              <select
                id="pta-form-session"
                value={formSessionId}
                onChange={(e) => setFormSessionId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Select session...</option>
                {data.referenceData.sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-term" className="block text-xs font-medium mb-1">
                Term
              </label>
              <select
                id="pta-form-term"
                value={formTermId}
                onChange={(e) => setFormTermId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Select term...</option>
                {data.referenceData.terms.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pta-form-organizer" className="block text-xs font-medium mb-1">
                Organiser
              </label>
              <select
                id="pta-form-organizer"
                value={formOrganizerId}
                onChange={(e) => setFormOrganizerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Current signed-in admin</option>
                {data.referenceData.staff.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              aria-label="Meeting objectives and summary for parents"
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Meeting objectives and summary for parents..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <textarea
              aria-label="Arrival, gate, or parking instructions"
              rows={2}
              value={formInstructions}
              onChange={(e) => setFormInstructions(e.target.value)}
              placeholder="Additional arrival, gate, or parking instructions..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-700 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Initial agenda items (optional)</span>
              <button
                type="button"
                onClick={() => setFormAgendaDrafts((prev) => [...prev, { title: '', durationMinutes: '15' }])}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                + Add agenda item
              </button>
            </div>
            {formAgendaDrafts.map((ag, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  aria-label={`Agenda item ${idx + 1} title`}
                  value={ag.title}
                  onChange={(e) =>
                    setFormAgendaDrafts((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, title: e.target.value } : row))
                    )
                  }
                  placeholder={`Agenda item #${idx + 1}`}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
                <input
                  aria-label={`Agenda item ${idx + 1} duration in minutes`}
                  type="number"
                  min={1}
                  value={ag.durationMinutes}
                  onChange={(e) =>
                    setFormAgendaDrafts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, durationMinutes: e.target.value } : row
                      )
                    )
                  }
                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  aria-label={`Remove agenda item ${idx + 1}`}
                  onClick={() =>
                    setFormAgendaDrafts((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-1.5 text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={formPublishNow}
                onChange={(e) => setFormPublishNow(e.target.checked)}
              />
              Publish notice immediately (uncheck to save as Draft)
            </label>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-50"
            >
              Create PTA meeting
            </button>
          </div>
        </form>
      )}

      {/* UPCOMING & PAST LISTS */}
      {activeTab === 'UPCOMING' &&
        renderMeetingList(upcomingMeetings, 'No upcoming PTA meetings match the current filter.')}
      {activeTab === 'PAST' &&
        renderMeetingList(pastMeetings, 'No past or cancelled PTA meetings found.')}

      {/* SELECTED MEETING DETAIL PANEL (for UPCOMING / PAST / OVERVIEW) */}
      {(activeTab === 'OVERVIEW' || activeTab === 'UPCOMING' || activeTab === 'PAST') &&
        detailMeeting && (
          <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
              <div>
                <h3 className="text-sm font-bold">
                  {detailMeeting.meetingCode} — {detailMeeting.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {detailMeeting.description || 'No additional meeting overview provided.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailMeetingId(null)}
                className="text-xs font-semibold text-slate-500 hover:underline"
              >
                Close Panel
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Invitations & RSVP Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Sent Invitations & Parent RSVPs
                </h4>
                <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {data.invitations
                    .filter((i) => i.meetingId === detailMeeting.id)
                    .map((inv) => (
                      <div key={inv.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold">{inv.guardian.name}</p>
                          <p className="text-slate-500">
                            {inv.channel}: {inv.deliveryStatus}
                            {inv.deliveryFailureReason ? ` (${inv.deliveryFailureReason})` : ''}
                            {inv.proxyAttendeeName ? ` • Proxy: ${inv.proxyAttendeeName}` : ''}
                          </p>
                        </div>
                        {perms.canManageRsvps ? (
                          <select
                            aria-label={`RSVP status for ${inv.guardian.name}`}
                            value={inv.rsvpStatus}
                            onChange={async (e) => {
                              setBusy(true);
                              try {
                                const r = await fetch('/api/pta/invitations', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    invitationId: inv.id,
                                    rsvpStatus: e.target.value,
                                  }),
                                });
                                if (r.ok) {
                                  showBanner('success', `Updated RSVP for ${inv.guardian.name}.`);
                                  await fetchPtaData();
                                }
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                          >
                            <option value="INVITED">Invited</option>
                            <option value="DELIVERED">Delivered</option>
                            <option value="ATTENDING">Attending</option>
                            <option value="NOT_ATTENDING">Not attending</option>
                            <option value="NO_RESPONSE">No response</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                        ) : (
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${ptaBadgeClass(inv.rsvpStatus)}`}>
                            {getStatusLabel(inv.rsvpStatus)}
                          </span>
                        )}
                      </div>
                    ))}
                  {data.invitations.filter((i) => i.meetingId === detailMeeting.id).length === 0 && (
                    <p className="p-4 text-xs text-slate-500 text-center">No invitations sent yet.</p>
                  )}
                </div>
              </div>

              {/* Revisions & Private Attachments */}
              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1">
                      <Paperclip className="h-3.5 w-3.5" /> Meeting Circulars & Files
                    </h4>
                    {(perms.canCreateMeetings || perms.canEditMeetings) && (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 cursor-pointer hover:underline">
                        <Upload className="h-3.5 w-3.5" /> Upload Notice File
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void uploadMeetingAttachment(detailMeeting.id, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {detailMeeting.attachments.map((att) => (
                    <div key={att.id} className="text-xs flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded">
                      <a href={att.url} target="_blank" rel="noreferrer" className="text-emerald-700 dark:text-emerald-400 underline">
                        {att.originalName} ({att.scope})
                      </a>
                    </div>
                  ))}
                  {detailMeeting.attachments.length === 0 && (
                    <p className="text-xs text-slate-500">No files attached to this meeting.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Revision Timeline ({detailMeeting.revisions.length})
                  </h4>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {detailMeeting.revisions.map((rev) => (
                      <div key={rev.id} className="text-xs bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded">
                        <strong>v{rev.versionNumber} ({rev.changeType})</strong>: {rev.changeSummary} — {rev.changedByName} ({formatShortDate(rev.createdAt)})
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* SUB-WORKSPACE TABS: ATTENDANCE..SETTINGS */}
      <PtaRecordsWorkspace
        activeTab={activeTab}
        data={data}
        selectedMeetingId={selectedMeetingId}
        onSelectMeetingId={setSelectedMeetingId}
        onRefresh={fetchPtaData}
        onBanner={showBanner}
      />

      {/* EDIT / RESCHEDULE MODAL */}
      {editModalMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pta-edit-meeting-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const res = await fetch(`/api/pta/meetings/${editModalMeeting.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: editMode,
                    title: editTitle,
                    venue: editVenue,
                    scheduledDate: editDate,
                    startTime: editStart,
                    endTime: editEnd,
                    changeSummary: editChangeNote || undefined,
                  }),
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok) {
                  showBanner('error', json.error || 'Failed to save changes.');
                  return;
                }
                setEditModalMeeting(null);
                showBanner('success', `Saved ${editMode.toLowerCase()} update with revision notice.`);
                await fetchPtaData();
              } finally {
                setBusy(false);
              }
            }}
            className="bg-white dark:bg-slate-900 rounded-xl max-w-lg w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700"
          >
            <h4 id="pta-edit-meeting-title" className="text-sm font-bold">
              {editMode === 'RESCHEDULE' ? 'Reschedule' : 'Edit'} PTA meeting ({editModalMeeting.meetingCode})
            </h4>
            <div>
              <label htmlFor="pta-edit-title" className="block text-xs font-medium mb-1">
                Title
              </label>
              <input
                id="pta-edit-title"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label htmlFor="pta-edit-date" className="block text-xs font-medium mb-1">
                  Date
                </label>
                <input
                  id="pta-edit-date"
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pta-edit-start" className="block text-xs font-medium mb-1">
                  Start time
                </label>
                <input
                  id="pta-edit-start"
                  required
                  type="time"
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pta-edit-end" className="block text-xs font-medium mb-1">
                  End time
                </label>
                <input
                  id="pta-edit-end"
                  required
                  type="time"
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="pta-edit-venue" className="block text-xs font-medium mb-1">
                Venue
              </label>
              <input
                id="pta-edit-venue"
                required
                value={editVenue}
                onChange={(e) => setEditVenue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pta-edit-change-note" className="block text-xs font-medium mb-1">
                Change summary or parent notice note
              </label>
              <input
                id="pta-edit-change-note"
                value={editChangeNote}
                onChange={(e) => setEditChangeNote(e.target.value)}
                placeholder="Reason for update or reschedule"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModalMeeting(null)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                Save changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CANCEL MODAL */}
      {cancelModalMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pta-cancel-meeting-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700">
            <h4 id="pta-cancel-meeting-title" className="text-sm font-bold text-rose-700">
              Cancel PTA meeting ({cancelModalMeeting.meetingCode})?
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Invited parents receive an automatic cancellation notice and active RSVPs are marked cancelled.
            </p>
            <div>
              <label htmlFor="pta-cancel-reason" className="block text-xs font-medium mb-1">
                Cancellation reason
              </label>
              <textarea
                id="pta-cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Enter reason for cancelling"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelModalMeeting(null)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy || !cancelReason.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await fetch(`/api/pta/meetings/${cancelModalMeeting.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'CANCEL',
                        cancelReason: cancelReason.trim(),
                      }),
                    });
                    if (res.ok) {
                      setCancelModalMeeting(null);
                      showBanner('success', 'PTA meeting cancelled and parents notified.');
                      await fetchPtaData();
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                Cancel meeting
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PUBLISH INVITATIONS MODAL */}
      {inviteModalMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pta-invite-modal-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitInvitations}
            className="bg-white dark:bg-slate-900 rounded-xl max-w-lg w-full p-5 space-y-4 border border-slate-200 dark:border-slate-700"
          >
            <h4 id="pta-invite-modal-title" className="text-sm font-bold flex items-center gap-2">
              <Send className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Publish invitations — {inviteModalMeeting.title}
            </h4>
            <div>
              <label htmlFor="pta-invite-scope" className="block text-xs font-semibold mb-1">
                Target audience
              </label>
              <select
                id="pta-invite-scope"
                value={inviteScope}
                onChange={(e) => setInviteScope(e.target.value as 'ALL_ELIGIBLE' | 'CLASS_ARMS' | 'GUARDIANS')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="ALL_ELIGIBLE">All eligible parents ({data.settings.guardianInvitationPolicy === 'ALL_LINKED_GUARDIANS' ? 'all linked' : 'primary only'})</option>
                <option value="CLASS_ARMS">Specific class arms</option>
                <option value="GUARDIANS">Selected parents</option>
              </select>
            </div>

            {inviteScope === 'CLASS_ARMS' && (
              <div className="max-h-36 overflow-y-auto border rounded-lg p-2 grid grid-cols-2 gap-1 text-xs">
                {data.referenceData.classArms.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={inviteClassArmIds.includes(c.id)}
                      onChange={(e) =>
                        setInviteClassArmIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)
                        )
                      }
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            )}

            {inviteScope === 'GUARDIANS' && (
              <div className="max-h-40 overflow-y-auto border rounded-lg p-2 space-y-1 text-xs">
                {data.referenceData.guardians.map((g) => (
                  <label key={g.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={inviteGuardianIds.includes(g.id)}
                      onChange={(e) =>
                        setInviteGuardianIds((prev) =>
                          e.target.checked ? [...prev, g.id] : prev.filter((x) => x !== g.id)
                        )
                      }
                    />
                    {g.name} ({g.students.map((s) => s.student.classArm.label).join(', ')})
                  </label>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="pta-invite-channel" className="block text-xs font-semibold mb-1">
                Delivery channel
              </label>
              <select
                id="pta-invite-channel"
                value={inviteChannel}
                onChange={(e) => setInviteChannel(e.target.value as 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {data.channelCapabilities.map((ch) => (
                  <option key={ch.channel} value={ch.channel}>
                    {getStatusLabel(ch.channel)} — {ch.configured ? 'Live' : 'Not configured'}
                  </option>
                ))}
              </select>
            </div>

            <p className="text-[11px] text-slate-500">
              Previously invited parents for this meeting are skipped automatically to prevent duplicate invitations.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteModalMeeting(null)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
              >
                Send invitations
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
