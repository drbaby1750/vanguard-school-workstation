import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { ClassroomAttendanceTaker } from '@/components/teacher/ClassroomAttendanceTaker';
import { TeacherScoreLogger } from '@/components/teacher/TeacherScoreLogger';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';
import { DashboardBirthdaySpotlight } from '@/components/birthdays/DashboardBirthdaySpotlight';

export const dynamic = 'force-dynamic';

export default async function TeacherDashboardPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const [school, assignedSubjects, terms] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true, caWeight: true, examWeight: true },
    }),
    prisma.classArmSubject.findMany({
      where: {
        ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
        classArm: { schoolId: session.schoolId },
      },
      include: {
        classArm: {
          select: {
            id: true,
            label: true,
            students: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                isBoarder: true,
              },
              orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            },
          },
        },
        subject: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: session.schoolId } },
      include: { session: { select: { id: true, label: true } } },
      orderBy: { startDate: 'desc' },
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
      title="Teacher Dashboard"
      subtitle="Attendance, scores, and messages."
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Teacher Portal" />
      )}
      <div className="space-y-6">
        <DashboardBirthdaySpotlight />
        <ClassroomAttendanceTaker
          subjectAssignments={assignedSubjects}
          userId={session.userId}
        />
        <TeacherScoreLogger
          subjectAssignments={assignedSubjects}
          terms={terms}
          caWeight={school?.caWeight ?? 40}
          examWeight={school?.examWeight ?? 60}
        />
        <DirectMessagePanel />
      </div>
    </DashboardShell>
  );
}
