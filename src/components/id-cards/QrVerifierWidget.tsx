'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { formatDisplayDate, formatDisplayTime, getStatusLabel } from '@/lib/ui-badges';

interface VerificationResult {
  valid: boolean;
  status: string;
  message: string;
  checkedAt: string;
  card?: {
    id: string;
    cardNumber: string;
    holderType: string;
    issuedAt: string;
    expiresAt: string;
    photoUrl: string | null;
    verificationCount: number;
    holder: {
      name: string;
      identifier: string;
      groupLabel: string;
      accountStatus: string;
    } | null;
  };
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function QrVerifierWidget() {
  const [scanInput, setScanInput] = useState('');
  const [cardNumberInput, setCardNumberInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latest, setLatest] = useState<VerificationResult | null>(null);
  const [history, setHistory] = useState<VerificationResult[]>([]);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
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

  const runVerification = async (payload: { token?: string; cardNumber?: string }) => {
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch('/api/id-cards/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not verify ID card.');
        setVerifying(false);
        return;
      }

      const result: VerificationResult = {
        valid: Boolean(data.valid),
        status: data.status || 'UNKNOWN',
        message: data.message || '',
        checkedAt: formatDisplayTime(new Date()),
        card: data.card,
      };
      setLatest(result);
      setHistory((prev) => [result, ...prev.slice(0, 9)]);
    } catch {
      setError('Network error while verifying ID card.');
    } finally {
      setVerifying(false);
    }
  };

  const handleQrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    await runVerification({ token: scanInput.trim() });
    setScanInput('');
  };

  const handleCardNumberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardNumberInput.trim()) return;
    await runVerification({ cardNumber: cardNumberInput.trim() });
  };

  const startCameraScanner = async () => {
    setCameraNotice(null);
    const detectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    if (!navigator.mediaDevices?.getUserMedia || !detectorCtor) {
      setCameraNotice(
        'Live browser QR camera scanning is unavailable on this browser. Use a handheld scanner or card number lookup.'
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
            await runVerification({ token: value });
          }
        } catch {
          // Ignore transient frame decode error
        }
      }, 450);
    } catch {
      setCameraNotice('Camera permission denied or unavailable.');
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
                QR Scanner &amp; Verification
              </h2>
              <p className="text-xs text-slate-500">
                Scan a QR card or enter the card number.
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
                onClick={() => void startCameraScanner()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Camera className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" />
                Camera Scan
              </button>
            )}
          </div>

          {cameraNotice && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
              {cameraNotice}
            </div>
          )}

          {cameraActive && (
            <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-black aspect-video">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>
          )}

          <form onSubmit={handleQrSubmit} className="space-y-2">
            <label
              htmlFor="qr-verify-token-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              QR token input (scanner or paste)
            </label>
            <div className="flex gap-2">
              <input
                id="qr-verify-token-input"
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan or paste QR token (e.g. vsw1id...)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={verifying || !scanInput.trim()}
                className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {verifying ? 'Checking...' : 'Verify QR'}
              </button>
            </div>
          </form>

          <form onSubmit={handleCardNumberSubmit} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label
              htmlFor="qr-verify-card-number-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Manual card number lookup
            </label>
            <div className="flex gap-2">
              <input
                id="qr-verify-card-number-input"
                type="text"
                value={cardNumberInput}
                onChange={(e) => setCardNumberInput(e.target.value)}
                placeholder="e.g. VSW-STU-2026-0001"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono uppercase"
              />
              <button
                type="submit"
                disabled={verifying || !cardNumberInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Lookup
              </button>
            </div>
          </form>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        {/* VERIFICATION OUTCOME */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          {!latest ? (
            <div className="my-auto text-center py-8 space-y-2">
              <QrCode className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-700" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Ready to Verify School IDs
              </div>
              <p className="text-xs text-slate-500">
                Scan results and holder details appear here.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-xl border p-4 space-y-4 ${
                latest.valid
                  ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                  : 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {latest.valid ? (
                    <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {latest.valid ? 'Valid ID card' : `Rejected (${getStatusLabel(latest.status)})`}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {latest.message}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500">{latest.checkedAt}</span>
              </div>

              {latest.card?.holder && (
                <div className="flex items-center gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="h-16 w-14 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                    {latest.card.photoUrl ? (
                      <img
                        src={latest.card.photoUrl}
                        alt={latest.card.holder.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-bold text-pearl-800 dark:text-pearl-300">
                        {latest.card.holder.name
                          .split(' ')
                          .slice(0, 2)
                          .map((w) => w[0]?.toUpperCase())
                          .join('')}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5 text-xs">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {latest.card.holder.name}
                    </div>
                    <div className="font-mono text-pearl-800 dark:text-pearl-300">
                      {latest.card.cardNumber} &bull; {latest.card.holder.identifier}
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">
                      {latest.card.holderType === 'STUDENT' ? 'Student' : 'Staff'} &bull; {latest.card.holder.groupLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Valid until {formatDisplayDate(latest.card.expiresAt)} &bull;
                      Scans: {latest.card.verificationCount}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {history.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="text-xs font-bold text-slate-500">
                Recent checks
              </div>
              <div className="space-y-1 max-h-36 overflow-y-auto text-xs">
                {history.map((h, idx) => (
                  <div
                    key={`${h.checkedAt}-${idx}`}
                    className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800/60 last:border-0"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {h.card?.holder?.name ?? 'Unknown'} ({h.card?.cardNumber ?? 'N/A'})
                    </span>
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        h.valid ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {getStatusLabel(h.status)} &bull; {h.checkedAt}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
