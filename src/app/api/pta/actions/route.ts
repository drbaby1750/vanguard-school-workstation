import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  getPtaPermissionFlags,
  isPtaActionOverdue,
  parsePtaSettings,
  PTA_ACTION_PRIORITIES,
  PTA_ACTION_STATUSES,
} from '@/lib/pta';

const PRIORITY_SET = new Set<string>(PTA_ACTION_PRIORITIES);
const STATUS_SET = new Set<string>(PTA_ACTION_STATUSES);

function parseProgressHistory(raw: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'ASSIGN_PTA_ACTIONS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const resolutionId =
      typeof body.resolutionId === 'string' && body.resolutionId.trim()
        ? body.resolutionId.trim()
        : null;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 4000)
        : null;
    const assignedStaffId =
      typeof body.assignedStaffId === 'string' && body.assignedStaffId.trim()
        ? body.assignedStaffId.trim()
        : null;
    const assignedDepartmentId =
      typeof body.assignedDepartmentId === 'string' && body.assignedDepartmentId.trim()
        ? body.assignedDepartmentId.trim()
        : null;
    const assignedToNameInput =
      typeof body.assignedToName === 'string' ? body.assignedToName.trim().slice(0, 120) : '';
    const dueDateRaw = typeof body.dueDate === 'string' ? body.dueDate.trim() : '';
    const priorityRaw =
      typeof body.priority === 'string' ? body.priority.trim().toUpperCase() : 'MEDIUM';
    const visibleToParents =
      typeof body.visibleToParents === 'boolean' ? body.visibleToParents : false;

    if (!meetingId || !title || !dueDateRaw) {
      return NextResponse.json(
        { error: 'Meeting, title, and due date are required.' },
        { status: 400 }
      );
    }

    const dueDate = new Date(dueDateRaw);
    if (Number.isNaN(dueDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid due date.' }, { status: 400 });
    }

    if (!PRIORITY_SET.has(priorityRaw)) {
      return NextResponse.json({ error: 'Invalid action priority.' }, { status: 400 });
    }

    if (!assignedStaffId && !assignedDepartmentId && !assignedToNameInput) {
      return NextResponse.json(
        { error: 'Please specify an assigned staff member, department, or assignee name.' },
        { status: 400 }
      );
    }

    const [meeting, school, resolution, staffAssignee, deptAssignee] = await Promise.all([
      prisma.ptaMeeting.findFirst({
        where: { id: meetingId, schoolId: session.schoolId },
        select: { id: true, title: true, meetingCode: true },
      }),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { ptaSettingsJson: true },
      }),
      resolutionId
        ? prisma.ptaResolution.findFirst({
            where: { id: resolutionId, meetingId, schoolId: session.schoolId },
            select: { id: true, referenceCode: true },
          })
        : Promise.resolve(null),
      assignedStaffId
        ? prisma.staff.findFirst({
            where: { id: assignedStaffId, schoolId: session.schoolId, active: true },
            select: { id: true, name: true, role: true },
          })
        : Promise.resolve(null),
      assignedDepartmentId
        ? prisma.department.findFirst({
            where: { id: assignedDepartmentId, schoolId: session.schoolId },
            include: {
              headStaff: { select: { id: true, name: true, role: true, active: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }
    if (resolutionId && !resolution) {
      return NextResponse.json({ error: 'Linked resolution not found on this meeting.' }, { status: 404 });
    }
    if (assignedStaffId && !staffAssignee) {
      return NextResponse.json({ error: 'Assigned staff member not found or inactive.' }, { status: 404 });
    }
    if (assignedDepartmentId && !deptAssignee) {
      return NextResponse.json({ error: 'Assigned department not found.' }, { status: 404 });
    }

    const settings = parsePtaSettings(school?.ptaSettingsJson);
    const shouldNotify =
      typeof body.notifyAssignee === 'boolean'
        ? body.notifyAssignee
        : settings.autoNotifyActionAssignees;

    const assignedToName =
      staffAssignee?.name || deptAssignee?.name || assignedToNameInput || 'Assigned Owner';

    const notifyRecipient =
      staffAssignee ||
      (deptAssignee?.headStaff?.active ? deptAssignee.headStaff : null);

    const created = await prisma.$transaction(
      async (tx) => {
        const now = new Date();
        const actionRow = await tx.ptaFollowUpAction.create({
          data: {
            schoolId: session.schoolId,
            meetingId: meeting.id,
            resolutionId: resolution?.id ?? null,
            title: title.slice(0, 200),
            description,
            assignedStaffId: staffAssignee?.id ?? null,
            assignedDepartmentId: deptAssignee?.id ?? null,
            assignedToName,
            dueDate,
            priority: priorityRaw,
            status: 'PENDING',
            progressHistoryJson: JSON.stringify([
              {
                at: now.toISOString(),
                byId: session.userId,
                byName: session.name,
                fromStatus: null,
                toStatus: 'PENDING',
                note: `Action assigned to ${assignedToName}.`,
              },
            ]),
            visibleToParents,
            lastNotifiedAt: shouldNotify && notifyRecipient ? now : null,
            createdById: session.userId,
          },
          include: {
            meeting: { select: { id: true, title: true, meetingCode: true } },
            resolution: { select: { id: true, referenceCode: true, title: true } },
            assignedStaff: { select: { id: true, name: true } },
            assignedDepartment: { select: { id: true, name: true } },
            completedBy: { select: { id: true, name: true } },
            attachments: true,
          },
        });

        if (shouldNotify && notifyRecipient) {
          await tx.directMessage.create({
            data: {
              senderId: session.userId,
              senderName: session.name,
              senderRole: session.role,
              recipientId: notifyRecipient.id,
              recipientName: notifyRecipient.name,
              recipientRole: notifyRecipient.role,
              studentId: null,
              subject: `PTA Action Assigned: ${actionRow.title}`,
              body: `You have been assigned a PTA follow-up action from "${meeting.title}" (${meeting.meetingCode}).\nDue Date: ${dueDate.toLocaleDateString()}\nPriority: ${priorityRaw}${
                description ? `\nDetails: ${description}` : ''
              }`,
              read: false,
            },
          });
        }

        return actionRow;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ACTION_CREATED',
      targetType: 'PtaFollowUpAction',
      targetId: created.id,
      summary: `Assigned PTA follow-up action "${created.title}" to ${assignedToName} (due ${dueDate.toISOString().slice(0, 10)})`,
      metadata: {
        meetingId: meeting.id,
        resolutionId: created.resolutionId,
        assignedStaffId: created.assignedStaffId,
        assignedDepartmentId: created.assignedDepartmentId,
        priority: created.priority,
        notified: Boolean(shouldNotify && notifyRecipient),
      },
      ipAddress: getRequestIp(request),
    });

    const now = new Date();
    const overdue = isPtaActionOverdue(created, now);

    return NextResponse.json(
      {
        action: {
          ...created,
          isOverdue: overdue,
          effectiveStatus: overdue ? 'OVERDUE' : created.status,
          dueDate: created.dueDate.toISOString(),
          completedAt: null,
          lastNotifiedAt: created.lastNotifiedAt?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
          attachments: [],
        },
        notifiedStaffId: shouldNotify && notifyRecipient ? notifyRecipient.id : null,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/pta/actions]', err);
    return NextResponse.json({ error: 'Failed to assign PTA follow-up action.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const isTeacher = session.role === 'TEACHER' && !session.isSuperAdmin;
  const perms = getPtaPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const op = typeof body.op === 'string' ? body.op.trim().toUpperCase() : 'UPDATE';
    if (!id) {
      return NextResponse.json({ error: 'Follow-up action id is required.' }, { status: 400 });
    }

    const existing = await prisma.ptaFollowUpAction.findFirst({
      where: { id, schoolId: session.schoolId },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        assignedStaff: { select: { id: true, name: true, role: true, active: true } },
        assignedDepartment: {
          include: { headStaff: { select: { id: true, name: true, role: true, active: true } } },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'PTA follow-up action not found.' }, { status: 404 });
    }

    // Due-date / overdue in-app reminder
    if (op === 'NOTIFY_DUE') {
      if (isTeacher || (!perms.canAssignActions && !perms.canUpdateActions)) {
        return NextResponse.json(
          { error: 'You do not have permission to manage PTA follow-up actions.' },
          { status: 403 }
        );
      }

      const recipient =
        existing.assignedStaff?.active
          ? existing.assignedStaff
          : existing.assignedDepartment?.headStaff?.active
            ? existing.assignedDepartment.headStaff
            : null;

      if (!recipient) {
        return NextResponse.json(
          { error: 'No active staff member is linked to receive an in-app reminder.' },
          { status: 400 }
        );
      }

      const now = new Date();
      const updated = await prisma.$transaction(
        async (tx) => {
          await tx.directMessage.create({
            data: {
              senderId: session.userId,
              senderName: session.name,
              senderRole: session.role,
              recipientId: recipient.id,
              recipientName: recipient.name,
              recipientRole: recipient.role,
              studentId: null,
              subject: `PTA Action Reminder: ${existing.title}`,
              body: `Reminder for PTA follow-up action "${existing.title}" (${existing.meeting.meetingCode}).\nDue Date: ${existing.dueDate.toLocaleDateString()}\nCurrent Status: ${
                isPtaActionOverdue(existing, now) ? 'OVERDUE' : existing.status
              }`,
              read: false,
            },
          });

          return tx.ptaFollowUpAction.update({
            where: { id: existing.id },
            data: { lastNotifiedAt: now },
            include: {
              meeting: { select: { id: true, title: true, meetingCode: true } },
              resolution: { select: { id: true, referenceCode: true, title: true } },
              assignedStaff: { select: { id: true, name: true } },
              assignedDepartment: { select: { id: true, name: true } },
              completedBy: { select: { id: true, name: true } },
              attachments: true,
            },
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_ACTION_REMINDER_SENT',
        targetType: 'PtaFollowUpAction',
        targetId: existing.id,
        summary: `Sent in-app PTA action reminder to ${recipient.name} for "${existing.title}"`,
        ipAddress: getRequestIp(request),
      });

      const overdue = isPtaActionOverdue(updated, now);
      return NextResponse.json({
        action: {
          ...updated,
          isOverdue: overdue,
          effectiveStatus: overdue ? 'OVERDUE' : updated.status,
          dueDate: updated.dueDate.toISOString(),
          completedAt: updated.completedAt?.toISOString() ?? null,
          lastNotifiedAt: updated.lastNotifiedAt?.toISOString() ?? null,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          attachments: updated.attachments.map((att) => ({
            ...att,
            url: `/api/pta/attachments/${att.id}`,
            createdAt: att.createdAt.toISOString(),
          })),
        },
      });
    }

    const nextStatusRaw =
      typeof body.status === 'string' ? body.status.trim().toUpperCase() : existing.status;
    if (!STATUS_SET.has(nextStatusRaw)) {
      return NextResponse.json({ error: 'Invalid follow-up action status.' }, { status: 400 });
    }

    const note =
      typeof body.progressNotes === 'string'
        ? body.progressNotes.trim().slice(0, 2000)
        : undefined;

    if (isTeacher) {
      if (existing.assignedStaffId !== session.userId) {
        return NextResponse.json(
          { error: 'Forbidden: you can only update PTA actions assigned to you.' },
          { status: 403 }
        );
      }
      if (nextStatusRaw === 'COMPLETED' || nextStatusRaw === 'CANCELLED') {
        return NextResponse.json(
          {
            error:
              'Forbidden: UPDATE_PTA_ACTIONS permission is required to close or cancel a PTA action.',
          },
          { status: 403 }
        );
      }
      if (nextStatusRaw !== existing.status && nextStatusRaw !== 'IN_PROGRESS') {
        return NextResponse.json(
          { error: 'Teachers may only record IN_PROGRESS status or progress notes.' },
          { status: 403 }
        );
      }
    } else {
      if (
        (nextStatusRaw === 'COMPLETED' || nextStatusRaw === 'CANCELLED') &&
        !perms.canUpdateActions
      ) {
        return NextResponse.json(
          {
            error:
              'Forbidden: UPDATE_PTA_ACTIONS permission required to complete or cancel PTA follow-up actions.',
          },
          { status: 403 }
        );
      }
      const isEditingScope =
        body.assignedStaffId !== undefined ||
        body.assignedDepartmentId !== undefined ||
        body.assignedToName !== undefined ||
        body.dueDate !== undefined ||
        body.priority !== undefined ||
        body.title !== undefined ||
        body.description !== undefined ||
        body.visibleToParents !== undefined;
      if (isEditingScope && !perms.canAssignActions && !perms.canUpdateActions) {
        return NextResponse.json(
          { error: 'You do not have permission to edit PTA follow-up actions.' },
          { status: 403 }
        );
      }
      if (!perms.canUpdateActions && !perms.canAssignActions) {
        return NextResponse.json(
          { error: 'You do not have permission to update PTA follow-up actions.' },
          { status: 403 }
        );
      }
    }

    const updates: Record<string, unknown> = {
      status: nextStatusRaw,
    };

    if (note !== undefined) {
      updates.progressNotes = note || null;
    }

    const now = new Date();
    if (nextStatusRaw === 'COMPLETED' && existing.status !== 'COMPLETED') {
      updates.completedAt = now;
      updates.completedById = session.userId;
    } else if (nextStatusRaw !== 'COMPLETED' && existing.completedAt) {
      updates.completedAt = null;
      updates.completedById = null;
    }

    if (!isTeacher) {
      if (typeof body.title === 'string' && body.title.trim()) {
        updates.title = body.title.trim().slice(0, 200);
      }
      if (typeof body.description === 'string') {
        updates.description = body.description.trim().slice(0, 4000) || null;
      }
      if (typeof body.visibleToParents === 'boolean') {
        updates.visibleToParents = body.visibleToParents;
      }
      if (typeof body.priority === 'string' && PRIORITY_SET.has(body.priority.trim().toUpperCase())) {
        updates.priority = body.priority.trim().toUpperCase();
      }
      if (typeof body.dueDate === 'string' && body.dueDate.trim()) {
        const dt = new Date(body.dueDate.trim());
        if (Number.isNaN(dt.getTime())) {
          return NextResponse.json({ error: 'Please enter a valid due date.' }, { status: 400 });
        }
        updates.dueDate = dt;
      }
      if (body.assignedStaffId !== undefined) {
        if (!body.assignedStaffId) {
          updates.assignedStaffId = null;
        } else {
          const st = await prisma.staff.findFirst({
            where: { id: String(body.assignedStaffId), schoolId: session.schoolId, active: true },
            select: { id: true, name: true },
          });
          if (!st) {
            return NextResponse.json({ error: 'Assigned staff not found.' }, { status: 404 });
          }
          updates.assignedStaffId = st.id;
          updates.assignedToName = st.name;
        }
      }
      if (body.assignedDepartmentId !== undefined) {
        if (!body.assignedDepartmentId) {
          updates.assignedDepartmentId = null;
        } else {
          const dept = await prisma.department.findFirst({
            where: { id: String(body.assignedDepartmentId), schoolId: session.schoolId },
            select: { id: true, name: true },
          });
          if (!dept) {
            return NextResponse.json({ error: 'Assigned department not found.' }, { status: 404 });
          }
          updates.assignedDepartmentId = dept.id;
          if (!updates.assignedToName) {
            updates.assignedToName = dept.name;
          }
        }
      }
    }

    const history = parseProgressHistory(existing.progressHistoryJson);
    history.push({
      at: now.toISOString(),
      byId: session.userId,
      byName: session.name,
      fromStatus: existing.status,
      toStatus: nextStatusRaw,
      note: note ?? (nextStatusRaw !== existing.status ? `Status changed to ${nextStatusRaw}` : 'Updated progress details'),
    });
    updates.progressHistoryJson = JSON.stringify(history);

    const updated = await prisma.ptaFollowUpAction.update({
      where: { id: existing.id },
      data: updates,
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        resolution: { select: { id: true, referenceCode: true, title: true } },
        assignedStaff: { select: { id: true, name: true } },
        assignedDepartment: { select: { id: true, name: true } },
        completedBy: { select: { id: true, name: true } },
        attachments: true,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ACTION_UPDATED',
      targetType: 'PtaFollowUpAction',
      targetId: updated.id,
      summary: `Updated PTA follow-up action "${updated.title}" (${existing.status} -> ${updated.status})`,
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        note: note ?? null,
      },
      ipAddress: getRequestIp(request),
    });

    const overdue = isPtaActionOverdue(updated, now);

    return NextResponse.json({
      action: {
        ...updated,
        isOverdue: overdue,
        effectiveStatus: overdue ? 'OVERDUE' : updated.status,
        dueDate: updated.dueDate.toISOString(),
        completedAt: updated.completedAt?.toISOString() ?? null,
        lastNotifiedAt: updated.lastNotifiedAt?.toISOString() ?? null,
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
    console.error('[PATCH /api/pta/actions]', err);
    return NextResponse.json({ error: 'Failed to update PTA follow-up action.' }, { status: 500 });
  }
}
