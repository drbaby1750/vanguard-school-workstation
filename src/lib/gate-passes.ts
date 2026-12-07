import { prisma } from '@/lib/prisma';
import { normalizeSchoolCode } from '@/lib/id-card-constants';
import { renderQrSvg, unsealQrToken } from '@/lib/qr-tokens';
import {
  CATEGORY_LABELS,
  DEFAULT_GATE_PASS_POLICY,
  GATE_PASS_CATEGORIES,
  GATE_PASS_STATUSES,
  formatOverdueMinutes,
  isGatePassOverdue,
  isPendingStatus,
  isStudentOutStatus,
  parseGatePassPolicy,
  type GatePassCategory,
  type GatePassPolicyConfig,
  type GatePassStatus,
} from '@/lib/gate-pass-constants';

export {
  CATEGORY_LABELS,
  DEFAULT_GATE_PASS_POLICY,
  GATE_PASS_CATEGORIES,
  GATE_PASS_STATUSES,
  formatOverdueMinutes,
  isGatePassOverdue,
  isPendingStatus,
  isStudentOutStatus,
  parseGatePassPolicy,
  type GatePassCategory,
  type GatePassPolicyConfig,
  type GatePassStatus,
};

export async function expireStaleGatePasses(schoolId: string): Promise<void> {
  const now = new Date();
  await prisma.gatePass.updateMany({
    where: {
      schoolId,
      status: 'APPROVED',
      validUntil: { lt: now },
    },
    data: { status: 'EXPIRED' },
  });
}

export async function allocateGatePassNumbers(
  schoolId: string,
  schoolCode: string,
  count = 1
): Promise<string[]> {
  const year = new Date().getFullYear();
  const cleanCode = normalizeSchoolCode(schoolCode);
  const prefix = `${cleanCode}-GP-${year}-`;

  const existing = await prisma.gatePass.findMany({
    where: { schoolId, passNumber: { startsWith: prefix } },
    select: { passNumber: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const num = Number.parseInt(row.passNumber.slice(prefix.length), 10);
    if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
  }

  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    out.push(`${prefix}${String(maxSeq + i).padStart(4, '0')}`);
  }
  return out;
}

export type GatePassDbClient = Pick<typeof prisma, 'gatePass' | 'gatePassEvent'>;

export async function recordGatePassEvent(
  db: GatePassDbClient,
  params: {
    schoolId: string;
    gatePassId: string;
    eventType: string;
    fromStatus?: string | null;
    toStatus: string;
    reason?: string | null;
    actorId?: string | null;
    actorName: string;
    actorRole: string;
  }
): Promise<void> {
  await db.gatePassEvent.create({
    data: {
      schoolId: params.schoolId,
      gatePassId: params.gatePassId,
      eventType: params.eventType,
      fromStatus: params.fromStatus ?? null,
      toStatus: params.toStatus,
      reason: params.reason ?? null,
      actorId: params.actorId ?? null,
      actorName: params.actorName.slice(0, 120),
      actorRole: params.actorRole.slice(0, 40),
    },
  });
}

export const GATE_PASS_STAFF_SELECT = {
  id: true,
  schoolId: true,
  studentId: true,
  sessionId: true,
  exeatId: true,
  passNumber: true,
  tokenCiphertext: true,
  category: true,
  reason: true,
  additionalDetails: true,
  destination: true,
  expectsReturn: true,
  validFrom: true,
  validUntil: true,
  expectedReturnAt: true,
  status: true,
  requestedByRole: true,
  requestedByStaffId: true,
  requestedByGuardianId: true,
  requiresGuardianAuth: true,
  guardianAuthorized: true,
  guardianAuthorizedAt: true,
  guardianDeclined: true,
  guardianDeclinedAt: true,
  authorizingGuardianId: true,
  guardianAuthNote: true,
  guardianConsentWaived: true,
  consentWaiverReason: true,
  consentWaivedById: true,
  consentWaivedAt: true,
  pickupPersonName: true,
  pickupPersonPhone: true,
  infoRequestedNote: true,
  infoRequestedAt: true,
  approvedById: true,
  approvedAt: true,
  decisionComment: true,
  rejectedById: true,
  rejectedAt: true,
  rejectionReason: true,
  revokedById: true,
  revokedAt: true,
  revocationReason: true,
  internalSecurityNotes: true,
  followUpNotes: true,
  followUpUpdatedAt: true,
  departedAt: true,
  checkedOutById: true,
  returnedAt: true,
  checkedInById: true,
  createdAt: true,
  updatedAt: true,
  session: { select: { id: true, label: true } },
  student: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      regNumber: true,
      isBoarder: true,
      status: true,
      classArmId: true,
      classArm: { select: { id: true, label: true } },
      hostelAssignment: { select: { house: { select: { id: true, name: true } } } },
      guardians: {
        select: {
          guardian: { select: { id: true, name: true, phone: true, active: true } },
        },
      },
      idCards: {
        where: { photoStorageKey: { not: null } },
        orderBy: { issuedAt: 'desc' as const },
        take: 1,
        select: { id: true },
      },
    },
  },
  requestedByStaff: { select: { id: true, name: true, role: true } },
  requestedByGuardian: { select: { id: true, name: true, phone: true } },
  authorizingGuardian: { select: { id: true, name: true, phone: true } },
  approvedBy: { select: { id: true, name: true, role: true } },
  rejectedBy: { select: { id: true, name: true } },
  consentWaivedBy: { select: { id: true, name: true } },
  revokedBy: { select: { id: true, name: true } },
  checkedOutBy: { select: { id: true, name: true } },
  checkedInBy: { select: { id: true, name: true } },
  movementLogs: {
    orderBy: { recordedAt: 'desc' as const },
    select: {
      id: true,
      direction: true,
      checkpoint: true,
      verificationMethod: true,
      notes: true,
      correctionNote: true,
      correctedByName: true,
      correctedAt: true,
      recordedAt: true,
      recordedBy: { select: { id: true, name: true } },
    },
  },
  events: {
    orderBy: { createdAt: 'desc' as const },
    take: 25,
    select: {
      id: true,
      eventType: true,
      fromStatus: true,
      toStatus: true,
      reason: true,
      actorName: true,
      actorRole: true,
      createdAt: true,
    },
  },
  notifications: {
    orderBy: { sentAt: 'desc' as const },
    take: 20,
    select: {
      id: true,
      eventKey: true,
      recipientName: true,
      recipientRole: true,
      channel: true,
      status: true,
      sentAt: true,
    },
  },
} as const;

