'use client';

import React, { useState } from 'react';
import { Lock, Printer, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  formatDisplayDate,
  getBankStatusBadgeClass,
  getRoleDisplayLabel,
  getStatusLabel,
  pluralise,
} from '@/lib/ui-badges';
import {
  AuthorityStampMark,
  parseStampSnapshotJson,
  type StampSnapshotView,
} from '@/components/authority-stamps/AuthorityStampMark';

interface ExamAuthorityMetaView {
  documentRef: string;
  versionNumber: number;
  status: string;
  verificationCode: string | null;
  qrSvg: string | null;
  officialSchoolName: string;
  signatoryId: string | null;
  signatoryName: string | null;
  signatoryTitle: string | null;
  approvedAt: string | null;
  stampSnapshot: StampSnapshotView | null;
}

interface QuestionBankItem {
  id: string;
  title: string;
  description: string | null;
  status: string;
  totalMarks: number;
  durationMinutes: number;
  authorityMeta?: ExamAuthorityMetaView | null;
  term: { id: string; label: string };
  createdBy: { id: string; name: string; role: string };
  classArmSubject: {
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
  };
  questions: Array<{
    id: string;
    type: string;
    questionText: string;
    optionsJson: string | null;
    correctAnswer: string | null;
    explanation: string | null;
    marks: number;
  }>;
  comments: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    message: string;
    createdAt: string;
  }>;
}

