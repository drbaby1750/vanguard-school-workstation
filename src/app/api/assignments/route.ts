import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmSubjectId = searchParams.get('classArmSubjectId') || undefined;

  const [assignments, subjectAssignments, terms, notes] = await Promise.all([
    prisma.assignment.findMany({
      where: {
        classArmSubject: {
          classArm: { schoolId: session.schoolId },
          ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
        },
        ...(classArmSubjectId ? { classArmSubjectId } : {}),
      },
      include: {
        term: { select: { id: true, label: true } },
        lessonNote: { select: { id: true, title: true } },
        teacher: { select: { id: true, name: true } },
        classArmSubject: {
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
                  },
                  orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
                },
              },
            },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        submissions: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
              },
            },
            gradedBy: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.classArmSubject.findMany({
      where: {
        classArm: { schoolId: session.schoolId },
        ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
      },
      include: {
        classArm: { select: { id: true, label: true } },
        subject: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: session.schoolId } },
      include: { session: { select: { label: true } } },
      orderBy: { startDate: 'desc' },
    }),
    prisma.teachingNote.findMany({
      where: {
        classArmSubject: {
          classArm: { schoolId: session.schoolId },
          ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
        },
      },
      select: { id: true, title: true, classArmSubjectId: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return NextResponse.json({
    assignments,
    subjectAssignments,
    terms,
    notes,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    const termId = typeof body?.termId === 'string' ? body.termId : '';
    const classArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const lessonNoteId =
      typeof body?.lessonNoteId === 'string' && body.lessonNoteId.trim()
        ? body.lessonNoteId.trim()
        : null;
    const dueDate = body?.dueDate ? new Date(body.dueDate) : null;
    const totalPoints = Number.isFinite(Number(body?.totalPoints))
      ? Math.max(1, Math.round(Number(body.totalPoints)))
      : 100;

    if (
      !title ||
      !description ||
      !termId ||
      !classArmSubjectId ||
      !dueDate ||
      Number.isNaN(dueDate.getTime())
    ) {
      return NextResponse.json(
        { error: 'Enter a title, instructions, due date, term, and class subject.' },
        { status: 400 }
      );
    }

    const guard = await verifyTeacherSubjectAccess(session, classArmSubjectId);
    if (!guard.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: you are not assigned to this class subject' },
        { status: guard.status }
      );
    }

    const term = await prisma.term.findUnique({
      where: { id: termId },
      select: { id: true, session: { select: { schoolId: true } } },
    });
    if (!term || term.session.schoolId !== session.schoolId) {
      return NextResponse.json(
        { error: 'Selected term does not belong to your school.' },
        { status: 400 }
      );
    }

    if (lessonNoteId) {
      const note = await prisma.teachingNote.findFirst({
        where: {
          id: lessonNoteId,
          classArmSubject: { classArm: { schoolId: session.schoolId } },
        },
        select: { id: true },
      });
      if (!note) {
        return NextResponse.json(
          { error: 'Referenced lesson note does not belong to your school.' },
          { status: 400 }
        );
      }
    }

    const assignment = await prisma.assignment.create({
      data: {
        title,
        description,
        termId,
        classArmSubjectId,
        lessonNoteId,
        teacherId: session.userId,
        dueDate,
        totalPoints,
      },
      include: {
        term: { select: { id: true, label: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        submissions: true,
      },
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    console.error('Create assignment error:', err);
    return NextResponse.json({ error: 'Failed to create assignment' }, { status: 500 });
  }
}
