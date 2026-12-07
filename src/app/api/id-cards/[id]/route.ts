import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { generateOpaqueQrToken, renderQrSvg } from '@/lib/qr-tokens';
import {
  allocateCardNumbers,
  recordIdCardEvent,
  SAFE_ID_CARD_SELECT,
} from '@/lib/id-cards';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ID_CARDS',
    moduleKey: 'ID_CARDS',
  });
  if (error) return error;

  const { id } = await context.params;
  const existing = await prisma.idCard.findFirst({
    where: { id, schoolId: session.schoolId },
    include: {
      school: { select: { code: true, idCardDefaultValidityDays: true } },
      student: { select: { id: true, firstName: true, lastName: true, regNumber: true, status: true } },
      staff: { select: { id: true, name: true, active: true } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: 'ID card not found' }, { status: 404 });
  }

  const holderLabel = existing.student
    ? `${existing.student.firstName} ${existing.student.lastName} (${existing.student.regNumber})`
    : existing.staff?.name ?? 'Staff';

  try {
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';

    if (action === 'MARK_GENERATED') {
      if (existing.status !== 'DRAFT') {
        return NextResponse.json(
          { error: 'Only DRAFT cards can be marked GENERATED.' },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          const card = await tx.idCard.update({
            where: { id: existing.id },
            data: { status: 'GENERATED' },
            select: SAFE_ID_CARD_SELECT,
          });
          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: card.id,
            eventType: 'GENERATED',
            reason: 'Card design finalized and ready for issuance',
            actorId: session.userId,
            actorName: session.name,
          });
          return card;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_GENERATED',
        targetType: 'IdCard',
        targetId: updated.id,
        summary: `Marked ID card ${updated.cardNumber} (${holderLabel}) as GENERATED`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ idCard: updated });
    }

    if (action === 'ACTIVATE' || action === 'REACTIVATE') {
      if (!['DRAFT', 'GENERATED', 'SUSPENDED'].includes(existing.status)) {
        return NextResponse.json(
          { error: `Cannot activate a ${existing.status} card. Reissue/replace revoked or replaced cards instead.` },
          { status: 400 }
        );
      }
      if (existing.expiresAt.getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'Card has expired. Renew it or replace with a new card before activating.' },
          { status: 400 }
        );
      }
      if (existing.holderType === 'STUDENT' && existing.student?.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: `Cannot activate card while student status is ${existing.student?.status ?? 'INACTIVE'}.` },
          { status: 400 }
        );
      }
      if (existing.holderType === 'STAFF' && !existing.staff?.active) {
        return NextResponse.json(
          { error: 'Cannot activate card for a suspended staff account.' },
          { status: 400 }
        );
      }

      const wasSuspended = existing.status === 'SUSPENDED';
      const updated = await prisma.$transaction(
        async (tx) => {
          const conflicting = await tx.idCard.findMany({
            where: {
              schoolId: session.schoolId,
              id: { not: existing.id },
              status: 'ACTIVE',
              ...(existing.holderType === 'STUDENT'
                ? { studentId: existing.studentId }
                : { staffId: existing.staffId }),
            },
            select: { id: true },
          });

          if (conflicting.length > 0) {
            await tx.idCard.updateMany({
              where: { id: { in: conflicting.map((c) => c.id) } },
              data: {
                status: 'REPLACED',
                revokedAt: new Date(),
                revokedById: session.userId,
                revokedReason: `Superseded when ${existing.cardNumber} was activated`,
              },
            });
          }

          const card = await tx.idCard.update({
            where: { id: existing.id },
            data: {
              status: 'ACTIVE',
              suspendedAt: null,
              suspendedReason: null,
              suspendedById: null,
            },
            select: SAFE_ID_CARD_SELECT,
          });

          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: card.id,
            eventType: wasSuspended ? 'REACTIVATED' : 'ACTIVATED',
            reason: wasSuspended ? 'Suspension lifted by administration' : 'Activated for live QR scan',
            actorId: session.userId,
            actorName: session.name,
          });

          return card;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: wasSuspended ? 'ID_CARD_REACTIVATED' : 'ID_CARD_ACTIVATED',
        targetType: 'IdCard',
        targetId: updated.id,
        summary: `${wasSuspended ? 'Reactivated' : 'Activated'} QR ID card ${updated.cardNumber} (${holderLabel})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ idCard: updated });
    }

    if (action === 'SUSPEND') {
      if (!['ACTIVE', 'GENERATED'].includes(existing.status)) {
        return NextResponse.json(
          { error: `Only ACTIVE or GENERATED cards can be suspended (current: ${existing.status}).` },
          { status: 400 }
        );
      }

      const reason =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 240)
          : 'Temporarily suspended by school administration';

      const updated = await prisma.$transaction(
        async (tx) => {
          const card = await tx.idCard.update({
            where: { id: existing.id },
            data: {
              status: 'SUSPENDED',
              suspendedAt: new Date(),
              suspendedById: session.userId,
              suspendedReason: reason,
            },
            select: SAFE_ID_CARD_SELECT,
          });
          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: card.id,
            eventType: 'SUSPENDED',
            reason,
            actorId: session.userId,
            actorName: session.name,
          });
          return card;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_SUSPENDED',
        targetType: 'IdCard',
        targetId: updated.id,
        summary: `Suspended QR ID card ${updated.cardNumber} (${holderLabel}): ${reason}`,
        metadata: { cardNumber: updated.cardNumber, reason },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ idCard: updated });
    }

    if (action === 'REVOKE') {
      const reason =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 240)
          : 'Revoked by school administration';

      if (existing.status === 'REVOKED' || existing.status === 'REPLACED') {
        return NextResponse.json(
          { error: `This ID card is already ${existing.status.toLowerCase()}.` },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          const card = await tx.idCard.update({
            where: { id: existing.id },
            data: {
              status: 'REVOKED',
              revokedAt: new Date(),
              revokedById: session.userId,
              revokedReason: reason,
            },
            select: SAFE_ID_CARD_SELECT,
          });
          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: card.id,
            eventType: 'REVOKED',
            reason,
            actorId: session.userId,
            actorName: session.name,
          });
          return card;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_REVOKED',
        targetType: 'IdCard',
        targetId: updated.id,
        summary: `Revoked QR ID card ${updated.cardNumber} (${holderLabel}): ${reason}`,
        metadata: { cardNumber: updated.cardNumber, reason },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ idCard: updated });
    }

    if (action === 'RENEW') {
      if (['REVOKED', 'REPLACED', 'SUSPENDED'].includes(existing.status)) {
        return NextResponse.json(
          {
            error: `${existing.status} cards cannot be renewed; please replace with a new QR card instead.`,
          },
          { status: 400 }
        );
      }
      if (existing.holderType === 'STUDENT' && existing.student?.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'Cannot renew an ID card for a non-active student.' },
          { status: 400 }
        );
      }
      if (existing.holderType === 'STAFF' && !existing.staff?.active) {
        return NextResponse.json(
          { error: 'Cannot renew an ID card for an inactive staff member.' },
          { status: 400 }
        );
      }

      const validityDays = existing.school.idCardDefaultValidityDays || 365;
      const defaultNext = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);
      const nextExpiresAt = body?.expiresAt ? new Date(body.expiresAt) : defaultNext;
      if (Number.isNaN(nextExpiresAt.getTime()) || nextExpiresAt.getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'New expiry date must be in the future.' },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          const card = await tx.idCard.update({
            where: { id: existing.id },
            data: {
              status: existing.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
              expiresAt: nextExpiresAt,
            },
            select: SAFE_ID_CARD_SELECT,
          });
          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: card.id,
            eventType: 'RENEWED',
            reason: `Extended expiry to ${nextExpiresAt.toISOString().slice(0, 10)}`,
            actorId: session.userId,
            actorName: session.name,
          });
          return card;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_RENEWED',
        targetType: 'IdCard',
        targetId: updated.id,
        summary: `Extended validity of ID card ${updated.cardNumber} through ${nextExpiresAt.toISOString().slice(0, 10)}`,
        metadata: { cardNumber: updated.cardNumber, expiresAt: nextExpiresAt.toISOString() },
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ idCard: updated });
    }

    if (action === 'REPLACE' || action === 'REISSUE') {
      if (existing.holderType === 'STUDENT' && existing.student?.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'Cannot replace an ID card for a non-active student.' },
          { status: 400 }
        );
      }
      if (existing.holderType === 'STAFF' && !existing.staff?.active) {
        return NextResponse.json(
          { error: 'Cannot replace an ID card for an inactive staff member.' },
          { status: 400 }
        );
      }

      const validityDays = existing.school.idCardDefaultValidityDays || 365;
      const defaultExpiry = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);
      const expiresAt = body?.expiresAt ? new Date(body.expiresAt) : defaultExpiry;
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        return NextResponse.json({ error: 'Expiry date must be in the future.' }, { status: 400 });
      }

      const [nextCardNumber] = await allocateCardNumbers(
        session.schoolId,
        existing.school.code,
        existing.holderType === 'STUDENT' ? 'STUDENT' : 'STAFF',
        1
      );
      const { rawToken, tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1id');
      const reason =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 200)
          : 'Lost, damaged, or reissued replacement ID card';

      const created = await prisma.$transaction(
        async (tx) => {
          // Ensure BOTH the selected card AND any other active card for the same holder are deactivated
          await tx.idCard.updateMany({
            where: {
              schoolId: session.schoolId,
              OR: [
                { id: existing.id },
                ...(existing.holderType === 'STUDENT'
                  ? [{ studentId: existing.studentId, status: 'ACTIVE' }]
                  : [{ staffId: existing.staffId, status: 'ACTIVE' }]),
              ],
              status: { in: ['ACTIVE', 'GENERATED', 'DRAFT', 'SUSPENDED', 'EXPIRED'] },
            },
            data: {
              status: 'REPLACED',
              revokedAt: new Date(),
              revokedById: session.userId,
              revokedReason: reason,
            },
          });

          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: existing.id,
            eventType: 'REPLACED',
            reason: `${reason} -> replaced by ${nextCardNumber}`,
            actorId: session.userId,
            actorName: session.name,
          });

          const newCard = await tx.idCard.create({
            data: {
              schoolId: session.schoolId,
              holderType: existing.holderType,
              studentId: existing.studentId,
              staffId: existing.staffId,
              sessionId: existing.sessionId,
              templateId: existing.templateId,
              replacedFromCardId: existing.id,
              cardNumber: nextCardNumber,
              tokenHash,
              tokenCiphertext,
              status: 'ACTIVE',
              expiresAt,
              issuedById: session.userId,
              photoStorageKey: existing.photoStorageKey,
              photoMimeType: existing.photoMimeType,
            },
            select: SAFE_ID_CARD_SELECT,
          });

          await recordIdCardEvent(tx, {
            schoolId: session.schoolId,
            cardId: newCard.id,
            eventType: 'ACTIVATED',
            reason: `Issued as replacement for ${existing.cardNumber} (${reason})`,
            actorId: session.userId,
            actorName: session.name,
          });

          return newCard;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_REISSUED',
        targetType: 'IdCard',
        targetId: created.id,
        summary: `Replaced ID card ${existing.cardNumber} with ${created.cardNumber} (${holderLabel}): ${reason}`,
        metadata: { previousCardNumber: existing.cardNumber, newCardNumber: created.cardNumber, reason },
        ipAddress: getRequestIp(request),
      });

      const qrSvg = await renderQrSvg(rawToken, { width: 132 });
      return NextResponse.json({ idCard: { ...created, qrSvg } }, { status: 201 });
    }

    if (action === 'RECORD_PRINT') {
      await recordIdCardEvent(prisma, {
        schoolId: session.schoolId,
        cardId: existing.id,
        eventType: 'REPRINTED',
        reason: typeof body?.reason === 'string' ? body.reason.slice(0, 140) : 'Printed / downloaded card layout',
        actorId: session.userId,
        actorName: session.name,
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_PRINTED',
        targetType: 'IdCard',
        targetId: existing.id,
        summary: `Printed or exported ID card ${existing.cardNumber} (${holderLabel})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[PATCH /api/id-cards/[id]]', err);
    return NextResponse.json({ error: 'Failed to update ID card.' }, { status: 500 });
  }
}
