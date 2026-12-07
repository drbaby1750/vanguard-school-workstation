import React from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { StudentDossierEditor } from '@/components/academics/StudentDossierEditor';
import { GuardianPasswordResetButton } from '@/components/academics/GuardianPasswordResetButton';
import { ParentInvitePanel } from '@/components/academics/ParentInvitePanel';
import { StudentInventoryProfile } from '@/components/inventory/StudentInventoryProfile';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { hasPermission } from '@/lib/governance-catalog';
import { hasAnyInventoryPermission } from '@/lib/inventory';
import {
  formatDisplayDate,
  formatNairaFromKobo,
  getAttendanceBadgeClass,
  getStatusLabel,
} from '@/lib/ui-badges';

export const dynamic = 'force-dynamic';

export default async function AdminStudentProfilePage(context: {
  params: Promise<{ id: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/login?portal=admin');
  }

  const { id } = await context.params;

  const [student, classArms, moduleStates] = await Promise.all([
    prisma.student.findUnique({
      where: { id },
      include: {
        school: { select: { name: true } },
        classArm: { select: { id: true, label: true } },
        hostelAssignment: {
          include: { house: { select: { id: true, name: true } } },
        },
        guardians: {
          include: {
            guardian: { select: { id: true, name: true, email: true, phone: true } },
          },
        },
        attendance: {
          orderBy: { date: 'desc' },
          take: 15,
        },
        results: {
          include: {
            term: { select: { label: true } },
            classArmSubject: {
              include: { subject: { select: { name: true } } },
            },
          },
        },
        invoices: {
          include: {
            term: { select: { label: true } },
            payments: true,
          },
        },
      },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    getSchoolModuleStates(session.schoolId),
  ]);

  if (!student || student.schoolId !== session.schoolId) {
    notFound();
  }

  const canShowInventoryProfile =
    (session.isSuperAdmin ||
      isModuleAllowedForSession(session, 'INVENTORY', moduleStates)) &&
    (session.isSuperAdmin ||
      hasAnyInventoryPermission(session) ||
      hasPermission(session, 'MANAGE_STUDENTS'));

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={student.school.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title={`${student.firstName} ${student.lastName}`}
      subtitle={`${student.regNumber} • ${student.classArm.label} • ${getStatusLabel(student.status)}`}
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard/admin/students"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pearl-700 dark:text-pearl-300 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to students
          </Link>
        </div>

        <StudentDossierEditor
          studentId={student.id}
          initialFirstName={student.firstName}
          initialLastName={student.lastName}
          initialRegNumber={student.regNumber}
          initialDateOfBirth={student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : ''}
          initialStatus={student.status}
          initialClassArmId={student.classArm.id}
          initialIsBoarder={student.isBoarder}
          initialMedicalNotes={student.medicalNotes}
          classArms={classArms}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
            <div className="text-xs font-semibold text-slate-500">
              Enrolment status ({getStatusLabel(student.status)})
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              {student.classArm.label} &bull;{' '}
              {student.isBoarder ? 'Boarding student' : 'Day student'}
            </div>
            {student.hostelAssignment && (
              <div className="text-xs text-slate-500">
                {student.hostelAssignment.house.name} ({student.hostelAssignment.roomLabel},{' '}
                {student.hostelAssignment.bedLabel})
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
            <div className="text-xs font-semibold text-slate-500">
              Linked parents
            </div>
            {student.guardians.length === 0 ? (
              <div className="text-xs text-slate-500">No parents linked yet.</div>
            ) : (
              student.guardians.map((g) => (
                <div key={g.id} className="text-xs space-y-1">
                  <div>
                    <strong className="text-slate-900 dark:text-white">
                      {g.guardian.name}
                    </strong>{' '}
                    ({g.guardian.phone} &bull; {g.guardian.email})
                  </div>
                  <GuardianPasswordResetButton
                    guardianId={g.guardian.id}
                    guardianName={g.guardian.name}
                  />
                </div>
              ))
            )}
          </div>

          <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-5 space-y-1">
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              Medical notes
            </div>
            <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
              Visible only to Admin, Clinic, and Boarding staff.
            </p>
            <div className="text-xs text-amber-900 dark:text-amber-200">
              {student.medicalNotes || 'No medical alerts recorded.'}
            </div>
          </div>
        </div>

        <ParentInvitePanel
          studentId={student.id}
          studentName={`${student.firstName} ${student.lastName}`}
          regNumber={student.regNumber}
        />

        {canShowInventoryProfile && <StudentInventoryProfile studentId={student.id} />}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Academic results
            </h2>
            {student.results.length === 0 ? (
              <p className="text-xs text-slate-500">No results recorded yet.</p>
            ) : (
              student.results.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <strong>{r.classArmSubject.subject.name}</strong> ({r.term.label})
                  </div>
                  <div className="font-bold tabular-nums">
                    CA {r.continuousScore} + Exam {r.examScore} ={' '}
                    {r.continuousScore + r.examScore}%
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Fee invoices &amp; payments
            </h2>
            {student.invoices.length === 0 ? (
              <p className="text-xs text-slate-500">No fee invoices recorded yet.</p>
            ) : (
              student.invoices.map((inv) => {
                const paid = inv.payments.reduce((s, p) => s + p.amountPaid, 0);
                return (
                  <div
                    key={inv.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <span>{inv.term.label}</span>
                    <span className="tabular-nums">
                      Paid {formatNairaFromKobo(paid)} /{' '}
                      {formatNairaFromKobo(inv.amountDue)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Recent attendance
          </h2>
          {student.attendance.length === 0 ? (
            <p className="text-xs text-slate-500">No attendance entries recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {student.attendance.map((a) => (
                <div
                  key={a.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                >
                  <span>{formatDisplayDate(a.date)}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold border ${getAttendanceBadgeClass(
                      a.status
                    )}`}
                  >
                    {getStatusLabel(a.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
