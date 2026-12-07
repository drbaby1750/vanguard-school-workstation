import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { MedicalReportsManager } from '@/components/medical/MedicalReportsManager';

export const dynamic = 'force-dynamic';

export default async function AdminMedicalReportsPage() {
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
      title="Medical Reports"
      subtitle="Review clinic reports and parent remarks"
    >
      <MedicalReportsManager userRole="ADMIN" />
    </DashboardShell>
  );
}
