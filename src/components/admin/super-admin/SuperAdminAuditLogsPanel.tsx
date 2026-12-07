'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import {
  formatDisplayDateTime,
  getAuditActionLabel,
  getRoleDisplayLabel,
} from '@/lib/ui-badges';
import type { AuditLogItem } from './types';

function escapeCsv(v: unknown): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function SuperAdminAuditLogsPanel() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (actionFilter) params.set('action', actionFilter);
      if (roleFilter) params.set('actorRole', roleFilter);
      if (search.trim()) params.set('search', search.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      params.set('limit', '150');

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs ?? []);
        setActions(data.availableActions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [actionFilter, roleFilter, search, from, to]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchLogs();
    });
    return () => {
      active = false;
    };
  }, [fetchLogs]);

  const exportCsv = () => {
    const header = 'TIMESTAMP,ACTOR_NAME,ACTOR_ROLE,ACTION,TARGET_TYPE,TARGET_ID,SUMMARY,IP_ADDRESS';
    const rows = logs.map((l) =>
      [
        l.createdAt,
        l.actorName,
        l.actorRole,
        l.action,
        l.targetType ?? '',
        l.targetId ?? '',
        l.summary,
        l.ipAddress ?? '',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label htmlFor="audit-search" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="audit-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="User, action, or summary..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 w-52"
              />
            </div>
          </div>

          <div>
            <label htmlFor="audit-action" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Action
            </label>
            <select
              id="audit-action"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All actions</option>
              {actions.map((act) => (
                <option key={act} value={act}>
                  {getAuditActionLabel(act)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="audit-role" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Role
            </label>
            <select
              id="audit-role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">All roles</option>
              <option value="ADMIN">Admin / Super Admin</option>
              <option value="TEACHER">Teacher</option>
              <option value="BOARDING_STAFF">Boarding Staff</option>
              <option value="MEDICAL_STAFF">Clinic Staff</option>
              <option value="PARENT">Parent</option>
              <option value="UNKNOWN">Failed sign-in</option>
            </select>
          </div>

          <div>
            <label htmlFor="audit-from" className="block text-[11px] font-semibold text-slate-500 mb-1">
              From
            </label>
            <input
              id="audit-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div>
            <label htmlFor="audit-to" className="block text-[11px] font-semibold text-slate-500 mb-1">
              To
            </label>
            <input
              id="audit-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white font-semibold"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">IP address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No matching activity entries found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                      {formatDisplayDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {log.actorName}
                      </div>
                      <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                        {getRoleDisplayLabel(log.actorRole, log.actorRole === 'SUPER_ADMIN')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          log.action.includes('FAILED') ||
                          log.action.includes('SUSPEND') ||
                          log.action.includes('DELETE') ||
                          log.action.includes('REJECT')
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                            : log.action.includes('APPROVE') ||
                                log.action.includes('PUBLISH') ||
                                log.action.includes('CREATE') ||
                                log.action.includes('REACTIVATE')
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {getAuditActionLabel(log.action)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      <div>{log.summary}</div>
                      {log.targetType && (
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {log.targetType}
                          {log.targetId ? `:${log.targetId}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {log.ipAddress ?? '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
