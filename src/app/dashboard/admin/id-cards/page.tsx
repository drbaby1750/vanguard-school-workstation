import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import {
  getSchoolModuleStates,
  hasPermission,
  isModuleAllowedForSession,
} from '@/lib/governance';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { IdCardManager } from '@/components/id-cards/IdCardManager';

export const dynamic = 'force-dynamic';

export default async function AdminIdCardsPage() {
  const session = await getVerifiedSession();
  if (!session) {
    redirect('/login?portal=admin');
  }
  if (session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  if (!session.isSuperAdmin) {
    if (!hasPermission(session, 'MANAGE_ID_CARDS')) {
      redirect('/dashboard/admin');
    }
    const moduleStates = await getSchoolModuleStates(session.schoolId);
    if (!isModuleAllowedForSession(session, 'ID_CARDS', moduleStates)) {
      redirect('/dashboard/admin');
    }
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { name: true },
  });

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="ID Cards"
      subtitle="Issue, print, verify, and revoke ID cards."
    >
      <IdCardManager />
    </DashboardShell>
  );
}
