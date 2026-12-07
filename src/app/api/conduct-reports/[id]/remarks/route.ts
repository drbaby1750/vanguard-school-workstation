import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherStudentAccess } from '@/lib/teacher-guard';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER', 'PARENT'], { moduleKey: 'CONDUCT' });
  if (error) return error;

  const { id: reportId } = await context.params;

  try {
    const body = await request.json();
    const text = typeof body?.body === 'string' ? body.body.trim() : '';
    if (!text) {
      return NextResponse.json(
        { error: 'Remark text is required.' },
        { status: 400 }
      );
    }

    const report = await prisma.conductReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        schoolId: true,
        studentId: true,
        status: true,
        publishedAt: true,
      },
    });

    if (!report || report.schoolId !== session.schoolId) {
      return NextResponse.json(
        { error: 'Conduct report not found' },
        { status: 404 }
      );
    }

    if (session.role === 'PARENT') {
      if (report.status !== 'PUBLISHED' || !report.publishedAt) {
        return NextResponse.json(
          { error: 'Forbidden: remarks can only be added to published reports' },
          { status: 403 }
        );
      }
      const link = await prisma.studentGuardian.findUnique({
        where: {
          studentId_guardianId: {
            studentId: report.studentId,
            guardianId: session.userId,
          },
        },
        select: { id: true },
      });
      if (!link) {
        return NextResponse.json(
          { error: 'You do not have access to this student.' },
          { status: 403 }
        );
      }
    } else if (session.role === 'TEACHER') {
      const canAccess = await verifyTeacherStudentAccess(session, report.studentId);
      if (!canAccess) {
        return NextResponse.json(
          { error: 'Forbidden: student is outside your assigned class arms' },
          { status: 403 }
        );
      }
    }

    const remark = await prisma.conductReportRemark.create({
      data: {
        reportId: report.id,
        guardianId: session.role === 'PARENT' ? session.userId : null,
        staffId: session.role !== 'PARENT' ? session.userId : null,
        authorName: session.name,
        authorRole: session.role,
        body: text,
      },
      select: {
        id: true,
        authorName: true,
        authorRole: true,
        body: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ remark }, { status: 201 });
  } catch (err) {
    console.error('Create conduct remark error:', err);
    return NextResponse.json(
      { error: 'Failed to submit conduct remark' },
      { status: 500 }
    );
  }
}
