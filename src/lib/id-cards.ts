import { prisma } from '@/lib/prisma';
import {
  DEFAULT_STAFF_FIELDS,
  DEFAULT_STUDENT_FIELDS,
  ID_CARD_STATUSES,
  deriveStaffIdentifier,
  normalizeSchoolCode,
  parseClassFromArmLabel,
  parseTemplateFieldsConfig,
  type IdCardStatus,
  type IdCardTemplateFieldsConfig,
  type IdCardTemplateView,
} from '@/lib/id-card-constants';

export {
  DEFAULT_STAFF_FIELDS,
  DEFAULT_STUDENT_FIELDS,
  ID_CARD_STATUSES,
  deriveStaffIdentifier,
  normalizeSchoolCode,
  parseClassFromArmLabel,
  parseTemplateFieldsConfig,
  type IdCardStatus,
  type IdCardTemplateFieldsConfig,
  type IdCardTemplateView,
};

export type IdCardDbClient = Pick<typeof prisma, 'idCard' | 'idCardEvent'>;

export function serializeIdCardTemplate(t: {
  id: string;
  holderType: string;
  name: string;
  isDefault: boolean;
  schoolName: string;
  subtitle: string | null;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  photoPlacement: string;
  qrPlacement: string;
  fieldsConfigJson: string;
  backHeader: string;
  backFooterNote: string;
  showAuthoritySeal?: boolean;
  authorityStampId?: string | null;
  sealPlacement?: string;
  updatedAt: Date;
}): IdCardTemplateView {
  return {
    id: t.id,
    holderType: t.holderType,
    name: t.name,
    isDefault: t.isDefault,
    schoolName: t.schoolName,
    subtitle: t.subtitle,
    primaryColor: t.primaryColor,
    accentColor: t.accentColor,
    backgroundColor: t.backgroundColor,
    textColor: t.textColor,
    fontFamily: t.fontFamily,
    photoPlacement: t.photoPlacement,
    qrPlacement: t.qrPlacement,
    fieldsConfig: parseTemplateFieldsConfig(
      t.fieldsConfigJson,
      t.holderType === 'STAFF' ? 'STAFF' : 'STUDENT'
    ),
    backHeader: t.backHeader,
    backFooterNote: t.backFooterNote,
    showAuthoritySeal: t.showAuthoritySeal ?? true,
    authorityStampId: t.authorityStampId ?? null,
    sealPlacement: t.sealPlacement ?? 'BACK_RIGHT',
    updatedAt: t.updatedAt.toISOString(),
  };
}

