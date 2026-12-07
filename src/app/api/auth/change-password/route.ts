import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { validateNewPassword } from '@/lib/password-utils';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { COOKIE_NAME, computePasswordRevisionTag, signToken } from '@/lib/auth';
import {
  checkPasswordChangeRateLimit,
  clearPasswordChangeFailures,
  getClientIp,
  recordPasswordChangeFailure,
} from '@/lib/rate-limit';
import { logServerError } from '@/lib/logger';

function setRefreshedSessionCookie(
  request: NextRequest,
  response: NextResponse,
  token: string
): NextResponse {
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https';

  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth();
  if (error) return error;

  const clientIp = getClientIp(request);
  const rateCheck = checkPasswordChangeRateLimit(clientIp, session.userId);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: `Too many password update attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
      }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const currentPassword =
      typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      return NextResponse.json(
        { error: 'Current password is required.' },
        { status: 400 }
      );
    }

    const validationError = validateNewPassword(newPassword);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: 'New password must be different from your current password.' },
        { status: 400 }
      );
    }

    if (session.role === 'PARENT') {
      const guardian = await prisma.guardian.findUnique({
        where: { id: session.userId },
        select: { id: true, name: true, email: true, active: true, passwordHash: true },
      });
      if (!guardian || !guardian.active) {
        return NextResponse.json(
          { error: 'Account not found or currently suspended.' },
          { status: 403 }
        );
      }
      const valid = await bcrypt.compare(currentPassword, guardian.passwordHash);
      if (!valid) {
        recordPasswordChangeFailure(clientIp, session.userId);
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 401 }
        );
      }

      clearPasswordChangeFailures(clientIp, session.userId);
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await prisma.guardian.update({
        where: { id: guardian.id },
        data: { passwordHash },
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: guardian.name,
        actorRole: 'PARENT',
        action: 'PASSWORD_CHANGE',
        targetType: 'Guardian',
        targetId: guardian.id,
        summary: `Parent ${guardian.email} updated their account password`,
        ipAddress: getRequestIp(request),
      });

      const refreshedToken = await signToken({
        userId: guardian.id,
        role: 'PARENT',
        schoolId: session.schoolId,
        name: guardian.name,
        email: guardian.email,
        hostelHouseId: null,
        isSuperAdmin: false,
        permissions: [],
        jobTitle: 'Parent / Guardian',
        pwRev: await computePasswordRevisionTag(passwordHash),
      });

      return setRefreshedSessionCookie(
        request,
        NextResponse.json({ ok: true }),
        refreshedToken
      );
    }

    const staff = await prisma.staff.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        passwordHash: true,
        hostelHouseId: true,
        isSuperAdmin: true,
        jobTitle: true,
      },
    });
    if (!staff || !staff.active) {
      return NextResponse.json(
        { error: 'Account not found or deactivated.' },
        { status: 403 }
      );
    }
    const valid = await bcrypt.compare(currentPassword, staff.passwordHash);
    if (!valid) {
      recordPasswordChangeFailure(clientIp, session.userId);
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 401 }
      );
    }

    clearPasswordChangeFailures(clientIp, session.userId);
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.staff.update({
      where: { id: staff.id },
      data: { passwordHash },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: staff.name,
      actorRole: staff.role,
      action: 'PASSWORD_CHANGE',
      targetType: 'Staff',
      targetId: staff.id,
      summary: `${staff.role} ${staff.email} changed their account password`,
      ipAddress: getRequestIp(request),
    });

    const refreshedToken = await signToken({
      userId: staff.id,
      role: staff.role as typeof session.role,
      schoolId: session.schoolId,
      name: staff.name,
      email: staff.email,
      hostelHouseId: staff.hostelHouseId ?? null,
      isSuperAdmin: Boolean(staff.isSuperAdmin && staff.role === 'ADMIN'),
      permissions: session.permissions,
      jobTitle: staff.jobTitle ?? null,
      pwRev: await computePasswordRevisionTag(passwordHash),
    });

    return setRefreshedSessionCookie(
      request,
      NextResponse.json({ ok: true }),
      refreshedToken
    );
  } catch (err) {
    logServerError('POST /api/auth/change-password', err);
    return NextResponse.json(
      { error: 'Unable to update password right now.' },
      { status: 500 }
    );
  }
}
