import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { putMedicalMediaObject } from '@/lib/media-storage';
import { validateIdPhotoBuffer } from '@/lib/qr-tokens';
import {
  getConfiguredOfficialSchoolName,
  resolveStampVisualForCategory,
  verifySignatoryAuthority,
} from '@/lib/authority-stamps';
import {
  buildBirthdayCardSvg,
  computeBirthdayOccurrence,
  ensureDefaultBirthdayTemplates,
  extractSafeDobParts,
  getBirthdayPermissionFlags,
  getZonedDateParts,
  parseBirthdaySettings,
} from '@/lib/birthdays';

function safeParseSeal(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canView && !perms.canGenerateCards) {
    return NextResponse.json(
      { error: 'You do not have permission to view or create birthday cards.' },
      { status: 403 }
    );
  }

  const cards = await prisma.birthdayCard.findMany({
    where: { schoolId: session.schoolId },
    orderBy: { createdAt: 'desc' },
    take: 150,
    include: {
      createdBy: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json({
    cards: cards.map((c) => {
      const { authorityStampSnapshotJson, ...rest } = c;
      return {
        ...rest,
        authoritySeal: safeParseSeal(authorityStampSnapshotJson),
        photoUrl: c.photoStorageKey
          ? `/api/birthdays/cards/${c.id}/image?type=photo`
          : c.personType === 'STUDENT' && c.studentId
            ? `/api/birthdays/person-photo/STUDENT/${c.studentId}`
            : c.personType === 'STAFF' && c.staffId
              ? `/api/birthdays/person-photo/STAFF/${c.staffId}`
              : null,
        cardAssetUrl: c.cardAssetStorageKey
          ? `/api/birthdays/cards/${c.id}/image?type=card`
          : null,
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'GENERATE_BIRTHDAY_CARDS',
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  try {
    const contentType = request.headers.get('content-type') || '';
    let personType: 'STUDENT' | 'STAFF' = 'STUDENT';
    let personId = '';
    let cardTemplateId = '';
    let headline = 'Happy Birthday!';
    let messageText = '';
    let signatoryName = '';
    let signatoryTitle = '';
    let designConfig: Record<string, unknown> = {};
    let uploadedPhotoBuffer: Buffer | null = null;
    let uploadedPhotoMime = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      personType =
        String(formData.get('personType') ?? '').trim().toUpperCase() === 'STAFF'
          ? 'STAFF'
          : 'STUDENT';
      personId = String(formData.get('personId') ?? '').trim();
      cardTemplateId = String(formData.get('cardTemplateId') ?? '').trim();
      headline = String(formData.get('headline') ?? 'Happy Birthday!').trim().slice(0, 120);
      messageText = String(formData.get('messageText') ?? '').trim().slice(0, 1200);
      signatoryName = String(formData.get('signatoryName') ?? '').trim().slice(0, 100);
      signatoryTitle = String(formData.get('signatoryTitle') ?? '').trim().slice(0, 100);
      try {
        const rawDesign = formData.get('designJson');
        if (typeof rawDesign === 'string' && rawDesign.trim()) {
          designConfig = JSON.parse(rawDesign);
        }
      } catch {
        designConfig = {};
      }
      const photoFile = formData.get('photo');
      if (photoFile instanceof File && photoFile.size > 0) {
        const buf = Buffer.from(await photoFile.arrayBuffer());
        const validation = validateIdPhotoBuffer(photoFile.type, photoFile.size, buf);
        if (!validation.valid) {
          return NextResponse.json({ error: validation.error }, { status: 400 });
        }
        uploadedPhotoBuffer = buf;
        uploadedPhotoMime = photoFile.type;
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
      }
      personType =
        typeof body.personType === 'string' && body.personType.trim().toUpperCase() === 'STAFF'
          ? 'STAFF'
          : 'STUDENT';
      personId = typeof body.personId === 'string' ? body.personId.trim() : '';
      cardTemplateId = typeof body.cardTemplateId === 'string' ? body.cardTemplateId.trim() : '';
      headline =
        typeof body.headline === 'string' && body.headline.trim()
          ? body.headline.trim().slice(0, 120)
          : 'Happy Birthday!';
      messageText = typeof body.messageText === 'string' ? body.messageText.trim().slice(0, 1200) : '';
      signatoryName =
        typeof body.signatoryName === 'string' ? body.signatoryName.trim().slice(0, 100) : '';
      signatoryTitle =
        typeof body.signatoryTitle === 'string' ? body.signatoryTitle.trim().slice(0, 100) : '';
      if (body.design && typeof body.design === 'object') {
        designConfig = body.design as Record<string, unknown>;
      }
    }

    if (!personId || !messageText) {
      return NextResponse.json(
        { error: 'Celebrant (student or staff) and birthday card message are required.' },
        { status: 400 }
      );
    }

    await ensureDefaultBirthdayTemplates(prisma, session.schoolId);

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, name: true, code: true, birthdaySettingsJson: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School not found.' }, { status: 404 });
    }

    const settings = parseBirthdaySettings(school.birthdaySettingsJson);
    const todayParts = getZonedDateParts(settings.timezone);

    let recipientDisplayName = '';
    let subtitle = '';
    let birthdayLabel = 'Birthday Celebration';
    let celebrationYear = todayParts.year;
    let studentId: string | null = null;
    let staffId: string | null = null;
    let inheritedPhotoKey: string | null = null;
    let inheritedPhotoMime: string | null = null;

    if (personType === 'STUDENT') {
      const student = await prisma.student.findFirst({
        where: { id: personId, schoolId: session.schoolId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          classArm: { select: { label: true } },
          idCards: {
            where: { photoStorageKey: { not: null } },
            orderBy: { issuedAt: 'desc' },
            take: 1,
            select: { photoStorageKey: true, photoMimeType: true },
          },
        },
      });
      if (!student) {
        return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
      }
      studentId = student.id;
      recipientDisplayName = `${student.firstName} ${student.lastName}`;
      subtitle = `${student.classArm.label}`;
      inheritedPhotoKey = student.idCards[0]?.photoStorageKey ?? null;
      inheritedPhotoMime = student.idCards[0]?.photoMimeType ?? null;
      const dob = extractSafeDobParts(student.dateOfBirth, todayParts.year);
      if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        celebrationYear = occ.celebrationYear;
        birthdayLabel = occ.observedLabel;
      }
    } else {
      const staff = await prisma.staff.findFirst({
        where: { id: personId, schoolId: session.schoolId },
        select: {
          id: true,
          name: true,
          role: true,
          jobTitle: true,
          dateOfBirth: true,
          department: { select: { name: true } },
          idCards: {
            where: { photoStorageKey: { not: null } },
            orderBy: { issuedAt: 'desc' },
            take: 1,
            select: { photoStorageKey: true, photoMimeType: true },
          },
        },
      });
      if (!staff) {
        return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
      }
      staffId = staff.id;
      recipientDisplayName = staff.name;
      subtitle = [staff.jobTitle || staff.role, staff.department?.name].filter(Boolean).join(' • ');
      inheritedPhotoKey = staff.idCards[0]?.photoStorageKey ?? null;
      inheritedPhotoMime = staff.idCards[0]?.photoMimeType ?? null;
      const dob = extractSafeDobParts(staff.dateOfBirth, todayParts.year);
      if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        celebrationYear = occ.celebrationYear;
        birthdayLabel = occ.observedLabel;
      }
    }

    const template = cardTemplateId
      ? await prisma.birthdayCardTemplate.findFirst({
          where: { id: cardTemplateId, schoolId: session.schoolId },
        })
      : await prisma.birthdayCardTemplate.findFirst({
          where: { schoolId: session.schoolId, audience: personType, isDefault: true },
        });

    const mergedDesign = {
      themeKey:
        typeof designConfig.themeKey === 'string'
          ? designConfig.themeKey
          : template?.themeKey ?? 'VANGUARD_ROYAL',
      primaryColor:
        typeof designConfig.primaryColor === 'string'
          ? designConfig.primaryColor
          : template?.primaryColor ?? '#0d3091',
      accentColor:
        typeof designConfig.accentColor === 'string'
          ? designConfig.accentColor
          : template?.accentColor ?? '#d97706',
      backgroundColor:
        typeof designConfig.backgroundColor === 'string'
          ? designConfig.backgroundColor
          : template?.backgroundColor ?? '#ffffff',
      textColor:
        typeof designConfig.textColor === 'string'
          ? designConfig.textColor
          : template?.textColor ?? '#0f172a',
      fontFamily:
        typeof designConfig.fontFamily === 'string'
          ? designConfig.fontFamily
          : template?.fontFamily ?? 'SERIF',
      photoPlacement:
        typeof designConfig.photoPlacement === 'string'
          ? designConfig.photoPlacement
          : template?.photoPlacement ?? 'TOP_CENTER',
      mottoOrBadge:
        typeof designConfig.mottoOrBadge === 'string'
          ? designConfig.mottoOrBadge
          : template?.mottoOrBadge ?? 'BIRTHDAY CELEBRATION',
      photoZoom:
        typeof designConfig.photoZoom === 'number'
          ? Math.min(2, Math.max(1, designConfig.photoZoom))
          : 1,
      photoOffsetX:
        typeof designConfig.photoOffsetX === 'number'
          ? Math.min(50, Math.max(-50, designConfig.photoOffsetX))
          : 0,
      photoOffsetY:
        typeof designConfig.photoOffsetY === 'number'
          ? Math.min(50, Math.max(-50, designConfig.photoOffsetY))
          : 0,
    };

    const effectiveSignatoryName = signatoryName || settings.defaultSignatoryName;
    const effectiveSignatoryTitle = signatoryTitle || settings.defaultSignatoryTitle;

    let finalPhotoKey = inheritedPhotoKey;
    let finalPhotoMime = inheritedPhotoMime;
    const nonce = crypto.randomBytes(6).toString('hex');

    if (uploadedPhotoBuffer) {
      const ext = EXT_BY_MIME[uploadedPhotoMime] ?? 'jpg';
      finalPhotoKey = `birthdays/photos/${session.schoolId}/${personId}-${nonce}.${ext}`;
      await putMedicalMediaObject(finalPhotoKey, uploadedPhotoBuffer, uploadedPhotoMime);
      finalPhotoMime = uploadedPhotoMime;
    }

    const categoryCode =
      personType === 'STAFF' ? 'BIRTHDAY_CARD_STAFF' : 'BIRTHDAY_CARD_STUDENT';
    const categoryRule = await prisma.documentAuthorityCategory.findUnique({
      where: { schoolId_code: { schoolId: session.schoolId, code: categoryCode } },
      select: { requireApproval: true, defaultStampId: true },
    });

    if (categoryRule?.requireApproval) {
      const sigCheck = await verifySignatoryAuthority({
        schoolId: session.schoolId,
        staffId: session.userId,
        action: 'APPROVE',
        categoryCode,
        stampId: template?.authorityStampId ?? categoryRule.defaultStampId ?? null,
      });
      if (!sigCheck.allowed) {
        return NextResponse.json({ error: sigCheck.reason }, { status: 403 });
      }
    }

    const schoolInfo = await getConfiguredOfficialSchoolName(session.schoolId);
    const sealSnapshot =
      template?.showSchoolSeal === false
        ? null
        : await resolveStampVisualForCategory(
            session.schoolId,
            categoryCode,
            template?.authorityStampId ?? null
          );

    const svgText = buildBirthdayCardSvg({
      schoolName: school.name,
      officialSchoolName:
        sealSnapshot?.officialSchoolNameSnapshot || schoolInfo.officialSchoolName,
      schoolCode: school.code,
      recipientName: recipientDisplayName,
      subtitle,
      headline,
      messageText,
      birthdayLabel,
      signatoryName: effectiveSignatoryName,
      signatoryTitle: effectiveSignatoryTitle,
      primaryColor: mergedDesign.primaryColor,
      accentColor: mergedDesign.accentColor,
      backgroundColor: mergedDesign.backgroundColor,
      textColor: mergedDesign.textColor,
      mottoOrBadge: mergedDesign.mottoOrBadge,
      sealDataUrl: sealSnapshot?.imageDataUrl ?? null,
      sealOpacity: sealSnapshot?.opacity ?? 0.88,
    });

    const cardAssetKey = `birthdays/cards/${session.schoolId}/${personId}-${nonce}.svg`;
    await putMedicalMediaObject(cardAssetKey, Buffer.from(svgText, 'utf8'), 'image/svg+xml');

    const card = await prisma.birthdayCard.create({
      data: {
        schoolId: session.schoolId,
        personType,
        studentId,
        staffId,
        celebrationYear,
        cardTemplateId: template?.id ?? null,
        templateName: template?.name ?? 'Custom School Card',
        recipientDisplayName,
        headline,
        messageText,
        signatoryName: effectiveSignatoryName,
        signatoryTitle: effectiveSignatoryTitle,
        designJson: JSON.stringify(mergedDesign),
        photoStorageKey: finalPhotoKey,
        photoMimeType: finalPhotoMime,
        cardAssetStorageKey: cardAssetKey,
        cardAssetMimeType: 'image/svg+xml',
        authorityStampSnapshotJson: sealSnapshot ? JSON.stringify(sealSnapshot) : null,
        status: 'GENERATED',
        createdById: session.userId,
      },
      include: { createdBy: { select: { id: true, name: true } } },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BIRTHDAY_CARD_GENERATED',
      targetType: 'BirthdayCard',
      targetId: card.id,
      summary: `Generated ${personType} birthday card for ${recipientDisplayName}`,
      metadata: {
        personType,
        personId,
        templateName: card.templateName,
        celebrationYear,
        stampedWithCode: sealSnapshot?.code ?? null,
      },
      ipAddress: getRequestIp(request),
    });

    const { authorityStampSnapshotJson, ...cardRest } = card;
    return NextResponse.json(
      {
        card: {
          ...cardRest,
          authoritySeal: safeParseSeal(authorityStampSnapshotJson),
          photoUrl: card.photoStorageKey
            ? `/api/birthdays/cards/${card.id}/image?type=photo`
            : null,
          cardAssetUrl: `/api/birthdays/cards/${card.id}/image?type=card`,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/birthdays/cards]', err);
    return NextResponse.json({ error: 'Failed to generate birthday card.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'GENERATE_BIRTHDAY_CARDS',
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
    if (!id || !action) {
      return NextResponse.json({ error: 'Card id and action are required.' }, { status: 400 });
    }

    const existing = await prisma.birthdayCard.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { school: { select: { name: true, code: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Birthday card not found.' }, { status: 404 });
    }

    if (action === 'MARK_PRINTED') {
      const updated = await prisma.birthdayCard.update({
        where: { id: existing.id },
        data: { status: 'PRINTED' },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'BIRTHDAY_CARD_PRINTED',
        targetType: 'BirthdayCard',
        targetId: existing.id,
        summary: `Marked birthday card for ${existing.recipientDisplayName} as printed`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ card: updated });
    }

    if (action === 'REGENERATE') {
      const nextHeadline =
        typeof body.headline === 'string' && body.headline.trim()
          ? body.headline.trim().slice(0, 120)
          : existing.headline;
      const nextMessage =
        typeof body.messageText === 'string' && body.messageText.trim()
          ? body.messageText.trim().slice(0, 1200)
          : existing.messageText;
      let design: Record<string, unknown> = {};
      try {
        design = JSON.parse(existing.designJson);
      } catch {
        design = {};
      }
      if (body.design && typeof body.design === 'object') {
        design = { ...design, ...(body.design as Record<string, unknown>) };
      }

      const categoryCode =
        existing.personType === 'STAFF'
          ? 'BIRTHDAY_CARD_STAFF'
          : 'BIRTHDAY_CARD_STUDENT';
      const [template, categoryRule, schoolInfo] = await Promise.all([
        existing.cardTemplateId
          ? prisma.birthdayCardTemplate.findFirst({
              where: { id: existing.cardTemplateId, schoolId: session.schoolId },
              select: { showSchoolSeal: true, authorityStampId: true },
            })
          : Promise.resolve(null),
        prisma.documentAuthorityCategory.findUnique({
          where: { schoolId_code: { schoolId: session.schoolId, code: categoryCode } },
          select: { requireApproval: true, defaultStampId: true },
        }),
        getConfiguredOfficialSchoolName(session.schoolId),
      ]);

      if (categoryRule?.requireApproval) {
        const sigCheck = await verifySignatoryAuthority({
          schoolId: session.schoolId,
          staffId: session.userId,
          action: 'APPROVE',
          categoryCode,
          stampId: template?.authorityStampId ?? categoryRule.defaultStampId ?? null,
        });
        if (!sigCheck.allowed) {
          return NextResponse.json({ error: sigCheck.reason }, { status: 403 });
        }
      }

      const sealSnapshot =
        template?.showSchoolSeal === false
          ? null
          : await resolveStampVisualForCategory(
              session.schoolId,
              categoryCode,
              template?.authorityStampId ?? null
            );

      const svgText = buildBirthdayCardSvg({
        schoolName: existing.school.name,
        officialSchoolName:
          sealSnapshot?.officialSchoolNameSnapshot || schoolInfo.officialSchoolName,
        schoolCode: existing.school.code,
        recipientName: existing.recipientDisplayName,
        subtitle: existing.templateName,
        headline: nextHeadline,
        messageText: nextMessage,
        birthdayLabel: String(existing.celebrationYear),
        signatoryName:
          typeof body.signatoryName === 'string'
            ? body.signatoryName.trim().slice(0, 100)
            : existing.signatoryName || 'Office of the Principal',
        signatoryTitle:
          typeof body.signatoryTitle === 'string'
            ? body.signatoryTitle.trim().slice(0, 100)
            : existing.signatoryTitle || '',
        primaryColor: typeof design.primaryColor === 'string' ? design.primaryColor : '#0d3091',
        accentColor: typeof design.accentColor === 'string' ? design.accentColor : '#d97706',
        backgroundColor:
          typeof design.backgroundColor === 'string' ? design.backgroundColor : '#ffffff',
        textColor: typeof design.textColor === 'string' ? design.textColor : '#0f172a',
        mottoOrBadge:
          typeof design.mottoOrBadge === 'string' ? design.mottoOrBadge : 'BIRTHDAY CELEBRATION',
        sealDataUrl: sealSnapshot?.imageDataUrl ?? null,
        sealOpacity: sealSnapshot?.opacity ?? 0.88,
      });

      const nonce = crypto.randomBytes(4).toString('hex');
      const cardAssetKey = `birthdays/cards/${session.schoolId}/${existing.id}-${nonce}.svg`;
      await putMedicalMediaObject(cardAssetKey, Buffer.from(svgText, 'utf8'), 'image/svg+xml');

      const updated = await prisma.birthdayCard.update({
        where: { id: existing.id },
        data: {
          headline: nextHeadline,
          messageText: nextMessage,
          designJson: JSON.stringify(design),
          cardAssetStorageKey: cardAssetKey,
          cardAssetMimeType: 'image/svg+xml',
          authorityStampSnapshotJson: sealSnapshot ? JSON.stringify(sealSnapshot) : null,
          status: 'GENERATED',
        },
      });

      const { authorityStampSnapshotJson, ...updatedRest } = updated;
      return NextResponse.json({
        card: {
          ...updatedRest,
          authoritySeal: safeParseSeal(authorityStampSnapshotJson),
          photoUrl: updated.photoStorageKey
            ? `/api/birthdays/cards/${updated.id}/image?type=photo`
            : null,
          cardAssetUrl: `/api/birthdays/cards/${updated.id}/image?type=card`,
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported card action.' }, { status: 400 });
  } catch (err) {
    console.error('[PATCH /api/birthdays/cards]', err);
    return NextResponse.json({ error: 'Failed to update birthday card.' }, { status: 500 });
  }
}
