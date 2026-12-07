import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getPtaPermissionFlags } from '@/lib/pta';

const FEEDBACK_STATUSES = new Set(['OPEN', 'REVIEWED', 'RESOLVED', 'ARCHIVED']);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (
    !perms.canViewReports &&
    !perms.canManageRsvps &&
    !perms.canEditMeetings &&
    !perms.canViewMeetings
  ) {
    return NextResponse.json(
      { error: 'You do not have permission to view parent feedback.' },
      { status: 403 }
    );
  }

  const feedbacks = await prisma.ptaParentFeedback.findMany({
    where: { schoolId: session.schoolId },
    include: {
      meeting: { select: { id: true, title: true, meetingCode: true } },
      guardian: { select: { id: true, name: true } },
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          classArm: { select: { label: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 300,
  });

  return NextResponse.json({
    feedbacks: feedbacks.map((f) => ({
      ...f,
      repliedAt: f.repliedAt?.toISOString() ?? null,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (
    !perms.canViewReports &&
    !perms.canManageRsvps &&
    !perms.canEditMeetings &&
    !perms.canCreateMinutes &&
    !session.isSuperAdmin
  ) {
    return NextResponse.json(
      { error: 'You do not have permission to moderate parent feedback.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Feedback id is required.' }, { status: 400 });
    }

    const existing = await prisma.ptaParentFeedback.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { guardian: { select: { id: true, name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Feedback entry not found.' }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.adminReply === 'string') {
      const reply = body.adminReply.trim().slice(0, 4000);
      updates.adminReply = reply || null;
      if (reply) {
        updates.repliedById = session.userId;
        updates.repliedByName = session.name;
        updates.repliedAt = new Date();
      }
    }
    if (typeof body.status === 'string') {
      const nextStatus = body.status.trim().toUpperCase();
      if (!FEEDBACK_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: 'Invalid feedback status.' }, { status: 400 });
      }
      updates.status = nextStatus;
    } else if (typeof body.adminReply === 'string' && body.adminReply.trim() && existing.status === 'OPEN') {
      updates.status = 'REVIEWED';
    }
    if (typeof body.isApprovedPublic === 'boolean') {
      updates.isApprovedPublic = body.isApprovedPublic;
    }

    const updated = await prisma.ptaParentFeedback.update({
      where: { id: existing.id },
      data: updates,
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        guardian: { select: { id: true, name: true } },
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
        },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_FEEDBACK_MODERATED',
      targetType: 'PtaParentFeedback',
      targetId: updated.id,
      summary: `Moderated PTA parent feedback from ${existing.guardian.name} (${updated.status}, public=${updated.isApprovedPublic})`,
      metadata: {
        status: updated.status,
        isApprovedPublic: updated.isApprovedPublic,
        hasReply: Boolean(updated.adminReply),
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      feedback: {
        ...updated,
        repliedAt: updated.repliedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/pta/feedback]', err);
    return NextResponse.json({ error: 'Failed to moderate feedback.' }, { status: 500 });
  }
}
