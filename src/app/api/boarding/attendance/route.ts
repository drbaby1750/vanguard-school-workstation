import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveAuthorizedHostelHouse } from '@/lib/boarding-guard';
import { logServerError } from '@/lib/logger';

const ALLOWED_STATUSES = new Set(['PRESENT', 'ABSENT', 'LATE']);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], { moduleKey: 'ATTENDANCE' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedHouseId = searchParams.get('houseId');
  const dateParam = searchParams.get('date') || new Date().toISOString().slice(0, 10);

  const scope = await resolveAuthorizedHostelHouse(session, requestedHouseId);
  if (!scope.allowed) {
    return NextResponse.json(
      { error: 'You do not have access to this boarding house.' },
      { status: scope.status }
    );
  }

  const dayStart = new Date(`${dateParam.slice(0, 10)}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateParam.slice(0, 10)}T23:59:59.999Z`);

  const [boarders, records] = await Promise.all([
    prisma.hostelAssignment.findMany({
      where: {
        ...(scope.houseId ? { houseId: scope.houseId } : {}),
        house: { schoolId: session.schoolId },
        student: { isBoarder: true, schoolId: session.schoolId },
      },
      include: {
        house: { select: { id: true, name: true } },
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            medicalNotes: true,
            classArm: { select: { id: true, label: true } },
          },
        },
      },
      orderBy: [{ roomLabel: 'asc' }, { bedLabel: 'asc' }],
    }),
    prisma.attendance.findMany({
      where: {
        classArmSubjectId: null,
        date: { gte: dayStart, lte: dayEnd },
        student: {
          schoolId: session.schoolId,
          isBoarder: true,
          ...(scope.houseId ? { hostelAssignment: { houseId: scope.houseId } } : {}),
        },
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        date: true,
        recordedOffline: true,
      },
    }),
  ]);

  return NextResponse.json({
    houseId: scope.houseId,
    boarders,
    records,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], { moduleKey: 'ATTENDANCE' });
  if (error) return error;

  try {
    const body = await request.json();
    const requestedHouseId =
      typeof body?.houseId === 'string' ? body.houseId : undefined;
    const topDate = typeof body?.date === 'string' ? body.date : undefined;
    const topOffline = Boolean(body?.recordedOffline);
    const rawRecords: Array<{
      studentId: string;
      date?: string;
      status: string;
      recordedOffline?: boolean;
    }> = Array.isArray(body?.records) ? body.records : [];

    if (rawRecords.length === 0) {
      return NextResponse.json(
        { error: 'Roll call records array is required' },
        { status: 400 }
      );
    }

    if (rawRecords.length > 200) {
      return NextResponse.json(
        { error: 'Boarding roll call sync is limited to 200 records per batch.' },
        { status: 400 }
      );
    }

    const scope = await resolveAuthorizedHostelHouse(session, requestedHouseId);
    if (!scope.allowed) {
      return NextResponse.json(
        { error: 'You do not have access to this boarding house.' },
        { status: scope.status }
      );
    }

    const studentIds = Array.from(
      new Set(
        rawRecords
          .map((r) => (typeof r?.studentId === 'string' ? r.studentId : ''))
          .filter(Boolean)
      )
    );

    const eligibleBoarders = await prisma.student.findMany({
      where: {
        id: { in: studentIds },
        schoolId: session.schoolId,
        isBoarder: true,
        ...(scope.houseId ? { hostelAssignment: { houseId: scope.houseId } } : {}),
      },
      select: { id: true },
    });

    const eligibleSet = new Set(eligibleBoarders.map((b) => b.id));
    for (const rec of rawRecords) {
      if (!eligibleSet.has(rec.studentId)) {
        return NextResponse.json(
          {
            error:
              'This student is not a boarder or is not assigned to your boarding house.',
          },
          { status: 403 }
        );
      }
      const status = typeof rec.status === 'string' ? rec.status.toUpperCase() : '';
      if (!ALLOWED_STATUSES.has(status)) {
        return NextResponse.json(
          { error: 'Invalid attendance status. Choose Present, Absent, or Late.' },
          { status: 400 }
        );
      }
    }

    const syncedCount = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const rec of rawRecords) {
        const status = rec.status.toUpperCase();
        const dateStr = (rec.date || topDate || new Date().toISOString()).slice(0, 10);
        const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
        const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
        const canonicalDate = new Date(`${dateStr}T19:30:00.000Z`);
        const recordedOffline = Boolean(rec.recordedOffline ?? topOffline);

        const existing = await tx.attendance.findFirst({
          where: {
            studentId: rec.studentId,
            classArmSubjectId: null,
            date: { gte: dayStart, lte: dayEnd },
          },
          select: { id: true },
        });

        if (existing) {
          await tx.attendance.update({
            where: { id: existing.id },
            data: { status, recordedOffline },
          });
        } else {
          await tx.attendance.create({
            data: {
              studentId: rec.studentId,
              classArmSubjectId: null,
              date: canonicalDate,
              status,
              recordedOffline,
            },
          });
        }
        count++;
      }
      return count;
    });

    return NextResponse.json({ ok: true, syncedCount });
  } catch (err) {
    logServerError('POST /api/boarding/attendance', err);
    return NextResponse.json({ error: 'Failed to sync boarding roll call' }, { status: 500 });
  }
}
