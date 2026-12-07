import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { logServerError } from '@/lib/logger';
import {
  MEDICAL_POLARITIES,
  MEDICAL_STATUSES,
} from '@/lib/medical-access';

async function resolveTermAndSessionForDate(
  schoolId: string,
  occurredAt: Date
): Promise<{ sessionId: string | null; termId: string | null }> {
  const terms = await prisma.term.findMany({
    where: { session: { schoolId } },
    select: {
      id: true,
      sessionId: true,
      startDate: true,
      endDate: true,
    },
    orderBy: { startDate: 'asc' },
  });

  if (terms.length === 0) {
    const latestSession = await prisma.academicSession.findFirst({
      where: { schoolId },
      select: { id: true },
      orderBy: { label: 'desc' },
    });
    return { sessionId: latestSession?.id ?? null, termId: null };
  }

  const ts = occurredAt.getTime();
  const matched = terms.find(
    (t) => ts >= t.startDate.getTime() && ts <= t.endDate.getTime()
  );
  if (matched) {
    return { sessionId: matched.sessionId, termId: matched.id };
  }

  const latest = terms[terms.length - 1];
  return { sessionId: latest.sessionId, termId: latest.id };
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'MEDICAL_STAFF']);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('studentId') || undefined;
  const statusParam = searchParams.get('status') || undefined;
  const polarityParam = searchParams.get('polarity') || undefined;
  const termId = searchParams.get('termId') || undefined;

  const [reports, students, sessions] = await Promise.all([
    prisma.medicalReport.findMany({
      where: {
        schoolId: session.schoolId,
        ...(studentId ? { studentId } : {}),
        ...(statusParam && MEDICAL_STATUSES.has(statusParam)
          ? { status: statusParam }
          : {}),
        ...(polarityParam && MEDICAL_POLARITIES.has(polarityParam)
          ? { polarity: polarityParam }
          : {}),
        ...(termId ? { termId } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        submittedBy: { select: { id: true, name: true, role: true } },
        approvedBy: { select: { id: true, name: true } },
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
      take: 150,
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        isBoarder: true,
        medicalNotes: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.academicSession.findMany({
      where: { schoolId: session.schoolId },
      include: {
        terms: { orderBy: { startDate: 'asc' } },
      },
      orderBy: { label: 'desc' },
    }),
  ]);

  const formattedReports = reports.map((r) => ({
    ...r,
    attachments: r.attachments.map((att) => ({
      ...att,
      url: `/api/medical-reports/media/${att.id}`,
    })),
  }));

  return NextResponse.json({
    reports: formattedReports,
    students,
    sessions,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'MEDICAL_STAFF'], {
    moduleKey: 'MEDICAL',
  });
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_MEDICAL')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage medical reports.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId.trim() : '';
    const occurredAt = body?.occurredAt ? new Date(body.occurredAt) : new Date();
    const polarity =
      typeof body?.polarity === 'string' &&
      MEDICAL_POLARITIES.has(body.polarity.trim().toUpperCase())
        ? body.polarity.trim().toUpperCase()
        : 'NEGATIVE';
    const occurrenceType =
      typeof body?.occurrenceType === 'string' ? body.occurrenceType.trim() : '';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    const symptoms =
      typeof body?.symptoms === 'string' && body.symptoms.trim()
        ? body.symptoms.trim()
        : null;
    const actionTaken =
      typeof body?.actionTaken === 'string' ? body.actionTaken.trim() : '';
    const medicationAdministered =
      typeof body?.medicationAdministered === 'string' &&
      body.medicationAdministered.trim()
        ? body.medicationAdministered.trim()
        : null;
    const outcome = typeof body?.outcome === 'string' ? body.outcome.trim() : '';
    const reporterDesignation =
      typeof body?.reporterDesignation === 'string' &&
      body.reporterDesignation.trim()
        ? body.reporterDesignation.trim()
        : session.role === 'MEDICAL_STAFF'
        ? 'School Nurse'
        : 'School Administrator';
    const internalNotes =
      typeof body?.internalNotes === 'string' && body.internalNotes.trim()
        ? body.internalNotes.trim()
        : null;

    const saveAsDraft = Boolean(body?.saveAsDraft);
    const wantsImmediatePublish = !saveAsDraft && Boolean(body?.publishImmediately);
    if (wantsImmediatePublish && session.role !== 'ADMIN') {
      return NextResponse.json(
        {
          error:
            'Forbidden: only a School Administrator may approve and publish medical reports to parents.',
        },
        { status: 403 }
      );
    }
    const publishImmediately = session.role === 'ADMIN' && wantsImmediatePublish;

    if (
      !studentId ||
      !occurrenceType ||
      !title ||
      !description ||
      !actionTaken ||
      !outcome ||
      Number.isNaN(occurredAt.getTime())
    ) {
      return NextResponse.json(
        {
          error:
            'studentId, valid occurredAt, occurrenceType, title, description, actionTaken, and outcome are required.',
        },
        { status: 400 }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, schoolId: true },
    });
    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    let resolvedSessionId: string | null =
      typeof body?.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim()
        : null;
    let resolvedTermId: string | null =
      typeof body?.termId === 'string' && body.termId.trim()
        ? body.termId.trim()
        : null;

    if (resolvedTermId) {
      const term = await prisma.term.findUnique({
        where: { id: resolvedTermId },
        include: { session: { select: { id: true, schoolId: true } } },
      });
      if (!term || term.session.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Please select a valid academic term.' }, { status: 400 });
      }
      resolvedSessionId = term.session.id;
    } else if (!resolvedSessionId) {
      const matched = await resolveTermAndSessionForDate(
        session.schoolId,
        occurredAt
      );
      resolvedSessionId = matched.sessionId;
      resolvedTermId = matched.termId;
    } else {
      const acadSession = await prisma.academicSession.findUnique({
        where: { id: resolvedSessionId },
        select: { schoolId: true },
      });
      if (!acadSession || acadSession.schoolId !== session.schoolId) {
        return NextResponse.json({ error: 'Please select a valid academic session.' }, { status: 400 });
      }
    }

    const now = new Date();
    const status = saveAsDraft
      ? 'DRAFT'
      : publishImmediately
      ? 'PUBLISHED'
      : 'PENDING_APPROVAL';

    const created = await prisma.medicalReport.create({
      data: {
        schoolId: session.schoolId,
        studentId: student.id,
        sessionId: resolvedSessionId,
        termId: resolvedTermId,
        occurredAt,
        polarity,
        occurrenceType,
        title,
        description,
        symptoms,
        actionTaken,
        medicationAdministered,
        outcome,
        reporterName: session.name,
        reporterDesignation,
        internalNotes,
        status,
        submittedById: session.userId,
        ...(publishImmediately
          ? {
              approvedById: session.userId,
              approvedAt: now,
              publishedAt: now,
            }
          : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        submittedBy: { select: { id: true, name: true, role: true } },
        approvedBy: { select: { id: true, name: true } },
        attachments: true,
        remarks: true,
      },
    });

    return NextResponse.json({ report: created }, { status: 201 });
  } catch (err) {
    logServerError('POST /api/medical-reports', err);
    return NextResponse.json(
      { error: 'Failed to create medical report' },
      { status: 500 }
    );
  }
}
