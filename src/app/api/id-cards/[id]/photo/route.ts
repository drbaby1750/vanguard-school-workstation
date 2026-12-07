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
import { recordIdCardEvent } from '@/lib/id-cards';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF'],
    { moduleKey: 'ID_CARDS' }
  );
  if (error) return error;

  const { id } = await context.params;
  const card = await prisma.idCard.findFirst({
    where: { id, schoolId: session.schoolId },
    select: { id: true, photoStorageKey: true, photoMimeType: true },
  });

  if (!card || !card.photoStorageKey) {
    return NextResponse.json({ error: 'Card photo not found' }, { status: 404 });
  }

  try {
    const data = await getMedicalMediaObject(card.photoStorageKey);
    if (!data) {
      return NextResponse.json({ error: 'Photo file not found in private storage' }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': card.photoMimeType || 'image/jpeg',
        'Content-Length': String(data.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (err) {
    console.error('[GET /api/id-cards/[id]/photo]', err);
    return NextResponse.json({ error: 'Unable to read ID photo' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_ID_CARDS')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const card = await prisma.idCard.findFirst({
    where: { id, schoolId: session.schoolId },
    select: { id: true, cardNumber: true, photoStorageKey: true },
  });
  if (!card) {
    return NextResponse.json({ error: 'ID card not found' }, { status: 404 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('photo');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Photo file is required.' }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const validation = validateIdPhotoBuffer(file.type, bytes.length, bytes);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const ext = EXT_BY_MIME[file.type] || 'jpg';
    const nextKey = `id-cards/${session.schoolId}/${card.id}/${crypto.randomUUID()}.${ext}`;
    await putMedicalMediaObject(nextKey, bytes, file.type);

    if (card.photoStorageKey) {
      await deleteMedicalMediaObject(card.photoStorageKey).catch(() => undefined);
    }

    await prisma.idCard.update({
      where: { id: card.id },
      data: {
        photoStorageKey: nextKey,
        photoMimeType: file.type,
      },
    });

    await recordIdCardEvent(prisma, {
      schoolId: session.schoolId,
      cardId: card.id,
      eventType: 'PHOTO_UPDATED',
      reason: 'Portrait photograph uploaded',
      actorId: session.userId,
      actorName: session.name,
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ID_CARD_PHOTO_UPDATED',
      targetType: 'IdCard',
      targetId: card.id,
      summary: `Uploaded portrait photo for ID card ${card.cardNumber}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ photoUrl: `/api/id-cards/${card.id}/photo` });
  } catch (err) {
    console.error('[POST /api/id-cards/[id]/photo]', err);
    return NextResponse.json({ error: 'Failed to save ID photo.' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  const { id } = await context.params;
  const card = await prisma.idCard.findFirst({
    where: { id, schoolId: session.schoolId },
    select: { id: true, cardNumber: true, photoStorageKey: true },
  });
  if (!card) {
    return NextResponse.json({ error: 'ID card not found' }, { status: 404 });
  }

  if (card.photoStorageKey) {
    await deleteMedicalMediaObject(card.photoStorageKey).catch(() => undefined);
    await prisma.idCard.update({
      where: { id: card.id },
      data: { photoStorageKey: null, photoMimeType: null },
    });
    await recordIdCardEvent(prisma, {
      schoolId: session.schoolId,
      cardId: card.id,
      eventType: 'PHOTO_UPDATED',
      reason: 'Portrait photograph removed',
      actorId: session.userId,
      actorName: session.name,
    });
    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ID_CARD_PHOTO_UPDATED',
      targetType: 'IdCard',
      targetId: card.id,
      summary: `Removed portrait photo from ID card ${card.cardNumber}`,
      ipAddress: getRequestIp(request),
    });
  }

  return NextResponse.json({ ok: true });
}
