import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { MedicalReportsManager } from '@/components/medical/MedicalReportsManager';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';
import { DashboardBirthdaySpotlight } from '@/components/birthdays/DashboardBirthdaySpotlight';

export const dynamic = 'force-dynamic';

export default async function MedicalClinicDashboardPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'MEDICAL_STAFF' && !session.isSuperAdmin)) {
    redirect('/login?portal=medical');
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
      title="Medical Reports"
      subtitle="Clinic reports and parent remarks"
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Clinic Portal" />
      )}
      <div className="space-y-6">
        <DashboardBirthdaySpotlight />
        <MedicalReportsManager
          userRole={session.isSuperAdmin ? 'ADMIN' : 'MEDICAL_STAFF'}
        />
        <DirectMessagePanel />
      </div>
    </DashboardShell>
  );
}
