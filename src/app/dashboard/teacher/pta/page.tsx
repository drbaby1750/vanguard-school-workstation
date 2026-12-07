import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PtaTeacherPortal } from '@/components/pta/PtaTeacherPortal';

export const dynamic = 'force-dynamic';

export default async function TeacherPtaPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  if (!session.isSuperAdmin && !isModuleAllowedForSession(session, 'PTA', moduleStates)) {
    redirect('/dashboard/teacher');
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
      subtitle="Meeting notices, minutes, and assigned actions."
    >
      <PtaTeacherPortal />
    </DashboardShell>
  );
}
