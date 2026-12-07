import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  deleteMedicalMediaObject,
  putMedicalMediaObject,
  sanitizeFilename,
} from '@/lib/media-storage';
import {
  buildPtaAttachmentKey,
  getPtaPermissionFlags,
  validatePtaAttachmentFile,
} from '@/lib/pta';

const VALID_SCOPES = new Set(['INVITATION', 'AGENDA', 'MINUTES', 'RESOLUTION', 'ACTION']);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (
    !perms.canCreateMeetings &&
    !perms.canEditMeetings &&
    !perms.canPublishInvitations &&
    !perms.canCreateMinutes &&
    !perms.canApproveMinutes &&
    !perms.canPublishMinutes &&
    !perms.canManageResolutions &&
    !perms.canAssignActions
  ) {
    return NextResponse.json(
      { error: 'Forbidden: PTA document upload permission required.' },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const meetingIdRaw = formData.get('meetingId');
    const scopeRaw = formData.get('scope');
    const agendaItemIdRaw = formData.get('agendaItemId');
    const minutesIdRaw = formData.get('minutesId');
    const resolutionIdRaw = formData.get('resolutionId');
    const actionIdRaw = formData.get('actionId');
    const captionRaw = formData.get('caption');
    const visibleRaw = formData.get('visibleToParents');

    const meetingId = typeof meetingIdRaw === 'string' ? meetingIdRaw.trim() : '';
    const scope = typeof scopeRaw === 'string' ? scopeRaw.trim().toUpperCase() : 'INVITATION';
    const agendaItemId =
      typeof agendaItemIdRaw === 'string' && agendaItemIdRaw.trim() ? agendaItemIdRaw.trim() : null;
    const minutesId =
      typeof minutesIdRaw === 'string' && minutesIdRaw.trim() ? minutesIdRaw.trim() : null;
    const resolutionId =
      typeof resolutionIdRaw === 'string' && resolutionIdRaw.trim()
        ? resolutionIdRaw.trim()
        : null;
    const actionId =
      typeof actionIdRaw === 'string' && actionIdRaw.trim() ? actionIdRaw.trim() : null;
    const caption =
      typeof captionRaw === 'string' && captionRaw.trim()
        ? captionRaw.trim().slice(0, 200)
        : null;
    const visibleToParents = visibleRaw === 'true' || visibleRaw === '1';

    if (!meetingId || !VALID_SCOPES.has(scope)) {
      return NextResponse.json(
        { error: 'Please select a PTA meeting and attachment category.' },
        { status: 400 }
      );
    }

    const meeting = await prisma.ptaMeeting.findFirst({
      where: { id: meetingId, schoolId: session.schoolId },
      include: { minutes: { select: { id: true, status: true } } },
    });
    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }

    if (agendaItemId) {
      const ag = await prisma.ptaAgendaItem.findFirst({
        where: { id: agendaItemId, meetingId: meeting.id, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!ag) {
        return NextResponse.json({ error: 'Agenda item not found for this meeting.' }, { status: 404 });
      }
    }

    let resolvedMinutesId = minutesId;
    if (scope === 'MINUTES' && !resolvedMinutesId && meeting.minutes) {
      resolvedMinutesId = meeting.minutes.id;
    }
    if (resolvedMinutesId) {
      const mins = await prisma.ptaMinutes.findFirst({
        where: { id: resolvedMinutesId, meetingId: meeting.id, schoolId: session.schoolId },
        select: { id: true, status: true },
      });
      if (!mins) {
        return NextResponse.json({ error: 'Meeting minutes record not found.' }, { status: 404 });
      }
      if (
        (mins.status === 'APPROVED' || mins.status === 'PUBLISHED') &&
        !perms.canApproveMinutes &&
        !perms.canPublishMinutes
      ) {
        return NextResponse.json(
          { error: 'Approved or published minutes attachments can only be added by approvers/publishers.' },
          { status: 403 }
        );
      }
    }

    if (resolutionId) {
      const res = await prisma.ptaResolution.findFirst({
        where: { id: resolutionId, meetingId: meeting.id, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!res) {
        return NextResponse.json({ error: 'Resolution not found for this meeting.' }, { status: 404 });
      }
    }

    if (actionId) {
      const act = await prisma.ptaFollowUpAction.findFirst({
        where: { id: actionId, meetingId: meeting.id, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!act) {
        return NextResponse.json({ error: 'Follow-up action not found for this meeting.' }, { status: 404 });
      }
    }

    const rawFiles = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
    ].filter((f): f is File => typeof File !== 'undefined' && f instanceof File && f.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json({ error: 'At least one attachment file is required.' }, { status: 400 });
    }
    if (rawFiles.length > 5) {
      return NextResponse.json({ error: 'Maximum of 5 files per upload batch.' }, { status: 400 });
    }

    const savedList = [];

    for (const file of rawFiles) {
      const buf = Buffer.from(await file.arrayBuffer());
      const mimeType = file.type || 'application/octet-stream';
      const check = validatePtaAttachmentFile(mimeType, buf.length, buf);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }

      const storageKey = buildPtaAttachmentKey(session.schoolId, meeting.id, mimeType);
      await putMedicalMediaObject(storageKey, buf, mimeType);

      const created = await prisma.ptaAttachment.create({
        data: {
          schoolId: session.schoolId,
          meetingId: meeting.id,
          agendaItemId,
          minutesId: resolvedMinutesId,
          resolutionId,
          actionId,
          scope,
          originalName: sanitizeFilename(file.name),
          mimeType,
          sizeBytes: buf.length,
          storageKey,
          caption,
          visibleToParents,
          uploadedById: session.userId,
          uploadedByName: session.name,
        },
      });

      savedList.push({
        ...created,
        url: `/api/pta/attachments/${created.id}`,
        createdAt: created.createdAt.toISOString(),
      });
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ATTACHMENT_UPLOADED',
      targetType: 'PtaMeeting',
      targetId: meeting.id,
      summary: `Uploaded ${savedList.length} ${scope} attachment(s) for ${meeting.meetingCode}`,
      metadata: {
        meetingId: meeting.id,
        scope,
        attachmentIds: savedList.map((a) => a.id),
        visibleToParents,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ attachments: savedList }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/pta/attachments]', err);
    return NextResponse.json({ error: 'Failed to upload PTA attachment.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (
    !perms.canCreateMeetings &&
    !perms.canEditMeetings &&
    !perms.canCreateMinutes &&
    !perms.canApproveMinutes &&
    !perms.canManageResolutions &&
    !perms.canAssignActions
  ) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id')?.trim() || '';
    if (!id) {
      const body = await request.json().catch(() => null);
      if (body && typeof body.id === 'string') id = body.id.trim();
    }
    if (!id) {
      return NextResponse.json({ error: 'Attachment id is required.' }, { status: 400 });
    }

    const attachment = await prisma.ptaAttachment.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { minutes: { select: { status: true } } },
    });
    if (!attachment) {
      return NextResponse.json({ error: 'PTA attachment not found.' }, { status: 404 });
    }

    if (
      attachment.minutes &&
      (attachment.minutes.status === 'APPROVED' || attachment.minutes.status === 'PUBLISHED') &&
      !perms.canApproveMinutes &&
      !perms.canPublishMinutes
    ) {
      return NextResponse.json(
        { error: 'Cannot delete attachments belonging to approved/published minutes.' },
        { status: 403 }
      );
    }

    await prisma.ptaAttachment.delete({ where: { id: attachment.id } });
    await deleteMedicalMediaObject(attachment.storageKey).catch(() => {});

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ATTACHMENT_DELETED',
      targetType: 'PtaAttachment',
      targetId: attachment.id,
      summary: `Deleted PTA attachment ${attachment.originalName} (${attachment.scope})`,
      metadata: { meetingId: attachment.meetingId, scope: attachment.scope },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, id: attachment.id });
  } catch (err) {
    console.error('[DELETE /api/pta/attachments]', err);
    return NextResponse.json({ error: 'Failed to delete PTA attachment.' }, { status: 500 });
  }
}
