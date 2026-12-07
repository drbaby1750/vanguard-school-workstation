import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { TimetableGrid } from '@/components/academics/TimetableGrid';

export const dynamic = 'force-dynamic';

export default async function AdminTimetablePage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const [school, periods, classArmSubjects] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.timetablePeriod.findMany({
      where: { classArmSubject: { classArm: { schoolId: session.schoolId } } },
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
      where: { classArm: { schoolId: session.schoolId } },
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
      title="Timetable"
      subtitle="Weekly class schedules and periods"
    >
      <TimetableGrid
        initialPeriods={periods}
        classArmSubjects={classArmSubjects}
        editable={true}
      />
    </DashboardShell>
  );
}
