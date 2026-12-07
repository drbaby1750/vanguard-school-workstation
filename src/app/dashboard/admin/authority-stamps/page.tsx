import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSchoolModuleStates, hasPermission, isModuleAllowedForSession } from '@/lib/governance';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { AuthorityStampWorkspace } from '@/components/authority-stamps/AuthorityStampWorkspace';

export const dynamic = 'force-dynamic';

export default async function AdminAuthorityStampsPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const moduleStates = await getSchoolModuleStates(session.schoolId);
  const canAccess =
    session.isSuperAdmin ||
    (isModuleAllowedForSession(session, 'AUTHORITY_STAMPS', moduleStates) &&
      (hasPermission(session, 'MANAGE_AUTHORITY_STAMPS') ||
        hasPermission(session, 'ISSUE_OFFICIAL_DOCUMENTS') ||
        hasPermission(session, 'REVIEW_OFFICIAL_DOCUMENTS') ||
        hasPermission(session, 'APPROVE_OFFICIAL_DOCUMENTS') ||
        hasPermission(session, 'VIEW_STAMP_HISTORY')));

  if (!canAccess) {
    redirect('/dashboard/admin');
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
      title="Authority Stamps"
      subtitle="Official seals, signatories, and document verification"
    >
      <AuthorityStampWorkspace />
    </DashboardShell>
  );
}
