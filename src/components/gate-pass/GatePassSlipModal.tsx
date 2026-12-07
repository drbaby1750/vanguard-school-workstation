'use client';

import React from 'react';
import { ArrowRight, History, Printer, ShieldCheck, UserRound, X } from 'lucide-react';
import { CATEGORY_LABELS, type GatePassCategory } from '@/lib/gate-pass-constants';
import { formatDisplayDateTime, getStatusLabel } from '@/lib/ui-badges';

export interface GatePassView {
  id: string;
  passNumber: string;
  studentId: string;
  sessionId?: string | null;
  session?: { id: string; label: string } | null;
  exeatId: string | null;
  category: string;
  reason: string;
  additionalDetails?: string | null;
  destination: string | null;
  expectsReturn: boolean;
  validFrom: string;
  validUntil: string;
  expectedReturnAt: string | null;
  status: string;
  requestedByRole: string;
  requiresGuardianAuth?: boolean;
  guardianAuthorized: boolean;
  guardianAuthorizedAt: string | null;
  guardianDeclined?: boolean;
  guardianDeclinedAt?: string | null;
  guardianAuthNote: string | null;
  guardianConsentWaived?: boolean;
  consentWaiverReason?: string | null;
  consentWaivedAt?: string | null;
  consentWaivedBy?: { id: string; name: string } | null;
  pickupPersonName: string | null;
  pickupPersonPhone: string | null;
  infoRequestedNote?: string | null;
  infoRequestedAt?: string | null;
  approvedAt: string | null;
  decisionComment?: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  revokedAt?: string | null;
  revocationReason?: string | null;
  revokedBy?: { id: string; name: string } | null;
  internalSecurityNotes?: string | null;
  followUpNotes?: string | null;
  followUpUpdatedAt?: string | null;
  departedAt: string | null;
  returnedAt: string | null;
  createdAt: string;
  isOverdue: boolean;
  overdueLabel?: string | null;
  studentPhotoUrl?: string | null;
  qrSvg: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    status: string;
    classArmId: string;
    classArm: { id: string; label: string };
    hostelAssignment: { house: { id: string; name: string } } | null;
    guardians?: Array<{ id: string; name: string; phone: string; active: boolean }>;
  };
  requestedByStaff?: { id: string; name: string; role: string } | null;
  requestedByGuardian?: { id: string; name: string; phone: string } | null;
  authorizingGuardian?: { id: string; name: string; phone: string } | null;
  approvedBy?: { id: string; name: string; role: string } | null;
  rejectedBy?: { id: string; name: string } | null;
  checkedOutBy?: { id: string; name: string } | null;
  checkedInBy?: { id: string; name: string } | null;
  movementLogs?: Array<{
    id: string;
    direction: string;
    checkpoint: string;
    verificationMethod: string;
    notes: string | null;
    correctionNote?: string | null;
    correctedByName?: string | null;
    correctedAt?: string | null;
    recordedAt: string;
    recordedBy: { id: string; name: string };
  }>;
  events?: Array<{
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    actorName: string;
    actorRole: string;
    createdAt: string;
  }>;
  notifications?: Array<{
    id: string;
    eventKey: string;
    recipientName: string;
    recipientRole: string;
    channel: string;
    status: string;
    sentAt: string;
  }>;
}

