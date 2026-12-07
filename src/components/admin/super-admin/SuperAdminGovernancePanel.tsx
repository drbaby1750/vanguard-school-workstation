'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building,
  Check,
  KeyRound,
  Layers,
  Plus,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  PERMISSION_CATALOG,
  type ModuleKey,
  type ModuleStateView,
  type PermissionKey,
} from '@/lib/governance-catalog';
import type { UserRole } from '@/lib/auth';
import { getRoleDisplayLabel, getStatusLabel, pluralise } from '@/lib/ui-badges';
import type { DepartmentItem, StaffMemberItem } from './types';

const DEPT_CATEGORY_LABELS: Record<string, string> = {
  ACADEMIC: 'Academic',
  NON_TEACHING: 'Non-teaching and welfare',
  ADMINISTRATION: 'Administration and bursary',
};

const ALL_ROLES: Array<{ key: UserRole; label: string }> = [
  { key: 'ADMIN', label: 'Admin' },
  { key: 'TEACHER', label: 'Teacher' },
  { key: 'BOARDING_STAFF', label: 'Boarding' },
  { key: 'MEDICAL_STAFF', label: 'Clinic' },
  { key: 'PARENT', label: 'Parent' },
];

export function SuperAdminGovernancePanel({
  onChanged,
}: {
  onChanged: () => Promise<void> | void;
}) {
  const [modules, setModules] = useState<ModuleStateView[]>([]);
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [classArms, setClassArms] = useState<Array<{ id: string; label: string; departmentId: string | null }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code: string | null; departmentId: string | null }>>([]);
  const [selectedAdminId, setSelectedAdminId] = useState<string>('');
  const [selectedOverrideStaffId, setSelectedOverrideStaffId] = useState<string>('');

  // Department creation form state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptCategory, setDeptCategory] = useState<'ACADEMIC' | 'NON_TEACHING' | 'ADMINISTRATION'>('ACADEMIC');
  const [deptHeadId, setDeptHeadId] = useState('');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptArmIds, setDeptArmIds] = useState<string[]>([]);
  const [deptSubjectIds, setDeptSubjectIds] = useState<string[]>([]);
  const [deptStaffIds, setDeptStaffIds] = useState<string[]>([]);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteDept, setPendingDeleteDept] = useState<DepartmentItem | null>(null);

  const loadAll = useCallback(async () => {
    const [modRes, staffRes, deptRes] = await Promise.all([
      fetch('/api/admin/modules'),
      fetch('/api/admin/staff'),
      fetch('/api/admin/departments'),
    ]);

    if (modRes.ok) {
      const modData = await modRes.json();
      setModules(modData.modules ?? []);
    }
    if (staffRes.ok) {
      const sData = await staffRes.json();
      const list: StaffMemberItem[] = sData.staff ?? [];
      setStaff(list);
      const firstDelegatedAdmin = list.find((s) => s.role === 'ADMIN' && !s.isSuperAdmin);
      if (firstDelegatedAdmin) {
        setSelectedAdminId((prev) => prev || firstDelegatedAdmin.id);
      }
      const firstNonSuper = list.find((s) => !s.isSuperAdmin);
      if (firstNonSuper) {
        setSelectedOverrideStaffId((prev) => prev || firstNonSuper.id);
      }
    }
    if (deptRes.ok) {
      const dData = await deptRes.json();
      setDepartments(dData.departments ?? []);
      setClassArms(dData.classArms ?? []);
      setSubjects(dData.subjects ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  const updateModulePolicy = async (
    moduleKey: ModuleKey,
    patch: { enabled?: boolean; allowedRoles?: UserRole[] }
  ) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/modules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleKey, ...patch }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update module access.');
      } else {
        const nextModules: ModuleStateView[] = data.modules ?? [];
        setModules(nextModules);
        const modLabel =
          nextModules.find((m) => m.moduleKey === moduleKey)?.label ??
          modules.find((m) => m.moduleKey === moduleKey)?.label ??
          getStatusLabel(moduleKey);
        setNotice(`Updated access settings for ${modLabel}.`);
        await onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleRoleInModule = (mod: ModuleStateView, role: UserRole) => {
    const nextRoles = mod.allowedRoles.includes(role)
      ? mod.allowedRoles.filter((r) => r !== role)
      : [...mod.allowedRoles, role];
    void updateModulePolicy(mod.moduleKey, { allowedRoles: nextRoles });
  };

  const selectedAdmin = staff.find((s) => s.id === selectedAdminId);
  const toggleAdminPermission = async (perm: PermissionKey) => {
    if (!selectedAdmin) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    const current = selectedAdmin.delegatedPermissions;
    const next = current.includes(perm)
      ? current.filter((p) => p !== perm)
      : [...current, perm];
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: selectedAdmin.id,
          delegatedPermissions: next,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not update delegated permissions.');
      } else {
        setNotice(`Saved delegated permissions for ${selectedAdmin.name}.`);
        await loadAll();
        await onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const overrideStaff = staff.find((s) => s.id === selectedOverrideStaffId);
  const setStaffOverride = async (moduleKey: ModuleKey, mode: 'DEFAULT' | 'ALLOW' | 'DENY') => {
    if (!overrideStaff) return;
    const nextOverrides = { ...overrideStaff.moduleOverrides };
    if (mode === 'DEFAULT') delete nextOverrides[moduleKey];
    else nextOverrides[moduleKey] = mode === 'ALLOW';

    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/modules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: overrideStaff.id,
          moduleOverrides: nextOverrides,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not save user module override.');
      } else {
        setNotice(`Saved module override for ${overrideStaff.name}.`);
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const resetDeptForm = () => {
    setEditingDeptId(null);
    setDeptName('');
    setDeptCode('');
    setDeptCategory('ACADEMIC');
    setDeptHeadId('');
    setDeptArmIds([]);
    setDeptSubjectIds([]);
    setDeptStaffIds([]);
  };

  const startEditDept = (d: DepartmentItem) => {
    setEditingDeptId(d.id);
    setDeptName(d.name);
    setDeptCode(d.code ?? '');
    setDeptCategory((d.category as 'ACADEMIC' | 'NON_TEACHING' | 'ADMINISTRATION') || 'ACADEMIC');
    setDeptHeadId(d.headStaffId ?? '');
    setDeptArmIds(d.classArms.map((a) => a.id));
    setDeptSubjectIds(d.subjects.map((s) => s.id));
    setDeptStaffIds(d.staff.map((st) => st.id));
  };

  const saveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const method = editingDeptId ? 'PATCH' : 'POST';
      const res = await fetch('/api/admin/departments', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingDeptId ? { id: editingDeptId } : {}),
          name: deptName.trim(),
          code: deptCode.trim() || null,
          category: deptCategory,
          headStaffId: deptHeadId || null,
          classArmIds: deptArmIds,
          subjectIds: deptSubjectIds,
          staffIds: deptStaffIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Failed to save department.');
      } else {
        setNotice(editingDeptId ? `Updated department "${deptName}".` : `Created department "${deptName}".`);
        resetDeptForm();
        await loadAll();
        await onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteDepartment = async () => {
    if (!pendingDeleteDept) return;
    const target = pendingDeleteDept;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/departments?id=${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not delete department.');
      } else {
        if (editingDeptId === target.id) resetDeptForm();
        setPendingDeleteDept(null);
        setNotice(`Deleted department "${target.name}".`);
        await loadAll();
        await onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const adminUsers = staff.filter((s) => s.role === 'ADMIN' && !s.isSuperAdmin);
  const nonSuperStaff = staff.filter((s) => !s.isSuperAdmin);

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

      {/* 1. School-Wide Module Access Governance */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Module access governance
            </h3>
            <p className="text-xs text-slate-500">
              Enable or restrict modules by role.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {modules.map((mod) => (
            <div
              key={mod.moduleKey}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {mod.label}
                  </div>
                  <p className="text-[11px] text-slate-500">{mod.description}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={mod.enabled}
                  onClick={() => updateModulePolicy(mod.moduleKey, { enabled: !mod.enabled })}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                    mod.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                  }`}
                >
                  {mod.enabled ? 'Enabled' : 'Locked'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {ALL_ROLES.map((r) => {
                  const active = mod.allowedRoles.includes(r.key);
                  return (
                    <button
                      key={r.key}
                      type="button"
                      disabled={busy || !mod.enabled}
                      aria-pressed={active}
                      onClick={() => toggleRoleInModule(mod, r.key)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                        active
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      } disabled:opacity-50`}
                    >
                      {active && <Check className="h-3 w-3" aria-hidden="true" />}
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Role Delegation & Per-User Module Overrides */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Delegated administrator permissions
              </h3>
              <p className="text-xs text-slate-500">
                Assign permissions to delegated administrators.
              </p>
            </div>
          </div>

          {adminUsers.length === 0 ? (
            <p className="text-xs text-slate-500">
              No delegated administrators found. Create an administrator account in Accounts.
            </p>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="governance-admin-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Administrator
                </label>
                <select
                  id="governance-admin-select"
                  value={selectedAdminId}
                  onChange={(e) => setSelectedAdminId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  {adminUsers.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.email}){a.active ? '' : ' — Suspended'}
                    </option>
                  ))}
                </select>
              </div>

              {selectedAdmin && (
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {PERMISSION_CATALOG.map((perm) => {
                    const granted = selectedAdmin.delegatedPermissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={granted}
                          disabled={busy}
                          onChange={() => toggleAdminPermission(perm.key)}
                          className="mt-0.5 rounded border-slate-300 text-pearl-800"
                        />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                            <span>{perm.label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-500">
                              {getStatusLabel(perm.category)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">{perm.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Staff module overrides
              </h3>
              <p className="text-xs text-slate-500">
                Override module access for a staff member.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="governance-staff-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Staff member
            </label>
            <select
              id="governance-staff-select"
              value={selectedOverrideStaffId}
              onChange={(e) => setSelectedOverrideStaffId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              {nonSuperStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({getRoleDisplayLabel(s.role, s.isSuperAdmin)}) — {s.email}
                </option>
              ))}
            </select>
          </div>

          {overrideStaff && (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {modules.map((m) => {
                const ov = overrideStaff.moduleOverrides[m.moduleKey];
                const mode = ov === true ? 'ALLOW' : ov === false ? 'DENY' : 'DEFAULT';
                return (
                  <div
                    key={m.moduleKey}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {m.label}
                    </span>
                    <div className="flex items-center gap-1">
                      {(['DEFAULT', 'ALLOW', 'DENY'] as const).map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          disabled={busy}
                          aria-pressed={mode === choice}
                          onClick={() => setStaffOverride(m.moduleKey, choice)}
                          className={`px-2 py-1 rounded text-[11px] font-semibold border ${
                            mode === choice
                              ? choice === 'ALLOW'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : choice === 'DENY'
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-pearl-800 text-white border-pearl-800'
                              : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {choice === 'DEFAULT' ? 'Default' : choice === 'ALLOW' ? 'Allow' : 'Deny'}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. School Departments Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Building className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Departments ({departments.length})
            </h3>
            <p className="text-xs text-slate-500">
              Manage departments, heads of department, and assignments.
            </p>
          </div>
        </div>

        <form onSubmit={saveDepartment} className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
          <div>
            <label
              htmlFor="dept-name-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Department name
            </label>
            <input
              id="dept-name-input"
              type="text"
              required
              placeholder="e.g. Sciences"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="dept-code-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Code
            </label>
            <input
              id="dept-code-input"
              type="text"
              placeholder="e.g. SCI"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="dept-category-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Category
            </label>
            <select
              id="dept-category-select"
              value={deptCategory}
              onChange={(e) => setDeptCategory(e.target.value as 'ACADEMIC' | 'NON_TEACHING' | 'ADMINISTRATION')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="ACADEMIC">Academic</option>
              <option value="NON_TEACHING">Non-teaching and welfare</option>
              <option value="ADMINISTRATION">Administration and bursary</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="dept-head-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Head of department
            </label>
            <select
              id="dept-head-select"
              value={deptHeadId}
              onChange={(e) => setDeptHeadId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="">None assigned (optional)</option>
              {staff
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({getRoleDisplayLabel(s.role, s.isSuperAdmin)})
                  </option>
                ))}
            </select>
          </div>

          <div className="md:col-span-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                Class arms ({deptArmIds.length} selected)
              </div>
              <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5">
                {classArms.map((a) => {
                  const checked = deptArmIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={checked}
                      onClick={() =>
                        setDeptArmIds((prev) =>
                          checked ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                        )
                      }
                      className={`px-2 py-0.5 rounded border text-[11px] ${
                        checked
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                Subjects ({deptSubjectIds.length} selected)
              </div>
              <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5">
                {subjects.map((sub) => {
                  const checked = deptSubjectIds.includes(sub.id);
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-pressed={checked}
                      onClick={() =>
                        setDeptSubjectIds((prev) =>
                          checked ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                        )
                      }
                      className={`px-2 py-0.5 rounded border text-[11px] ${
                        checked
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                Staff ({deptStaffIds.length} selected)
              </div>
              <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5">
                {staff.map((st) => {
                  const checked = deptStaffIds.includes(st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={checked}
                      onClick={() =>
                        setDeptStaffIds((prev) =>
                          checked ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                        )
                      }
                      className={`px-2 py-0.5 rounded border text-[11px] ${
                        checked
                          ? 'bg-pearl-800 text-white border-pearl-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {st.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="md:col-span-4 flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingDeptId ? 'Save changes' : 'Create department'}
            </button>
            {editingDeptId && (
              <button
                type="button"
                onClick={resetDeptForm}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {departments.map((d) => (
            <div
              key={d.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                    {d.name} {d.code ? `(${d.code})` : ''}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {DEPT_CATEGORY_LABELS[d.category] ?? getStatusLabel(d.category)} &bull; Head: {d.headStaff?.name ?? 'Unassigned'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEditDept(d)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-semibold"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteDept(d)}
                    aria-label={`Delete ${d.name}`}
                    className="p-1 rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>{pluralise(d.classArms.length, 'class arm')}</span>
                <span>&bull; {pluralise(d.subjects.length, 'subject')}</span>
                <span>&bull; {d.staff.length} staff</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {pendingDeleteDept && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dept-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h3 id="delete-dept-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Delete department
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Delete &ldquo;{pendingDeleteDept.name}&rdquo;? Assigned class arms, subjects, and staff will become unassigned.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingDeleteDept(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmDeleteDepartment}
                className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {busy ? 'Deleting...' : 'Delete department'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
