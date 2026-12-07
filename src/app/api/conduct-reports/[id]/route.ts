import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { verifyTeacherStudentAccess } from '@/lib/teacher-guard';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_CONDUCT')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage conduct reports.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  try {
    const existing = await prisma.conductReport.findUnique({
      where: { id },
      select: {
        id: true,
        schoolId: true,
        studentId: true,
        reportingPeriod: true,
        authorId: true,
        status: true,
      },
    });

    if (!existing || existing.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Conduct report not found' }, { status: 404 });
    }

    const canAccess = await verifyTeacherStudentAccess(session, existing.studentId);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'Forbidden: student is outside your authorized scope' },
        { status: 403 }
      );
    }

    if (session.role !== 'ADMIN' && existing.authorId !== session.userId) {
      return NextResponse.json(
        { error: 'Forbidden: only the report author or an Administrator can modify this conduct report.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';

    if (action === 'PUBLISH') {
      const updated = await prisma.conductReport.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          approvedById: session.userId,
          publishedAt: new Date(),
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'CONDUCT_REPORT_PUBLISH',
        targetType: 'ConductReport',
        targetId: updated.id,
        summary: `Published conduct report (${existing.reportingPeriod})`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ report: updated });
    }

    if (action === 'UNPUBLISH') {
      const updated = await prisma.conductReport.update({
        where: { id },
        data: {
          status: 'DRAFT',
          publishedAt: null,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'CONDUCT_REPORT_UNPUBLISH',
        targetType: 'ConductReport',
        targetId: updated.id,
        summary: `Unpublished conduct report (${existing.reportingPeriod})`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ report: updated });
    }

    if (existing.status === 'PUBLISHED') {
      return NextResponse.json(
        {
          error:
            'Published conduct reports are locked. Unpublish the report first before editing.',
        },
        { status: 409 }
      );
    }

    const updated = await prisma.conductReport.update({
      where: { id },
      data: {
        ...(typeof body?.reportingPeriod === 'string' && body.reportingPeriod.trim()
          ? { reportingPeriod: body.reportingPeriod.trim() }
          : {}),
        ...(typeof body?.generalConduct === 'string' && body.generalConduct.trim()
          ? { generalConduct: body.generalConduct.trim() }
          : {}),
        ...(typeof body?.classroomBehaviour === 'string' && body.classroomBehaviour.trim()
          ? { classroomBehaviour: body.classroomBehaviour.trim() }
          : {}),
        ...(typeof body?.peerRelationships === 'string' && body.peerRelationships.trim()
          ? { peerRelationships: body.peerRelationships.trim() }
          : {}),
        ...(typeof body?.staffRelationships === 'string' && body.staffRelationships.trim()
          ? { staffRelationships: body.staffRelationships.trim() }
          : {}),
        ...(typeof body?.disciplineAndRules === 'string' && body.disciplineAndRules.trim()
          ? { disciplineAndRules: body.disciplineAndRules.trim() }
          : {}),
        ...(typeof body?.schoolParticipation === 'string' && body.schoolParticipation.trim()
          ? { schoolParticipation: body.schoolParticipation.trim() }
          : {}),
        ...(typeof body?.positiveObservations === 'string' && body.positiveObservations.trim()
          ? { positiveObservations: body.positiveObservations.trim() }
          : {}),
        ...(body?.areasForImprovement !== undefined
          ? {
              areasForImprovement:
                typeof body.areasForImprovement === 'string' &&
                body.areasForImprovement.trim()
                  ? body.areasForImprovement.trim()
                  : null,
            }
          : {}),
        ...(body?.teacherRecommendations !== undefined
          ? {
              teacherRecommendations:
                typeof body.teacherRecommendations === 'string' &&
                body.teacherRecommendations.trim()
                  ? body.teacherRecommendations.trim()
                  : null,
            }
          : {}),
        ...(body?.endOfSessionRemarks !== undefined
          ? {
              endOfSessionRemarks:
                typeof body.endOfSessionRemarks === 'string' &&
                body.endOfSessionRemarks.trim()
                  ? body.endOfSessionRemarks.trim()
                  : null,
            }
          : {}),
        ...(body?.internalNotes !== undefined
          ? {
              internalNotes:
                typeof body.internalNotes === 'string' && body.internalNotes.trim()
                  ? body.internalNotes.trim()
                  : null,
            }
          : {}),
      },
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error('Update conduct report error:', err);
    return NextResponse.json(
      { error: 'Failed to update conduct report' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_CONDUCT')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage conduct reports.' },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.conductReport.findUnique({
    where: { id },
    select: { id: true, schoolId: true, status: true, reportingPeriod: true, authorId: true },
  });

  if (!existing || existing.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Conduct report not found' }, { status: 404 });
  }

  if (
    session.role !== 'ADMIN' &&
    (existing.authorId !== session.userId || existing.status === 'PUBLISHED')
  ) {
    return NextResponse.json(
      { error: 'Forbidden: only Administrators may delete published conduct reports' },
      { status: 403 }
    );
  }

  await prisma.conductReport.delete({ where: { id } });
  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'CONDUCT_REPORT_DELETE',
    targetType: 'ConductReport',
    targetId: existing.id,
    summary: `Deleted conduct report (${existing.reportingPeriod})`,
    ipAddress: getRequestIp(request),
  });
  return NextResponse.json({ deleted: true });
}
