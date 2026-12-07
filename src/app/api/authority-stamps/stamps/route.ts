import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp } from '@/lib/audit';
import { putMedicalMediaObject } from '@/lib/media-storage';
import { logServerError } from '@/lib/logger';
import {
  getConfiguredOfficialSchoolName,
  recordAuthorityEvent,
  validateAuthorityImageBuffer,
} from '@/lib/authority-stamps';
import { buildAuthorityStampSvg, parseStampDesignConfig } from '@/lib/stamp-svg';

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

const VALID_MARK_TYPES = new Set([
  'SEAL',
  'APPROVAL_STAMP',
  'EXAM_STAMP',
  'ADMIN_STAMP',
  'ACADEMIC_STAMP',
  'CUSTOM',
]);

function normalizeStampCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  if (!session.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: Only School Super Admin can create authority stamps.' },
      { status: 403 }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);

    let name = '';
    let code = '';
    let markType = 'CUSTOM';
    let sourceMode: 'DESIGNED' | 'UPLOADED' = 'DESIGNED';
    let description: string | null = null;
    let activateImmediately = false;
    let confirmActivation = false;
    let changeReason = '';
    let designRaw: unknown = null;
    let stampImageBuf: Buffer | null = null;
    let stampImageMime = '';
    let emblemBuf: Buffer | null = null;
    let emblemMime = '';

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData();
      name = String(fd.get('name') ?? '').trim().slice(0, 100);
      code = normalizeStampCode(String(fd.get('code') ?? '') || name);
      const rawType = String(fd.get('markType') ?? 'CUSTOM').trim().toUpperCase();
      if (VALID_MARK_TYPES.has(rawType)) markType = rawType;
      sourceMode =
        String(fd.get('sourceMode') ?? 'DESIGNED').trim().toUpperCase() === 'UPLOADED'
          ? 'UPLOADED'
          : 'DESIGNED';
      description = String(fd.get('description') ?? '').trim().slice(0, 400) || null;
      activateImmediately = String(fd.get('activateImmediately') ?? '') === 'true';
      confirmActivation = String(fd.get('confirmActivation') ?? '') === 'true';
      changeReason = String(fd.get('changeReason') ?? '').trim().slice(0, 240);

      const rawDesignStr = fd.get('designConfig');
      if (typeof rawDesignStr === 'string' && rawDesignStr.trim()) {
        try {
          designRaw = JSON.parse(rawDesignStr);
        } catch {
          designRaw = null;
        }
      }

      const file = fd.get('file');
      if (file instanceof File && file.size > 0) {
        const bytes = Buffer.from(await file.arrayBuffer());
        const check = validateAuthorityImageBuffer(file.type, file.size, bytes);
        if (!check.valid) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }
        stampImageBuf = bytes;
        stampImageMime = file.type;
      }

      const emblemFile = fd.get('centerEmblem');
      if (emblemFile instanceof File && emblemFile.size > 0) {
        const bytes = Buffer.from(await emblemFile.arrayBuffer());
        const check = validateAuthorityImageBuffer(emblemFile.type, emblemFile.size, bytes);
        if (!check.valid) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }
        emblemBuf = bytes;
        emblemMime = emblemFile.type;
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid stamp request payload.' }, { status: 400 });
      }
      name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      code = normalizeStampCode(
        typeof body.code === 'string' && body.code.trim() ? body.code : name
      );
      const rawType =
        typeof body.markType === 'string' ? body.markType.trim().toUpperCase() : 'CUSTOM';
      if (VALID_MARK_TYPES.has(rawType)) markType = rawType;
      sourceMode = body.sourceMode === 'UPLOADED' ? 'UPLOADED' : 'DESIGNED';
      description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 400) || null : null;
      activateImmediately = Boolean(body.activateImmediately);
      confirmActivation = Boolean(body.confirmActivation);
      changeReason =
        typeof body.changeReason === 'string' ? body.changeReason.trim().slice(0, 240) : '';
      designRaw = body.designConfig ?? null;
    }

    if (!name || !code) {
      return NextResponse.json(
        { error: 'Stamp name and unique code are required.' },
        { status: 400 }
      );
    }
    if (sourceMode === 'UPLOADED' && !stampImageBuf) {
      return NextResponse.json(
        { error: 'Please upload a transparent PNG, WebP, or JPEG stamp image.' },
        { status: 400 }
      );
    }
    if (activateImmediately && !confirmActivation) {
      return NextResponse.json(
        { error: 'Super Admin confirmation is required to activate a new stamp.' },
        { status: 400 }
      );
    }

    const existingCode = await prisma.authorityStamp.findUnique({
      where: { schoolId_code: { schoolId: session.schoolId, code } },
      select: { id: true },
    });
    if (existingCode) {
      return NextResponse.json(
        { error: `An authority stamp with code "${code}" already exists.` },
        { status: 409 }
      );
    }

    const parsedDesign = parseStampDesignConfig(
      (designRaw as Record<string, unknown> | null) ?? {},
      schoolInfo.officialSchoolName
    );
    const officialNameSnapshot =
      parsedDesign.officialSchoolName || schoolInfo.officialSchoolName;

    let imageStorageKey: string | null = null;
    if (stampImageBuf) {
      const ext = EXT_BY_MIME[stampImageMime] || 'png';
      imageStorageKey = `authority-stamps/${session.schoolId}/${code}-${crypto.randomUUID()}.${ext}`;
      await putMedicalMediaObject(imageStorageKey, stampImageBuf, stampImageMime);
    }

    let centerEmblemStorageKey: string | null = null;
    if (emblemBuf) {
      const ext = EXT_BY_MIME[emblemMime] || 'png';
      centerEmblemStorageKey = `authority-stamps/${session.schoolId}/emblem-${crypto.randomUUID()}.${ext}`;
      await putMedicalMediaObject(centerEmblemStorageKey, emblemBuf, emblemMime);
    }

    const emblemDataUrl =
      emblemBuf && emblemMime
        ? `data:${emblemMime};base64,${emblemBuf.toString('base64')}`
        : null;

    const renderedSvg =
      sourceMode === 'DESIGNED'
        ? buildAuthorityStampSvg(parsedDesign, {
            emblemDataUrl,
            idPrefix: `st_${code.toLowerCase()}_v1`,
          })
        : null;

    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const stamp = await tx.authorityStamp.create({
        data: {
          schoolId: session.schoolId,
          code,
          name,
          markType,
          sourceMode,
          description,
          status: activateImmediately ? 'ACTIVE' : 'DRAFT',
          createdById: session.userId,
          updatedById: session.userId,
        },
      });

      const ver = await tx.authorityStampVersion.create({
        data: {
          stampId: stamp.id,
          versionNumber: 1,
          status: activateImmediately ? 'ACTIVE' : 'DRAFT',
          sourceMode,
          officialSchoolNameSnapshot: officialNameSnapshot,
          designConfigJson: JSON.stringify(parsedDesign),
          centerEmblemStorageKey,
          centerEmblemMimeType: emblemBuf ? emblemMime : null,
          imageStorageKey,
          imageMimeType: stampImageBuf ? stampImageMime : null,
          renderedSvg,
          changeReason: changeReason || 'Created authority stamp',
          effectiveFrom: activateImmediately ? now : null,
          createdById: session.userId,
          createdByName: session.name,
          activatedById: activateImmediately ? session.userId : null,
          activatedByName: activateImmediately ? session.name : null,
          activatedAt: activateImmediately ? now : null,
        },
      });

      if (activateImmediately) {
        await tx.authorityStamp.update({
          where: { id: stamp.id },
          data: { activeVersionId: ver.id },
        });
      }

      return { stamp, version: ver };
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      stampId: created.stamp.id,
      eventType: activateImmediately ? 'STAMP_CREATED_AND_ACTIVATED' : 'STAMP_DRAFT_CREATED',
      categoryCode: markType,
      previousStatus: null,
      newStatus: created.stamp.status,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: changeReason || `Created ${name} (${code})`,
      metadata: {
        code,
        sourceMode,
        officialSchoolNameSnapshot: officialNameSnapshot,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      { ok: true, stampId: created.stamp.id, versionId: created.version.id },
      { status: 201 }
    );
  } catch (err) {
    logServerError('[POST /api/authority-stamps/stamps]', err);
    return NextResponse.json({ error: 'Failed to create authority stamp.' }, { status: 500 });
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
      { error: 'Forbidden: Only School Super Admin can modify authority stamps.' },
      { status: 403 }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);

    let stampId = '';
    let action = '';
    let versionId = '';
    let name: string | undefined;
    let description: string | undefined;
    let changeReason = '';
    let confirmActivation = false;
    let activateNow = false;
    let replacedByStampId: string | undefined;
    let designRaw: Record<string, unknown> | null = null;
    let uploadBuf: Buffer | null = null;
    let uploadMime = '';
    let emblemBuf: Buffer | null = null;
    let emblemMime = '';

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData();
      stampId = String(fd.get('stampId') ?? '').trim();
      action = String(fd.get('action') ?? 'SAVE_VERSION').trim().toUpperCase();
      versionId = String(fd.get('versionId') ?? '').trim();
      if (fd.has('name')) name = String(fd.get('name') ?? '').trim().slice(0, 100);
      if (fd.has('description')) {
        description = String(fd.get('description') ?? '').trim().slice(0, 400);
      }
      changeReason = String(fd.get('changeReason') ?? '').trim().slice(0, 240);
      confirmActivation = String(fd.get('confirmActivation') ?? '') === 'true';
      activateNow = String(fd.get('activateNow') ?? '') === 'true';
      const rawDesignStr = fd.get('designConfig');
      if (typeof rawDesignStr === 'string' && rawDesignStr.trim()) {
        designRaw = JSON.parse(rawDesignStr);
      }

      const file = fd.get('file');
      if (file instanceof File && file.size > 0) {
        const bytes = Buffer.from(await file.arrayBuffer());
        const check = validateAuthorityImageBuffer(file.type, file.size, bytes);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        uploadBuf = bytes;
        uploadMime = file.type;
      }

      const emblemFile = fd.get('centerEmblem');
      if (emblemFile instanceof File && emblemFile.size > 0) {
        const bytes = Buffer.from(await emblemFile.arrayBuffer());
        const check = validateAuthorityImageBuffer(emblemFile.type, emblemFile.size, bytes);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        emblemBuf = bytes;
        emblemMime = emblemFile.type;
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
      }
      stampId = typeof body.stampId === 'string' ? body.stampId.trim() : '';
      action =
        typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'SAVE_VERSION';
      versionId = typeof body.versionId === 'string' ? body.versionId.trim() : '';
      name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : undefined;
      description =
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 400)
          : undefined;
      changeReason =
        typeof body.changeReason === 'string' ? body.changeReason.trim().slice(0, 240) : '';
      confirmActivation = Boolean(body.confirmActivation);
      activateNow = Boolean(body.activateNow);
      replacedByStampId =
        typeof body.replacedByStampId === 'string' ? body.replacedByStampId.trim() : undefined;
      if (body.designConfig && typeof body.designConfig === 'object') {
        designRaw = body.designConfig as Record<string, unknown>;
      }
    }

    if (!stampId) {
      return NextResponse.json({ error: 'Select an authority stamp.' }, { status: 400 });
    }

    const existing = await prisma.authorityStamp.findFirst({
      where: { id: stampId, schoolId: session.schoolId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Authority stamp not found.' }, { status: 404 });
    }

    const now = new Date();

    if (action === 'SUSPEND' || action === 'ACTIVATE_STAMP' || action === 'ARCHIVE') {
      if (action === 'ACTIVATE_STAMP' && !existing.activeVersionId && !existing.versions[0]) {
        return NextResponse.json(
          { error: 'Cannot activate a stamp without a saved version.' },
          { status: 400 }
        );
      }
      const nextStatus =
        action === 'SUSPEND'
          ? 'SUSPENDED'
          : action === 'ARCHIVE'
            ? 'ARCHIVED'
            : 'ACTIVE';

      await prisma.authorityStamp.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          ...(replacedByStampId ? { replacedByStampId } : {}),
          updatedById: session.userId,
        },
      });

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        stampId: existing.id,
        eventType: `STAMP_${nextStatus}`,
        categoryCode: existing.markType,
        previousStatus: existing.status,
        newStatus: nextStatus,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason: changeReason || `Changed stamp "${existing.name}" status to ${nextStatus}`,
        metadata: { code: existing.code, replacedByStampId: replacedByStampId ?? null },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ ok: true, status: nextStatus });
    }

    if (action === 'ACTIVATE_VERSION') {
      if (!confirmActivation) {
        return NextResponse.json(
          { error: 'Confirmation is required before activating a new stamp version.' },
          { status: 400 }
        );
      }
      const targetVer = existing.versions.find((v) => v.id === versionId);
      if (!targetVer) {
        return NextResponse.json({ error: 'Target stamp version not found.' }, { status: 404 });
      }

      await prisma.$transaction([
        prisma.authorityStampVersion.updateMany({
          where: { stampId: existing.id, status: 'ACTIVE' },
          data: { status: 'SUPERSEDED', supersededAt: now },
        }),
        prisma.authorityStampVersion.update({
          where: { id: targetVer.id },
          data: {
            status: 'ACTIVE',
            effectiveFrom: now,
            activatedById: session.userId,
            activatedByName: session.name,
            activatedAt: now,
            ...(changeReason ? { changeReason } : {}),
          },
        }),
        prisma.authorityStamp.update({
          where: { id: existing.id },
          data: {
            status: 'ACTIVE',
            sourceMode: targetVer.sourceMode,
            activeVersionId: targetVer.id,
            updatedById: session.userId,
          },
        }),
      ]);

      await recordAuthorityEvent({
        schoolId: session.schoolId,
        stampId: existing.id,
        eventType: 'STAMP_VERSION_ACTIVATED',
        categoryCode: existing.markType,
        previousStatus: targetVer.status,
        newStatus: 'ACTIVE',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        reason:
          changeReason ||
          `Activated version ${targetVer.versionNumber} of ${existing.name}`,
        metadata: {
          code: existing.code,
          versionNumber: targetVer.versionNumber,
          officialSchoolNameSnapshot: targetVer.officialSchoolNameSnapshot,
        },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ ok: true, activeVersionId: targetVer.id });
    }

    // SAVE_VERSION (creates a new immutable version without mutating past versions)
    if (activateNow && !confirmActivation) {
      return NextResponse.json(
        { error: 'Confirmation is required before activating a newly saved stamp version.' },
        { status: 400 }
      );
    }

    const prevLatest = existing.versions[0] ?? null;
    const nextVersionNumber = (prevLatest?.versionNumber ?? 0) + 1;
    const effectiveSourceMode = uploadBuf
      ? 'UPLOADED'
      : designRaw
        ? 'DESIGNED'
        : prevLatest?.sourceMode || existing.sourceMode;

    const prevDesign = parseStampDesignConfig(
      prevLatest?.designConfigJson,
      schoolInfo.officialSchoolName
    );
    const mergedDesign = parseStampDesignConfig(
      {
        ...prevDesign,
        ...(designRaw ?? {}),
      },
      schoolInfo.officialSchoolName
    );
    const officialNameSnapshot =
      mergedDesign.officialSchoolName || schoolInfo.officialSchoolName;

    let imageStorageKey =
      effectiveSourceMode === 'UPLOADED' ? prevLatest?.imageStorageKey ?? null : null;
    let imageMimeType =
      effectiveSourceMode === 'UPLOADED' ? prevLatest?.imageMimeType ?? null : null;

    if (uploadBuf) {
      const ext = EXT_BY_MIME[uploadMime] || 'png';
      imageStorageKey = `authority-stamps/${session.schoolId}/${existing.code}-v${nextVersionNumber}-${crypto.randomUUID()}.${ext}`;
      await putMedicalMediaObject(imageStorageKey, uploadBuf, uploadMime);
      imageMimeType = uploadMime;
    }

    let centerEmblemStorageKey = prevLatest?.centerEmblemStorageKey ?? null;
    let centerEmblemMimeType = prevLatest?.centerEmblemMimeType ?? null;
    if (emblemBuf) {
      const ext = EXT_BY_MIME[emblemMime] || 'png';
      centerEmblemStorageKey = `authority-stamps/${session.schoolId}/emblem-${crypto.randomUUID()}.${ext}`;
      await putMedicalMediaObject(centerEmblemStorageKey, emblemBuf, emblemMime);
      centerEmblemMimeType = emblemMime;
    }

    const emblemDataUrl =
      emblemBuf && emblemMime
        ? `data:${emblemMime};base64,${emblemBuf.toString('base64')}`
        : null;

    const renderedSvg =
      effectiveSourceMode === 'DESIGNED'
        ? buildAuthorityStampSvg(mergedDesign, {
            emblemDataUrl,
            idPrefix: `st_${existing.code.toLowerCase()}_v${nextVersionNumber}`,
          })
        : null;

    const createdVer = await prisma.$transaction(async (tx) => {
      if (activateNow) {
        await tx.authorityStampVersion.updateMany({
          where: { stampId: existing.id, status: 'ACTIVE' },
          data: { status: 'SUPERSEDED', supersededAt: now },
        });
      }

      const ver = await tx.authorityStampVersion.create({
        data: {
          stampId: existing.id,
          versionNumber: nextVersionNumber,
          status: activateNow ? 'ACTIVE' : 'DRAFT',
          sourceMode: effectiveSourceMode,
          officialSchoolNameSnapshot: officialNameSnapshot,
          designConfigJson: JSON.stringify(mergedDesign),
          centerEmblemStorageKey,
          centerEmblemMimeType,
          imageStorageKey,
          imageMimeType,
          renderedSvg,
          changeReason:
            changeReason ||
            (activateNow
              ? `Saved & activated v${nextVersionNumber}`
              : `Saved draft design v${nextVersionNumber}`),
          effectiveFrom: activateNow ? now : null,
          createdById: session.userId,
          createdByName: session.name,
          activatedById: activateNow ? session.userId : null,
          activatedByName: activateNow ? session.name : null,
          activatedAt: activateNow ? now : null,
        },
      });

      await tx.authorityStamp.update({
        where: { id: existing.id },
        data: {
          ...(name ? { name } : {}),
          ...(description !== undefined ? { description: description || null } : {}),
          ...(activateNow
            ? {
                status: 'ACTIVE',
                sourceMode: effectiveSourceMode,
                activeVersionId: ver.id,
              }
            : {}),
          updatedById: session.userId,
        },
      });

      return ver;
    });

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      stampId: existing.id,
      eventType: activateNow ? 'STAMP_VERSION_ACTIVATED' : 'STAMP_DRAFT_SAVED',
      categoryCode: existing.markType,
      previousStatus: prevLatest?.status ?? null,
      newStatus: createdVer.status,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: changeReason || `Created stamp version v${nextVersionNumber}`,
      metadata: {
        code: existing.code,
        versionNumber: nextVersionNumber,
        officialSchoolNameSnapshot: officialNameSnapshot,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, versionId: createdVer.id, versionNumber: nextVersionNumber });
  } catch (err) {
    logServerError('[PATCH /api/authority-stamps/stamps]', err);
    return NextResponse.json({ error: 'Failed to update authority stamp.' }, { status: 500 });
  }
}
