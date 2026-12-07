import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';
import { generateQuestionsFromNote } from '@/lib/question-generator';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const lessonNoteId =
      typeof body?.lessonNoteId === 'string' ? body.lessonNoteId.trim() : '';
    let title = typeof body?.title === 'string' ? body.title.trim() : '';
    let topic = typeof body?.topic === 'string' ? body.topic.trim() : '';
    let content = typeof body?.content === 'string' ? body.content.trim() : '';

    if (lessonNoteId) {
      const note = await prisma.teachingNote.findUnique({
        where: { id: lessonNoteId },
        select: {
          id: true,
          title: true,
          topic: true,
          content: true,
          classArmSubjectId: true,
        },
      });

      if (!note) {
        return NextResponse.json({ error: 'Lesson note not found.' }, { status: 404 });
      }

      const guard = await verifyTeacherSubjectAccess(session, note.classArmSubjectId);
      if (!guard.allowed) {
        return NextResponse.json({ error: 'Forbidden' }, { status: guard.status });
      }

      title = note.title;
      topic = note.topic;
      content = note.content;
    }

    if (!content || !topic) {
      return NextResponse.json(
        { error: 'Select a valid lesson note or provide a topic and lesson content.' },
        { status: 400 }
      );
    }

    const questions = generateQuestionsFromNote({
      title: title || topic,
      topic,
      content,
      mcqCount: Number(body?.mcqCount ?? 3),
      shortAnswerCount: Number(body?.shortAnswerCount ?? 2),
      essayCount: Number(body?.essayCount ?? 1),
    });

    return NextResponse.json({ questions });
  } catch (err) {
    console.error('Generate exam questions error:', err);
    return NextResponse.json({ error: 'Failed to generate questions' }, { status: 500 });
  }
}
