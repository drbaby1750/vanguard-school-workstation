'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { pluralise } from '@/lib/ui-badges';

export function StudentDossierEditor({
  studentId,
  initialFirstName,
  initialLastName,
  initialRegNumber,
  initialDateOfBirth = '',
  initialStatus,
  initialClassArmId,
  initialIsBoarder,
  initialMedicalNotes,
  classArms,
}: {
  studentId: string;
  initialFirstName: string;
  initialLastName: string;
  initialRegNumber: string;
  initialDateOfBirth?: string;
  initialStatus: string;
  initialClassArmId: string;
  initialIsBoarder: boolean;
  initialMedicalNotes: string | null;
  classArms: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [regNumber, setRegNumber] = useState(initialRegNumber);
  const [dateOfBirth, setDateOfBirth] = useState(initialDateOfBirth);
  const [status, setStatus] = useState(initialStatus || 'ACTIVE');
  const [classArmId, setClassArmId] = useState(initialClassArmId);
  const [isBoarder, setIsBoarder] = useState(initialIsBoarder);
  const [medicalNotes, setMedicalNotes] = useState(initialMedicalNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          regNumber,
          dateOfBirth: dateOfBirth || null,
          status,
          classArmId,
          isBoarder,
          medicalNotes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setSavedMsg('Student record updated.');
        router.refresh();
      } else {
        setErrorMsg(data?.error || 'Unable to update student record.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveAndPurgeClinic = async () => {
    setArchiving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/students/${studentId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ARCHIVE_PURGE' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Unable to withdraw student and remove clinic files.');
      } else {
        setStatus('WITHDRAWN');
        setIsBoarder(false);
        setMedicalNotes('');
        setArchiveModalOpen(false);
        setSavedMsg(
          `Student marked withdrawn and ${pluralise(data?.purgedMediaCount ?? 0, 'clinic file')} removed.`
        );
        router.refresh();
      }
    } finally {
      setArchiving(false);
    }
  };

  return (
    <>
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Student profile &amp; class transfer
            </h2>
            <p className="text-xs text-slate-500">
              Class arm transfers preserve all historical records.
            </p>
          </div>
          {savedMsg && (
            <span
              role="status"
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
            >
              {savedMsg}
            </span>
          )}
          {errorMsg && (
            <span
              role="alert"
              className="text-xs font-semibold text-red-700 dark:text-red-400"
            >
              {errorMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div>
            <label
              htmlFor="dossier-first-name"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              First name
            </label>
            <input
              id="dossier-first-name"
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="dossier-last-name"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Last name
            </label>
            <input
              id="dossier-last-name"
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="dossier-reg-no"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Registration number
            </label>
            <input
              id="dossier-reg-no"
              type="text"
              required
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            />
          </div>

          <div>
            <label
              htmlFor="dossier-status"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Status
            </label>
            <select
              id="dossier-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="WITHDRAWN">Withdrawn</option>
              <option value="GRADUATED">Graduated</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div>
            <label
              htmlFor="dossier-dob"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Date of birth
            </label>
            <input
              id="dossier-dob"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="dossier-class-arm"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Class arm
            </label>
            <select
              id="dossier-class-arm"
              value={classArmId}
              onChange={(e) => setClassArmId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {classArms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="dossier-boarding"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Boarding status
            </label>
            <select
              id="dossier-boarding"
              value={isBoarder ? 'BOARDER' : 'DAY'}
              onChange={(e) => setIsBoarder(e.target.value === 'BOARDER')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="BOARDER">Boarding student</option>
              <option value="DAY">Day student</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="dossier-medical-notes"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Medical notes
            </label>
            <input
              id="dossier-medical-notes"
              type="text"
              value={medicalNotes}
              onChange={(e) => setMedicalNotes(e.target.value)}
              placeholder="Allergies, inhalers, or alerts..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={saving || archiving}
            className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>

          <button
            type="button"
            disabled={saving || archiving}
            onClick={() => setArchiveModalOpen(true)}
            className="px-3.5 py-2 rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 text-xs font-semibold"
          >
            Withdraw &amp; purge clinic files
          </button>
        </div>
      </form>

      {archiveModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-student-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => !archiving && setArchiveModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="archive-student-dialog-title"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              Withdraw and archive student?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {firstName} {lastName} ({regNumber}) will be marked as withdrawn, active ID cards and invite codes will be revoked, and confidential medical notes and clinic attachments will be permanently deleted. Academic and fee records remain preserved.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={archiving}
                onClick={() => setArchiveModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiving}
                onClick={handleArchiveAndPurgeClinic}
                className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {archiving ? 'Archiving...' : 'Withdraw student'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
