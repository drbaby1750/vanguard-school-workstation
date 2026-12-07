'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { formatDisplayDate, getStatusLabel } from '@/lib/ui-badges';

interface InviteRow {
  id: string;
  codeHint: string;
  expiresAt: string;
  redeemedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  redeemedByGuardian?: { id: string; name: string; email: string } | null;
}

export function ParentInvitePanel({
  studentId,
  studentName,
  regNumber,
}: {
  studentId: string;
  studentName: string;
  regNumber: string;
}) {
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [generating, setGenerating] = useState(false);
  const [freshCode, setFreshCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    const res = await fetch(
      `/api/admin/parent-invites?studentId=${encodeURIComponent(studentId)}`
    );
    if (res.ok) {
      const data = await res.json();
      setInvites(data.invites ?? []);
    }
  }, [studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadInvites();
    });
    return () => {
      active = false;
    };
  }, [loadInvites]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setFreshCode(null);
    setCopied(false);
    try {
      const res = await fetch('/api/admin/parent-invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, expiresInDays }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not generate invite code.');
      } else {
        setFreshCode(data.inviteCode ?? null);
        await loadInvites();
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (inviteId: string) => {
    setError(null);
    const res = await fetch('/api/admin/parent-invites', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || 'Could not revoke invite code.');
    } else {
      await loadInvites();
    }
  };

  const copyInstructions = async () => {
    if (!freshCode) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const text = `Parent Portal registration for ${studentName}\nReg No: ${regNumber}\nInvite code: ${freshCode}\nRegister at: ${origin}/register`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback: code is selectable directly in UI
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            Parent invite codes
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Generate a single-use sign-up code for the Parent Portal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(Number(e.target.value))}
            aria-label="Invite validity period"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value={7}>Valid 7 days</option>
            <option value={14}>Valid 14 days</option>
            <option value={30}>Valid 30 days</option>
          </select>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="px-3.5 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
          >
            {generating ? 'Generating...' : 'Generate code'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {freshCode && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-emerald-900 dark:text-emerald-200">
              Single-use invite code (shown once — share securely with the parent):
            </div>
            <button
              type="button"
              onClick={copyInstructions}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy instructions
                </>
              )}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono text-sm font-bold text-emerald-800 dark:text-emerald-200 select-all">
              {freshCode}
            </span>
            <span className="text-emerald-800 dark:text-emerald-300">
              Reg No: <strong className="font-mono">{regNumber}</strong>
            </span>
          </div>
        </div>
      )}

      {invites.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {invites.map((inv) => {
            const isExpired = new Date(inv.expiresAt) <= new Date();
            const status = inv.redeemedAt
              ? 'REDEEMED'
              : inv.revokedAt
              ? 'REVOKED'
              : isExpired
              ? 'EXPIRED'
              : 'ACTIVE';
            return (
              <div
                key={inv.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {inv.codeHint}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : status === 'REDEEMED'
                        ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                        : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                    }`}
                  >
                    {getStatusLabel(status)}
                  </span>
                  <span className="text-slate-500">
                    {status === 'REDEEMED' && inv.redeemedByGuardian
                      ? `Used by ${inv.redeemedByGuardian.name} (${inv.redeemedByGuardian.email})`
                      : `Expires ${formatDisplayDate(inv.expiresAt)}`}
                  </span>
                </div>

                {status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(inv.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-semibold"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Revoke
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
