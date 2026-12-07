import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { TeachingNotesManager } from '@/components/academics/TeachingNotesManager';

export const dynamic = 'force-dynamic';

export default async function TeacherNotesPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const [school, notes, subjectAssignments, terms] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.teachingNote.findMany({
      where: {
        classArmSubject: {
          ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
          classArm: { schoolId: session.schoolId },
        },
      },
      include: {
        term: { select: { id: true, label: true } },
        teacher: { select: { id: true, name: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.classArmSubject.findMany({
      where: {
        ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
        classArm: { schoolId: session.schoolId },
      },
      include: {
        classArm: { select: { id: true, label: true } },
        subject: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: session.schoolId } },
      include: { session: { select: { label: true } } },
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
      title="Lesson Notes"
      subtitle={
        session.isSuperAdmin
          ? 'All lesson notes'
          : 'Lesson notes for your classes'
      }
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Lesson Notes (School-Wide)" />
      )}
      <TeachingNotesManager
        initialNotes={notes.map((n) => ({
          ...n,
          updatedAt: n.updatedAt.toISOString(),
        }))}
        subjectAssignments={subjectAssignments}
        terms={terms}
      />
    </DashboardShell>
  );
}
