'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, UserCheck, UserPlus, X } from 'lucide-react';

export function LinkWardModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'INVITE_CODE' | 'APPROVAL_REQUEST'>(
    'INVITE_CODE'
  );
  const [studentRegNumber, setStudentRegNumber] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [studentName, setStudentName] = useState('');
  const [relationship, setRelationship] = useState('Parent');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/parent/link-ward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          studentRegNumber,
          inviteCode,
          studentName,
          relationship,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to link child. Check your details and try again.');
      } else {
        setSuccess(data?.message || 'Done.');
        setStudentRegNumber('');
        setInviteCode('');
        setStudentName('');
        if (data?.status === 'LINKED') {
          router.refresh();
          setTimeout(() => {
            onClose();
            window.location.reload();
          }, 900);
        }
      }
    } catch {
      setError('Unable to link child. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-ward-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            <h2
              id="link-ward-title"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              Link a child
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              aria-pressed={mode === 'INVITE_CODE'}
              onClick={() => {
                setMode('INVITE_CODE');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold ${
                mode === 'INVITE_CODE'
                  ? 'bg-pearl-800 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Use invite code
            </button>
            <button
              type="button"
              aria-pressed={mode === 'APPROVAL_REQUEST'}
              onClick={() => {
                setMode('APPROVAL_REQUEST');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold ${
                mode === 'APPROVAL_REQUEST'
                  ? 'bg-pearl-800 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Request approval
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              role="status"
              className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200"
            >
              {success}
            </div>
          )}

          <div>
            <label
              htmlFor="link-child-reg-no"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Child registration number
            </label>
            <input
              id="link-child-reg-no"
              type="text"
              required
              placeholder="e.g. VSW/2025/002"
              value={studentRegNumber}
              onChange={(e) => setStudentRegNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
          </div>

          {mode === 'INVITE_CODE' ? (
            <div>
              <label
                htmlFor="link-child-invite"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Invite code
              </label>
              <input
                id="link-child-invite"
                type="text"
                required
                placeholder="e.g. VW-8H4K-2M9N"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
              />
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="link-child-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Child full name
                </label>
                <input
                  id="link-child-name"
                  type="text"
                  required
                  placeholder="e.g. Amaka Okafor"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="link-child-rel"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Relationship
                </label>
                <select
                  id="link-child-rel"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Mother">Mother</option>
                  <option value="Father">Father</option>
                  <option value="Guardian">Legal Guardian</option>
                  <option value="Sponsor">Sponsor / Relative</option>
                </select>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {submitting
                ? 'Submitting...'
                : mode === 'INVITE_CODE'
                ? 'Link child'
                : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
