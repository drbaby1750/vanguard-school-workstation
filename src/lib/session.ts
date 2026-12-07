import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  COOKIE_NAME,
  SessionPayload,
  UserRole,
  computePasswordRevisionTag,
  constantTimeStringEqual,
  verifyToken,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  getSchoolModuleStates,
  hasPermission,
  isModuleAllowedForSession,
  type ModuleKey,
  parseModuleOverridesJson,
  parsePermissionsJson,
  type PermissionKey,
} from '@/lib/governance';

export interface VerifiedSession extends SessionPayload {
  hostelHouseId: string | null;
  isSuperAdmin: boolean;
  permissions: PermissionKey[];
  staffType: string | null;
  jobTitle: string | null;
  moduleOverrides: Record<string, boolean>;
}

export async function doesAccountRequirePasswordChange(
  schoolId: string,
  userId: string
): Promise<boolean> {
  const latestCredEvent = await prisma.auditLog.findFirst({
    where: {
      schoolId,
      targetId: userId,
      action: { in: ['PASSWORD_RESET', 'PASSWORD_CHANGE'] },
    },
    orderBy: { createdAt: 'desc' },
    select: { action: true },
  });
  return latestCredEvent?.action === 'PASSWORD_RESET';
}

/**
 * Reads the HTTP-only session cookie, verifies the JWT, and validates
 * live database status (Staff.active === true or Guardian.active === true)
 * plus password revision tag revocation.
 */
export async function getVerifiedSession(): Promise<VerifiedSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifyToken(token);
  if (!session || !session.pwRev) return null;

  if (session.role === 'PARENT') {
    const guardian = await prisma.guardian.findUnique({
      where: { id: session.userId },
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
    if (!guardian || !guardian.active) return null;
    const expectedTag = await computePasswordRevisionTag(guardian.passwordHash);
    if (!constantTimeStringEqual(session.pwRev, expectedTag)) return null;

    const liveSchoolId = guardian.students[0]?.student.schoolId ?? session.schoolId;
    return {
      userId: guardian.id,
      role: 'PARENT',
      schoolId: liveSchoolId,
      name: guardian.name,
      email: guardian.email,
      hostelHouseId: null,
      isSuperAdmin: false,
      permissions: [],
      staffType: null,
      jobTitle: 'Parent / Guardian',
      moduleOverrides: {},
    };
  }

  const staff = await prisma.staff.findUnique({
    where: { id: session.userId },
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
      staffType: true,
      jobTitle: true,
      delegatedPermissions: true,
      moduleOverrides: true,
    },
  });

  if (!staff || !staff.active) {
    return null;
  }
  const expectedTag = await computePasswordRevisionTag(staff.passwordHash);
  if (!constantTimeStringEqual(session.pwRev, expectedTag)) {
    return null;
  }

  return {
    userId: staff.id,
    role: staff.role as UserRole,
    schoolId: staff.schoolId,
    name: staff.name,
    email: staff.email,
    hostelHouseId: staff.hostelHouseId ?? null,
    isSuperAdmin: Boolean(staff.isSuperAdmin && staff.role === 'ADMIN'),
    permissions: parsePermissionsJson(staff.delegatedPermissions),
    staffType: staff.staffType,
    jobTitle: staff.jobTitle ?? null,
    moduleOverrides: parseModuleOverridesJson(staff.moduleOverrides),
  };
}

export interface ApiAuthOptions {
  requireSuperAdmin?: boolean;
  permission?: PermissionKey;
  moduleKey?: ModuleKey;
}

export async function requireApiAuth(
  allowedRoles?: UserRole[],
  options?: ApiAuthOptions
): Promise<
  | { session: VerifiedSession; error: null }
  | { session: null; error: NextResponse }
> {
  const session = await getVerifiedSession();
  if (!session) {
    return {
      session: null,
      error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  // School Super Admin has unrestricted operational authority across all school portals & modules
  if (session.isSuperAdmin) {
    return { session, error: null };
  }

  if (options?.requireSuperAdmin) {
    return {
      session: null,
      error: NextResponse.json(
        { error: 'Forbidden: School Super Admin authority is required for this operation.' },
        { status: 403 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: 'Forbidden: insufficient permissions for this resource' },
        { status: 403 }
      ),
    };
  }

  if (options?.permission && !hasPermission(session, options.permission)) {
    return {
      session: null,
      error: NextResponse.json(
        {
          error: `Forbidden: delegated permission (${options.permission}) is required. Contact the School Super Admin.`,
        },
        { status: 403 }
      ),
    };
  }

  if (options?.moduleKey) {
    const moduleStates = await getSchoolModuleStates(session.schoolId);
    if (!isModuleAllowedForSession(session, options.moduleKey, moduleStates)) {
      return {
        session: null,
        error: NextResponse.json(
          {
            error: `Access to the ${options.moduleKey} module is currently restricted by the School Super Admin.`,
          },
          { status: 403 }
        ),
      };
    }
  }

  return { session, error: null };
}
