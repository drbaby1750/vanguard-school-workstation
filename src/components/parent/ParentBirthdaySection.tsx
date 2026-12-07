'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Cake, Download, Megaphone, ShieldCheck } from 'lucide-react';

interface GuardianPrefs {
  birthdayOptIn: boolean;
  birthdayAnnouncementOptIn: boolean;
  birthdayChannelPref: string;
}

interface ParentWardPref {
  id: string;
  firstName: string;
  lastName: string;
  allowBirthdayNotice: boolean;
  classArm: { label: string };
}

interface WardBirthdayCard {
  id: string;
  studentId: string | null;
  celebrationYear: number;
  templateName: string;
  recipientDisplayName: string;
  headline: string;
  messageText: string;
  signatoryName: string | null;
  signatoryTitle: string | null;
  photoUrl: string | null;
  cardAssetUrl: string | null;
  createdAt: string;
}

interface ParentAnnouncement {
  id: string;
  announcementType: string;
  title: string;
  body: string;
  celebrationDateKey: string;
}

export function ParentBirthdaySection({ studentId }: { studentId: string }) {
  const [prefs, setPrefs] = useState<GuardianPrefs | null>(null);
  const [wards, setWards] = useState<ParentWardPref[]>([]);
  const [cards, setCards] = useState<WardBirthdayCard[]>([]);
  const [announcements, setAnnouncements] = useState<ParentAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBirthdays = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/parent/birthdays?studentId=${encodeURIComponent(studentId)}`
      );
      if (res.ok) {
        const json = await res.json();
        setPrefs(json.preferences ?? null);
        setWards(json.wards ?? []);
        setCards(json.cards ?? []);
        setAnnouncements(json.announcements ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadBirthdays();
    });
    return () => {
      active = false;
    };
  }, [loadBirthdays]);

  const updatePreference = async (payload: Record<string, unknown>) => {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/parent/birthdays', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Could not update birthday preferences.');
      } else {
        setNotice('Birthday communication preferences updated.');
        await loadBirthdays();
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-xs text-slate-500">
        Loading birthday preferences &amp; keepsake cards...
      </div>
    );
  }

  const activeWard = wards.find((w) => w.id === studentId) ?? wards[0];

  return (
    <div className="space-y-6">
      {/* Communication Preferences */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
              Birthday communication &amp; privacy
            </h3>
            <p className="text-xs text-slate-500">
              Choose whether your family receives birthday greetings and internal spotlights. Birth years are never published.
            </p>
          </div>
          {notice && (
            <span role="status" className="text-xs font-semibold text-emerald-700">
              {notice}
            </span>
          )}
          {error && (
            <span role="alert" className="text-xs font-semibold text-red-700">
              {error}
            </span>
          )}
        </div>

        {prefs && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label
              htmlFor="bday-opt-in"
              className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <input
                id="bday-opt-in"
                type="checkbox"
                disabled={saving}
                checked={prefs.birthdayOptIn}
                onChange={(e) => updatePreference({ birthdayOptIn: e.target.checked })}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Receive birthday greetings &amp; cards
                </div>
                <div className="text-[11px] text-slate-500">
                  Allow school administrators to send birthday wishes for your child via in-app messages.
                </div>
              </div>
            </label>

            <label
              htmlFor="bday-spotlight-opt-in"
              className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
            >
              <input
                id="bday-spotlight-opt-in"
                type="checkbox"
                disabled={saving}
                checked={prefs.birthdayAnnouncementOptIn}
                onChange={(e) =>
                  updatePreference({ birthdayAnnouncementOptIn: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Include child in internal spotlights
                </div>
                <div className="text-[11px] text-slate-500">
                  Allow name and class mention in approved school birthday notices (day and month only).
                </div>
              </div>
            </label>

            {activeWard && (
              <label
                htmlFor="bday-child-opt-in"
                className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 md:col-span-2"
              >
                <input
                  id="bday-child-opt-in"
                  type="checkbox"
                  disabled={saving}
                  checked={activeWard.allowBirthdayNotice}
                  onChange={(e) =>
                    updatePreference({
                      studentId: activeWard.id,
                      allowBirthdayNotice: e.target.checked,
                    })
                  }
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Enable birthday notices for {activeWard.firstName} {activeWard.lastName} ({activeWard.classArm.label})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Per-student opt-in used for birthday reminders and class notices.
                  </div>
                </div>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Child Birthday Cards */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 tabular-nums">
          <Cake className="h-4 w-4 text-amber-600" aria-hidden="true" />
          Birthday cards ({cards.length})
        </h3>
        {cards.length === 0 ? (
          <p className="text-xs text-slate-500">No birthday cards generated for this child yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cards.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{c.headline}</span>
                  <span className="text-[11px] text-slate-500 tabular-nums">{c.celebrationYear}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{c.messageText}</p>
                <div className="flex items-center justify-between pt-2 text-[11px] text-slate-500">
                  <span>{c.signatoryName || c.templateName}</span>
                  {c.cardAssetUrl && (
                    <a
                      href={c.cardAssetUrl}
                      download={`${c.recipientDisplayName.replace(/\s+/g, '-')}-birthday-card.svg`}
                      className="inline-flex items-center gap-1 font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download SVG card
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* School Birthday Announcements */}
      {announcements.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
            Birthday spotlights
          </h3>
          <div className="space-y-2.5">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
              >
                <div className="font-bold text-slate-900 dark:text-white">{a.title}</div>
                <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
