import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  const { id } = await context.params;

  const bank = await prisma.examQuestionBank.findUnique({
    where: { id },
    select: { id: true, classArmSubjectId: true },
  });

  if (!bank) {
    return NextResponse.json({ error: 'Question bank not found' }, { status: 404 });
  }

  const guard = await verifyTeacherSubjectAccess(session, bank.classArmSubjectId);
  if (!guard.allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
  }

  const body = await request.json().catch(() => null);
  const message = typeof body?.message === 'string' ? body.message.trim() : '';

  if (!message) {
    return NextResponse.json({ error: 'Comment message is required' }, { status: 400 });
  }

  const comment = await prisma.questionBankComment.create({
    data: {
      questionBankId: id,
      authorId: session.userId,
      authorName: session.name,
      authorRole: session.role,
      message,
    },
  });

  return NextResponse.json({ comment }, { status: 201 });
}
