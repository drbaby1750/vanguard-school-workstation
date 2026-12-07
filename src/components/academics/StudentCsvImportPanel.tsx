'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';
import { pluralise } from '@/lib/ui-badges';

interface DryRunResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  previewRows: Array<{
    rowNumber: number;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: string;
    isBoarder: boolean;
    guardianName: string;
    guardianEmail: string;
  }>;
  errors: Array<{ rowNumber: number; regNumber: string; reason: string }>;
}

interface CommitResult {
  importedCount: number;
  skippedCount: number;
  errors: Array<{ rowNumber: number; regNumber: string; reason: string }>;
  createdCredentials: Array<{
    regNumber: string;
    studentName: string;
    classArm: string;
    guardianName: string;
    guardianEmail: string;
    temporaryPassword: string;
  }>;
}

export function StudentCsvImportPanel({
  sampleClassArm,
  onImported,
}: {
  sampleClassArm?: string;
  onImported: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<DryRunResult | null>(null);
  const [commitResult, setCommitResult] = useState<CommitResult | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setDryRunResult(null);
      setCommitResult(null);
      setError(null);
    };
    reader.readAsText(file);
  };

  const downloadTemplate = () => {
    const arm = sampleClassArm || 'JSS1A';
    const sample = toCsv(
      [
        'firstName',
        'lastName',
        'regNumber',
        'classArm',
        'dateOfBirth',
        'isBoarder',
        'guardianName',
        'guardianEmail',
        'guardianPhone',
        'medicalNotes',
      ],
      [
        [
          'Chidi',
          'Nwachukwu',
          'VSW/2026/101',
          arm,
          '2012-05-14',
          'true',
          'Mrs. Ngozi Nwachukwu',
          'ngozi.nwachukwu@gmail.com',
          '+234 803 555 0101',
          'No known allergies',
        ],
        [
          'Amina',
          'Bello',
          'VSW/2026/102',
          arm,
          '2012-09-22',
          'false',
          'Alhaji Musa Bello',
          'musa.bello@gmail.com',
          '+234 809 555 0102',
          '',
        ],
      ]
    );
    downloadCsvFile('student-import-template.csv', sample);
  };

  const runImport = async (dryRun: boolean) => {
    if (!csvText.trim()) {
      setError('Upload a .csv file or paste CSV rows first.');
      return;
    }
    setBusy(true);
    setError(null);
    if (dryRun) setCommitResult(null);
    try {
      const res = await fetch('/api/admin/students/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText, dryRun }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not process CSV import.');
        if (data?.errors) {
          setDryRunResult({
            totalRows: data.totalRows ?? 0,
            validCount: 0,
            errorCount: data.errors.length,
            previewRows: [],
            errors: data.errors,
          });
        }
        return;
      }

      if (dryRun) {
        setDryRunResult(data);
      } else {
        setCommitResult(data);
        setDryRunResult(null);
        setCsvText('');
        await onImported();
      }
    } catch {
      setError('Network error while uploading CSV.');
    } finally {
      setBusy(false);
    }
  };

  const downloadCredentials = () => {
    if (!commitResult?.createdCredentials.length) return;
    const csv = toCsv(
      [
        'Reg No',
        'Student Name',
        'Class Arm',
        'Parent Name',
        'Parent Email',
        'Temporary Password',
      ],
      commitResult.createdCredentials.map((c) => [
        c.regNumber,
        c.studentName,
        c.classArm,
        c.guardianName,
        c.guardianEmail,
        c.temporaryPassword,
      ])
    );
    downloadCsvFile('new-parent-passwords.csv', csv);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              Bulk student CSV import
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Import up to 500 students with parent details.
            </div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="student-csv-file"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold cursor-pointer hover:border-pearl-500"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Choose CSV file
              <input
                id="student-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={downloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-pearl-300 dark:border-pearl-700 text-pearl-800 dark:text-pearl-200 text-xs font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/40"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download template CSV
            </button>
          </div>

          <div>
            <label
              htmlFor="student-csv-text"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              CSV data
            </label>
            <textarea
              id="student-csv-text"
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setDryRunResult(null);
              }}
              placeholder="firstName,lastName,regNumber,classArm,dateOfBirth,isBoarder,guardianName,guardianEmail,guardianPhone,medicalNotes"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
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

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || !csvText.trim()}
              onClick={() => runImport(true)}
              className="px-4 py-2 rounded-lg border border-pearl-700 text-pearl-800 dark:text-pearl-200 hover:bg-pearl-50 dark:hover:bg-pearl-950/40 disabled:opacity-50 text-xs font-semibold"
            >
              {busy ? 'Validating...' : 'Validate CSV'}
            </button>
            <button
              type="button"
              disabled={busy || !dryRunResult || dryRunResult.validCount === 0}
              onClick={() => runImport(false)}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
            >
              {busy
                ? 'Importing...'
                : `Import ${pluralise(dryRunResult?.validCount ?? 0, 'student')}`}
            </button>
          </div>

          {dryRunResult && (
            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-800/30 text-xs">
              <div className="flex flex-wrap gap-4 font-semibold">
                <span>Total rows: {dryRunResult.totalRows}</span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Valid: {dryRunResult.validCount}
                </span>
                <span className="text-red-700 dark:text-red-400">
                  Errors: {dryRunResult.errorCount}
                </span>
              </div>

              {dryRunResult.errors.length > 0 && (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  <div className="font-semibold text-red-700 dark:text-red-400">
                    Rows with errors will be skipped:
                  </div>
                  {dryRunResult.errors.map((err, i) => (
                    <div
                      key={`${err.rowNumber}-${i}`}
                      className="text-red-700 dark:text-red-300 font-mono"
                    >
                      Row {err.rowNumber} ({err.regNumber}): {err.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {commitResult && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Imported {pluralise(commitResult.importedCount, 'student')}
                  {commitResult.skippedCount > 0
                    ? ` (${commitResult.skippedCount} skipped)`
                    : ''}
                  .
                </div>
                {commitResult.createdCredentials.length > 0 && (
                  <button
                    type="button"
                    onClick={downloadCredentials}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download {pluralise(commitResult.createdCredentials.length, 'parent password')}
                  </button>
                )}
              </div>

              {commitResult.createdCredentials.length > 0 && (
                <div className="max-h-44 overflow-y-auto divide-y divide-emerald-200 dark:divide-emerald-800 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800">
                  {commitResult.createdCredentials.map((c) => (
                    <div
                      key={c.regNumber}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{c.studentName}</strong> ({c.regNumber}) &bull;{' '}
                        {c.guardianEmail}
                      </span>
                      <code className="font-mono font-bold text-emerald-800 dark:text-emerald-300 select-all">
                        {c.temporaryPassword}
                      </code>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
