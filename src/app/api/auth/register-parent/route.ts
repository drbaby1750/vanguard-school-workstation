import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  COOKIE_NAME,
  computePasswordRevisionTag,
  signToken,
} from '@/lib/auth';
import {
  hashInviteCode,
  isValidEmail,
  normalizeEmail,
  validateNewPassword,
} from '@/lib/password-utils';
import {
  checkRegistrationRateLimit,
  getClientIp,
  recordRegistrationAttempt,
} from '@/lib/rate-limit';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { logServerError } from '@/lib/logger';

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateCheck = checkRegistrationRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json().catch(() => null);
    const mode =
      body?.mode === 'INVITE_CODE' ? 'INVITE_CODE' : 'APPROVAL_REQUEST';
    const guardianName =
      typeof body?.guardianName === 'string' ? body.guardianName.trim() : '';
    const guardianEmail = normalizeEmail(body?.guardianEmail);
    const guardianPhone =
      typeof body?.guardianPhone === 'string' ? body.guardianPhone.trim() : '';
    const relationship =
      typeof body?.relationship === 'string' && body.relationship.trim()
        ? body.relationship.trim().slice(0, 40)
        : 'Parent';
    const password = typeof body?.password === 'string' ? body.password : '';
    const studentRegNumber =
      typeof body?.studentRegNumber === 'string'
        ? body.studentRegNumber.trim().toUpperCase()
        : '';
    const studentName =
      typeof body?.studentName === 'string' ? body.studentName.trim() : '';
    const inviteCode =
      typeof body?.inviteCode === 'string' ? body.inviteCode.trim() : '';
    const consentAccepted = body?.consentAccepted === true;
    const consentPolicyVersion =
      typeof body?.consentPolicyVersion === 'string' &&
      body.consentPolicyVersion.trim()
        ? body.consentPolicyVersion.trim().slice(0, 40)
        : '2026-11-v1';

    if (!consentAccepted) {
      return NextResponse.json(
        {
          error:
            'Please read and accept the Privacy Notice (NDPA 2023) and Terms of Use before submitting registration.',
        },
        { status: 400 }
      );
    }

    if (guardianName.length < 2) {
      return NextResponse.json(
        { error: 'Please enter your full name (at least 2 characters).' },
        { status: 400 }
      );
    }
    if (!isValidEmail(guardianEmail)) {
      return NextResponse.json(
        {
          error:
            'Please enter a valid email address (Gmail, Outlook, Yahoo, or any personal/school email).',
        },
        { status: 400 }
      );
    }
    if (guardianPhone.length < 7) {
      return NextResponse.json(
        { error: 'Please enter a valid phone number.' },
        { status: 400 }
      );
    }
    const pwErr = validateNewPassword(password);
    if (pwErr) {
      return NextResponse.json({ error: pwErr }, { status: 400 });
    }
    if (!studentRegNumber) {
      return NextResponse.json(
        { error: 'Student registration number is required.' },
        { status: 400 }
      );
    }

    const existingGuardian = await prisma.guardian.findUnique({
      where: { email: guardianEmail },
      select: { id: true },
    });
    if (existingGuardian) {
      recordRegistrationAttempt(clientIp);
      return NextResponse.json(
        {
          error:
            'A Parent Portal account with this email already exists. Sign in and use "Link another child" inside your portal.',
        },
        { status: 409 }
      );
    }

    if (mode === 'INVITE_CODE') {
      if (!inviteCode) {
        return NextResponse.json(
          { error: 'School invite code is required for instant activation.' },
          { status: 400 }
        );
      }

      const codeHash = hashInviteCode(inviteCode);
      const invite = await prisma.parentInvite.findUnique({
        where: { codeHash },
        include: {
          student: {
            select: {
              id: true,
              schoolId: true,
              regNumber: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      const now = new Date();
      if (
        !invite ||
        invite.redeemedAt !== null ||
        invite.revokedAt !== null ||
        invite.expiresAt <= now ||
        invite.student.regNumber.trim().toUpperCase() !== studentRegNumber
      ) {
        recordRegistrationAttempt(clientIp);
        return NextResponse.json(
          {
            error:
              'Invalid student registration number or invite code (or the code has expired). Check the code from the school or submit a verification request instead.',
          },
          { status: 400 }
        );
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const createdGuardian = await prisma.$transaction(async (tx) => {
        const claim = await tx.parentInvite.updateMany({
          where: {
            id: invite.id,
            redeemedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: { redeemedAt: now },
        });

        if (claim.count !== 1) {
          throw new Error('INVITE_ALREADY_USED');
        }

        const guardian = await tx.guardian.create({
          data: {
            name: guardianName,
            email: guardianEmail,
            phone: guardianPhone,
            passwordHash,
          },
          select: { id: true, name: true, email: true },
        });

        await tx.studentGuardian.create({
          data: {
            studentId: invite.student.id,
            guardianId: guardian.id,
          },
        });

        await tx.parentInvite.update({
          where: { id: invite.id },
          data: { redeemedByGuardianId: guardian.id },
        });

        return guardian;
      });

      const token = await signToken({
        userId: createdGuardian.id,
        role: 'PARENT',
        schoolId: invite.student.schoolId,
        name: createdGuardian.name,
        email: createdGuardian.email,
        hostelHouseId: null,
        pwRev: await computePasswordRevisionTag(passwordHash),
      });

      await recordAuditLog({
        schoolId: invite.student.schoolId,
        actorId: createdGuardian.id,
        actorName: createdGuardian.name,
        actorRole: 'PARENT',
        action: 'NDPA_CONSENT_ACCEPTED',
        targetType: 'Guardian',
        targetId: createdGuardian.id,
        summary: `Parent ${createdGuardian.email} accepted Privacy Notice ${consentPolicyVersion} via invite-code activation`,
        metadata: {
          mode: 'INVITE_CODE',
          policyVersion: consentPolicyVersion,
          consentedAt: now.toISOString(),
          studentId: invite.student.id,
          relationship,
        },
        ipAddress: getRequestIp(request),
      });

      const isHttps =
        request.nextUrl.protocol === 'https:' ||
        request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ===
          'https';

      const response = NextResponse.json(
        {
          status: 'ACTIVATED',
          message: `Account activated and linked to ${invite.student.firstName} ${invite.student.lastName}.`,
          redirectTo: '/dashboard/parent',
        },
        { status: 201 }
      );

      response.cookies.set(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
        maxAge: 60 * 60 * 24 * 7,
      });

      return response;
    }

    // Mode: APPROVAL_REQUEST (no invite code — queued for Admin verification)
    if (studentName.length < 2) {
      return NextResponse.json(
        {
          error:
            "Please enter your child's full name so school administration can verify your request.",
        },
        { status: 400 }
      );
    }

    const existingPending = await prisma.parentRegistrationRequest.findFirst({
      where: {
        guardianEmail,
        submittedRegNumber: studentRegNumber,
        status: 'PENDING',
      },
      select: { id: true },
    });

    if (existingPending) {
      return NextResponse.json(
        {
          error:
            'You already have a pending registration request for this student. Please wait for school administrator approval.',
        },
        { status: 409 }
      );
    }

    recordRegistrationAttempt(clientIp);

    const matchedStudent = await prisma.student.findFirst({
      where: {
        regNumber: { equals: studentRegNumber, mode: 'insensitive' },
      },
      select: { id: true, schoolId: true },
    });

    let schoolId = matchedStudent?.schoolId ?? null;
    if (!schoolId) {
      const defaultSchool = await prisma.school.findFirst({
        select: { id: true },
      });
      schoolId = defaultSchool?.id ?? null;
    }

    if (!schoolId) {
      return NextResponse.json(
        { error: 'School setup is not complete yet. Please contact the school office.' },
        { status: 503 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const createdRequest = await prisma.parentRegistrationRequest.create({
      data: {
        schoolId,
        studentId: matchedStudent?.id ?? null,
        submittedRegNumber: studentRegNumber,
        submittedStudentName: studentName,
        guardianName,
        guardianEmail,
        guardianPhone,
        relationship,
        passwordHash,
        status: 'PENDING',
      },
      select: { id: true },
    });

    await recordAuditLog({
      schoolId,
      actorId: createdRequest.id,
      actorName: guardianName,
      actorRole: 'PARENT_APPLICANT',
      action: 'NDPA_CONSENT_ACCEPTED',
      targetType: 'ParentRegistrationRequest',
      targetId: createdRequest.id,
      summary: `Parent applicant ${guardianEmail} accepted Privacy Notice ${consentPolicyVersion} (${relationship})`,
      metadata: {
        mode: 'APPROVAL_REQUEST',
        policyVersion: consentPolicyVersion,
        consentedAt: new Date().toISOString(),
        relationship,
      },
      ipAddress: getRequestIp(request),
    });

    // Always return a neutral message so unregistered reg numbers cannot be enumerated
    return NextResponse.json(
      {
        status: 'PENDING_APPROVAL',
        message:
          "Your registration request has been submitted for verification. Once the school administrator verifies your child's details and approves your request, you can sign in on the Login page using your email and password.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'INVITE_ALREADY_USED') {
      return NextResponse.json(
        { error: 'This invite code has already been redeemed.' },
        { status: 409 }
      );
    }
    logServerError('POST /api/auth/register-parent', err);
    return NextResponse.json(
      { error: 'Unable to complete registration right now. Please try again.' },
      { status: 500 }
    );
  }
}
