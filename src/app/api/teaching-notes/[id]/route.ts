import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  const note = await prisma.teachingNote.findUnique({
    where: { id },
    include: {
      term: { select: { id: true, label: true } },
      teacher: { select: { id: true, name: true } },
      classArmSubject: {
        include: {
          classArm: { select: { id: true, label: true, schoolId: true } },
          subject: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });

  if (!note || note.classArmSubject.classArm.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Lesson note not found.' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, note.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json({ note });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  const existing = await prisma.teachingNote.findUnique({
    where: { id },
    select: { id: true, classArmSubjectId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Lesson note not found.' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, existing.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
  }

  const body = await request.json();
  const title = typeof body?.title === 'string' ? body.title.trim() : undefined;
  const topic = typeof body?.topic === 'string' ? body.topic.trim() : undefined;
  const content = typeof body?.content === 'string' ? body.content.trim() : undefined;
  const status = typeof body?.status === 'string' ? body.status : undefined;

  const updated = await prisma.teachingNote.update({
    where: { id },
    data: {
      ...(title ? { title } : {}),
      ...(topic ? { topic } : {}),
      ...(content ? { content } : {}),
      ...(status ? { status } : {}),
    },
  });

  return NextResponse.json({ note: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  const existing = await prisma.teachingNote.findUnique({
    where: { id },
    select: { id: true, classArmSubjectId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Lesson note not found.' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, existing.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
  }

  await prisma.teachingNote.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
