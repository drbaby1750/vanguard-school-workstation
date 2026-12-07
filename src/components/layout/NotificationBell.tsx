'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  MailOpen,
  X,
} from 'lucide-react';
import { formatDisplayDateTime, getRoleDisplayLabel } from '@/lib/ui-badges';

interface NotificationItem {
  id: string;
  type: 'DIRECT_MESSAGE';
  senderName: string;
  senderRole: string;
  subject: string | null;
  preview: string;
  body: string;
  read: boolean;
  createdAt: string;
}

interface OpenedMessage {
  id: string;
  senderName: string;
  senderRole: string;
  recipientName: string;
  recipientRole: string;
  subject: string | null;
  body: string;
  read: boolean;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [inboxHref, setInboxHref] = useState('/dashboard/admin#messages');
  const [openedMessage, setOpenedMessage] = useState<OpenedMessage | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
      if (typeof data.inboxHref === 'string') {
        setInboxHref(data.inboxHref);
      }
    } catch {
      // ignore transient offline fetch failures
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadNotifications();
    });

    const interval = window.setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        void loadNotifications();
      }
    }, 30000);

    const onRefresh = () => {
      if (active) void loadNotifications();
    };

    window.addEventListener('focus', onRefresh);
    window.addEventListener('pv:notifications-refresh', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('pv:notifications-refresh', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open && !openedMessage) return;
    const onPointerDown = (e: MouseEvent) => {
      if (open && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setOpenedMessage(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, openedMessage]);

  const markRead = async (notificationId: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId }),
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications((prev) =>
          prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
        );
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        }
        window.dispatchEvent(new Event('pv:messages-sync'));
      }
    } finally {
      setBusy(false);
    }
  };

  const openNotificationDetail = async (n: NotificationItem) => {
    setBusy(true);
    setOpenError(null);
    try {
      const res = await fetch(`/api/messages/${n.id}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setOpenError(data?.error || 'You cannot open this message.');
        return;
      }
      setOpenedMessage(data.message);
      setOpen(false);
      if (!n.read) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
        window.dispatchEvent(new Event('pv:messages-sync'));
      }
    } finally {
      setBusy(false);
    }
  };

  const markAllRead = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        setUnreadCount(0);
        window.dispatchEvent(new Event('pv:messages-sync'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) void loadNotifications();
          }}
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
          aria-expanded={open}
          className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div
            role="dialog"
            aria-labelledby="pv-notifications-title"
            className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-16 sm:top-full sm:mt-2 w-auto sm:w-96 max-h-[75vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden z-50"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
                <span
                  id="pv-notifications-title"
                  className="text-xs font-bold text-slate-900 dark:text-white"
                >
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 text-[10px] font-bold">
                    {unreadCount} unread
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-pearl-700 dark:text-pearl-300 hover:underline disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              )}
            </div>

            {openError && (
              <div
                role="alert"
                className="px-4 py-2 bg-red-50 dark:bg-red-950/40 text-[11px] text-red-700 dark:text-red-300 border-b border-red-200 dark:border-red-900"
              >
                {openError}
              </div>
            )}

            <div className="overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 flex-1">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 space-y-1.5">
                  <MailOpen className="h-6 w-6 mx-auto text-slate-400" aria-hidden="true" />
                  <div>No notifications yet.</div>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3.5 text-xs space-y-1.5 transition-colors ${
                      n.read
                        ? 'bg-white dark:bg-slate-900'
                        : 'bg-pearl-50/70 dark:bg-pearl-950/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!n.read && (
                          <span
                            aria-label="Unread"
                            className="h-2 w-2 rounded-full bg-red-600 shrink-0"
                          />
                        )}
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {n.senderName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                          {getRoleDisplayLabel(n.senderRole)}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                        {formatDisplayDateTime(n.createdAt)}
                      </span>
                    </div>

                    {n.subject && (
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {n.subject}
                      </div>
                    )}

                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {n.preview}
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openNotificationDetail(n)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-pearl-700 dark:text-pearl-300 hover:underline disabled:opacity-50"
                      >
                        Open message
                      </button>

                      {!n.read ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => markRead(n.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Mark read
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400">Read</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between text-xs">
              <Link
                href={inboxHref}
                onClick={() => setOpen(false)}
                className="font-semibold text-pearl-700 dark:text-pearl-300 hover:underline inline-flex items-center gap-1"
              >
                Open messages
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Opened Notification Message Reader Modal */}
      {openedMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pv-opened-message-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setOpenedMessage(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3
                  id="pv-opened-message-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {openedMessage.subject || 'Direct message'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  From <strong>{openedMessage.senderName}</strong> ({getRoleDisplayLabel(openedMessage.senderRole)}) &bull;{' '}
                  {formatDisplayDateTime(openedMessage.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenedMessage(null)}
                aria-label="Close message"
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-[55vh] overflow-y-auto">
              {openedMessage.body}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/40">
              <Link
                href={inboxHref}
                onClick={() => setOpenedMessage(null)}
                className="inline-flex items-center gap-1 font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
              >
                Open in messages
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setOpenedMessage(null)}
                className="px-3.5 py-1.5 rounded-lg bg-pearl-800 text-white font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
