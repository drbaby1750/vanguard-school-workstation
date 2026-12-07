'use client';

import React, { useState } from 'react';
import { Megaphone, Trash2 } from 'lucide-react';
import { formatDisplayDateTime } from '@/lib/ui-badges';

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  authorName: string | null;
  createdAt: string;
  classArm?: { id: string; label: string } | null;
  hostelHouse?: { id: string; name: string } | null;
}

export function AnnouncementManager({
  initialAnnouncements,
  classArms,
  hostelHouses,
  canDelete = false,
}: {
  initialAnnouncements: AnnouncementItem[];
  classArms: Array<{ id: string; label: string }>;
  hostelHouses: Array<{ id: string; name: string }>;
  canDelete?: boolean;
}) {
  const [announcements, setAnnouncements] =
    useState<AnnouncementItem[]>(initialAnnouncements);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [scopeType, setScopeType] = useState<'SCHOOL' | 'CLASS' | 'HOSTEL'>(
    'SCHOOL'
  );
  const [scopeId, setScopeId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          body,
          classArmId: scopeType === 'CLASS' ? scopeId : null,
          hostelHouseId: scopeType === 'HOSTEL' ? scopeId : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not post announcement.');
      } else {
        setAnnouncements((prev) => [data.announcement, ...prev]);
        setTitle('');
        setBody('');
      }
    } catch {
      setError('Network error while posting announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/announcements/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    } else {
      setError('Could not delete announcement.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Post announcement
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

        <div>
          <label
            htmlFor="ann-title"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Title
          </label>
          <input
            id="ann-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Mid-term break notice"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="ann-scope"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Audience
          </label>
          <select
            id="ann-scope"
            value={scopeType}
            onChange={(e) => {
              setScopeType(e.target.value as 'SCHOOL' | 'CLASS' | 'HOSTEL');
              setScopeId('');
            }}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="SCHOOL">Whole school</option>
            {classArms.length > 0 && (
              <option value="CLASS">Specific class arm</option>
            )}
            {hostelHouses.length > 0 && (
              <option value="HOSTEL">Specific boarding house</option>
            )}
          </select>
        </div>

        {scopeType === 'CLASS' && (
          <div>
            <label
              htmlFor="ann-class-arm"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Class arm
            </label>
            <select
              id="ann-class-arm"
              required
              value={scopeId}
              onChange={(e) => setScopeId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">Select class arm...</option>
              {classArms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {scopeType === 'HOSTEL' && (
          <div>
            <label
              htmlFor="ann-house"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Boarding house
            </label>
            <select
              id="ann-house"
              required
              value={scopeId}
              onChange={(e) => setScopeId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">Select boarding house...</option>
              {hostelHouses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="ann-body"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Message
          </label>
          <textarea
            id="ann-body"
            rows={4}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the official school notice..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {submitting ? 'Posting...' : 'Post announcement'}
        </button>
      </form>

      <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
          Noticeboard ({announcements.length})
        </h2>
        <div className="space-y-3">
          {announcements.length === 0 ? (
            <p className="text-xs text-slate-500">No announcements posted yet.</p>
          ) : (
            announcements.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                        {item.classArm?.label ??
                          item.hostelHouse?.name ??
                          'Whole school'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {formatDisplayDateTime(item.createdAt)}
                      {item.authorName ? ` • By ${item.authorName}` : ''}
                    </div>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label="Delete announcement"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                  {item.body}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
