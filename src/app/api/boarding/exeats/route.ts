import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import {
  resolveAuthorizedHostelHouse,
  verifyBoardingStudentAccess,
} from '@/lib/boarding-guard';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedHouseId = searchParams.get('houseId');

  const scope = await resolveAuthorizedHostelHouse(session, requestedHouseId);
  if (!scope.allowed) {
    return NextResponse.json(
      { error: 'You do not have access to this boarding house.' },
      { status: scope.status }
    );
  }

  const exeats = await prisma.exeat.findMany({
    where: {
      student: {
        schoolId: session.schoolId,
        isBoarder: true,
        ...(scope.houseId ? { hostelAssignment: { houseId: scope.houseId } } : {}),
      },
    },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          medicalNotes: true,
          classArm: { select: { id: true, label: true } },
          hostelAssignment: {
            include: { house: { select: { id: true, name: true } } },
          },
        },
      },
      approvingStaff: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ returnedAt: 'asc' }, { expectedReturnAt: 'asc' }],
  });

  return NextResponse.json({ exeats });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const requestedBy =
      typeof body?.requestedBy === 'string' ? body.requestedBy.trim() : '';
    const departedAt = body?.departedAt ? new Date(body.departedAt) : new Date();
    const expectedReturnAt = body?.expectedReturnAt
      ? new Date(body.expectedReturnAt)
      : null;

    if (
      !studentId ||
      !requestedBy ||
      !expectedReturnAt ||
      Number.isNaN(departedAt.getTime()) ||
      Number.isNaN(expectedReturnAt.getTime())
    ) {
      return NextResponse.json(
        { error: 'Select a boarder, enter who requested the exeat, and set departure and return times.' },
        { status: 400 }
      );
    }

    if (expectedReturnAt.getTime() <= departedAt.getTime()) {
      return NextResponse.json(
        { error: 'Expected return time must be after departure time.' },
        { status: 400 }
      );
    }

    const guard = await verifyBoardingStudentAccess(session, studentId);
    if (!guard.allowed) {
      return NextResponse.json(
        {
          error:
            guard.status === 400
              ? 'Exeats can only be logged for boarding students (isBoarder: true).'
              : 'Forbidden: student is not in your assigned hostel house.',
        },
        { status: guard.status }
      );
    }

    // PRD FR23: Mandatory named approving staff attached from verified active staff session
    const approvingStaffId = session.userId;

    const exeat = await prisma.exeat.create({
      data: {
        studentId,
        requestedBy,
        approvingStaffId,
        departedAt,
        expectedReturnAt,
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
          },
        },
        approvingStaff: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ exeat }, { status: 201 });
  } catch (err) {
    console.error('Create exeat error:', err);
    return NextResponse.json({ error: 'Failed to log exeat request' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['BOARDING_STAFF', 'ADMIN'], { moduleKey: 'BOARDING' });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const medicalNotes =
      typeof body?.medicalNotes === 'string' && body.medicalNotes.trim()
        ? body.medicalNotes.trim()
        : null;

    if (!studentId) {
      return NextResponse.json({ error: 'Please select a student.' }, { status: 400 });
    }

    const guard = await verifyBoardingStudentAccess(session, studentId);
    if (!guard.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: cannot modify medical notes for this student' },
        { status: guard.status }
      );
    }

    const updated = await prisma.student.update({
      where: { id: studentId },
      data: { medicalNotes },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        medicalNotes: true,
      },
    });

    return NextResponse.json({ student: updated });
  } catch (err) {
    console.error('Update medical notes error:', err);
    return NextResponse.json({ error: 'Failed to update medical notes' }, { status: 500 });
  }
}
