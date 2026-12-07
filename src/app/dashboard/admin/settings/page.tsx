'use client';

import React, { useEffect, useState } from 'react';
import { DashboardShell } from '@/components/layout/DashboardShell';

export default function AdminSettingsPage() {
  const [name, setName] = useState('The Vanguard School Work Station');
  const [code, setCode] = useState('VSW');
  const [address, setAddress] = useState('');
  const [caWeight, setCaWeight] = useState(40);
  const [examWeight, setExamWeight] = useState(60);
  const [userName, setUserName] = useState('Administrator');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [meRes, settingsRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/admin/academics/settings'),
      ]);
      if (meRes.ok) {
        const me = await meRes.json();
        if (me.user?.name) setUserName(me.user.name);
      }
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        if (data.school) {
          setName(data.school.name);
          setCode(data.school.code);
          setAddress(data.school.address);
          setCaWeight(data.school.caWeight);
          setExamWeight(data.school.examWeight);
        }
      }
    }
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/admin/academics/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          code,
          address,
          caWeight: Number(caWeight),
          examWeight: Number(examWeight),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Unable to save school settings.');
      } else {
        setMessage('School settings updated.');
      }
    } catch {
      setError('Unable to save settings. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell
      role="ADMIN"
      userName={userName}
      schoolName={name}
      title="School Settings"
      subtitle="School profile and grading weights."
    >
      <form
        onSubmit={handleSubmit}
        className="max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}
        {message && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300"
          >
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="school-name"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              School name
            </label>
            <input
              id="school-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="school-code"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              School code
            </label>
            <input
              id="school-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="school-address"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Campus address
          </label>
          <input
            id="school-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div>
            <label
              htmlFor="ca-weight"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Continuous assessment weight (%)
            </label>
            <input
              id="ca-weight"
              type="number"
              min={0}
              max={100}
              value={caWeight}
              onChange={(e) => {
                const v = Number(e.target.value);
                setCaWeight(v);
                setExamWeight(Math.max(0, 100 - v));
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="exam-weight"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Examination weight (%)
            </label>
            <input
              id="exam-weight"
              type="number"
              min={0}
              max={100}
              value={examWeight}
              onChange={(e) => {
                const v = Number(e.target.value);
                setExamWeight(v);
                setCaWeight(Math.max(0, 100 - v));
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </form>
    </DashboardShell>
  );
}
