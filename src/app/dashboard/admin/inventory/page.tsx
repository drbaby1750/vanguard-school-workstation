import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { hasAnyInventoryPermission } from '@/lib/inventory';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { InventoryManager } from '@/components/inventory/InventoryManager';

export const dynamic = 'force-dynamic';

export default async function AdminInventoryPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  const allowedByModule = isModuleAllowedForSession(session, 'INVENTORY', moduleStates);
  if (!allowedByModule || !hasAnyInventoryPermission(session)) {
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
      title="Lockers & Inventory"
      subtitle="Manage lockers, property issues, and inspections."
    >
      <InventoryManager />
    </DashboardShell>
  );
}
