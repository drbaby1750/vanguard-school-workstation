import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getTeacherClassArmIds, verifyTeacherStudentAccess } from '@/lib/teacher-guard';
import { verifyBoardingStudentAccess } from '@/lib/boarding-guard';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { generateOpaqueQrToken } from '@/lib/qr-tokens';
import {
  allocateGatePassNumbers,
  expireStaleGatePasses,
  GATE_PASS_CATEGORIES,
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

const CATEGORY_SET = new Set<string>(GATE_PASS_CATEGORIES);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_GATE_PASSES')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage gate passes.' },
      { status: 403 }
    );
  }

  await expireStaleGatePasses(session.schoolId);

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get('status')?.trim().toUpperCase() || undefined;
  const categoryFilter = searchParams.get('category')?.trim().toUpperCase() || undefined;
  const classArmId = searchParams.get('classArmId')?.trim() || undefined;
  const sessionId = searchParams.get('sessionId')?.trim() || undefined;
  const studentIdParam = searchParams.get('studentId')?.trim() || null;
  const fromRaw = searchParams.get('from')?.trim() || undefined;
  const toRaw = searchParams.get('to')?.trim() || undefined;
  const overdueOnly = searchParams.get('overdueOnly') === 'true';
  const search = searchParams.get('search')?.trim() || undefined;

  let studentScopeWhere: Record<string, unknown> = { schoolId: session.schoolId };

  if (session.role === 'PARENT') {
    const scope = await resolveParentAccessibleStudentIds(session, studentIdParam);
    if (scope.error) return scope.error;
    studentScopeWhere = { schoolId: session.schoolId, id: { in: scope.targetIds } };
  } else if (session.role === 'BOARDING_STAFF') {
    if (!session.hostelHouseId) {
      return NextResponse.json(
        { error: 'Your boarding staff account is not assigned to a boarding house.' },
        { status: 403 }
      );
    }
    studentScopeWhere = {
      schoolId: session.schoolId,
      isBoarder: true,
      hostelAssignment: { houseId: session.hostelHouseId },
    };
  } else if (session.role === 'TEACHER') {
    const armIds = await getTeacherClassArmIds(session.userId, session.schoolId);
    studentScopeWhere = {
      schoolId: session.schoolId,
      classArmId: { in: armIds },
    };
  }

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (fromRaw) {
    const d = new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
  }
  if (toRaw) {
    const d = new Date(toRaw);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      dateFilter.lte = d;
    }
  }

  const passWhere: Record<string, unknown> = {
    schoolId: session.schoolId,
    student: {
      ...studentScopeWhere,
      ...(classArmId ? { classArmId } : {}),
      ...(studentIdParam && session.role !== 'PARENT' ? { id: studentIdParam } : {}),
    },
    ...(sessionId ? { sessionId } : {}),
    ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter } : {}),
    ...(categoryFilter && CATEGORY_SET.has(categoryFilter) ? { category: categoryFilter } : {}),
    ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {}),
    ...(search
      ? {
          OR: [
            { passNumber: { contains: search, mode: 'insensitive' } },
            { reason: { contains: search, mode: 'insensitive' } },
            { destination: { contains: search, mode: 'insensitive' } },
            { student: { firstName: { contains: search, mode: 'insensitive' } } },
            { student: { lastName: { contains: search, mode: 'insensitive' } } },
            { student: { regNumber: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [schoolRow, passesRaw, movementLogs, studentsRaw, classArms, sessions, openExeats] =
    await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: {
          id: true,
          name: true,
          code: true,
          logoStorageKey: true,
          gatePassPolicyJson: true,
        },
      }),
      prisma.gatePass.findMany({
        where: passWhere,
        select: GATE_PASS_STAFF_SELECT,
        orderBy: [{ createdAt: 'desc' }],
        take: 300,
      }),
      prisma.gateMovementLog.findMany({
        where: {
          schoolId: session.schoolId,
          student: studentScopeWhere,
        },
        include: {
          gatePass: {
            select: {
              id: true,
              passNumber: true,
              category: true,
              reason: true,
              expectedReturnAt: true,
              approvedBy: { select: { name: true } },
            },
          },
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              regNumber: true,
              classArm: { select: { label: true } },
            },
          },
          recordedBy: { select: { id: true, name: true, role: true } },
        },
        orderBy: { recordedAt: 'desc' },
        take: 250,
      }),
      prisma.student.findMany({
        where: { ...studentScopeWhere, status: 'ACTIVE' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          isBoarder: true,
          classArmId: true,
          classArm: { select: { id: true, label: true } },
          guardians: {
            select: {
              guardian: { select: { id: true, name: true, phone: true, active: true } },
            },
          },
          idCards: {
            where: { photoStorageKey: { not: null } },
            orderBy: { issuedAt: 'desc' },
            take: 1,
            select: { id: true },
          },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      prisma.classArm.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true, label: true },
        orderBy: { label: 'asc' },
      }),
      prisma.academicSession.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true, label: true },
        orderBy: { label: 'desc' },
      }),
      session.role === 'ADMIN' || session.role === 'BOARDING_STAFF'
        ? prisma.exeat.findMany({
            where: {
              returnedAt: null,
              student: studentScopeWhere,
            },
            select: {
              id: true,
              studentId: true,
              requestedBy: true,
              departedAt: true,
              expectedReturnAt: true,
              student: { select: { firstName: true, lastName: true, regNumber: true } },
            },
            orderBy: { expectedReturnAt: 'asc' },
            take: 50,
          })
        : Promise.resolve([]),
    ]);

  const isParent = session.role === 'PARENT';
  const isGateMinimal = session.role !== 'ADMIN' && !isParent;
  const filteredPasses = overdueOnly
    ? passesRaw.filter((p) => isGatePassOverdue(p))
    : passesRaw;

  const passes = await Promise.all(
    filteredPasses.map((p) =>
      serializeGatePass(p, { forParent: isParent, minimalForGate: isGateMinimal, includeQr: true })
    )
  );

  const policy = parseGatePassPolicy(schoolRow?.gatePassPolicyJson);

  return NextResponse.json({
    school: schoolRow
      ? {
          id: schoolRow.id,
          name: schoolRow.name,
          code: schoolRow.code,
          hasLogo: Boolean(schoolRow.logoStorageKey),
          logoUrl: schoolRow.logoStorageKey ? '/api/school/logo' : null,
          policy,
        }
      : null,
    passes,
    movementLogs,
    students: studentsRaw.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      regNumber: s.regNumber,
      isBoarder: s.isBoarder,
      classArmId: s.classArmId,
      classArm: s.classArm,
      hasPhoto: s.idCards.length > 0,
      reusablePhotoUrl: s.idCards[0] ? `/api/id-cards/${s.idCards[0].id}/photo` : null,
      guardians: s.guardians,
    })),
    classArms,
    sessions,
    openExeats,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_GATE_PASSES')) {
    return NextResponse.json(
      { error: 'You do not have permission to manage gate passes.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
    const category =
      typeof body.category === 'string' && CATEGORY_SET.has(body.category.trim().toUpperCase())
        ? body.category.trim().toUpperCase()
        : 'MEDICAL_APPOINTMENT';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 400) : '';
    const additionalDetails =
      typeof body.additionalDetails === 'string' && body.additionalDetails.trim()
        ? body.additionalDetails.trim().slice(0, 800)
        : null;
    const destination =
      typeof body.destination === 'string' && body.destination.trim()
        ? body.destination.trim().slice(0, 200)
        : null;
    const expectsReturn = body.expectsReturn !== false;
    const validFrom = body.validFrom ? new Date(body.validFrom) : new Date();

    const schoolConfig = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, gatePassPolicyJson: true },
    });
    const policy = parseGatePassPolicy(schoolConfig?.gatePassPolicyJson);
    const defaultUntilMs = (policy.defaultValidityHours || 8) * 60 * 60 * 1000;
    const validUntil = body.validUntil
      ? new Date(body.validUntil)
      : new Date(validFrom.getTime() + defaultUntilMs);
    const expectedReturnAt = body.expectedReturnAt ? new Date(body.expectedReturnAt) : null;
    const isDraft = body.isDraft === true;

    if (!studentId || !reason) {
      return NextResponse.json(
        { error: 'Student and departure reason are required.' },
        { status: 400 }
      );
    }

    if (
      Number.isNaN(validFrom.getTime()) ||
      Number.isNaN(validUntil.getTime()) ||
      validUntil.getTime() <= validFrom.getTime()
    ) {
      return NextResponse.json(
        { error: 'Gate pass valid-until time must be after valid-from time.' },
        { status: 400 }
      );
    }

    if (expectsReturn) {
      if (!expectedReturnAt || Number.isNaN(expectedReturnAt.getTime())) {
        return NextResponse.json(
          { error: 'Expected return time is required for passes expecting return.' },
          { status: 400 }
        );
      }
      if (expectedReturnAt.getTime() <= validFrom.getTime()) {
        return NextResponse.json(
          { error: 'Expected return time must be after departure window start.' },
          { status: 400 }
        );
      }
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        status: true,
        isBoarder: true,
        classArm: { select: { label: true } },
      },
    });
    if (!student) {
      return NextResponse.json({ error: 'Student not found in your school.' }, { status: 404 });
    }
    if (student.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: `Cannot issue a gate pass for student with status ${student.status}.` },
        { status: 400 }
      );
    }

    if (session.role === 'PARENT') {
      const scope = await resolveParentAccessibleStudentIds(session, studentId);
      if (scope.error) return scope.error;
    } else if (session.role === 'TEACHER') {
      const allowed = await verifyTeacherStudentAccess(session, studentId);
      if (!allowed) {
        return NextResponse.json(
          { error: 'Forbidden: student is outside your assigned classes.' },
          { status: 403 }
        );
      }
    } else if (session.role === 'BOARDING_STAFF') {
      const guard = await verifyBoardingStudentAccess(session, studentId);
      if (!guard.allowed) {
        return NextResponse.json(
          { error: 'This student is not a boarder in your assigned boarding house.' },
          { status: guard.status === 400 ? 403 : guard.status }
        );
      }
    }

    let sessionId: string | null =
      typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null;
    if (sessionId) {
      const sess = await prisma.academicSession.findFirst({
        where: { id: sessionId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!sess) {
        return NextResponse.json({ error: 'Invalid academic session.' }, { status: 400 });
      }
    } else {
      const latestSession = await prisma.academicSession.findFirst({
        where: { schoolId: session.schoolId },
        orderBy: { label: 'desc' },
        select: { id: true },
      });
      sessionId = latestSession?.id ?? null;
    }

    const exeatId =
      typeof body.exeatId === 'string' && body.exeatId.trim() ? body.exeatId.trim() : null;
    if (exeatId) {
      const exeat = await prisma.exeat.findFirst({
        where: { id: exeatId, studentId: student.id },
        select: { id: true },
      });
      if (!exeat) {
        return NextResponse.json(
          { error: 'Linked boarding exeat does not match this student.' },
          { status: 400 }
        );
      }
    }

    const pickupPersonName =
      typeof body.pickupPersonName === 'string' && body.pickupPersonName.trim()
        ? body.pickupPersonName.trim().slice(0, 120)
        : null;
    const pickupPersonPhone =
      typeof body.pickupPersonPhone === 'string' && body.pickupPersonPhone.trim()
        ? body.pickupPersonPhone.trim().slice(0, 40)
        : null;

    const categoryMandatesParent = policy.mandatoryParentCategories.includes(category);
    const requiresGuardianAuth =
      session.role === 'ADMIN' && typeof body.requiresGuardianAuth === 'boolean'
        ? body.requiresGuardianAuth
        : categoryMandatesParent;

    let guardianAuthorized = false;
    let guardianAuthorizedAt: Date | null = null;
    let authorizingGuardianId: string | null = null;
    let guardianAuthNote: string | null = null;

    if (session.role === 'PARENT') {
      guardianAuthorized = true;
      guardianAuthorizedAt = new Date();
      authorizingGuardianId = session.userId;
      guardianAuthNote = 'Requested and authorised by parent via Parent Portal';
    } else if (session.role === 'ADMIN' && body.guardianAuthorized === true) {
      guardianAuthorized = true;
      guardianAuthorizedAt = new Date();
      if (typeof body.authorizingGuardianId === 'string' && body.authorizingGuardianId.trim()) {
        const linked = await prisma.studentGuardian.findUnique({
          where: {
            studentId_guardianId: {
              studentId: student.id,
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
      guardianAuthNote =
        typeof body.guardianAuthNote === 'string' && body.guardianAuthNote.trim()
          ? body.guardianAuthNote.trim().slice(0, 240)
          : 'Parent consent verified by school administration';
    }

    const approveImmediately =
      !isDraft &&
      session.role === 'ADMIN' &&
      hasPermission(session, 'MANAGE_GATE_PASSES') &&
      body.approveImmediately === true;

    let guardianConsentWaived = false;
    let consentWaiverReason: string | null = null;
    let consentWaivedById: string | null = null;
    let consentWaivedAt: Date | null = null;

    if (approveImmediately && requiresGuardianAuth && !guardianAuthorized) {
      if (!policy.allowEmergencyAdminOverride) {
        return NextResponse.json(
          { error: 'School policy requires prior parent consent for this category.' },
          { status: 400 }
        );
      }
      const waiver =
        typeof body.consentWaiverReason === 'string' ? body.consentWaiverReason.trim().slice(0, 300) : '';
      if (!waiver) {
        return NextResponse.json(
          {
            error:
              'Parent consent has not been received yet. Obtain parent consent or enter a documented emergency waiver reason.',
          },
          { status: 400 }
        );
      }
      guardianConsentWaived = true;
      consentWaiverReason = waiver;
      consentWaivedById = session.userId;
      consentWaivedAt = new Date();
    }

    let initialStatus: string;
    if (isDraft) {
      initialStatus = 'DRAFT';
    } else if (approveImmediately) {
      initialStatus = 'APPROVED';
    } else if (requiresGuardianAuth && !guardianAuthorized) {
      initialStatus = 'PENDING_PARENT_AUTHORIZATION';
    } else {
      initialStatus = 'PENDING_SCHOOL_APPROVAL';
    }

    const [passNumber] = await allocateGatePassNumbers(
      session.schoolId,
      schoolConfig?.code ?? 'VSW',
      1
    );

    let tokenHash: string | null = null;
    let tokenCiphertext: string | null = null;
    if (approveImmediately) {
      const minted = generateOpaqueQrToken('vsw1gp');
      tokenHash = minted.tokenHash;
      tokenCiphertext = minted.tokenCiphertext;
    }

    const internalSecurityNotes =
      session.role !== 'PARENT' &&
      typeof body.internalSecurityNotes === 'string' &&
      body.internalSecurityNotes.trim()
        ? body.internalSecurityNotes.trim().slice(0, 400)
        : null;

    const created = await prisma.$transaction(
      async (tx) => {
        const gp = await tx.gatePass.create({
          data: {
            schoolId: session.schoolId,
            studentId: student.id,
            sessionId,
            exeatId,
            passNumber,
            tokenHash,
            tokenCiphertext,
            category,
            reason,
            additionalDetails,
            destination,
            expectsReturn,
            validFrom,
            validUntil,
            expectedReturnAt: expectsReturn ? expectedReturnAt : null,
            status: initialStatus,
            requestedByRole: session.role,
            requestedByStaffId: session.role !== 'PARENT' ? session.userId : null,
            requestedByGuardianId: session.role === 'PARENT' ? session.userId : null,
            requiresGuardianAuth,
            guardianAuthorized,
            guardianAuthorizedAt,
            authorizingGuardianId,
            guardianAuthNote,
            guardianConsentWaived,
            consentWaiverReason,
            consentWaivedById,
            consentWaivedAt,
            pickupPersonName,
            pickupPersonPhone,
            approvedById: approveImmediately ? session.userId : null,
            approvedAt: approveImmediately ? new Date() : null,
            decisionComment:
              approveImmediately && typeof body.decisionComment === 'string'
                ? body.decisionComment.trim().slice(0, 240)
                : null,
            internalSecurityNotes,
          },
          select: GATE_PASS_STAFF_SELECT,
        });

        await recordGatePassEvent(tx, {
          schoolId: session.schoolId,
          gatePassId: gp.id,
          eventType: isDraft
            ? 'CREATED_DRAFT'
            : approveImmediately
              ? 'ADMIN_APPROVED'
              : 'REQUEST_SUBMITTED',
          fromStatus: null,
          toStatus: initialStatus,
          reason: approveImmediately && guardianConsentWaived ? `Consent waived: ${consentWaiverReason}` : reason,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
        });

        return gp;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: approveImmediately
        ? 'GATE_PASS_APPROVED'
        : isDraft
          ? 'GATE_PASS_DRAFT_CREATED'
          : 'GATE_PASS_REQUESTED',
      targetType: 'GatePass',
      targetId: created.id,
      summary: `${approveImmediately ? 'Created and approved' : isDraft ? 'Drafted' : 'Requested'} gate pass ${created.passNumber} for ${student.firstName} ${student.lastName} (${student.regNumber}) [${initialStatus}]`,
      metadata: {
        passNumber: created.passNumber,
        studentId: student.id,
        category,
        status: initialStatus,
        guardianAuthorized,
        guardianConsentWaived,
      },
      ipAddress: getRequestIp(request),
    });

    if (guardianConsentWaived) {
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GATE_PASS_CONSENT_WAIVED',
        targetType: 'GatePass',
        targetId: created.id,
        summary: `Emergency admin override waived guardian consent on ${created.passNumber}: ${consentWaiverReason}`,
        metadata: { passNumber: created.passNumber, consentWaiverReason },
        ipAddress: getRequestIp(request),
      });
    }

    // Dispatch in-app notifications cleanly without delaying or breaking response
    const studentName = `${student.firstName} ${student.lastName} (${student.classArm.label})`;
    if (!isDraft) {
      const [admins, guardians] = await Promise.all([
        getGatePassAdminRecipients(session.schoolId),
        getLinkedGuardianRecipients(student.id),
      ]);

      if (initialStatus === 'PENDING_PARENT_AUTHORIZATION') {
        await dispatchGatePassNotifications({
          schoolId: session.schoolId,
          gatePassId: created.id,
          eventKey: 'PARENT_AUTH_REQUIRED',
          studentId: student.id,
          subject: `Action Needed: Gate Pass Consent for ${studentName}`,
          body: `A gate pass request (${created.passNumber}) was submitted by ${session.name} for ${studentName}. Reason: ${reason}. Please open Ward Portal -> Gate Passes to authorize or decline.`,
          sender: { id: session.userId, name: session.name, role: session.role },
          recipients: guardians,
        });
      }

      if (initialStatus === 'APPROVED') {
        await dispatchGatePassNotifications({
          schoolId: session.schoolId,
          gatePassId: created.id,
          eventKey: 'ADMIN_APPROVED',
          studentId: student.id,
          subject: `Gate Pass Approved: ${created.passNumber} (${studentName})`,
          body: `School administration approved gate pass ${created.passNumber} for ${studentName}. Valid until ${validUntil.toLocaleString()}.`,
          sender: { id: session.userId, name: session.name, role: session.role },
          recipients: guardians,
        });
      } else {
        await dispatchGatePassNotifications({
          schoolId: session.schoolId,
          gatePassId: created.id,
          eventKey: 'REQUEST_SUBMITTED',
          studentId: student.id,
          subject: `New Gate Pass Request: ${created.passNumber} (${studentName})`,
          body: `${session.name} submitted gate pass ${created.passNumber} (${initialStatus.replace(/_/g, ' ')}) for ${studentName}. Reason: ${reason}.`,
          sender: { id: session.userId, name: session.name, role: session.role },
          recipients: admins,
        });
      }
    }

    const serialized = await serializeGatePass(created, {
      forParent: session.role === 'PARENT',
      includeQr: approveImmediately,
    });

    return NextResponse.json({ gatePass: serialized }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/gate-passes]', err);
    return NextResponse.json({ error: 'Failed to create gate pass request.' }, { status: 500 });
  }
}
