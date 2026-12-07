'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileText,
  ListChecks,
  Paperclip,
} from 'lucide-react';
import {
  formatShortDate,
  ptaBadgeClass,
  type PtaDashboardPayload,
} from './pta-ui-types';
import { getStatusLabel } from '@/lib/ui-badges';

export function PtaTeacherPortal() {
  const [data, setData] = useState<PtaDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'MEETINGS' | 'MINUTES' | 'RESOLUTIONS' | 'MY_ACTIONS'>('MEETINGS');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch('/api/pta');
    if (res.ok) {
      const json: PtaDashboardPayload = await res.json();
      setData(json);
    } else {
      const err = await res.json().catch(() => ({}));
      setBanner({ type: 'error', msg: err.error || 'Unable to load PTA portal.' });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const updateActionProgress = async (actionId: string, markInProgress: boolean) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/pta/actions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: actionId,
          op: 'UPDATE',
          status: markInProgress ? 'IN_PROGRESS' : undefined,
          progressNotes: notesById[actionId] ?? '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: 'error', msg: json.error || 'Failed to update action note.' });
        return;
      }
      setBanner({ type: 'success', msg: 'Progress update saved.' });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Loading PTA Portal...
      </div>
    );
  }

  const publishedMinutesMeetings = data.meetings.filter((m) => m.minutes !== null);

  return (
    <div className="space-y-5">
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

      <div
        role="tablist"
        aria-label="PTA sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700 pb-2"
      >
        {[
          { key: 'MEETINGS', label: `Meetings & agendas (${data.meetings.length})`, icon: Calendar },
          { key: 'MINUTES', label: `Published minutes (${publishedMinutesMeetings.length})`, icon: FileText },
          { key: 'RESOLUTIONS', label: `Resolutions (${data.resolutions.length})`, icon: CheckCircle2 },
          { key: 'MY_ACTIONS', label: `My actions (${data.actions.length})`, icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums ${
                tab === item.key
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'MEETINGS' && (
        <div className="space-y-3">
          {data.meetings.map((m) => (
            <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {m.meetingCode}
                </span>
                <h3 className="text-sm font-bold">{m.title}</h3>
                <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(m.status)}`}>
                  {getStatusLabel(m.status)}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {formatShortDate(m.scheduledDate)} • {m.startTime}–{m.endTime} • Venue: {m.venue}
              </p>
              {m.agendaItems.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-500 mb-1 flex items-center gap-1">
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> Agenda
                  </p>
                  <ul className="space-y-1 text-xs">
                    {m.agendaItems.map((ag, idx) => (
                      <li key={ag.id}>
                        {idx + 1}. <strong>{ag.title}</strong>
                        {ag.presenterName ? ` — ${ag.presenterName}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {m.attachments.length > 0 && (
                <div className="pt-2 flex flex-wrap gap-2">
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
            <p className="text-xs text-slate-500 text-center py-6">No published PTA meetings available.</p>
          )}
        </div>
      )}

      {tab === 'MINUTES' && (
        <div className="space-y-4">
          {publishedMinutesMeetings.map((m) => (
            <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">{m.meetingCode} — {m.title}</h3>
                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                  Published v{m.minutes?.version}
                </span>
              </div>
              {m.minutes?.openingRemarks && (
                <p className="text-xs"><strong>Opening:</strong> {m.minutes.openingRemarks}</p>
              )}
              {m.minutes?.agendaDiscussions && (
                <p className="text-xs"><strong>Discussions:</strong> {m.minutes.agendaDiscussions}</p>
              )}
              {m.minutes?.decisionsSummary && (
                <p className="text-xs"><strong>Decisions:</strong> {m.minutes.decisionsSummary}</p>
              )}
              {m.minutes?.resolutionsSummary && (
                <p className="text-xs"><strong>Resolutions summary:</strong> {m.minutes.resolutionsSummary}</p>
              )}
            </div>
          ))}
          {publishedMinutesMeetings.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">No PTA minutes have been published yet.</p>
          )}
        </div>
      )}

      {tab === 'RESOLUTIONS' && (
        <div className="space-y-2">
          {data.resolutions.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{r.referenceCode}</span>
                <span className="text-sm font-bold">{r.title}</span>
                <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(r.status)}`}>
                  {getStatusLabel(r.status)}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.description}</p>
            </div>
          ))}
          {data.resolutions.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">No published PTA resolutions yet.</p>
          )}
        </div>
      )}

      {tab === 'MY_ACTIONS' && (
        <div className="space-y-3">
          {data.actions.map((act) => (
            <div key={act.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">{act.title}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${ptaBadgeClass(act.effectiveStatus)}`}>
                    {getStatusLabel(act.effectiveStatus)}
                  </span>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">Due: {formatShortDate(act.dueDate)}</span>
              </div>
              {act.description && <p className="text-xs text-slate-600 dark:text-slate-300">{act.description}</p>}
              {act.status !== 'COMPLETED' && act.status !== 'CANCELLED' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <label htmlFor={`pta-act-note-${act.id}`} className="sr-only">
                    Progress note
                  </label>
                  <input
                    id={`pta-act-note-${act.id}`}
                    value={notesById[act.id] ?? act.progressNotes ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [act.id]: e.target.value }))}
                    placeholder="Record progress note..."
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateActionProgress(act.id, true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Save update
                  </button>
                </div>
              )}
            </div>
          ))}
          {data.actions.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">No PTA follow-up actions assigned to you.</p>
          )}
        </div>
      )}
    </div>
  );
}
