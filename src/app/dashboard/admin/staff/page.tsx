'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Crown } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useCurrentUser } from '@/lib/use-current-user';
import { getRoleDisplayLabel, getStatusLabel } from '@/lib/ui-badges';

const STAFF_TYPE_LABELS: Record<string, string> = {
  TEACHING: 'Teaching',
  NON_TEACHING: 'Non-teaching',
  ADMINISTRATION: 'Administration',
};

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isSuperAdmin: boolean;
  staffType: string;
  jobTitle: string | null;
  departmentId: string | null;
  department?: { id: string; name: string } | null;
  dateOfBirth: string | null;
  active: boolean;
  hostelHouse?: { id: string; name: string } | null;
}

export default function AdminStaffPage() {
  const { userName, schoolName, isSuperAdmin, permissions, jobTitle: myJobTitle } =
    useCurrentUser('School Admin');
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [houses, setHouses] = useState<Array<{ id: string; name: string }>>([]);
  const [departments, setDepartments] = useState<
    Array<{ id: string; name: string; category: string }>
  >([]);
  const [filterGroup, setFilterGroup] = useState<
    'ALL' | 'TEACHING' | 'NON_TEACHING' | 'ADMINISTRATION'
  >('ALL');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('TEACHER');
  const [staffType, setStaffType] = useState('TEACHING');
  const [jobTitle, setJobTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [hostelHouseId, setHostelHouseId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [editingDobId, setEditingDobId] = useState<string | null>(null);
  const [editingDobValue, setEditingDobValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentialNotice, setCredentialNotice] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    const res = await fetch('/api/admin/staff');
    if (res.ok) {
      const data = await res.json();
      setStaff(data.staff ?? []);
      setHouses(data.hostelHouses ?? []);
      setDepartments(data.departments ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadStaff();
    });
    return () => {
      active = false;
    };
  }, [loadStaff]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSaving(true);
    setError(null);
    setCredentialNotice(null);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          ...(password.trim() ? { password } : {}),
          role,
          staffType,
          jobTitle: jobTitle.trim() || null,
          departmentId: departmentId || null,
          hostelHouseId: role === 'BOARDING_STAFF' ? hostelHouseId : null,
          ...(dateOfBirth ? { dateOfBirth } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to create staff account.');
      } else {
        setName('');
        setEmail('');
        setPassword('');
        setJobTitle('');
        setDateOfBirth('');
        setCredentialNotice(
          data?.temporaryPassword
            ? `Staff account created for ${data.staff.name} (${data.staff.email}). Temporary password: ${data.temporaryPassword}`
            : `Staff account created for ${data?.staff?.name ?? 'staff member'}.`
        );
        await loadStaff();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (row: StaffRow) => {
    setError(null);
    setCredentialNotice(null);
    const res = await fetch('/api/admin/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountType: 'STAFF', targetId: row.id }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error || 'Unable to reset password.');
    } else if (data?.temporaryPassword) {
      setCredentialNotice(
        `Temporary password for ${data.accountName} (${data.accountEmail}): ${data.temporaryPassword}`
      );
    }
  };

  const toggleActive = async (row: StaffRow) => {
    setError(null);
    const res = await fetch('/api/admin/staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId: row.id, active: !row.active }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || 'Unable to update staff status.');
    } else {
      await loadStaff();
    }
  };

  const handleSaveDob = async (row: StaffRow) => {
    setError(null);
    const res = await fetch('/api/admin/staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        staffId: row.id,
        dateOfBirth: editingDobValue || null,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error || 'Unable to save date of birth.');
    } else {
      setEditingDobId(null);
      setEditingDobValue('');
      await loadStaff();
    }
  };

  const filteredStaff = staff.filter((row) => {
    if (filterGroup === 'ALL') return true;
    if (filterGroup === 'TEACHING') {
      return row.role === 'TEACHER' || row.staffType === 'TEACHING';
    }
    if (filterGroup === 'NON_TEACHING') {
      return (
        row.staffType === 'NON_TEACHING' ||
        row.role === 'BOARDING_STAFF' ||
        row.role === 'MEDICAL_STAFF'
      );
    }
    return row.role === 'ADMIN' || row.staffType === 'ADMINISTRATION';
  });

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={schoolName}
      isSuperAdmin={isSuperAdmin}
      permissions={permissions}
      jobTitle={myJobTitle}
      title="Staff"
      subtitle="Staff accounts, roles, and departments."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 h-fit"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Add staff member
          </h2>
          {error && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
          {credentialNotice && (
            <div
              role="status"
              className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 select-all"
            >
              {credentialNotice}
            </div>
          )}
          <div>
            <label
              htmlFor="staff-full-name"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Full name
            </label>
            <input
              id="staff-full-name"
              type="text"
              required
              placeholder="e.g. Mr Tunde Bakare"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="staff-email"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Email address
            </label>
            <input
              id="staff-email"
              type="email"
              required
              placeholder="name@gmail.com or staff@school.edu.ng"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="staff-password"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Password (optional)
            </label>
            <input
              id="staff-password"
              type="password"
              placeholder="Leave blank to auto-generate"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="staff-role"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Portal role
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value;
                setRole(nextRole);
                if (nextRole === 'ADMIN') setStaffType('ADMINISTRATION');
                else if (nextRole === 'TEACHER') setStaffType('TEACHING');
                else setStaffType('NON_TEACHING');
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="TEACHER">Teacher</option>
              <option value="BOARDING_STAFF">Boarding Staff</option>
              <option value="MEDICAL_STAFF">Clinic Staff</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="staff-category"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Staff category
            </label>
            <select
              id="staff-category"
              value={staffType}
              onChange={(e) => setStaffType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="TEACHING">Teaching</option>
              <option value="NON_TEACHING">Non-teaching</option>
              <option value="ADMINISTRATION">Administration</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="staff-job-title"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Job title (optional)
            </label>
            <input
              id="staff-job-title"
              type="text"
              placeholder="e.g. HOD Sciences, Bursar"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="staff-department"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Department (optional)
            </label>
            <select
              id="staff-department"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">No department assigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {role === 'BOARDING_STAFF' && (
            <div>
              <label
                htmlFor="staff-boarding-house"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Boarding house
              </label>
              <select
                id="staff-boarding-house"
                value={hostelHouseId}
                onChange={(e) => setHostelHouseId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">Select boarding house...</option>
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="staff-dob"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Date of birth (optional)
            </label>
            <input
              id="staff-dob"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
          >
            {saving ? 'Adding...' : 'Add staff'}
          </button>
        </form>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Staff directory ({filteredStaff.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['ALL', 'All'],
                  ['TEACHING', 'Teaching'],
                  ['NON_TEACHING', 'Non-teaching'],
                  ['ADMINISTRATION', 'Admins'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filterGroup === k}
                  onClick={() => setFilterGroup(k)}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    filterGroup === k
                      ? 'bg-pearl-800 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              {isSuperAdmin && (
                <Link
                  href="/dashboard/admin/super-admin"
                  className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-semibold"
                >
                  Manage roles
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-3">Staff member</th>
                  <th className="px-5 py-3">Role &amp; department</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-6 text-center text-xs text-slate-500"
                    >
                      No staff accounts match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((row) => (
                    <tr key={row.id}>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {row.name}
                          {row.isSuperAdmin && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                              <Crown className="h-3 w-3" aria-hidden="true" />
                              Super Admin
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{row.email}</div>
                        {row.jobTitle && (
                          <div className="text-[11px] text-pearl-700 dark:text-pearl-300">
                            {row.jobTitle}
                          </div>
                        )}
                        {editingDobId === row.id ? (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <input
                              type="date"
                              aria-label={`Date of birth for ${row.name}`}
                              value={editingDobValue}
                              onChange={(e) => setEditingDobValue(e.target.value)}
                              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveDob(row)}
                              className="px-2 py-0.5 rounded bg-pearl-800 text-white text-[10px] font-semibold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDobId(null)}
                              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[11px] text-slate-400 flex items-center gap-2">
                            <span>
                              Birthday:{' '}
                              {row.dateOfBirth
                                ? new Date(row.dateOfBirth).toLocaleDateString('en-GB', {
                                    day: '2-digit',
                                    month: 'short',
                                    timeZone: 'UTC',
                                  })
                                : 'Not set'}
                            </span>
                            {(!row.isSuperAdmin || isSuperAdmin) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDobId(row.id);
                                  setEditingDobValue(
                                    row.dateOfBirth ? row.dateOfBirth.slice(0, 10) : ''
                                  );
                                }}
                                className="text-pearl-700 dark:text-pearl-300 hover:underline font-semibold"
                              >
                                {row.dateOfBirth ? 'Edit' : 'Add'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-semibold">
                          {getRoleDisplayLabel(row.role, row.isSuperAdmin)}
                          {row.hostelHouse ? ` (${row.hostelHouse.name})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {STAFF_TYPE_LABELS[row.staffType] ?? row.staffType}
                          {row.department ? ` • ${row.department.name}` : ''}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${
                            row.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          {getStatusLabel(row.active ? 'ACTIVE' : 'SUSPENDED')}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                        {(!row.isSuperAdmin || isSuperAdmin) && (
                          <button
                            type="button"
                            onClick={() => handleResetPassword(row)}
                            className="px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-800 text-pearl-800 dark:text-pearl-300 text-xs font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/40"
                          >
                            Reset password
                          </button>
                        )}
                        {!row.isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => toggleActive(row)}
                            className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {row.active ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
