import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getRestrictedSponsorStudentIdSet } from '@/lib/parent-scope';
import { getSchoolModuleStates, isModuleAllowedForSession } from '@/lib/governance';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { parseSnapshotJson, ReportCardSnapshot } from '@/lib/grading';
import { parseInventorySettings } from '@/lib/inventory';
import { pluralise } from '@/lib/ui-badges';
import { ParentWardsViewer } from '@/components/parent/ParentWardsViewer';

export const dynamic = 'force-dynamic';

const PARENT_WARD_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  regNumber: true,
  dateOfBirth: true,
  isBoarder: true,
  classArmId: true,
  classArm: { select: { label: true } },
  hostelAssignment: {
    select: {
      houseId: true,
      roomLabel: true,
      bedLabel: true,
      house: { select: { name: true } },
    },
  },
  attendance: {
    orderBy: { date: 'desc' as const },
    take: 60,
    select: {
      id: true,
      date: true,
      status: true,
      recordedOffline: true,
      classArmSubjectId: true,
      classArmSubject: {
        select: {
          subject: { select: { name: true, code: true } },
        },
      },
    },
  },
  results: {
    where: { publishedAt: { not: null } },
    select: {
      id: true,
      termId: true,
      publishedAt: true,
      snapshotJson: true,
      term: {
        select: {
          label: true,
          session: { select: { label: true } },
        },
      },
    },
    orderBy: { publishedAt: 'desc' as const },
  },
  invoices: {
    select: {
      id: true,
      amountDue: true,
      createdAt: true,
      term: {
        select: {
          label: true,
          session: { select: { label: true } },
        },
      },
      payments: {
        orderBy: { recordedAt: 'desc' as const },
        select: {
          id: true,
          amountPaid: true,
          method: true,
          reference: true,
          recordedAt: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' as const },
  },
  exeats: {
    orderBy: { departedAt: 'desc' as const },
    take: 20,
    select: {
      id: true,
      requestedBy: true,
      departedAt: true,
      expectedReturnAt: true,
      returnedAt: true,
      approvingStaff: { select: { name: true } },
    },
  },
  behaviorLogs: {
    orderBy: { createdAt: 'desc' as const },
    take: 25,
    select: {
      id: true,
      type: true,
      category: true,
      title: true,
      description: true,
      points: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      medicalReports: {
        where: { status: 'PUBLISHED', publishedAt: { not: null } },
      },
      conductReports: {
        where: { status: 'PUBLISHED', publishedAt: { not: null } },
      },
    },
  },
};

export default async function ParentDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ studentId?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'PARENT' && !session.isSuperAdmin)) {
    redirect('/login?portal=parent');
  }

  const resolvedParams = searchParams ? await searchParams : undefined;

  const [school, moduleStates, allStudentsForAdmin] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true, inventorySettingsJson: true },
    }),
    getSchoolModuleStates(session.schoolId),
    session.isSuperAdmin
      ? prisma.student.findMany({
          where: { schoolId: session.schoolId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          take: 200,
        })
      : Promise.resolve([]),
  ]);

  const selectedAdminStudentId = session.isSuperAdmin
    ? resolvedParams?.studentId &&
      allStudentsForAdmin.some((s) => s.id === resolvedParams.studentId)
      ? resolvedParams.studentId
      : allStudentsForAdmin[0]?.id ?? null
    : null;

  const rawWards = session.isSuperAdmin
    ? selectedAdminStudentId
      ? await prisma.student.findMany({
          where: { id: selectedAdminStudentId, schoolId: session.schoolId },
          select: PARENT_WARD_SELECT,
        })
      : []
    : (
        await prisma.studentGuardian.findMany({
          where: { guardianId: session.userId },
          select: { student: { select: PARENT_WARD_SELECT } },
        })
      ).map((l) => l.student);
  const classArmIds = Array.from(new Set(rawWards.map((w) => w.classArmId)));
  const hostelHouseIds = Array.from(
    new Set(
      rawWards
        .map((w) => w.hostelAssignment?.houseId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const announcements = await prisma.announcement.findMany({
    where: {
      OR: [
        {
          classArmId: null,
          hostelHouseId: null,
          OR: [{ schoolId: session.schoolId }, { schoolId: null }],
        },
        ...(classArmIds.length > 0 ? [{ classArmId: { in: classArmIds } }] : []),
        ...(hostelHouseIds.length > 0
          ? [{ hostelHouseId: { in: hostelHouseIds } }]
          : []),
      ],
    },
    include: {
      classArm: { select: { label: true } },
      hostelHouse: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  const restrictedMedicalIds =
    session.role === 'PARENT'
      ? await getRestrictedSponsorStudentIdSet(
          session.userId,
          rawWards.map((w) => w.id)
        )
      : new Set<string>();

  const serializedWards = rawWards.map((w) => ({
    id: w.id,
    firstName: w.firstName,
    lastName: w.lastName,
    regNumber: w.regNumber,
    dateOfBirth: w.dateOfBirth ? w.dateOfBirth.toISOString() : undefined,
    isBoarder: w.isBoarder,
    classArmId: w.classArmId,
    classArm: w.classArm,
    hostelAssignment: w.hostelAssignment,
    attendance: w.attendance.map((a) => ({
      id: a.id,
      date: a.date.toISOString(),
      status: a.status,
      recordedOffline: a.recordedOffline,
      classArmSubjectId: a.classArmSubjectId,
      subjectName: a.classArmSubject?.subject.name ?? null,
    })),
    publishedSnapshots: w.results
      .map((r) => {
        const snap = parseSnapshotJson(r.snapshotJson);
        if (!snap) return null;
        return {
          resultId: r.id,
          termId: r.termId,
          termLabel: r.term.label,
          sessionLabel: r.term.session.label,
          publishedAt: r.publishedAt?.toISOString() ?? null,
          snapshot: snap as ReportCardSnapshot,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
    invoices: w.invoices.map((inv) => ({
      id: inv.id,
      amountDue: inv.amountDue,
      createdAt: inv.createdAt.toISOString(),
      term: inv.term,
      payments: inv.payments.map((p) => ({
        ...p,
        recordedAt: p.recordedAt.toISOString(),
      })),
    })),
    exeats: w.exeats.map((ex) => ({
      id: ex.id,
      requestedBy: ex.requestedBy,
      departedAt: ex.departedAt.toISOString(),
      expectedReturnAt: ex.expectedReturnAt.toISOString(),
      returnedAt: ex.returnedAt?.toISOString() ?? null,
      approvingStaffName: ex.approvingStaff.name,
    })),
    behaviorLogs: w.behaviorLogs.map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
    })),
    publishedMedicalCount: restrictedMedicalIds.has(w.id)
      ? 0
      : w._count.medicalReports,
    publishedConductCount: w._count.conductReports,
    medicalRestricted: restrictedMedicalIds.has(w.id),
  }));

  const serializedAnnouncements = announcements.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    classArmId: a.classArmId,
    hostelHouseId: a.hostelHouseId,
    classArmLabel: a.classArm?.label ?? null,
    hostelHouseName: a.hostelHouse?.name ?? null,
    authorName: a.authorName ?? null,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <DashboardShell
      role={session.role}
      userName={session.name}
      schoolName={school?.name}
      isSuperAdmin={session.isSuperAdmin}
      permissions={session.permissions}
      jobTitle={session.jobTitle}
      title="Parent Portal"
      subtitle={
        session.isSuperAdmin
          ? 'Published student records'
          : pluralise(serializedWards.length, 'linked child', 'linked children')
      }
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner
          portalLabel="Parent Portal"
          selectorLabel="Student"
          selectorParamName="studentId"
          basePath="/dashboard/parent"
          options={allStudentsForAdmin.map((s) => ({
            id: s.id,
            label: `${s.lastName} ${s.firstName} (${s.regNumber} • ${s.classArm.label})`,
          }))}
          selectedId={selectedAdminStudentId ?? undefined}
        />
      )}
      <ParentWardsViewer
        key={selectedAdminStudentId ?? 'guardian'}
        wards={serializedWards}
        announcements={serializedAnnouncements}
        schoolName={school?.name}
        gatePassEnabled={
          session.isSuperAdmin ||
          isModuleAllowedForSession(session, 'GATE_PASS', moduleStates)
        }
        birthdaysEnabled={
          session.isSuperAdmin ||
          isModuleAllowedForSession(session, 'BIRTHDAYS', moduleStates)
        }
        ptaEnabled={
          session.isSuperAdmin ||
          isModuleAllowedForSession(session, 'PTA', moduleStates)
        }
        inventoryEnabled={
          (session.isSuperAdmin ||
            isModuleAllowedForSession(session, 'INVENTORY', moduleStates)) &&
          parseInventorySettings(school?.inventorySettingsJson)
            .allowParentViewWardInventory
        }
      />
    </DashboardShell>
  );
}
