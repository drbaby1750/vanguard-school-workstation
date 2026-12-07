import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp } from '@/lib/audit';
import { putMedicalMediaObject } from '@/lib/media-storage';
import { logServerError } from '@/lib/logger';
import {
  recordAuthorityEvent,
  validateAuthorityImageBuffer,
} from '@/lib/authority-stamps';

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))
  );
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  if (!session.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: Only School Super Admin can assign authorised signatories.' },
      { status: 403 }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    let staffId = '';
    let designationTitle = '';
    let departmentLabel = '';
    let canReview = true;
    let canApprove = false;
    let canStamp = false;
    let allowedCategoryCodes: string[] = [];
    let allowedStampIds: string[] = [];
    let sigBuf: Buffer | null = null;
    let sigMime = '';

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData();
      staffId = String(fd.get('staffId') ?? '').trim();
      designationTitle = String(fd.get('designationTitle') ?? '').trim().slice(0, 100);
      departmentLabel = String(fd.get('departmentLabel') ?? '').trim().slice(0, 100);
      canReview = String(fd.get('canReview') ?? 'true') === 'true';
      canApprove = String(fd.get('canApprove') ?? 'false') === 'true';
      canStamp = String(fd.get('canStamp') ?? 'false') === 'true';
      try {
        allowedCategoryCodes = sanitizeStringArray(
          JSON.parse(String(fd.get('allowedCategoryCodes') ?? '[]'))
        );
      } catch {
        allowedCategoryCodes = [];
      }
      try {
        allowedStampIds = sanitizeStringArray(
          JSON.parse(String(fd.get('allowedStampIds') ?? '[]'))
        );
      } catch {
        allowedStampIds = [];
      }
      const sigFile = fd.get('signature');
      if (sigFile instanceof File && sigFile.size > 0) {
        const buf = Buffer.from(await sigFile.arrayBuffer());
        const check = validateAuthorityImageBuffer(sigFile.type, sigFile.size, buf);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        sigBuf = buf;
        sigMime = sigFile.type;
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid signatory payload.' }, { status: 400 });
      }
      staffId = typeof body.staffId === 'string' ? body.staffId.trim() : '';
      designationTitle =
        typeof body.designationTitle === 'string'
          ? body.designationTitle.trim().slice(0, 100)
          : '';
      departmentLabel =
        typeof body.departmentLabel === 'string'
          ? body.departmentLabel.trim().slice(0, 100)
          : '';
      canReview = body.canReview !== false;
      canApprove = Boolean(body.canApprove);
      canStamp = Boolean(body.canStamp);
      allowedCategoryCodes = sanitizeStringArray(body.allowedCategoryCodes);
      allowedStampIds = sanitizeStringArray(body.allowedStampIds);
    }

    if (!staffId || !designationTitle) {
      return NextResponse.json(
        { error: 'Staff member and official designation title are required.' },
        { status: 400 }
      );
    }

    const staff = await prisma.staff.findFirst({
      where: { id: staffId, schoolId: session.schoolId, active: true },
      select: { id: true, name: true, role: true },
    });
    if (!staff) {
      return NextResponse.json(
        { error: 'Target active staff account not found in this school.' },
        { status: 404 }
      );
    }

    let signatureStorageKey: string | undefined;
    let signatureMimeType: string | undefined;
    if (sigBuf) {
      const ext = EXT_BY_MIME[sigMime] || 'png';
      signatureStorageKey = `authority-signatures/${session.schoolId}/${staff.id}-${crypto.randomUUID()}.${ext}`;
      await putMedicalMediaObject(signatureStorageKey, sigBuf, sigMime);
      signatureMimeType = sigMime;
    }

    const signatory = await prisma.authoritySignatory.upsert({
      where: { schoolId_staffId: { schoolId: session.schoolId, staffId: staff.id } },
      create: {
        schoolId: session.schoolId,
        staffId: staff.id,
        designationTitle,
        departmentLabel: departmentLabel || null,
        ...(signatureStorageKey
          ? { signatureStorageKey, signatureMimeType }
          : {}),
        canReview,
        canApprove,
        canStamp,
        allowedCategoryCodesJson: JSON.stringify(allowedCategoryCodes),
        allowedStampIdsJson: JSON.stringify(allowedStampIds),
        status: 'ACTIVE',
        assignedById: session.userId,
      },
      update: {
        designationTitle,
        departmentLabel: departmentLabel || null,
        ...(signatureStorageKey
          ? { signatureStorageKey, signatureMimeType }
          : {}),
        canReview,
        canApprove,
        canStamp,
        allowedCategoryCodesJson: JSON.stringify(allowedCategoryCodes),
        allowedStampIdsJson: JSON.stringify(allowedStampIds),
        status: 'ACTIVE',
        revokedById: null,
        revokedAt: null,
        revokeReason: null,
      },
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      signatoryId: signatory.id,
      eventType: 'SIGNATORY_ASSIGNED',
      categoryCode: 'SIGNATORY_MATRIX',
      newStatus: 'ACTIVE',
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: `Configured signatory privileges for ${staff.name} (${designationTitle})`,
      metadata: {
        targetStaffId: staff.id,
        targetStaffName: staff.name,
        canReview,
        canApprove,
        canStamp,
        allowedCategoryCodes,
        allowedStampIds,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, signatory });
  } catch (err) {
    logServerError('[POST /api/authority-stamps/signatories]', err);
    return NextResponse.json({ error: 'Failed to save signatory.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  if (!session.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: Only School Super Admin can suspend or revoke signatories.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const signatoryId = typeof body?.signatoryId === 'string' ? body.signatoryId.trim() : '';
    const action =
      typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
    const reason =
      typeof body?.reason === 'string' ? body.reason.trim().slice(0, 240) : '';

    if (!signatoryId || !['SUSPEND', 'REVOKE', 'REACTIVATE'].includes(action)) {
      return NextResponse.json(
        { error: 'Select a valid signatory and status action.' },
        { status: 400 }
      );
    }

    const existing = await prisma.authoritySignatory.findFirst({
      where: { id: signatoryId, schoolId: session.schoolId },
      include: { staff: { select: { name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Signatory record not found.' }, { status: 404 });
    }

    const nextStatus =
      action === 'SUSPEND' ? 'SUSPENDED' : action === 'REVOKE' ? 'REVOKED' : 'ACTIVE';

    const now = new Date();
    const updated = await prisma.authoritySignatory.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(action === 'REVOKE' || action === 'SUSPEND'
          ? {
              revokedById: session.userId,
              revokedAt: now,
              revokeReason: reason || `${nextStatus} by School Super Admin`,
            }
          : {
              revokedById: null,
              revokedAt: null,
              revokeReason: null,
            }),
      },
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      signatoryId: existing.id,
      eventType: `SIGNATORY_${nextStatus}`,
      categoryCode: 'SIGNATORY_MATRIX',
      previousStatus: existing.status,
      newStatus: nextStatus,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: reason || `${action} signatory privileges for ${existing.staff.name}`,
      metadata: { targetStaffId: existing.staffId, targetStaffName: existing.staff.name },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, signatory: updated });
  } catch (err) {
    logServerError('[PATCH /api/authority-stamps/signatories]', err);
    return NextResponse.json({ error: 'Failed to update signatory status.' }, { status: 500 });
  }
}
