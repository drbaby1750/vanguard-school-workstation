import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { DocumentVerifyClient } from '@/components/authority-stamps/DocumentVerifyClient';

export const dynamic = 'force-dynamic';

export default async function PublicDocumentVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; ref?: string; code?: string }>;
}) {
  const sp = await searchParams;
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="bg-pearl-900 text-white border-b border-pearl-800 px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-pearl-200 font-semibold">
              Official verification
            </div>
            <h1 className="text-lg font-bold">Verify a document</h1>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
          >
            <span>Sign in</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8">
        <DocumentVerifyClient
          initialToken={sp.token ?? ''}
          initialRef={sp.ref ?? ''}
          initialCode={sp.code ?? ''}
        />
      </main>

      <footer className="py-4 px-6 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 flex flex-wrap items-center justify-center gap-4">
        <span>Student, clinic, and examination contents are never shown publicly.</span>
        <Link href="/privacy" className="text-pearl-700 dark:text-pearl-300 hover:underline">
          Privacy notice
        </Link>
        <Link href="/terms" className="text-pearl-700 dark:text-pearl-300 hover:underline">
          Terms of use
        </Link>
      </footer>
    </div>
  );
}
