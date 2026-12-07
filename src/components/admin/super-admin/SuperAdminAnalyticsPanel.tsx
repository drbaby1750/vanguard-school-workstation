'use client';

import React from 'react';
import { Download, Printer } from 'lucide-react';
import { formatDisplayDate, formatNairaFromKobo, getStatusLabel } from '@/lib/ui-badges';
import type { SuperAdminOverviewPayload } from './types';

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function SuperAdminAnalyticsPanel({
  overview,
  selectedSessionId,
  selectedTermId,
  onFilterChange,
}: {
  overview: SuperAdminOverviewPayload;
  selectedSessionId: string;
  selectedTermId: string;
  onFilterChange: (sessionId: string, termId: string) => void;
}) {
  const { analytics, sessions, terms, school } = overview;

  const exportAnalyticsCsv = () => {
    const lines: string[] = [];
    lines.push('SECTION,LABEL,METRIC_1,METRIC_2,METRIC_3,METRIC_4');

    for (const row of analytics.academicsByClassArm) {
      lines.push(
        [
          'ACADEMICS_BY_ARM',
          row.classArmLabel,
          `Avg=${row.averagePercentage}%`,
          `Entries=${row.entries}`,
          `Published=${row.publishedEntries}`,
          JSON.stringify(row.gradeDistribution),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    for (const row of analytics.feesByTerm) {
      lines.push(
        [
          'FEES_BY_TERM',
          `${row.termLabel} (${row.sessionLabel})`,
          `Invoices=${row.invoiceCount}`,
          `BilledNaira=${row.billedKobo / 100}`,
          `CollectedNaira=${row.collectedKobo / 100}`,
          `Rate=${row.collectionRatePct}%`,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    for (const row of analytics.attendance7dByDay) {
      lines.push(
        [
          'ATTENDANCE_7D',
          row.date,
          `Present=${row.present}`,
          `Absent=${row.absent}`,
          `Late=${row.late}`,
          `Total=${row.total}`,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    for (const row of analytics.boardingByHouse) {
      lines.push(
        [
          'BOARDING_HOUSE',
          row.houseName,
          `Boarders=${row.assignedBoarders}`,
          `Staff=${row.assignedStaff}`,
          `OverdueExeats=${row.overdueExeats}`,
          '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `school-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="analytics-session"
              className="block text-[11px] font-semibold text-slate-500 mb-1"
            >
              Academic session
            </label>
            <select
              id="analytics-session"
              value={selectedSessionId}
              onChange={(e) => onFilterChange(e.target.value, '')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">All sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="analytics-term"
              className="block text-[11px] font-semibold text-slate-500 mb-1"
            >
              Term
            </label>
            <select
              id="analytics-term"
              value={selectedTermId}
              onChange={(e) => onFilterChange(selectedSessionId, e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">Latest term</option>
              {terms
                .filter((t) => !selectedSessionId || t.sessionId === selectedSessionId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} ({t.sessionLabel})
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportAnalyticsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print report
          </button>
        </div>
      </div>

      {/* Academic Performance by Class Arm */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Academic performance &amp; published results
          </h3>
          <span className="text-xs text-slate-500">
            {school?.caWeight ?? 40}% CA / {school?.examWeight ?? 60}% Exam
          </span>
        </div>
        {analytics.academicsByClassArm.length === 0 ? (
          <p className="text-xs text-slate-500">No scores recorded for the selected term.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-4 py-2.5">Class arm</th>
                  <th className="px-4 py-2.5">Mean score</th>
                  <th className="px-4 py-2.5">Published</th>
                  <th className="px-4 py-2.5">Grade distribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {analytics.academicsByClassArm.map((arm) => (
                  <tr key={arm.classArmId}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {arm.classArmLabel}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{arm.averagePercentage}%</span>
                        <div className="w-24 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-pearl-700"
                            style={{ width: `${Math.min(100, arm.averagePercentage)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {arm.publishedEntries} / {arm.entries}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(arm.gradeDistribution).map(([grade, count]) => (
                          <span
                            key={grade}
                            className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold"
                          >
                            {grade}: {count}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Finance & Attendance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Fee Billing &amp; Collection Rate by Term
          </h3>
          {analytics.feesByTerm.length === 0 ? (
            <p className="text-xs text-slate-500">No fee invoices found.</p>
          ) : (
            <div className="space-y-3">
              {analytics.feesByTerm.map((row) => (
                <div
                  key={row.termId}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {row.termLabel} ({row.sessionLabel}) &bull; {row.invoiceCount} invoices
                    </span>
                    <span className="text-pearl-700 dark:text-pearl-300">
                      {row.collectionRatePct}% collected
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600"
                      style={{ width: `${Math.min(100, row.collectionRatePct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Billed: {formatNairaFromKobo(row.billedKobo)}</span>
                    <span>Collected: {formatNairaFromKobo(row.collectedKobo)}</span>
                    <span>Arrears: {formatNairaFromKobo(row.outstandingKobo)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            7-Day Attendance Activity (Classroom &amp; Boarding)
          </h3>
          {analytics.attendance7dByDay.length === 0 ? (
            <p className="text-xs text-slate-500">No attendance logged in the past 7 days.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {analytics.attendance7dByDay.map((d) => {
                const rate = d.total > 0 ? Math.round((d.present / d.total) * 100) : 0;
                return (
                  <div
                    key={d.date}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{formatDisplayDate(d.date)}</span>
                      <span>
                        {d.present} present &bull; {d.late} late &bull; {d.absent} absent ({rate}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${rate}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Boarding & Welfare/Conduct */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Boarding houses &amp; exeats
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {analytics.boardingByHouse.map((h) => (
              <div key={h.houseId} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {h.houseName}
                  </span>
                  <span className="text-slate-500 ml-2">
                    ({h.assignedStaff} house staff)
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span>{h.assignedBoarders} boarders</span>
                  {h.overdueExeats > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-semibold">
                      {h.overdueExeats} overdue
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Clinic &amp; conduct summary
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
              <div className="text-slate-500">Behaviour merits</div>
              <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {analytics.conductAndMedicalSummary.behaviorMerits}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
              <div className="text-slate-500">Demerits &amp; incidents</div>
              <div className="text-lg font-bold text-rose-700 dark:text-rose-300">
                {analytics.conductAndMedicalSummary.behaviorDemerits}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs pt-1">
            {analytics.conductAndMedicalSummary.medicalCounts.map((mc, i) => (
              <span
                key={i}
                className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-medium"
              >
                Medical {getStatusLabel(mc.polarity)} &bull; {getStatusLabel(mc.status)}: {mc._count._all}
              </span>
            ))}
            {analytics.conductAndMedicalSummary.conductCounts.map((cc, i) => (
              <span
                key={`c-${i}`}
                className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-medium"
              >
                Conduct {getStatusLabel(cc.status)}: {cc._count._all}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Class Arms Roster Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Class arms &amp; form teachers ({analytics.classArmsOverview.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 font-semibold">
              <tr>
                <th className="px-4 py-2">Class arm</th>
                <th className="px-4 py-2">Department</th>
                <th className="px-4 py-2">Form teacher</th>
                <th className="px-4 py-2">Students</th>
                <th className="px-4 py-2">Subjects</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {analytics.classArmsOverview.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2 font-semibold">{c.label}</td>
                  <td className="px-4 py-2 text-slate-500">{c.departmentName ?? 'Unassigned'}</td>
                  <td className="px-4 py-2">{c.formTeacherName ?? 'Unassigned'}</td>
                  <td className="px-4 py-2 font-semibold">{c.studentCount}</td>
                  <td className="px-4 py-2">{c.subjectCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
