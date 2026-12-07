import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  ensureDefaultIdCardTemplates,
  parseTemplateFieldsConfig,
  serializeIdCardTemplate,
} from '@/lib/id-cards';

const VALID_FONTS = new Set(['SANS', 'SERIF', 'MONO']);
const VALID_PHOTO_PLACEMENTS = new Set(['LEFT', 'RIGHT', 'TOP']);
const VALID_QR_PLACEMENTS = new Set(['BACK_RIGHT', 'BACK_CENTER', 'FRONT_BOTTOM']);
const VALID_SEAL_PLACEMENTS = new Set([
  'BACK_RIGHT',
  'BACK_BOTTOM',
  'FRONT_BOTTOM_RIGHT',
  'FRONT_TOP_RIGHT',
]);

function sanitizeHexColor(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallback;
}

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { id: true, name: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  await ensureDefaultIdCardTemplates(session.schoolId, school.name);

  const templates = await prisma.idCardTemplate.findMany({
    where: { schoolId: session.schoolId },
    orderBy: [{ holderType: 'asc' }, { isDefault: 'desc' }, { updatedAt: 'desc' }],
  });

  return NextResponse.json({
    templates: templates.map(serializeIdCardTemplate),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const holderType =
      typeof body.holderType === 'string' &&
      (body.holderType.toUpperCase() === 'STUDENT' || body.holderType.toUpperCase() === 'STAFF')
        ? (body.holderType.toUpperCase() as 'STUDENT' | 'STAFF')
        : null;

    if (!holderType) {
      return NextResponse.json(
        { error: 'holderType must be STUDENT or STAFF.' },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, name: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School not found' }, { status: 404 });
    }

    const templateId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;
    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : holderType === 'STUDENT'
          ? 'Standard Student ID Card'
          : 'Standard Staff ID Card';
    const schoolName =
      typeof body.schoolName === 'string' && body.schoolName.trim()
        ? body.schoolName.trim().slice(0, 120)
        : school.name;
    const subtitle =
      typeof body.subtitle === 'string' && body.subtitle.trim()
        ? body.subtitle.trim().slice(0, 100)
        : holderType === 'STUDENT'
          ? 'Official Student Identity Card'
          : 'Official Personnel Identity Card';

    const primaryColor = sanitizeHexColor(
      body.primaryColor,
      holderType === 'STUDENT' ? '#0d3091' : '#064e3b'
    );
    const accentColor = sanitizeHexColor(
      body.accentColor,
      holderType === 'STUDENT' ? '#d97706' : '#0d9488'
    );
    const backgroundColor = sanitizeHexColor(body.backgroundColor, '#ffffff');
    const textColor = sanitizeHexColor(body.textColor, '#0f172a');

    const fontFamily =
      typeof body.fontFamily === 'string' && VALID_FONTS.has(body.fontFamily.toUpperCase())
        ? body.fontFamily.toUpperCase()
        : 'SANS';
    const photoPlacement =
      typeof body.photoPlacement === 'string' &&
      VALID_PHOTO_PLACEMENTS.has(body.photoPlacement.toUpperCase())
        ? body.photoPlacement.toUpperCase()
        : 'LEFT';
    const qrPlacement =
      typeof body.qrPlacement === 'string' &&
      VALID_QR_PLACEMENTS.has(body.qrPlacement.toUpperCase())
        ? body.qrPlacement.toUpperCase()
        : 'BACK_RIGHT';

    const fieldsConfig = parseTemplateFieldsConfig(
      body.fieldsConfig ? JSON.stringify(body.fieldsConfig) : undefined,
      holderType
    );

    const backHeader =
      typeof body.backHeader === 'string' && body.backHeader.trim()
        ? body.backHeader.trim().slice(0, 80)
        : 'OFFICIAL VERIFICATION';
    const backFooterNote =
      typeof body.backFooterNote === 'string' && body.backFooterNote.trim()
        ? body.backFooterNote.trim().slice(0, 300)
        : `Property of ${schoolName}.`;
    const isDefault = body.isDefault !== false;
    const showAuthoritySeal = body.showAuthoritySeal !== false;
    const authorityStampId =
      typeof body.authorityStampId === 'string' && body.authorityStampId.trim()
        ? body.authorityStampId.trim()
        : null;
    const sealPlacement =
      typeof body.sealPlacement === 'string' &&
      VALID_SEAL_PLACEMENTS.has(body.sealPlacement.toUpperCase())
        ? body.sealPlacement.toUpperCase()
        : 'BACK_RIGHT';

    if (authorityStampId) {
      const validStamp = await prisma.authorityStamp.findFirst({
        where: { id: authorityStampId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!validStamp) {
        return NextResponse.json(
          { error: 'Selected authority stamp was not found in school library.' },
          { status: 400 }
        );
      }
    }

    const saved = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.idCardTemplate.updateMany({
          where: { schoolId: session.schoolId, holderType },
          data: { isDefault: false },
        });
      }

      if (templateId) {
        const existing = await tx.idCardTemplate.findFirst({
          where: { id: templateId, schoolId: session.schoolId },
        });
        if (existing) {
          return tx.idCardTemplate.update({
            where: { id: existing.id },
            data: {
              holderType,
              name,
              isDefault,
              schoolName,
              subtitle,
              primaryColor,
              accentColor,
              backgroundColor,
              textColor,
              fontFamily,
              photoPlacement,
              qrPlacement,
              fieldsConfigJson: JSON.stringify(fieldsConfig),
              backHeader,
              backFooterNote,
              showAuthoritySeal,
              authorityStampId,
              sealPlacement,
              updatedById: session.userId,
            },
          });
        }
      }

      return tx.idCardTemplate.create({
        data: {
          schoolId: session.schoolId,
          holderType,
          name,
          isDefault,
          schoolName,
          subtitle,
          primaryColor,
          accentColor,
          backgroundColor,
          textColor,
          fontFamily,
          photoPlacement,
          qrPlacement,
          fieldsConfigJson: JSON.stringify(fieldsConfig),
          backHeader,
          backFooterNote,
          showAuthoritySeal,
          authorityStampId,
          sealPlacement,
          updatedById: session.userId,
        },
      });
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ID_CARD_TEMPLATE_UPDATED',
      targetType: 'IdCardTemplate',
      targetId: saved.id,
      summary: `Updated ${holderType} ID card template "${saved.name}"`,
      metadata: { holderType, templateId: saved.id, schoolName: saved.schoolName },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ template: serializeIdCardTemplate(saved) });
  } catch (err) {
    console.error('[PUT /api/id-cards/templates]', err);
    return NextResponse.json({ error: 'Failed to save ID card template.' }, { status: 500 });
  }
}

export const POST = PUT;
