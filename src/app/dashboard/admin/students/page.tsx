'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ParentRegistrationQueue } from '@/components/academics/ParentRegistrationQueue';
import { StudentCsvImportPanel } from '@/components/academics/StudentCsvImportPanel';
import { useCurrentUser } from '@/lib/use-current-user';
import { downloadCsvFile, toCsv } from '@/lib/csv-utils';

interface StudentRow {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  isBoarder: boolean;
  classArm: { id: string; label: string };
  hostelAssignment?: {
    house: { name: string };
    roomLabel: string;
    bedLabel?: string;
  } | null;
  guardians?: Array<{
    guardian: { id: string; name: string; email: string; phone: string };
  }>;
}

export default function AdminStudentsPage() {
  const { userName, schoolName } = useCurrentUser('School Admin');
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string }>>([]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [classArmId, setClassArmId] = useState('');
  const [isBoarder, setIsBoarder] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianPassword, setGuardianPassword] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [stuRes, acadRes] = await Promise.all([
      fetch('/api/admin/students'),
      fetch('/api/admin/academics'),
    ]);
    if (stuRes.ok) {
      const sData = await stuRes.json();
      setStudents(sData.students ?? []);
    }
    if (acadRes.ok) {
      const aData = await acadRes.json();
      setClassArms(aData.classArms ?? []);
      if (!classArmId && aData.classArms?.[0]?.id) {
        setClassArmId(aData.classArms[0].id);
      }
    }
  }, [classArmId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !regNumber.trim() || !classArmId)
      return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          regNumber,
          ...(dateOfBirth ? { dateOfBirth } : {}),
          classArmId,
          isBoarder,
          guardianName,
          guardianEmail,
          ...(guardianPassword.trim() ? { guardianPassword } : {}),
          medicalNotes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to enrol student. Check your details and try again.');
      } else {
        setFirstName('');
        setLastName('');
        setRegNumber('');
        setDateOfBirth('');
        setGuardianPassword('');
        setMedicalNotes('');
        setNotice(
          data?.temporaryGuardianPassword
            ? `Student enrolled. Temporary parent password: ${data.temporaryGuardianPassword}`
            : 'Student enrolled.'
        );
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportStudentsCsv = () => {
    const csv = toCsv(
      [
        'Reg No',
        'First Name',
        'Last Name',
        'Class Arm',
        'Boarding Status',
        'Boarding House',
        'Room',
        'Parent Name',
        'Parent Email',
        'Parent Phone',
      ],
      students.map((s) => {
        const primaryGuardian = s.guardians?.[0]?.guardian;
        return [
          s.regNumber,
          s.firstName,
          s.lastName,
          s.classArm.label,
          s.isBoarder ? 'Boarder' : 'Day student',
          s.hostelAssignment?.house.name ?? '',
          s.hostelAssignment?.roomLabel ?? '',
          primaryGuardian?.name ?? '',
          primaryGuardian?.email ?? '',
          primaryGuardian?.phone ?? '',
        ];
      })
    );
    downloadCsvFile(
      `students-registry-${new Date().toISOString().slice(0, 10)}.csv`,
      csv
    );
  };

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={schoolName}
      title="Students"
      subtitle="Enrolment, class arms, and parent links."
    >
      <div className="space-y-6">
        <ParentRegistrationQueue students={students} onApproved={loadData} />
        <StudentCsvImportPanel
          sampleClassArm={classArms[0]?.label}
          onImported={loadData}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleEnroll}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Enrol student
            </h2>
            {error && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}
            {notice && (
              <div
                role="status"
                className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 select-all"
              >
                {notice}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="stu-first-name"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  First name
                </label>
                <input
                  id="stu-first-name"
                  type="text"
                  required
                  placeholder="e.g. Chidi"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="stu-last-name"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Last name
                </label>
                <input
                  id="stu-last-name"
                  type="text"
                  required
                  placeholder="e.g. Okafor"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="stu-reg-no"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Registration number
              </label>
              <input
                id="stu-reg-no"
                type="text"
                required
                placeholder="e.g. VSW/2025/004"
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label
                htmlFor="stu-dob"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Date of birth (optional)
              </label>
              <input
                id="stu-dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="stu-class-arm"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Class arm
              </label>
              <select
                id="stu-class-arm"
                value={classArmId}
                onChange={(e) => setClassArmId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {classArms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <label
              htmlFor="stu-is-boarder"
              className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <input
                id="stu-is-boarder"
                type="checkbox"
                checked={isBoarder}
                onChange={(e) => setIsBoarder(e.target.checked)}
              />
              Boarding student
            </label>

            <div>
              <label
                htmlFor="stu-guardian-name"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Parent full name (optional)
              </label>
              <input
                id="stu-guardian-name"
                type="text"
                placeholder="e.g. Mrs Chioma Okafor"
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="stu-guardian-email"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Parent email (optional)
              </label>
              <input
                id="stu-guardian-email"
                type="email"
                placeholder="name@gmail.com"
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            {guardianEmail.trim() && (
              <div>
                <label
                  htmlFor="stu-guardian-pw"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Parent password (optional)
                </label>
                <input
                  id="stu-guardian-pw"
                  type="password"
                  minLength={8}
                  placeholder="Leave blank to auto-generate"
                  value={guardianPassword}
                  onChange={(e) => setGuardianPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            )}
            <div>
              <label
                htmlFor="stu-medical-notes"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Medical notes (optional)
              </label>
              <textarea
                id="stu-medical-notes"
                rows={2}
                aria-describedby="stu-medical-notes-hint"
                placeholder="Allergies, inhalers, or medical alerts"
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
              <p
                id="stu-medical-notes-hint"
                className="mt-1 text-[11px] text-slate-500 dark:text-slate-400"
              >
                Visible only to Admin, Clinic, and Boarding staff.
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? 'Enrolling...' : 'Enrol student'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Enrolled students ({students.length})
              </h2>
              <button
                type="button"
                onClick={handleExportStudentsCsv}
                disabled={students.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-5 py-3">Reg No</th>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">Class arm</th>
                    <th className="px-5 py-3">Boarding</th>
                    <th className="px-5 py-3 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {students.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-6 text-center text-xs text-slate-500"
                      >
                        No students enrolled yet.
                      </td>
                    </tr>
                  ) : (
                    students.map((s) => (
                      <tr key={s.id}>
                        <td className="px-5 py-3 font-mono text-xs text-slate-500">
                          {s.regNumber}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">
                          {s.firstName} {s.lastName}
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {s.classArm.label}
                        </td>
                        <td className="px-5 py-3 text-xs">
                          {s.isBoarder
                            ? `Boarder (${s.hostelAssignment?.house.name ?? 'Unassigned'})`
                            : 'Day student'}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Link
                            href={`/dashboard/admin/students/${s.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                          >
                            View profile
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
