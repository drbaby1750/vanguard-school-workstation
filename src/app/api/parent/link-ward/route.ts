import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hashInviteCode } from '@/lib/password-utils';
import {
  checkRegistrationRateLimit,
  getClientIp,
  recordRegistrationAttempt,
} from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT']);
  if (error) return error;

  try {
    const clientIp = getClientIp(request);
    const rateCheck = checkRegistrationRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many link attempts. Please wait ${rateCheck.retryAfterSeconds} seconds.`,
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
    const studentRegNumber =
      typeof body?.studentRegNumber === 'string'
        ? body.studentRegNumber.trim().toUpperCase()
        : '';
    const studentName =
      typeof body?.studentName === 'string' ? body.studentName.trim() : '';
    const relationship =
      typeof body?.relationship === 'string' && body.relationship.trim()
        ? body.relationship.trim().slice(0, 40)
        : 'Parent';
    const inviteCode =
      typeof body?.inviteCode === 'string' ? body.inviteCode.trim() : '';

    if (!studentRegNumber) {
      return NextResponse.json(
        { error: 'Student registration number is required.' },
        { status: 400 }
      );
    }

    if (mode === 'INVITE_CODE') {
      if (!inviteCode) {
        return NextResponse.json(
          { error: 'School invite code is required.' },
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
        invite.schoolId !== session.schoolId ||
        invite.redeemedAt !== null ||
        invite.revokedAt !== null ||
        invite.expiresAt <= now ||
        invite.student.regNumber.trim().toUpperCase() !== studentRegNumber
      ) {
        recordRegistrationAttempt(clientIp);
        return NextResponse.json(
          {
            error:
              'Invalid student registration number or invite code (or the code has expired).',
          },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        const claim = await tx.parentInvite.updateMany({
          where: {
            id: invite.id,
            redeemedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
          data: {
            redeemedAt: now,
            redeemedByGuardianId: session.userId,
          },
        });
        if (claim.count !== 1) {
          throw new Error('INVITE_ALREADY_USED');
        }

        await tx.studentGuardian.upsert({
          where: {
            studentId_guardianId: {
              studentId: invite.student.id,
              guardianId: session.userId,
            },
          },
          create: {
            studentId: invite.student.id,
            guardianId: session.userId,
          },
          update: {},
        });
      });

      return NextResponse.json({
        status: 'LINKED',
        message: `${invite.student.firstName} ${invite.student.lastName} has been linked to your Parent Portal.`,
      });
    }

    // APPROVAL_REQUEST mode for an existing guardian linking a sibling
    if (studentName.length < 2) {
      return NextResponse.json(
        { error: "Please provide your child's full name for verification." },
        { status: 400 }
      );
    }

    const guardian = await prisma.guardian.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        passwordHash: true,
      },
    });
    if (!guardian) {
      return NextResponse.json({ error: 'Guardian account not found.' }, { status: 404 });
    }

    const existingPending = await prisma.parentRegistrationRequest.findFirst({
      where: {
        schoolId: session.schoolId,
        guardianEmail: guardian.email,
        submittedRegNumber: studentRegNumber,
        status: 'PENDING',
      },
      select: { id: true },
    });
    if (existingPending) {
      return NextResponse.json(
        {
          error:
            'You already have a pending verification request for this student.',
        },
        { status: 409 }
      );
    }

    const matchedStudent = await prisma.student.findFirst({
      where: {
        schoolId: session.schoolId,
        regNumber: { equals: studentRegNumber, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (matchedStudent) {
      const alreadyLinked = await prisma.studentGuardian.findUnique({
        where: {
          studentId_guardianId: {
            studentId: matchedStudent.id,
            guardianId: guardian.id,
          },
        },
        select: { id: true },
      });
      if (alreadyLinked) {
        return NextResponse.json(
          { error: 'This student is already linked to your account.' },
          { status: 409 }
        );
      }
    }

    recordRegistrationAttempt(clientIp);

    await prisma.parentRegistrationRequest.create({
      data: {
        schoolId: session.schoolId,
        studentId: matchedStudent?.id ?? null,
        submittedRegNumber: studentRegNumber,
        submittedStudentName: studentName,
        guardianName: guardian.name,
        guardianEmail: guardian.email,
        guardianPhone: guardian.phone,
        relationship,
        passwordHash: guardian.passwordHash,
        existingGuardianId: guardian.id,
        status: 'PENDING',
      },
    });

    return NextResponse.json(
      {
        status: 'PENDING_APPROVAL',
        message:
          'Link request submitted. Once approved by school administration, your child will appear in the Parent Portal.',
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
    console.error('Link ward error:', err);
    return NextResponse.json(
      { error: 'Unable to link child right now. Try again shortly.' },
      { status: 500 }
    );
  }
}
