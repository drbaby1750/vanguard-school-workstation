import React from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';

export default function TermsOfUsePage() {
  return (
    <div className="min-h-screen bg-pearl-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pearl-800 dark:text-pearl-300 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to sign in
          </Link>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Terms Version 2026-11-v1
          </span>
        </div>

        <header className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Portal Terms of Use
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            The Vanguard School Work Station &bull; Authorised Staff &amp; Parent Portal
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            1. Authorised Account Access
          </h2>
          <p>
            Access is limited to active school personnel appointed by school administration and verified
            parents, legal guardians, or approved sponsors. Account credentials, one-time invite codes,
            and temporary passwords are personal and must not be shared across third parties.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            2. Confidentiality of Student Records
          </h2>
          <p>
            Users must not redistribute confidential student transcripts, behaviour notes, gate pass
            codes, or medical attachments downloaded from the portal. Sensitive updates, exports,
            and administrative approvals are recorded in the school audit log.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            3. Accurate Submissions &amp; Offline Sync
          </h2>
          <p>
            Staff using offline attendance queues on shared school computers must sign out cleanly once
            pending classroom or boarding roll-call batches have synced. Parents submitting gate pass, PTA
            feedback, or child-linking requests must provide truthful relationship details.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            4. Account Suspension &amp; Revocation
          </h2>
          <p>
            School administration reserves the right to suspend or unlink accounts in the event of
            suspected credential compromise, custody updates, staff separation, or policy violations.
          </p>
        </section>

        <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>The Vanguard School Work Station</span>
          <div className="flex items-center gap-4 font-semibold text-pearl-800 dark:text-pearl-300">
            <Link href="/privacy" className="hover:underline">
              Privacy Notice (NDPA)
            </Link>
            <Link href="/register" className="hover:underline">
              Parent registration
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
