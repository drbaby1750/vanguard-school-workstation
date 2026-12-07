'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FileWarning,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { formatDisplayDateTime, pluralise } from '@/lib/ui-badges';

interface VerificationPayload {
  found: boolean;
  validityStatus:
    | 'VALID'
    | 'REVOKED'
    | 'SUPERSEDED'
    | 'TAMPERED'
    | 'NOT_YET_STAMPED'
    | 'NOT_FOUND'
    | 'RESTRICTED';
  message?: string;
  integrityValid?: boolean;
  documentRef?: string;
  versionNumber?: number;
  currentVersionNumber?: number;
  documentType?: string;
  categoryCode?: string;
  title?: string;
  officialSchoolName?: string;
  issuingDepartment?: string;
  approvalDate?: string | null;
  stampedAt?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
  stampReference?: string | null;
  status?: string;
  revokedAt?: string | null;
  revocationReason?: string | null;
  verificationCode?: string | null;
  verificationCount?: number;
  isConfidential?: boolean;
}

export function DocumentVerifyClient({
  initialToken = '',
  initialRef = '',
  initialCode = '',
}: {
  initialToken?: string;
  initialRef?: string;
  initialCode?: string;
}) {
  const [token, setToken] = useState(initialToken);
  const [documentRef, setDocumentRef] = useState(initialRef);
  const [verificationCode, setVerificationCode] = useState(initialCode);
  const [loading, setLoading] = useState(
    Boolean(initialToken || (initialRef && initialCode))
  );
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationPayload | null>(null);

  const runVerification = useCallback(
    async (opts?: { tok?: string; ref?: string; code?: string }) => {
      const t = (opts?.tok ?? token).trim();
      const r = (opts?.ref ?? documentRef).trim();
      const c = (opts?.code ?? verificationCode).trim();
      if (!t && (!r || !c)) {
        setError('Enter a QR token, or both the document reference and verification code.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (t) params.set('token', t);
        if (r) params.set('ref', r);
        if (c) params.set('code', c);

        const res = await fetch(`/api/verify/document?${params.toString()}`);
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          setError(data?.error || 'Could not verify document.');
          setResult(null);
          return;
        }
        setResult(data as VerificationPayload);
      } catch {
        setError('Network error while checking document authenticity.');
      } finally {
        setLoading(false);
      }
    },
    [token, documentRef, verificationCode]
  );

  useEffect(() => {
    const t = initialToken.trim();
    const r = initialRef.trim();
    const c = initialCode.trim();
    if (!t && (!r || !c)) return;

    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams();
        if (t) params.set('token', t);
        if (r) params.set('ref', r);
        if (c) params.set('code', c);
        const res = await fetch(`/api/verify/document?${params.toString()}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setError(data?.error || 'Could not verify document.');
          setResult(null);
          return;
        }
        setError(null);
        setResult(data as VerificationPayload);
      } catch {
        if (!cancelled) {
          setError('Network error while checking document authenticity.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialToken, initialRef, initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification();
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-pearl-100 dark:bg-pearl-950/60 text-pearl-800 dark:text-pearl-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Check document validity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Confirm that a stamped school document was officially issued and remains valid.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label
              htmlFor="verify-doc-ref"
              className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Document reference
            </label>
            <input
              id="verify-doc-ref"
              type="text"
              placeholder="e.g. VSW-DOC-2026-0001"
              value={documentRef}
              onChange={(e) => setDocumentRef(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
          </div>
          <div>
            <label
              htmlFor="verify-doc-code"
              className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Verification code
            </label>
            <input
              id="verify-doc-code"
              type="text"
              placeholder="e.g. VSW-1A2B-3C4D"
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
          </div>
        </div>

        <div className="text-xs">
          <label
            htmlFor="verify-doc-token"
            className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            QR token or link
          </label>
          <input
            id="verify-doc-token"
            type="text"
            placeholder="vsw1doc...."
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          {loading ? 'Checking...' : 'Verify document'}
        </button>
      </form>

      {result && (
        <div
          className={`rounded-2xl border p-6 shadow-sm space-y-4 ${
            result.validityStatus === 'VALID'
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
              : result.validityStatus === 'REVOKED' || result.validityStatus === 'TAMPERED'
                ? 'bg-red-50/80 dark:bg-red-950/30 border-red-300 dark:border-red-800'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.validityStatus === 'VALID' ? (
              <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : result.validityStatus === 'REVOKED' || result.validityStatus === 'TAMPERED' ? (
              <AlertOctagon className="h-7 w-7 text-red-600 shrink-0" aria-hidden="true" />
            ) : result.validityStatus === 'RESTRICTED' ? (
              <Lock className="h-7 w-7 text-amber-600 shrink-0" aria-hidden="true" />
            ) : (
              <FileWarning className="h-7 w-7 text-amber-600 shrink-0" aria-hidden="true" />
            )}

            <div className="space-y-1">
              <div className="text-xs font-bold tracking-wide">
                {result.validityStatus === 'VALID' && (
                  <span className="text-emerald-800 dark:text-emerald-300">
                    Valid stamped document
                  </span>
                )}
                {result.validityStatus === 'REVOKED' && (
                  <span className="text-red-800 dark:text-red-300">
                    Revoked — no longer valid
                  </span>
                )}
                {result.validityStatus === 'SUPERSEDED' && (
                  <span className="text-amber-800 dark:text-amber-300">
                    Superseded — replaced by version {result.currentVersionNumber}
                  </span>
                )}
                {result.validityStatus === 'TAMPERED' && (
                  <span className="text-red-800 dark:text-red-300">
                    Integrity check failed
                  </span>
                )}
                {result.validityStatus === 'NOT_FOUND' && (
                  <span className="text-amber-800 dark:text-amber-300">
                    Record not found
                  </span>
                )}
                {result.validityStatus === 'RESTRICTED' && (
                  <span className="text-amber-800 dark:text-amber-300">
                    Authorised staff sign-in required
                  </span>
                )}
                {result.validityStatus === 'NOT_YET_STAMPED' && (
                  <span className="text-amber-800 dark:text-amber-300">
                    Not yet approved or stamped
                  </span>
                )}
              </div>

              {!result.found ? (
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  {result.message}
                </p>
              ) : (
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {result.title}
                </h3>
              )}
            </div>
          </div>

          {result.found && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white/85 dark:bg-slate-900/85 rounded-xl p-4 border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-slate-500">School</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.officialSchoolName}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Reference and version</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white">
                  {result.documentRef} (v{result.versionNumber})
                </div>
              </div>
              <div>
                <div className="text-slate-500">Category</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.documentType}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Department or office</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.issuingDepartment}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Authorised signatory</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.signatoryName
                    ? `${result.signatoryName}${result.signatoryTitle ? ` — ${result.signatoryTitle}` : ''}`
                    : 'Not signed'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Authority stamp</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.stampReference || 'None'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Approved</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.approvalDate
                    ? formatDisplayDateTime(result.approvalDate)
                    : 'Pending'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Integrity and checks</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {result.integrityValid ? 'SHA-256 digest verified' : 'Integrity mismatch'} &bull;{' '}
                  {pluralise(result.verificationCount ?? 0, 'verification')}
                </div>
              </div>
              {result.revokedAt && (
                <div className="sm:col-span-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300">
                  <strong>Revoked {formatDisplayDateTime(result.revokedAt)}:</strong>{' '}
                  {result.revocationReason}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
