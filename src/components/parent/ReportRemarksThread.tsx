'use client';

import React, { useId, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { formatDisplayDateTime, getRoleDisplayLabel } from '@/lib/ui-badges';

export interface RemarkItem {
  id: string;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
}

export function ReportRemarksThread({
  remarks,
  endpoint,
  placeholder = 'Write a remark, question, or follow-up update...',
  emptyLabel = 'No remarks recorded on this report yet.',
  onRemarkAdded,
}: {
  remarks: RemarkItem[];
  endpoint: string;
  placeholder?: string;
  emptyLabel?: string;
  onRemarkAdded: (remark: RemarkItem) => void;
}) {
  const inputId = useId();
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not post remark.');
      } else if (data?.remark) {
        onRemarkAdded({
          ...data.remark,
          createdAt:
            typeof data.remark.createdAt === 'string'
              ? data.remark.createdAt
              : new Date(data.remark.createdAt).toISOString(),
        });
        setBody('');
      }
    } catch {
      setError('Network error while posting remark.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
        <MessageCircle className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
        <span className="tabular-nums">Remarks &amp; follow-up ({remarks.length})</span>
      </div>

      {remarks.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{emptyLabel}</p>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {remarks.map((item) => {
            const isParent = item.authorRole === 'PARENT';
            return (
              <div
                key={item.id}
                className={`p-3 rounded-lg border text-xs ${
                  isParent
                    ? 'bg-pearl-50/70 dark:bg-pearl-950/30 border-pearl-200 dark:border-pearl-900'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {item.authorName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        isParent
                          ? 'bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {getRoleDisplayLabel(item.authorRole)}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDisplayDateTime(item.createdAt)}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {item.body}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <label htmlFor={inputId} className="sr-only">
          Write a remark
        </label>
        <textarea
          id={inputId}
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:border-pearl-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={submitting || !body.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold sm:self-end shrink-0"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {submitting ? 'Sending...' : 'Add remark'}
        </button>
      </form>
    </div>
  );
}
