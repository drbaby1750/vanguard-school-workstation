import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { logServerError } from '@/lib/logger';

const ALLOWED_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED']);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get('status')?.toUpperCase();

  const [requests, pendingCount] = await Promise.all([
    prisma.parentRegistrationRequest.findMany({
      where: {
        schoolId: session.schoolId,
        ...(statusFilter && ALLOWED_STATUSES.has(statusFilter)
          ? { status: statusFilter }
          : {}),
      },
      select: {
        id: true,
        studentId: true,
        submittedRegNumber: true,
        submittedStudentName: true,
        guardianName: true,
        guardianEmail: true,
        guardianPhone: true,
        relationship: true,
        existingGuardianId: true,
        status: true,
        reviewedAt: true,
        rejectionReason: true,
        createdAt: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
        },
        reviewedBy: { select: { name: true } },
        existingGuardian: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    }),
    prisma.parentRegistrationRequest.count({
      where: { schoolId: session.schoolId, status: 'PENDING' },
    }),
  ]);

  return NextResponse.json({ requests, pendingCount });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const requestId =
      typeof body?.requestId === 'string' ? body.requestId.trim() : '';
    const action =
      typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
    const overrideStudentId =
      typeof body?.studentId === 'string' && body.studentId.trim()
        ? body.studentId.trim()
        : null;
    const rejectionReason =
      typeof body?.rejectionReason === 'string' && body.rejectionReason.trim()
        ? body.rejectionReason.trim().slice(0, 300)
        : null;

    if (!requestId || (action !== 'APPROVE' && action !== 'REJECT')) {
      return NextResponse.json(
        { error: 'requestId and action (APPROVE or REJECT) are required.' },
        { status: 400 }
      );
    }

    const regRequest = await prisma.parentRegistrationRequest.findUnique({
      where: { id: requestId },
    });

    if (!regRequest || regRequest.schoolId !== session.schoolId) {
      return NextResponse.json(
        { error: 'Registration request not found.' },
        { status: 404 }
      );
    }

    if (regRequest.status !== 'PENDING') {
      return NextResponse.json(
        { error: `This request has already been ${regRequest.status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    if (action === 'REJECT') {
      const updated = await prisma.parentRegistrationRequest.update({
        where: { id: regRequest.id },
        data: {
          status: 'REJECTED',
          reviewedById: session.userId,
          reviewedAt: new Date(),
          rejectionReason,
        },
        select: {
          id: true,
          status: true,
          reviewedAt: true,
          rejectionReason: true,
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PARENT_REG_REJECT',
        targetType: 'ParentRegistrationRequest',
        targetId: updated.id,
        summary: `Rejected parent registration for ${regRequest.guardianEmail} (${regRequest.submittedRegNumber})`,
        metadata: { rejectionReason },
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ request: updated });
    }

    // action === 'APPROVE'
    const targetStudentId = overrideStudentId ?? regRequest.studentId;
    if (!targetStudentId) {
      return NextResponse.json(
        {
          error:
            'No enrolled student matched the submitted registration number. Please select the matching student before approving.',
        },
        { status: 400 }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: targetStudentId },
      select: {
        id: true,
        schoolId: true,
        firstName: true,
        lastName: true,
        regNumber: true,
      },
    });

    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json(
        { error: 'Selected student does not belong to your school.' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      let guardian = await tx.guardian.findUnique({
        where: { email: regRequest.guardianEmail },
        select: { id: true, name: true, email: true },
      });

      if (!guardian) {
        guardian = await tx.guardian.create({
          data: {
            name: regRequest.guardianName,
            email: regRequest.guardianEmail,
            phone: regRequest.guardianPhone,
            passwordHash: regRequest.passwordHash,
          },
          select: { id: true, name: true, email: true },
        });
      }

      await tx.studentGuardian.upsert({
        where: {
          studentId_guardianId: {
            studentId: student.id,
            guardianId: guardian.id,
          },
        },
        create: {
          studentId: student.id,
          guardianId: guardian.id,
        },
        update: {},
      });

      const updated = await tx.parentRegistrationRequest.update({
        where: { id: regRequest.id },
        data: {
          status: 'APPROVED',
          studentId: student.id,
          existingGuardianId: guardian.id,
          reviewedById: session.userId,
          reviewedAt: new Date(),
          rejectionReason: null,
        },
        select: {
          id: true,
          status: true,
          studentId: true,
          reviewedAt: true,
        },
      });

      return { request: updated, guardian, student };
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PARENT_REG_APPROVE',
      targetType: 'ParentRegistrationRequest',
      targetId: result.request.id,
      summary: `Approved parent registration for ${result.guardian.email} -> student ${result.student.regNumber}`,
      metadata: { studentId: result.student.id, guardianId: result.guardian.id },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(result);
  } catch (err) {
    logServerError('PATCH /api/admin/parent-registrations', err);
    return NextResponse.json(
      { error: 'Failed to process registration request.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const { searchParams } = new URL(request.url);
    const requestId =
      (typeof body?.requestId === 'string' && body.requestId.trim()) ||
      searchParams.get('requestId')?.trim() ||
      '';
    const mode =
      typeof body?.mode === 'string'
        ? body.mode.trim().toUpperCase()
        : requestId
          ? 'SINGLE'
          : 'PURGE_EXPIRED_REJECTED';

    if (mode === 'SINGLE') {
      if (!requestId) {
        return NextResponse.json({ error: 'requestId is required.' }, { status: 400 });
      }
      const existing = await prisma.parentRegistrationRequest.findFirst({
        where: { id: requestId, schoolId: session.schoolId },
        select: { id: true, status: true, submittedRegNumber: true },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Registration request not found.' }, { status: 404 });
      }
      if (existing.status !== 'REJECTED') {
        return NextResponse.json(
          { error: 'Personal details can only be cleared for rejected requests.' },
          { status: 409 }
        );
      }

      await prisma.parentRegistrationRequest.update({
        where: { id: existing.id },
        data: {
          guardianName: '[Purged Applicant]',
          guardianEmail: `purged+${existing.id}@redacted.invalid`,
          guardianPhone: '[Purged]',
          submittedStudentName: '[Purged]',
          passwordHash: 'PURGED',
          rejectionReason: null,
        },
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PARENT_REG_PURGE',
        targetType: 'ParentRegistrationRequest',
        targetId: existing.id,
        summary: `Purged PII and password hash from rejected parent registration request (${existing.submittedRegNumber})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ purgedCount: 1 });
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const candidates = await prisma.parentRegistrationRequest.findMany({
      where: {
        schoolId: session.schoolId,
        status: 'REJECTED',
        passwordHash: { not: 'PURGED' },
        reviewedAt: { lte: thirtyDaysAgo },
      },
      select: { id: true },
    });

    if (candidates.length > 0) {
      await prisma.$transaction(
        candidates.map((c) =>
          prisma.parentRegistrationRequest.update({
            where: { id: c.id },
            data: {
              guardianName: '[Purged Applicant]',
              guardianEmail: `purged+${c.id}@redacted.invalid`,
              guardianPhone: '[Purged]',
              submittedStudentName: '[Purged]',
              passwordHash: 'PURGED',
              rejectionReason: null,
            },
          })
        )
      );
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PARENT_REG_PURGE',
      targetType: 'ParentRegistrationRequest',
      summary: `Purged PII & credential hashes from ${candidates.length} rejected parent registration request(s) older than 30 days`,
      metadata: { purgedCount: candidates.length },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ purgedCount: candidates.length });
  } catch (err) {
    logServerError('DELETE /api/admin/parent-registrations', err);
    return NextResponse.json(
      { error: 'Failed to purge rejected registration records.' },
      { status: 500 }
    );
  }
}
