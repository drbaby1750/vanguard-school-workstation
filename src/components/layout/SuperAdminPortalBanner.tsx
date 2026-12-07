'use client';

import React, { useId } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Crown } from 'lucide-react';

interface SelectorOption {
  id: string;
  label: string;
}

export function SuperAdminPortalBanner({
  portalLabel,
  selectorLabel,
  selectorParamName,
  options,
  selectedId,
  basePath,
}: {
  portalLabel: string;
  selectorLabel?: string;
  selectorParamName?: string;
  options?: SelectorOption[];
  selectedId?: string;
  basePath?: string;
}) {
  const router = useRouter();
  const selectId = useId();

  return (
    <div className="no-print mb-5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div
          className="h-8 w-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0"
          aria-hidden="true"
        >
          <Crown className="h-4 w-4" />
        </div>
        <div className="text-xs font-semibold text-amber-950 dark:text-amber-200">
          Super Admin view — {portalLabel}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {selectorLabel && selectorParamName && basePath && options && options.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-200">
            <label htmlFor={selectId}>{selectorLabel}</label>
            <select
              id={selectId}
              value={selectedId ?? options[0]?.id ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                router.push(
                  val
                    ? `${basePath}?${selectorParamName}=${encodeURIComponent(val)}`
                    : basePath
                );
              }}
              className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <Link
          href="/dashboard/admin/super-admin"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Super Admin Hub
        </Link>
      </div>
    </div>
  );
}
