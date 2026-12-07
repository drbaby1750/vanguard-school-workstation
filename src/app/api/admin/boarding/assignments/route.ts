import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { logServerError } from '@/lib/logger';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  const assignments = await prisma.hostelAssignment.findMany({
    where: { house: { schoolId: session.schoolId } },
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
  });

  return NextResponse.json({ assignments });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const houseId = typeof body?.houseId === 'string' ? body.houseId : '';
    const roomLabel = typeof body?.roomLabel === 'string' ? body.roomLabel.trim() : '';
    const bedLabel = typeof body?.bedLabel === 'string' ? body.bedLabel.trim() : '';

    if (!studentId || !houseId || !roomLabel || !bedLabel) {
      return NextResponse.json(
        { error: 'Please select a student, boarding house, room, and bed.' },
        { status: 400 }
      );
    }

    const [student, house] = await Promise.all([
      prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, schoolId: true, isBoarder: true },
      }),
      prisma.hostelHouse.findUnique({
        where: { id: houseId },
        select: { id: true, schoolId: true },
      }),
    ]);

    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    if (!student.isBoarder) {
      return NextResponse.json(
        { error: 'Only boarding students can be assigned a boarding bed.' },
        { status: 400 }
      );
    }

    if (!house || house.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Boarding house not found.' }, { status: 404 });
    }

    const assignmentResult = await prisma.$transaction(async (tx) => {
      const existingBed = await tx.hostelAssignment.findFirst({
        where: {
          houseId,
          roomLabel: { equals: roomLabel, mode: 'insensitive' },
          bedLabel: { equals: bedLabel, mode: 'insensitive' },
          studentId: { not: studentId },
        },
        include: {
          student: { select: { firstName: true, lastName: true, regNumber: true } },
        },
      });

      if (existingBed) {
        return { conflict: existingBed };
      }

      const assignment = await tx.hostelAssignment.upsert({
        where: { studentId },
        update: { houseId, roomLabel, bedLabel },
        create: { studentId, houseId, roomLabel, bedLabel },
        include: {
          house: { select: { id: true, name: true } },
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              regNumber: true,
            },
          },
        },
      });

      return { assignment };
    });

    if ('conflict' in assignmentResult && assignmentResult.conflict) {
      return NextResponse.json(
        {
          error: `Bed ${roomLabel} / ${bedLabel} is already assigned to ${assignmentResult.conflict.student.firstName} ${assignmentResult.conflict.student.lastName} (${assignmentResult.conflict.student.regNumber}).`,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ assignment: assignmentResult.assignment }, { status: 201 });
  } catch (err) {
    logServerError('POST /api/admin/boarding/assignments', err);
    return NextResponse.json({ error: 'Failed to assign boarding bed.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('studentId');
  if (!studentId) {
    return NextResponse.json({ error: 'Please select a student.' }, { status: 400 });
  }

  await prisma.hostelAssignment.deleteMany({
    where: {
      studentId,
      house: { schoolId: session.schoolId },
    },
  });

  return NextResponse.json({ ok: true });
}
