import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';
import { getPtaChannelCapabilities } from '@/lib/pta';
import {
  getInventoryPermissionFlags,
  isAllocationOverdue,
  parseInventorySettings,
} from '@/lib/inventory';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'BOARDING_STAFF', 'TEACHER'],
    { moduleKey: 'INVENTORY' }
  );
  if (error) return error;

  const isBoardingStaff = session.role === 'BOARDING_STAFF' && !session.isSuperAdmin;
  const isTeacher = session.role === 'TEACHER' && !session.isSuperAdmin;
  const perms = getInventoryPermissionFlags(session);

  if (!isBoardingStaff && !isTeacher && !perms.hasAny) {
    return NextResponse.json(
      { error: 'Forbidden: Inventory or locker permission required.' },
      { status: 403 }
    );
  }
  if (isBoardingStaff && !session.hostelHouseId) {
    return NextResponse.json(
      { error: 'Your boarding staff account is not assigned to a boarding house.' },
      { status: 403 }
    );
  }
  const authorizedHouseId = session.hostelHouseId ?? '';

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      inventorySettingsJson: true,
    },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  }

  const settings = parseInventorySettings(school.inventorySettingsJson);

  if (isTeacher && !settings.allowTeacherViewClassInventory) {
    return NextResponse.json(
      { error: 'Forbidden: Teacher access to class inventory is currently disabled.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const buildingFilter = searchParams.get('building')?.trim() || '';
  const houseFilter = searchParams.get('hostelHouseId')?.trim() || '';
  const statusFilter = searchParams.get('lockerStatus')?.trim().toUpperCase() || 'ALL';
  const categoryFilter = searchParams.get('categoryId')?.trim() || '';
  const search = searchParams.get('search')?.trim() || '';

  const teacherArmIds = isTeacher
    ? await getTeacherClassArmIds(session.userId, school.id)
    : [];

  const studentScopeWhere: Record<string, unknown> = {
    schoolId: school.id,
    status: 'ACTIVE',
    ...(isBoardingStaff
      ? {
          isBoarder: true,
          hostelAssignment: { houseId: authorizedHouseId },
        }
      : {}),
    ...(isTeacher
      ? {
          classArmId: { in: teacherArmIds.length > 0 ? teacherArmIds : ['__NONE__'] },
        }
      : {}),
  };

  const lockerWhere: Record<string, unknown> = {
    schoolId: school.id,
    ...(isBoardingStaff ? { hostelHouseId: authorizedHouseId } : {}),
    ...(isTeacher
      ? {
          assignments: {
            some: {
              status: 'ACTIVE',
              student: { classArmId: { in: teacherArmIds.length > 0 ? teacherArmIds : ['__NONE__'] } },
            },
          },
        }
      : {}),
    ...(buildingFilter ? { building: { contains: buildingFilter, mode: 'insensitive' } } : {}),
    ...(houseFilter && !isBoardingStaff ? { hostelHouseId: houseFilter } : {}),
    ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter } : {}),
    ...(search
      ? {
          OR: [
            { lockerNumber: { contains: search, mode: 'insensitive' } },
            { lockerName: { contains: search, mode: 'insensitive' } },
            { building: { contains: search, mode: 'insensitive' } },
            { roomOrLocation: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const canSeeReports = !isTeacher && (perms.canViewReports || perms.hasAny || isBoardingStaff);

  const [
    lockersRaw,
    allSchoolLockersStats,
    assignmentsRaw,
    inspectionsRaw,
    categoriesRaw,
    itemsRaw,
    allocationsRaw,
    transactionsRaw,
    damageReportsRaw,
    remindersRaw,
    studentsList,
    hostelHouses,
    sessions,
    terms,
  ] = await Promise.all([
    prisma.studentLocker.findMany({
      where: lockerWhere,
      include: {
        hostelHouse: { select: { id: true, name: true } },
        assignments: {
          where: { status: 'ACTIVE' },
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                isBoarder: true,
                classArm: { select: { label: true } },
              },
            },
          },
        },
        _count: { select: { assignments: true, inspections: true } },
      },
      orderBy: [{ building: 'asc' }, { lockerNumber: 'asc' }],
      take: 300,
    }),
    prisma.studentLocker.findMany({
      where: {
        schoolId: school.id,
        ...(isBoardingStaff ? { hostelHouseId: authorizedHouseId } : {}),
      },
      include: {
        hostelHouse: { select: { id: true, name: true } },
        assignments: {
          where: { status: 'ACTIVE' },
          select: { classArmLabel: true, studentId: true },
        },
      },
    }),
    prisma.lockerAssignment.findMany({
      where: {
        schoolId: school.id,
        ...(isBoardingStaff
          ? {
              OR: [
                { locker: { hostelHouseId: authorizedHouseId } },
                { student: { hostelAssignment: { houseId: authorizedHouseId } } },
              ],
            }
          : {}),
        ...(isTeacher
          ? { student: { classArmId: { in: teacherArmIds.length > 0 ? teacherArmIds : ['__NONE__'] } } }
          : {}),
      },
      include: {
        locker: {
          select: {
            id: true,
            lockerNumber: true,
            lockerName: true,
            building: true,
            block: true,
            floor: true,
            roomOrLocation: true,
            status: true,
          },
        },
        transferredToLocker: {
          select: { id: true, lockerNumber: true, building: true },
        },
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { label: true } },
            hostelAssignment: {
              select: { roomLabel: true, bedLabel: true, house: { select: { name: true } } },
            },
          },
        },
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
      },
      orderBy: { assignmentDate: 'desc' },
      take: 400,
    }),
    !isTeacher
      ? prisma.lockerInspection.findMany({
          where: {
            schoolId: school.id,
            ...(isBoardingStaff ? { locker: { hostelHouseId: authorizedHouseId } } : {}),
          },
          include: {
            locker: { select: { id: true, lockerNumber: true, building: true } },
            student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
            attachments: true,
          },
          orderBy: { inspectionDate: 'desc' },
          take: 250,
        })
      : Promise.resolve([]),
    prisma.inventoryCategory.findMany({
      where: { schoolId: school.id },
      include: { _count: { select: { items: true } } },
      orderBy: { name: 'asc' },
    }),
    !isTeacher
      ? prisma.inventoryItem.findMany({
          where: {
            schoolId: school.id,
            ...(categoryFilter ? { categoryId: categoryFilter } : {}),
            ...(isBoardingStaff
              ? {
                  OR: [{ hostelHouseId: authorizedHouseId }, { hostelHouseId: null }],
                }
              : {}),
          },
          include: {
            category: { select: { id: true, name: true, code: true } },
            hostelHouse: { select: { id: true, name: true } },
          },
          orderBy: [{ name: 'asc' }],
          take: 400,
        })
      : Promise.resolve([]),
    prisma.studentInventoryAllocation.findMany({
      where: {
        schoolId: school.id,
        ...(isBoardingStaff
          ? { student: { hostelAssignment: { houseId: authorizedHouseId } } }
          : {}),
        ...(isTeacher
          ? { student: { classArmId: { in: teacherArmIds.length > 0 ? teacherArmIds : ['__NONE__'] } } }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { label: true } },
            hostelAssignment: { select: { house: { select: { name: true } }, roomLabel: true } },
          },
        },
        item: { select: { id: true, name: true, trackingType: true, assetReference: true } },
        category: { select: { id: true, name: true } },
      },
      orderBy: { issueDate: 'desc' },
      take: 400,
    }),
    !isTeacher
      ? prisma.inventoryTransaction.findMany({
          where: {
            schoolId: school.id,
            ...(isBoardingStaff
              ? {
                  OR: [
                    { locker: { hostelHouseId: authorizedHouseId } },
                    { student: { hostelAssignment: { houseId: authorizedHouseId } } },
                  ],
                }
              : {}),
          },
          include: {
            item: { select: { id: true, name: true, assetReference: true } },
            student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
          },
          orderBy: { transactionDate: 'desc' },
          take: 400,
        })
      : Promise.resolve([]),
    prisma.damagedMissingReport.findMany({
      where: {
        schoolId: school.id,
        ...(isBoardingStaff
          ? { student: { hostelAssignment: { houseId: authorizedHouseId } } }
          : {}),
        ...(isTeacher
          ? { student: { classArmId: { in: teacherArmIds.length > 0 ? teacherArmIds : ['__NONE__'] } } }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
        },
        item: { select: { id: true, name: true, trackingType: true, assetReference: true } },
        locker: { select: { id: true, lockerNumber: true, building: true } },
        attachments: true,
      },
      orderBy: { reportedDate: 'desc' },
      take: 300,
    }),
    !isTeacher
      ? prisma.inventoryReminderNotification.findMany({
          where: { schoolId: school.id },
          orderBy: { sentAt: 'desc' },
          take: 100,
        })
      : Promise.resolve([]),
    prisma.student.findMany({
      where: studentScopeWhere,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        isBoarder: true,
        classArm: { select: { id: true, label: true } },
        hostelAssignment: {
          select: {
            houseId: true,
            roomLabel: true,
            bedLabel: true,
            house: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 800,
    }),
    prisma.hostelHouse.findMany({
      where: {
        schoolId: school.id,
        ...(isBoardingStaff ? { id: session.hostelHouseId! } : {}),
      },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.academicSession.findMany({
      where: { schoolId: school.id },
      select: { id: true, label: true },
      orderBy: { label: 'desc' },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: school.id } },
      select: { id: true, label: true, sessionId: true },
      orderBy: { startDate: 'desc' },
    }),
  ]);

  const now = new Date();
  const enrichedAllocations = allocationsRaw.map((al) => {
    const overdue = isAllocationOverdue(al, now);
    const remainingQty = Math.max(
      0,
      al.quantityIssued - al.quantityReturned - al.quantityDamaged - al.quantityMissing
    );
    return {
      ...al,
      remainingQty,
      isOverdue: overdue,
      issueDate: al.issueDate.toISOString(),
      expectedReturnDate: al.expectedReturnDate?.toISOString() ?? null,
      actualReturnDate: al.actualReturnDate?.toISOString() ?? null,
      acknowledgedAt: al.acknowledgedAt?.toISOString() ?? null,
      lastRemindedAt: al.lastRemindedAt?.toISOString() ?? null,
      createdAt: al.createdAt.toISOString(),
      updatedAt: al.updatedAt.toISOString(),
    };
  });

  // Compute genuine reports from live DB records
  const lockersByClassMap = new Map<string, number>();
  const lockersByHouseMap = new Map<string, { houseName: string; total: number; assigned: number; available: number }>();

  for (const lk of allSchoolLockersStats) {
    const hName = lk.hostelHouse?.name ?? 'Day / General Campus';
    const cur = lockersByHouseMap.get(hName) ?? {
      houseName: hName,
      total: 0,
      assigned: 0,
      available: 0,
    };
    cur.total += 1;
    if (lk.status === 'ASSIGNED') cur.assigned += 1;
    else if (lk.status === 'AVAILABLE') cur.available += 1;
    lockersByHouseMap.set(hName, cur);

    for (const a of lk.assignments) {
      lockersByClassMap.set(a.classArmLabel, (lockersByClassMap.get(a.classArmLabel) ?? 0) + 1);
    }
  }

  return NextResponse.json({
    school: { id: school.id, name: school.name, code: school.code },
    roleScope: isBoardingStaff ? 'BOARDING_STAFF' : isTeacher ? 'TEACHER' : 'ADMIN',
    permissions: perms,
    settings,
    channelCapabilities: getPtaChannelCapabilities(),
    stats: {
      totalLockers: allSchoolLockersStats.length,
      availableLockers: allSchoolLockersStats.filter((l) => l.status === 'AVAILABLE').length,
      assignedLockers: allSchoolLockersStats.filter((l) => l.status === 'ASSIGNED').length,
      maintenanceLockers: allSchoolLockersStats.filter((l) => l.status === 'MAINTENANCE').length,
      damagedLockers: allSchoolLockersStats.filter((l) => l.status === 'DAMAGED').length,
      decommissionedLockers: allSchoolLockersStats.filter((l) => l.status === 'DECOMMISSIONED').length,
      totalCatalogItems: itemsRaw.length,
      lowStockItems: itemsRaw.filter(
        (i) => i.trackingType === 'CONSUMABLE' && i.availableQuantity <= i.minimumAlertQuantity
      ).length,
      outstandingAllocations: enrichedAllocations.filter((a) => a.remainingQty > 0).length,
      overdueAllocations: enrichedAllocations.filter((a) => a.isOverdue).length,
      returnedAllocations: enrichedAllocations.filter((a) => a.status === 'FULLY_RETURNED').length,
      openDamageMissing: damageReportsRaw.filter(
        (d) =>
          d.investigationStatus !== 'RESOLVED' &&
          d.investigationStatus !== 'REPAIRED' &&
          d.investigationStatus !== 'REPLACED'
      ).length,
      damagedItemsCount: damageReportsRaw.filter((d) => d.reportType === 'DAMAGED').length,
      missingItemsCount: damageReportsRaw.filter((d) => d.reportType === 'MISSING').length,
      pendingInspections: inspectionsRaw.filter((i) => i.status === 'ACTION_REQUIRED').length,
    },
    lockers: lockersRaw.map((l) => ({
      ...l,
      dateRegistered: l.dateRegistered.toISOString(),
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
    })),
    assignments: assignmentsRaw.map((a) => ({
      ...a,
      assignmentDate: a.assignmentDate.toISOString(),
      expectedEndDate: a.expectedEndDate?.toISOString() ?? null,
      actualEndDate: a.actualEndDate?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    })),
    inspections: inspectionsRaw.map((ins) => ({
      ...ins,
      inspectionDate: ins.inspectionDate.toISOString(),
      createdAt: ins.createdAt.toISOString(),
      updatedAt: ins.updatedAt.toISOString(),
      attachments: ins.attachments.map((att) => ({
        ...att,
        url: `/api/inventory/attachments/${att.id}`,
        createdAt: att.createdAt.toISOString(),
      })),
    })),
    categories: categoriesRaw.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    items: itemsRaw.map((i) => ({
      ...i,
      createdAt: i.createdAt.toISOString(),
      updatedAt: i.updatedAt.toISOString(),
    })),
    allocations: enrichedAllocations,
    transactions: transactionsRaw.map((t) => ({
      ...t,
      transactionDate: t.transactionDate.toISOString(),
    })),
    damageReports: damageReportsRaw.map((d) => ({
      ...d,
      reportedDate: d.reportedDate.toISOString(),
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      attachments: d.attachments.map((att) => ({
        ...att,
        url: `/api/inventory/attachments/${att.id}`,
        createdAt: att.createdAt.toISOString(),
      })),
    })),
    reminders: remindersRaw.map((r) => ({
      ...r,
      sentAt: r.sentAt.toISOString(),
    })),
    reports: canSeeReports
      ? {
          lockersByClass: Array.from(lockersByClassMap.entries()).map(([classArmLabel, count]) => ({
            classArmLabel,
            count,
          })),
          lockersByHostelHouse: Array.from(lockersByHouseMap.values()),
        }
      : null,
    referenceData: {
      students: studentsList,
      hostelHouses,
      sessions,
      terms,
    },
  });
}
