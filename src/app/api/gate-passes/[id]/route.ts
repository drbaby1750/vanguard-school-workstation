import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { generateOpaqueQrToken } from '@/lib/qr-tokens';
import {
  GATE_PASS_STAFF_SELECT,
  isGatePassOverdue,
  parseGatePassPolicy,
  recordGatePassEvent,
  serializeGatePass,
} from '@/lib/gate-passes';
import {
  dispatchGatePassNotifications,
  getGatePassAdminRecipients,
  getLinkedGuardianRecipients,
} from '@/lib/gate-pass-notifications';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  const { id } = await context.params;
  const pass = await prisma.gatePass.findFirst({
    where: { id, schoolId: session.schoolId },
    select: {
      id: true,
      schoolId: true,
      studentId: true,
      passNumber: true,
      status: true,
      reason: true,
      additionalDetails: true,
      expectsReturn: true,
      expectedReturnAt: true,
      returnedAt: true,
      validUntil: true,
      requestedByStaffId: true,
      requestedByGuardianId: true,
      requiresGuardianAuth: true,
      guardianAuthorized: true,
      approvedById: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          status: true,
          classArm: { select: { label: true } },
        },
      },
      school: { select: { gatePassPolicyJson: true } },
    },
  });

  if (!pass) {
    return NextResponse.json({ error: 'Gate pass not found.' }, { status: 404 });
  }

  const studentLabel = `${pass.student.firstName} ${pass.student.lastName} (${pass.student.regNumber})`;
  const isAuthorizedAdmin =
    session.role === 'ADMIN' && hasPermission(session, 'MANAGE_GATE_PASSES');
  const isRequester =
    (session.role === 'PARENT' && pass.requestedByGuardianId === session.userId) ||
    (session.role !== 'PARENT' && pass.requestedByStaffId === session.userId);

  const verifyLinkedGuardian = async () => {
    const linked = await prisma.studentGuardian.findUnique({
      where: {
        studentId_guardianId: {
          studentId: pass.studentId,
          guardianId: session.userId,
        },
      },
    });
    return Boolean(linked);
  };

  try {
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';

    if (action === 'SUBMIT_DRAFT') {
      if (!isAuthorizedAdmin && !isRequester) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (pass.status !== 'DRAFT') {
        return NextResponse.json(
          { error: `Only DRAFT requests can be submitted (current: ${pass.status}).` },
          { status: 400 }
        );
      }
      if (session.role === 'PARENT' && !(await verifyLinkedGuardian())) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const nextStatus =
        pass.requiresGuardianAuth && !pass.guardianAuthorized && session.role !== 'PARENT'
          ? 'PENDING_PARENT_AUTHORIZATION'
          : 'PENDING_SCHOOL_APPROVAL';

      const updated = await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.gatePass.updateMany({
            where: { id: pass.id, status: 'DRAFT' },
            data: {
              status: nextStatus,
              ...(session.role === 'PARENT'
                ? {
                    guardianAuthorized: true,
                    guardianAuthorizedAt: new Date(),
                    authorizingGuardianId: session.userId,
                    guardianAuthNote: 'Authorized upon submission by guardian',
                  }
                : {}),
            },
          });
          if (claimed.count !== 1) return null;

          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: pass.id,
            eventType: 'REQUEST_SUBMITTED',
            fromStatus: 'DRAFT',
            toStatus: nextStatus,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return tx.gatePass.findUnique({ where: { id: pass.id }, select: GATE_PASS_STAFF_SELECT });
        },
        { maxWait: 10000, timeout: 20000 }
      );
      if (!updated) {
        return NextResponse.json({ error: 'Draft state changed concurrently.' }, { status: 409 });
      }

      const [admins, guardians] = await Promise.all([
        getGatePassAdminRecipients(session.schoolId),
        getLinkedGuardianRecipients(pass.studentId),
      ]);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: pass.id,
        eventKey:
          nextStatus === 'PENDING_PARENT_AUTHORIZATION'
            ? 'PARENT_AUTH_REQUIRED'
            : 'REQUEST_SUBMITTED',
        studentId: pass.studentId,
        subject: `Gate Pass Request ${updated.passNumber} (${studentLabel})`,
        body: `Gate pass ${updated.passNumber} for ${studentLabel} was submitted and requires ${nextStatus === 'PENDING_PARENT_AUTHORIZATION' ? 'parental authorization' : 'school review'}.`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: nextStatus === 'PENDING_PARENT_AUTHORIZATION' ? guardians : admins,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, {
          forParent: session.role === 'PARENT',
          includeQr: false,
        }),
      });
    }

    if (action === 'AUTHORIZE_GUARDIAN') {
      if (session.role === 'PARENT') {
        if (!(await verifyLinkedGuardian())) {
          return NextResponse.json(
            { error: 'You do not have access to this student.' },
            { status: 403 }
          );
        }
      } else if (!isAuthorizedAdmin) {
        return NextResponse.json(
          { error: 'Only linked parents or authorised administrators can record parent consent.' },
          { status: 403 }
        );
      }

      if (['REJECTED', 'CANCELLED', 'REVOKED', 'RETURNED', 'EXPIRED'].includes(pass.status)) {
        return NextResponse.json(
          {
            error: `Cannot record parent consent for a ${pass.status.toLowerCase().replace(/_/g, ' ')} gate pass.`,
          },
          { status: 400 }
        );
      }

      let authorizingGuardianId: string | null = session.role === 'PARENT' ? session.userId : null;
      if (
        session.role === 'ADMIN' &&
        typeof body?.authorizingGuardianId === 'string' &&
        body.authorizingGuardianId.trim()
      ) {
        const linked = await prisma.studentGuardian.findUnique({
          where: {
            studentId_guardianId: {
              studentId: pass.studentId,
              guardianId: body.authorizingGuardianId.trim(),
            },
          },
        });
        if (!linked) {
          return NextResponse.json(
            { error: 'Selected parent is not linked to this student.' },
            { status: 400 }
          );
        }
        authorizingGuardianId = linked.guardianId;
      }

      const authNote =
        typeof body?.guardianAuthNote === 'string' && body.guardianAuthNote.trim()
          ? body.guardianAuthNote.trim().slice(0, 240)
          : session.role === 'PARENT'
            ? 'Authorized by guardian in Parent Portal'
            : 'Guardian authorization verified by school admin';

      const pickupPersonName =
        typeof body?.pickupPersonName === 'string' && body.pickupPersonName.trim()
          ? body.pickupPersonName.trim().slice(0, 120)
          : undefined;
      const pickupPersonPhone =
        typeof body?.pickupPersonPhone === 'string' && body.pickupPersonPhone.trim()
          ? body.pickupPersonPhone.trim().slice(0, 40)
          : undefined;

      const nextStatus =
        pass.status === 'PENDING_PARENT_AUTHORIZATION' || pass.status === 'PENDING'
          ? 'PENDING_SCHOOL_APPROVAL'
          : pass.status;

      const updated = await prisma.$transaction(
        async (tx) => {
          const row = await tx.gatePass.update({
            where: { id: pass.id },
            data: {
              status: nextStatus,
              guardianAuthorized: true,
              guardianAuthorizedAt: new Date(),
              guardianDeclined: false,
              guardianDeclinedAt: null,
              authorizingGuardianId,
              guardianAuthNote: authNote,
              ...(pickupPersonName !== undefined ? { pickupPersonName } : {}),
              ...(pickupPersonPhone !== undefined ? { pickupPersonPhone } : {}),
            },
            select: GATE_PASS_STAFF_SELECT,
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: row.id,
            eventType: 'PARENT_APPROVED',
            fromStatus: pass.status,
            toStatus: nextStatus,
            reason: authNote,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return row;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_GUARDIAN_AUTHORIZED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `Recorded guardian authorization on gate pass ${updated.passNumber} for ${studentLabel}`,
        metadata: { passNumber: updated.passNumber, authNote },
        ipAddress: getRequestIp(request),
      });

      const admins = await getGatePassAdminRecipients(session.schoolId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: 'PARENT_APPROVED',
        studentId: pass.studentId,
        subject: `Guardian Authorized ${updated.passNumber} (${studentLabel})`,
        body: `${session.name} authorized departure for ${studentLabel} on gate pass ${updated.passNumber}. Ready for school approval.`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: admins,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, {
          forParent: session.role === 'PARENT',
          includeQr: true,
        }),
      });
    }

    if (action === 'DECLINE_GUARDIAN') {
      if (session.role !== 'PARENT') {
        return NextResponse.json(
          { error: 'Only a linked parent can decline consent.' },
          { status: 403 }
        );
      }
      if (!(await verifyLinkedGuardian())) {
        return NextResponse.json(
          { error: 'You do not have access to this student.' },
          { status: 403 }
        );
      }
      if (
        !['DRAFT', 'PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(
          pass.status
        )
      ) {
        return NextResponse.json(
          {
            error: `Cannot decline consent for a gate pass in ${pass.status.toLowerCase().replace(/_/g, ' ')} status.`,
          },
          { status: 400 }
        );
      }

      const declineReason =
        typeof body?.guardianAuthNote === 'string' && body.guardianAuthNote.trim()
          ? body.guardianAuthNote.trim().slice(0, 240)
          : typeof body?.reason === 'string' && body.reason.trim()
            ? body.reason.trim().slice(0, 240)
            : 'Guardian declined departure consent';

      const updated = await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.gatePass.updateMany({
            where: {
              id: pass.id,
              status: {
                in: ['DRAFT', 'PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'],
              },
            },
            data: {
              status: 'REJECTED',
              guardianAuthorized: false,
              guardianDeclined: true,
              guardianDeclinedAt: new Date(),
              authorizingGuardianId: session.userId,
              guardianAuthNote: declineReason,
              rejectedAt: new Date(),
              rejectionReason: `Declined by guardian (${session.name}): ${declineReason}`,
              tokenHash: null,
              tokenCiphertext: null,
            },
          });
          if (claimed.count !== 1) return null;

          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: pass.id,
            eventType: 'PARENT_DECLINED',
            fromStatus: pass.status,
            toStatus: 'REJECTED',
            reason: declineReason,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return tx.gatePass.findUnique({ where: { id: pass.id }, select: GATE_PASS_STAFF_SELECT });
        },
        { maxWait: 10000, timeout: 20000 }
      );
      if (!updated) {
        return NextResponse.json({ error: 'Gate pass was updated concurrently.' }, { status: 409 });
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_GUARDIAN_DECLINED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `Guardian ${session.name} declined consent for gate pass ${updated.passNumber} (${studentLabel}): ${declineReason}`,
        metadata: { passNumber: updated.passNumber, declineReason },
        ipAddress: getRequestIp(request),
      });

      const admins = await getGatePassAdminRecipients(session.schoolId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: 'PARENT_DECLINED',
        studentId: pass.studentId,
        subject: `Guardian Declined Gate Pass ${updated.passNumber} (${studentLabel})`,
        body: `Parent/guardian ${session.name} declined departure consent for ${studentLabel}. Reason: ${declineReason}.`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: admins,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, { forParent: true, includeQr: false }),
      });
    }

    if (action === 'REQUEST_INFO') {
      if (!isAuthorizedAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!['PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(pass.status)) {
        return NextResponse.json(
          { error: 'Additional information can only be requested on pending gate passes.' },
          { status: 400 }
        );
      }
      const note =
        typeof body?.infoRequestedNote === 'string' && body.infoRequestedNote.trim()
          ? body.infoRequestedNote.trim().slice(0, 300)
          : 'Please confirm pickup person details or supporting explanation.';

      const updated = await prisma.$transaction(
        async (tx) => {
          const row = await tx.gatePass.update({
            where: { id: pass.id },
            data: { infoRequestedNote: note, infoRequestedAt: new Date() },
            select: GATE_PASS_STAFF_SELECT,
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: row.id,
            eventType: 'INFO_REQUESTED',
            fromStatus: pass.status,
            toStatus: pass.status,
            reason: note,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return row;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_INFO_REQUESTED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `Requested additional info on ${updated.passNumber} (${studentLabel}): ${note}`,
        ipAddress: getRequestIp(request),
      });

      const guardians = await getLinkedGuardianRecipients(pass.studentId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: 'INFO_REQUESTED',
        studentId: pass.studentId,
        subject: `More Info Needed: Gate Pass ${updated.passNumber} (${studentLabel})`,
        body: `School administration requested clarification before reviewing gate pass ${updated.passNumber}: ${note}`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: guardians,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, { includeQr: false }),
      });
    }

    if (action === 'PROVIDE_INFO') {
      const canReply = isAuthorizedAdmin || isRequester || (session.role === 'PARENT' && (await verifyLinkedGuardian()));
      if (!canReply) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const reply = typeof body?.responseText === 'string' ? body.responseText.trim().slice(0, 400) : '';
      if (!reply) {
        return NextResponse.json({ error: 'Provide response details.' }, { status: 400 });
      }
      const nextDetails = [pass.additionalDetails, `[${session.name}]: ${reply}`]
        .filter(Boolean)
        .join('\n');

      const updated = await prisma.$transaction(
        async (tx) => {
          const row = await tx.gatePass.update({
            where: { id: pass.id },
            data: { additionalDetails: nextDetails.slice(0, 1200) },
            select: GATE_PASS_STAFF_SELECT,
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: row.id,
            eventType: 'INFO_PROVIDED',
            fromStatus: pass.status,
            toStatus: pass.status,
            reason: reply,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return row;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      const admins = await getGatePassAdminRecipients(session.schoolId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: `INFO_PROVIDED_${Date.now()}`,
        studentId: pass.studentId,
        subject: `Response Added on ${updated.passNumber} (${studentLabel})`,
        body: `${session.name} added requested details on ${updated.passNumber}: ${reply}`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: admins,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, {
          forParent: session.role === 'PARENT',
          includeQr: true,
        }),
      });
    }

    if (action === 'APPROVE') {
      if (!isAuthorizedAdmin) {
        return NextResponse.json(
          { error: 'You do not have permission to approve gate passes.' },
          { status: 403 }
        );
      }

      if (
        !['PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(
          pass.status
        )
      ) {
        return NextResponse.json(
          {
            error: `Only pending gate passes can be approved (current status: ${pass.status.toLowerCase().replace(/_/g, ' ')}).`,
          },
          { status: 400 }
        );
      }

      if (pass.student.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: `Cannot approve gate pass for student with status ${pass.student.status}.` },
          { status: 400 }
        );
      }

      if (pass.validUntil.getTime() <= Date.now()) {
        await prisma.gatePass.update({
          where: { id: pass.id },
          data: { status: 'EXPIRED' },
        });
        return NextResponse.json(
          { error: 'Cannot approve an expired gate pass validity window.' },
          { status: 400 }
        );
      }

      const policy = parseGatePassPolicy(pass.school?.gatePassPolicyJson);
      const needsWaiver = pass.requiresGuardianAuth && !pass.guardianAuthorized;
      let waiverReason: string | null = null;
      if (needsWaiver) {
        if (!policy.allowEmergencyAdminOverride) {
          return NextResponse.json(
            {
              error:
                'Parental authorization is mandatory for this request category before approval.',
            },
            { status: 400 }
          );
        }
        waiverReason =
          typeof body?.consentWaiverReason === 'string'
            ? body.consentWaiverReason.trim().slice(0, 300)
            : '';
        if (!waiverReason) {
          return NextResponse.json(
            {
              error:
                'Guardian consent is still pending. Either wait for parent consent or provide a documented emergency consent waiver reason.',
            },
            { status: 400 }
          );
        }
      }

      const { tokenHash, tokenCiphertext } = generateOpaqueQrToken('vsw1gp');
      const internalNotes =
        typeof body?.internalSecurityNotes === 'string' && body.internalSecurityNotes.trim()
          ? body.internalSecurityNotes.trim().slice(0, 400)
          : undefined;
      const decisionComment =
        typeof body?.decisionComment === 'string' && body.decisionComment.trim()
          ? body.decisionComment.trim().slice(0, 240)
          : undefined;

      const updated = await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.gatePass.updateMany({
            where: {
              id: pass.id,
              status: {
                in: ['PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'],
              },
            },
            data: {
              status: 'APPROVED',
              tokenHash,
              tokenCiphertext,
              approvedById: session.userId,
              approvedAt: new Date(),
              ...(decisionComment !== undefined ? { decisionComment } : {}),
              ...(internalNotes !== undefined ? { internalSecurityNotes: internalNotes } : {}),
              ...(needsWaiver && waiverReason
                ? {
                    guardianConsentWaived: true,
                    consentWaiverReason: waiverReason,
                    consentWaivedById: session.userId,
                    consentWaivedAt: new Date(),
                  }
                : {}),
            },
          });
          if (claimed.count !== 1) return null;

          if (needsWaiver && waiverReason) {
            await recordGatePassEvent(tx, {
              schoolId: session.schoolId,
              gatePassId: pass.id,
              eventType: 'CONSENT_WAIVED',
              fromStatus: pass.status,
              toStatus: 'APPROVED',
              reason: `Emergency waiver: ${waiverReason}`,
              actorId: session.userId,
              actorName: session.name,
              actorRole: session.role,
            });
          }

          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: pass.id,
            eventType: 'ADMIN_APPROVED',
            fromStatus: pass.status,
            toStatus: 'APPROVED',
            reason: decisionComment || 'Approved for QR issuance',
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });

          return tx.gatePass.findUnique({ where: { id: pass.id }, select: GATE_PASS_STAFF_SELECT });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      if (!updated) {
        return NextResponse.json(
          { error: 'This gate pass was already approved or declined concurrently.' },
          { status: 409 }
        );
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_APPROVED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `Approved QR gate pass ${updated.passNumber} for ${studentLabel}${needsWaiver ? ' [Emergency Consent Waiver]' : ''}`,
        metadata: {
          passNumber: updated.passNumber,
          studentId: pass.studentId,
          guardianConsentWaived: needsWaiver,
          consentWaiverReason: waiverReason,
        },
        ipAddress: getRequestIp(request),
      });

      if (needsWaiver && waiverReason) {
        await recordAuditLog({
          schoolId: session.schoolId,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          action: 'GATE_PASS_CONSENT_WAIVED',
          targetType: 'GatePass',
          targetId: updated.id,
          summary: `Waived parent authorization on ${updated.passNumber} (${studentLabel}): ${waiverReason}`,
          metadata: { passNumber: updated.passNumber, waiverReason },
          ipAddress: getRequestIp(request),
        });
      }

      const guardians = await getLinkedGuardianRecipients(pass.studentId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: 'ADMIN_APPROVED',
        studentId: pass.studentId,
        subject: `Gate Pass Approved: ${updated.passNumber} (${studentLabel})`,
        body: `Gate pass ${updated.passNumber} for ${studentLabel} has been approved by ${session.name}. QR pass is now available in the Parent Portal until ${updated.validUntil.toLocaleString()}.`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: guardians,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, { includeQr: true }),
      });
    }

    if (action === 'REJECT') {
      if (!isAuthorizedAdmin) {
        return NextResponse.json(
          { error: 'You do not have permission to manage gate passes.' },
          { status: 403 }
        );
      }

      const reason =
        typeof body?.rejectionReason === 'string' && body.rejectionReason.trim()
          ? body.rejectionReason.trim().slice(0, 240)
          : 'Declined by school administration';

      const updated = await prisma.$transaction(
        async (tx) => {
          const claimed = await tx.gatePass.updateMany({
            where: {
              id: pass.id,
              status: {
                in: ['DRAFT', 'PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'],
              },
            },
            data: {
              status: 'REJECTED',
              rejectedById: session.userId,
              rejectedAt: new Date(),
              rejectionReason: reason,
              tokenHash: null,
              tokenCiphertext: null,
            },
          });
          if (claimed.count !== 1) return null;

          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: pass.id,
            eventType: 'ADMIN_REJECTED',
            fromStatus: pass.status,
            toStatus: 'REJECTED',
            reason,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return tx.gatePass.findUnique({ where: { id: pass.id }, select: GATE_PASS_STAFF_SELECT });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      if (!updated) {
        return NextResponse.json(
          { error: `Only pending or draft requests can be rejected (current: ${pass.status}).` },
          { status: 400 }
        );
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_REJECTED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `Rejected gate pass request ${updated.passNumber} for ${studentLabel}: ${reason}`,
        metadata: { passNumber: updated.passNumber, reason },
        ipAddress: getRequestIp(request),
      });

      const guardians = await getLinkedGuardianRecipients(pass.studentId);
      await dispatchGatePassNotifications({
        schoolId: session.schoolId,
        gatePassId: updated.id,
        eventKey: 'ADMIN_REJECTED',
        studentId: pass.studentId,
        subject: `Gate Pass Declined: ${updated.passNumber} (${studentLabel})`,
        body: `Gate pass request ${updated.passNumber} for ${studentLabel} was declined by ${session.name}. Reason: ${reason}.`,
        sender: { id: session.userId, name: session.name, role: session.role },
        recipients: guardians,
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, { includeQr: false }),
      });
    }

    if (action === 'REVOKE' || action === 'CANCEL') {
      const isRevoke = action === 'REVOKE';
      if (isRevoke && !isAuthorizedAdmin) {
        return NextResponse.json({ error: 'Forbidden: admin permission required to revoke.' }, { status: 403 });
      }
      if (!isAuthorizedAdmin && !isRequester) {
        return NextResponse.json(
          { error: 'Forbidden: you cannot cancel this gate pass.' },
          { status: 403 }
        );
      }

      if (
        !isAuthorizedAdmin &&
        !['DRAFT', 'PENDING_PARENT_AUTHORIZATION', 'PENDING_SCHOOL_APPROVAL', 'PENDING'].includes(
          pass.status
        )
      ) {
        return NextResponse.json(
          { error: 'Only draft or pending requests can be withdrawn by the requester.' },
          { status: 400 }
        );
      }

      if (['USED_FOR_DEPARTURE', 'CHECKED_OUT', 'RETURNED'].includes(pass.status)) {
        return NextResponse.json(
          { error: 'Cannot cancel or revoke a gate pass after student departure has been recorded.' },
          { status: 400 }
        );
      }

      if (['REVOKED', 'CANCELLED', 'REJECTED'].includes(pass.status)) {
        return NextResponse.json(
          { error: `Gate pass is already ${pass.status}.` },
          { status: 400 }
        );
      }

      const reason =
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 240)
          : isRevoke
            ? 'Revoked by school administration'
            : 'Cancelled before departure';

      const targetStatus = isRevoke ? 'REVOKED' : 'CANCELLED';

      const updated = await prisma.$transaction(
        async (tx) => {
          const row = await tx.gatePass.update({
            where: { id: pass.id },
            data: {
              status: targetStatus,
              tokenHash: null,
              tokenCiphertext: null,
              ...(isRevoke
                ? { revokedById: session.userId, revokedAt: new Date(), revocationReason: reason }
                : {}),
            },
            select: GATE_PASS_STAFF_SELECT,
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: row.id,
            eventType: targetStatus,
            fromStatus: pass.status,
            toStatus: targetStatus,
            reason,
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return row;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: isRevoke ? 'GATE_PASS_REVOKED' : 'GATE_PASS_CANCELLED',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `${isRevoke ? 'Revoked' : 'Cancelled'} gate pass ${updated.passNumber} (${studentLabel}): ${reason}`,
        metadata: { passNumber: updated.passNumber, reason },
        ipAddress: getRequestIp(request),
      });

      if (isRevoke) {
        const guardians = await getLinkedGuardianRecipients(pass.studentId);
        await dispatchGatePassNotifications({
          schoolId: session.schoolId,
          gatePassId: updated.id,
          eventKey: 'REVOKED',
          studentId: pass.studentId,
          subject: `Gate Pass Revoked: ${updated.passNumber} (${studentLabel})`,
          body: `Approved gate pass ${updated.passNumber} for ${studentLabel} has been revoked (${reason}). It cannot be used for departure.`,
          sender: { id: session.userId, name: session.name, role: session.role },
          recipients: guardians,
        });
      }

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, {
          forParent: session.role === 'PARENT',
          includeQr: false,
        }),
      });
    }

    if (action === 'RECORD_FOLLOWUP') {
      if (!isAuthorizedAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const note =
        typeof body?.followUpNotes === 'string' && body.followUpNotes.trim()
          ? body.followUpNotes.trim().slice(0, 400)
          : '';
      const sendOverdueAlert = body?.notifyOverdue === true;

      if (!note && !sendOverdueAlert) {
        return NextResponse.json(
          { error: 'Enter a follow-up note or trigger overdue alert.' },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(
        async (tx) => {
          const row = await tx.gatePass.update({
            where: { id: pass.id },
            data: {
              ...(note ? { followUpNotes: note, followUpUpdatedAt: new Date() } : {}),
            },
            select: GATE_PASS_STAFF_SELECT,
          });
          await recordGatePassEvent(tx, {
            schoolId: session.schoolId,
            gatePassId: row.id,
            eventType: sendOverdueAlert ? 'OVERDUE_ALERT_SENT' : 'FOLLOW_UP_RECORDED',
            fromStatus: pass.status,
            toStatus: pass.status,
            reason: note || 'Overdue return alert dispatched',
            actorId: session.userId,
            actorName: session.name,
            actorRole: session.role,
          });
          return row;
        },
        { maxWait: 10000, timeout: 20000 }
      );

      if (sendOverdueAlert && isGatePassOverdue(pass)) {
        const [guardians, admins] = await Promise.all([
          getLinkedGuardianRecipients(pass.studentId),
          getGatePassAdminRecipients(session.schoolId),
        ]);
        await dispatchGatePassNotifications({
          schoolId: session.schoolId,
          gatePassId: pass.id,
          eventKey: 'OVERDUE',
          studentId: pass.studentId,
          subject: `OVERDUE RETURN ALERT: ${pass.passNumber} (${studentLabel})`,
          body: `${studentLabel} exited school on pass ${pass.passNumber} and was expected back by ${pass.expectedReturnAt?.toLocaleString() ?? 'N/A'}. ${note ? `Follow-up note: ${note}` : 'Please contact school administration immediately.'}`,
          sender: { id: session.userId, name: session.name, role: session.role },
          recipients: [...guardians, ...admins],
        });
      }

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: sendOverdueAlert ? 'GATE_OVERDUE_ALERT' : 'GATE_OVERDUE_FOLLOWUP',
        targetType: 'GatePass',
        targetId: updated.id,
        summary: `${sendOverdueAlert ? 'Dispatched overdue alert' : 'Recorded follow-up'} on ${updated.passNumber} (${studentLabel})${note ? `: ${note}` : ''}`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({
        gatePass: await serializeGatePass(updated, { includeQr: false }),
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[PATCH /api/gate-passes/[id]]', err);
    return NextResponse.json({ error: 'Failed to update gate pass.' }, { status: 500 });
  }
}
