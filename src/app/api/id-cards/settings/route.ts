import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      logoStorageKey: true,
      idCardDefaultValidityDays: true,
      autoDeactivateCardsOnExit: true,
    },
  });

  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  return NextResponse.json({
    settings: {
      schoolName: school.name,
      schoolCode: school.code,
      schoolAddress: school.address,
      hasLogo: Boolean(school.logoStorageKey),
      logoUrl: school.logoStorageKey ? `/api/school/logo` : null,
      idCardDefaultValidityDays: school.idCardDefaultValidityDays,
      autoDeactivateCardsOnExit: school.autoDeactivateCardsOnExit,
    },
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const validityDays =
      body.idCardDefaultValidityDays !== undefined
        ? Number(body.idCardDefaultValidityDays)
        : undefined;
    if (
      validityDays !== undefined &&
      (!Number.isInteger(validityDays) || validityDays < 30 || validityDays > 1825)
    ) {
      return NextResponse.json(
        { error: 'Default validity days must be between 30 and 1825 days.' },
        { status: 400 }
      );
    }

    const autoDeactivate =
      typeof body.autoDeactivateCardsOnExit === 'boolean'
        ? body.autoDeactivateCardsOnExit
        : undefined;

    const updated = await prisma.school.update({
      where: { id: session.schoolId },
      data: {
        ...(validityDays !== undefined ? { idCardDefaultValidityDays: validityDays } : {}),
        ...(autoDeactivate !== undefined ? { autoDeactivateCardsOnExit: autoDeactivate } : {}),
      },
      select: {
        id: true,
        name: true,
        code: true,
        address: true,
        logoStorageKey: true,
        idCardDefaultValidityDays: true,
        autoDeactivateCardsOnExit: true,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ID_CARD_SETTINGS_UPDATED',
      targetType: 'School',
      targetId: updated.id,
      summary: `Updated ID card settings (validity: ${updated.idCardDefaultValidityDays}d, auto-deactivate: ${updated.autoDeactivateCardsOnExit})`,
      metadata: {
        idCardDefaultValidityDays: updated.idCardDefaultValidityDays,
        autoDeactivateCardsOnExit: updated.autoDeactivateCardsOnExit,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      settings: {
        schoolName: updated.name,
        schoolCode: updated.code,
        schoolAddress: updated.address,
        hasLogo: Boolean(updated.logoStorageKey),
        logoUrl: updated.logoStorageKey ? `/api/school/logo` : null,
        idCardDefaultValidityDays: updated.idCardDefaultValidityDays,
        autoDeactivateCardsOnExit: updated.autoDeactivateCardsOnExit,
      },
    });
  } catch (err) {
    console.error('[PUT /api/id-cards/settings]', err);
    return NextResponse.json({ error: 'Failed to update ID card settings.' }, { status: 500 });
  }
}
