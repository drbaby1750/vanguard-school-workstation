import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'ATTENDANCE' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmSubjectId = searchParams.get('classArmSubjectId') || '';
  const dateParam = searchParams.get('date') || new Date().toISOString().slice(0, 10);

  if (!classArmSubjectId) {
    return NextResponse.json(
      { error: 'Select a class subject to load the roster.' },
      { status: 400 }
    );
  }

  const guard = await verifyTeacherSubjectAccess(session, classArmSubjectId);
  if (!guard.allowed || !guard.assignment) {
    return NextResponse.json(
      { error: 'Forbidden: you are not assigned to this class subject' },
      { status: guard.status }
    );
  }

  const dayStart = new Date(`${dateParam.slice(0, 10)}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateParam.slice(0, 10)}T23:59:59.999Z`);

  const [students, existingRecords] = await Promise.all([
    prisma.student.findMany({
      where: {
        schoolId: session.schoolId,
        classArmId: guard.assignment.classArmId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        isBoarder: true,
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.attendance.findMany({
      where: {
        classArmSubjectId,
        date: { gte: dayStart, lte: dayEnd },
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
    assignment: guard.assignment,
    students,
    existingRecords,
  });
}
