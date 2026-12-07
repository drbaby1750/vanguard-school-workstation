import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ScopedInventoryPortal } from '@/components/inventory/ScopedInventoryPortal';

export const dynamic = 'force-dynamic';

export default async function BoardingInventoryPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'BOARDING_STAFF' && !session.isSuperAdmin)) {
    redirect('/login?portal=boarding');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  if (!session.isSuperAdmin && !isModuleAllowedForSession(session, 'INVENTORY', moduleStates)) {
    redirect('/dashboard/boarding');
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
      title="Lockers & Inventory"
      subtitle="Boarding house lockers, inspections, and property."
    >
      <ScopedInventoryPortal mode="BOARDING" />
    </DashboardShell>
  );
}
