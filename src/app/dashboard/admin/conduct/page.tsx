import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ConductReportsManager } from '@/components/academics/ConductReportsManager';

export const dynamic = 'force-dynamic';

export default async function AdminConductReportsPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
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
      title="Conduct Reports"
      subtitle="Conduct reviews and parent feedback."
    >
      <ConductReportsManager userRole="ADMIN" />
    </DashboardShell>
  );
}
