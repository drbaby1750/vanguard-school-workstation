import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance-catalog';
import { verifyTeacherStudentAccess } from '@/lib/teacher-guard';
import { verifyBoardingStudentAccess } from '@/lib/boarding-guard';
import {
  getInventoryPermissionFlags,
  isAllocationOverdue,
  parseInventorySettings,
} from '@/lib/inventory';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF'],
    { moduleKey: 'INVENTORY' }
  );
  if (error) return error;

  const { id: studentId } = await context.params;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { inventorySettingsJson: true },
  });
  const settings = parseInventorySettings(school?.inventorySettingsJson);

  if (session.role === 'ADMIN' && !session.isSuperAdmin) {
    const perms = getInventoryPermissionFlags(session);
    if (!perms.hasAny && !hasPermission(session, 'MANAGE_STUDENTS')) {
      return NextResponse.json(
        { error: 'You do not have permission to view student inventory records.' },
        { status: 403 }
      );
    }
  } else if (session.role === 'TEACHER' && !session.isSuperAdmin) {
    if (!settings.allowTeacherViewClassInventory) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const ok = await verifyTeacherStudentAccess(session, studentId);
    if (!ok) {
      return NextResponse.json({ error: 'This student is outside your assigned classes.' }, { status: 403 });
    }
  } else if (session.role === 'BOARDING_STAFF' && !session.isSuperAdmin) {
    const boardingCheck = await verifyBoardingStudentAccess(session, studentId);
    if (!boardingCheck.allowed) {
      return NextResponse.json({ error: 'This student is outside your assigned boarding house.' }, { status: 403 });
    }
  }

  // Strictly reuse existing Student record as source of truth (without medicalNotes!)
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId: session.schoolId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      regNumber: true,
      isBoarder: true,
      status: true,
      classArm: { select: { id: true, label: true } },
      hostelAssignment: {
        select: {
          roomLabel: true,
          bedLabel: true,
          house: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
  }

  const [lockerAssignments, allocations, damageReports, transactions] = await Promise.all([
    prisma.lockerAssignment.findMany({
      where: { schoolId: session.schoolId, studentId: student.id },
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
            physicalCondition: true,
            status: true,
            hostelHouse: { select: { name: true } },
          },
        },
        transferredToLocker: {
          select: { id: true, lockerNumber: true, building: true },
        },
      },
      orderBy: { assignmentDate: 'desc' },
    }),
    prisma.studentInventoryAllocation.findMany({
      where: { schoolId: session.schoolId, studentId: student.id },
      include: {
        item: { select: { id: true, name: true, trackingType: true, assetReference: true } },
        category: { select: { id: true, name: true } },
      },
      orderBy: { issueDate: 'desc' },
    }),
    prisma.damagedMissingReport.findMany({
      where: { schoolId: session.schoolId, studentId: student.id },
      include: {
        item: { select: { id: true, name: true, assetReference: true } },
        locker: { select: { id: true, lockerNumber: true, building: true } },
      },
      orderBy: { reportedDate: 'desc' },
    }),
    prisma.inventoryTransaction.findMany({
      where: { schoolId: session.schoolId, studentId: student.id },
      include: {
        item: { select: { id: true, name: true, assetReference: true } },
      },
      orderBy: { transactionDate: 'desc' },
      take: 40,
    }),
  ]);

  const now = new Date();
  const activeLocker = lockerAssignments.find((a) => a.status === 'ACTIVE') ?? null;

  return NextResponse.json({
    student,
    activeLockerAssignment: activeLocker
      ? {
          ...activeLocker,
          assignmentDate: activeLocker.assignmentDate.toISOString(),
          expectedEndDate: activeLocker.expectedEndDate?.toISOString() ?? null,
          actualEndDate: activeLocker.actualEndDate?.toISOString() ?? null,
        }
      : null,
    lockerHistory: lockerAssignments.map((a) => ({
      ...a,
      assignmentDate: a.assignmentDate.toISOString(),
      expectedEndDate: a.expectedEndDate?.toISOString() ?? null,
      actualEndDate: a.actualEndDate?.toISOString() ?? null,
    })),
    allocations: allocations.map((al) => ({
      ...al,
      remainingQty: Math.max(
        0,
        al.quantityIssued - al.quantityReturned - al.quantityDamaged - al.quantityMissing
      ),
      isOverdue: isAllocationOverdue(al, now),
      issueDate: al.issueDate.toISOString(),
      expectedReturnDate: al.expectedReturnDate?.toISOString() ?? null,
      actualReturnDate: al.actualReturnDate?.toISOString() ?? null,
    })),
    damageReports: damageReports.map((d) => ({
      ...d,
      reportedDate: d.reportedDate.toISOString(),
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
    })),
    transactions: transactions.map((t) => ({
      ...t,
      transactionDate: t.transactionDate.toISOString(),
    })),
  });
}
