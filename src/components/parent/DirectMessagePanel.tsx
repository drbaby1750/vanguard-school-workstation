'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Check,
  CheckCheck,
  Eye,
  MessageSquare,
  Send,
  Shield,
  X,
} from 'lucide-react';
import { formatDisplayDateTime, getRoleDisplayLabel } from '@/lib/ui-badges';

interface MessageItem {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  recipientId: string;
  recipientName: string;
  recipientRole: string;
  subject: string | null;
  body: string;
  read: boolean;
  createdAt: string;
}

interface ContactItem {
  id: string;
  name: string;
  role: string;
  jobTitle?: string | null;
  email: string;
}

export function DirectMessagePanel() {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [viewMode, setViewMode] = useState<'PERSONAL' | 'SCHOOL_OVERSIGHT'>('PERSONAL');
  const [unreadCount, setUnreadCount] = useState(0);
  const [recipientId, setRecipientId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [openedMessage, setOpenedMessage] = useState<MessageItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async (mode = viewMode) => {
    const query = mode === 'SCHOOL_OVERSIGHT' ? '?scope=school' : '';
    const res = await fetch(`/api/messages${query}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setMessages(data.messages ?? []);
      setContacts(data.contacts ?? []);
      if (typeof data.currentUserId === 'string') {
        setCurrentUserId(data.currentUserId);
      }
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    }
  }, [viewMode]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadMessages(viewMode);
    });

    const onSync = () => {
      if (active) void loadMessages(viewMode);
    };
    window.addEventListener('pv:messages-sync', onSync);

    return () => {
      active = false;
      window.removeEventListener('pv:messages-sync', onSync);
    };
  }, [loadMessages, viewMode]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientId) {
      setError('Please select the exact intended recipient before sending.');
      return;
    }
    if (!body.trim()) return;
    setSending(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId, subject, body }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Could not send message.');
      } else if (data?.message) {
        setMessages((prev) => [data.message, ...prev]);
        setSubject('');
        setBody('');
        setNotice(
          `Message delivered to ${data.message.recipientName} (${getRoleDisplayLabel(data.message.recipientRole)}).`
        );
        window.dispatchEvent(new Event('pv:notifications-refresh'));
      }
    } finally {
      setSending(false);
    }
  };

  const openMessageModal = async (msg: MessageItem) => {
    setError(null);
    const res = await fetch(`/api/messages/${msg.id}`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error || 'You do not have permission to open this message.');
      return;
    }
    const opened: MessageItem = data.message;
    setOpenedMessage(opened);
    if (msg.recipientId === currentUserId && !msg.read) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, read: true } : m))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event('pv:notifications-refresh'));
    }
  };

  const markMessageRead = async (messageId: string) => {
    const res = await fetch('/api/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId }),
    });
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, read: true } : m))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event('pv:notifications-refresh'));
    }
  };

  const markAllRead = async () => {
    const res = await fetch('/api/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.recipientId === currentUserId ? { ...m, read: true } : m))
      );
      setUnreadCount(0);
      window.dispatchEvent(new Event('pv:notifications-refresh'));
    }
  };

  return (
    <section
      id="messages"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 scroll-mt-20"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Direct messages
          </h2>
          {unreadCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 text-[11px] font-bold tabular-nums">
              <BellRing className="h-3 w-3" aria-hidden="true" />
              {unreadCount} unread
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={viewMode === 'PERSONAL'}
                onClick={() => setViewMode('PERSONAL')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  viewMode === 'PERSONAL'
                    ? 'bg-pearl-800 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                My messages
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'SCHOOL_OVERSIGHT'}
                onClick={() => setViewMode('SCHOOL_OVERSIGHT')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold ${
                  viewMode === 'SCHOOL_OVERSIGHT'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Shield className="h-3 w-3" aria-hidden="true" />
                School oversight
              </button>
            </div>
          )}

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <CheckCheck className="h-3.5 w-3.5 text-pearl-700 dark:text-pearl-300" aria-hidden="true" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={handleSend} className="space-y-3">
          <div>
            <label
              htmlFor="dm-recipient"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Recipient
            </label>
            <select
              id="dm-recipient"
              required
              value={recipientId}
              onChange={(e) => setRecipientId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">Select recipient...</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({getRoleDisplayLabel(c.role)}
                  {c.jobTitle ? ` — ${c.jobTitle}` : ''}) • {c.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dm-subject"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Subject (optional)
            </label>
            <input
              id="dm-subject"
              type="text"
              placeholder="Subject..."
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="dm-body"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Message
            </label>
            <textarea
              id="dm-body"
              rows={3}
              required
              placeholder="Write a message..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={sending || !recipientId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-60 text-white text-xs font-semibold"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {sending ? 'Sending...' : 'Send message'}
          </button>
        </form>

        <div className="lg:col-span-2 space-y-2.5 max-h-72 overflow-y-auto">
          {messages.length === 0 ? (
            <p className="text-xs text-slate-500">No messages yet.</p>
          ) : (
            messages.map((m) => {
              const isIncomingUnread = m.recipientId === currentUserId && !m.read;
              const isDirectedToMe = m.recipientId === currentUserId;
              return (
                <div
                  key={m.id}
                  className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                    isIncomingUnread
                      ? 'border-pearl-400 dark:border-pearl-700 bg-pearl-50/70 dark:bg-pearl-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {isIncomingUnread && (
                        <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                          New
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-[10px] font-semibold">
                        {isDirectedToMe
                          ? 'Inbox'
                          : m.senderId === currentUserId
                            ? 'Sent'
                            : 'Oversight'}
                      </span>
                      <strong className="text-slate-800 dark:text-slate-200">
                        {m.senderName} ({getRoleDisplayLabel(m.senderRole)})
                      </strong>
                      <ArrowRight className="h-3 w-3 inline text-slate-400" aria-hidden="true" />
                      <span>
                        {m.recipientName} ({getRoleDisplayLabel(m.recipientRole)})
                      </span>
                    </span>
                    <span className="tabular-nums">{formatDisplayDateTime(m.createdAt)}</span>
                  </div>
                  {m.subject && (
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {m.subject}
                    </div>
                  )}
                  <p className="text-slate-700 dark:text-slate-300 line-clamp-2">{m.body}</p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openMessageModal(m)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-pearl-300 dark:border-pearl-700 text-pearl-800 dark:text-pearl-300 text-[11px] font-semibold hover:bg-pearl-50 dark:hover:bg-pearl-950/40"
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      Open message
                    </button>
                    {isIncomingUnread && (
                      <button
                        type="button"
                        onClick={() => markMessageRead(m.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-pearl-800 text-white text-[11px] font-semibold"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {openedMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setOpenedMessage(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 id="dm-dialog-title" className="text-sm font-bold text-slate-900 dark:text-white">
                  {openedMessage.subject || 'Direct message'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1">
                  From <strong>{openedMessage.senderName}</strong> ({getRoleDisplayLabel(openedMessage.senderRole)})
                  <ArrowRight className="h-3 w-3 inline text-slate-400" aria-hidden="true" />
                  <strong>{openedMessage.recipientName}</strong> ({getRoleDisplayLabel(openedMessage.recipientRole)})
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
            <div className="p-5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-[60vh] overflow-y-auto">
              {openedMessage.body}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span className="tabular-nums">{formatDisplayDateTime(openedMessage.createdAt)}</span>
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
    </section>
  );
}
