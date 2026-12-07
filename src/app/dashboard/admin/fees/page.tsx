'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { formatNairaFromKobo, pluralise } from '@/lib/ui-badges';
import { useCurrentUser } from '@/lib/use-current-user';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';

interface InvoiceItem {
  id: string;
  amountDue: number;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    classArm: { id: string; label: string };
  };
  term: { id: string; label: string };
  payments: Array<{
    id: string;
    amountPaid: number;
    method: string;
    reference: string | null;
    recordedAt: string;
  }>;
}

export default function AdminFeesPage() {
  const { userName, schoolName } = useCurrentUser('School Admin');
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [filterClassArmId, setFilterClassArmId] = useState('');
  const [filterTermId, setFilterTermId] = useState('');
  const [students, setStudents] = useState<
    Array<{
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
      classArm: { label: string };
    }>
  >([]);
  const [terms, setTerms] = useState<Array<{ id: string; label: string }>>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string }>>([]);
  const [studentId, setStudentId] = useState('');
  const [termId, setTermId] = useState('');
  const [amountDueNaira, setAmountDueNaira] = useState('250000');
  const [bulkClassArmId, setBulkClassArmId] = useState('ALL');
  const [bulkTermId, setBulkTermId] = useState('');
  const [dayTuitionNaira, setDayTuitionNaira] = useState('220000');
  const [boardingDiffNaira, setBoardingDiffNaira] = useState('230000');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amountPaidNaira, setAmountPaidNaira] = useState('');
  const [method, setMethod] = useState('Bank Transfer');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadFees = useCallback(async () => {
    const res = await fetch('/api/admin/fees');
    if (res.ok) {
      const data = await res.json();
      setInvoices(data.invoices ?? []);
      setStudents(data.students ?? []);
      setTerms(data.terms ?? []);
      setClassArms(data.classArms ?? []);
      if (!studentId && data.students?.[0]?.id) setStudentId(data.students[0].id);
      if (!termId && data.terms?.[0]?.id) setTermId(data.terms[0].id);
      if (!bulkTermId && data.terms?.[0]?.id) setBulkTermId(data.terms[0].id);
      if (!selectedInvoiceId && data.invoices?.[0]?.id)
        setSelectedInvoiceId(data.invoices[0].id);
    }
  }, [bulkTermId, selectedInvoiceId, studentId, termId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadFees();
    });
    return () => {
      active = false;
    };
  }, [loadFees]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !termId || !amountDueNaira) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/fees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_INVOICE',
          studentId,
          termId,
          amountDueKobo: Math.round(Number(amountDueNaira) * 100),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not create fee invoice.');
      } else {
        setNotice('Term fee invoice created.');
        await loadFees();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBulkCreateInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkTermId || !dayTuitionNaira) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/fees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_CREATE_INVOICES',
          classArmId: bulkClassArmId,
          termId: bulkTermId,
          dayAmountDueKobo: Math.round(Number(dayTuitionNaira) * 100),
          boardingDifferentialKobo: Math.round(Number(boardingDiffNaira || 0) * 100),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not generate bulk invoices.');
      } else {
        setNotice(
          `Created ${pluralise(data.createdCount, 'invoice')}; skipped ${pluralise(data.skippedCount, 'existing student')}.`
        );
        await loadFees();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceId || !amountPaidNaira) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/fees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RECORD_PAYMENT',
          invoiceId: selectedInvoiceId,
          amountPaidKobo: Math.round(Number(amountPaidNaira) * 100),
          method,
          reference,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not record payment.');
      } else {
        setAmountPaidNaira('');
        setReference('');
        setNotice('Payment recorded and invoice balance updated.');
        await loadFees();
      }
    } finally {
      setSaving(false);
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (filterClassArmId && inv.student.classArm.id !== filterClassArmId) {
      return false;
    }
    if (filterTermId && inv.term.id !== filterTermId) {
      return false;
    }
    return true;
  });

  const totalDueKobo = filteredInvoices.reduce((s, inv) => s + inv.amountDue, 0);
  const totalPaidKobo = filteredInvoices.reduce(
    (s, inv) => s + inv.payments.reduce((ps, p) => ps + p.amountPaid, 0),
    0
  );
  const totalBalanceKobo = Math.max(totalDueKobo - totalPaidKobo, 0);

  const handleExportFeesCsv = () => {
    const csv = toCsv(
      [
        'Reg No',
        'Student Name',
        'Class Arm',
        'Status',
        'Term',
        'Amount Due (NGN)',
        'Amount Paid (NGN)',
        'Balance (NGN)',
        'Payment Status',
        'References',
      ],
      filteredInvoices.map((inv) => {
        const paid = inv.payments.reduce((s, p) => s + p.amountPaid, 0);
        const bal = Math.max(inv.amountDue - paid, 0);
        const payStatus =
          bal === 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
        const refs = inv.payments
          .map(
            (p) =>
              `${(p.amountPaid / 100).toFixed(2)} ${p.method}${
                p.reference ? ` (${p.reference})` : ''
              }`
          )
          .join(' | ');
        return [
          inv.student.regNumber,
          `${inv.student.firstName} ${inv.student.lastName}`,
          inv.student.classArm.label,
          inv.student.isBoarder ? 'Boarder' : 'Day',
          inv.term.label,
          (inv.amountDue / 100).toFixed(2),
          (paid / 100).toFixed(2),
          (bal / 100).toFixed(2),
          payStatus,
          refs,
        ];
      })
    );
    downloadCsvFile(
      `fee-reconciliation-report-${new Date().toISOString().slice(0, 10)}.csv`,
      csv
    );
  };

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={schoolName}
      title="Fees & Finance"
      subtitle="Term billing and payment reconciliation"
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-medium"
          >
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium"
          >
            {notice}
          </div>
        )}

        <form
          onSubmit={handleBulkCreateInvoices}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Bulk class billing
            </h2>
            <p className="text-xs text-slate-500">
              Bills active day and boarding students for a term.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label
                htmlFor="fee-bulk-arm"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Class arm
              </label>
              <select
                id="fee-bulk-arm"
                value={bulkClassArmId}
                onChange={(e) => setBulkClassArmId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="ALL">All class arms</option>
                {classArms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="fee-bulk-term"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Term
              </label>
              <select
                id="fee-bulk-term"
                value={bulkTermId}
                onChange={(e) => setBulkTermId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="fee-bulk-tuition"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Base tuition (NGN)
              </label>
              <input
                id="fee-bulk-tuition"
                type="number"
                min={1000}
                step="500"
                required
                value={dayTuitionNaira}
                onChange={(e) => setDayTuitionNaira(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="fee-bulk-boarding"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Boarding add-on (NGN)
              </label>
              <input
                id="fee-bulk-boarding"
                type="number"
                min={0}
                step="500"
                required
                value={boardingDiffNaira}
                onChange={(e) => setBoardingDiffNaira(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              Generate invoices
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateInvoice}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Create student invoice
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="fee-single-student"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Student
                </label>
                <select
                  id="fee-single-student"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.classArm.label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="fee-single-term"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Term
                </label>
                <select
                  id="fee-single-term"
                  value={termId}
                  onChange={(e) => setTermId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="fee-single-amount"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Fee amount (NGN)
                </label>
                <input
                  id="fee-single-amount"
                  type="number"
                  min={1000}
                  step="500"
                  required
                  value={amountDueNaira}
                  onChange={(e) => setAmountDueNaira(e.target.value)}
                  placeholder="e.g. 250000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              Create invoice
            </button>
          </form>

          <form
            onSubmit={handleRecordPayment}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Record fee payment
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="fee-pay-invoice"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Invoice
                </label>
                <select
                  id="fee-pay-invoice"
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.student.firstName} {inv.student.lastName} —{' '}
                      {inv.term.label} ({formatNairaFromKobo(inv.amountDue)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="fee-pay-amount"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Payment amount (NGN)
                </label>
                <input
                  id="fee-pay-amount"
                  type="number"
                  min={100}
                  required
                  value={amountPaidNaira}
                  onChange={(e) => setAmountPaidNaira(e.target.value)}
                  placeholder="e.g. 100000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="fee-pay-method"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Payment method
                </label>
                <select
                  id="fee-pay-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="Bank Transfer">Bank transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="POS Receipt">POS</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="fee-pay-ref"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Bank or receipt reference
                </label>
                <input
                  id="fee-pay-ref"
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. GTB/TRX/9871"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
            >
              Record payment
            </button>
          </form>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Fee invoices ({filteredInvoices.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Billed: <strong>{formatNairaFromKobo(totalDueKobo)}</strong> &bull;
                Collected:{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {formatNairaFromKobo(totalPaidKobo)}
                </strong>{' '}
                &bull; Outstanding:{' '}
                <strong className="text-red-700 dark:text-red-400">
                  {formatNairaFromKobo(totalBalanceKobo)}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterClassArmId}
                onChange={(e) => setFilterClassArmId(e.target.value)}
                aria-label="Filter invoices by class arm"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">All class arms</option>
                {classArms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={filterTermId}
                onChange={(e) => setFilterTermId(e.target.value)}
                aria-label="Filter invoices by term"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value="">All terms</option>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportFeesCsv}
                disabled={filteredInvoices.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Student</th>
                  <th className="px-5 py-3 font-semibold">Term</th>
                  <th className="px-5 py-3 font-semibold">Amount due</th>
                  <th className="px-5 py-3 font-semibold">Paid</th>
                  <th className="px-5 py-3 font-semibold">Balance</th>
                  <th className="px-5 py-3 font-semibold">Receipts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-xs text-slate-500">
                      No fee invoices match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const paid = inv.payments.reduce(
                      (s, p) => s + p.amountPaid,
                      0
                    );
                    const balance = Math.max(inv.amountDue - paid, 0);
                    return (
                      <tr key={inv.id}>
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                          {inv.student.firstName} {inv.student.lastName}
                          <span className="block text-xs text-slate-500">
                            {inv.student.classArm.label} &bull;{' '}
                            {inv.student.isBoarder ? 'Boarder' : 'Day'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {inv.term.label}
                        </td>
                        <td className="px-5 py-3 font-medium tabular-nums">
                          {formatNairaFromKobo(inv.amountDue)}
                        </td>
                        <td className="px-5 py-3 text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                          {formatNairaFromKobo(paid)}
                        </td>
                        <td className="px-5 py-3 tabular-nums">
                          <span
                            className={`font-bold ${
                              balance > 0
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatNairaFromKobo(balance)}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500 space-y-1">
                          {inv.payments.map((p) => (
                            <div key={p.id}>
                              {formatNairaFromKobo(p.amountPaid)} ({p.method}
                              {p.reference ? ` • ${p.reference}` : ''})
                            </div>
                          ))}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
