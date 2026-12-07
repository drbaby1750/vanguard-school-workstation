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
  const termId = searchParams.get('termId') || undefined;

  const [notes, subjectAssignments, terms] = await Promise.all([
    prisma.teachingNote.findMany({
      where: {
        classArmSubject: {
          classArm: { schoolId: session.schoolId },
          ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
        },
        ...(classArmSubjectId ? { classArmSubjectId } : {}),
        ...(termId ? { termId } : {}),
      },
      include: {
        term: { select: { id: true, label: true } },
        teacher: { select: { id: true, name: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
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
  ]);

  return NextResponse.json({ notes, subjectAssignments, terms });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const topic = typeof body?.topic === 'string' ? body.topic.trim() : '';
    const content = typeof body?.content === 'string' ? body.content.trim() : '';
    const termId = typeof body?.termId === 'string' ? body.termId : '';
    const classArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const status =
      typeof body?.status === 'string' && body.status === 'DRAFT'
        ? 'DRAFT'
        : 'PUBLISHED';

    if (!title || !topic || !content || !termId || !classArmSubjectId) {
      return NextResponse.json(
        { error: 'Enter a title, topic, content, term, and class subject.' },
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

    const note = await prisma.teachingNote.create({
      data: {
        title,
        topic,
        content,
        termId,
        classArmSubjectId,
        teacherId: session.userId,
        status,
      },
      include: {
        term: { select: { id: true, label: true } },
        teacher: { select: { id: true, name: true } },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });

    return NextResponse.json({ note }, { status: 201 });
  } catch (err) {
    console.error('Create teaching note error:', err);
    return NextResponse.json({ error: 'Failed to create teaching note' }, { status: 500 });
  }
}
