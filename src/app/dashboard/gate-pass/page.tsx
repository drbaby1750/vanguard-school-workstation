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

export default async function StaffGatePassControlPage() {
  const session = await getVerifiedSession();
  if (!session) {
    redirect('/login');
  }

  if (session.role === 'PARENT') {
    redirect('/dashboard/parent');
  }

  const canApprove = Boolean(
    session.isSuperAdmin ||
      (session.role === 'ADMIN' && hasPermission(session, 'MANAGE_GATE_PASSES'))
  );

  if (session.role === 'ADMIN' && !canApprove) {
    redirect('/dashboard/admin');
  }

  if (!session.isSuperAdmin) {
    const moduleStates = await getSchoolModuleStates(session.schoolId);
    if (!isModuleAllowedForSession(session, 'GATE_PASS', moduleStates)) {
      if (session.role === 'TEACHER') redirect('/dashboard/teacher');
      if (session.role === 'BOARDING_STAFF') redirect('/dashboard/boarding');
      if (session.role === 'MEDICAL_STAFF') redirect('/dashboard/medical');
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
      subtitle="Verify QR passes and log gate movements."
    >
      <GatePassManager canApprove={canApprove} />
    </DashboardShell>
  );
}
