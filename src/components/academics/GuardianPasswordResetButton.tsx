'use client';

import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';

export function GuardianPasswordResetButton({
  guardianId,
  guardianName,
}: {
  guardianId: string;
  guardianName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleReset = async () => {
    setBusy(true);
    setError(null);
    setTempPassword(null);
    try {
      const res = await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType: 'GUARDIAN',
          targetId: guardianId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to reset password.');
      } else {
        setTempPassword(data.temporaryPassword ?? null);
      }
    } catch {
      setError('Unable to reset password. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-1.5 space-y-1">
      <button
        type="button"
        disabled={busy}
        onClick={handleReset}
        aria-label={`Reset password for ${guardianName}`}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
      >
        <KeyRound className="h-3 w-3" aria-hidden="true" />
        {busy ? 'Resetting...' : 'Reset password'}
      </button>
      {error && (
        <p role="alert" className="text-[11px] text-red-600">
          {error}
        </p>
      )}
      {tempPassword && (
        <div
          role="status"
          className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200"
        >
          Temporary password:{' '}
          <code className="font-mono font-bold select-all">{tempPassword}</code>
        </div>
      )}
    </div>
  );
}
