import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { DM_Sans } from 'next/font/google';
import '../../variables.css';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'The Vanguard School Work Station',
  description:
    'Operations platform for The Vanguard School Work Station — academics, offline-first attendance, fees, boarding, and parent portal.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Force dynamic rendering so per-request CSP nonces from proxy.ts attach to Next.js scripts
  await headers();
  return (
    <html lang="en" className={dmSans.variable} suppressHydrationWarning>
      <body className="font-body bg-pearl-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100 antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
