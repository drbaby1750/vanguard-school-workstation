'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  DoorClosed,
  DoorOpen,
  QrCode,
  Search,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import type { GatePassView } from '@/components/gate-pass/GatePassSlipModal';
import { formatDisplayDateTime } from '@/lib/ui-badges';

interface VerifyGatePassResponse {
  valid: boolean;
  outcome?: string;
  status: string;
  message: string;
  canCheckOut?: boolean;
  canCheckIn?: boolean;
  gatePass?: GatePassView;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function GateScannerDesk({
  checkedOutPasses,
  onMovementRecorded,
}: {
  checkedOutPasses: GatePassView[];
  onMovementRecorded: () => Promise<void> | void;
}) {
  const [scanToken, setScanToken] = useState('');
  const [passNumber, setPassNumber] = useState('');
  const [checkpoint, setCheckpoint] = useState('Main Gate');
  const [gateNotes, setGateNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifiedResult, setVerifiedResult] = useState<VerifyGatePassResponse | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: 'CHECK_OUT' | 'CHECK_IN';
    pass: GatePassView;
  } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMsg, setCameraMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const verifyPass = async (payload: { token?: string; passNumber?: string }) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setPendingConfirm(null);
    try {
      const res = await fetch('/api/gate-passes/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'VERIFY', ...payload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Verification request failed.');
      } else {
        setVerifiedResult(data);
      }
    } catch {
      setError('Network error while verifying gate pass.');
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedMovement = async (
    directionAction: 'CHECK_OUT' | 'CHECK_IN',
    gatePassId: string
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/gate-passes/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: directionAction,
          gatePassId,
          checkpoint: checkpoint.trim() || 'Main Gate',
          notes: gateNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Failed to record movement.');
      } else {
        setNotice(
          directionAction === 'CHECK_OUT'
            ? `Confirmed departure for ${data.gatePass.student.firstName} ${data.gatePass.student.lastName} (${data.gatePass.passNumber}).`
            : `Confirmed return for ${data.gatePass.student.firstName} ${data.gatePass.student.lastName} (${data.gatePass.passNumber}).`
        );
        setVerifiedResult(null);
        setPendingConfirm(null);
        setGateNotes('');
        await onMovementRecorded();
      }
    } catch {
      setError('Network error while recording movement.');
    } finally {
      setBusy(false);
    }
  };

  const startCamera = async () => {
    setCameraMsg(null);
    const detectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    if (!navigator.mediaDevices?.getUserMedia || !detectorCtor) {
      setCameraMsg(
        'Camera QR scanning requires a supported browser (e.g. Chrome/Edge over HTTPS). Use handheld scanner or pass number lookup below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      const detector = new detectorCtor({ formats: ['qr_code'] });
      let lastScanned = '';
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const value = codes[0]?.rawValue?.trim();
          if (value && value !== lastScanned) {
            lastScanned = value;
            stopCamera();
            await verifyPass({ token: value });
          }
        } catch {
          // ignore frame decode error
        }
      }, 450);
    } catch {
      setCameraMsg('Camera permission denied or unavailable.');
      stopCamera();
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="h-4 w-4 text-pearl-700 dark:text-pearl-300" />
                Gate Pass Verification Desk
              </h2>
              <p className="text-xs text-slate-500">
                Scan a gate pass QR or enter pass reference. Identity cards alone cannot authorise departure.
              </p>
            </div>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                Stop camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Camera className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" />
                Camera Scan
              </button>
            )}
          </div>

          {cameraMsg && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
              {cameraMsg}
            </div>
          )}

          {cameraActive && (
            <div className="rounded-xl overflow-hidden border border-slate-300 bg-black aspect-video">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!scanToken.trim()) return;
              await verifyPass({ token: scanToken.trim() });
              setScanToken('');
            }}
            className="space-y-2"
          >
            <label
              htmlFor="gate-scanner-qr-token"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Scan gate pass QR token
            </label>
            <div className="flex gap-2">
              <input
                id="gate-scanner-qr-token"
                type="text"
                value={scanToken}
                onChange={(e) => setScanToken(e.target.value)}
                placeholder="Scan or paste QR token (vsw1gp...)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={busy || !scanToken.trim()}
                className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                Verify QR
              </button>
            </div>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!passNumber.trim()) return;
              await verifyPass({ passNumber: passNumber.trim() });
            }}
            className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800"
          >
            <label
              htmlFor="gate-scanner-pass-ref"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Manual pass reference lookup
            </label>
            <div className="flex gap-2">
              <input
                id="gate-scanner-pass-ref"
                type="text"
                value={passNumber}
                onChange={(e) => setPassNumber(e.target.value)}
                placeholder="e.g. VSW-GP-2026-0001"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono uppercase"
              />
              <button
                type="submit"
                disabled={busy || !passNumber.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Verify pass
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label
                htmlFor="gate-scanner-checkpoint"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Gate or checkpoint
              </label>
              <input
                id="gate-scanner-checkpoint"
                type="text"
                value={checkpoint}
                onChange={(e) => setCheckpoint(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="gate-scanner-remark"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Gate remark (optional)
              </label>
              <input
                id="gate-scanner-remark"
                type="text"
                value={gateNotes}
                onChange={(e) => setGateNotes(e.target.value)}
                placeholder="Pickup verified or notes"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </div>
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
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}
        </div>

        {/* VERIFIED RESULT & EXPLICIT CONFIRMATION CONTROLS */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          {!verifiedResult ? (
            <div className="my-auto text-center py-8 space-y-2">
              <DoorOpen className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-700" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Ready for Verification
              </div>
              <p className="text-xs text-slate-500">
                Scan a Gate Pass QR or look up a pass number. Explicit staff confirmation is required before recording departure or return.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                verifiedResult.valid
                  ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                  : 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {verifiedResult.valid ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {verifiedResult.outcome || verifiedResult.status}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {verifiedResult.message}
                  </div>
                </div>
              </div>

              {verifiedResult.gatePass && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-12 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                      {verifiedResult.gatePass.studentPhotoUrl ? (
                        <img
                          src={verifiedResult.gatePass.studentPhotoUrl}
                          alt={verifiedResult.gatePass.student.firstName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <UserRound className="h-5 w-5 text-slate-400" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {verifiedResult.gatePass.student.firstName}{' '}
                        {verifiedResult.gatePass.student.lastName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {verifiedResult.gatePass.student.regNumber} &bull;{' '}
                        {verifiedResult.gatePass.student.classArm.label}
                      </div>
                    </div>
                  </div>

                  <div>
                    <strong>Pass:</strong>{' '}
                    <span className="font-mono">{verifiedResult.gatePass.passNumber}</span> &bull;{' '}
                    <strong>Reason:</strong> {verifiedResult.gatePass.reason}
                  </div>
                  <div>
                    <strong>Approved by:</strong>{' '}
                    {verifiedResult.gatePass.approvedBy?.name ?? 'Pending'} &bull;{' '}
                    <strong>Parent consent:</strong>{' '}
                    {verifiedResult.gatePass.guardianAuthorized
                      ? 'Yes'
                      : verifiedResult.gatePass.guardianConsentWaived
                        ? 'Emergency admin waiver'
                        : 'No'}
                  </div>
                  {verifiedResult.gatePass.pickupPersonName && (
                    <div>
                      <strong>Designated pickup:</strong>{' '}
                      {verifiedResult.gatePass.pickupPersonName}
                      {verifiedResult.gatePass.pickupPersonPhone
                        ? ` (${verifiedResult.gatePass.pickupPersonPhone})`
                        : ''}
                    </div>
                  )}
                  {verifiedResult.gatePass.expectedReturnAt && (
                    <div>
                      <strong>Expected return:</strong>{' '}
                      {formatDisplayDateTime(verifiedResult.gatePass.expectedReturnAt)}
                    </div>
                  )}

                  {/* Step 1: Request Confirmation OR Step 2: Explicit Confirm */}
                  {pendingConfirm ? (
                    <div className="mt-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-2">
                      <div className="font-bold text-amber-900 dark:text-amber-200">
                        Confirm {pendingConfirm.action === 'CHECK_OUT' ? 'student departure' : 'student return'}?
                      </div>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300">
                        Confirming identity match for{' '}
                        <strong>
                          {pendingConfirm.pass.student.firstName}{' '}
                          {pendingConfirm.pass.student.lastName}
                        </strong>{' '}
                        at checkpoint <strong>{checkpoint || 'Main Gate'}</strong>.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void executeConfirmedMovement(
                              pendingConfirm.action,
                              pendingConfirm.pass.id
                            )
                          }
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold"
                        >
                          {busy ? 'Recording...' : 'Confirm & Record Now'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setPendingConfirm(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 flex flex-wrap gap-2">
                      {verifiedResult.canCheckOut && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setPendingConfirm({
                              action: 'CHECK_OUT',
                              pass: verifiedResult.gatePass!,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold"
                        >
                          <DoorOpen className="h-4 w-4" />
                          Record Student Departure
                        </button>
                      )}
                      {verifiedResult.canCheckIn && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setPendingConfirm({
                              action: 'CHECK_IN',
                              pass: verifiedResult.gatePass!,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-bold"
                        >
                          <DoorClosed className="h-4 w-4" />
                          Record Student Return
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Currently Checked-Out Students */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Students Currently Outside School ({checkedOutPasses.length})
            </div>
            {checkedOutPasses.length === 0 ? (
              <div className="text-xs text-slate-500">No students currently signed out.</div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {checkedOutPasses.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                      p.isOverdue
                        ? 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {p.isOverdue && (
                          <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                        )}
                        <span className="truncate">
                          {p.student.firstName} {p.student.lastName} ({p.passNumber})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Out since {p.departedAt ? formatDisplayDateTime(p.departedAt) : '—'}
                        {p.expectedReturnAt
                          ? ` • Expected ${formatDisplayDateTime(p.expectedReturnAt)}`
                          : ''}
                        {p.overdueLabel ? ` • ${p.overdueLabel}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setVerifiedResult({
                          valid: true,
                          outcome: 'ALREADY_USED',
                          status: p.status,
                          message: 'Verify student identity before marking returned.',
                          canCheckOut: false,
                          canCheckIn: true,
                          gatePass: p,
                        });
                        setPendingConfirm({ action: 'CHECK_IN', pass: p });
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-[11px] font-semibold"
                    >
                      Mark Returned
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
