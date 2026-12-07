import React from 'react';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SuperAdminPortalBanner } from '@/components/layout/SuperAdminPortalBanner';
import { BoardingOperationsPanel } from '@/components/boarding/BoardingOperationsPanel';
import { DirectMessagePanel } from '@/components/parent/DirectMessagePanel';
import { DashboardBirthdaySpotlight } from '@/components/birthdays/DashboardBirthdaySpotlight';

export const dynamic = 'force-dynamic';

export default async function BoardingDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ houseId?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || (session.role !== 'BOARDING_STAFF' && !session.isSuperAdmin)) {
    redirect('/login?portal=boarding');
  }

  const resolvedParams = searchParams ? await searchParams : undefined;

  const [school, allHouses] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true },
    }),
    session.isSuperAdmin
      ? prisma.hostelHouse.findMany({
          where: { schoolId: session.schoolId },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const activeHouseId = session.isSuperAdmin
    ? (resolvedParams?.houseId &&
      allHouses.some((h) => h.id === resolvedParams.houseId)
        ? resolvedParams.houseId
        : allHouses[0]?.id ?? null)
    : session.hostelHouseId;

  if (!activeHouseId) {
    return (
      <DashboardShell
        role={session.role}
        userName={session.name}
        schoolName={school?.name}
        isSuperAdmin={session.isSuperAdmin}
        permissions={session.permissions}
        jobTitle={session.jobTitle}
        title="Boarding House"
        subtitle="No boarding house assigned"
      >
        {session.isSuperAdmin && (
          <SuperAdminPortalBanner portalLabel="Boarding Portal" />
        )}
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-6 text-sm text-amber-900 dark:text-amber-200">
          {session.isSuperAdmin
            ? 'No boarding houses have been set up yet.'
            : 'Your account has not been assigned to a boarding house yet. Contact school administration.'}
        </div>
      </DashboardShell>
    );
  }

  const [house, assignments, exeats] = await Promise.all([
    prisma.hostelHouse.findUnique({
      where: { id: activeHouseId },
      select: { id: true, name: true },
    }),
    prisma.hostelAssignment.findMany({
      where: {
        houseId: activeHouseId,
        student: { schoolId: session.schoolId, isBoarder: true },
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            medicalNotes: true,
            classArm: { select: { label: true } },
          },
        },
      },
      orderBy: [{ roomLabel: 'asc' }, { bedLabel: 'asc' }],
    }),
    prisma.exeat.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          hostelAssignment: { houseId: activeHouseId },
        },
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
          },
        },
        approvingStaff: { select: { name: true } },
      },
      orderBy: { expectedReturnAt: 'asc' },
      take: 25,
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
      title={house?.name ?? 'Boarding House'}
      subtitle="Roll call, exeats, and boarder welfare."
    >
      {session.isSuperAdmin && (
        <SuperAdminPortalBanner
          portalLabel="Boarding Portal"
          selectorLabel="Boarding house"
          selectorParamName="houseId"
          basePath="/dashboard/boarding"
          options={allHouses.map((h) => ({ id: h.id, label: h.name }))}
          selectedId={activeHouseId}
        />
      )}
      <div className="space-y-6">
        <DashboardBirthdaySpotlight />
        <BoardingOperationsPanel
          key={activeHouseId}
          houseId={activeHouseId}
          houseName={house?.name ?? 'Boarding House'}
          userId={session.userId}
          initialAssignments={assignments}
          initialExeats={exeats.map((e) => ({
            ...e,
            departedAt: e.departedAt.toISOString(),
            expectedReturnAt: e.expectedReturnAt.toISOString(),
            returnedAt: e.returnedAt?.toISOString() ?? null,
          }))}
        />
        <DirectMessagePanel />
      </div>
    </DashboardShell>
  );
}
