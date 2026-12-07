import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  COOKIE_NAME,
  computePasswordRevisionTag,
  signToken,
  UserRole,
} from '@/lib/auth';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  getClientIp,
  recordLoginFailure,
} from '@/lib/rate-limit';
import { parsePermissionsJson } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { doesAccountRequirePasswordChange } from '@/lib/session';
import { logServerError } from '@/lib/logger';

const ROLE_DASHBOARDS: Record<UserRole, string> = {
  ADMIN: '/dashboard/admin',
  TEACHER: '/dashboard/teacher',
  BOARDING_STAFF: '/dashboard/boarding',
  MEDICAL_STAFF: '/dashboard/medical',
  PARENT: '/dashboard/parent',
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const portal = typeof body?.portal === 'string' ? body.portal.trim().toLowerCase() : '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(request);
    const auditIp = getRequestIp(request);
    const rateCheck = checkLoginRateLimit(clientIp, email);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const tryParentFirst = portal === 'parent';

    if (tryParentFirst) {
      const guardian = await authenticateGuardian(email, password, auditIp);
      if (guardian === 'SUSPENDED') {
        recordLoginFailure(clientIp, email);
        return NextResponse.json(
          { error: 'This guardian account has been suspended. Contact school administration.' },
          { status: 403 }
        );
      }
      if (guardian === 'INVALID_PASSWORD') {
        recordLoginFailure(clientIp, email);
        return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
      }
      if (guardian) {
        clearLoginFailures(clientIp, email);
        await recordAuditLog({
          schoolId: guardian.schoolId,
          actorId: guardian.userId,
          actorName: guardian.name,
          actorRole: 'PARENT',
          action: 'LOGIN_SUCCESS',
          targetType: 'Guardian',
          targetId: guardian.userId,
          summary: `Guardian ${guardian.name} signed in via Parent Portal.`,
          ipAddress: auditIp,
        });
        return createAuthResponse(request, guardian);
      }
    }

    const staff = await prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: {
        id: true,
        schoolId: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        active: true,
        hostelHouseId: true,
        isSuperAdmin: true,
        delegatedPermissions: true,
        jobTitle: true,
      },
    });

    if (staff) {
      if (!staff.active) {
        recordLoginFailure(clientIp, email);
        await recordAuditLog({
          schoolId: staff.schoolId,
          actorId: staff.id,
          actorName: staff.name,
          actorRole: staff.isSuperAdmin ? 'SUPER_ADMIN' : staff.role,
          action: 'LOGIN_BLOCKED_SUSPENDED',
          targetType: 'Staff',
          targetId: staff.id,
          summary: `Blocked login attempt for suspended staff account ${staff.email}.`,
          ipAddress: auditIp,
        });
        return NextResponse.json(
          { error: 'This staff account has been suspended/deactivated. Contact school administration.' },
          { status: 403 }
        );
      }

      const validPassword = await bcrypt.compare(password, staff.passwordHash);
      if (!validPassword) {
        recordLoginFailure(clientIp, email);
        await recordAuditLog({
          schoolId: staff.schoolId,
          actorId: staff.id,
          actorName: staff.name,
          actorRole: staff.isSuperAdmin ? 'SUPER_ADMIN' : staff.role,
          action: 'LOGIN_FAILED',
          targetType: 'Staff',
          targetId: staff.id,
          summary: `Failed password attempt for ${staff.email}.`,
          ipAddress: auditIp,
        });
        return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
      }

      clearLoginFailures(clientIp, email);
      await prisma.staff
        .update({
          where: { id: staff.id },
          data: { lastLoginAt: new Date() },
        })
        .catch(() => undefined);

      const role = staff.role as UserRole;
      const isSuperAdmin = Boolean(staff.isSuperAdmin && role === 'ADMIN');
      const permissions = parsePermissionsJson(staff.delegatedPermissions);

      await recordAuditLog({
        schoolId: staff.schoolId,
        actorId: staff.id,
        actorName: staff.name,
        actorRole: isSuperAdmin ? 'SUPER_ADMIN' : role,
        action: 'LOGIN_SUCCESS',
        targetType: 'Staff',
        targetId: staff.id,
        summary: `${isSuperAdmin ? 'School Super Admin' : role} ${staff.name} signed in.`,
        ipAddress: auditIp,
      });

      return createAuthResponse(request, {
        userId: staff.id,
        role,
        schoolId: staff.schoolId,
        name: staff.name,
        email: staff.email,
        hostelHouseId: staff.hostelHouseId ?? null,
        isSuperAdmin,
        permissions,
        jobTitle: staff.jobTitle ?? null,
        pwRev: await computePasswordRevisionTag(staff.passwordHash),
      });
    }

    if (!tryParentFirst) {
      const guardian = await authenticateGuardian(email, password, auditIp);
      if (guardian === 'SUSPENDED') {
        recordLoginFailure(clientIp, email);
        return NextResponse.json(
          { error: 'This guardian account has been suspended. Contact school administration.' },
          { status: 403 }
        );
      }
      if (guardian === 'INVALID_PASSWORD') {
        recordLoginFailure(clientIp, email);
        return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
      }
      if (guardian) {
        clearLoginFailures(clientIp, email);
        await recordAuditLog({
          schoolId: guardian.schoolId,
          actorId: guardian.userId,
          actorName: guardian.name,
          actorRole: 'PARENT',
          action: 'LOGIN_SUCCESS',
          targetType: 'Guardian',
          targetId: guardian.userId,
          summary: `Guardian ${guardian.name} signed in.`,
          ipAddress: auditIp,
        });
        return createAuthResponse(request, guardian);
      }
    }

    const latestRegRequest = await prisma.parentRegistrationRequest.findFirst({
      where: { guardianEmail: { equals: email, mode: 'insensitive' } },
      orderBy: { createdAt: 'desc' },
      select: { status: true, passwordHash: true, rejectionReason: true },
    });

    if (latestRegRequest) {
      const matchesSubmittedPassword = await bcrypt.compare(
        password,
        latestRegRequest.passwordHash
      );
      if (matchesSubmittedPassword) {
        if (latestRegRequest.status === 'PENDING') {
          return NextResponse.json(
            {
              error:
                'Your parent registration is still awaiting school administrator approval. Please try again once approved.',
            },
            { status: 403 }
          );
        }
        if (latestRegRequest.status === 'REJECTED') {
          return NextResponse.json(
            {
              error: latestRegRequest.rejectionReason
                ? `Your parent registration was not approved: ${latestRegRequest.rejectionReason}`
                : 'Your parent registration was not approved. Please contact school administration.',
            },
            { status: 403 }
          );
        }
      }
    }

    recordLoginFailure(clientIp, email);
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  } catch (err) {
    logServerError('POST /api/auth/login', err);
    return NextResponse.json(
      { error: 'Unable to process login request right now.' },
      { status: 500 }
    );
  }
}

