'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Crown, KeyRound, Search, ShieldOff, UserCheck, UserPlus, X } from 'lucide-react';
import { formatDisplayDate, getRoleDisplayLabel, getStatusLabel } from '@/lib/ui-badges';

const CATEGORY_LABELS: Record<string, string> = {
  TEACHING: 'Teaching',
  NON_TEACHING: 'Non-teaching',
  ADMINISTRATION: 'Administration',
};
import type {
  DepartmentItem,
  GuardianAccountItem,
  StaffMemberItem,
  StudentAccountItem,
} from './types';

type SubTab = 'TEACHING' | 'NON_TEACHING' | 'ADMIN' | 'PARENTS' | 'STUDENTS';

export function SuperAdminAccountsPanel({
  onChanged,
}: {
  onChanged: () => Promise<void> | void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('TEACHING');
  const [search, setSearch] = useState('');
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [guardians, setGuardians] = useState<GuardianAccountItem[]>([]);
  const [students, setStudents] = useState<StudentAccountItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [houses, setHouses] = useState<Array<{ id: string; name: string }>>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string }>>([]);

  // Quick staff create state
  const [showCreateStaff, setShowCreateStaff] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('TEACHER');
  const [newStaffType, setNewStaffType] = useState('TEACHING');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newDepartmentId, setNewDepartmentId] = useState('');
  const [newHouseId, setNewHouseId] = useState('');

  // Quick guardian link ward state
  const [linkingGuardianId, setLinkingGuardianId] = useState<string | null>(null);
  const [linkStudentId, setLinkStudentId] = useState('');

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    const [staffRes, guardRes, studRes, deptRes, acadRes] = await Promise.all([
      fetch('/api/admin/staff'),
      fetch('/api/admin/guardians'),
      fetch('/api/admin/students'),
      fetch('/api/admin/departments'),
      fetch('/api/admin/academics'),
    ]);

    if (staffRes.ok) {
      const sData = await staffRes.json();
      setStaff(sData.staff ?? []);
      setHouses(sData.hostelHouses ?? []);
    }
    if (guardRes.ok) {
      const gData = await guardRes.json();
      setGuardians(gData.guardians ?? []);
    }
    if (studRes.ok) {
      const stData = await studRes.json();
      setStudents(stData.students ?? []);
    }
    if (deptRes.ok) {
      const dData = await deptRes.json();
      setDepartments(dData.departments ?? []);
    }
    if (acadRes.ok) {
      const aData = await acadRes.json();
      setClassArms(aData.classArms ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAccounts();
    });
    return () => {
      active = false;
    };
  }, [loadAccounts]);

  const query = search.trim().toLowerCase();

  const filteredStaff = useMemo(() => {
    return staff.filter((s) => {
      if (subTab === 'TEACHING') {
        if (s.role !== 'TEACHER' && s.staffType !== 'TEACHING') return false;
      } else if (subTab === 'NON_TEACHING') {
        if (
          s.staffType !== 'NON_TEACHING' &&
          s.role !== 'BOARDING_STAFF' &&
          s.role !== 'MEDICAL_STAFF'
        ) {
          return false;
        }
      } else if (subTab === 'ADMIN') {
        if (s.role !== 'ADMIN') return false;
      }
      if (!query) return true;
      return (
        s.name.toLowerCase().includes(query) ||
        s.email.toLowerCase().includes(query) ||
        (s.jobTitle ?? '').toLowerCase().includes(query)
      );
    });
  }, [staff, subTab, query]);

  const filteredGuardians = useMemo(() => {
    if (!query) return guardians;
    return guardians.filter(
      (g) =>
        g.name.toLowerCase().includes(query) ||
        g.email.toLowerCase().includes(query) ||
        g.phone.toLowerCase().includes(query) ||
        g.wards.some((w) => `${w.firstName} ${w.lastName} ${w.regNumber}`.toLowerCase().includes(query))
    );
  }, [guardians, query]);

  const filteredStudents = useMemo(() => {
    if (!query) return students;
    return students.filter(
      (st) =>
        `${st.firstName} ${st.lastName}`.toLowerCase().includes(query) ||
        st.regNumber.toLowerCase().includes(query) ||
        st.classArm.label.toLowerCase().includes(query)
    );
  }, [students, query]);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('create-staff');
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          role: newRole,
          staffType: newStaffType,
          jobTitle: newJobTitle || null,
          departmentId: newDepartmentId || null,
          hostelHouseId: newRole === 'BOARDING_STAFF' ? newHouseId || null : null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not create staff account.');
      } else {
        setNewName('');
        setNewEmail('');
        setNewJobTitle('');
        setShowCreateStaff(false);
        setNotice(
          `Created ${data.staff.name} (${data.staff.email}).${
            data.temporaryPassword ? ` Temporary password: ${data.temporaryPassword}` : ''
          }`
        );
        await loadAccounts();
        await onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const toggleStaffActive = async (s: StaffMemberItem) => {
    setBusyKey(`staff-${s.id}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: s.id, active: !s.active }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to update staff account.');
      } else {
        setNotice(`${s.active ? 'Suspended' : 'Reactivated'} ${s.name}.`);
        await loadAccounts();
        await onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const resetPassword = async (accountType: 'STAFF' | 'GUARDIAN', targetId: string) => {
    setBusyKey(`pw-${targetId}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountType, targetId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to reset password.');
      } else {
        setNotice(
          `Temporary password for ${data.accountName} (${data.accountEmail}): ${data.temporaryPassword}`
        );
      }
    } finally {
      setBusyKey(null);
    }
  };

  const toggleGuardianActive = async (g: GuardianAccountItem) => {
    setBusyKey(`g-${g.id}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/guardians', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: g.id, active: !g.active }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to update parent account.');
      } else {
        setNotice(`${g.active ? 'Suspended' : 'Reactivated'} parent account for ${g.name}.`);
        await loadAccounts();
        await onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const linkOrUnlinkWard = async (
    guardianId: string,
    payload: { linkStudentId?: string; unlinkStudentId?: string }
  ) => {
    setBusyKey(`ward-${guardianId}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/guardians', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: guardianId, ...payload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to update parent link.');
      } else {
        setLinkingGuardianId(null);
        setLinkStudentId('');
        setNotice('Parent child link updated.');
        await loadAccounts();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const updateStudent = async (
    studentId: string,
    patch: { status?: string; classArmId?: string }
  ) => {
    setBusyKey(`stu-${studentId}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Unable to update student record.');
      } else {
        setNotice('Student record updated.');
        await loadAccounts();
        await onChanged();
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 select-all"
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

      {/* Sub-navigation + Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Account categories" className="flex flex-wrap gap-1.5">
          {(
            [
              ['TEACHING', 'Teaching'],
              ['NON_TEACHING', 'Non-teaching'],
              ['ADMIN', 'Administrators'],
              ['PARENTS', 'Parents'],
              ['STUDENTS', 'Students'],
            ] as Array<[SubTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={subTab === key}
              onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                subTab === key
                  ? 'bg-pearl-800 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search accounts"
              placeholder="Search name, email, or reg no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-56"
            />
          </div>
          {subTab !== 'PARENTS' && subTab !== 'STUDENTS' && (
            <button
              type="button"
              onClick={() => setShowCreateStaff((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Add staff
            </button>
          )}
        </div>
      </div>

      {showCreateStaff && (
        <form
          onSubmit={handleCreateStaff}
          className="bg-white dark:bg-slate-900 border border-pearl-300 dark:border-pearl-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
        >
          <div>
            <label htmlFor="sa-staff-name" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Full name
            </label>
            <input
              id="sa-staff-name"
              type="text"
              required
              placeholder="e.g. Mr Tunde Bakare"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label htmlFor="sa-staff-email" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Email address
            </label>
            <input
              id="sa-staff-email"
              type="email"
              required
              placeholder="name@gmail.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label htmlFor="sa-staff-title" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Job title (optional)
            </label>
            <input
              id="sa-staff-title"
              type="text"
              placeholder="e.g. Bursar, Matron, VP Academics"
              value={newJobTitle}
              onChange={(e) => setNewJobTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label htmlFor="sa-staff-role" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Portal role
            </label>
            <select
              id="sa-staff-role"
              value={newRole}
              onChange={(e) => {
                const r = e.target.value;
                setNewRole(r);
                if (r === 'ADMIN') setNewStaffType('ADMINISTRATION');
                else if (r === 'TEACHER') setNewStaffType('TEACHING');
                else setNewStaffType('NON_TEACHING');
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="TEACHER">Teacher</option>
              <option value="BOARDING_STAFF">Boarding Staff</option>
              <option value="MEDICAL_STAFF">Clinic Staff</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div>
            <label htmlFor="sa-staff-type" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Category
            </label>
            <select
              id="sa-staff-type"
              value={newStaffType}
              onChange={(e) => setNewStaffType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="TEACHING">Teaching</option>
              <option value="NON_TEACHING">Non-teaching</option>
              <option value="ADMINISTRATION">Administration</option>
            </select>
          </div>
          <div>
            <label htmlFor="sa-staff-dept" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Department (optional)
            </label>
            <select
              id="sa-staff-dept"
              value={newDepartmentId}
              onChange={(e) => setNewDepartmentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">No department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          {newRole === 'BOARDING_STAFF' && (
            <div>
              <label htmlFor="sa-staff-house" className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Boarding house
              </label>
              <select
                id="sa-staff-house"
                value={newHouseId}
                onChange={(e) => setNewHouseId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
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
          <div className="sm:col-span-3 flex gap-2">
            <button
              type="submit"
              disabled={busyKey === 'create-staff'}
              className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
            >
              {busyKey === 'create-staff' ? 'Creating...' : 'Create account'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateStaff(false)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Staff Tables */}
      {(subTab === 'TEACHING' || subTab === 'NON_TEACHING' || subTab === 'ADMIN') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department / House</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredStaff.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {s.name}
                        {s.isSuperAdmin && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Super Admin
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500">{s.email}</div>
                      {s.jobTitle && (
                        <div className="text-[11px] text-pearl-700 dark:text-pearl-300">
                          {s.jobTitle}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{getRoleDisplayLabel(s.role, s.isSuperAdmin)}</div>
                      <div className="text-[11px] text-slate-500">
                        {CATEGORY_LABELS[s.staffType] ?? s.staffType}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {s.department?.name ?? '—'}
                      {s.hostelHouse ? ` • ${s.hostelHouse.name}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${
                          s.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300'
                        }`}
                      >
                        {getStatusLabel(s.active ? 'ACTIVE' : 'SUSPENDED')}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {s.lastLoginAt
                          ? `Last sign-in: ${formatDisplayDate(s.lastLoginAt)}`
                          : 'Never signed in'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyKey === `pw-${s.id}`}
                        onClick={() => resetPassword('STAFF', s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-800 text-pearl-800 dark:text-pearl-300 font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/40"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        Reset password
                      </button>
                      {!s.isSuperAdmin && (
                        <button
                          type="button"
                          disabled={busyKey === `staff-${s.id}`}
                          onClick={() => toggleStaffActive(s)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-semibold ${
                            s.active
                              ? 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30'
                              : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                          }`}
                        >
                          {s.active ? (
                            <>
                              <ShieldOff className="h-3 w-3" aria-hidden="true" />
                              Suspend
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3 w-3" aria-hidden="true" />
                              Reactivate
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Parents */}
      {subTab === 'PARENTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-4 py-3">Parent</th>
                  <th className="px-4 py-3">Linked children</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredGuardians.map((g) => (
                  <tr key={g.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {g.name}
                      </div>
                      <div className="text-slate-500">
                        {g.email} &bull; {g.phone}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {g.wards.map((w) => (
                          <span
                            key={w.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium"
                          >
                            {w.firstName} {w.lastName} ({w.classArm.label})
                            <button
                              type="button"
                              aria-label={`Unlink ${w.firstName} ${w.lastName}`}
                              onClick={() => linkOrUnlinkWard(g.id, { unlinkStudentId: w.id })}
                              className="text-red-500 hover:text-red-700 ml-1 inline-flex items-center"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                        {g.wards.length === 0 && (
                          <span className="text-slate-400">No children linked</span>
                        )}
                      </div>
                      {linkingGuardianId === g.id && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <select
                            aria-label={`Select child to link to ${g.name}`}
                            value={linkStudentId}
                            onChange={(e) => setLinkStudentId(e.target.value)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                          >
                            <option value="">Select student...</option>
                            {students.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.lastName} {st.firstName} ({st.regNumber})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!linkStudentId || busyKey === `ward-${g.id}`}
                            onClick={() =>
                              linkOrUnlinkWard(g.id, { linkStudentId })
                            }
                            className="px-2 py-1 rounded bg-pearl-800 text-white text-[11px] font-semibold"
                          >
                            Link
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${
                          g.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300'
                        }`}
                      >
                        {getStatusLabel(g.active ? 'ACTIVE' : 'SUSPENDED')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setLinkingGuardianId((prev) => (prev === g.id ? null : g.id))
                        }
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        Link child
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `pw-${g.id}`}
                        onClick={() => resetPassword('GUARDIAN', g.id)}
                        className="px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-800 text-pearl-800 dark:text-pearl-300 font-semibold"
                      >
                        Reset password
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `g-${g.id}`}
                        onClick={() => toggleGuardianActive(g)}
                        className={`px-2.5 py-1 rounded border font-semibold ${
                          g.active
                            ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300'
                            : 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {g.active ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Students Directory & Status Control */}
      {subTab === 'STUDENTS' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class arm</th>
                  <th className="px-4 py-3">Boarding</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredStudents.map((st) => (
                  <tr key={st.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {st.lastName} {st.firstName}
                      </div>
                      <div className="text-slate-500 font-mono">{st.regNumber}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Class arm for ${st.firstName} ${st.lastName}`}
                        value={st.classArmId}
                        disabled={busyKey === `stu-${st.id}`}
                        onChange={(e) =>
                          updateStudent(st.id, { classArmId: e.target.value })
                        }
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      >
                        {classArms.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {st.isBoarder
                        ? `Boarder (${st.hostelAssignment?.house.name ?? 'Unassigned'})`
                        : 'Day student'}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Status for ${st.firstName} ${st.lastName}`}
                        value={st.status}
                        disabled={busyKey === `stu-${st.id}`}
                        onChange={(e) => updateStudent(st.id, { status: e.target.value })}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="SUSPENDED">Suspended</option>
                        <option value="WITHDRAWN">Withdrawn</option>
                        <option value="GRADUATED">Graduated</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link
                        href={`/dashboard/admin/students/${st.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-800 text-pearl-800 dark:text-pearl-300 font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/40"
                      >
                        View profile
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
