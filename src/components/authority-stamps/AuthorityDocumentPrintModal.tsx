'use client';

import React from 'react';
import { Lock, Printer, ShieldCheck, X } from 'lucide-react';
import { formatDisplayDate, getStatusLabel } from '@/lib/ui-badges';
import { AuthorityStampMark, parseStampSnapshotJson } from './AuthorityStampMark';

export interface AuthorityDocumentVersionView {
  id: string;
  versionNumber: number;
  status: string;
  supersedesVersionId: string | null;
  officialSchoolNameSnapshot: string;
  payloadJson: string;
  contentHash: string;
  verificationCode: string | null;
  qrSvg: string | null;
  stampId: string | null;
  stampVersionId: string | null;
  stampPlacement: string;
  stampSnapshotJson: string | null;
  stamp: { id: string; code: string; name: string; markType: string } | null;
  signatoryId: string | null;
  signatoryNameSnapshot: string | null;
  signatoryTitleSnapshot: string | null;
  generatedById: string | null;
  generatedByName: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  stampedByName: string | null;
  stampedAt: string | null;
  rejectedByName: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  revokedByName: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  verificationCount: number;
  createdAt: string;
}

export interface AuthorityDocumentView {
  id: string;
  documentRef: string;
  categoryCode: string;
  issuingDepartment: string;
  sourceModule: string;
  sourceEntityId: string | null;
  title: string;
  recipientLabel: string | null;
  isConfidential: boolean;
  currentVersionNumber: number;
  status: string;
  createdByName: string;
  createdAt: string;
  versions: AuthorityDocumentVersionView[];
}

