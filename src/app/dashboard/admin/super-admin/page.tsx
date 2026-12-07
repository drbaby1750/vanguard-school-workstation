import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminCommandCenter } from '@/components/admin/super-admin/SuperAdminCommandCenter';

export const dynamic = 'force-dynamic';

export default async function SchoolSuperAdminPage() {
  const session = await getVerifiedSession();
  if (!session) {
    redirect('/login?portal=admin');
  }
  if (!session.isSuperAdmin || session.role !== 'ADMIN') {
    redirect(session.role === 'ADMIN' ? '/dashboard/admin' : '/login?portal=admin');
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
      title="Super Admin Hub"
      subtitle="Governance, approvals, and oversight."
    >
      <SuperAdminCommandCenter />
    </DashboardShell>
  );
}