export const SAFE_ID_CARD_SELECT = {
  id: true,
  schoolId: true,
  holderType: true,
  studentId: true,
  staffId: true,
  sessionId: true,
  templateId: true,
  batchId: true,
  replacedFromCardId: true,
  cardNumber: true,
  status: true,
  issuedAt: true,
  expiresAt: true,
  suspendedAt: true,
  suspendedReason: true,
  suspendedById: true,
  revokedAt: true,
  revokedReason: true,
  issuedById: true,
  revokedById: true,
  photoStorageKey: true,
  photoMimeType: true,
  verificationCount: true,
  lastVerifiedAt: true,
  authorityStampSnapshotJson: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function allocateCardNumbers(
  schoolId: string,
  schoolCode: string,
  holderType: 'STUDENT' | 'STAFF',
  count: number
): Promise<string[]> {
  const year = new Date().getFullYear();
  const cleanCode = normalizeSchoolCode(schoolCode);
  const kind = holderType === 'STUDENT' ? 'STU' : 'STF';
  const prefix = `${cleanCode}-${kind}-${year}-`;

  const existing = await prisma.idCard.findMany({
    where: {
      schoolId,
      cardNumber: { startsWith: prefix },
    },
    select: { cardNumber: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const num = Number.parseInt(row.cardNumber.slice(prefix.length), 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    out.push(`${prefix}${String(maxSeq + i).padStart(4, '0')}`);
  }
  return out;
}

export async function ensureDefaultIdCardTemplates(
  schoolId: string,
  schoolName: string
): Promise<void> {
  const existing = await prisma.idCardTemplate.findMany({
    where: { schoolId },
    select: { holderType: true },
  });
  const hasStudent = existing.some((t) => t.holderType === 'STUDENT');
  const hasStaff = existing.some((t) => t.holderType === 'STAFF');

  const toCreate: Array<{
    schoolId: string;
    holderType: string;
    name: string;
    isDefault: boolean;
    schoolName: string;
    subtitle: string;
    primaryColor: string;
    accentColor: string;
    backgroundColor: string;
    textColor: string;
    fontFamily: string;
    photoPlacement: string;
    qrPlacement: string;
    fieldsConfigJson: string;
    backHeader: string;
    backFooterNote: string;
  }> = [];

  if (!hasStudent) {
    toCreate.push({
      schoolId,
      holderType: 'STUDENT',
      name: 'Standard Student ID Card',
      isDefault: true,
      schoolName,
      subtitle: 'Official Student Identity Card',
      primaryColor: '#0d3091',
      accentColor: '#d97706',
      backgroundColor: '#ffffff',
      textColor: '#0f172a',
      fontFamily: 'SANS',
      photoPlacement: 'LEFT',
      qrPlacement: 'BACK_RIGHT',
      fieldsConfigJson: JSON.stringify(DEFAULT_STUDENT_FIELDS),
      backHeader: 'STUDENT IDENTITY VERIFICATION',
      backFooterNote: `Property of ${schoolName}. Must be carried on campus and returned upon withdrawal or graduation.`,
    });
  }

  if (!hasStaff) {
    toCreate.push({
      schoolId,
      holderType: 'STAFF',
      name: 'Standard Staff ID Card',
      isDefault: true,
      schoolName,
      subtitle: 'Official Personnel Identity Card',
      primaryColor: '#064e3b',
      accentColor: '#0d9488',
      backgroundColor: '#ffffff',
      textColor: '#0f172a',
      fontFamily: 'SANS',
      photoPlacement: 'LEFT',
      qrPlacement: 'BACK_RIGHT',
      fieldsConfigJson: JSON.stringify(DEFAULT_STAFF_FIELDS),
      backHeader: 'STAFF CREDENTIAL VERIFICATION',
      backFooterNote: `Issued by ${schoolName}. Authorised personnel credential only; non-transferable.`,
    });
  }

  if (toCreate.length > 0) {
    await prisma.idCardTemplate.createMany({ data: toCreate });
  }
}

export async function recordIdCardEvent(
  db: IdCardDbClient,
  params: {
    schoolId: string;
    cardId: string;
    eventType: string;
    reason?: string | null;
    actorId?: string | null;
    actorName: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await db.idCardEvent.create({
    data: {
      schoolId: params.schoolId,
      cardId: params.cardId,
      eventType: params.eventType,
      reason: params.reason ?? null,
      actorId: params.actorId ?? null,
      actorName: params.actorName.slice(0, 120),
      metadataJson: params.metadata ? JSON.stringify(params.metadata).slice(0, 2000) : null,
    },
  });
}

export async function deactivateHolderIdCards(
  db: IdCardDbClient,
  params: {
    schoolId: string;
    holderType: 'STUDENT' | 'STAFF';
    holderId: string;
    mode: 'REVOKE' | 'SUSPEND';
    reason: string;
    actorId?: string | null;
    actorName: string;
  }
): Promise<number> {
  const activeCards = await db.idCard.findMany({
    where: {
      schoolId: params.schoolId,
      holderType: params.holderType,
      ...(params.holderType === 'STUDENT'
        ? { studentId: params.holderId }
        : { staffId: params.holderId }),
      status: { in: ['ACTIVE', 'GENERATED', 'DRAFT'] },
    },
    select: { id: true, cardNumber: true },
  });

  if (activeCards.length === 0) return 0;

  const now = new Date();
  if (params.mode === 'REVOKE') {
    await db.idCard.updateMany({
      where: { id: { in: activeCards.map((c) => c.id) } },
      data: {
        status: 'REVOKED',
        revokedAt: now,
        revokedById: params.actorId ?? null,
        revokedReason: params.reason.slice(0, 240),
      },
    });
  } else {
    await db.idCard.updateMany({
      where: { id: { in: activeCards.map((c) => c.id) } },
      data: {
        status: 'SUSPENDED',
        suspendedAt: now,
        suspendedById: params.actorId ?? null,
        suspendedReason: params.reason.slice(0, 240),
      },
    });
  }

  for (const c of activeCards) {
    await recordIdCardEvent(db, {
      schoolId: params.schoolId,
      cardId: c.id,
      eventType: params.mode === 'REVOKE' ? 'REVOKED' : 'SUSPENDED',
      reason: params.reason,
      actorId: params.actorId,
      actorName: params.actorName,
      metadata: { automatic: true, cardNumber: c.cardNumber },
    });
  }

  return activeCards.length;
}
