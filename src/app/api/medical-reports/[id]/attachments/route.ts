import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { logServerError } from '@/lib/logger';
import {
  buildMedicalStorageKey,
  putMedicalMediaObject,
  sanitizeFilename,
  validateMedicalMediaFile,
} from '@/lib/media-storage';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN', 'MEDICAL_STAFF'], {
    moduleKey: 'MEDICAL',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_MEDICAL')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage medical attachments.' },
      { status: 403 }
    );
  }

  const { id: reportId } = await context.params;

  const report = await prisma.medicalReport.findUnique({
    where: { id: reportId },
    select: {
      id: true,
      schoolId: true,
      studentId: true,
      status: true,
      submittedById: true,
    },
  });

  if (!report || report.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Medical report not found' }, { status: 404 });
  }

  if (report.status === 'PUBLISHED') {
    return NextResponse.json(
      {
        error:
          'Published medical reports are locked. Unpublish the report before modifying attachments.',
      },
      { status: 409 }
    );
  }

  if (session.role !== 'ADMIN' && report.submittedById !== session.userId) {
    return NextResponse.json(
      { error: 'Forbidden: cannot upload media to another staff member’s report.' },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const rawFiles = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
    ].filter((f): f is File => typeof File !== 'undefined' && f instanceof File && f.size > 0);

    const captionRaw = formData.get('caption');
    const caption =
      typeof captionRaw === 'string' && captionRaw.trim()
        ? captionRaw.trim().slice(0, 200)
        : null;

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: 'At least one media file is required.' },
        { status: 400 }
      );
    }

    if (rawFiles.length > 6) {
      return NextResponse.json(
        { error: 'Maximum of 6 files per upload batch.' },
        { status: 400 }
      );
    }

    const createdAttachments = [];

    for (const file of rawFiles) {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const mimeType = file.type || 'application/octet-stream';

      const check = validateMedicalMediaFile(mimeType, buffer.length, buffer);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }

      const storageKey = buildMedicalStorageKey(
        report.schoolId,
        report.studentId,
        report.id,
        mimeType
      );
      await putMedicalMediaObject(storageKey, buffer, mimeType);

      const saved = await prisma.medicalReportAttachment.create({
        data: {
          reportId: report.id,
          uploadedById: session.userId,
          storageKey,
          originalName: sanitizeFilename(file.name),
          mimeType,
          sizeBytes: buffer.length,
          caption,
        },
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          caption: true,
          createdAt: true,
        },
      });

      createdAttachments.push({
        ...saved,
        url: `/api/medical-reports/media/${saved.id}`,
      });
    }

    return NextResponse.json({ attachments: createdAttachments }, { status: 201 });
  } catch (err) {
    logServerError('POST /api/medical-reports/[id]/attachments', err);
    return NextResponse.json(
      { error: 'Failed to upload medical attachment' },
      { status: 500 }
    );
  }
}
