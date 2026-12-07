import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentMedicalStudentIds } from '@/lib/parent-scope';
import {
  buildMedicalHistorySummary,
  MEDICAL_POLARITIES,
  serializeMedicalReportForParent,
} from '@/lib/medical-access';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], { moduleKey: 'MEDICAL' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');
  const termId = searchParams.get('termId') || undefined;
  const sessionId = searchParams.get('sessionId') || undefined;
  const polarityParam = searchParams.get('polarity') || undefined;
  const category = searchParams.get('category') || undefined;

  const scope = await resolveParentMedicalStudentIds(
    session,
    requestedStudentId
  );
  if (scope.error) return scope.error;
  const targetIds = scope.targetIds;

  if (targetIds.length === 0) {
    return NextResponse.json({
      reports: [],
      summary: buildMedicalHistorySummary([]),
      sessions: [],
    });
  }

  // Strictly published reports; explicitly select parent-safe fields only (no internalNotes)
  const [allPublishedForWard, sessions] = await Promise.all([
    prisma.medicalReport.findMany({
      where: {
        studentId: { in: targetIds },
        status: 'PUBLISHED',
        publishedAt: { not: null },
      },
      select: {
        id: true,
        studentId: true,
        sessionId: true,
        termId: true,
        occurredAt: true,
        polarity: true,
        occurrenceType: true,
        title: true,
        description: true,
        symptoms: true,
        actionTaken: true,
        medicationAdministered: true,
        outcome: true,
        reporterName: true,
        reporterDesignation: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        approvedBy: { select: { name: true } },
        attachments: {
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            caption: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        remarks: {
          select: {
            id: true,
            authorName: true,
            authorRole: true,
            body: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: { terms: { orderBy: { startDate: 'asc' } } },
      orderBy: { label: 'desc' },
    }),
  ]);

  const summary = buildMedicalHistorySummary(allPublishedForWard);

  const filtered = allPublishedForWard.filter((r) => {
    if (sessionId && r.sessionId !== sessionId) return false;
    if (termId && r.termId !== termId) return false;
    if (
      polarityParam &&
      MEDICAL_POLARITIES.has(polarityParam) &&
      r.polarity !== polarityParam
    ) {
      return false;
    }
    if (category && r.occurrenceType !== category) return false;
    return true;
  });

  return NextResponse.json({
    reports: filtered.map(serializeMedicalReportForParent),
    summary,
    sessions,
  });
}
