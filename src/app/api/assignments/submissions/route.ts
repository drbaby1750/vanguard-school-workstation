import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], {
    moduleKey: 'EXAMINATIONS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const assignmentId =
      typeof body?.assignmentId === 'string' ? body.assignmentId : '';
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const submissionText =
      typeof body?.submissionText === 'string' && body.submissionText.trim()
        ? body.submissionText.trim()
        : 'Recorded by teacher';
    const grade =
      body?.grade !== undefined && body?.grade !== null && body?.grade !== ''
        ? Number(body.grade)
        : null;
    const feedback =
      typeof body?.feedback === 'string' && body.feedback.trim()
        ? body.feedback.trim()
        : null;

    if (!assignmentId || !studentId) {
      return NextResponse.json(
        { error: 'Select both an assignment and a student.' },
        { status: 400 }
      );
    }

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        classArmSubjectId: true,
        totalPoints: true,
      },
    });

    if (!assignment) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    const guard = await verifyTeacherSubjectAccess(
      session,
      assignment.classArmSubjectId
    );
    if (!guard.allowed || !guard.assignment) {
      return NextResponse.json(
        { error: 'Forbidden: outside assigned subject scope' },
        { status: guard.status }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, classArmId: true, schoolId: true },
    });

    if (
      !student ||
      student.schoolId !== session.schoolId ||
      student.classArmId !== guard.assignment.classArmId
    ) {
      return NextResponse.json(
        { error: 'Forbidden: student is not in the assignment class arm' },
        { status: 403 }
      );
    }

    if (grade !== null && (Number.isNaN(grade) || grade < 0 || grade > assignment.totalPoints)) {
      return NextResponse.json(
        { error: `Grade must be between 0 and ${assignment.totalPoints}` },
        { status: 400 }
      );
    }

    const existing = await prisma.assignmentSubmission.findFirst({
      where: { assignmentId, studentId },
      select: { id: true },
    });

    const submission = existing
      ? await prisma.assignmentSubmission.update({
          where: { id: existing.id },
          data: {
            submissionText,
            grade,
            feedback,
            ...(grade !== null
              ? { gradedAt: new Date(), gradedById: session.userId }
              : {}),
          },
          include: {
            student: {
              select: { id: true, firstName: true, lastName: true, regNumber: true },
            },
          },
        })
      : await prisma.assignmentSubmission.create({
          data: {
            assignmentId,
            studentId,
            submissionText,
            grade,
            feedback,
            ...(grade !== null
              ? { gradedAt: new Date(), gradedById: session.userId }
              : {}),
          },
          include: {
            student: {
              select: { id: true, firstName: true, lastName: true, regNumber: true },
            },
          },
        });

    return NextResponse.json({ submission });
  } catch (err) {
    console.error('Save assignment submission error:', err);
    return NextResponse.json(
      { error: 'Failed to save assignment submission' },
      { status: 500 }
    );
  }
}