export function ExamQuestionGeneratorHub({
  initialBanks,
  subjectAssignments,
  terms,
  notes,
  role,
}: {
  initialBanks: QuestionBankItem[];
  subjectAssignments: Array<{
    id: string;
    classArm: { id: string; label: string };
    subject: { id: string; name: string; code: string | null };
  }>;
  terms: Array<{ id: string; label: string; session: { label: string } }>;
  notes: Array<{
    id: string;
    title: string;
    topic: string;
    content: string;
    classArmSubjectId: string;
    termId: string;
  }>;
  role: 'ADMIN' | 'TEACHER';
}) {
  const [banks, setBanks] = useState<QuestionBankItem[]>(initialBanks);
  const [selectedNoteId, setSelectedNoteId] = useState(notes[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [classArmSubjectId, setClassArmSubjectId] = useState(
    subjectAssignments[0]?.id ?? ''
  );
  const [termId, setTermId] = useState(terms[0]?.id ?? '');
  const [draftQuestions, setDraftQuestions] = useState<
    Array<{
      type: string;
      questionText: string;
      options: string[] | null;
      correctAnswer: string;
      explanation: string;
      marks: number;
    }>
  >([]);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printBank, setPrintBank] = useState<QuestionBankItem | null>(null);
  const [includeMarkingGuide, setIncludeMarkingGuide] = useState(false);

  const handleGenerateFromNote = async () => {
    if (!selectedNoteId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/exam-questions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonNoteId: selectedNoteId,
          mcqCount: 2,
          shortAnswerCount: 1,
          essayCount: 1,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.questions)) {
        setDraftQuestions(data.questions);
        const note = notes.find((n) => n.id === selectedNoteId);
        if (note) {
          setClassArmSubjectId(note.classArmSubjectId);
          setTermId(note.termId);
          if (!title) setTitle(`${note.topic} Examination Paper`);
        }
      } else {
        setErrorMsg(data?.error || 'Could not generate questions from this lesson note.');
      }
    } catch {
      setErrorMsg('Could not connect while generating questions.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !classArmSubjectId || !termId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/exam-questions/banks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          termId,
          classArmSubjectId,
          lessonNoteId: selectedNoteId || null,
          status: 'PENDING_REVIEW',
          questions: draftQuestions,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.bank) {
        setBanks((prev) => [data.bank, ...prev]);
        setTitle('');
        setDraftQuestions([]);
      } else {
        setErrorMsg(data?.error || 'Could not save question bank.');
      }
    } catch {
      setErrorMsg('Could not connect while saving question bank.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (bankId: string, status: string) => {
    setErrorMsg(null);
    const res = await fetch(`/api/exam-questions/banks/${bankId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.bank) {
      setBanks((prev) => prev.map((b) => (b.id === bankId ? data.bank : b)));
    } else {
      setErrorMsg(data?.error || 'Could not update question bank status.');
    }
  };

  const handleAddComment = async (bankId: string) => {
    const message = (commentMap[bankId] || '').trim();
    if (!message) return;
    setErrorMsg(null);
    const res = await fetch(`/api/exam-questions/banks/${bankId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.comment) {
      setBanks((prev) =>
        prev.map((b) =>
          b.id === bankId
            ? { ...b, comments: [...b.comments, data.comment] }
            : b
        )
      );
      setCommentMap((prev) => ({ ...prev, [bankId]: '' }));
    } else {
      setErrorMsg(data?.error || 'Could not post comment.');
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleCreateBank}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Create question bank
            </h2>
            <p className="text-xs text-slate-500">
              Draft exam questions from lesson notes or enter details below.
            </p>
          </div>
          {notes.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="eq-note-select" className="sr-only">
                Source lesson note
              </label>
              <select
                id="eq-note-select"
                value={selectedNoteId}
                onChange={(e) => setSelectedNoteId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleGenerateFromNote}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pearl-600 hover:bg-pearl-500 text-white text-xs font-semibold"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Generate questions
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="eq-title-input"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Exam paper title
            </label>
            <input
              id="eq-title-input"
              type="text"
              required
              placeholder="e.g. First term Mathematics paper"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="eq-subject-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Class arm and subject
            </label>
            <select
              id="eq-subject-select"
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
              htmlFor="eq-term-select"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Term
            </label>
            <select
              id="eq-term-select"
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
        </div>

        {draftQuestions.length > 0 && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="font-semibold">
              {pluralise(draftQuestions.length, 'draft question')}:
            </div>
            {draftQuestions.map((q, idx) => (
              <div key={idx} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <strong>
                  Q{idx + 1} ({getStatusLabel(q.type)} &bull; {pluralise(q.marks, 'mark')}):
                </strong>{' '}
                {q.questionText}
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={busy || subjectAssignments.length === 0}
          className="px-4 py-2 rounded-lg bg-pearl-800 hover:bg-pearl-700 disabled:opacity-50 text-white text-xs font-semibold"
        >
          Submit question bank
        </button>
      </form>

      <div className="space-y-4">
        {banks.map((bank) => (
          <div
            key={bank.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {bank.title}
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getBankStatusBadgeClass(
                      bank.status
                    )}`}
                  >
                    {getStatusLabel(bank.status)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {bank.classArmSubject.classArm.label} &bull;{' '}
                  {bank.classArmSubject.subject.name} &bull; {bank.term.label}{' '}
                  &bull; {pluralise(bank.totalMarks, 'mark')} ({bank.durationMinutes} mins)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {bank.status === 'APPROVED' && bank.authorityMeta?.status === 'STAMPED' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIncludeMarkingGuide(false);
                      setPrintBank(bank);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-pearl-800 hover:bg-pearl-700 text-white text-xs font-semibold"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Print exam paper
                  </button>
                )}

                {role === 'ADMIN' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(bank.id, 'APPROVED')}
                      className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Approve and stamp
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleStatusChange(bank.id, 'REVISION_REQUESTED')
                      }
                      className="px-3 py-1 rounded bg-red-700 hover:bg-red-600 text-white text-xs font-semibold"
                    >
                      Request revision
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {bank.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Q{idx + 1} ({getStatusLabel(q.type)} &bull; {pluralise(q.marks, 'mark')}): {q.questionText}
                  </div>
                  {q.correctAnswer && (
                    <div className="text-emerald-700 dark:text-emerald-400">
                      Marking guide: {q.correctAnswer}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Review notes ({bank.comments.length})
              </div>
              {bank.comments.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs"
                >
                  <strong>
                    {c.authorName} ({getRoleDisplayLabel(c.authorRole)}):
                  </strong>{' '}
                  {c.message}
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label={`Review note for ${bank.title}`}
                  placeholder="Write a review note"
                  value={commentMap[bank.id] ?? ''}
                  onChange={(e) =>
                    setCommentMap((prev) => ({
                      ...prev,
                      [bank.id]: e.target.value,
                    }))
                  }
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleAddComment(bank.id)}
                  className="px-3 py-1.5 rounded-lg bg-pearl-800 text-white text-xs font-semibold"
                >
                  Post note
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {printBank && printBank.authorityMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Exam paper ${printBank.title}`}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden my-8">
            <div className="no-print px-6 py-4 bg-pearl-900 text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                  Confidential exam paper &bull; {printBank.authorityMeta.documentRef} v
                  {printBank.authorityMeta.versionNumber}
                </div>
                <h3 className="text-base font-bold">{printBank.title}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeMarkingGuide}
                    onChange={(e) => setIncludeMarkingGuide(e.target.checked)}
                  />
                  <span>Include marking guide</span>
                </label>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print exam paper
                </button>
                <button
                  type="button"
                  onClick={() => setPrintBank(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                  aria-label="Close exam paper preview"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-8 bg-white text-slate-900 space-y-6 print:p-4">
              <div className="p-2 rounded border-2 border-red-800 text-red-900 text-center text-xs font-extrabold uppercase tracking-widest flex items-center justify-center gap-2">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Confidential &mdash; Authorised examination office material only
              </div>

              <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/api/school/logo"
                    alt="School crest"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="h-14 w-14 object-contain rounded-lg border border-slate-200 p-1 shrink-0"
                  />
                  <div>
                    <h1 className="text-xl font-bold font-serif text-pearl-900">
                      {printBank.authorityMeta.officialSchoolName}
                    </h1>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      {printBank.term.label} Examination &bull;{' '}
                      {printBank.classArmSubject.classArm.label} &bull;{' '}
                      {printBank.classArmSubject.subject.name}
                    </p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      <strong>Time allowed:</strong> {printBank.durationMinutes} mins &bull;{' '}
                      <strong>Total marks:</strong> {printBank.totalMarks}
                    </p>
                  </div>
                </div>

                {printBank.authorityMeta.stampSnapshot && (
                  <AuthorityStampMark
                    snapshot={parseStampSnapshotJson(printBank.authorityMeta.stampSnapshot)}
                    maxWidthPx={130}
                    maxHeightPx={130}
                  />
                )}
              </div>

              <div className="space-y-4">
                {printBank.questions.map((q, idx) => {
                  let opts: string[] = [];
                  if (q.optionsJson) {
                    try {
                      const parsed = JSON.parse(q.optionsJson);
                      if (Array.isArray(parsed)) {
                        opts = parsed.filter((o): o is string => typeof o === 'string');
                      }
                    } catch {
                      opts = [];
                    }
                  }
                  return (
                    <div key={q.id} className="space-y-1.5 text-sm break-inside-avoid">
                      <div className="font-semibold text-slate-900">
                        {idx + 1}. {q.questionText}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          [{pluralise(q.marks, 'mark')}]
                        </span>
                      </div>
                      {opts.length > 0 && (
                        <div className="pl-5 grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-slate-700">
                          {opts.map((opt, oi) => (
                            <div key={oi}>
                              <strong>{String.fromCharCode(65 + oi)}.</strong> {opt}
                            </div>
                          ))}
                        </div>
                      )}
                      {includeMarkingGuide && q.correctAnswer && (
                        <div className="pl-5 text-xs text-emerald-800 font-semibold">
                          Marking guide: {q.correctAnswer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-300 flex flex-wrap items-end justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    {printBank.authorityMeta.signatoryName || 'Examination authority'}
                  </div>
                  <div className="text-slate-600">
                    {printBank.authorityMeta.signatoryTitle || 'Examination Office'}
                  </div>
                  {printBank.authorityMeta.approvedAt && (
                    <div className="text-[11px] text-slate-500">
                      Approved:{' '}
                      {formatDisplayDate(printBank.authorityMeta.approvedAt)}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 text-right text-[11px] text-slate-600">
                  {printBank.authorityMeta.qrSvg && (
                    <div className="p-1 border border-slate-300 rounded bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`data:image/svg+xml;utf8,${encodeURIComponent(
                          printBank.authorityMeta.qrSvg
                        )}`}
                        alt="Exam authentication QR"
                        className="h-16 w-16"
                      />
                    </div>
                  )}
                  <div>
                    <div className="inline-flex items-center gap-1 font-bold text-pearl-900">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      Authorised exam sheet
                    </div>
                    <div className="font-mono font-semibold text-slate-900">
                      {printBank.authorityMeta.documentRef} (v
                      {printBank.authorityMeta.versionNumber})
                    </div>
                    {printBank.authorityMeta.verificationCode && (
                      <div className="font-mono">
                        {printBank.authorityMeta.verificationCode}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
