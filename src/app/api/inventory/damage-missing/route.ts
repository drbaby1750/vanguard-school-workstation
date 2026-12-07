import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  allocateDamageReportCode,
  DAMAGE_INVESTIGATION_STATUSES,
  getInventoryPermissionFlags,
} from '@/lib/inventory';

const STATUS_SET = new Set<string>(DAMAGE_INVESTIGATION_STATUSES);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const reportType =
      typeof body.reportType === 'string' && body.reportType.trim().toUpperCase() === 'MISSING'
        ? 'MISSING'
        : 'DAMAGED';

    if (reportType === 'DAMAGED' && !perms.canRecordDamage) {
      return NextResponse.json(
        { error: 'You do not have permission to record damaged items.' },
        { status: 403 }
      );
    }
    if (reportType === 'MISSING' && !perms.canRecordMissing) {
      return NextResponse.json(
        { error: 'You do not have permission to record missing items.' },
        { status: 403 }
      );
    }

    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    const allocationId =
      typeof body.allocationId === 'string' && body.allocationId.trim()
        ? body.allocationId.trim()
        : null;
    const lockerId =
      typeof body.lockerId === 'string' && body.lockerId.trim() ? body.lockerId.trim() : null;
    const reportedCondition =
      typeof body.reportedCondition === 'string' && body.reportedCondition.trim()
        ? body.reportedCondition.trim().slice(0, 60)
        : reportType;
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
    const quantityAffected =
      Number.isInteger(Number(body.quantityAffected)) && Number(body.quantityAffected) >= 1
        ? Number(body.quantityAffected)
        : 1;

    if (!studentId || !itemId || !description) {
      return NextResponse.json(
        { error: 'Student, item, and description of damage or loss are required.' },
        { status: 400 }
      );
    }

    const [school, student, item] = await Promise.all([
      prisma.school.findUnique({ where: { id: session.schoolId }, select: { code: true } }),
      prisma.student.findFirst({
        where: { id: studentId, schoolId: session.schoolId },
        select: { id: true, firstName: true, lastName: true, regNumber: true },
      }),
      prisma.inventoryItem.findFirst({
        where: { id: itemId, schoolId: session.schoolId },
      }),
    ]);

    if (!student || !item) {
      return NextResponse.json(
        { error: 'Student or inventory item not found in this school.' },
        { status: 404 }
      );
    }

    const reportCode = await allocateDamageReportCode(session.schoolId, school?.code ?? 'VSW');

    // Note: Intentionally never creates FeeInvoice or automatic monetary penalty
    const created = await prisma.$transaction(
      async (tx) => {
        const rep = await tx.damagedMissingReport.create({
          data: {
            schoolId: session.schoolId,
            reportCode,
            reportType,
            studentId: student.id,
            itemId: item.id,
            allocationId,
            lockerId,
            assetReference: item.assetReference,
            quantityAffected,
            reportedCondition,
            description,
            reportedById: session.userId,
            reportedByName: session.name,
            investigationStatus: 'REPORTED',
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
        });

        if (item.trackingType === 'SERIALIZED_ASSET') {
          await tx.inventoryItem.update({
            where: { id: item.id },
            data: {
              availableQuantity: 0,
              status: reportType,
              condition: reportType,
            },
          });
        }

        await tx.inventoryTransaction.create({
          data: {
            schoolId: session.schoolId,
            itemId: item.id,
            allocationId,
            studentId: student.id,
            lockerId,
            transactionType: 'STATUS_CHANGE',
            quantity: quantityAffected,
            conditionBefore: item.condition,
            conditionAfter: reportedCondition,
            notes: `${reportCode} (${reportType}): ${description}`,
            performedById: session.userId,
            performedByName: session.name,
          },
        });

        return rep;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: `INVENTORY_${reportType}_REPORTED`,
      targetType: 'DamagedMissingReport',
      targetId: created.id,
      summary: `Logged ${reportType} report ${created.reportCode} for ${item.name} (${student.firstName} ${student.lastName})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ report: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/damage-missing]', err);
    return NextResponse.json({ error: 'Failed to log damaged/missing report.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Report id is required.' }, { status: 400 });
    }

    const existing = await prisma.damagedMissingReport.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { item: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Damaged/missing report not found.' }, { status: 404 });
    }

    if (existing.reportType === 'DAMAGED' && !perms.canRecordDamage) {
      return NextResponse.json(
        { error: 'You do not have permission to update damaged item reports.' },
        { status: 403 }
      );
    }
    if (existing.reportType === 'MISSING' && !perms.canRecordMissing) {
      return NextResponse.json(
        { error: 'You do not have permission to update missing item reports.' },
        { status: 403 }
      );
    }

    const nextStatus =
      typeof body.investigationStatus === 'string' &&
      STATUS_SET.has(body.investigationStatus.trim().toUpperCase())
        ? body.investigationStatus.trim().toUpperCase()
        : existing.investigationStatus;
    const isResolved =
      nextStatus === 'REPAIRED' || nextStatus === 'REPLACED' || nextStatus === 'RESOLVED';

    const updated = await prisma.$transaction(
      async (tx) => {
        const rep = await tx.damagedMissingReport.update({
          where: { id: existing.id },
          data: {
            investigationStatus: nextStatus,
            resolution:
              body.resolution !== undefined
                ? typeof body.resolution === 'string' && body.resolution.trim()
                  ? body.resolution.trim().slice(0, 1000)
                  : null
                : existing.resolution,
            repairOrReplacementDetails:
              body.repairOrReplacementDetails !== undefined
                ? typeof body.repairOrReplacementDetails === 'string' &&
                  body.repairOrReplacementDetails.trim()
                  ? body.repairOrReplacementDetails.trim().slice(0, 1000)
                  : null
                : existing.repairOrReplacementDetails,
            resolvedAt: isResolved ? existing.resolvedAt ?? new Date() : null,
            resolvedById: isResolved ? session.userId : null,
            resolvedByName: isResolved ? session.name : null,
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
        });

        // If serialized asset repaired or replaced, restore availability cleanly
        if (
          (nextStatus === 'REPAIRED' || nextStatus === 'REPLACED') &&
          existing.item.trackingType === 'SERIALIZED_ASSET'
        ) {
          await tx.inventoryItem.update({
            where: { id: existing.itemId },
            data: {
              availableQuantity: 1,
              status: 'AVAILABLE',
              condition: 'GOOD',
            },
          });
        }

        return rep;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_DAMAGE_REPORT_UPDATED',
      targetType: 'DamagedMissingReport',
      targetId: updated.id,
      summary: `Updated ${existing.reportCode} status (${existing.investigationStatus} -> ${updated.investigationStatus})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error('[PATCH /api/inventory/damage-missing]', err);
    return NextResponse.json({ error: 'Failed to update report.' }, { status: 500 });
  }
}
