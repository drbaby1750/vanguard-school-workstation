import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { TimetableGrid } from '@/components/academics/TimetableGrid';

export const dynamic = 'force-dynamic';

export default async function TeacherTimetablePage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const [school, periods, classArmSubjects] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.timetablePeriod.findMany({
      where: {
        classArmSubject: {
          ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
          classArm: { schoolId: session.schoolId },
        },
      },
      include: {
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { periodNumber: 'asc' },
    }),
    prisma.classArmSubject.findMany({
      where: {
        ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
        classArm: { schoolId: session.schoolId },
      },
      include: {
        classArm: { select: { id: true, label: true } },
        subject: { select: { id: true, name: true, code: true } },
        teacher: { select: { id: true, name: true } },
      },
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
      title="Timetable"
      subtitle="Weekly schedule for your classes"
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Timetable (School-Wide)" />
      )}
      <TimetableGrid
        initialPeriods={periods}
        classArmSubjects={classArmSubjects}
        editable={session.isSuperAdmin}
      />
    </DashboardShell>
  );
}
