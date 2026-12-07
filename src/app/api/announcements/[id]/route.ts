import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'COMMUNICATIONS' });
  if (error) return error;

  const { id } = await context.params;

  const existing = await prisma.announcement.findUnique({
    where: { id },
    select: {
      id: true,
      schoolId: true,
      classArm: { select: { schoolId: true } },
      hostelHouse: { select: { schoolId: true } },
    },
  });

  const resolvedSchoolId =
    existing?.schoolId ??
    existing?.classArm?.schoolId ??
    existing?.hostelHouse?.schoolId ??
    null;

  if (
    !existing ||
    (resolvedSchoolId !== null && resolvedSchoolId !== session.schoolId)
  ) {
    return NextResponse.json(
      { error: 'Announcement not found in your school.' },
      { status: 404 }
    );
  }

  await prisma.announcement.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
