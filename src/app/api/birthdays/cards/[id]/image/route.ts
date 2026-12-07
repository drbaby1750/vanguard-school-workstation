import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject } from '@/lib/media-storage';
import { getBirthdayPermissionFlags } from '@/lib/birthdays';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'BIRTHDAYS' }
  );
  if (error) return error;

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') === 'card' ? 'card' : 'photo';

  const card = await prisma.birthdayCard.findFirst({
    where: { id, schoolId: session.schoolId },
    select: {
      id: true,
      personType: true,
      studentId: true,
      staffId: true,
      photoStorageKey: true,
      photoMimeType: true,
      cardAssetStorageKey: true,
      cardAssetMimeType: true,
    },
  });

  if (!card) {
    return NextResponse.json({ error: 'Birthday card not found.' }, { status: 404 });
  }

  if (session.role === 'PARENT') {
    if (card.personType !== 'STUDENT' || !card.studentId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const linked = await prisma.studentGuardian.findUnique({
      where: {
        studentId_guardianId: {
          studentId: card.studentId,
          guardianId: session.userId,
        },
      },
      select: { id: true },
    });
    if (!linked) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else if (session.role === 'ADMIN') {
    const perms = getBirthdayPermissionFlags(session);
    if (!perms.canView && !perms.canGenerateCards) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else {
    // Non-admin staff can only view their own staff birthday card image
    if (card.personType !== 'STAFF' || card.staffId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const key = type === 'card' ? card.cardAssetStorageKey : card.photoStorageKey;
  const mime =
    type === 'card'
      ? card.cardAssetMimeType || 'image/svg+xml'
      : card.photoMimeType || 'image/jpeg';

  if (!key) {
    return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
  }

  const bytes = await getMedicalMediaObject(key);
  if (!bytes) {
    return NextResponse.json({ error: 'Asset not found in storage.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; sandbox",
    },
  });
}
