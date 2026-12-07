import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { hashQrToken, normalizeScannedQrInput } from '@/lib/qr-tokens';
import { formatDisplayDateTime, getStatusLabel } from '@/lib/ui-badges';
import { checkEndpointRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  GATE_PASS_STAFF_SELECT,
  isPendingStatus,
  isStudentOutStatus,
  parseGatePassPolicy,
  recordGatePassEvent,
  serializeGatePass,
} from '@/lib/gate-passes';
import {
  dispatchGatePassNotifications,
  getLinkedGuardianRecipients,
} from '@/lib/gate-pass-notifications';

interface ExecuteMovementParams {
  schoolId: string;
  passId: string;
  passNumber: string;
  studentId: string;
  studentName: string;
  studentRegNumber: string;
  direction: 'OUT' | 'IN';
  checkpoint: string;
  method: 'QR_SCAN' | 'PASS_NUMBER';
  notes: string | null;
  now: Date;
  actor: { userId: string; name: string; role: string };
  ipAddress: string | null;
  notifyGuardians: boolean;
}

async function executeGateMovement(params: ExecuteMovementParams): Promise<NextResponse> {
  const isOut = params.direction === 'OUT';
  const whereClause = isOut
    ? { id: params.passId, status: 'APPROVED' }
    : {
        id: params.passId,
        status: { in: ['USED_FOR_DEPARTURE', 'CHECKED_OUT'] },
        returnedAt: null,
      };
  const updateData = isOut
    ? {
        status: 'USED_FOR_DEPARTURE',
        departedAt: params.now,
        checkedOutById: params.actor.userId,
      }
    : {
        status: 'RETURNED',
        returnedAt: params.now,
        checkedInById: params.actor.userId,
      };

  const claimed = await prisma.$transaction(
    async (tx) => {
      const updated = await tx.gatePass.updateMany({
        where: whereClause,
        data: updateData,
      });
      if (updated.count !== 1) return false;

      await tx.gateMovementLog.create({
        data: {
          schoolId: params.schoolId,
          gatePassId: params.passId,
          studentId: params.studentId,
          direction: params.direction,
          checkpoint: params.checkpoint,
          verificationMethod: params.method,
          notes: params.notes,
          recordedById: params.actor.userId,
          recordedAt: params.now,
        },
      });

      await recordGatePassEvent(tx, {
        schoolId: params.schoolId,
        gatePassId: params.passId,
        eventType: isOut ? 'DEPARTED' : 'RETURNED',
        fromStatus: isOut ? 'APPROVED' : 'USED_FOR_DEPARTURE',
        toStatus: isOut ? 'USED_FOR_DEPARTURE' : 'RETURNED',
        reason: `${isOut ? 'Checked out' : 'Checked in'} at ${params.checkpoint}${params.notes ? ` (${params.notes})` : ''}`,
        actorId: params.actor.userId,
        actorName: params.actor.name,
        actorRole: params.actor.role,
      });

      return true;
    },
    { maxWait: 10000, timeout: 20000 }
  );

  if (!claimed) {
    return NextResponse.json(
      {
        error: isOut
          ? 'Gate pass was already used or updated concurrently.'
          : 'Student return was already recorded concurrently.',
      },
      { status: 409 }
    );
  }

  const result = await prisma.gatePass.findUnique({
    where: { id: params.passId },
    select: GATE_PASS_STAFF_SELECT,
  });
  if (!result) {
    return NextResponse.json({ error: 'Gate pass not found.' }, { status: 404 });
  }

  await recordAuditLog({
    schoolId: params.schoolId,
    actorId: params.actor.userId,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    action: isOut ? 'GATE_STUDENT_DEPARTURE' : 'GATE_STUDENT_RETURN',
    targetType: 'GatePass',
    targetId: result.id,
    summary: `Recorded ${isOut ? 'departure' : 'return'} of ${params.studentName} (${params.studentRegNumber}) on pass ${result.passNumber} at ${params.checkpoint}`,
    metadata: {
      passNumber: result.passNumber,
      studentId: params.studentId,
      checkpoint: params.checkpoint,
      verificationMethod: params.method,
    },
    ipAddress: params.ipAddress,
  });

  if (params.notifyGuardians) {
    const guardians = await getLinkedGuardianRecipients(params.studentId);
    await dispatchGatePassNotifications({
      schoolId: params.schoolId,
      gatePassId: result.id,
      eventKey: isOut ? 'DEPARTED' : 'RETURNED',
      studentId: params.studentId,
      subject: `${isOut ? 'Student Departed School' : 'Student Returned to School'}: ${params.studentName}`,
      body: `${params.studentName} (${params.studentRegNumber}) was verified at ${params.checkpoint} (${params.passNumber}) and ${isOut ? 'left campus' : 'returned to school'} at ${params.now.toLocaleString()}.`,
      sender: { id: params.actor.userId, name: params.actor.name, role: params.actor.role },
      recipients: guardians,
    });
  }

  return NextResponse.json({
    ok: true,
    gatePass: await serializeGatePass(result, { minimalForGate: true, includeQr: false }),
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_GATE_PASSES')) {
    return NextResponse.json(
      { error: 'You do not have permission to scan or verify gate passes.' },
      { status: 403 }
    );
  }

  const clientIp = getClientIp(request);
  const rate = checkEndpointRateLimit('verify-gate-pass', `${session.userId}:${clientIp}`, 60, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many gate pass checks. Please wait ${rate.retryAfterSeconds} seconds.` },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'VERIFY';
    const rawQr = typeof body.token === 'string' ? normalizeScannedQrInput(body.token) : '';
    const passNumberInput =
      typeof body.passNumber === 'string' ? body.passNumber.trim().toUpperCase() : '';
    const gatePassIdInput =
      typeof body.gatePassId === 'string' ? body.gatePassId.trim() : '';
    const checkpoint =
      typeof body.checkpoint === 'string' && body.checkpoint.trim()
        ? body.checkpoint.trim().slice(0, 80)
        : 'Main Gate';
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 240)
        : null;

    if (!rawQr && !passNumberInput && !gatePassIdInput) {
      return NextResponse.json(
        { error: 'Provide a scanned QR gate pass token or pass number.' },
        { status: 400 }
      );
    }

    // Security Guard: ID cards verify identity ONLY and NEVER authorize student departure
    const tokenHash = rawQr ? hashQrToken(rawQr) : null;
    if (rawQr.startsWith('vsw1id.') || tokenHash || passNumberInput) {
      const matchedIdCard = await prisma.idCard.findFirst({
        where: {
          schoolId: session.schoolId,
          OR: [
            ...(tokenHash ? [{ tokenHash }] : []),
            ...(passNumberInput ? [{ cardNumber: passNumberInput }] : []),
          ],
        },
        select: { id: true, cardNumber: true },
      });

      if (rawQr.startsWith('vsw1id.') || matchedIdCard) {
        await recordAuditLog({
          schoolId: session.schoolId,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          action: 'GATE_PASS_VERIFY_REJECTED',
          targetType: 'GatePass',
          targetId: matchedIdCard?.cardNumber || 'ID_CARD_SCAN',
          summary: `Blocked gate action using ID card ${matchedIdCard?.cardNumber ?? ''} — ID cards cannot authorise student departure`,
          ipAddress: getRequestIp(request),
        });

        const msg =
          'ID cards verify identity only and do NOT authorise student departure. Scan an approved active Gate Pass.';
        if (action === 'CHECK_OUT' || action === 'CHECK_IN') {
          return NextResponse.json({ error: msg, code: 'ID_CARD_NOT_GATE_PASS' }, { status: 403 });
        }
        return NextResponse.json({
          valid: false,
          outcome: 'ID_CARD_ONLY',
          status: 'ID_CARD_ONLY',
          message: msg,
        });
      }
    }

    const pass = await prisma.gatePass.findFirst({
      where: {
        schoolId: session.schoolId,
        ...(gatePassIdInput
          ? { id: gatePassIdInput }
          : tokenHash
            ? { tokenHash }
            : { passNumber: passNumberInput }),
      },
      select: {
        ...GATE_PASS_STAFF_SELECT,
        school: { select: { gatePassPolicyJson: true } },
      },
    });

    if (!pass) {
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_VERIFY_REJECTED',
        targetType: 'GatePass',
        targetId: passNumberInput || gatePassIdInput || 'UNKNOWN_QR',
        summary: 'Gate pass check failed: invalid QR token or pass reference',
        ipAddress: getRequestIp(request),
      });

      if (action === 'CHECK_OUT' || action === 'CHECK_IN') {
        return NextResponse.json({ error: 'Gate pass not found.' }, { status: 404 });
      }
      return NextResponse.json({
        valid: false,
        outcome: 'INVALID',
        status: 'NOT_FOUND',
        message: 'Invalid or unrecognised QR token or gate pass reference.',
      });
    }

    const now = new Date();
    const isWindowExpired =
      pass.status === 'APPROVED' && pass.validUntil.getTime() < now.getTime();
    if (isWindowExpired) {
      await prisma.$transaction(
        async (tx) => {
          await tx.gatePass.update({
            where: { id: pass.id },
            data: { status: 'EXPIRED' },
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: pass.id,
            eventType: 'EXPIRED',
            fromStatus: 'APPROVED',
            toStatus: 'EXPIRED',
            reason: 'Validity window elapsed before departure',
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );
      pass.status = 'EXPIRED';
    }

    const serializedPass = await serializeGatePass(pass, {
      minimalForGate: session.role !== 'ADMIN',
      includeQr: false,
    });

    if (action === 'VERIFY') {
      if (pass.student.status !== 'ACTIVE') {
        return NextResponse.json({
          valid: false,
          outcome: 'STUDENT_INACTIVE',
          status: 'STUDENT_INACTIVE',
          message: `Student enrolment status is ${getStatusLabel(pass.student.status).toLowerCase()}. Departure blocked.`,
          canCheckOut: false,
          canCheckIn: false,
          gatePass: serializedPass,
        });
      }

      if (pass.status === 'DRAFT' || isPendingStatus(pass.status)) {
        return NextResponse.json({
          valid: false,
          outcome: 'AWAITING_APPROVAL',
          status: pass.status === 'DRAFT' ? 'AWAITING_APPROVAL' : 'PENDING_APPROVAL',
          message:
            pass.status === 'PENDING_PARENT_AUTHORIZATION'
              ? 'Awaiting parent consent and school approval.'
              : 'Gate pass is still awaiting school administrator approval.',
          canCheckOut: false,
          canCheckIn: false,
          gatePass: serializedPass,
        });
      }

      if (pass.status === 'REVOKED' || pass.status === 'CANCELLED' || pass.status === 'REJECTED' || pass.status === 'EXPIRED') {
        return NextResponse.json({
          valid: false,
          outcome: pass.status,
          status: pass.status,
          message: `Gate pass is ${getStatusLabel(pass.status).toLowerCase()} and invalid for departure.`,
          canCheckOut: false,
          canCheckIn: false,
          gatePass: serializedPass,
        });
      }

      if (pass.status === 'APPROVED') {
        if (pass.validFrom.getTime() > now.getTime()) {
          return NextResponse.json({
            valid: false,
            outcome: 'NOT_YET_VALID',
            status: 'NOT_YET_VALID',
            message: `Gate pass window starts at ${formatDisplayDateTime(pass.validFrom)}.`,
            canCheckOut: false,
            canCheckIn: false,
            gatePass: serializedPass,
          });
        }

        return NextResponse.json({
          valid: true,
          outcome: 'VALID_APPROVED',
          status: 'APPROVED',
          message: 'Valid gate pass. Confirm student identity before recording departure.',
          canCheckOut: true,
          canCheckIn: false,
          gatePass: serializedPass,
        });
      }

      if (isStudentOutStatus(pass.status)) {
        return NextResponse.json({
          valid: true,
          outcome: 'ALREADY_USED',
          status: 'USED_FOR_DEPARTURE',
          message: 'Pass already used for departure. Confirm student return below once back on campus.',
          canCheckOut: false,
          canCheckIn: true,
          gatePass: serializedPass,
        });
      }

      return NextResponse.json({
        valid: false,
        outcome: 'ALREADY_USED',
        status: 'RETURNED',
        message: 'Student already departed and returned on this gate pass.',
        canCheckOut: false,
        canCheckIn: false,
        gatePass: serializedPass,
      });
    }

    const policy = parseGatePassPolicy(pass.school?.gatePassPolicyJson);
    const method: 'QR_SCAN' | 'PASS_NUMBER' = tokenHash ? 'QR_SCAN' : 'PASS_NUMBER';

    if (action === 'CHECK_OUT') {
      if (pass.student.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: `Cannot check out student with status ${pass.student.status}.` },
          { status: 400 }
        );
      }
      if (pass.status !== 'APPROVED') {
        return NextResponse.json(
          {
            error: isStudentOutStatus(pass.status)
              ? 'Student has already checked out on this pass; reuse blocked.'
              : `Departure requires an approved active gate pass (current status: ${getStatusLabel(pass.status).toLowerCase()}).`,
          },
          { status: 400 }
        );
      }
      if (pass.validFrom.getTime() > now.getTime()) {
        return NextResponse.json(
          { error: `Gate pass window starts at ${formatDisplayDateTime(pass.validFrom)}.` },
          { status: 400 }
        );
      }

      return executeGateMovement({
        schoolId: session.schoolId,
        passId: pass.id,
        passNumber: pass.passNumber,
        studentId: pass.studentId,
        studentName: `${pass.student.firstName} ${pass.student.lastName}`,
        studentRegNumber: pass.student.regNumber,
        direction: 'OUT',
        checkpoint,
        method,
        notes,
        now,
        actor: { userId: session.userId, name: session.name, role: session.role },
        ipAddress: getRequestIp(request),
        notifyGuardians: policy.notifyGuardiansOnDeparture,
      });
    }

    if (action === 'CHECK_IN') {
      if (!isStudentOutStatus(pass.status) || pass.returnedAt) {
        return NextResponse.json(
          {
            error: `Return can only be recorded after departure (current status: ${pass.status}).`,
          },
          { status: 400 }
        );
      }

      return executeGateMovement({
        schoolId: session.schoolId,
        passId: pass.id,
        passNumber: pass.passNumber,
        studentId: pass.studentId,
        studentName: `${pass.student.firstName} ${pass.student.lastName}`,
        studentRegNumber: pass.student.regNumber,
        direction: 'IN',
        checkpoint,
        method,
        notes,
        now,
        actor: { userId: session.userId, name: session.name, role: session.role },
        ipAddress: getRequestIp(request),
        notifyGuardians: policy.notifyGuardiansOnReturn,
      });
    }

    return NextResponse.json({ error: 'Unsupported gate verification action.' }, { status: 400 });
  } catch (err) {
    console.error('[POST /api/gate-passes/verify]', err);
    return NextResponse.json({ error: 'Gate verification failed.' }, { status: 500 });
  }
}
