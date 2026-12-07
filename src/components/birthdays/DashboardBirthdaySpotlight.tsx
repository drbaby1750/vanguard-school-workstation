'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Cake, Sparkles } from 'lucide-react';

interface FeedSpotlight {
  id: string;
  personType: 'STUDENT' | 'STAFF';
  displayName: string;
  subtitle: string;
  dateLabel: string;
  daysUntil: number;
  isToday: boolean;
}

interface FeedAnnouncement {
  id: string;
  announcementType: string;
  title: string;
  body: string;
  celebrationDateKey: string;
}

export function DashboardBirthdaySpotlight({
  adminManageHref,
}: {
  adminManageHref?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [spotlights, setSpotlights] = useState<FeedSpotlight[]>([]);
  const [announcements, setAnnouncements] = useState<FeedAnnouncement[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/birthdays/feed')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        setVisible(Boolean(json.visible));
        setSpotlights(json.spotlights ?? []);
        setAnnouncements(json.announcements ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!visible || (spotlights.length === 0 && announcements.length === 0)) {
    return null;
  }

  return (
    <section className="bg-gradient-to-r from-amber-50 via-white to-pearl-50 dark:from-amber-950/20 dark:via-slate-900 dark:to-pearl-950/20 border border-amber-200 dark:border-amber-800/60 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Cake className="h-4 w-4 text-amber-600" aria-hidden="true" />
          Upcoming birthdays
        </h2>
        {adminManageHref && (
          <Link
            href={adminManageHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            Manage birthdays
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {spotlights.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {spotlights.slice(0, 8).map((s) => (
            <div
              key={`${s.personType}:${s.id}`}
              className={`px-3 py-2 rounded-lg border text-xs ${
                s.isToday
                  ? 'bg-amber-100/80 dark:bg-amber-900/40 border-amber-300 dark:border-amber-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                {s.isToday && <Sparkles className="h-3 w-3 text-amber-600" aria-hidden="true" />}
                {s.displayName}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                {s.subtitle} &bull; {s.dateLabel} ({s.isToday ? 'Today' : `in ${s.daysUntil}d`})
              </div>
            </div>
          ))}
        </div>
      )}

      {announcements.length > 0 && (
        <div className="space-y-2">
          {announcements.slice(0, 2).map((a) => (
            <div
              key={a.id}
              className="p-3 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
            >
              <div className="font-bold text-slate-900 dark:text-white">{a.title}</div>
              <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{a.body}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
