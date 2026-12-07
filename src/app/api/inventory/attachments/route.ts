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
  buildInventoryAttachmentKey,
  getInventoryPermissionFlags,
  validateInventoryAttachmentFile,
} from '@/lib/inventory';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'BOARDING_STAFF'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const isBoardingStaff = session.role === 'BOARDING_STAFF' && !session.isSuperAdmin;
  const perms = getInventoryPermissionFlags(session);

  try {
    const formData = await request.formData();
    const scopeRaw = formData.get('scope');
    const damageReportIdRaw = formData.get('damageReportId');
    const inspectionIdRaw = formData.get('inspectionId');
    const captionRaw = formData.get('caption');

    const scope = typeof scopeRaw === 'string' ? scopeRaw.trim().toUpperCase() : '';
    const damageReportId =
      typeof damageReportIdRaw === 'string' && damageReportIdRaw.trim()
        ? damageReportIdRaw.trim()
        : null;
    const inspectionId =
      typeof inspectionIdRaw === 'string' && inspectionIdRaw.trim()
        ? inspectionIdRaw.trim()
        : null;
    const caption =
      typeof captionRaw === 'string' && captionRaw.trim()
        ? captionRaw.trim().slice(0, 200)
        : null;

    if (scope !== 'DAMAGED_MISSING' && scope !== 'LOCKER_INSPECTION') {
      return NextResponse.json(
        { error: 'Please select a valid attachment scope.' },
        { status: 400 }
      );
    }

    if (scope === 'DAMAGED_MISSING') {
      if (isBoardingStaff || (!perms.canRecordDamage && !perms.canRecordMissing)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!damageReportId) {
        return NextResponse.json({ error: 'Damage or missing report reference is required.' }, { status: 400 });
      }
      const rep = await prisma.damagedMissingReport.findFirst({
        where: { id: damageReportId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!rep) {
        return NextResponse.json({ error: 'Damage or missing report not found.' }, { status: 404 });
      }
    } else {
      if (!isBoardingStaff && !perms.canConductInspections) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!inspectionId) {
        return NextResponse.json({ error: 'Inspection record reference is required.' }, { status: 400 });
      }
      const ins = await prisma.lockerInspection.findFirst({
        where: { id: inspectionId, schoolId: session.schoolId },
        include: { locker: { select: { hostelHouseId: true } } },
      });
      if (!ins) {
        return NextResponse.json({ error: 'Locker inspection record not found.' }, { status: 404 });
      }
      if (isBoardingStaff && ins.locker.hostelHouseId !== session.hostelHouseId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const rawFiles = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
    ].filter((f): f is File => typeof File !== 'undefined' && f instanceof File && f.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json({ error: 'At least one file is required.' }, { status: 400 });
    }

    const attachments = [];
    for (const file of rawFiles.slice(0, 4)) {
      const buf = Buffer.from(await file.arrayBuffer());
      const mimeType = file.type || 'application/octet-stream';
      const check = validateInventoryAttachmentFile(mimeType, buf.length, buf);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }

      const storageKey = buildInventoryAttachmentKey(session.schoolId, scope, mimeType);
      await putMedicalMediaObject(storageKey, buf, mimeType);

      const created = await prisma.inventoryMediaAttachment.create({
        data: {
          schoolId: session.schoolId,
          scope,
          damageReportId,
          inspectionId,
          originalName: sanitizeFilename(file.name),
          mimeType,
          sizeBytes: buf.length,
          storageKey,
          caption,
          uploadedById: session.userId,
          uploadedByName: session.name,
        },
      });
      attachments.push({
        ...created,
        url: `/api/inventory/attachments/${created.id}`,
        createdAt: created.createdAt.toISOString(),
      });
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_ATTACHMENT_UPLOADED',
      targetType: scope === 'DAMAGED_MISSING' ? 'DamagedMissingReport' : 'LockerInspection',
      targetId: damageReportId || inspectionId || undefined,
      summary: `Uploaded ${attachments.length} ${scope} file(s)`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ attachments }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/inventory/attachments]', err);
    return NextResponse.json({ error: 'Failed to upload file.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);
  if (!perms.canRecordDamage && !perms.canRecordMissing && !perms.canConductInspections) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() || '';
  if (!id) {
    return NextResponse.json({ error: 'Attachment id is required.' }, { status: 400 });
  }

  const attachment = await prisma.inventoryMediaAttachment.findFirst({
    where: { id, schoolId: session.schoolId },
  });
  if (!attachment) {
    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 });
  }

  await prisma.inventoryMediaAttachment.delete({ where: { id: attachment.id } });
  await deleteMedicalMediaObject(attachment.storageKey).catch(() => {});

  return NextResponse.json({ ok: true, id: attachment.id });
}
