import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import { recordAuthorityEvent } from '@/lib/authority-stamps';
import { STAMP_PLACEMENT_LABELS } from '@/lib/stamp-svg';

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  if (!session.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: Only School Super Admin can configure document workflows.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Category id is required.' }, { status: 400 });
    }

    const existing = await prisma.documentAuthorityCategory.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Document category not found.' }, { status: 404 });
    }

    const defaultStampId =
      typeof body.defaultStampId === 'string' && body.defaultStampId.trim()
        ? body.defaultStampId.trim()
        : null;

    if (defaultStampId) {
      const stamp = await prisma.authorityStamp.findFirst({
        where: { id: defaultStampId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!stamp) {
        return NextResponse.json({ error: 'Selected default stamp not found.' }, { status: 404 });
      }
    }

    const defaultPlacement =
      typeof body.defaultPlacement === 'string' &&
      body.defaultPlacement in STAMP_PLACEMENT_LABELS
        ? body.defaultPlacement
        : existing.defaultPlacement;

    const updated = await prisma.documentAuthorityCategory.update({
      where: { id: existing.id },
      data: {
        ...(typeof body.defaultDepartmentLabel === 'string' && body.defaultDepartmentLabel.trim()
          ? { defaultDepartmentLabel: body.defaultDepartmentLabel.trim().slice(0, 80) }
          : {}),
        ...(typeof body.requiresStamp === 'boolean' ? { requiresStamp: body.requiresStamp } : {}),
        ...(body.defaultStampId !== undefined ? { defaultStampId } : {}),
        defaultPlacement,
        ...(typeof body.requireReview === 'boolean' ? { requireReview: body.requireReview } : {}),
        ...(typeof body.requireApproval === 'boolean'
          ? { requireApproval: body.requireApproval }
          : {}),
        ...(typeof body.autoStampOnApprove === 'boolean'
          ? { autoStampOnApprove: body.autoStampOnApprove }
          : {}),
        ...(typeof body.allowGeneratorSelfApprove === 'boolean'
          ? { allowGeneratorSelfApprove: body.allowGeneratorSelfApprove }
          : {}),
        ...(typeof body.isConfidential === 'boolean'
          ? { isConfidential: body.isConfidential }
          : {}),
        ...(body.confidentialityLabel !== undefined
          ? {
              confidentialityLabel:
                typeof body.confidentialityLabel === 'string'
                  ? body.confidentialityLabel.trim().slice(0, 100) || null
                  : null,
            }
          : {}),
        ...(typeof body.showVerificationQr === 'boolean'
          ? { showVerificationQr: body.showVerificationQr }
          : {}),
        ...(typeof body.publicVerifiable === 'boolean'
          ? { publicVerifiable: body.publicVerifiable }
          : {}),
        ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
      },
      include: {
        defaultStamp: { select: { id: true, code: true, name: true, status: true } },
      },
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      stampId: updated.defaultStampId,
      eventType: 'CATEGORY_WORKFLOW_UPDATED',
      categoryCode: updated.code,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: `Updated workflow rules for ${updated.name}`,
      metadata: {
        requiresStamp: updated.requiresStamp,
        requireReview: updated.requireReview,
        requireApproval: updated.requireApproval,
        allowGeneratorSelfApprove: updated.allowGeneratorSelfApprove,
        defaultPlacement: updated.defaultPlacement,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, category: updated });
  } catch (err) {
    logServerError('[PUT /api/authority-stamps/categories]', err);
    return NextResponse.json({ error: 'Failed to update category workflow.' }, { status: 500 });
  }
}
