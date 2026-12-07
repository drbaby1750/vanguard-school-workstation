import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRestrictedSponsorStudentIdSet } from '@/lib/parent-scope';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'MEDICAL' }
  );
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

    const report = await prisma.medicalReport.findUnique({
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
        { error: 'Medical report not found' },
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
          { error: "You do not have permission to comment on this student's medical report." },
          { status: 403 }
        );
      }

      const restricted = await getRestrictedSponsorStudentIdSet(
        session.userId,
        [report.studentId]
      );
      if (restricted.has(report.studentId)) {
        return NextResponse.json(
          {
            error:
              'Forbidden: Sponsor accounts cannot access or comment on confidential clinic reports.',
          },
          { status: 403 }
        );
      }
    }

    const remark = await prisma.medicalReportRemark.create({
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
    console.error('Create medical remark error:', err);
    return NextResponse.json(
      { error: 'Failed to submit medical remark' },
      { status: 500 }
    );
  }
}
