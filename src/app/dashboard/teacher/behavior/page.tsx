import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { BehaviorLogManager } from '@/components/academics/BehaviorLogManager';

export const dynamic = 'force-dynamic';

export default async function TeacherBehaviorPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const allowedArmIds = session.isSuperAdmin
    ? undefined
    : await getTeacherClassArmIds(session.userId, session.schoolId);

  const [school, logs, students] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.behaviorLog.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          ...(allowedArmIds ? { classArmId: { in: allowedArmIds } } : {}),
        },
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    }),
    prisma.student.findMany({
      where: {
        schoolId: session.schoolId,
        ...(allowedArmIds ? { classArmId: { in: allowedArmIds } } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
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
      title="Behaviour Logs"
      subtitle="Merits and incidents for your classes."
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Behaviour Logs (School-Wide)" />
      )}
      <BehaviorLogManager
        initialLogs={logs.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        }))}
        students={students}
        apiPath={session.isSuperAdmin ? '/api/admin/behavior' : '/api/teacher/behavior'}
      />
    </DashboardShell>
  );
}