function parseDocPayload(raw: string): Record<string, string> {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Print-ready institutional preview & stamped document sheet. Supports pre-stamp
 * pending previews and final stamped/verified downloads while protecting positions
 * of signatures, headers, text, and QR codes.
 */
export function AuthorityDocumentPrintModal({
  open,
  onClose,
  document,
  version,
  schoolLogoUrl,
  previewStampSnapshot,
  isPreStampPreview = false,
}: {
  open: boolean;
  onClose: () => void;
  document: AuthorityDocumentView;
  version: AuthorityDocumentVersionView;
  schoolLogoUrl?: string | null;
  previewStampSnapshot?: ReturnType<typeof parseStampSnapshotJson>;
  isPreStampPreview?: boolean;
}) {
  if (!open) return null;

  const frozenStamp = parseStampSnapshotJson(version.stampSnapshotJson);
  const stampToDisplay = frozenStamp ?? (isPreStampPreview ? previewStampSnapshot ?? null : null);
  const placement = stampToDisplay?.placement || version.stampPlacement || 'BOTTOM_RIGHT';
  const payload = parseDocPayload(version.payloadJson);
  const qrDataUrl = version.qrSvg
    ? `data:image/svg+xml;utf8,${encodeURIComponent(version.qrSvg)}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Official Document ${document.documentRef}`}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden my-8">
        <div className="no-print px-6 py-4 bg-pearl-900 text-white flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-pearl-200 font-semibold">
              {isPreStampPreview
                ? `Pre-approval preview (${getStatusLabel(placement)})`
                : `${document.documentRef} v${version.versionNumber}`}
            </div>
            <h3 className="text-base font-bold">{document.title}</h3>
          </div>
          <div className="flex items-center gap-2">
            {version.status === 'STAMPED' && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print or save PDF
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-8 bg-white text-slate-900 space-y-6 relative print:p-4">
          {version.status === 'REVOKED' && (
            <div className="p-3 rounded-lg bg-red-50 border-2 border-red-400 text-red-800 text-xs font-bold tracking-wide text-center">
              Revoked document version — {version.revocationReason}
            </div>
          )}
          {version.status === 'SUPERSEDED' && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold tracking-wide text-center">
              Superseded version (v{version.versionNumber}) — Current version is v{document.currentVersionNumber}
            </div>
          )}
          {isPreStampPreview && (
            <div className="no-print p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold text-center">
              Preview only — The authority stamp is applied only after signatory approval is complete.
            </div>
          )}

          {document.isConfidential && (
            <div className="p-2 rounded border-2 border-red-700 text-red-800 text-center text-xs font-extrabold uppercase tracking-widest flex items-center justify-center gap-2">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Confidential — Authorised staff only
            </div>
          )}

          {/* Institutional Header + Optional TOP_RIGHT Stamp */}
          <div className="border-b-2 border-pearl-900 pb-4 flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {schoolLogoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={schoolLogoUrl}
                  alt={version.officialSchoolNameSnapshot}
                  className="h-16 w-16 object-contain rounded-lg border border-slate-200 p-1 bg-white shrink-0"
                />
              ) : (
                <div className="h-16 w-16 rounded-lg bg-pearl-900 text-white font-serif font-bold text-lg flex items-center justify-center shrink-0">
                  {version.officialSchoolNameSnapshot
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase()}
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold font-serif tracking-tight text-pearl-900">
                  {version.officialSchoolNameSnapshot}
                </h1>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {document.issuingDepartment} &bull; {getStatusLabel(document.categoryCode)}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Ref: {document.documentRef} (v{version.versionNumber})
                </p>
              </div>
            </div>

            {placement === 'TOP_RIGHT' && stampToDisplay && (
              <div className={isPreStampPreview ? 'opacity-65' : ''}>
                <AuthorityStampMark
                  snapshot={stampToDisplay}
                  maxWidthPx={136}
                  maxHeightPx={136}
                />
              </div>
            )}
          </div>

          {/* Document Body Content */}
          <div className="space-y-4 min-h-[220px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">{document.title}</h2>
              <span className="text-xs text-slate-500">
                Date:{' '}
                {formatDisplayDate(version.approvedAt || version.createdAt)}
              </span>
            </div>

            {document.recipientLabel && (
              <div className="text-sm text-slate-700">
                <strong>Issued to:</strong> {document.recipientLabel}
              </div>
            )}

            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-sm leading-relaxed text-slate-800 whitespace-pre-line font-serif">
              {payload.bodyText ||
                payload.summary ||
                `Official document reference ${document.documentRef} recorded under ${document.issuingDepartment}.`}
            </div>
          </div>

          {/* Signatory, Stamp & Cryptographic QR Verification Zone */}
          <div className="border-t border-slate-300 pt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="space-y-2">
              {version.signatoryId && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`/api/authority-stamps/signatories/${version.signatoryId}/signature`}
                  alt="Authorised Signatory Signature"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="h-12 object-contain"
                />
              )}
              <div className="border-t border-slate-400 pt-1.5 text-xs">
                <div className="font-bold text-slate-900">
                  {version.signatoryNameSnapshot || 'Pending signatory approval'}
                </div>
                <div className="text-slate-600">
                  {version.signatoryTitleSnapshot || 'Authorised school signatory'}
                </div>
                {version.approvedAt && (
                  <div className="text-[11px] text-slate-500">
                    Approved: {formatDisplayDate(version.approvedAt)}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-center min-h-[110px]">
              {placement !== 'TOP_RIGHT' && placement !== 'FOOTER' && stampToDisplay && (
                <div className={isPreStampPreview ? 'opacity-65' : ''}>
                  <AuthorityStampMark
                    snapshot={stampToDisplay}
                    maxWidthPx={155}
                    maxHeightPx={125}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 text-right text-[11px] text-slate-600">
              {qrDataUrl && (
                <div className="p-1.5 rounded-lg border border-slate-300 bg-white shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrDataUrl} alt="Document verification QR" className="h-20 w-20" />
                </div>
              )}
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1 font-bold text-pearl-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Authenticated record
                </div>
                <div className="font-mono font-semibold text-slate-900">
                  {document.documentRef}
                </div>
                {version.verificationCode && (
                  <div className="font-mono text-slate-700">
                    Code: {version.verificationCode}
                  </div>
                )}
                <div className="text-[10px] text-slate-500">Verify at /verify</div>
              </div>
            </div>
          </div>

          {placement === 'FOOTER' && stampToDisplay && (
            <div className="border-t border-dashed border-slate-300 pt-3 flex items-center justify-between gap-4">
              <span className="text-[11px] text-slate-500">
                Certified by {version.officialSchoolNameSnapshot} &bull; {version.verificationCode || document.documentRef}
              </span>
              <AuthorityStampMark
                snapshot={stampToDisplay}
                maxWidthPx={160}
                maxHeightPx={74}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
