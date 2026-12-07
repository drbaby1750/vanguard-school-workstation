import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { pluralise } from '@/lib/ui-badges';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { AdminResultsPublisher } from '@/components/academics/AdminResultsPublisher';
import { AdminAcademicStructureManager } from '@/components/academics/AdminAcademicStructureManager';

export const dynamic = 'force-dynamic';

export default async function AdminAcademicsPage() {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const [school, sessions, classArms, subjects, teachers, results] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true, caWeight: true, examWeight: true },
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: { terms: { orderBy: { startDate: 'asc' } } },
      orderBy: { label: 'desc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      include: {
        formTeacher: { select: { id: true, name: true } },
        _count: { select: { students: true } },
        subjects: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { label: 'asc' },
    }),
    prisma.subject.findMany({
      where: { schoolId: session.schoolId },
      orderBy: { name: 'asc' },
    }),
    prisma.staff.findMany({
      where: { schoolId: session.schoolId, role: 'TEACHER', active: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.result.findMany({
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
        classArmSubject: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            classArm: { select: { id: true, label: true } },
          },
        },
        term: {
          include: {
            session: { select: { id: true, label: true } },
          },
        },
      },
      orderBy: { publishedAt: 'desc' },
    }),
  ]);

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      title="Academics & Results"
      subtitle={`Classes, subjects, and grading split (${school?.caWeight ?? 40}/${school?.examWeight ?? 60})`}
    >
      <div className="space-y-6">
        <AdminAcademicStructureManager
          sessions={sessions.map((s) => ({ id: s.id, label: s.label }))}
          classArms={classArms.map((c) => ({ id: c.id, label: c.label }))}
          subjects={subjects}
          teachers={teachers}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Sessions and terms
            </h2>
            {sessions.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="font-bold text-sm text-slate-900 dark:text-white">
                  {s.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.terms.map((t) => (
                    <span
                      key={t.id}
                      className="text-xs px-2 py-0.5 rounded bg-pearl-100 text-pearl-800 dark:bg-pearl-900 dark:text-pearl-200 font-medium"
                    >
                      {t.label}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Class arms ({classArms.length})
              </h2>
              <span className="text-xs text-slate-500">
                {pluralise(subjects.length, 'subject')} in catalogue
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {classArms.map((arm) => (
                <div
                  key={arm.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      {arm.label}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {pluralise(arm._count.students, 'student')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Form teacher: {arm.formTeacher?.name ?? 'Unassigned'}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {arm.subjects.map((cs) => (
                      <span
                        key={cs.id}
                        className="text-[11px] px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {cs.subject.name} ({cs.teacher?.name ?? 'Unassigned'})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <AdminResultsPublisher
          schoolName={school?.name}
          initialResults={results.map((r) => ({
            ...r,
            publishedAt: r.publishedAt?.toISOString() ?? null,
          }))}
        />
      </div>
    </DashboardShell>
  );
}
