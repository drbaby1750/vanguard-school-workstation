import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  deleteMedicalMediaObject,
  getMedicalMediaObject,
  putMedicalMediaObject,
} from '@/lib/media-storage';
import { validateIdPhotoBuffer } from '@/lib/qr-tokens';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function GET() {
  const { session, error } = await requireApiAuth([
    'ADMIN',
    'TEACHER',
    'BOARDING_STAFF',
    'MEDICAL_STAFF',
    'PARENT',
  ]);
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { logoStorageKey: true, logoMimeType: true },
  });

  if (!school?.logoStorageKey) {
    return NextResponse.json({ error: 'School logo not configured' }, { status: 404 });
  }

  try {
    const data = await getMedicalMediaObject(school.logoStorageKey);
    if (!data) {
      return NextResponse.json({ error: 'Logo object not found in storage' }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': school.logoMimeType || 'image/png',
        'Content-Length': String(data.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (err) {
    console.error('[GET /api/school/logo]', err);
    return NextResponse.json({ error: 'Unable to read school logo' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN']);
  if (error) return error;

  if (
    !session.isSuperAdmin &&
    !hasPermission(session, 'CONFIGURE_SCHOOL') &&
    !hasPermission(session, 'MANAGE_ID_CARDS')
  ) {
    return NextResponse.json(
      { error: 'Forbidden: CONFIGURE_SCHOOL or MANAGE_ID_CARDS permission required.' },
      { status: 403 }
    );
  }

  try {
    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, name: true, logoStorageKey: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School not found' }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get('logo');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Logo image file is required.' }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const check = validateIdPhotoBuffer(file.type, bytes.length, bytes);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const ext = EXT_BY_MIME[file.type] || 'png';
    const nextKey = `school-logos/${session.schoolId}/${crypto.randomUUID()}.${ext}`;
    await putMedicalMediaObject(nextKey, bytes, file.type);

    if (school.logoStorageKey) {
      await deleteMedicalMediaObject(school.logoStorageKey).catch(() => undefined);
    }

    await prisma.school.update({
      where: { id: session.schoolId },
      data: {
        logoStorageKey: nextKey,
        logoMimeType: file.type,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'SCHOOL_LOGO_UPDATED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: `Updated school logo for ${school.name}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ logoUrl: `/api/school/logo?v=${Date.now()}` });
  } catch (err) {
    console.error('[POST /api/school/logo]', err);
    return NextResponse.json({ error: 'Failed to save school logo.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN']);
  if (error) return error;

  if (
    !session.isSuperAdmin &&
    !hasPermission(session, 'CONFIGURE_SCHOOL') &&
    !hasPermission(session, 'MANAGE_ID_CARDS')
  ) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { id: true, name: true, logoStorageKey: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  if (school.logoStorageKey) {
    await deleteMedicalMediaObject(school.logoStorageKey).catch(() => undefined);
  }

  await prisma.school.update({
    where: { id: session.schoolId },
    data: { logoStorageKey: null, logoMimeType: null },
  });

  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'SCHOOL_LOGO_REMOVED',
    targetType: 'School',
    targetId: session.schoolId,
    summary: `Removed school logo for ${school.name}`,
    ipAddress: getRequestIp(request),
  });

  return NextResponse.json({ ok: true });
}
