import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { hasAnyPtaPermission } from '@/lib/pta';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PtaManager } from '@/components/pta/PtaManager';

export const dynamic = 'force-dynamic';

export default async function AdminPtaPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  const allowedByModule = isModuleAllowedForSession(session, 'PTA', moduleStates);
  if (!allowedByModule || !hasAnyPtaPermission(session)) {
    redirect('/dashboard/admin');
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { name: true, code: true },
  });

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="PTA Meetings"
      subtitle="Meetings, invitations, minutes, and actions."
    >
      <PtaManager />
    </DashboardShell>
  );
}
