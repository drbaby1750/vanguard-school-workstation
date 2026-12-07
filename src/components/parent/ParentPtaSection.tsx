'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  FileText,
  MessageSquare,
  Paperclip,
  Send,
  Users,
} from 'lucide-react';
import { formatShortDate, ptaBadgeClass } from '@/components/pta/pta-ui-types';
import { getStatusLabel } from '@/lib/ui-badges';

interface ParentPtaPayload {
  schoolName: string;
  guardianName: string;
  settings: {
    allowProxyRepresentative: boolean;
    allowPreMeetingQuestions: boolean;
    allowPostMeetingFeedback: boolean;
  };
  wards: Array<{
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { id: string; label: string };
  }>;
  meetings: Array<{
    id: string;
    meetingCode: string;
    title: string;
    description: string | null;
    category: string;
    format: string;
    venue: string;
    virtualMeetingLink: string | null;
    additionalInstructions: string | null;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    status: string;
    organizerName: string;
    cancelReason: string | null;
    invitation: {
      id: string;
      channel: string;
      deliveryStatus: string;
      deliveredAt: string | null;
      rsvpStatus: string;
      proxyAttendeeName: string | null;
      proxyRelationship: string | null;
      rsvpNote: string | null;
    } | null;
    agendaItems: Array<{
      id: string;
      sortOrder: number;
      title: string;
      description: string | null;
      presenterName: string | null;
      durationMinutes: number | null;
    }>;
    minutes: {
      id: string;
      presidingOfficerName: string | null;
      minuteTakerName: string | null;
      openingRemarks: string | null;
      agendaDiscussions: string | null;
      decisionsSummary: string | null;
      resolutionsSummary: string | null;
      closingRemarks: string | null;
      nextMeetingDate: string | null;
      version: number;
      publishedAt: string | null;
      attachments: Array<{ id: string; originalName: string; url: string }>;
    } | null;
    resolutions: Array<{
      id: string;
      referenceCode: string;
      title: string;
      description: string;
      responsibleName: string | null;
      status: string;
    }>;
    followUpActions: Array<{
      id: string;
      title: string;
      assignedToName: string;
      dueDate: string;
      status: string;
    }>;
    attachments: Array<{ id: string; scope: string; originalName: string; url: string }>;
  }>;
  myFeedbacks: Array<{
    id: string;
    feedbackType: string;
    subject: string;
    message: string;
    adminReply: string | null;
    repliedByName: string | null;
    status: string;
    createdAt: string;
    meeting: { id: string; title: string; meetingCode: string } | null;
  }>;
  publicQuestions: Array<{
    id: string;
    subject: string;
    message: string;
    adminReply: string | null;
    authorLabel: string;
    createdAt: string;
    meeting: { id: string; title: string; meetingCode: string } | null;
  }>;
}

