import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getMedicalMediaObject, sanitizeFilename } from '@/lib/media-storage';
import { hasAnyPtaPermission } from '@/lib/pta';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER', 'PARENT'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const { attachmentId } = await context.params;

  const attachment = await prisma.ptaAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      meeting: {
        select: {
          id: true,
          schoolId: true,
          status: true,
          audienceType: true,
          targetClassArmId: true,
        },
      },
      minutes: { select: { id: true, status: true } },
      resolution: { select: { id: true, visibleToParents: true } },
      action: { select: { id: true, visibleToParents: true } },
    },
  });

  if (!attachment || attachment.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'PTA attachment not found.' }, { status: 404 });
  }

  if (session.role === 'ADMIN' && !hasAnyPtaPermission(session)) {
    return NextResponse.json({ error: 'Forbidden: PTA access required.' }, { status: 403 });
  }

  if (session.role === 'TEACHER' && !session.isSuperAdmin) {
    if (attachment.meeting.status === 'DRAFT') {
      return NextResponse.json({ error: 'Forbidden: meeting is not published.' }, { status: 403 });
    }
    if (attachment.scope === 'MINUTES' && attachment.minutes?.status !== 'PUBLISHED') {
      return NextResponse.json(
        { error: 'Forbidden: meeting minutes are not published yet.' },
        { status: 403 }
      );
    }
    if (attachment.scope === 'RESOLUTION' && attachment.resolution && !attachment.resolution.visibleToParents) {
      return NextResponse.json(
        { error: 'Forbidden: resolution attachment is internal.' },
        { status: 403 }
      );
    }
  }

  if (session.role === 'PARENT') {
    if (!attachment.visibleToParents || attachment.meeting.status === 'DRAFT') {
      return NextResponse.json(
        { error: 'Forbidden: attachment is not published to parents.' },
        { status: 403 }
      );
    }
    if (attachment.scope === 'MINUTES' && attachment.minutes?.status !== 'PUBLISHED') {
      return NextResponse.json(
        { error: 'Forbidden: meeting minutes are not published to parents.' },
        { status: 403 }
      );
    }
    if (
      attachment.scope === 'RESOLUTION' &&
      attachment.resolution &&
      !attachment.resolution.visibleToParents
    ) {
      return NextResponse.json(
        { error: 'Forbidden: resolution attachment is not public.' },
        { status: 403 }
      );
    }
    if (attachment.scope === 'ACTION' && attachment.action && !attachment.action.visibleToParents) {
      return NextResponse.json(
        { error: 'Forbidden: action attachment is internal.' },
        { status: 403 }
      );
    }

    // Verify guardian is invited to this meeting OR has an active student in eligible audience scope
    const [directInvite, linkedStudents] = await Promise.all([
      prisma.ptaInvitation.findUnique({
        where: {
          meetingId_guardianId: {
            meetingId: attachment.meetingId,
            guardianId: session.userId,
          },
        },
        select: { id: true },
      }),
      prisma.studentGuardian.findMany({
        where: {
          guardianId: session.userId,
          student: { schoolId: session.schoolId, status: 'ACTIVE' },
        },
        select: {
          student: { select: { id: true, classArmId: true } },
        },
      }),
    ]);

    const classArmIds = new Set(linkedStudents.map((l) => l.student.classArmId));
    const audienceMatches =
      Boolean(directInvite) ||
      (attachment.meeting.audienceType === 'ALL_PARENTS' && linkedStudents.length > 0) ||
      (Boolean(attachment.meeting.targetClassArmId) &&
        classArmIds.has(attachment.meeting.targetClassArmId!));

    if (!audienceMatches) {
      return NextResponse.json(
        { error: 'Forbidden: you do not have access to this PTA meeting attachment.' },
        { status: 403 }
      );
    }
  }

  const data = await getMedicalMediaObject(attachment.storageKey);
  if (!data) {
    return NextResponse.json({ error: 'Stored PTA attachment could not be found.' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const asDownload =
    searchParams.get('download') === '1' ||
    attachment.mimeType === 'text/plain' ||
    attachment.mimeType === 'text/csv' ||
    (attachment.mimeType === 'application/pdf' && searchParams.get('inline') !== '1');
  const safeName = sanitizeFilename(attachment.originalName);

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      'Content-Type': attachment.mimeType || 'application/octet-stream',
      'Content-Length': String(data.length),
      'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
