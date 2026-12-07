import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject } from '@/lib/media-storage';
import { hasAnyBirthdayPermission } from '@/lib/birthdays';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ personType: string; personId: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'BIRTHDAYS' }
  );
  if (error) return error;

  const { personType: rawType, personId } = await context.params;
  const personType = rawType.trim().toUpperCase();

  if (personType !== 'STUDENT' && personType !== 'STAFF') {
    return NextResponse.json({ error: 'Invalid person type.' }, { status: 400 });
  }

  if (session.role === 'PARENT') {
    if (personType !== 'STUDENT') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const linked = await prisma.studentGuardian.findUnique({
      where: {
        studentId_guardianId: {
          studentId: personId,
          guardianId: session.userId,
        },
      },
      select: { id: true },
    });
    if (!linked) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else if (session.role === 'ADMIN' && !hasAnyBirthdayPermission(session)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  } else if (personType === 'STUDENT' && session.role === 'TEACHER') {
    const stu = await prisma.student.findFirst({
      where: {
        id: personId,
        schoolId: session.schoolId,
        OR: [
          { classArm: { formTeacherId: session.userId } },
          { classArm: { subjects: { some: { teacherId: session.userId } } } },
        ],
      },
      select: { id: true },
    });
    if (!stu) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else if (personType === 'STUDENT' && session.role === 'BOARDING_STAFF') {
    const stu = await prisma.student.findFirst({
      where: {
        id: personId,
        schoolId: session.schoolId,
        isBoarder: true,
        hostelAssignment: { houseId: session.hostelHouseId ?? '' },
      },
      select: { id: true },
    });
    if (!stu) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const card =
    personType === 'STUDENT'
      ? await prisma.idCard.findFirst({
          where: {
            schoolId: session.schoolId,
            holderType: 'STUDENT',
            studentId: personId,
            photoStorageKey: { not: null },
          },
          orderBy: { issuedAt: 'desc' },
          select: { photoStorageKey: true, photoMimeType: true },
        })
      : await prisma.idCard.findFirst({
          where: {
            schoolId: session.schoolId,
            holderType: 'STAFF',
            staffId: personId,
            photoStorageKey: { not: null },
          },
          orderBy: { issuedAt: 'desc' },
          select: { photoStorageKey: true, photoMimeType: true },
        });

  if (!card?.photoStorageKey) {
    return NextResponse.json({ error: 'No portrait photo found.' }, { status: 404 });
  }

  const bytes = await getMedicalMediaObject(card.photoStorageKey);
  if (!bytes) {
    return NextResponse.json({ error: 'Portrait object missing in storage.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': card.photoMimeType || 'image/jpeg',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
