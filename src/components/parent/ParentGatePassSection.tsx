'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  DoorOpen,
  MessageSquare,
  Plus,
  QrCode,
  ThumbsDown,
  X,
  XCircle,
} from 'lucide-react';
import { CATEGORY_LABELS, GATE_PASS_CATEGORIES, isStudentOutStatus, type GatePassCategory } from '@/lib/gate-pass-constants';
import {
  GatePassSlipModal,
  getGatePassStatusBadgeClass,
  type GatePassView,
} from '@/components/gate-pass/GatePassSlipModal';
import { formatDisplayDateTime, getStatusLabel } from '@/lib/ui-badges';

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function ParentGatePassSection({
  studentId,
  studentName,
  schoolName,
}: {
  studentId: string;
  studentName: string;
  schoolName?: string;
}) {
  const [passes, setPasses] = useState<GatePassView[]>([]);
  const [schoolLogoUrl, setSchoolLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [slipPass, setSlipPass] = useState<GatePassView | null>(null);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [actionModal, setActionModal] = useState<{
    passId: string;
    passNumber: string;
    type: 'DECLINE' | 'PROVIDE_INFO' | 'WITHDRAW';
    note: string;
  } | null>(null);

  const [category, setCategory] = useState<GatePassCategory>('MEDICAL_APPOINTMENT');
  const [reason, setReason] = useState('');
  const [additionalDetails, setAdditionalDetails] = useState('');
  const [pickupPersonName, setPickupPersonName] = useState('');
  const [pickupPersonPhone, setPickupPersonPhone] = useState('');
  const [expectsReturn, setExpectsReturn] = useState(false);
  const [validFrom, setValidFrom] = useState(() => toLocalDateTimeInput(new Date()));
  const [validUntil, setValidUntil] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 6 * 60 * 60 * 1000))
  );
  const [expectedReturnAt, setExpectedReturnAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 4 * 60 * 60 * 1000))
  );

  const refreshPasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/gate-passes?studentId=${encodeURIComponent(studentId)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not load gate passes.');
      } else {
        setPasses(data.passes ?? []);
        setSchoolLogoUrl(data.school?.logoUrl ?? null);
      }
    } catch {
      setError('Network error while loading gate passes.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/gate-passes?studentId=${encodeURIComponent(studentId)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok) {
          setError(data?.error || 'Could not load gate passes.');
        } else {
          setPasses(data.passes ?? []);
          setSchoolLogoUrl(data.school?.logoUrl ?? null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError('Network error while loading gate passes.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/gate-passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          category,
          reason,
          additionalDetails,
          expectsReturn,
          validFrom,
          validUntil,
          expectedReturnAt: expectsReturn ? expectedReturnAt : undefined,
          pickupPersonName,
          pickupPersonPhone,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not submit departure request.');
      } else {
        setNotice(
          `Request ${data.gatePass.passNumber} submitted with your consent. School approval is required before departure.`
        );
        setReason('');
        setAdditionalDetails('');
        setPickupPersonName('');
        setPickupPersonPhone('');
        setShowRequestForm(false);
        await refreshPasses();
      }
    } catch {
      setError('Network error while submitting request.');
    } finally {
      setBusy(false);
    }
  };

  const submitGuardianConsent = async (passId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/gate-passes/${passId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'AUTHORIZE_GUARDIAN',
          guardianAuthNote: 'Authorised by parent in Parent Portal',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not record consent.');
      } else {
        setNotice(`Parent consent recorded for ${data.gatePass.passNumber}.`);
        await refreshPasses();
      }
    } catch {
      setError('Network error while updating gate pass.');
    } finally {
      setBusy(false);
    }
  };

  const submitModalAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    if (actionModal.type === 'PROVIDE_INFO' && !actionModal.note.trim()) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const bodyPayload =
        actionModal.type === 'DECLINE'
          ? {
              action: 'DECLINE_GUARDIAN',
              guardianAuthNote:
                actionModal.note.trim() || 'Declined by parent in Parent Portal',
            }
          : actionModal.type === 'PROVIDE_INFO'
          ? {
              action: 'PROVIDE_INFO',
              responseText: actionModal.note.trim(),
            }
          : { action: 'CANCEL' };

      const res = await fetch(`/api/gate-passes/${actionModal.passId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update gate pass.');
      } else {
        setNotice(
          actionModal.type === 'DECLINE'
            ? `Declined gate pass ${actionModal.passNumber}.`
            : actionModal.type === 'PROVIDE_INFO'
            ? 'Reply sent to school administration.'
            : `Withdrew gate pass request ${actionModal.passNumber}.`
        );
        setActionModal(null);
        await refreshPasses();
      }
    } catch {
      setError('Network error while updating gate pass.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <DoorOpen className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            Gate passes for {studentName}
          </h3>
          <p className="text-xs text-slate-500">
            Request departure, give or decline consent, and view approved QR passes.
          </p>
        </div>

        <button
          type="button"
          aria-expanded={showRequestForm}
          onClick={() => setShowRequestForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Request gate pass
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {showRequestForm && (
        <form
          onSubmit={handleRequestSubmit}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="pgp-category"
                className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Category
              </label>
              <select
                id="pgp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as GatePassCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {GATE_PASS_CATEGORIES.filter((c) => c !== 'BOARDING_EXEAT').map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="pgp-from"
                  className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Valid from
                </label>
                <input
                  id="pgp-from"
                  type="datetime-local"
                  required
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="pgp-until"
                  className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Valid until
                </label>
                <input
                  id="pgp-until"
                  type="datetime-local"
                  required
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="pgp-reason"
                className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Reason for departure
              </label>
              <input
                id="pgp-reason"
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for early departure or pickup"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="pgp-details"
                className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Additional notes (optional)
              </label>
              <textarea
                id="pgp-details"
                rows={2}
                value={additionalDetails}
                onChange={(e) => setAdditionalDetails(e.target.value)}
                placeholder="Clinic details, transport arrangements..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="pgp-pickup-name"
                className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Pickup person
              </label>
              <input
                id="pgp-pickup-name"
                type="text"
                value={pickupPersonName}
                onChange={(e) => setPickupPersonName(e.target.value)}
                placeholder="Name of person collecting student"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="pgp-pickup-phone"
                className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Pickup phone
              </label>
              <input
                id="pgp-pickup-phone"
                type="text"
                value={pickupPersonPhone}
                onChange={(e) => setPickupPersonPhone(e.target.value)}
                placeholder="+234..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="pgp-expects-return"
              className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300"
            >
              <input
                id="pgp-expects-return"
                type="checkbox"
                checked={expectsReturn}
                onChange={(e) => setExpectsReturn(e.target.checked)}
              />
              Student expects to return same day
            </label>
            {expectsReturn && (
              <div>
                <label htmlFor="pgp-expected-return" className="sr-only">
                  Expected return time
                </label>
                <input
                  id="pgp-expected-return"
                  type="datetime-local"
                  required
                  value={expectedReturnAt}
                  onChange={(e) => setExpectedReturnAt(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || !reason.trim()}
            className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white font-semibold"
          >
            {busy ? 'Submitting...' : 'Submit request'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-500">Loading gate passes...</div>
      ) : passes.length === 0 ? (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          No gate passes recorded for {studentName}.
        </div>
      ) : (
        <div className="space-y-3">
          {passes.map((p) => {
            const awaitingGuardianDecision =
              !p.guardianAuthorized &&
              !p.guardianDeclined &&
              ['PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(
                p.status
              );

            const canWithdraw = ['DRAFT', 'PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(
              p.status
            );

            return (
              <div
                key={p.id}
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  p.isOverdue
                    ? 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {p.passNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${getGatePassStatusBadgeClass(
                          p.status,
                          p.isOverdue
                        )}`}
                      >
                        {p.isOverdue
                          ? `Overdue (${p.overdueLabel ?? ''})`
                          : getStatusLabel(p.status)}
                      </span>
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200">{p.reason}</div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1 tabular-nums">
                      <span>Valid {formatDisplayDateTime(p.validFrom)}</span>
                      <ArrowRight className="h-3 w-3 inline" aria-hidden="true" />
                      <span>{formatDisplayDateTime(p.validUntil)}</span>
                      {p.departedAt ? ` • Departed ${formatDisplayDateTime(p.departedAt)}` : ''}
                      {p.returnedAt ? ` • Returned ${formatDisplayDateTime(p.returnedAt)}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {awaitingGuardianDecision && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void submitGuardianConsent(p.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve consent
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setActionModal({
                              passId: p.id,
                              passNumber: p.passNumber,
                              type: 'DECLINE',
                              note: 'Parent did not authorise departure',
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 text-red-700 dark:text-red-300 font-semibold"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                          Decline
                        </button>
                      </>
                    )}
                    {p.infoRequestedNote && canWithdraw && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setActionModal({
                            passId: p.id,
                            passNumber: p.passNumber,
                            type: 'PROVIDE_INFO',
                            note: '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 font-semibold"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Reply to school
                      </button>
                    )}
                    {(p.status === 'APPROVED' || isStudentOutStatus(p.status)) && (
                      <button
                        type="button"
                        onClick={() => setSlipPass(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        Show QR pass
                      </button>
                    )}
                    {canWithdraw && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setActionModal({
                            passId: p.id,
                            passNumber: p.passNumber,
                            type: 'WITHDRAW',
                            note: '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 font-semibold"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Withdraw
                      </button>
                    )}
                  </div>
                </div>

                {p.infoRequestedNote && (
                  <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>School request:</strong> {p.infoRequestedNote}
                    </span>
                  </div>
                )}
                {p.rejectionReason && (
                  <div className="p-2 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                    <strong>Decision note:</strong> {p.rejectionReason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {actionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pgp-action-title"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setActionModal(null)}
        >
          <form
            onSubmit={submitModalAction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 id="pgp-action-title" className="text-sm font-bold text-slate-900 dark:text-white">
                {actionModal.type === 'DECLINE'
                  ? `Decline gate pass ${actionModal.passNumber}?`
                  : actionModal.type === 'PROVIDE_INFO'
                  ? `Reply on gate pass ${actionModal.passNumber}`
                  : `Withdraw gate pass ${actionModal.passNumber}?`}
              </h4>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                aria-label="Close modal"
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {actionModal.type === 'WITHDRAW' ? (
              <p className="text-slate-600 dark:text-slate-300">
                This cancels the pending gate pass request so it will no longer await approval.
              </p>
            ) : (
              <div>
                <label
                  htmlFor="pgp-action-note"
                  className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {actionModal.type === 'DECLINE' ? 'Reason for declining' : 'Reply to school'}
                </label>
                <textarea
                  id="pgp-action-note"
                  rows={3}
                  required={actionModal.type === 'PROVIDE_INFO'}
                  value={actionModal.note}
                  onChange={(e) =>
                    setActionModal((prev) =>
                      prev ? { ...prev, note: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  busy ||
                  (actionModal.type === 'PROVIDE_INFO' && !actionModal.note.trim())
                }
                className={`px-3.5 py-2 rounded-lg text-white font-semibold disabled:opacity-50 ${
                  actionModal.type === 'DECLINE' || actionModal.type === 'WITHDRAW'
                    ? 'bg-red-700 hover:bg-red-600'
                    : 'bg-pearl-800 hover:bg-pearl-700'
                }`}
              >
                {busy
                  ? 'Saving...'
                  : actionModal.type === 'DECLINE'
                  ? 'Decline pass'
                  : actionModal.type === 'PROVIDE_INFO'
                  ? 'Send reply'
                  : 'Withdraw pass'}
              </button>
            </div>
          </form>
        </div>
      )}

      {slipPass && (
        <GatePassSlipModal
          pass={slipPass}
          schoolName={schoolName ?? 'Pearlville Secondary School'}
          schoolLogoUrl={schoolLogoUrl}
          onClose={() => setSlipPass(null)}
        />
      )}
    </div>
  );
}
