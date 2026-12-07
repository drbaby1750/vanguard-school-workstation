import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  allocateDamageReportCode,
  allocateInventoryReceiptCode,
  INVENTORY_CONDITIONS,
  parseInventorySettings,
} from '@/lib/inventory';

const ISSUE_CONDITION_SET = new Set(['NEW', 'GOOD', 'FAIR', 'WORN']);
const CONDITION_SET = new Set<string>(INVENTORY_CONDITIONS);

class AllocationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'ISSUE_INVENTORY',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    const quantity = Number(body.quantity ?? 1);
    const issueConditionRaw =
      typeof body.issueCondition === 'string' ? body.issueCondition.trim().toUpperCase() : 'GOOD';
    const issueCondition = ISSUE_CONDITION_SET.has(issueConditionRaw) ? issueConditionRaw : 'GOOD';
    const issueDate = body.issueDate ? new Date(body.issueDate) : new Date();
    const expectedReturnDate = body.expectedReturnDate ? new Date(body.expectedReturnDate) : null;
    const recipientAcknowledged = body.recipientAcknowledged === true;
    const acknowledgedByNameInput =
      typeof body.acknowledgedByName === 'string' && body.acknowledgedByName.trim()
        ? body.acknowledgedByName.trim().slice(0, 120)
        : null;
    const issueNotes =
      typeof body.issueNotes === 'string' && body.issueNotes.trim()
        ? body.issueNotes.trim().slice(0, 500)
        : null;
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 120)
        : null;

    if (!studentId || !itemId || !Number.isInteger(quantity) || quantity < 1) {
      return NextResponse.json(
        { error: 'Student, item, and a whole quantity of at least 1 are required.' },
        { status: 400 }
      );
    }
    if (Number.isNaN(issueDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid issue date.' }, { status: 400 });
    }
    if (expectedReturnDate && Number.isNaN(expectedReturnDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid expected return date.' }, { status: 400 });
    }

    if (idempotencyKey) {
      const existingByKey = await prisma.studentInventoryAllocation.findUnique({
        where: { idempotencyKey },
        select: { id: true, receiptNumber: true },
      });
      if (existingByKey) {
        return NextResponse.json(
          {
            error: `Duplicate issuance prevented (receipt ${existingByKey.receiptNumber} already exists).`,
          },
          { status: 409 }
        );
      }
    }

    const [school, student] = await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { code: true, inventorySettingsJson: true },
      }),
      prisma.student.findFirst({
        where: { id: studentId, schoolId: session.schoolId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          status: true,
        },
      }),
    ]);

    if (!school || !student || student.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Active student not found in this school.' },
        { status: 404 }
      );
    }

    const settings = parseInventorySettings(school.inventorySettingsJson);
    if (settings.requireRecipientAcknowledgement && !recipientAcknowledged) {
      return NextResponse.json(
        {
          error:
            'School inventory policy requires student or recipient acknowledgement before confirming issuance.',
        },
        { status: 400 }
      );
    }

    const receiptNumber = await allocateInventoryReceiptCode(session.schoolId, school.code);
    const acknowledgedByName = recipientAcknowledged
      ? acknowledgedByNameInput ?? `${student.firstName} ${student.lastName}`
      : null;

    const allocation = await prisma.$transaction(
      async (tx) => {
        const item = await tx.inventoryItem.findFirst({
          where: { id: itemId, schoolId: session.schoolId },
          include: { category: { select: { id: true, name: true } } },
        });
        if (!item) {
          throw new AllocationError('Inventory item not found.', 404);
        }
        if (
          item.status === 'DAMAGED' ||
          item.status === 'MISSING' ||
          item.status === 'MAINTENANCE' ||
          item.status === 'RETIRED'
        ) {
          throw new AllocationError(
            `Item "${item.name}" is currently marked ${item.status} and cannot be issued.`,
            409
          );
        }

        if (item.trackingType === 'SERIALIZED_ASSET') {
          if (quantity !== 1) {
            throw new AllocationError(
              'Individually tracked assets must be issued with quantity = 1.',
              400
            );
          }
          // Atomic claim guarantees no two students receive the same serialized asset simultaneously
          const claimed = await tx.inventoryItem.updateMany({
            where: {
              id: item.id,
              schoolId: session.schoolId,
              status: 'AVAILABLE',
              availableQuantity: 1,
            },
            data: {
              availableQuantity: 0,
              status: 'ASSIGNED',
            },
          });
          if (claimed.count === 0) {
            throw new AllocationError(
              `Asset "${item.name}" (${item.assetReference || item.id}) is already issued or unavailable.`,
              409
            );
          }
        } else {
          // Atomic decrement prevents race-condition negative inventory stock
          const decremented = await tx.inventoryItem.updateMany({
            where: {
              id: item.id,
              schoolId: session.schoolId,
              availableQuantity: { gte: quantity },
            },
            data: {
              availableQuantity: { decrement: quantity },
            },
          });
          if (decremented.count === 0) {
            throw new AllocationError(
              `Insufficient stock for "${item.name}". Available: ${item.availableQuantity}, requested: ${quantity}.`,
              409
            );
          }
          const refreshed = await tx.inventoryItem.findUnique({
            where: { id: item.id },
            select: { availableQuantity: true },
          });
          if (refreshed && refreshed.availableQuantity === 0) {
            await tx.inventoryItem.update({
              where: { id: item.id },
              data: { status: 'OUT_OF_STOCK' },
            });
          }
        }

        const created = await tx.studentInventoryAllocation.create({
          data: {
            schoolId: session.schoolId,
            receiptNumber,
            studentId: student.id,
            itemId: item.id,
            categoryId: item.categoryId,
            quantityIssued: quantity,
            issueCondition,
            issueDate,
            expectedReturnDate,
            status: 'ISSUED',
            issuedById: session.userId,
            issuedByName: session.name,
            recipientAcknowledged,
            acknowledgedByName,
            acknowledgedAt: recipientAcknowledged ? new Date() : null,
            issueNotes,
            idempotencyKey,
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
            category: { select: { id: true, name: true } },
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            schoolId: session.schoolId,
            itemId: item.id,
            allocationId: created.id,
            studentId: student.id,
            transactionType: 'ISSUE',
            quantity,
            conditionBefore: item.condition,
            conditionAfter: issueCondition,
            notes: `Receipt ${receiptNumber}: issued ${quantity}x ${item.name} to ${student.firstName} ${student.lastName}`,
            performedById: session.userId,
            performedByName: session.name,
          },
        });

        return created;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_ITEM_ISSUED',
      targetType: 'StudentInventoryAllocation',
      targetId: allocation.id,
      summary: `Issued ${quantity}x ${allocation.item.name} (${receiptNumber}) to ${student.firstName} ${student.lastName}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ allocation }, { status: 201 });
  } catch (err) {
    if (err instanceof AllocationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/inventory/allocations]', err);
    return NextResponse.json({ error: 'Failed to issue inventory item.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'RETURN_INVENTORY',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const allocationId =
      typeof body.allocationId === 'string' ? body.allocationId.trim() : '';
    const rawQty = Number(body.quantity ?? 1);
    const returnDate = body.returnDate ? new Date(body.returnDate) : new Date();
    const returnStatusRaw =
      typeof body.returnStatus === 'string'
        ? body.returnStatus.trim().toUpperCase()
        : 'FULLY_RETURNED';
    const returnedConditionRaw =
      typeof body.returnedCondition === 'string'
        ? body.returnedCondition.trim().toUpperCase()
        : 'GOOD';
    const returnedCondition = CONDITION_SET.has(returnedConditionRaw)
      ? returnedConditionRaw
      : 'GOOD';
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 500)
        : null;

    if (!allocationId || !Number.isInteger(rawQty) || rawQty < 1) {
      return NextResponse.json(
        { error: 'Allocation record and a return quantity of at least 1 are required.' },
        { status: 400 }
      );
    }
    if (Number.isNaN(returnDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid return date.' }, { status: 400 });
    }

    const validStatuses = new Set([
      'FULLY_RETURNED',
      'PARTIALLY_RETURNED',
      'DAMAGED',
      'MISSING',
      'PENDING_INSPECTION',
    ]);
    if (!validStatuses.has(returnStatusRaw)) {
      return NextResponse.json({ error: 'Invalid return status.' }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true },
    });

    const damageCode =
      returnStatusRaw === 'DAMAGED' || returnStatusRaw === 'MISSING'
        ? await allocateDamageReportCode(session.schoolId, school?.code ?? 'VSW')
        : null;

    const updated = await prisma.$transaction(
      async (tx) => {
        const alloc = await tx.studentInventoryAllocation.findFirst({
          where: { id: allocationId, schoolId: session.schoolId },
          include: {
            item: true,
            student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
          },
        });
        if (!alloc) {
          throw new AllocationError('Inventory allocation not found.', 404);
        }

        const remaining =
          alloc.quantityIssued -
          alloc.quantityReturned -
          alloc.quantityDamaged -
          alloc.quantityMissing;

        if (remaining <= 0) {
          throw new AllocationError('All units in this allocation have already been settled.', 400);
        }
        if (rawQty > remaining) {
          throw new AllocationError(
            `Cannot return ${rawQty} unit(s); only ${remaining} unit(s) remain outstanding.`,
            400
          );
        }

        let incReturned = 0;
        let incDamaged = 0;
        let incMissing = 0;
        let txType = 'PARTIAL_RETURN';

        if (returnStatusRaw === 'FULLY_RETURNED' || returnStatusRaw === 'PARTIALLY_RETURNED') {
          incReturned = rawQty;
          txType = rawQty === remaining && alloc.quantityDamaged === 0 && alloc.quantityMissing === 0
            ? 'FULL_RETURN'
            : 'PARTIAL_RETURN';

          // Restore usable quantity to inventory ONLY on valid undamaged return
          if (alloc.item.trackingType === 'SERIALIZED_ASSET') {
            await tx.inventoryItem.update({
              where: { id: alloc.itemId },
              data: {
                availableQuantity: 1,
                status: 'AVAILABLE',
                condition: returnedCondition,
              },
            });
          } else {
            const nextAvail = Math.min(alloc.item.totalQuantity, alloc.item.availableQuantity + rawQty);
            await tx.inventoryItem.update({
              where: { id: alloc.itemId },
              data: {
                availableQuantity: nextAvail,
                status: nextAvail > 0 ? 'AVAILABLE' : 'OUT_OF_STOCK',
              },
            });
          }
        } else if (returnStatusRaw === 'DAMAGED') {
          incDamaged = rawQty;
          txType = 'RETURN_DAMAGED';
          if (alloc.item.trackingType === 'SERIALIZED_ASSET') {
            await tx.inventoryItem.update({
              where: { id: alloc.itemId },
              data: {
                availableQuantity: 0,
                status: 'DAMAGED',
                condition: 'DAMAGED',
              },
            });
          }
          await tx.damagedMissingReport.create({
            data: {
              schoolId: session.schoolId,
              reportCode: damageCode!,
              reportType: 'DAMAGED',
              studentId: alloc.studentId,
              itemId: alloc.itemId,
              allocationId: alloc.id,
              assetReference: alloc.item.assetReference,
              quantityAffected: rawQty,
              reportedCondition: returnedCondition === 'GOOD' ? 'DAMAGED' : returnedCondition,
              description: notes || `Returned damaged (${rawQty}x ${alloc.item.name})`,
              reportedById: session.userId,
              reportedByName: session.name,
              investigationStatus: 'REPORTED',
            },
          });
        } else if (returnStatusRaw === 'MISSING') {
          incMissing = rawQty;
          txType = 'RETURN_MISSING';
          if (alloc.item.trackingType === 'SERIALIZED_ASSET') {
            await tx.inventoryItem.update({
              where: { id: alloc.itemId },
              data: {
                availableQuantity: 0,
                status: 'MISSING',
                condition: 'MISSING',
              },
            });
          }
          await tx.damagedMissingReport.create({
            data: {
              schoolId: session.schoolId,
              reportCode: damageCode!,
              reportType: 'MISSING',
              studentId: alloc.studentId,
              itemId: alloc.itemId,
              allocationId: alloc.id,
              assetReference: alloc.item.assetReference,
              quantityAffected: rawQty,
              reportedCondition: 'MISSING',
              description: notes || `Reported missing on return (${rawQty}x ${alloc.item.name})`,
              reportedById: session.userId,
              reportedByName: session.name,
              investigationStatus: 'REPORTED',
            },
          });
        } else {
          // PENDING_INSPECTION: preserves remaining units out of available stock until cleared
          txType = 'PENDING_INSPECTION';
        }

        const nextReturned = alloc.quantityReturned + incReturned;
        const nextDamaged = alloc.quantityDamaged + incDamaged;
        const nextMissing = alloc.quantityMissing + incMissing;
        const afterRemaining =
          alloc.quantityIssued - nextReturned - nextDamaged - nextMissing;

        let finalStatus: string;
        if (returnStatusRaw === 'PENDING_INSPECTION') {
          finalStatus = 'PENDING_INSPECTION';
        } else if (afterRemaining > 0) {
          finalStatus = 'PARTIALLY_RETURNED';
        } else if (nextDamaged > 0 && nextReturned === 0 && nextMissing === 0) {
          finalStatus = 'DAMAGED';
        } else if (nextMissing > 0 && nextReturned === 0 && nextDamaged === 0) {
          finalStatus = 'MISSING';
        } else {
          finalStatus = 'FULLY_RETURNED';
        }

        const saved = await tx.studentInventoryAllocation.update({
          where: { id: alloc.id },
          data: {
            quantityReturned: nextReturned,
            quantityDamaged: nextDamaged,
            quantityMissing: nextMissing,
            actualReturnDate: afterRemaining === 0 ? returnDate : alloc.actualReturnDate,
            status: finalStatus,
          },
          include: {
            student: {
              select: { id: true, firstName: true, lastName: true, regNumber: true },
            },
            item: { select: { id: true, name: true, trackingType: true, assetReference: true } },
            category: { select: { id: true, name: true } },
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            schoolId: session.schoolId,
            itemId: alloc.itemId,
            allocationId: alloc.id,
            studentId: alloc.studentId,
            transactionType: txType,
            quantity: rawQty,
            conditionBefore: alloc.issueCondition,
            conditionAfter: returnedCondition,
            notes:
              notes ||
              `Return processed (${finalStatus}): ${rawQty}x ${alloc.item.name}`,
            performedById: session.userId,
            performedByName: session.name,
            transactionDate: returnDate,
          },
        });

        return saved;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_ITEM_RETURNED',
      targetType: 'StudentInventoryAllocation',
      targetId: updated.id,
      summary: `Recorded ${returnStatusRaw} (${rawQty}x ${updated.item.name}) for ${updated.student.firstName} ${updated.student.lastName} -> ${updated.status}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ allocation: updated });
  } catch (err) {
    if (err instanceof AllocationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/inventory/allocations]', err);
    return NextResponse.json({ error: 'Failed to process inventory return.' }, { status: 500 });
  }
}
