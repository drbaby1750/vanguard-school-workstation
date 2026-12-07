import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject } from '@/lib/media-storage';
import { buildRenderedStampSnapshot } from '@/lib/authority-stamps';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth([
    'ADMIN',
    'TEACHER',
    'BOARDING_STAFF',
    'MEDICAL_STAFF',
    'PARENT',
  ]);
  if (error) return error;

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const versionId = searchParams.get('versionId')?.trim() || undefined;

  const stamp = await prisma.authorityStamp.findFirst({
    where: { id, schoolId: session.schoolId },
  });
  if (!stamp) {
    return NextResponse.json({ error: 'Authority stamp not found.' }, { status: 404 });
  }

  const version = versionId
    ? await prisma.authorityStampVersion.findFirst({
        where: { id: versionId, stampId: stamp.id },
      })
    : stamp.activeVersionId
      ? await prisma.authorityStampVersion.findUnique({ where: { id: stamp.activeVersionId } })
      : await prisma.authorityStampVersion.findFirst({
          where: { stampId: stamp.id },
          orderBy: { versionNumber: 'desc' },
        });

  if (!version) {
    return NextResponse.json({ error: 'Stamp asset version not found.' }, { status: 404 });
  }

  if (version.sourceMode === 'UPLOADED' && version.imageStorageKey) {
    const bytes = await getMedicalMediaObject(version.imageStorageKey);
    if (!bytes) {
      return NextResponse.json({ error: 'Stamp image object missing.' }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': version.imageMimeType || 'image/png',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { logoStorageKey: true, logoMimeType: true },
  });

  const snapshot = await buildRenderedStampSnapshot({
    stamp,
    version,
    schoolLogoStorageKey: school?.logoStorageKey,
    schoolLogoMimeType: school?.logoMimeType,
    idPrefix: `img_${version.id.slice(-8)}`,
  });

  const svgText = snapshot.renderedSvg || '';
  return new NextResponse(svgText, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; sandbox",
    },
  });
}
