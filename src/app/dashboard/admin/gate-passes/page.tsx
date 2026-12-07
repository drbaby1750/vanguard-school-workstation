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
import { GatePassManager } from '@/components/gate-pass/GatePassManager';

export const dynamic = 'force-dynamic';

export default async function AdminGatePassesPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  if (!session.isSuperAdmin) {
    if (!hasPermission(session, 'MANAGE_GATE_PASSES')) {
      redirect('/dashboard/admin');
    }
    const moduleStates = await getSchoolModuleStates(session.schoolId);
    if (!isModuleAllowedForSession(session, 'GATE_PASS', moduleStates)) {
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
      title="Gate Passes"
      subtitle="Pass approvals, parent consent, and gate logs."
    >
      <GatePassManager canApprove={true} />
    </DashboardShell>
  );
}
