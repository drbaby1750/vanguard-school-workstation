'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, UserCheck, XCircle } from 'lucide-react';
import { formatDisplayDate, getStatusLabel, pluralise } from '@/lib/ui-badges';

interface StudentOption {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  classArm: { label: string };
}

interface RegistrationRequestRow {
  id: string;
  studentId: string | null;
  submittedRegNumber: string;
  submittedStudentName: string;
  guardianName: string;
  guardianEmail: string;
  guardianPhone: string;
  relationship: string;
  status: string;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  student?: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { label: string };
  } | null;
  reviewedBy?: { name: string } | null;
}

export function ParentRegistrationQueue({
  students,
  onApproved,
}: {
  students: StudentOption[];
  onApproved?: () => void;
}) {
  const [requests, setRequests] = useState<RegistrationRequestRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [filter, setFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [selectedStudents, setSelectedStudents] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purgingExpired, setPurgingExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    const query = filter === 'PENDING' ? '?status=PENDING' : '';
    const res = await fetch(`/api/admin/parent-registrations${query}`);
    if (res.ok) {
      const data = await res.json();
      setRequests(data.requests ?? []);
      setPendingCount(data.pendingCount ?? 0);
    }
  }, [filter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadRequests();
    });
    return () => {
      active = false;
    };
  }, [loadRequests]);

  const handleAction = async (
    req: RegistrationRequestRow,
    action: 'APPROVE' | 'REJECT'
  ) => {
    setBusyId(req.id);
    setError(null);
    setNotice(null);
    try {
      const targetStudentId = selectedStudents[req.id] || req.studentId || '';
      const res = await fetch('/api/admin/parent-registrations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: req.id,
          action,
          ...(action === 'APPROVE' && targetStudentId
            ? { studentId: targetStudentId }
            : {}),
          ...(action === 'REJECT' && rejectReasons[req.id]?.trim()
            ? { rejectionReason: rejectReasons[req.id].trim() }
            : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Could not ${action.toLowerCase()} request.`);
      } else {
        setNotice(
          action === 'APPROVE'
            ? `Approved ${req.guardianName} (${req.guardianEmail}) and linked to ${data?.student?.firstName ?? ''} ${data?.student?.lastName ?? ''}.`
            : `Declined registration request from ${req.guardianName}.`
        );
        await loadRequests();
        if (action === 'APPROVE' && onApproved) {
          onApproved();
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePurgeRejected = async (requestId?: string) => {
    setError(null);
    setNotice(null);
    if (requestId) setBusyId(requestId);
    else setPurgingExpired(true);

    try {
      const res = await fetch('/api/admin/parent-registrations', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          requestId
            ? { mode: 'SINGLE', requestId }
            : { mode: 'PURGE_EXPIRED_REJECTED' }
        ),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to clear rejected applicant details.');
      } else {
        setNotice(
          data.purgedCount > 0
            ? `Cleared applicant details from ${pluralise(data.purgedCount, 'rejected request')}.`
            : 'No rejected requests older than 30 days needed clearing.'
        );
        await loadRequests();
      }
    } finally {
      setBusyId(null);
      setPurgingExpired(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            Parent registration requests
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {pendingCount} pending
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify parent identity before linking a student.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={filter === 'PENDING'}
            onClick={() => setFilter('PENDING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              filter === 'PENDING'
                ? 'bg-pearl-800 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'ALL'}
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              filter === 'ALL'
                ? 'bg-pearl-800 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            All requests
          </button>
          <button
            type="button"
            disabled={purgingExpired}
            onClick={() => handlePurgeRejected()}
            className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold disabled:opacity-50"
          >
            {purgingExpired ? 'Clearing...' : 'Clear old rejections'}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-3">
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

        {requests.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
            {filter === 'PENDING'
              ? 'No pending parent requests.'
              : 'No parent requests yet.'}
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const chosenStudentId =
                selectedStudents[req.id] ?? req.studentId ?? '';
              return (
                <div
                  key={req.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{req.guardianName}</span>
                        <span className="text-xs font-normal text-slate-500">
                          ({req.relationship})
                        </span>
                        {req.relationship.trim().toLowerCase() === 'sponsor' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                            Sponsor &bull; Clinic restricted
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {req.guardianEmail} &bull; {req.guardianPhone}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Submitted child:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {req.submittedStudentName}
                        </strong>{' '}
                        (Reg No:{' '}
                        <code className="font-mono font-semibold">
                          {req.submittedRegNumber}
                        </code>
                        )
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          req.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                            : req.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                        }`}
                      >
                        {req.status === 'PENDING' && <Clock className="h-3 w-3" aria-hidden="true" />}
                        {req.status === 'APPROVED' && (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        )}
                        {req.status === 'REJECTED' && <XCircle className="h-3 w-3" aria-hidden="true" />}
                        {getStatusLabel(req.status)}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatDisplayDate(req.createdAt)}
                      </span>
                    </div>
                  </div>

                  {req.status === 'PENDING' ? (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center gap-2.5">
                      <div className="flex-1">
                        <label
                          htmlFor={`reg-student-${req.id}`}
                          className="block text-[11px] font-semibold text-slate-500 mb-1"
                        >
                          {req.student
                            ? `Matched student (${req.student.regNumber})`
                            : 'Select student to link'}
                        </label>
                        <select
                          id={`reg-student-${req.id}`}
                          value={chosenStudentId}
                          onChange={(e) =>
                            setSelectedStudents((prev) => ({
                              ...prev,
                              [req.id]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        >
                          <option value="">Select enrolled student...</option>
                          {students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.regNumber} — {s.firstName} {s.lastName} (
                              {s.classArm.label})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1">
                        <label
                          htmlFor={`reg-reason-${req.id}`}
                          className="block text-[11px] font-semibold text-slate-500 mb-1"
                        >
                          Rejection reason (optional)
                        </label>
                        <input
                          id={`reg-reason-${req.id}`}
                          type="text"
                          placeholder="e.g. Unable to verify parent relationship"
                          value={rejectReasons[req.id] ?? ''}
                          onChange={(e) =>
                            setRejectReasons((prev) => ({
                              ...prev,
                              [req.id]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>

                      <div className="flex items-end gap-2 md:pt-4">
                        <button
                          type="button"
                          disabled={busyId === req.id || !chosenStudentId}
                          onClick={() => handleAction(req, 'APPROVE')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold"
                        >
                          Approve &amp; link
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleAction(req, 'REJECT')}
                          className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <div>
                        {req.student && (
                          <span>
                            Linked student: {req.student.firstName}{' '}
                            {req.student.lastName} ({req.student.regNumber}) &bull;{' '}
                          </span>
                        )}
                        {req.reviewedBy && (
                          <span>Reviewed by {req.reviewedBy.name}</span>
                        )}
                        {req.rejectionReason && (
                          <span> &bull; Reason: {req.rejectionReason}</span>
                        )}
                      </div>
                      {req.status === 'REJECTED' && req.guardianName !== '[Purged Applicant]' && (
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handlePurgeRejected(req.id)}
                          className="px-2.5 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold disabled:opacity-50"
                        >
                          Clear personal data
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
