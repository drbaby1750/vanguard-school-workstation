import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { logServerError } from '@/lib/logger';
import {
  generateTemporaryPassword,
  isValidEmail,
  normalizeEmail,
  validateNewPassword,
} from '@/lib/password-utils';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmId = searchParams.get('classArmId') || undefined;
  const isBoarderParam = searchParams.get('isBoarder');
  const statusParam = searchParams.get('status') || undefined;

  const students = await prisma.student.findMany({
    where: {
      schoolId: session.schoolId,
      ...(classArmId ? { classArmId } : {}),
      ...(statusParam ? { status: statusParam } : {}),
      ...(isBoarderParam === 'true'
        ? { isBoarder: true }
        : isBoarderParam === 'false'
        ? { isBoarder: false }
        : {}),
    },
    include: {
      classArm: { select: { id: true, label: true } },
      hostelAssignment: {
        include: { house: { select: { id: true, name: true } } },
      },
      guardians: {
        include: {
          guardian: {
            select: { id: true, name: true, email: true, phone: true },
          },
        },
      },
      invoices: {
        include: { payments: true },
      },
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
  });

  return NextResponse.json({ students });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STUDENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const firstName = typeof body?.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body?.lastName === 'string' ? body.lastName.trim() : '';
    const regNumber = typeof body?.regNumber === 'string' ? body.regNumber.trim().toUpperCase() : '';
    let dateOfBirth: Date | null = null;
    if (body?.dateOfBirth) {
      const parsedDob = new Date(body.dateOfBirth);
      if (Number.isNaN(parsedDob.getTime())) {
        return NextResponse.json({ error: 'Enter a valid date of birth.' }, { status: 400 });
      }
      dateOfBirth = parsedDob;
    }
    const isBoarder = Boolean(body?.isBoarder);
    const classArmId = typeof body?.classArmId === 'string' ? body.classArmId : '';
    const medicalNotes =
      typeof body?.medicalNotes === 'string' && body.medicalNotes.trim()
        ? body.medicalNotes.trim()
        : null;

    if (!firstName || !lastName || !regNumber || !classArmId) {
      return NextResponse.json(
        { error: 'First name, last name, registration number, and class arm are required.' },
        { status: 400 }
      );
    }

    const classArm = await prisma.classArm.findUnique({
      where: { id: classArmId },
      select: { schoolId: true },
    });
    if (!classArm || classArm.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Selected class arm is invalid' }, { status: 400 });
    }

    const existingReg = await prisma.student.findUnique({ where: { regNumber } });
    if (existingReg) {
      return NextResponse.json(
        { error: 'A student with this registration number already exists.' },
        { status: 409 }
      );
    }

    let newGuardianCreds: {
      name: string;
      email: string;
      phone: string;
      passwordHash: string;
    } | null = null;
    let existingGuardianId: string | null = null;
    let temporaryGuardianPassword: string | null = null;
    const guardianEmail = normalizeEmail(body?.guardianEmail);
    const guardianName =
      typeof body?.guardianName === 'string' ? body.guardianName.trim() : '';
    const guardianPhone =
      typeof body?.guardianPhone === 'string' && body.guardianPhone.trim()
        ? body.guardianPhone.trim()
        : '+234 800 000 0000';
    const requestedGuardianPassword =
      typeof body?.guardianPassword === 'string' && body.guardianPassword.trim().length > 0
        ? body.guardianPassword
        : null;

    if (guardianEmail && !isValidEmail(guardianEmail)) {
      return NextResponse.json(
        { error: 'Please enter a valid guardian email address (Gmail or any valid email).' },
        { status: 400 }
      );
    }

    if (guardianEmail) {
      const existingGuardian = await prisma.guardian.findUnique({
        where: { email: guardianEmail },
        select: { id: true },
      });

      if (existingGuardian) {
        // Link existing guardian without overwriting their verified profile details
        existingGuardianId = existingGuardian.id;
      } else {
        if (requestedGuardianPassword !== null) {
          const pwErr = validateNewPassword(requestedGuardianPassword);
          if (pwErr) {
            return NextResponse.json({ error: pwErr }, { status: 400 });
          }
        }
        const initialPw = requestedGuardianPassword ?? generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(initialPw, 10);
        newGuardianCreds = {
          name: guardianName || 'Guardian',
          email: guardianEmail,
          phone: guardianPhone,
          passwordHash,
        };
        temporaryGuardianPassword = requestedGuardianPassword ? null : initialPw;
      }
    }

    const student = await prisma.$transaction(async (tx) => {
      let guardianIdToLink = existingGuardianId;
      if (!guardianIdToLink && newGuardianCreds) {
        const createdGuardian = await tx.guardian.create({
          data: newGuardianCreds,
          select: { id: true },
        });
        guardianIdToLink = createdGuardian.id;
      }

      return tx.student.create({
        data: {
          schoolId: session.schoolId,
          firstName,
          lastName,
          regNumber,
          dateOfBirth,
          isBoarder,
          classArmId,
          medicalNotes,
          ...(guardianIdToLink
            ? {
                guardians: {
                  create: { guardianId: guardianIdToLink },
                },
              }
            : {}),
        },
        include: {
          classArm: { select: { id: true, label: true } },
          guardians: {
            include: {
              guardian: { select: { id: true, name: true, email: true, phone: true } },
            },
          },
        },
      });
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'STUDENT_CREATE',
      targetType: 'Student',
      targetId: student.id,
      summary: `Enrolled student ${student.firstName} ${student.lastName} (${student.regNumber}) in ${student.classArm.label}`,
      metadata: { regNumber: student.regNumber, classArmId, isBoarder },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      { student, temporaryGuardianPassword },
      { status: 201 }
    );
  } catch (err) {
    logServerError('POST /api/admin/students', err);
    return NextResponse.json({ error: 'Failed to create student record' }, { status: 500 });
  }
}
