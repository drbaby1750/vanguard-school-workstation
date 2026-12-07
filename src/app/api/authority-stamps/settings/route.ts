import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp } from '@/lib/audit';
import {
  ensureSchoolAuthoritySetup,
  getConfiguredOfficialSchoolName,
  recordAuthorityEvent,
} from '@/lib/authority-stamps';
import { buildAuthorityStampSvg, parseStampDesignConfig } from '@/lib/stamp-svg';

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
    moduleKey: 'AUTHORITY_STAMPS',
  });
  if (error) return error;

  if (!session.isSuperAdmin) {
    return NextResponse.json(
      {
        error:
          'Forbidden: Only an authorised School Super Admin may modify official school identity or stamp settings.',
      },
      { status: 403 }
    );
  }

  await ensureSchoolAuthoritySetup(session.schoolId, {
    id: session.userId,
    name: session.name,
    role: session.role,
  });

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid settings payload.' }, { status: 400 });
    }

    const current = await getConfiguredOfficialSchoolName(session.schoolId);
    const nextOfficialName =
      typeof body.officialSchoolName === 'string' && body.officialSchoolName.trim()
        ? body.officialSchoolName.trim().slice(0, 80)
        : current.officialSchoolName;

    const officialNameChanged = nextOfficialName !== current.officialSchoolName;
    const applyToActiveDesignedStamps = body.applyToActiveDesignedStamps !== false;

    if (officialNameChanged && body.confirmIdentityChange !== true) {
      return NextResponse.json(
        {
          error:
            'Explicit confirmation is required before activating a new Official School Name across institutional stamps.',
        },
        { status: 400 }
      );
    }

    const nextSettings = {
      officialSchoolName: nextOfficialName,
      syncSchoolProfileName:
        typeof body.syncSchoolProfileName === 'boolean'
          ? body.syncSchoolProfileName
          : current.settings.syncSchoolProfileName,
      strictDualControlDefault:
        typeof body.strictDualControlDefault === 'boolean'
          ? body.strictDualControlDefault
          : current.settings.strictDualControlDefault,
      publicVerificationEnabled:
        typeof body.publicVerificationEnabled === 'boolean'
          ? body.publicVerificationEnabled
          : current.settings.publicVerificationEnabled,
      defaultStampOpacity:
        typeof body.defaultStampOpacity === 'number' &&
        Number.isFinite(body.defaultStampOpacity)
          ? Math.max(0.25, Math.min(1, body.defaultStampOpacity))
          : current.settings.defaultStampOpacity,
    };

    const now = new Date();
    const regeneratedStampIds: string[] = [];

    const txOps = [
      prisma.school.update({
        where: { id: session.schoolId },
        data: {
          authoritySettingsJson: JSON.stringify(nextSettings),
          ...(nextSettings.syncSchoolProfileName && nextOfficialName
            ? { name: nextOfficialName }
            : {}),
        },
      }),
    ];

    // Preserve previously issued documents and old stamp versions:
    // when official school name changes, supersede active versions and create NEW effective versions in a single batch tx
    if (officialNameChanged && applyToActiveDesignedStamps) {
      const designedStamps = await prisma.authorityStamp.findMany({
        where: {
          schoolId: session.schoolId,
          sourceMode: 'DESIGNED',
          status: 'ACTIVE',
        },
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 3,
          },
        },
      });

      for (const stamp of designedStamps) {
        const prevActive =
          (stamp.activeVersionId
            ? stamp.versions.find((v) => v.id === stamp.activeVersionId)
            : null) ??
          stamp.versions.find((v) => v.status === 'ACTIVE') ??
          stamp.versions[0] ??
          null;
        if (!prevActive) continue;

        const prevDesign = parseStampDesignConfig(
          prevActive.designConfigJson,
          prevActive.officialSchoolNameSnapshot
        );
        if (!prevDesign.useOfficialSchoolNameForUpperArc) {
          continue;
        }

        const nextDesign = parseStampDesignConfig(
          {
            ...prevDesign,
            officialSchoolName: nextOfficialName,
            upperArcText: nextOfficialName,
          },
          nextOfficialName
        );
        const renderedSvg = buildAuthorityStampSvg(nextDesign, {
          idPrefix: `ver_${stamp.code.toLowerCase()}_${prevActive.versionNumber + 1}`,
        });

        const nextVerNum = (stamp.versions[0]?.versionNumber ?? 0) + 1;
        const nextVerId = `stampver_${crypto.randomBytes(12).toString('hex')}`;

        txOps.push(
          prisma.authorityStampVersion.updateMany({
            where: { stampId: stamp.id, status: 'ACTIVE' },
            data: { status: 'SUPERSEDED', supersededAt: now },
          }) as unknown as (typeof txOps)[number],
          prisma.authorityStampVersion.create({
            data: {
              id: nextVerId,
              stampId: stamp.id,
              versionNumber: nextVerNum,
              status: 'ACTIVE',
              sourceMode: 'DESIGNED',
              officialSchoolNameSnapshot: nextOfficialName,
              designConfigJson: JSON.stringify(nextDesign),
              centerEmblemStorageKey: prevActive.centerEmblemStorageKey,
              centerEmblemMimeType: prevActive.centerEmblemMimeType,
              renderedSvg,
              changeReason: `Official School Name updated from "${current.officialSchoolName}" to "${nextOfficialName}"`,
              effectiveFrom: now,
              createdById: session.userId,
              createdByName: session.name,
              activatedById: session.userId,
              activatedByName: session.name,
              activatedAt: now,
            },
          }) as unknown as (typeof txOps)[number],
          prisma.authorityStamp.update({
            where: { id: stamp.id },
            data: { activeVersionId: nextVerId, updatedById: session.userId },
          }) as unknown as (typeof txOps)[number]
        );

        regeneratedStampIds.push(stamp.id);
      }
    }

    await prisma.$transaction(txOps);

    await recordAuthorityEvent({
      schoolId: session.schoolId,
      eventType: officialNameChanged
        ? 'OFFICIAL_SCHOOL_NAME_CHANGED'
        : 'SETTINGS_UPDATED',
      categoryCode: 'SYSTEM_IDENTITY',
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      reason: officialNameChanged
        ? `Updated Official School Name from "${current.officialSchoolName}" to "${nextOfficialName}"`
        : 'Updated Authority Stamp settings',
      metadata: {
        previousOfficialSchoolName: current.officialSchoolName,
        officialSchoolName: nextOfficialName,
        syncSchoolProfileName: nextSettings.syncSchoolProfileName,
        regeneratedStampCount: regeneratedStampIds.length,
        effectiveFrom: now.toISOString(),
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      ok: true,
      settings: nextSettings,
      regeneratedStampCount: regeneratedStampIds.length,
    });
  } catch (err) {
    console.error('[PUT /api/authority-stamps/settings]', err);
    return NextResponse.json(
      { error: 'Failed to update authority stamp settings.' },
      { status: 500 }
    );
  }
}