export function getGatePassStatusBadgeClass(status: string, isOverdue?: boolean): string {
  if (isOverdue) {
    return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900';
  }
  switch (status) {
    case 'APPROVED':
    case 'RETURNED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'USED_FOR_DEPARTURE':
    case 'CHECKED_OUT':
      return 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    case 'PENDING_PARENT_AUTHORIZATION':
    case 'PENDING_SCHOOL_APPROVAL':
    case 'PENDING':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'DRAFT':
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    case 'REJECTED':
    case 'REVOKED':
    case 'CANCELLED':
    case 'EXPIRED':
      return 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function GatePassSlipModal({
  pass,
  schoolName,
  schoolLogoUrl,
  onClose,
}: {
  pass: GatePassView;
  schoolName: string;
  schoolLogoUrl?: string | null;
  onClose: () => void;
}) {
  const qrDataUrl = pass.qrSvg
    ? `data:image/svg+xml;utf8,${encodeURIComponent(pass.qrSvg)}`
    : null;

  const categoryLabel =
    CATEGORY_LABELS[pass.category as GatePassCategory] ?? getStatusLabel(pass.category);

  const initials = `${pass.student.firstName[0] ?? ''}${pass.student.lastName[0] ?? ''}`.toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Student gate pass"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden my-6">
        <div className="no-print px-5 py-4 bg-pearl-900 text-white flex items-center justify-between gap-2">
          <div>
            <div className="text-xs uppercase tracking-wider text-pearl-200 font-semibold">
              Official student gate pass
            </div>
            <div className="text-sm font-bold font-mono">{pass.passNumber}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-300 text-xs font-bold"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print pass
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close gate pass slip"
              className="p-1.5 rounded-lg hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 text-slate-900 dark:text-slate-100">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              {schoolLogoUrl && (
                <div className="h-11 w-11 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                  <img
                    src={schoolLogoUrl}
                    alt={`${schoolName} logo`}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-pearl-800 dark:text-pearl-300">
                  {schoolName}
                </div>
                <h2 className="text-lg font-bold mt-0.5">
                  Student Gate Pass &bull; <span className="font-mono">{pass.passNumber}</span>
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  {categoryLabel}
                  {pass.session ? ` • ${pass.session.label}` : ''} &bull; Requested{' '}
                  {formatDisplayDateTime(pass.createdAt)}
                </div>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${getGatePassStatusBadgeClass(
                pass.status,
                pass.isOverdue
              )}`}
            >
              {pass.isOverdue
                ? `Overdue${pass.overdueLabel ? ` (${pass.overdueLabel})` : ''}`
                : getStatusLabel(pass.status)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
            <div className="flex flex-col items-center">
              <div className="h-28 w-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex flex-col items-center justify-center overflow-hidden">
                {pass.studentPhotoUrl ? (
                  <img
                    src={pass.studentPhotoUrl}
                    alt={`${pass.student.firstName} ${pass.student.lastName}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center text-slate-400">
                    <UserRound className="h-6 w-6 mx-auto opacity-60" />
                    <span className="text-xs font-bold">{initials}</span>
                  </div>
                )}
              </div>
              <span className="text-[10px] text-slate-500 mt-1">Student Photo</span>
            </div>

            <div className="sm:col-span-2 space-y-2 text-xs">
              <div>
                <span className="text-slate-500">Student:</span>{' '}
                <strong className="text-sm">
                  {pass.student.firstName} {pass.student.lastName}
                </strong>{' '}
                <span className="font-mono text-slate-500">({pass.student.regNumber})</span>
              </div>
              <div>
                <span className="text-slate-500">Class / Status:</span>{' '}
                <strong>{pass.student.classArm.label}</strong> &bull;{' '}
                {pass.student.isBoarder ? 'Boarder' : 'Day Student'}
              </div>
              <div>
                <span className="text-slate-500">Departure Reason:</span>{' '}
                <strong>{pass.reason}</strong>
                {pass.destination ? ` • Destination: ${pass.destination}` : ''}
              </div>
              {pass.additionalDetails && (
                <div>
                  <span className="text-slate-500">Explanation:</span> {pass.additionalDetails}
                </div>
              )}
              <div>
                <span className="text-slate-500">Approved window:</span>{' '}
                <strong>{formatDisplayDateTime(pass.validFrom)}</strong> to{' '}
                <strong>{formatDisplayDateTime(pass.validUntil)}</strong>
              </div>
              <div>
                <span className="text-slate-500">Expected return:</span>{' '}
                <strong>
                  {pass.expectsReturn && pass.expectedReturnAt
                    ? formatDisplayDateTime(pass.expectedReturnAt)
                    : 'Not expected back same day'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Parent consent:</span>{' '}
                {pass.guardianAuthorized ? (
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    Authorised
                    {pass.authorizingGuardian ? ` (${pass.authorizingGuardian.name})` : ''}
                  </strong>
                ) : pass.guardianConsentWaived ? (
                  <strong className="text-amber-700 dark:text-amber-300">
                    Emergency override ({pass.consentWaivedBy?.name ?? 'Admin'})
                  </strong>
                ) : pass.guardianDeclined ? (
                  <strong className="text-red-700">Declined by parent</strong>
                ) : (
                  <span className="text-slate-500">
                    {pass.requiresGuardianAuth ? 'Pending parent consent' : 'Not required'}
                  </span>
                )}
              </div>
              {pass.pickupPersonName && (
                <div>
                  <span className="text-slate-500">Pickup person:</span>{' '}
                  <strong>{pass.pickupPersonName}</strong>
                  {pass.pickupPersonPhone ? ` (${pass.pickupPersonPhone})` : ''}
                </div>
              )}
              <div>
                <span className="text-slate-500">Approved by:</span>{' '}
                <strong>
                  {pass.approvedBy
                    ? `${pass.approvedBy.name} (${formatDisplayDateTime(pass.approvedAt!)})`
                    : pass.rejectedBy
                      ? `Declined by ${pass.rejectedBy.name}`
                      : 'Pending school approval'}
                </strong>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for gate pass ${pass.passNumber}`}
                  className="h-32 w-32 bg-white p-1.5 rounded-lg border border-slate-200"
                />
              ) : (
                <div className="h-32 w-32 flex items-center justify-center text-[11px] text-slate-400 text-center px-2 border border-dashed rounded-lg">
                  QR active only when approved
                </div>
              )}
              <div className="mt-2 font-mono text-[11px] font-bold">{pass.passNumber}</div>
            </div>
          </div>

          {(pass.departedAt || pass.returnedAt || pass.followUpNotes || pass.revocationReason || pass.rejectionReason) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500 font-semibold">Actual departure</div>
                <div>
                  {pass.departedAt
                    ? `${formatDisplayDateTime(pass.departedAt)} (${pass.checkedOutBy?.name ?? 'Gate'})`
                    : 'Not departed'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold">Actual return</div>
                <div>
                  {pass.returnedAt
                    ? `${formatDisplayDateTime(pass.returnedAt)} (${pass.checkedInBy?.name ?? 'Gate'})`
                    : pass.departedAt
                      ? 'Still outside school'
                      : '—'}
                </div>
              </div>
              {pass.rejectionReason && (
                <div className="sm:col-span-2 text-red-700 dark:text-red-300">
                  <strong>Decline / rejection note:</strong> {pass.rejectionReason}
                </div>
              )}
              {pass.revocationReason && (
                <div className="sm:col-span-2 text-red-700 dark:text-red-300">
                  <strong>Revocation reason:</strong> {pass.revocationReason}
                </div>
              )}
              {pass.followUpNotes && (
                <div className="sm:col-span-2 text-amber-800 dark:text-amber-300">
                  <strong>Overdue follow-up:</strong> {pass.followUpNotes}
                </div>
              )}
            </div>
          )}

          {pass.events && pass.events.length > 0 && (
            <div className="no-print space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Status history
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 text-[11px]">
                {pass.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-800/60"
                  >
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <strong>{getStatusLabel(ev.eventType)}</strong>
                      <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      <span className="font-semibold">{getStatusLabel(ev.toStatus)}</span>
                      {ev.reason ? ` (${ev.reason})` : ''} &bull; <em>{ev.actorName}</em>
                    </span>
                    <span className="text-slate-400">
                      {formatDisplayDateTime(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-slate-500 border-t border-slate-200 dark:border-slate-800 pt-3">
            <ShieldCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300 shrink-0" />
            <span>
              Student ID cards alone do not authorize exit. Gate personnel must verify this time-limited QR pass before confirming departure.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
