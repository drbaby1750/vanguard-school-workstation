import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getInventoryPermissionFlags, LOCKER_CONDITIONS } from '@/lib/inventory';

const CONDITION_SET = new Set<string>(LOCKER_CONDITIONS);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'BOARDING_STAFF'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const isBoardingStaff = session.role === 'BOARDING_STAFF' && !session.isSuperAdmin;
  const perms = getInventoryPermissionFlags(session);

  if (!isBoardingStaff && !perms.canConductInspections) {
    return NextResponse.json(
      { error: 'You do not have permission to record locker inspections.' },
      { status: 403 }
    );
  }
  if (isBoardingStaff && !session.hostelHouseId) {
    return NextResponse.json(
      { error: 'Your boarding staff account is not assigned to a boarding house.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const lockerId = typeof body.lockerId === 'string' ? body.lockerId.trim() : '';
    const conditionObserved =
      typeof body.conditionObserved === 'string' &&
      CONDITION_SET.has(body.conditionObserved.trim().toUpperCase())
        ? body.conditionObserved.trim().toUpperCase()
        : 'GOOD';
    const findings = typeof body.findings === 'string' ? body.findings.trim().slice(0, 1500) : '';
    const maintenanceRequired = body.maintenanceRequired === true;
    const maintenanceDetails =
      typeof body.maintenanceDetails === 'string' && body.maintenanceDetails.trim()
        ? body.maintenanceDetails.trim().slice(0, 600)
        : null;
    const followUpAction =
      typeof body.followUpAction === 'string' && body.followUpAction.trim()
        ? body.followUpAction.trim().slice(0, 600)
        : null;
    const policyAcknowledged = body.policyAcknowledged !== false;
    const inspectionDate = body.inspectionDate ? new Date(body.inspectionDate) : new Date();

    if (!lockerId || !findings) {
      return NextResponse.json(
        { error: 'Locker and inspection findings are required.' },
        { status: 400 }
      );
    }
    if (!policyAcknowledged) {
      return NextResponse.json(
        { error: 'Policy confirmation is required for structural locker inspections.' },
        { status: 400 }
      );
    }

    const locker = await prisma.studentLocker.findFirst({
      where: { id: lockerId, schoolId: session.schoolId },
      include: {
        assignments: {
          where: { status: 'ACTIVE' },
          take: 1,
          orderBy: { assignmentDate: 'desc' },
        },
      },
    });
    if (!locker) {
      return NextResponse.json({ error: 'Locker not found.' }, { status: 404 });
    }
    if (isBoardingStaff && locker.hostelHouseId !== session.hostelHouseId) {
      return NextResponse.json(
        { error: 'Boarding staff can only inspect lockers in their assigned boarding house.' },
        { status: 403 }
      );
    }

    const activeAssignment = locker.assignments[0] ?? null;
    const nextInspectionStatus =
      maintenanceRequired || conditionObserved === 'NEEDS_REPAIR' || conditionObserved === 'DAMAGED'
        ? 'ACTION_REQUIRED'
        : 'COMPLETED';

    const inspection = await prisma.$transaction(
      async (tx) => {
        const rec = await tx.lockerInspection.create({
          data: {
            schoolId: session.schoolId,
            lockerId: locker.id,
            studentId: activeAssignment?.studentId ?? null,
            assignmentId: activeAssignment?.id ?? null,
            inspectionDate,
            inspectorId: session.userId,
            inspectorName: session.name,
            conditionObserved,
            findings,
            maintenanceRequired,
            maintenanceDetails,
            followUpAction,
            policyAcknowledged,
            status: nextInspectionStatus,
          },
          include: {
            locker: { select: { id: true, lockerNumber: true, building: true } },
            student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
            attachments: true,
          },
        });

        await tx.studentLocker.update({
          where: { id: locker.id },
          data: {
            physicalCondition: conditionObserved,
            ...(conditionObserved === 'DAMAGED' && !activeAssignment
              ? { status: 'DAMAGED' }
              : maintenanceRequired && !activeAssignment
                ? { status: 'MAINTENANCE' }
                : {}),
            ...(maintenanceDetails ? { maintenanceNotes: maintenanceDetails } : {}),
          },
        });

        return rec;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'LOCKER_INSPECTION_RECORDED',
      targetType: 'LockerInspection',
      targetId: inspection.id,
      summary: `Inspected locker ${locker.lockerNumber} (${conditionObserved}, maintenanceRequired=${maintenanceRequired})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ inspection }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/inspections]', err);
    return NextResponse.json({ error: 'Failed to record locker inspection.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'BOARDING_STAFF'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const isBoardingStaff = session.role === 'BOARDING_STAFF' && !session.isSuperAdmin;
  const perms = getInventoryPermissionFlags(session);
  if (!isBoardingStaff && !perms.canConductInspections && !perms.canEditLockers) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Inspection id is required.' }, { status: 400 });
    }

    const existing = await prisma.lockerInspection.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { locker: { select: { hostelHouseId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Inspection record not found.' }, { status: 404 });
    }
    if (isBoardingStaff && existing.locker.hostelHouseId !== session.hostelHouseId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const nextStatus =
      typeof body.status === 'string' &&
      ['COMPLETED', 'ACTION_REQUIRED', 'RESOLVED'].includes(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : existing.status;

    const updated = await prisma.lockerInspection.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        followUpAction:
          typeof body.followUpAction === 'string'
            ? body.followUpAction.trim().slice(0, 600) || null
            : existing.followUpAction,
      },
    });

    return NextResponse.json({ inspection: updated });
  } catch (err) {
    console.error('[PATCH /api/inventory/inspections]', err);
    return NextResponse.json({ error: 'Failed to update inspection.' }, { status: 500 });
  }
}
