import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  generateTemporaryPassword,
  validateNewPassword,
} from '@/lib/password-utils';

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN']);
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const accountType =
      typeof body?.accountType === 'string'
        ? body.accountType.trim().toUpperCase()
        : '';
    const targetId =
      typeof body?.targetId === 'string' ? body.targetId.trim() : '';
    const requestedPassword =
      typeof body?.newPassword === 'string' && body.newPassword.length > 0
        ? body.newPassword
        : null;

    if (!targetId || (accountType !== 'STAFF' && accountType !== 'GUARDIAN')) {
      return NextResponse.json(
        { error: 'accountType (STAFF or GUARDIAN) and targetId are required.' },
        { status: 400 }
      );
    }

    if (accountType === 'STAFF' && !hasPermission(session, 'MANAGE_STAFF')) {
      return NextResponse.json(
        { error: 'Forbidden: resetting staff passwords requires MANAGE_STAFF permission.' },
        { status: 403 }
      );
    }
    if (accountType === 'GUARDIAN' && !hasPermission(session, 'MANAGE_PARENTS')) {
      return NextResponse.json(
        { error: 'Forbidden: resetting guardian passwords requires MANAGE_PARENTS permission.' },
        { status: 403 }
      );
    }

    if (requestedPassword !== null) {
      const validationError = validateNewPassword(requestedPassword);
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
    }

    const temporaryPassword = requestedPassword ?? generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    if (accountType === 'STAFF') {
      const target = await prisma.staff.findFirst({
        where: { id: targetId, schoolId: session.schoolId },
        select: { id: true, name: true, email: true, role: true, isSuperAdmin: true },
      });
      if (!target) {
        return NextResponse.json(
          { error: 'Staff account not found in your school.' },
          { status: 404 }
        );
      }

      if (target.isSuperAdmin && !session.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Forbidden: only the School Super Admin may reset the Super Admin password.' },
          { status: 403 }
        );
      }
      if (target.role === 'ADMIN' && !hasPermission(session, 'MANAGE_ADMINS')) {
        return NextResponse.json(
          { error: 'Forbidden: resetting another Admin password requires MANAGE_ADMINS permission.' },
          { status: 403 }
        );
      }

      await prisma.staff.update({
        where: { id: target.id },
        data: { passwordHash },
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'PASSWORD_RESET',
        targetType: 'Staff',
        targetId: target.id,
        summary: `Reset password for staff account ${target.name} (${target.email})`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({
        ok: true,
        accountType: 'STAFF',
        accountName: target.name,
        accountEmail: target.email,
        temporaryPassword,
      });
    }

    // GUARDIAN: must be linked to school via wards, requests, or invites
    const guardian = await prisma.guardian.findFirst({
      where: {
        id: targetId,
        OR: [
          { students: { some: { student: { schoolId: session.schoolId } } } },
          { registrationRequests: { some: { schoolId: session.schoolId } } },
          { redeemedInvites: { some: { schoolId: session.schoolId } } },
        ],
      },
      select: { id: true, name: true, email: true },
    });

    if (!guardian) {
      return NextResponse.json(
        { error: 'Guardian account not found in your school.' },
        { status: 404 }
      );
    }

    await prisma.guardian.update({
      where: { id: guardian.id },
      data: { passwordHash },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PASSWORD_RESET',
      targetType: 'Guardian',
      targetId: guardian.id,
      summary: `Reset password for parent account ${guardian.name} (${guardian.email})`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      ok: true,
      accountType: 'GUARDIAN',
      accountName: guardian.name,
      accountEmail: guardian.email,
      temporaryPassword,
    });
  } catch (err) {
    console.error('Admin reset password error:', err);
    return NextResponse.json(
      { error: 'Unable to reset password right now.' },
      { status: 500 }
    );
  }
}
