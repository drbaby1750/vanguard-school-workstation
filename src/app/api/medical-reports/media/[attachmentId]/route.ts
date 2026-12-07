import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRestrictedSponsorStudentIdSet } from '@/lib/parent-scope';
import {
  deleteMedicalMediaObject,
  getMedicalMediaObject,
  sanitizeFilename,
} from '@/lib/media-storage';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const { session, error } = await requireApiAuth([
    'ADMIN',
    'MEDICAL_STAFF',
    'PARENT',
  ]);
  if (error) return error;

  const { attachmentId } = await context.params;

  const attachment = await prisma.medicalReportAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      report: {
        select: {
          id: true,
          schoolId: true,
          studentId: true,
          status: true,
          publishedAt: true,
        },
      },
    },
  });

  if (!attachment || attachment.report.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
  }

  if (session.role === 'PARENT') {
    if (
      attachment.report.status !== 'PUBLISHED' ||
      !attachment.report.publishedAt
    ) {
      return NextResponse.json(
        { error: 'This medical report has not been published yet.' },
        { status: 403 }
      );
    }

    const link = await prisma.studentGuardian.findUnique({
      where: {
        studentId_guardianId: {
          studentId: attachment.report.studentId,
          guardianId: session.userId,
        },
      },
      select: { id: true },
    });

    if (!link) {
      return NextResponse.json(
        { error: "You do not have permission to view this student's medical attachments." },
        { status: 403 }
      );
    }

    const restricted = await getRestrictedSponsorStudentIdSet(session.userId, [
      attachment.report.studentId,
    ]);
    if (restricted.has(attachment.report.studentId)) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Sponsor accounts cannot view or download confidential clinic attachments.',
        },
        { status: 403 }
      );
    }
  }

  const data = await getMedicalMediaObject(attachment.storageKey);
  if (!data) {
    return NextResponse.json(
      { error: 'Stored media file could not be found' },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const asDownload = searchParams.get('download') === '1';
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

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'MEDICAL_STAFF'], {
    moduleKey: 'MEDICAL',
  });
  if (error) return error;

  const { attachmentId } = await context.params;
  const attachment = await prisma.medicalReportAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      report: { select: { schoolId: true, status: true, submittedById: true } },
    },
  });

  if (!attachment || attachment.report.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
  }

  if (attachment.report.status === 'PUBLISHED') {
    return NextResponse.json(
      {
        error:
          'Published medical report attachments are locked. An Administrator must unpublish the report before deleting media.',
      },
      { status: 409 }
    );
  }

  if (
    session.role !== 'ADMIN' &&
    attachment.report.submittedById !== session.userId
  ) {
    return NextResponse.json(
      { error: 'Forbidden: only Administrators or the submitting nurse may remove media from this draft.' },
      { status: 403 }
    );
  }

  await deleteMedicalMediaObject(attachment.storageKey);
  await prisma.medicalReportAttachment.delete({ where: { id: attachmentId } });

  return NextResponse.json({ deleted: true });
}
