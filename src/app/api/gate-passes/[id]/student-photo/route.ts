import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getMedicalMediaObject } from '@/lib/media-storage';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_GATE_PASSES')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await context.params;
  const pass = await prisma.gatePass.findFirst({
    where: { id, schoolId: session.schoolId },
    select: {
      id: true,
      studentId: true,
      student: {
        select: {
          guardians: {
            where: { guardianId: session.userId },
            select: { id: true },
          },
          idCards: {
            where: { photoStorageKey: { not: null } },
            orderBy: { issuedAt: 'desc' },
            take: 1,
            select: { photoStorageKey: true, photoMimeType: true },
          },
        },
      },
    },
  });

  if (!pass) {
    return NextResponse.json({ error: 'Gate pass not found' }, { status: 404 });
  }

  if (session.role === 'PARENT' && pass.student.guardians.length === 0) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const photoCard = pass.student.idCards[0];
  if (!photoCard?.photoStorageKey) {
    return NextResponse.json({ error: 'Student portrait not available' }, { status: 404 });
  }

  try {
    const bytes = await getMedicalMediaObject(photoCard.photoStorageKey);
    if (!bytes) {
      return NextResponse.json({ error: 'Portrait object missing' }, { status: 404 });
    }
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': photoCard.photoMimeType || 'image/jpeg',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load student portrait' }, { status: 500 });
  }
}
