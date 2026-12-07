import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { AnnouncementManager } from '@/components/announcements/AnnouncementManager';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';

export const dynamic = 'force-dynamic';

export default async function AdminAnnouncementsPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const [school, announcements, classArms, hostelHouses] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.announcement.findMany({
      where: {
        OR: [
          { schoolId: session.schoolId },
          { schoolId: null, classArmId: null, hostelHouseId: null },
          { classArm: { schoolId: session.schoolId } },
          { hostelHouse: { schoolId: session.schoolId } },
        ],
      },
      include: {
        classArm: { select: { id: true, label: true } },
        hostelHouse: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.hostelHouse.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="Announcements"
      subtitle="School notices and direct messages."
    >
      <div className="space-y-6">
        <AnnouncementManager
          initialAnnouncements={announcements.map((a) => ({
            ...a,
            createdAt: a.createdAt.toISOString(),
          }))}
          classArms={classArms}
          hostelHouses={hostelHouses}
          canDelete={true}
        />
        <DirectMessagePanel />
      </div>
    </DashboardShell>
  );
}
