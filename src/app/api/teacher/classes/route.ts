import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

export async function GET() {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN']);
  if (error) return error;

  const [school, terms, subjectAssignments, formArms] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        caWeight: true,
        examWeight: true,
      },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: session.schoolId } },
      include: { session: { select: { id: true, label: true } } },
      orderBy: { startDate: 'desc' },
    }),
    prisma.classArmSubject.findMany({
      where: {
        classArm: { schoolId: session.schoolId },
        ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
      },
      include: {
        classArm: {
          select: {
            id: true,
            label: true,
            students: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                isBoarder: true,
              },
              orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            },
          },
        },
        subject: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.classArm.findMany({
      where: {
        schoolId: session.schoolId,
        ...(session.role === 'TEACHER' ? { formTeacherId: session.userId } : {}),
      },
      select: {
        id: true,
        label: true,
        _count: { select: { students: true } },
      },
    }),
  ]);

  return NextResponse.json({
    school,
    terms,
    subjectAssignments,
    formArms,
  });
}
