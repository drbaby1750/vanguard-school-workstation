import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { hashQrToken, normalizeScannedQrInput } from '@/lib/qr-tokens';
import { deriveStaffIdentifier } from '@/lib/id-cards';
import { checkEndpointRateLimit, getClientIp } from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF'],
    { moduleKey: 'ID_CARDS' }
  );
  if (error) return error;

  const clientIp = getClientIp(request);
  const rate = checkEndpointRateLimit('verify-id-card', `${session.userId}:${clientIp}`, 60, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many ID verification attempts. Please wait ${rate.retryAfterSeconds} seconds.` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const rawQr = typeof body?.token === 'string' ? normalizeScannedQrInput(body.token) : '';
    const cardNumberInput =
      typeof body?.cardNumber === 'string' ? body.cardNumber.trim().toUpperCase() : '';

    if (!rawQr && !cardNumberInput) {
      return NextResponse.json(
        { error: 'Provide a scanned QR token or card number.' },
        { status: 400 }
      );
    }

    const tokenHash = rawQr ? hashQrToken(rawQr) : null;

    const card = await prisma.idCard.findFirst({
      where: {
        schoolId: session.schoolId,
        ...(tokenHash ? { tokenHash } : { cardNumber: cardNumberInput }),
      },
      include: {
        school: { select: { code: true } },
        session: { select: { label: true } },
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            status: true,
            isBoarder: true,
            classArm: { select: { label: true } },
          },
        },
        staff: {
          select: {
            id: true,
            name: true,
            staffCode: true,
            role: true,
            staffType: true,
            jobTitle: true,
            active: true,
            department: { select: { name: true } },
          },
        },
      },
    });

    if (!card) {
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'ID_CARD_VERIFY_FAILED',
        targetType: 'IdCard',
        targetId: cardNumberInput || 'QR_SCAN',
        summary: 'Attempted ID card verification with unrecognized QR token or card number',
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({
        valid: false,
        status: 'NOT_FOUND',
        message: 'No matching school ID card exists for this token or card number.',
      });
    }

    const now = new Date();
    const isExpired = card.expiresAt.getTime() < now.getTime();
    if ((card.status === 'ACTIVE' || card.status === 'GENERATED') && isExpired) {
      await prisma.idCard.update({
        where: { id: card.id },
        data: { status: 'EXPIRED' },
      });
    }

    type VerifyStatus =
      | 'ACTIVE'
      | 'DRAFT'
      | 'GENERATED'
      | 'SUSPENDED'
      | 'REVOKED'
      | 'REPLACED'
      | 'EXPIRED'
      | 'HOLDER_INACTIVE';

    let effectiveStatus: VerifyStatus = 'ACTIVE';
    let valid = true;
    let message = 'Verified active school ID card.';

    if (card.status === 'REPLACED') {
      effectiveStatus = 'REPLACED';
      valid = false;
      message = card.revokedReason
        ? `Replaced card (${card.revokedReason}). Present the newer replacement ID card.`
        : 'This ID card was replaced and is no longer valid.';
    } else if (card.status === 'REVOKED') {
      effectiveStatus = 'REVOKED';
      valid = false;
      message = card.revokedReason
        ? `Card revoked: ${card.revokedReason}`
        : 'This ID card has been revoked by administration.';
    } else if (card.status === 'SUSPENDED') {
      effectiveStatus = 'SUSPENDED';
      valid = false;
      message = card.suspendedReason
        ? `Card suspended: ${card.suspendedReason}`
        : 'This ID card is currently suspended.';
    } else if (card.status === 'DRAFT' || card.status === 'GENERATED') {
      effectiveStatus = card.status;
      valid = false;
      message = `Card is ${card.status.toLowerCase()} and has not been activated yet.`;
    } else if (card.status === 'EXPIRED' || isExpired) {
      effectiveStatus = 'EXPIRED';
      valid = false;
      message = `Card expired on ${card.expiresAt.toLocaleDateString()}.`;
    } else if (card.holderType === 'STUDENT' && card.student?.status !== 'ACTIVE') {
      effectiveStatus = 'HOLDER_INACTIVE';
      valid = false;
      message = `Student enrolment status is ${card.student?.status ?? 'INACTIVE'}. Card no longer active.`;
    } else if (card.holderType === 'STAFF' && !card.staff?.active) {
      effectiveStatus = 'HOLDER_INACTIVE';
      valid = false;
      message = 'Staff employment account is inactive or suspended.';
    }

    await prisma.idCard.update({
      where: { id: card.id },
      data: {
        verificationCount: { increment: 1 },
        lastVerifiedAt: now,
      },
    });

    // Strict data minimization: NEVER return medicalNotes, DOB, guardian contacts, phone, or email
    const holderSummary =
      card.holderType === 'STUDENT' && card.student
        ? {
            name: `${card.student.firstName} ${card.student.lastName}`,
            identifier: card.student.regNumber,
            groupLabel: `${card.student.classArm.label}${
              card.session?.label ? ` • ${card.session.label}` : ''
            } • ${card.student.isBoarder ? 'Boarder' : 'Day'}`,
            accountStatus: card.student.status,
          }
        : card.staff
          ? {
              name: card.staff.name,
              identifier: deriveStaffIdentifier(card.staff, card.school.code),
              groupLabel: `${card.staff.department?.name || card.staff.staffType.replace('_', ' ')} • ${
                card.staff.jobTitle || card.staff.role.replace('_', ' ')
              }`,
              accountStatus: card.staff.active ? 'ACTIVE' : 'SUSPENDED',
            }
          : null;

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: valid ? 'ID_CARD_VERIFIED' : 'ID_CARD_VERIFY_FAILED',
      targetType: 'IdCard',
      targetId: card.id,
      summary: `${valid ? 'Verified' : 'Rejected'} ID card ${card.cardNumber} (${holderSummary?.name ?? 'Unknown'}) — ${effectiveStatus}`,
      metadata: { cardNumber: card.cardNumber, status: effectiveStatus, via: rawQr ? 'QR' : 'CARD_NO' },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      valid,
      status: effectiveStatus,
      message,
      card: {
        id: card.id,
        cardNumber: card.cardNumber,
        holderType: card.holderType,
        issuedAt: card.issuedAt.toISOString(),
        expiresAt: card.expiresAt.toISOString(),
        photoUrl: card.photoStorageKey ? `/api/id-cards/${card.id}/photo` : null,
        verificationCount: card.verificationCount + 1,
        holder: holderSummary,
      },
    });
  } catch (err) {
    console.error('[POST /api/id-cards/verify]', err);
    return NextResponse.json({ error: 'Verification failed right now.' }, { status: 500 });
  }
}
