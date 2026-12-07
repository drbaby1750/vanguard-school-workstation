import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { isValidEmail, normalizeEmail, validateNewPassword } from '@/lib/password-utils';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

const GUARDIAN_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  active: true,
  suspendedAt: true,
  lastLoginAt: true,
  students: {
    select: {
      id: true,
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          status: true,
          classArm: { select: { id: true, label: true } },
        },
      },
    },
  },
};

async function findSchoolGuardian(guardianId: string, schoolId: string) {
  return prisma.guardian.findFirst({
    where: {
      id: guardianId,
      OR: [
        { students: { some: { student: { schoolId } } } },
        { registrationRequests: { some: { schoolId } } },
        { redeemedInvites: { some: { schoolId } } },
      ],
    },
    select: { id: true, name: true, email: true, phone: true, active: true },
  });
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get('search')?.trim() || '';
  const statusFilter = searchParams.get('status') || 'ALL';

  const guardians = await prisma.guardian.findMany({
    where: {
      OR: [
        { students: { some: { student: { schoolId: session.schoolId } } } },
        { registrationRequests: { some: { schoolId: session.schoolId } } },
        { redeemedInvites: { some: { schoolId: session.schoolId } } },
      ],
      ...(statusFilter === 'ACTIVE'
        ? { active: true }
        : statusFilter === 'SUSPENDED'
          ? { active: false }
          : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                  { phone: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    },
    select: GUARDIAN_SELECT,
    orderBy: { name: 'asc' },
    take: 250,
  });

  return NextResponse.json({
    guardians: guardians.map((g) => ({
      ...g,
      wards: g.students.map((l) => l.student),
    })),
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = normalizeEmail(body?.email);
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const password = body?.password;
    const studentIds = Array.isArray(body?.studentIds)
      ? body.studentIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];

    if (!name || !isValidEmail(email) || !phone) {
      return NextResponse.json(
        { error: 'Valid parent name, email, and phone are required.' },
        { status: 400 }
      );
    }

    if (studentIds.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one enrolled student in this school to link.' },
        { status: 400 }
      );
    }

    const schoolStudents = await prisma.student.findMany({
      where: { id: { in: studentIds }, schoolId: session.schoolId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (schoolStudents.length !== studentIds.length) {
      return NextResponse.json(
        { error: 'One or more selected students do not belong to your school.' },
        { status: 400 }
      );
    }

    const existing = await prisma.guardian.findUnique({
      where: { email },
      select: { id: true, name: true },
    });

    let guardianId: string;
    let createdNew = false;

    if (existing) {
      guardianId = existing.id;
      for (const s of schoolStudents) {
        await prisma.studentGuardian.upsert({
          where: { studentId_guardianId: { studentId: s.id, guardianId: existing.id } },
          update: {},
          create: { studentId: s.id, guardianId: existing.id },
        });
      }
    } else {
      const pwError = validateNewPassword(password);
      if (pwError) {
        return NextResponse.json({ error: pwError }, { status: 400 });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const created = await prisma.$transaction(async (tx) => {
        const g = await tx.guardian.create({
          data: { name, email, phone, passwordHash, active: true },
          select: { id: true },
        });
        await tx.studentGuardian.createMany({
          data: schoolStudents.map((s) => ({ studentId: s.id, guardianId: g.id })),
          skipDuplicates: true,
        });
        return g;
      });
      guardianId = created.id;
      createdNew = true;
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: createdNew ? 'GUARDIAN_CREATE' : 'GUARDIAN_LINK_WARD',
      targetType: 'Guardian',
      targetId: guardianId,
      summary: `${createdNew ? 'Created parent account' : 'Linked existing parent'} ${email} to ${schoolStudents.length} ward(s)`,
      metadata: { studentIds },
      ipAddress: getRequestIp(request),
    });

    const guardian = await prisma.guardian.findUnique({
      where: { id: guardianId },
      select: GUARDIAN_SELECT,
    });

    return NextResponse.json(
      { guardian: guardian ? { ...guardian, wards: guardian.students.map((l) => l.student) } : null },
      { status: createdNew ? 201 : 200 }
    );
  } catch (err) {
    console.error('[POST /api/admin/guardians]', err);
    return NextResponse.json({ error: 'Failed to create/link parent account.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PARENTS',
    moduleKey: 'ADMISSIONS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Guardian id is required.' }, { status: 400 });
    }

    const existing = await findSchoolGuardian(id, session.schoolId);
    if (!existing) {
      return NextResponse.json(
        { error: 'Parent account not found in your school.' },
        { status: 404 }
      );
    }

    // Optional ward linking or unlinking
    if (typeof body?.linkStudentId === 'string' && body.linkStudentId.trim()) {
      const student = await prisma.student.findFirst({
        where: { id: body.linkStudentId.trim(), schoolId: session.schoolId },
        select: { id: true, firstName: true, lastName: true, regNumber: true },
      });
      if (!student) {
        return NextResponse.json({ error: 'Student not found in your school.' }, { status: 404 });
      }
      await prisma.studentGuardian.upsert({
        where: { studentId_guardianId: { studentId: student.id, guardianId: existing.id } },
        update: {},
        create: { studentId: student.id, guardianId: existing.id },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GUARDIAN_LINK_WARD',
        targetType: 'Guardian',
        targetId: existing.id,
        summary: `Linked ward ${student.firstName} ${student.lastName} (${student.regNumber}) to ${existing.email}`,
        metadata: { studentId: student.id },
        ipAddress: getRequestIp(request),
      });
    }

    if (typeof body?.unlinkStudentId === 'string' && body.unlinkStudentId.trim()) {
      const student = await prisma.student.findFirst({
        where: { id: body.unlinkStudentId.trim(), schoolId: session.schoolId },
        select: { id: true, firstName: true, lastName: true, regNumber: true },
      });
      if (!student) {
        return NextResponse.json({ error: 'Student not found in your school.' }, { status: 404 });
      }
      await prisma.studentGuardian.deleteMany({
        where: { studentId: student.id, guardianId: existing.id },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'GUARDIAN_UNLINK_WARD',
        targetType: 'Guardian',
        targetId: existing.id,
        summary: `Unlinked ward ${student.firstName} ${student.lastName} (${student.regNumber}) from ${existing.email}`,
        metadata: { studentId: student.id },
        ipAddress: getRequestIp(request),
      });
    }

    const updateData: {
      name?: string;
      phone?: string;
      email?: string;
      active?: boolean;
      suspendedAt?: Date | null;
    } = {};

    if (typeof body?.name === 'string' && body.name.trim()) {
      updateData.name = body.name.trim();
    }
    if (typeof body?.phone === 'string' && body.phone.trim()) {
      updateData.phone = body.phone.trim();
    }
    if (typeof body?.email === 'string' && body.email.trim()) {
      const nextEmail = normalizeEmail(body.email);
      if (!isValidEmail(nextEmail)) {
        return NextResponse.json({ error: 'Valid email address is required.' }, { status: 400 });
      }
      if (nextEmail !== existing.email) {
        const dup = await prisma.guardian.findUnique({ where: { email: nextEmail }, select: { id: true } });
        if (dup && dup.id !== existing.id) {
          return NextResponse.json({ error: 'Email already used by another parent.' }, { status: 409 });
        }
      }
      updateData.email = nextEmail;
    }
    if (typeof body?.active === 'boolean') {
      updateData.active = body.active;
      updateData.suspendedAt = body.active ? null : new Date();
    }

    if (Object.keys(updateData).length > 0) {
      await prisma.guardian.update({
        where: { id: existing.id },
        data: updateData,
      });

      const actionName =
        updateData.active === false
          ? 'GUARDIAN_SUSPEND'
          : updateData.active === true && !existing.active
            ? 'GUARDIAN_REACTIVATE'
            : 'GUARDIAN_UPDATE';

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: actionName,
        targetType: 'Guardian',
        targetId: existing.id,
        summary:
          actionName === 'GUARDIAN_SUSPEND'
            ? `Suspended guardian account ${existing.name} (${existing.email})`
            : actionName === 'GUARDIAN_REACTIVATE'
              ? `Reactivated guardian account ${existing.name} (${existing.email})`
              : `Updated guardian profile for ${existing.email}`,
        metadata: { ...updateData },
        ipAddress: getRequestIp(request),
      });
    }

    const updated = await prisma.guardian.findUnique({
      where: { id: existing.id },
      select: GUARDIAN_SELECT,
    });

    return NextResponse.json({
      guardian: updated ? { ...updated, wards: updated.students.map((l) => l.student) } : null,
    });
  } catch (err) {
    console.error('[PATCH /api/admin/guardians]', err);
    return NextResponse.json({ error: 'Failed to update guardian account.' }, { status: 500 });
  }
}
