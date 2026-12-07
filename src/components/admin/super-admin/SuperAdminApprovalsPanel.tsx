'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  HeartPulse,
  Home,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';
import type { SuperAdminOverviewPayload } from './types';

export function SuperAdminApprovalsPanel({
  pending,
  onActionCompleted,
}: {
  pending: SuperAdminOverviewPayload['pendingApprovals'];
  onActionCompleted: () => Promise<void> | void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (
    key: string,
    url: string,
    method: 'POST' | 'PATCH',
    body: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyKey(key);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not complete approval action.');
      } else {
        setNotice(successMsg);
        await onActionCompleted();
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {pending.totalCount === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" aria-hidden="true" />
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            All approval queues clear
          </div>
          <p className="text-xs text-slate-500 mt-1">
            No items awaiting review.
          </p>
        </div>
      )}

      {/* 1. Pending Parent Registration Requests */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Parent registration requests ({pending.parentRegistrations.length})
            </h3>
          </div>
          <Link
            href="/dashboard/admin/students"
            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Open approvals queue
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {pending.parentRegistrations.length === 0 ? (
          <p className="text-xs text-slate-500">No pending parent registration requests.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {pending.parentRegistrations.map((req) => (
              <div
                key={req.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {req.guardianName} ({req.relationship}) &bull; {req.guardianEmail}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Submitted child: <strong>{req.submittedStudentName}</strong> (Reg No:{' '}
                    <code>{req.submittedRegNumber}</code>) &bull;{' '}
                    {formatDisplayDate(req.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey === `reg-${req.id}`}
                    onClick={() =>
                      runAction(
                        `reg-${req.id}`,
                        '/api/admin/parent-registrations',
                        'PATCH',
                        { requestId: req.id, action: 'APPROVE' },
                        `Approved parent registration for ${req.guardianName}.`
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `reg-${req.id}`}
                    onClick={() =>
                      runAction(
                        `reg-${req.id}`,
                        '/api/admin/parent-registrations',
                        'PATCH',
                        {
                          requestId: req.id,
                          action: 'REJECT',
                          rejectionReason: 'Rejected during Super Admin review',
                        },
                        `Rejected parent registration for ${req.guardianName}.`
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Submitted Exam Question Banks */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Question banks awaiting approval ({pending.questionBanks.length})
            </h3>
          </div>
          <Link
            href="/dashboard/admin/exam-questions"
            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Open moderation
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {pending.questionBanks.length === 0 ? (
          <p className="text-xs text-slate-500">No exam banks pending review.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {pending.questionBanks.map((bank) => (
              <div
                key={bank.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {bank.title} ({bank.totalMarks} marks)
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {bank.classArmSubject.classArm.label} &bull;{' '}
                    {bank.classArmSubject.subject.name} &bull; {bank.term.label} (
                    {bank.term.session.label}) &bull; Submitted by {bank.createdBy.name}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey === `bank-${bank.id}`}
                    onClick={() =>
                      runAction(
                        `bank-${bank.id}`,
                        `/api/exam-questions/banks/${bank.id}`,
                        'PATCH',
                        { status: 'APPROVED' },
                        `Approved exam bank "${bank.title}".`
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                  >
                    Approve Bank
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `bank-${bank.id}`}
                    onClick={() =>
                      runAction(
                        `bank-${bank.id}`,
                        `/api/exam-questions/banks/${bank.id}`,
                        'PATCH',
                        { status: 'REVISION_REQUESTED' },
                        `Requested revision on "${bank.title}".`
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold disabled:opacity-50"
                  >
                    Request Revision
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Unpublished Report Card Results */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Unpublished Assessment Results by Class &amp; Term (
              {pending.unpublishedResultsByGroup.length} batch
              {pending.unpublishedResultsByGroup.length === 1 ? '' : 'es'})
            </h3>
          </div>
          <Link
            href="/dashboard/admin/academics"
            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Academics and publishing
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {pending.unpublishedResultsByGroup.length === 0 ? (
          <p className="text-xs text-slate-500">All recorded subject scores are published.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pending.unpublishedResultsByGroup.map((grp) => (
              <div
                key={`${grp.termId}-${grp.classArmId}`}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {grp.classArmLabel} &bull; {grp.termLabel} ({grp.sessionLabel})
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {pluralise(grp.count, 'draft result')} awaiting publishing
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey === `res-${grp.termId}-${grp.classArmId}`}
                  onClick={() =>
                    runAction(
                      `res-${grp.termId}-${grp.classArmId}`,
                      '/api/admin/results',
                      'POST',
                      { termId: grp.termId, classArmId: grp.classArmId },
                      `Published ${pluralise(grp.count, 'result')} for ${grp.classArmLabel}.`
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  Publish results
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4 & 5. Pending Medical & Conduct Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Medical reports awaiting publishing ({pending.medicalReports.length})
              </h3>
            </div>
            <Link
              href="/dashboard/admin/medical"
              className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
            >
              Medical reports
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {pending.medicalReports.length === 0 ? (
            <p className="text-xs text-slate-500">No pending medical reports.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pending.medicalReports.map((rep) => (
                <div
                  key={rep.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {rep.title} ({rep.student.firstName} {rep.student.lastName})
                    </div>
                    <div className="text-slate-500">
                      {rep.student.classArm.label} &bull; {getStatusLabel(rep.occurrenceType)} &bull; By{' '}
                      {rep.submittedBy.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === `med-${rep.id}`}
                    onClick={() =>
                      runAction(
                        `med-${rep.id}`,
                        `/api/medical-reports/${rep.id}`,
                        'PATCH',
                        { action: 'APPROVE_PUBLISH' },
                        `Approved and published medical report "${rep.title}".`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    Approve and publish
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Draft conduct reports ({pending.conductReports.length})
              </h3>
            </div>
            <Link
              href="/dashboard/admin/conduct"
              className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
            >
              Conduct reports
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {pending.conductReports.length === 0 ? (
            <p className="text-xs text-slate-500">No draft conduct reports awaiting review.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {pending.conductReports.map((rep) => (
                <div
                  key={rep.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {rep.student.firstName} {rep.student.lastName} &bull;{' '}
                      {rep.reportingPeriod}
                    </div>
                    <div className="text-slate-500">
                      {rep.student.classArm.label} &bull; {getStatusLabel(rep.generalConduct)} &bull; By{' '}
                      {rep.author.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === `cond-${rep.id}`}
                    onClick={() =>
                      runAction(
                        `cond-${rep.id}`,
                        `/api/conduct-reports/${rep.id}`,
                        'PATCH',
                        { action: 'PUBLISH' },
                        `Published conduct report for ${rep.student.firstName} ${rep.student.lastName}.`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    Publish report
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 6. Overdue Boarding Exeats */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Home className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Overdue boarding exeats ({pending.overdueExeats.length})
            </h3>
          </div>
          <Link
            href="/dashboard/admin/boarding"
            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Boarding and exeats
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        {pending.overdueExeats.length === 0 ? (
          <p className="text-xs text-slate-500">No overdue boarding exeats.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {pending.overdueExeats.map((ex) => (
              <div
                key={ex.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {ex.student.firstName} {ex.student.lastName} ({ex.student.regNumber})
                  </div>
                  <div className="text-slate-500">
                    {ex.student.hostelAssignment?.house.name ?? 'Boarding house'} &bull; Expected return:{' '}
                    {formatDisplayDateTime(ex.expectedReturnAt)} &bull; Approved by{' '}
                    {ex.approvingStaff.name}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey === `exeat-${ex.id}`}
                  onClick={() =>
                    runAction(
                      `exeat-${ex.id}`,
                      `/api/boarding/exeats/${ex.id}/return`,
                      'POST',
                      {},
                      `Marked ${ex.student.firstName} ${ex.student.lastName} returned from exeat.`
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold disabled:opacity-50"
                >
                  Mark returned
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
