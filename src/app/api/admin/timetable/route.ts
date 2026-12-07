import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getStatusLabel } from '@/lib/ui-badges';

const ALLOWED_DAYS = new Set(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmId = searchParams.get('classArmId') || undefined;

  const [periods, classArmSubjects, classArms] = await Promise.all([
    prisma.timetablePeriod.findMany({
      where: {
        classArmSubject: {
          classArm: {
            schoolId: session.schoolId,
            ...(classArmId ? { id: classArmId } : {}),
          },
          ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
        },
      },
      include: {
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ periodNumber: 'asc' }],
    }),
    prisma.classArmSubject.findMany({
      where: {
        classArm: { schoolId: session.schoolId },
        ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
      },
      include: {
        classArm: { select: { id: true, label: true } },
        subject: { select: { id: true, name: true, code: true } },
        teacher: { select: { id: true, name: true } },
      },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
  ]);

  return NextResponse.json({ periods, classArmSubjects, classArms });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const classArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const dayOfWeek =
      typeof body?.dayOfWeek === 'string' ? body.dayOfWeek.trim().toUpperCase() : '';
    const periodNumber = Number(body?.periodNumber);
    const startTime = typeof body?.startTime === 'string' ? body.startTime.trim() : '08:00';
    const endTime = typeof body?.endTime === 'string' ? body.endTime.trim() : '08:45';
    const room =
      typeof body?.room === 'string' && body.room.trim() ? body.room.trim() : null;

    if (
      !classArmSubjectId ||
      !ALLOWED_DAYS.has(dayOfWeek) ||
      !Number.isInteger(periodNumber) ||
      periodNumber < 1 ||
      periodNumber > 8
    ) {
      return NextResponse.json(
        { error: 'Select a class subject, a weekday (Monday to Friday), and a period (1 to 8).' },
        { status: 400 }
      );
    }

    const targetSubject = await prisma.classArmSubject.findUnique({
      where: { id: classArmSubjectId },
      include: { classArm: { select: { id: true, schoolId: true, label: true } } },
    });

    if (!targetSubject || targetSubject.classArm.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Class subject assignment not found.' }, { status: 404 });
    }

    const txOutcome = await prisma.$transaction(async (tx) => {
      const existingClassSlot = await tx.timetablePeriod.findFirst({
        where: {
          dayOfWeek,
          periodNumber,
          classArmSubject: { classArmId: targetSubject.classArmId },
        },
      });

      if (targetSubject.teacherId) {
        const teacherConflict = await tx.timetablePeriod.findFirst({
          where: {
            ...(existingClassSlot ? { id: { not: existingClassSlot.id } } : {}),
            dayOfWeek,
            periodNumber,
            classArmSubject: { teacherId: targetSubject.teacherId },
          },
          include: {
            classArmSubject: { include: { classArm: { select: { label: true } } } },
          },
        });
        if (teacherConflict) {
          return {
            conflictMessage: `This teacher is already scheduled for ${teacherConflict.classArmSubject.classArm.label} on ${getStatusLabel(dayOfWeek)} Period ${periodNumber}.`,
          };
        }
      }

      if (existingClassSlot) {
        const period = await tx.timetablePeriod.update({
          where: { id: existingClassSlot.id },
          data: { classArmSubjectId, startTime, endTime, room },
          include: {
            classArmSubject: {
              include: {
                classArm: { select: { id: true, label: true } },
                subject: { select: { id: true, name: true, code: true } },
                teacher: { select: { id: true, name: true } },
              },
            },
          },
        });
        return { period, status: 200 };
      }

      const period = await tx.timetablePeriod.create({
        data: {
          classArmSubjectId,
          dayOfWeek,
          periodNumber,
          startTime,
          endTime,
          room,
        },
        include: {
          classArmSubject: {
            include: {
              classArm: { select: { id: true, label: true } },
              subject: { select: { id: true, name: true, code: true } },
              teacher: { select: { id: true, name: true } },
            },
          },
        },
      });
      return { period, status: 201 };
    });

    if ('conflictMessage' in txOutcome && txOutcome.conflictMessage) {
      return NextResponse.json(
        { error: txOutcome.conflictMessage },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { period: txOutcome.period },
      { status: txOutcome.status }
    );
  } catch (err) {
    console.error('Create timetable period error:', err);
    return NextResponse.json({ error: 'Failed to save timetable period' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'ACADEMICS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Select a timetable period to delete.' }, { status: 400 });
  }

  await prisma.timetablePeriod.deleteMany({
    where: {
      id,
      classArmSubject: { classArm: { schoolId: session.schoolId } },
    },
  });

  return NextResponse.json({ ok: true });
}
