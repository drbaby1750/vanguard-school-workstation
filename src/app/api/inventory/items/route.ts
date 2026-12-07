import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { INVENTORY_CONDITIONS } from '@/lib/inventory';

const TRACKING_SET = new Set(['SERIALIZED_ASSET', 'CONSUMABLE']);
const CONDITION_SET = new Set<string>(INVENTORY_CONDITIONS);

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

    const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 140) : '';
    const trackingType =
      typeof body.trackingType === 'string' && TRACKING_SET.has(body.trackingType.trim().toUpperCase())
        ? body.trackingType.trim().toUpperCase()
        : 'CONSUMABLE';
    const assetReference =
      typeof body.assetReference === 'string' && body.assetReference.trim()
        ? body.assetReference.trim().slice(0, 80)
        : null;
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 600)
        : null;
    const location =
      typeof body.location === 'string' && body.location.trim()
        ? body.location.trim().slice(0, 120)
        : null;
    const hostelHouseId =
      typeof body.hostelHouseId === 'string' && body.hostelHouseId.trim()
        ? body.hostelHouseId.trim()
        : null;
    const condition =
      typeof body.condition === 'string' && CONDITION_SET.has(body.condition.trim().toUpperCase())
        ? body.condition.trim().toUpperCase()
        : 'GOOD';
    const rawQty = Number(body.totalQuantity ?? 1);
    const totalQuantity =
      trackingType === 'SERIALIZED_ASSET'
        ? 1
        : Number.isInteger(rawQty) && rawQty >= 1
          ? rawQty
          : 0;
    const minimumAlertQuantity =
      Number.isInteger(Number(body.minimumAlertQuantity)) && Number(body.minimumAlertQuantity) >= 0
        ? Number(body.minimumAlertQuantity)
        : 0;

    if (!categoryId || !name || totalQuantity < 1) {
      return NextResponse.json(
        { error: 'Category, item name, and a quantity of at least 1 are required.' },
        { status: 400 }
      );
    }

    if (trackingType === 'SERIALIZED_ASSET' && !assetReference) {
      return NextResponse.json(
        { error: 'Individually tracked assets require a unique asset/serial reference.' },
        { status: 400 }
      );
    }

    const [cat, house] = await Promise.all([
      prisma.inventoryCategory.findFirst({
        where: { id: categoryId, schoolId: session.schoolId },
        select: { id: true, name: true },
      }),
      hostelHouseId
        ? prisma.hostelHouse.findFirst({
            where: { id: hostelHouseId, schoolId: session.schoolId },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (!cat) {
      return NextResponse.json({ error: 'Inventory category not found.' }, { status: 404 });
    }
    if (hostelHouseId && !house) {
      return NextResponse.json({ error: 'Boarding house not found.' }, { status: 404 });
    }

    let created;
    try {
      created = await prisma.$transaction(
        async (tx) => {
          const item = await tx.inventoryItem.create({
            data: {
              schoolId: session.schoolId,
              categoryId: cat.id,
              name,
              trackingType,
              assetReference,
              description,
              location,
              hostelHouseId,
              totalQuantity,
              availableQuantity: totalQuantity,
              minimumAlertQuantity,
              condition,
              status: 'AVAILABLE',
              createdById: session.userId,
            },
            include: {
              category: { select: { id: true, name: true, code: true } },
              hostelHouse: { select: { id: true, name: true } },
            },
          });

          await tx.inventoryTransaction.create({
            data: {
              schoolId: session.schoolId,
              itemId: item.id,
              transactionType: 'STOCK_ADJUSTMENT',
              quantity: totalQuantity,
              conditionAfter: condition,
              notes: `Initial registration (${trackingType})`,
              performedById: session.userId,
              performedByName: session.name,
            },
          });

          return item;
        },
        { maxWait: 10000, timeout: 20000 }
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return NextResponse.json(
          { error: `Asset reference "${assetReference}" is already registered.` },
          { status: 409 }
        );
      }
      throw err;
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_ITEM_REGISTERED',
      targetType: 'InventoryItem',
      targetId: created.id,
      summary: `Registered ${trackingType} item "${created.name}" (${assetReference || `qty ${totalQuantity}`})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/items]', err);
    return NextResponse.json({ error: 'Failed to register inventory item.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'ISSUE_INVENTORY',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Item id is required.' }, { status: 400 });
    }

    const existing = await prisma.inventoryItem.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const quantityDelta =
      body.quantityDelta !== undefined ? Math.trunc(Number(body.quantityDelta)) : 0;
    if (existing.trackingType === 'SERIALIZED_ASSET' && quantityDelta !== 0) {
      return NextResponse.json(
        { error: 'Individually tracked serialized assets have a fixed quantity of 1.' },
        { status: 400 }
      );
    }

    const nextTotal = existing.totalQuantity + quantityDelta;
    const nextAvailable = existing.availableQuantity + quantityDelta;
    if (nextTotal < 0 || nextAvailable < 0 || nextAvailable > nextTotal) {
      return NextResponse.json(
        { error: 'Quantity adjustment would produce invalid negative available or total stock.' },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        const nextStatus =
          typeof body.status === 'string'
            ? body.status.trim().toUpperCase()
            : existing.trackingType === 'CONSUMABLE'
              ? nextAvailable === 0
                ? 'OUT_OF_STOCK'
                : 'AVAILABLE'
              : existing.status;

        const row = await tx.inventoryItem.update({
          where: { id: existing.id },
          data: {
            name:
              typeof body.name === 'string' && body.name.trim()
                ? body.name.trim().slice(0, 140)
                : existing.name,
            description:
              body.description !== undefined
                ? typeof body.description === 'string' && body.description.trim()
                  ? body.description.trim().slice(0, 600)
                  : null
                : existing.description,
            location:
              body.location !== undefined
                ? typeof body.location === 'string' && body.location.trim()
                  ? body.location.trim().slice(0, 120)
                  : null
                : existing.location,
            minimumAlertQuantity:
              Number.isInteger(Number(body.minimumAlertQuantity)) &&
              Number(body.minimumAlertQuantity) >= 0
                ? Number(body.minimumAlertQuantity)
                : existing.minimumAlertQuantity,
            condition:
              typeof body.condition === 'string' &&
              CONDITION_SET.has(body.condition.trim().toUpperCase())
                ? body.condition.trim().toUpperCase()
                : existing.condition,
            totalQuantity: nextTotal,
            availableQuantity: nextAvailable,
            status: nextStatus,
          },
          include: {
            category: { select: { id: true, name: true, code: true } },
            hostelHouse: { select: { id: true, name: true } },
          },
        });

        if (quantityDelta !== 0) {
          await tx.inventoryTransaction.create({
            data: {
              schoolId: session.schoolId,
              itemId: row.id,
              transactionType: 'STOCK_ADJUSTMENT',
              quantity: quantityDelta,
              conditionBefore: existing.condition,
              conditionAfter: row.condition,
              notes:
                typeof body.notes === 'string' && body.notes.trim()
                  ? body.notes.trim().slice(0, 300)
                  : `Adjusted stock by ${quantityDelta > 0 ? `+${quantityDelta}` : quantityDelta}`,
              performedById: session.userId,
              performedByName: session.name,
            },
          });
        }

        return row;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error('[PATCH /api/inventory/items]', err);
    return NextResponse.json({ error: 'Failed to update inventory item.' }, { status: 500 });
  }
}
