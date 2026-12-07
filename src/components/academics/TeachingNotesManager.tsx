'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';

interface TeachingNoteItem {
  id: string;
  title: string;
  topic: string;
  content: string;
  status: string;
  updatedAt: string;
  term: { id: string; label: string };
  teacher: { id: string; name: string };
  classArmSubject: {
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
  };
}

export function TeachingNotesManager({
  initialNotes,
  subjectAssignments,
  terms,
}: {
  initialNotes: TeachingNoteItem[];
  subjectAssignments: Array<{
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
  }>;
  terms: Array<{ id: string; label: string; session: { label: string } }>;
}) {
  const [notes, setNotes] = useState<TeachingNoteItem[]>(initialNotes);
  const [classArmSubjectId, setClassArmSubjectId] = useState(
    subjectAssignments[0]?.id ?? ''
  );
  const [termId, setTermId] = useState(terms[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteNote, setPendingDeleteNote] = useState<TeachingNoteItem | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !topic.trim() || !content.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/teaching-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          topic,
          content,
          termId,
          classArmSubjectId,
          status: 'PUBLISHED',
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.note) {
        setNotes((prev) => [data.note, ...prev]);
        setTitle('');
        setTopic('');
        setContent('');
      } else {
        setError(data?.error || 'Could not save lesson note.');
      }
    } catch {
      setError('Could not connect while saving lesson note.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteNote = async () => {
    if (!pendingDeleteNote) return;
    const target = pendingDeleteNote;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/teaching-notes/${target.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setNotes((prev) => prev.filter((n) => n.id !== target.id));
        setPendingDeleteNote(null);
      } else {
        setError(data?.error || 'Could not delete lesson note.');
      }
    } catch {
      setError('Could not connect while deleting lesson note.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
      >
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Create lesson note
        </h2>

        {error && (
          <div
            role="alert"
            className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="note-subject-select"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Class arm and subject
          </label>
          <select
            id="note-subject-select"
            value={classArmSubjectId}
            onChange={(e) => setClassArmSubjectId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {subjectAssignments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.classArm.label} — {s.subject.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="note-term-select"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Term
          </label>
          <select
            id="note-term-select"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.session.label})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="note-title-input"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Week or lesson title
          </label>
          <input
            id="note-title-input"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Week 4: Quadratic equations"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="note-topic-input"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Topic
          </label>
          <input
            id="note-topic-input"
            type="text"
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Quadratic equations"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="note-content-textarea"
            className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
          >
            Lesson content
          </label>
          <textarea
            id="note-content-textarea"
            rows={6}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write structured lesson notes (used to generate exam questions)..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving || subjectAssignments.length === 0}
          className="w-full py-2.5 px-4 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Publish lesson note'}
        </button>
      </form>

      <div className="lg:col-span-2 space-y-4">
        {notes.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-xs text-slate-500">
            No lesson notes created yet.
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200">
                    {note.classArmSubject.classArm.label} &bull;{' '}
                    {note.classArmSubject.subject.name}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                    {note.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Topic: {note.topic} &bull; {note.term.label}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPendingDeleteNote(note)}
                  aria-label={`Delete ${note.title}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                {note.content}
              </p>
            </div>
          ))
        )}
      </div>

      {pendingDeleteNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-note-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <h3 id="delete-note-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Delete lesson note?
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Delete &ldquo;{pendingDeleteNote.title}&rdquo;? This cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setPendingDeleteNote(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={confirmDeleteNote}
                className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {saving ? 'Deleting...' : 'Delete note'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
