import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getTeacherClassArmIds, verifyTeacherStudentAccess } from '@/lib/teacher-guard';

const ALLOWED_TYPES = new Set(['MERIT', 'DEMERIT', 'INCIDENT']);

export async function GET() {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  const allowedArmIds =
    session.role === 'TEACHER'
      ? await getTeacherClassArmIds(session.userId, session.schoolId)
      : undefined;

  const [logs, students] = await Promise.all([
    prisma.behaviorLog.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          ...(allowedArmIds ? { classArmId: { in: allowedArmIds } } : {}),
        },
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    }),
    prisma.student.findMany({
      where: {
        schoolId: session.schoolId,
        ...(allowedArmIds ? { classArmId: { in: allowedArmIds } } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ]);

  return NextResponse.json({ logs, students });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const type = typeof body?.type === 'string' ? body.type.trim().toUpperCase() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : 'Classroom';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    const points = Number.isFinite(Number(body?.points)) ? Number(body.points) : 0;

    if (!studentId || !ALLOWED_TYPES.has(type) || !title || !description) {
      return NextResponse.json(
        { error: 'Student, entry type, title, and description are required.' },
        { status: 400 }
      );
    }

    const canAccess = await verifyTeacherStudentAccess(session, studentId);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'This student is outside your assigned classes.' },
        { status: 403 }
      );
    }

    const log = await prisma.behaviorLog.create({
      data: {
        studentId,
        recordedById: session.userId,
        type,
        category,
        title,
        description,
        points,
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ log }, { status: 201 });
  } catch (err) {
    console.error('Teacher behavior log POST error:', err);
    return NextResponse.json({ error: 'Failed to save behaviour log.' }, { status: 500 });
  }
}