export function ParentPtaSection() {
  const [data, setData] = useState<ParentPtaPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Per-meeting RSVP proxy drafts
  const [proxyNames, setProxyNames] = useState<Record<string, string>>({});
  const [proxyRelations, setProxyRelations] = useState<Record<string, string>>({});
  const [rsvpNotes, setRsvpNotes] = useState<Record<string, string>>({});

  // Question / feedback form
  const [fbMeetingId, setFbMeetingId] = useState('');
  const [fbType, setFbType] = useState('PRE_MEETING_QUESTION');
  const [fbSubject, setFbSubject] = useState('');
  const [fbMessage, setFbMessage] = useState('');

  const loadParentPta = useCallback(async () => {
    const res = await fetch('/api/parent/pta?acknowledge=1');
    if (res.ok) {
      const json: ParentPtaPayload = await res.json();
      setData(json);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadParentPta();
    });
    return () => {
      active = false;
    };
  }, [loadParentPta]);

  const submitRsvp = async (meetingId: string, rsvpStatus: 'ATTENDING' | 'NOT_ATTENDING') => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/parent/pta', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RSVP',
          meetingId,
          rsvpStatus,
          proxyAttendeeName: proxyNames[meetingId] || undefined,
          proxyRelationship: proxyRelations[meetingId] || undefined,
          rsvpNote: rsvpNotes[meetingId] || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: 'error', msg: json.error || 'Could not update RSVP.' });
        return;
      }
      setBanner({ type: 'success', msg: `RSVP updated to ${getStatusLabel(rsvpStatus)}.` });
      await loadParentPta();
    } finally {
      setBusy(false);
    }
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/parent/pta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          meetingId: fbMeetingId || undefined,
          feedbackType: fbType,
          subject: fbSubject,
          message: fbMessage,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: 'error', msg: json.error || 'Failed to submit message.' });
        return;
      }
      setFbSubject('');
      setFbMessage('');
      setBanner({ type: 'success', msg: 'Your PTA question / feedback has been sent privately to school leadership.' });
      await loadParentPta();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500">
        Loading PTA notices, minutes, and RSVPs...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500">
        PTA records are currently unavailable.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            banner.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {banner.msg}
        </div>
      )}

      {/* Meetings List */}
      <div className="space-y-4">
        <h3 className="text-base font-bold flex items-center gap-2 tabular-nums">
          <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          PTA meetings &amp; minutes ({data.meetings.length})
        </h3>

        {data.meetings.map((m) => (
          <div
            key={m.id}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {m.meetingCode}
                  </span>
                  <h4 className="font-bold text-sm">{m.title}</h4>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(m.status)}`}>
                    {getStatusLabel(m.status)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                  <Calendar className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  {formatShortDate(m.scheduledDate)} • {m.startTime}–{m.endTime} • {m.venue} ({getStatusLabel(m.format)})
                </p>
                {m.virtualMeetingLink && (
                  <p className="text-xs text-sky-700 dark:text-sky-400 mt-1">
                    Virtual link: {m.virtualMeetingLink}
                  </p>
                )}
                {m.cancelReason && (
                  <p className="text-xs text-rose-700 dark:text-rose-400 mt-1">
                    Cancellation notice: {m.cancelReason}
                  </p>
                )}
              </div>

              {m.invitation && (
                <div className="text-right text-xs">
                  <span className={`px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(m.invitation.rsvpStatus)}`}>
                    RSVP: {getStatusLabel(m.invitation.rsvpStatus)}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Delivery: {getStatusLabel(m.invitation.deliveryStatus)}
                  </p>
                </div>
              )}
            </div>

            {m.description && <p className="text-xs text-slate-700 dark:text-slate-300">{m.description}</p>}

            {/* Interactive RSVP Box */}
            {m.status !== 'CANCELLED' && m.status !== 'COMPLETED' && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-2">
                <p className="text-xs font-bold">Confirm your attendance</p>
                {data.settings.allowProxyRepresentative && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor={`pta-proxy-name-${m.id}`} className="sr-only">
                        Proxy representative name
                      </label>
                      <input
                        id={`pta-proxy-name-${m.id}`}
                        value={proxyNames[m.id] ?? m.invitation?.proxyAttendeeName ?? ''}
                        onChange={(e) => setProxyNames((p) => ({ ...p, [m.id]: e.target.value }))}
                        placeholder="Proxy name (optional)"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`pta-proxy-rel-${m.id}`} className="sr-only">
                        Proxy relationship
                      </label>
                      <input
                        id={`pta-proxy-rel-${m.id}`}
                        value={proxyRelations[m.id] ?? m.invitation?.proxyRelationship ?? ''}
                        onChange={(e) => setProxyRelations((p) => ({ ...p, [m.id]: e.target.value }))}
                        placeholder="Relationship (e.g. Aunt, Uncle)"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor={`pta-rsvp-note-${m.id}`} className="sr-only">
                        RSVP note
                      </label>
                      <input
                        id={`pta-rsvp-note-${m.id}`}
                        value={rsvpNotes[m.id] ?? m.invitation?.rsvpNote ?? ''}
                        onChange={(e) => setRsvpNotes((p) => ({ ...p, [m.id]: e.target.value }))}
                        placeholder="Optional note..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submitRsvp(m.id, 'ATTENDING')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Will attend
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => submitRsvp(m.id, 'NOT_ATTENDING')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                  >
                    Unable to attend
                  </button>
                </div>
              </div>
            )}

            {/* Agenda */}
            {m.agendaItems.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-500">Meeting agenda</p>
                <ol className="list-decimal list-inside text-xs space-y-1 text-slate-700 dark:text-slate-300">
                  {m.agendaItems.map((ag) => (
                    <li key={ag.id}>
                      <strong>{ag.title}</strong>
                      {ag.presenterName ? ` (${ag.presenterName})` : ''}
                      {ag.durationMinutes ? ` • ${ag.durationMinutes} min` : ''}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Published Minutes Only */}
            {m.minutes && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-1.5">
                <p className="text-xs font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Published minutes (v{m.minutes.version})
                </p>
                {m.minutes.openingRemarks && <p className="text-xs"><strong>Opening:</strong> {m.minutes.openingRemarks}</p>}
                {m.minutes.agendaDiscussions && <p className="text-xs"><strong>Discussions:</strong> {m.minutes.agendaDiscussions}</p>}
                {m.minutes.decisionsSummary && <p className="text-xs"><strong>Decisions:</strong> {m.minutes.decisionsSummary}</p>}
                {m.minutes.resolutionsSummary && <p className="text-xs"><strong>Resolutions:</strong> {m.minutes.resolutionsSummary}</p>}
                {m.minutes.attachments.map((att) => (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 underline mr-3"
                  >
                    <Paperclip className="h-3 w-3" aria-hidden="true" /> {att.originalName}
                  </a>
                ))}
              </div>
            )}

            {/* Public Resolutions */}
            {m.resolutions.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-500">Published PTA resolutions</p>
                {m.resolutions.map((r) => (
                  <div key={r.id} className="text-xs flex flex-wrap items-center gap-2 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span className="font-mono">{r.referenceCode}</span>
                    <span className="font-semibold">{r.title}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${ptaBadgeClass(r.status)}`}>
                      {getStatusLabel(r.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {m.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {m.attachments.map((att) => (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 underline"
                  >
                    <Paperclip className="h-3 w-3" aria-hidden="true" /> {att.originalName}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}

        {data.meetings.length === 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
            No PTA meetings published for your children yet.
          </div>
        )}
      </div>

      {/* Questions & Feedback Submission */}
      {(data.settings.allowPreMeetingQuestions || data.settings.allowPostMeetingFeedback) && (
        <form
          onSubmit={submitFeedback}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3"
        >
          <h4 className="text-sm font-bold flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Ask a PTA question or share feedback
          </h4>
          <p className="text-xs text-slate-500">
            Visible only to authorised school administrators unless approved for anonymised PTA Q&amp;A.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="pta-fb-meeting" className="sr-only">
                Related meeting
              </label>
              <select
                id="pta-fb-meeting"
                value={fbMeetingId}
                onChange={(e) => setFbMeetingId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">General PTA (no specific meeting)</option>
                {data.meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.meetingCode} — {m.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pta-fb-type" className="sr-only">
                Submission type
              </label>
              <select
                id="pta-fb-type"
                value={fbType}
                onChange={(e) => setFbType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {data.settings.allowPreMeetingQuestions && (
                  <option value="PRE_MEETING_QUESTION">Pre-meeting question</option>
                )}
                {data.settings.allowPostMeetingFeedback && (
                  <>
                    <option value="MEETING_FEEDBACK">Post-meeting feedback</option>
                    <option value="ANNOUNCEMENT_RESPONSE">Response to PTA notice</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="pta-fb-subject" className="sr-only">
                Subject
              </label>
              <input
                id="pta-fb-subject"
                required
                value={fbSubject}
                onChange={(e) => setFbSubject(e.target.value)}
                placeholder="Subject *"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label htmlFor="pta-fb-message" className="sr-only">
              Question or feedback message
            </label>
            <textarea
              id="pta-fb-message"
              required
              rows={3}
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder="Write your question or comment for the PTA executive team..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Send message
            </button>
          </div>
        </form>
      )}

      {/* Parent's Private Feedback History & Approved Public Q&A */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h4 className="text-xs font-bold text-slate-500 tabular-nums">
            My questions &amp; responses ({data.myFeedbacks.length})
          </h4>
          {data.myFeedbacks.map((fb) => (
            <div key={fb.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{fb.subject}</span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${ptaBadgeClass(fb.status)}`}>
                  {getStatusLabel(fb.status)}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{fb.message}</p>
              {fb.adminReply && (
                <div className="mt-1 rounded bg-emerald-50 dark:bg-emerald-950/30 p-2 text-emerald-900 dark:text-emerald-200">
                  <strong>School reply ({fb.repliedByName || 'PTA Admin'}):</strong> {fb.adminReply}
                </div>
              )}
            </div>
          ))}
          {data.myFeedbacks.length === 0 && (
            <p className="text-xs text-slate-500">You have not submitted any PTA questions yet.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h4 className="text-xs font-bold text-slate-500 tabular-nums">
            Approved PTA Q&amp;A ({data.publicQuestions.length})
          </h4>
          {data.publicQuestions.map((q) => (
            <div key={q.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{q.subject}</span>
                <span className="text-[10px] text-slate-500">{q.authorLabel}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{q.message}</p>
              {q.adminReply && (
                <p className="text-emerald-700 dark:text-emerald-400">
                  <strong>Answer:</strong> {q.adminReply}
                </p>
              )}
            </div>
          ))}
          {data.publicQuestions.length === 0 && (
            <p className="text-xs text-slate-500">No public Q&A items published yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
