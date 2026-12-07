'use client';

import React from 'react';
import { Printer, ShieldCheck, X } from 'lucide-react';
import type { ReportCardSnapshot } from '@/lib/grading';
import { formatDisplayDate } from '@/lib/ui-badges';
import {
  AuthorityStampMark,
  parseStampSnapshotJson,
} from '@/components/authority-stamps/AuthorityStampMark';

interface ReportCardModalProps {
  open: boolean;
  onClose: () => void;
  schoolName?: string;
  studentName: string;
  regNumber: string;
  classArmLabel: string;
  termLabel: string;
  sessionLabel?: string;
  snapshots: ReportCardSnapshot[];
}

export function ReportCardModal({
  open,
  onClose,
  schoolName = 'Pearlville Secondary School',
  studentName,
  regNumber,
  classArmLabel,
  termLabel,
  sessionLabel = '2025/2026 Academic Session',
  snapshots,
}: ReportCardModalProps) {
  if (!open) return null;

  const averageScore =
    snapshots.length > 0
      ? (
          snapshots.reduce((sum, s) => sum + (s.totalScore || 0), 0) /
          snapshots.length
        ).toFixed(1)
      : '0.0';

  const attendance = snapshots[0]?.attendanceSummary;
  const authorityMeta =
    snapshots.find((s) => Boolean(s.authorityStamp))?.authorityStamp ?? null;
  const frozenStamp = parseStampSnapshotJson(authorityMeta?.stampSnapshot);
  const displaySchoolName = authorityMeta?.officialSchoolName || schoolName;
  const qrDataUrl = authorityMeta?.qrSvg
    ? `data:image/svg+xml;utf8,${encodeURIComponent(authorityMeta.qrSvg)}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Student report card"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full shadow-xl overflow-hidden my-8">
        <div className="no-print px-6 py-4 bg-pearl-900 text-white flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-pearl-200 font-semibold">
              Official report card
            </div>
            <h3 className="text-base font-bold">{studentName}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print report card
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report card"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/api/school/logo"
                alt={`${displaySchoolName} crest`}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="h-12 w-12 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold text-pearl-900 dark:text-white">
                  {displaySchoolName}
                </h2>
                <p className="text-xs text-slate-500">
                  Official termly academic transcript &bull; {sessionLabel}
                </p>
              </div>
            </div>
            <div className="text-right text-xs space-y-0.5">
              <div>
                <span className="text-slate-500">Student:</span>{' '}
                <strong className="text-slate-900 dark:text-white">
                  {studentName}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Reg No:</span>{' '}
                <span className="font-mono">{regNumber}</span>
              </div>
              <div>
                <span className="text-slate-500">Class arm:</span>{' '}
                <strong>{classArmLabel}</strong> &bull; <span>{termLabel}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Subjects published</div>
              <div className="mt-1 text-base font-bold text-slate-900 dark:text-white tabular-nums">
                {snapshots.length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Term average</div>
              <div className="mt-1 text-base font-bold text-pearl-800 dark:text-pearl-300 tabular-nums">
                {averageScore}%
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Days present</div>
              <div className="mt-1 text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {attendance ? attendance.present : '—'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Days absent / late</div>
              <div className="mt-1 text-base font-bold text-slate-900 dark:text-white tabular-nums">
                {attendance ? `${attendance.absent} / ${attendance.late}` : '—'}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Subject</th>
                  <th className="px-4 py-2.5 font-semibold">CA</th>
                  <th className="px-4 py-2.5 font-semibold">Exam</th>
                  <th className="px-4 py-2.5 font-semibold">Total</th>
                  <th className="px-4 py-2.5 font-semibold">Grade</th>
                  <th className="px-4 py-2.5 font-semibold">Teacher comment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshots.map((snap, idx) => (
                  <tr key={`${snap.subjectName}-${idx}`}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {snap.subjectName}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{snap.continuousAssessment}</td>
                    <td className="px-4 py-2.5 tabular-nums">{snap.examScore}</td>
                    <td className="px-4 py-2.5 font-bold tabular-nums">{snap.totalScore}%</td>
                    <td className="px-4 py-2.5 font-bold text-pearl-800 dark:text-pearl-300">
                      {snap.grade}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {snap.teacherComment || snap.remark || 'Satisfactory'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {authorityMeta && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="space-y-1.5 text-xs">
                {authorityMeta.signatoryId && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/authority-stamps/signatories/${authorityMeta.signatoryId}/signature`}
                    alt="Signatory signature"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-10 object-contain"
                  />
                )}
                <div className="border-t border-slate-300 dark:border-slate-700 pt-1">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {authorityMeta.signatoryName || 'Authorised signatory'}
                  </div>
                  <div className="text-slate-500">
                    {authorityMeta.signatoryTitle || 'Academic authority'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Approved: {formatDisplayDate(authorityMeta.approvedAt)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center">
                {frozenStamp && (
                  <AuthorityStampMark
                    snapshot={frozenStamp}
                    maxWidthPx={142}
                    maxHeightPx={115}
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 text-right text-[11px] text-slate-500">
                {qrDataUrl && (
                  <div className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrDataUrl} alt="Report card verification QR" className="h-16 w-16" />
                  </div>
                )}
                <div>
                  <div className="inline-flex items-center gap-1 font-bold text-pearl-900 dark:text-pearl-300">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Official snapshot
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {authorityMeta.documentRef} (v{authorityMeta.versionNumber})
                  </div>
                  {authorityMeta.verificationCode && (
                    <div className="font-mono">{authorityMeta.verificationCode}</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
