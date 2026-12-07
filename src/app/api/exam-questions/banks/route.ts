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
  const status = searchParams.get('status') || undefined;

  const [banks, subjectAssignments, terms, notes] = await Promise.all([
    prisma.examQuestionBank.findMany({
      where: {
        classArmSubject: {
          classArm: { schoolId: session.schoolId },
          ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
        },
        ...(classArmSubjectId ? { classArmSubjectId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        term: { select: { id: true, label: true } },
        createdBy: { select: { id: true, name: true, role: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        questions: {
          orderBy: { order: 'asc' },
        },
        comments: {
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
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
      select: {
        id: true,
        title: true,
        topic: true,
        content: true,
        classArmSubjectId: true,
        termId: true,
      },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  return NextResponse.json({
    banks,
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
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim()
        : null;
    const termId = typeof body?.termId === 'string' ? body.termId : '';
    const classArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const rawStatus =
      typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';
    if (
      session.role === 'TEACHER' &&
      (rawStatus === 'APPROVED' || rawStatus === 'REVISION_REQUESTED')
    ) {
      return NextResponse.json(
        {
          error:
            'Forbidden: only school administration can approve or request revisions on question banks.',
        },
        { status: 403 }
      );
    }
    const status =
      ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REVISION_REQUESTED'].includes(rawStatus)
        ? rawStatus
        : 'DRAFT';
    const durationMinutes = Number.isFinite(Number(body?.durationMinutes))
      ? Math.max(10, Math.round(Number(body.durationMinutes)))
      : 60;
    const lessonNoteId =
      typeof body?.lessonNoteId === 'string' && body.lessonNoteId.trim()
        ? body.lessonNoteId.trim()
        : null;

    const rawQuestions: Array<{
      type?: string;
      questionText: string;
      options?: string[] | null;
      optionsJson?: string | null;
      correctAnswer?: string | null;
      explanation?: string | null;
      marks?: number;
    }> = Array.isArray(body?.questions) ? body.questions : [];

    if (!title || !termId || !classArmSubjectId) {
      return NextResponse.json(
        { error: 'Enter a title and select a term and class subject.' },
        { status: 400 }
      );
    }

    if (rawQuestions.length > 200) {
      return NextResponse.json(
        { error: 'Question bank creation is limited to 200 questions per batch.' },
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

    const totalMarks =
      rawQuestions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0) ||
      Number(body?.totalMarks) ||
      100;

    const bank = await prisma.examQuestionBank.create({
      data: {
        title,
        description,
        termId,
        classArmSubjectId,
        createdById: session.userId,
        status,
        totalMarks: Math.round(totalMarks),
        durationMinutes,
        questions: {
          create: rawQuestions.map((q, index) => ({
            type: q.type || 'MCQ',
            questionText: q.questionText,
            optionsJson: q.optionsJson
              ? q.optionsJson
              : Array.isArray(q.options)
              ? JSON.stringify(q.options)
              : null,
            correctAnswer: q.correctAnswer ?? null,
            explanation: q.explanation ?? null,
            marks: Number(q.marks) || 2,
            order: index + 1,
            lessonNoteId,
          })),
        },
      },
      include: {
        term: { select: { id: true, label: true } },
        createdBy: { select: { id: true, name: true, role: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
        questions: { orderBy: { order: 'asc' } },
        comments: { orderBy: { createdAt: 'asc' } },
      },
    });

    return NextResponse.json({ bank }, { status: 201 });
  } catch (err) {
    console.error('Create exam question bank error:', err);
    return NextResponse.json(
      { error: 'Failed to create exam question bank' },
      { status: 500 }
    );
  }
}
