import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { hasPermission } from '@/lib/governance-catalog';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { hasAnyBirthdayPermission } from '@/lib/birthdays';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { BirthdayManager } from '@/components/birthdays/BirthdayManager';

export const dynamic = 'force-dynamic';

export default async function AdminBirthdaysPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  const allowedByModule = isModuleAllowedForSession(session, 'BIRTHDAYS', moduleStates);
  if (!allowedByModule || !hasAnyBirthdayPermission(session)) {
    redirect('/dashboard/admin');
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { name: true, code: true },
  });

  const canEditStaffProfiles =
    session.isSuperAdmin || hasPermission(session, 'MANAGE_STAFF');

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="Birthdays"
      subtitle="Celebrations, cards, and birthday notices."
    >
      <BirthdayManager canEditStaffProfiles={canEditStaffProfiles} />
    </DashboardShell>
  );
}