export async function renderGatePassQrSvgSafe(
  status: string,
  tokenCiphertext: string | null
): Promise<string | null> {
  if (!tokenCiphertext) return null;
  if (status !== 'APPROVED' && !isStudentOutStatus(status)) return null;
  try {
    const raw = unsealQrToken(tokenCiphertext);
    return await renderQrSvg(raw, { width: 144 });
  } catch {
    return null;
  }
}

export async function serializeGatePass<
  T extends {
    id: string;
    status: string;
    expectsReturn: boolean;
    expectedReturnAt: Date | null;
    returnedAt: Date | null;
    tokenCiphertext?: string | null;
    internalSecurityNotes?: string | null;
    student?: {
      idCards?: Array<{ id: string }>;
      guardians?: Array<{ guardian: { id: string; name: string; phone: string; active: boolean } }>;
    };
  }
>(pass: T, options: { forParent?: boolean; minimalForGate?: boolean; includeQr?: boolean } = {}) {
  const { tokenCiphertext, internalSecurityNotes, student, ...rest } = pass;
  const qrSvg =
    options.includeQr !== false
      ? await renderGatePassQrSvgSafe(pass.status, tokenCiphertext ?? null)
      : null;

  const hasPhoto = Boolean(student?.idCards && student.idCards.length > 0);
  const studentPhotoUrl = hasPhoto ? `/api/gate-passes/${pass.id}/student-photo` : null;

  const isOverdue = isGatePassOverdue(pass);
  const overdueLabel = isOverdue ? formatOverdueMinutes(pass.expectedReturnAt) : null;

  const cleanStudent = student
    ? (() => {
        const { idCards, guardians, ...sRest } = student;
        void idCards;
        return options.minimalForGate
          ? sRest
          : {
              ...sRest,
              guardians: guardians?.map((g) => g.guardian) ?? [],
            };
      })()
    : undefined;

  if (options.forParent || options.minimalForGate) {
    return {
      ...rest,
      student: cleanStudent,
      studentPhotoUrl,
      isOverdue,
      overdueLabel,
      qrSvg,
    };
  }

  return {
    ...rest,
    student: cleanStudent,
    studentPhotoUrl,
    internalSecurityNotes: internalSecurityNotes ?? null,
    isOverdue,
    overdueLabel,
    qrSvg,
  };
}
