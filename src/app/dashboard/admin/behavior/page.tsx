import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { BehaviorLogManager } from '@/components/academics/BehaviorLogManager';

export const dynamic = 'force-dynamic';

export default async function AdminBehaviorPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const [school, logs, students] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.behaviorLog.findMany({
      where: { student: { schoolId: session.schoolId } },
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
      take: 100,
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId },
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
      title="Behaviour Logs"
      subtitle="School-wide merits and incidents."
    >
      <BehaviorLogManager
        initialLogs={logs.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        }))}
        students={students}
        apiPath="/api/admin/behavior"
      />
    </DashboardShell>
  );
}
