import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { isAllocationOverdue, parseInventorySettings } from '@/lib/inventory';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { inventorySettingsJson: true },
  });
  const settings = parseInventorySettings(school?.inventorySettingsJson);

  if (!settings.allowParentViewWardInventory) {
    return NextResponse.json(
      {
        error:
          'Parent access to locker and student inventory records is currently disabled by school policy.',
      },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId')?.trim() || null;
  const scope = await resolveParentAccessibleStudentIds(session, requestedStudentId);
  if (scope.error) return scope.error;

  const [lockerAssignments, allocations, damageReports] = await Promise.all([
    prisma.lockerAssignment.findMany({
      where: {
        schoolId: session.schoolId,
        studentId: { in: scope.targetIds },
        status: 'ACTIVE',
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
            lockerType: true,
            physicalCondition: true,
            hostelHouse: { select: { name: true } },
          },
        },
        student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
      },
    }),
    prisma.studentInventoryAllocation.findMany({
      where: {
        schoolId: session.schoolId,
        studentId: { in: scope.targetIds },
      },
      select: {
        id: true,
        receiptNumber: true,
        studentId: true,
        quantityIssued: true,
        quantityReturned: true,
        quantityDamaged: true,
        quantityMissing: true,
        issueCondition: true,
        issueDate: true,
        expectedReturnDate: true,
        actualReturnDate: true,
        status: true,
        recipientAcknowledged: true,
        item: { select: { id: true, name: true, assetReference: true } },
        category: { select: { id: true, name: true } },
      },
      orderBy: { issueDate: 'desc' },
    }),
    prisma.damagedMissingReport.findMany({
      where: {
        schoolId: session.schoolId,
        studentId: { in: scope.targetIds },
      },
      select: {
        id: true,
        reportCode: true,
        reportType: true,
        reportedDate: true,
        investigationStatus: true,
        resolution: true,
        item: { select: { name: true } },
      },
      orderBy: { reportedDate: 'desc' },
    }),
  ]);

  const now = new Date();

  return NextResponse.json({
    lockerAssignments: lockerAssignments.map((a) => ({
      id: a.id,
      studentId: a.studentId,
      student: a.student,
      keyTag: a.keyTag,
      assignmentDate: a.assignmentDate.toISOString(),
      expectedEndDate: a.expectedEndDate?.toISOString() ?? null,
      locker: a.locker,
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
    })),
  });
}
