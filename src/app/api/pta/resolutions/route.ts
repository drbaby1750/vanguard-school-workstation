import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { allocatePtaResolutionCode, PTA_RESOLUTION_STATUSES } from '@/lib/pta';

const STATUS_SET = new Set<string>(PTA_RESOLUTION_STATUSES);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PTA_RESOLUTIONS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const decisionDateRaw =
      typeof body.decisionDate === 'string' && body.decisionDate.trim()
        ? body.decisionDate.trim()
        : null;
    const targetCompletionRaw =
      typeof body.targetCompletionDate === 'string' && body.targetCompletionDate.trim()
        ? body.targetCompletionDate.trim()
        : null;
    const statusRaw =
      typeof body.status === 'string' ? body.status.trim().toUpperCase() : 'PROPOSED';
    const responsibleStaffId =
      typeof body.responsibleStaffId === 'string' && body.responsibleStaffId.trim()
        ? body.responsibleStaffId.trim()
        : null;
    const responsibleDepartmentId =
      typeof body.responsibleDepartmentId === 'string' && body.responsibleDepartmentId.trim()
        ? body.responsibleDepartmentId.trim()
        : null;
    const responsibleNameInput =
      typeof body.responsibleName === 'string' ? body.responsibleName.trim().slice(0, 120) : '';
    const supportingNotes =
      typeof body.supportingNotes === 'string' && body.supportingNotes.trim()
        ? body.supportingNotes.trim().slice(0, 3000)
        : null;
    const visibleToParents =
      typeof body.visibleToParents === 'boolean' ? body.visibleToParents : true;

    if (!meetingId || !title || !description) {
      return NextResponse.json(
        { error: 'Meeting, title, and description are required.' },
        { status: 400 }
      );
    }

    if (!STATUS_SET.has(statusRaw)) {
      return NextResponse.json({ error: 'Invalid resolution status.' }, { status: 400 });
    }

    const decisionDate = decisionDateRaw ? new Date(decisionDateRaw) : new Date();
    if (Number.isNaN(decisionDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid decision date.' }, { status: 400 });
    }

    const targetCompletionDate = targetCompletionRaw ? new Date(targetCompletionRaw) : null;
    if (targetCompletionDate && Number.isNaN(targetCompletionDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid target completion date.' }, { status: 400 });
    }

    const [meeting, school, staffOwner, deptOwner] = await Promise.all([
      prisma.ptaMeeting.findFirst({
        where: { id: meetingId, schoolId: session.schoolId },
        select: { id: true, title: true, meetingCode: true },
      }),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { id: true, code: true },
      }),
      responsibleStaffId
        ? prisma.staff.findFirst({
            where: { id: responsibleStaffId, schoolId: session.schoolId, active: true },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      responsibleDepartmentId
        ? prisma.department.findFirst({
            where: { id: responsibleDepartmentId, schoolId: session.schoolId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
    ]);

    if (!meeting || !school) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }
    if (responsibleStaffId && !staffOwner) {
      return NextResponse.json({ error: 'Responsible staff member not found or inactive.' }, { status: 404 });
    }
    if (responsibleDepartmentId && !deptOwner) {
      return NextResponse.json({ error: 'Responsible department not found.' }, { status: 404 });
    }

    const resolvedOwnerName =
      staffOwner?.name || deptOwner?.name || responsibleNameInput || null;

    const referenceCode = await allocatePtaResolutionCode(school.id, school.code);

    const created = await prisma.ptaResolution.create({
      data: {
        schoolId: school.id,
        meetingId: meeting.id,
        referenceCode,
        title: title.slice(0, 200),
        description: description.slice(0, 5000),
        decisionDate,
        responsibleStaffId: staffOwner?.id ?? null,
        responsibleDepartmentId: deptOwner?.id ?? null,
        responsibleName: resolvedOwnerName,
        targetCompletionDate,
        status: statusRaw,
        supportingNotes,
        visibleToParents,
        createdById: session.userId,
      },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true, scheduledDate: true } },
        responsibleStaff: { select: { id: true, name: true } },
        responsibleDepartment: { select: { id: true, name: true } },
        attachments: true,
      },
    });

    await recordAuditLog({
      schoolId: school.id,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_RESOLUTION_CREATED',
      targetType: 'PtaResolution',
      targetId: created.id,
      summary: `Created PTA resolution ${created.referenceCode}: ${created.title} (${created.status})`,
      metadata: {
        meetingId: meeting.id,
        referenceCode: created.referenceCode,
        status: created.status,
        visibleToParents,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        resolution: {
          ...created,
          decisionDate: created.decisionDate.toISOString(),
          targetCompletionDate: created.targetCompletionDate?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          attachments: [],
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/pta/resolutions]', err);
    return NextResponse.json({ error: 'Failed to record PTA resolution.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PTA_RESOLUTIONS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Resolution id is required.' }, { status: 400 });
    }

    const existing = await prisma.ptaResolution.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'PTA resolution not found.' }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};

    if (typeof body.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim().slice(0, 200);
    }
    if (typeof body.description === 'string' && body.description.trim()) {
      updates.description = body.description.trim().slice(0, 5000);
    }
    if (typeof body.supportingNotes === 'string') {
      updates.supportingNotes = body.supportingNotes.trim()
        ? body.supportingNotes.trim().slice(0, 3000)
        : null;
    }
    if (typeof body.visibleToParents === 'boolean') {
      updates.visibleToParents = body.visibleToParents;
    }
    if (typeof body.status === 'string') {
      const nextStatus = body.status.trim().toUpperCase();
      if (!STATUS_SET.has(nextStatus)) {
        return NextResponse.json({ error: 'Invalid resolution status.' }, { status: 400 });
      }
      updates.status = nextStatus;
    }
    if (body.targetCompletionDate !== undefined) {
      if (!body.targetCompletionDate) {
        updates.targetCompletionDate = null;
      } else {
        const dt = new Date(String(body.targetCompletionDate));
        if (Number.isNaN(dt.getTime())) {
          return NextResponse.json({ error: 'Please enter a valid target completion date.' }, { status: 400 });
        }
        updates.targetCompletionDate = dt;
      }
    }
    if (body.responsibleStaffId !== undefined) {
      if (!body.responsibleStaffId) {
        updates.responsibleStaffId = null;
      } else {
        const st = await prisma.staff.findFirst({
          where: { id: String(body.responsibleStaffId), schoolId: session.schoolId, active: true },
          select: { id: true, name: true },
        });
        if (!st) {
          return NextResponse.json({ error: 'Responsible staff not found.' }, { status: 404 });
        }
        updates.responsibleStaffId = st.id;
        updates.responsibleName = st.name;
      }
    }
    if (body.responsibleDepartmentId !== undefined) {
      if (!body.responsibleDepartmentId) {
        updates.responsibleDepartmentId = null;
      } else {
        const dept = await prisma.department.findFirst({
          where: { id: String(body.responsibleDepartmentId), schoolId: session.schoolId },
          select: { id: true, name: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Responsible department not found.' }, { status: 404 });
        }
        updates.responsibleDepartmentId = dept.id;
        if (!updates.responsibleName) {
          updates.responsibleName = dept.name;
        }
      }
    }
    if (typeof body.responsibleName === 'string' && !updates.responsibleName) {
      updates.responsibleName = body.responsibleName.trim().slice(0, 120) || null;
    }

    const updated = await prisma.ptaResolution.update({
      where: { id: existing.id },
      data: updates,
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true, scheduledDate: true } },
        responsibleStaff: { select: { id: true, name: true } },
        responsibleDepartment: { select: { id: true, name: true } },
        attachments: true,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_RESOLUTION_UPDATED',
      targetType: 'PtaResolution',
      targetId: updated.id,
      summary: `Updated PTA resolution ${updated.referenceCode} (${existing.status} -> ${updated.status})`,
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        visibleToParents: updated.visibleToParents,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      resolution: {
        ...updated,
        decisionDate: updated.decisionDate.toISOString(),
        targetCompletionDate: updated.targetCompletionDate?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        attachments: updated.attachments.map((att) => ({
          ...att,
          url: `/api/pta/attachments/${att.id}`,
          createdAt: att.createdAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/pta/resolutions]', err);
    return NextResponse.json({ error: 'Failed to update PTA resolution.' }, { status: 500 });
  }
}