async function authenticateGuardian(
  email: string,
  password: string,
  auditIp: string | null
) {
  const guardian = await prisma.guardian.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      active: true,
      students: {
        select: { student: { select: { schoolId: true } } },
        take: 1,
      },
    },
  });

  if (!guardian) return null;

  let schoolId: string | undefined = guardian.students[0]?.student.schoolId;
  if (!schoolId) {
    const fallbackSchool = await prisma.school.findFirst({ select: { id: true } });
    schoolId = fallbackSchool?.id;
  }

  if (!guardian.active) {
    if (schoolId) {
      await recordAuditLog({
        schoolId,
        actorId: guardian.id,
        actorName: guardian.name,
        actorRole: 'PARENT',
        action: 'LOGIN_BLOCKED_SUSPENDED',
        targetType: 'Guardian',
        targetId: guardian.id,
        summary: `Blocked login attempt for suspended guardian ${guardian.email}.`,
        ipAddress: auditIp,
      });
    }
    return 'SUSPENDED' as const;
  }

  const validPassword = await bcrypt.compare(password, guardian.passwordHash);
  if (!validPassword) {
    if (schoolId) {
      await recordAuditLog({
        schoolId,
        actorId: guardian.id,
        actorName: guardian.name,
        actorRole: 'PARENT',
        action: 'LOGIN_FAILED',
        targetType: 'Guardian',
        targetId: guardian.id,
        summary: `Failed password attempt for guardian ${guardian.email}.`,
        ipAddress: auditIp,
      });
    }
    return 'INVALID_PASSWORD' as const;
  }

  if (!schoolId) {
    return null;
  }

  await prisma.guardian
    .update({
      where: { id: guardian.id },
      data: { lastLoginAt: new Date() },
    })
    .catch(() => undefined);

  return {
    userId: guardian.id,
    role: 'PARENT' as UserRole,
    schoolId,
    name: guardian.name,
    email: guardian.email,
    hostelHouseId: null,
    isSuperAdmin: false,
    permissions: [] as string[],
    jobTitle: 'Parent / Guardian',
    pwRev: await computePasswordRevisionTag(guardian.passwordHash),
  };
}

async function createAuthResponse(
  request: NextRequest,
  payload: {
    userId: string;
    role: UserRole;
    schoolId: string;
    name: string;
    email: string;
    hostelHouseId: string | null;
    isSuperAdmin: boolean;
    permissions: string[];
    jobTitle: string | null;
    pwRev: string;
  }
) {
  const [token, mustChangePassword] = await Promise.all([
    signToken(payload),
    doesAccountRequirePasswordChange(payload.schoolId, payload.userId),
  ]);
  const redirectTo =
    payload.isSuperAdmin && payload.role === 'ADMIN'
      ? '/dashboard/admin/super-admin'
      : ROLE_DASHBOARDS[payload.role] || '/dashboard/admin';
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https';

  const response = NextResponse.json({
    user: {
      id: payload.userId,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      schoolId: payload.schoolId,
      hostelHouseId: payload.hostelHouseId,
      isSuperAdmin: payload.isSuperAdmin,
      permissions: payload.permissions,
      jobTitle: payload.jobTitle,
      mustChangePassword,
    },
    redirectTo,
  });

  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
