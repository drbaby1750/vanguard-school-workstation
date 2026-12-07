import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  DEFAULT_INVENTORY_CATEGORIES,
  getInventoryPermissionFlags,
} from '@/lib/inventory';

const VALID_MODES = new Set(['SERIALIZED_ASSET', 'CONSUMABLE']);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);
  if (!perms.canIssueInventory && !perms.canManageSettings) {
    return NextResponse.json(
      { error: 'You do not have permission to manage inventory categories.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    if (body.action === 'LOAD_DEFAULTS') {
      let createdCount = 0;
      for (const cat of DEFAULT_INVENTORY_CATEGORIES) {
        const exists = await prisma.inventoryCategory.findFirst({
          where: { schoolId: session.schoolId, name: cat.name },
          select: { id: true },
        });
        if (!exists) {
          await prisma.inventoryCategory.create({
            data: {
              schoolId: session.schoolId,
              name: cat.name,
              code: cat.code,
              description: cat.description,
              defaultTrackingMode: cat.defaultTrackingMode,
              createdById: session.userId,
            },
          });
          createdCount += 1;
        }
      }
      return NextResponse.json({ ok: true, createdCount }, { status: 201 });
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const code =
      typeof body.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase().slice(0, 20)
        : null;
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 400)
        : null;
    const defaultTrackingMode =
      typeof body.defaultTrackingMode === 'string' &&
      VALID_MODES.has(body.defaultTrackingMode.trim().toUpperCase())
        ? body.defaultTrackingMode.trim().toUpperCase()
        : 'CONSUMABLE';

    if (!name) {
      return NextResponse.json({ error: 'Category name is required.' }, { status: 400 });
    }

    let created;
    try {
      created = await prisma.inventoryCategory.create({
        data: {
          schoolId: session.schoolId,
          name,
          code,
          description,
          defaultTrackingMode,
          createdById: session.userId,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return NextResponse.json(
          { error: `Category "${name}" already exists.` },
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
      action: 'INVENTORY_CATEGORY_CREATED',
      targetType: 'InventoryCategory',
      targetId: created.id,
      summary: `Created inventory category ${created.name} (${created.defaultTrackingMode})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ category: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/categories]', err);
    return NextResponse.json({ error: 'Failed to save category.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);
  if (!perms.canIssueInventory && !perms.canManageSettings) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Category id is required.' }, { status: 400 });
    }

    const existing = await prisma.inventoryCategory.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    }

    const updated = await prisma.inventoryCategory.update({
      where: { id: existing.id },
      data: {
        name:
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim().slice(0, 100)
            : existing.name,
        code:
          body.code !== undefined
            ? typeof body.code === 'string' && body.code.trim()
              ? body.code.trim().toUpperCase().slice(0, 20)
              : null
            : existing.code,
        description:
          body.description !== undefined
            ? typeof body.description === 'string' && body.description.trim()
              ? body.description.trim().slice(0, 400)
              : null
            : existing.description,
        defaultTrackingMode:
          typeof body.defaultTrackingMode === 'string' &&
          VALID_MODES.has(body.defaultTrackingMode.trim().toUpperCase())
            ? body.defaultTrackingMode.trim().toUpperCase()
            : existing.defaultTrackingMode,
        active: typeof body.active === 'boolean' ? body.active : existing.active,
      },
    });

    return NextResponse.json({ category: updated });
  } catch (err) {
    console.error('[PATCH /api/inventory/categories]', err);
    return NextResponse.json({ error: 'Failed to update category.' }, { status: 500 });
  }
}
