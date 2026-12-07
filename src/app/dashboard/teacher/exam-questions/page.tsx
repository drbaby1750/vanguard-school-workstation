import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getExamBankAuthorityMap } from '@/lib/authority-stamps';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { ExamQuestionGeneratorHub } from '@/components/academics/ExamQuestionGeneratorHub';

export const dynamic = 'force-dynamic';

export default async function TeacherExamQuestionsPage() {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'TEACHER' && !session.isSuperAdmin)) {
    redirect('/login?portal=teacher');
  }

  const [school, banks, subjectAssignments, terms, notes] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    prisma.examQuestionBank.findMany({
      where: {
        classArmSubject: {
          ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
          classArm: { schoolId: session.schoolId },
        },
      },
      include: {
        term: { select: { id: true, label: true } },
        createdBy: { select: { id: true, name: true, role: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        questions: { orderBy: { order: 'asc' } },
        comments: { orderBy: { createdAt: 'asc' } },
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
    prisma.teachingNote.findMany({
      where: {
        classArmSubject: {
          ...(session.isSuperAdmin ? {} : { teacherId: session.userId }),
          classArm: { schoolId: session.schoolId },
        },
      },
      select: {
        id: true,
        title: true,
        topic: true,
        content: true,
        classArmSubjectId: true,
        termId: true,
      },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const authorityMap = await getExamBankAuthorityMap(
    session.schoolId,
    banks.map((b) => b.authorityDocumentId)
  );

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="Question Banks"
      subtitle="Create and submit exam papers"
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner portalLabel="Question Banks (School-Wide)" />
      )}
      <ExamQuestionGeneratorHub
        initialBanks={banks.map((b) => ({
          ...b,
          authorityMeta:
            b.status === 'APPROVED' && b.authorityDocumentId
              ? authorityMap.get(b.authorityDocumentId) ?? null
              : null,
          comments: b.comments.map((c) => ({
            ...c,
            createdAt: c.createdAt.toISOString(),
          })),
        }))}
        subjectAssignments={subjectAssignments}
        terms={terms}
        notes={notes}
        role={session.isSuperAdmin ? 'ADMIN' : 'TEACHER'}
      />
    </DashboardShell>
  );
}
