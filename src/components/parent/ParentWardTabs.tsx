'use client';

import React from 'react';
import { GraduationCap } from 'lucide-react';

export interface WardTabItem {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  isBoarder: boolean;
  classArm: { label: string };
}

export function ParentWardTabs({
  wards,
  selectedWardId,
  onSelectWard,
}: {
  wards: WardTabItem[];
  selectedWardId: string;
  onSelectWard: (id: string) => void;
}) {
  if (wards.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label="Children"
      className="flex flex-wrap items-center gap-2"
    >
      {wards.map((ward) => {
        const active = ward.id === selectedWardId;
        return (
          <button
            key={ward.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectWard(ward.id)}
            className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
              active
                ? 'bg-pearl-800 text-white border-pearl-800 shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-pearl-500'
            }`}
          >
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            <span>
              {ward.firstName} {ward.lastName}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] ${
                active
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
              }`}
            >
              {ward.classArm.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
