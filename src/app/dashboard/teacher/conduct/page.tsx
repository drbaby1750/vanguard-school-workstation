import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { ConductReportsManager } from '@/components/academics/ConductReportsManager';

export const dynamic = 'force-dynamic';

export default async function TeacherConductReportsPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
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
      title="Conduct Reports"
      subtitle="Conduct reports and parent remarks."
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Conduct Reports (Teacher Portal View)" />
      )}
      <ConductReportsManager userRole={session.isSuperAdmin ? 'ADMIN' : 'TEACHER'} />
    </DashboardShell>
  );
}
