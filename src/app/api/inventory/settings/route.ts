import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getPtaChannelCapabilities } from '@/lib/pta';
import { getInventoryPermissionFlags, parseInventorySettings } from '@/lib/inventory';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);
  if (!perms.hasAny) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { inventorySettingsJson: true },
  });

  return NextResponse.json({
    settings: parseInventorySettings(school?.inventorySettingsJson),
    channelCapabilities: getPtaChannelCapabilities(),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_INVENTORY_SETTINGS',
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { inventorySettingsJson: true },
    });
    const current = parseInventorySettings(school?.inventorySettingsJson);

    const remDays =
      body.returnReminderDaysBefore !== undefined
        ? Number(body.returnReminderDaysBefore)
        : current.returnReminderDaysBefore;
    if (!Number.isInteger(remDays) || remDays < 0 || remDays > 30) {
      return NextResponse.json(
        { error: 'Return reminder lead days must be between 0 and 30.' },
        { status: 400 }
      );
    }

    const nextSettings = {
      allowSharedLockers:
        typeof body.allowSharedLockers === 'boolean'
          ? body.allowSharedLockers
          : current.allowSharedLockers,
      allowMultipleLockersPerStudent:
        typeof body.allowMultipleLockersPerStudent === 'boolean'
          ? body.allowMultipleLockersPerStudent
          : current.allowMultipleLockersPerStudent,
      requireRecipientAcknowledgement:
        typeof body.requireRecipientAcknowledgement === 'boolean'
          ? body.requireRecipientAcknowledgement
          : current.requireRecipientAcknowledgement,
      allowTeacherViewClassInventory:
        typeof body.allowTeacherViewClassInventory === 'boolean'
          ? body.allowTeacherViewClassInventory
          : current.allowTeacherViewClassInventory,
      allowParentViewWardInventory:
        typeof body.allowParentViewWardInventory === 'boolean'
          ? body.allowParentViewWardInventory
          : current.allowParentViewWardInventory,
      returnReminderDaysBefore: remDays,
      inspectionPolicyNote:
        typeof body.inspectionPolicyNote === 'string' && body.inspectionPolicyNote.trim()
          ? body.inspectionPolicyNote.trim().slice(0, 600)
          : current.inspectionPolicyNote,
    };

    await prisma.school.update({
      where: { id: session.schoolId },
      data: { inventorySettingsJson: JSON.stringify(nextSettings) },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_SETTINGS_UPDATED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: 'Updated student locker & inventory governance settings',
      metadata: nextSettings,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      settings: nextSettings,
      channelCapabilities: getPtaChannelCapabilities(),
    });
  } catch (err) {
    console.error('[PUT /api/inventory/settings]', err);
    return NextResponse.json({ error: 'Failed to update inventory settings.' }, { status: 500 });
  }
}
