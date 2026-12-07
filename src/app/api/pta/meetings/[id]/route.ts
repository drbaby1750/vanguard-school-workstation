import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { PTA_MEETING_CATEGORIES, PTA_MEETING_FORMATS } from '@/lib/pta';

const CATEGORY_SET = new Set<string>(PTA_MEETING_CATEGORIES);
const FORMAT_SET = new Set<string>(PTA_MEETING_FORMATS);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'EDIT_PTA_MEETINGS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  const { id } = await context.params;
  const existing = await prisma.ptaMeeting.findFirst({
    where: { id, schoolId: session.schoolId },
    include: {
      invitations: {
        select: { id: true, guardianId: true, guardian: { select: { name: true, active: true } } },
      },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'EDIT';
    const now = new Date();
    const prevSnapshot = {
      title: existing.title,
      description: existing.description,
      category: existing.category,
      format: existing.format,
      venue: existing.venue,
      scheduledDate: existing.scheduledDate.toISOString(),
      startTime: existing.startTime,
      endTime: existing.endTime,
      status: existing.status,
    };

    const wasNotifiedOrPublished =
      existing.publishedAt !== null || existing.invitations.length > 0;

    if (action === 'CANCEL') {
      if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
        return NextResponse.json(
          { error: `Cannot cancel meeting in ${existing.status} state.` },
          { status: 400 }
        );
      }
      const cancelReason =
        typeof body.cancelReason === 'string' && body.cancelReason.trim()
          ? body.cancelReason.trim().slice(0, 400)
          : 'Cancelled by school administration';

      const nextVer = existing.publishedVersion + 1;
      const updated = await prisma.$transaction(
        async (tx) => {
          const m = await tx.ptaMeeting.update({
            where: { id: existing.id },
            data: {
              status: 'CANCELLED',
              cancelledAt: now,
              cancelReason,
              publishedVersion: nextVer,
            },
          });

          await tx.ptaInvitation.updateMany({
            where: {
              meetingId: existing.id,
              rsvpStatus: { in: ['INVITED', 'DELIVERED', 'ATTENDING', 'NO_RESPONSE'] },
            },
            data: { rsvpStatus: 'CANCELLED' },
          });

          await tx.ptaMeetingRevision.create({
            data: {
              schoolId: session.schoolId,
              meetingId: existing.id,
              versionNumber: nextVer,
              changeType: 'CANCELLED',
              changeSummary: `Meeting cancelled: ${cancelReason}`,
              previousSnapshotJson: JSON.stringify(prevSnapshot),
              newSnapshotJson: JSON.stringify({ ...prevSnapshot, status: 'CANCELLED', cancelReason }),
              changedById: session.userId,
              changedByName: session.name,
            },
          });

          if (existing.invitations.length > 0) {
            await tx.directMessage.createMany({
              data: existing.invitations
                .filter((i) => i.guardian.active)
                .map((inv) => ({
                  senderId: session.userId,
                  senderName: session.name,
                  senderRole: session.role,
                  recipientId: inv.guardianId,
                  recipientName: inv.guardian.name,
                  recipientRole: 'PARENT',
                  subject: `PTA Meeting Cancelled: ${existing.title} (${existing.meetingCode})`,
                  body: `Please be informed that the PTA meeting "${existing.title}" scheduled for ${existing.scheduledDate.toLocaleDateString()} at ${existing.startTime} (${existing.venue}) has been CANCELLED.\n\nReason: ${cancelReason}`,
                  read: false,
                })),
            });
          }

          return m;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_MEETING_CANCELLED',
        targetType: 'PtaMeeting',
        targetId: existing.id,
        summary: `Cancelled PTA meeting ${existing.meetingCode}: ${cancelReason}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ meeting: updated });
    }

    if (action === 'PUBLISH') {
      if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
        return NextResponse.json(
          { error: `Cannot publish meeting in ${existing.status} state.` },
          { status: 400 }
        );
      }
      const nextVer = Math.max(existing.publishedVersion + 1, 1);
      const updated = await prisma.$transaction(
        async (tx) => {
          const m = await tx.ptaMeeting.update({
            where: { id: existing.id },
            data: {
              status: 'PUBLISHED',
              publishedAt: existing.publishedAt ?? now,
              publishedVersion: nextVer,
            },
          });
          await tx.ptaMeetingRevision.create({
            data: {
              schoolId: session.schoolId,
              meetingId: existing.id,
              versionNumber: nextVer,
              changeType: 'PUBLISHED',
              changeSummary: 'PTA meeting notice published',
              previousSnapshotJson: JSON.stringify(prevSnapshot),
              newSnapshotJson: JSON.stringify({ ...prevSnapshot, status: 'PUBLISHED' }),
              changedById: session.userId,
              changedByName: session.name,
            },
          });
          return m;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PTA_MEETING_PUBLISHED',
        targetType: 'PtaMeeting',
        targetId: existing.id,
        summary: `Published PTA meeting ${existing.meetingCode} (v${nextVer})`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ meeting: updated });
    }

    if (action === 'START' || action === 'COMPLETE') {
      if (existing.status === 'CANCELLED') {
        return NextResponse.json(
          { error: 'Cancelled meetings cannot be started or completed.' },
          { status: 400 }
        );
      }
      const targetStatus = action === 'START' ? 'IN_PROGRESS' : 'COMPLETED';
      const updated = await prisma.ptaMeeting.update({
        where: { id: existing.id },
        data: { status: targetStatus },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: action === 'START' ? 'PTA_MEETING_STARTED' : 'PTA_MEETING_COMPLETED',
        targetType: 'PtaMeeting',
        targetId: existing.id,
        summary: `Marked PTA meeting ${existing.meetingCode} as ${targetStatus}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ meeting: updated });
    }

    // EDIT or RESCHEDULE
    if (existing.status === 'CANCELLED') {
      return NextResponse.json(
        { error: 'Cancelled meetings cannot be edited directly.' },
        { status: 400 }
      );
    }

    const isReschedule = action === 'RESCHEDULE';
    const nextDate = body.scheduledDate ? new Date(body.scheduledDate) : existing.scheduledDate;
    if (Number.isNaN(nextDate.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid meeting date and time.' }, { status: 400 });
    }

    const nextTitle =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 180)
        : existing.title;
    const nextVenue =
      typeof body.venue === 'string' && body.venue.trim()
        ? body.venue.trim().slice(0, 200)
        : existing.venue;
    const nextStartTime =
      typeof body.startTime === 'string' && /^\d{2}:\d{2}$/.test(body.startTime.trim())
        ? body.startTime.trim()
        : existing.startTime;
    const nextEndTime =
      typeof body.endTime === 'string' && /^\d{2}:\d{2}$/.test(body.endTime.trim())
        ? body.endTime.trim()
        : existing.endTime;
    const nextCategory =
      typeof body.category === 'string' && CATEGORY_SET.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : existing.category;
    const nextFormat =
      typeof body.format === 'string' && FORMAT_SET.has(body.format.trim().toUpperCase())
        ? body.format.trim().toUpperCase()
        : existing.format;

    const changeNote =
      typeof body.changeSummary === 'string' && body.changeSummary.trim()
        ? body.changeSummary.trim().slice(0, 300)
        : isReschedule
          ? `Rescheduled from ${existing.scheduledDate.toISOString().slice(0, 10)} to ${nextDate
              .toISOString()
              .slice(0, 10)} (${nextStartTime}-${nextEndTime})`
          : 'Updated PTA meeting details';

    const nextStatus =
      isReschedule && existing.status !== 'DRAFT' ? 'RESCHEDULED' : existing.status;
    const nextVer = wasNotifiedOrPublished ? existing.publishedVersion + 1 : existing.publishedVersion;

    const nextSnapshot = {
      title: nextTitle,
      description:
        body.description !== undefined
          ? typeof body.description === 'string'
            ? body.description.trim() || null
            : null
          : existing.description,
      category: nextCategory,
      format: nextFormat,
      venue: nextVenue,
      scheduledDate: nextDate.toISOString(),
      startTime: nextStartTime,
      endTime: nextEndTime,
      status: nextStatus,
    };

    const updated = await prisma.$transaction(
      async (tx) => {
        const m = await tx.ptaMeeting.update({
          where: { id: existing.id },
          data: {
            title: nextTitle,
            description: nextSnapshot.description,
            category: nextCategory,
            format: nextFormat,
            venue: nextVenue,
            ...(body.virtualMeetingLink !== undefined
              ? {
                  virtualMeetingLink:
                    typeof body.virtualMeetingLink === 'string' && body.virtualMeetingLink.trim()
                      ? body.virtualMeetingLink.trim().slice(0, 300)
                      : null,
                }
              : {}),
            ...(body.additionalInstructions !== undefined
              ? {
                  additionalInstructions:
                    typeof body.additionalInstructions === 'string' &&
                    body.additionalInstructions.trim()
                      ? body.additionalInstructions.trim().slice(0, 1000)
                      : null,
                }
              : {}),
            scheduledDate: nextDate,
            startTime: nextStartTime,
            endTime: nextEndTime,
            status: nextStatus,
            publishedVersion: nextVer,
            ...(isReschedule ? { rescheduledFrom: existing.scheduledDate } : {}),
          },
        });

        await tx.ptaMeetingRevision.create({
          data: {
            schoolId: session.schoolId,
            meetingId: existing.id,
            versionNumber: Math.max(nextVer, 1),
            changeType: isReschedule ? 'RESCHEDULED' : 'EDITED',
            changeSummary: changeNote,
            previousSnapshotJson: JSON.stringify(prevSnapshot),
            newSnapshotJson: JSON.stringify(nextSnapshot),
            changedById: session.userId,
            changedByName: session.name,
          },
        });

        // Notify previously invited guardians automatically if meeting changed after publishing/inviting
        if (wasNotifiedOrPublished && existing.invitations.length > 0) {
          await tx.directMessage.createMany({
            data: existing.invitations
              .filter((i) => i.guardian.active)
              .map((inv) => ({
                senderId: session.userId,
                senderName: session.name,
                senderRole: session.role,
                recipientId: inv.guardianId,
                recipientName: inv.guardian.name,
                recipientRole: 'PARENT',
                subject: `PTA Meeting Updated (${existing.meetingCode}): ${nextTitle}`,
                body: `Update to PTA meeting "${nextTitle}" (Revision v${Math.max(nextVer, 1)}):\nDate: ${nextDate.toLocaleDateString()} (${nextStartTime} - ${nextEndTime})\nVenue: ${nextVenue}\nNote: ${changeNote}`,
                read: false,
              })),
          });
        }

        return m;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: isReschedule ? 'PTA_MEETING_RESCHEDULED' : 'PTA_MEETING_EDITED',
      targetType: 'PtaMeeting',
      targetId: existing.id,
      summary: `${isReschedule ? 'Rescheduled' : 'Edited'} PTA meeting ${existing.meetingCode}: ${changeNote}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ meeting: updated });
  } catch (err) {
    console.error('[PATCH /api/pta/meetings/[id]]', err);
    return NextResponse.json({ error: 'Failed to update PTA meeting.' }, { status: 500 });
  }
}
