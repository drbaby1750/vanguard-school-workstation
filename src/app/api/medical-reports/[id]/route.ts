import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { deleteMedicalMediaObject } from '@/lib/media-storage';
import { MEDICAL_POLARITIES } from '@/lib/medical-access';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;

  try {
    const existing = await prisma.medicalReport.findUnique({
      where: { id },
      select: {
        id: true,
        schoolId: true,
        title: true,
        status: true,
        submittedById: true,
      },
    });

    if (!existing || existing.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Medical report not found' }, { status: 404 });
    }

    const body = await request.json();
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';

    if (action === 'APPROVE_PUBLISH' || action === 'URGENT_PUBLISH') {
      if (session.role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Forbidden: only an Administrator may approve and publish medical reports.' },
          { status: 403 }
        );
      }

      const now = new Date();
      const updated = await prisma.medicalReport.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          approvedById: session.userId,
          approvedAt: now,
          publishedAt: now,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'MEDICAL_REPORT_PUBLISH',
        targetType: 'MedicalReport',
        targetId: updated.id,
        summary: `Published medical report "${existing.title}"`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ report: updated });
    }

    if (action === 'SUBMIT_FOR_APPROVAL') {
      if (existing.status === 'PUBLISHED') {
        return NextResponse.json(
          { error: 'Published medical reports cannot be downgraded by non-unpublish actions.' },
          { status: 409 }
        );
      }
      if (session.role !== 'ADMIN' && existing.submittedById !== session.userId) {
        return NextResponse.json(
          { error: 'Forbidden: cannot submit another staff member’s draft report.' },
          { status: 403 }
        );
      }
      const updated = await prisma.medicalReport.update({
        where: { id },
        data: {
          status: 'PENDING_APPROVAL',
          publishedAt: null,
        },
      });
      return NextResponse.json({ report: updated });
    }

    if (action === 'UNPUBLISH') {
      if (session.role !== 'ADMIN') {
        return NextResponse.json(
          { error: 'Only an Administrator can unpublish a medical report.' },
          { status: 403 }
        );
      }
      const updated = await prisma.medicalReport.update({
        where: { id },
        data: {
          status: 'PENDING_APPROVAL',
          publishedAt: null,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'MEDICAL_REPORT_UNPUBLISH',
        targetType: 'MedicalReport',
        targetId: updated.id,
        summary: `Unpublished medical report "${existing.title}"`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ report: updated });
    }

    if (existing.status === 'PUBLISHED') {
      return NextResponse.json(
        {
          error:
            'Published medical reports are locked to preserve clinical audit integrity. An Administrator must unpublish the report before making edits.',
        },
        { status: 409 }
      );
    }

    if (session.role !== 'ADMIN' && existing.submittedById !== session.userId) {
      return NextResponse.json(
        { error: 'Forbidden: cannot edit another staff member’s medical report.' },
        { status: 403 }
      );
    }

    // Standard field update
    const occurredAt = body?.occurredAt ? new Date(body.occurredAt) : undefined;
    if (occurredAt && Number.isNaN(occurredAt.getTime())) {
      return NextResponse.json({ error: 'Invalid occurredAt timestamp' }, { status: 400 });
    }

    const polarity =
      typeof body?.polarity === 'string' &&
      MEDICAL_POLARITIES.has(body.polarity.trim().toUpperCase())
        ? body.polarity.trim().toUpperCase()
        : undefined;

    const updated = await prisma.medicalReport.update({
      where: { id },
      data: {
        ...(occurredAt ? { occurredAt } : {}),
        ...(polarity ? { polarity } : {}),
        ...(typeof body?.occurrenceType === 'string' && body.occurrenceType.trim()
          ? { occurrenceType: body.occurrenceType.trim() }
          : {}),
        ...(typeof body?.title === 'string' && body.title.trim()
          ? { title: body.title.trim() }
          : {}),
        ...(typeof body?.description === 'string' && body.description.trim()
          ? { description: body.description.trim() }
          : {}),
        ...(body?.symptoms !== undefined
          ? {
              symptoms:
                typeof body.symptoms === 'string' && body.symptoms.trim()
                  ? body.symptoms.trim()
                  : null,
            }
          : {}),
        ...(typeof body?.actionTaken === 'string' && body.actionTaken.trim()
          ? { actionTaken: body.actionTaken.trim() }
          : {}),
        ...(body?.medicationAdministered !== undefined
          ? {
              medicationAdministered:
                typeof body.medicationAdministered === 'string' &&
                body.medicationAdministered.trim()
                  ? body.medicationAdministered.trim()
                  : null,
            }
          : {}),
        ...(typeof body?.outcome === 'string' && body.outcome.trim()
          ? { outcome: body.outcome.trim() }
          : {}),
        ...(typeof body?.reporterDesignation === 'string' &&
        body.reporterDesignation.trim()
          ? { reporterDesignation: body.reporterDesignation.trim() }
          : {}),
        ...(body?.internalNotes !== undefined
          ? {
              internalNotes:
                typeof body.internalNotes === 'string' && body.internalNotes.trim()
                  ? body.internalNotes.trim()
                  : null,
            }
          : {}),
      },
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error('Update medical report error:', err);
    return NextResponse.json(
      { error: 'Failed to update medical report' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  const existing = await prisma.medicalReport.findUnique({
    where: { id },
    include: {
      attachments: { select: { storageKey: true } },
    },
  });

  if (!existing || existing.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'Medical report not found' }, { status: 404 });
  }

  if (
    session.role !== 'ADMIN' &&
    (existing.submittedById !== session.userId || existing.status === 'PUBLISHED')
  ) {
    return NextResponse.json(
      { error: 'Forbidden: only Administrators may delete published medical reports.' },
      { status: 403 }
    );
  }

  for (const att of existing.attachments) {
    await deleteMedicalMediaObject(att.storageKey);
  }

  await prisma.medicalReport.delete({ where: { id } });
  await recordAuditLog({
    schoolId: session.schoolId,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
    action: 'MEDICAL_REPORT_DELETE',
    targetType: 'MedicalReport',
    targetId: existing.id,
    summary: `Deleted medical report "${existing.title}"`,
    ipAddress: getRequestIp(request),
  });
  return NextResponse.json({ deleted: true });
}
