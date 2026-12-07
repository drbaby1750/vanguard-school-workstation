import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export default function PrivacyNoticePage() {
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Policy Version 2026-11-v1 (NDPA 2023)
          </span>
        </div>

        <header className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Privacy Notice &amp; Child Data Protection
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            The Vanguard School Work Station &bull; Nigeria Data Protection Act (NDPA) 2023
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            1. Data Controller &amp; Purpose of Processing
          </h2>
          <p>
            The school operates as the Data Controller for student, parent or legal guardian, and staff
            records processed in the portal. Records are collected solely for student enrolment,
            academic assessment and published report cards, attendance and boarding safety (boarding
            roll call, exeats, and gate passes), fee invoicing and reconciliation, school clinic
            care, PTA governance, and authorised parent communication.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            2. Categories of Personal &amp; Sensitive Minor Data
          </h2>
          <ul className="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
            <li>Student identity &amp; enrolment details (name, registration number, class arm, date of birth, photo ID).</li>
            <li>Verified parent/guardian contact credentials (full name, email address, phone number, relationship).</li>
            <li>Academic records, classroom and boarding attendance logs, conduct reports, and fee ledger records.</li>
            <li>Sensitive school clinic notes and uploaded medical attachments, restricted strictly to authorised clinic staff, school administrators, house-scoped boarding staff (welfare alerts only), and verified legal parents or guardians. Non-guardian sponsors and relatives are excluded from confidential medical records.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            3. Parental Consent &amp; Access Controls
          </h2>
          <p>
            Parent Portal accounts are activated strictly via single-use school invite codes or explicit
            administrator verification against enrolled student records, accompanied by recorded NDPA
            consent timestamps. Passwords are stored using one-way salted hashing, and password changes
            or administrative resets sign out active sessions across devices.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            4. Cloud Infrastructure &amp; Cross-Border Storage
          </h2>
          <p>
            Application hosting, database storage, and private clinic media storage use managed cloud
            infrastructure located outside Nigeria (United States regions). Private media files are never
            publicly listed and are served exclusively through authenticated, role-verified downloads with
            no-store cache controls.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            5. Retention &amp; Data Subject Rights
          </h2>
          <p>
            Parents and legal guardians may request correction of inaccurate records, unlinking from a
            student profile, suspension or password reset of a compromised account, or deletion of
            rejected applicant data through school administration. Historical fee invoices and published
            transcripts are retained to satisfy Nigerian educational and statutory audit obligations.
          </p>
        </section>

        <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>Questions or data requests: contact school administration.</span>
          <div className="flex items-center gap-4 font-semibold text-pearl-800 dark:text-pearl-300">
            <Link href="/terms" className="hover:underline">
              Terms of Use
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
