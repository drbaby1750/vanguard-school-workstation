import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';
import { validateScores } from '@/lib/grading';
import { logServerError } from '@/lib/logger';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'RESULTS' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmSubjectId = searchParams.get('classArmSubjectId') || '';
  const termId = searchParams.get('termId') || '';

  if (!classArmSubjectId) {
    return NextResponse.json({ error: 'Select a class subject.' }, { status: 400 });
  }

  const guard = await verifyTeacherSubjectAccess(session, classArmSubjectId);
  if (!guard.allowed || !guard.assignment) {
    return NextResponse.json(
      { error: 'Forbidden: not assigned to this class subject' },
      { status: guard.status }
    );
  }

  const results = await prisma.result.findMany({
    where: {
      classArmSubjectId,
      ...(termId ? { termId } : {}),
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
      term: { select: { id: true, label: true } },
    },
  });

  return NextResponse.json({ results });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'RESULTS' });
  if (error) return error;

  try {
    const body = await request.json();
    const classArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const termId = typeof body?.termId === 'string' ? body.termId : '';
    const entries: Array<{
      studentId: string;
      continuousScore: number;
      examScore: number;
      teacherComment?: string;
    }> = Array.isArray(body?.entries) ? body.entries : [];

    if (!classArmSubjectId || !termId || entries.length === 0) {
      return NextResponse.json(
        { error: 'Select a class subject, term, and at least one student score.' },
        { status: 400 }
      );
    }

    if (entries.length > 200) {
      return NextResponse.json(
        { error: 'Score submission is limited to 200 entries per batch.' },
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

    const [school, term, validStudents] = await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { caWeight: true, examWeight: true },
      }),
      prisma.term.findUnique({
        where: { id: termId },
        select: { id: true, session: { select: { schoolId: true } } },
      }),
      prisma.student.findMany({
        where: {
          schoolId: session.schoolId,
          classArmId: guard.assignment.classArmId,
        },
        select: { id: true },
      }),
    ]);

    if (!term || term.session.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Selected term is invalid' }, { status: 400 });
    }

    const caWeight = school?.caWeight ?? 40;
    const examWeight = school?.examWeight ?? 60;
    const allowedStudentIds = new Set(validStudents.map((s) => s.id));

    for (const item of entries) {
      if (!allowedStudentIds.has(item.studentId)) {
        return NextResponse.json(
          { error: 'Forbidden: student is not enrolled in this class arm' },
          { status: 403 }
        );
      }
      const validationError = validateScores(
        Number(item.continuousScore),
        Number(item.examScore),
        caWeight,
        examWeight
      );
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
    }

    const publishedLocks = await prisma.result.findMany({
      where: {
        classArmSubjectId,
        termId,
        studentId: { in: entries.map((e) => e.studentId) },
        publishedAt: { not: null },
      },
      select: { studentId: true },
    });

    if (publishedLocks.length > 0) {
      return NextResponse.json(
        {
          error:
            'Report card results for one or more selected students are already published and locked. Ask an Administrator to unpublish them before editing scores.',
        },
        { status: 409 }
      );
    }

    const upserts = entries.map((item) => {
      const continuousScore = Number(item.continuousScore);
      const examScore = Number(item.examScore);
      const teacherComment =
        typeof item.teacherComment === 'string' && item.teacherComment.trim()
          ? item.teacherComment.trim().slice(0, 500)
          : null;

      return prisma.result.upsert({
        where: {
          studentId_classArmSubjectId_termId: {
            studentId: item.studentId,
            classArmSubjectId,
            termId,
          },
        },
        update: {
          continuousScore,
          examScore,
          teacherComment,
        },
        create: {
          studentId: item.studentId,
          classArmSubjectId,
          termId,
          continuousScore,
          examScore,
          teacherComment,
        },
      });
    });

    await prisma.$transaction(upserts);

    return NextResponse.json({ ok: true, savedCount: upserts.length });
  } catch (err) {
    logServerError('POST /api/teacher/results', err);
    return NextResponse.json({ error: 'Failed to save student scores' }, { status: 500 });
  }
}
