import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  hasPermission,
  MODULE_KEY_SET,
  parseModuleOverridesJson,
  parsePermissionsJson,
  PERMISSION_KEY_SET,
} from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { deactivateHolderIdCards } from '@/lib/id-cards';
import {
  generateTemporaryPassword,
  isValidEmail,
  normalizeEmail,
  validateNewPassword,
} from '@/lib/password-utils';

const ALLOWED_STAFF_ROLES = new Set([
  'ADMIN',
  'TEACHER',
  'BOARDING_STAFF',
  'MEDICAL_STAFF',
]);

const ALLOWED_STAFF_TYPES = new Set([
  'TEACHING',
  'NON_TEACHING',
  'ADMINISTRATION',
]);

function defaultStaffTypeForRole(role: string): string {
  if (role === 'ADMIN') return 'ADMINISTRATION';
  if (role === 'BOARDING_STAFF' || role === 'MEDICAL_STAFF') return 'NON_TEACHING';
  return 'TEACHING';
}

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STAFF',
  });
  if (error) return error;

  const [staff, hostelHouses, classArms, departments] = await Promise.all([
    prisma.staff.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isSuperAdmin: true,
        staffType: true,
        staffCode: true,
        jobTitle: true,
        departmentId: true,
        department: { select: { id: true, name: true, category: true } },
        delegatedPermissions: true,
        moduleOverrides: true,
        dateOfBirth: true,
        active: true,
        lastLoginAt: true,
        hostelHouseId: true,
        hostelHouse: { select: { id: true, name: true } },
        classArmsFormTeacher: { select: { id: true, label: true } },
        subjectAssignments: {
          select: {
            id: true,
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: [{ isSuperAdmin: 'desc' }, { active: 'desc' }, { name: 'asc' }],
    }),
    prisma.hostelHouse.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.department.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true, category: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return NextResponse.json({
    staff: staff.map((s) => ({
      ...s,
      delegatedPermissions: parsePermissionsJson(s.delegatedPermissions),
      moduleOverrides: parseModuleOverridesJson(s.moduleOverrides),
    })),
    hostelHouses,
    classArms,
    departments,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STAFF',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = normalizeEmail(body?.email);
    const requestedPassword =
      typeof body?.password === 'string' && body.password.trim().length > 0
        ? body.password
        : null;
    const role = typeof body?.role === 'string' ? body.role.trim().toUpperCase() : '';
    const rawStaffType =
      typeof body?.staffType === 'string' ? body.staffType.trim().toUpperCase() : '';
    const staffType = ALLOWED_STAFF_TYPES.has(rawStaffType)
      ? rawStaffType
      : defaultStaffTypeForRole(role);
    const jobTitle =
      typeof body?.jobTitle === 'string' && body.jobTitle.trim()
        ? body.jobTitle.trim()
        : null;
    const staffCode =
      typeof body?.staffCode === 'string' && body.staffCode.trim()
        ? body.staffCode.trim().toUpperCase().slice(0, 40)
        : null;
    const departmentId =
      typeof body?.departmentId === 'string' && body.departmentId.trim()
        ? body.departmentId.trim()
        : null;
    const hostelHouseId =
      typeof body?.hostelHouseId === 'string' && body.hostelHouseId.trim()
        ? body.hostelHouseId.trim()
        : null;
    let dateOfBirth: Date | null = null;
    if (body?.dateOfBirth) {
      const parsedDob = new Date(body.dateOfBirth);
      if (Number.isNaN(parsedDob.getTime())) {
        return NextResponse.json({ error: 'Enter a valid date of birth.' }, { status: 400 });
      }
      dateOfBirth = parsedDob;
    }

    if (!name || !isValidEmail(email) || !ALLOWED_STAFF_ROLES.has(role)) {
      return NextResponse.json(
        {
          error:
            'Enter a name, valid email address, and role.',
        },
        { status: 400 }
      );
    }

    if (role === 'ADMIN' && !hasPermission(session, 'MANAGE_ADMINS')) {
      return NextResponse.json(
        { error: 'Forbidden: creating administrative accounts requires MANAGE_ADMINS permission.' },
        { status: 403 }
      );
    }

    if (body?.isSuperAdmin === true && !session.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: only the School Super Admin may grant Super Admin authority.' },
        { status: 403 }
      );
    }

    if (requestedPassword !== null) {
      const pwErr = validateNewPassword(requestedPassword);
      if (pwErr) {
        return NextResponse.json({ error: pwErr }, { status: 400 });
      }
    }

    const existing = await prisma.staff.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: 'A staff account with this email already exists.' },
        { status: 409 }
      );
    }

    if (departmentId) {
      const dept = await prisma.department.findFirst({
        where: { id: departmentId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!dept) {
        return NextResponse.json(
          { error: 'Selected department does not belong to your school.' },
          { status: 400 }
        );
      }
    }

    if (role === 'BOARDING_STAFF' && hostelHouseId) {
      const house = await prisma.hostelHouse.findFirst({
        where: { id: hostelHouseId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!house) {
        return NextResponse.json(
          { error: 'Selected hostel house does not belong to your school.' },
          { status: 400 }
        );
      }
    }

    let initialPermissions: string[] = [];
    if (role === 'ADMIN') {
      if (session.isSuperAdmin && Array.isArray(body?.delegatedPermissions)) {
        initialPermissions = Array.from(
          new Set(
            body.delegatedPermissions.filter(
              (p: unknown): p is string => typeof p === 'string' && PERMISSION_KEY_SET.has(p)
            )
          )
        );
      } else {
        initialPermissions = DEFAULT_ADMIN_PERMISSIONS;
      }
    }

    const temporaryPassword = requestedPassword ?? generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    const created = await prisma.staff.create({
      data: {
        schoolId: session.schoolId,
        name,
        email,
        passwordHash,
        role,
        isSuperAdmin: session.isSuperAdmin && body?.isSuperAdmin === true && role === 'ADMIN',
        staffType,
        staffCode,
        jobTitle,
        departmentId,
        delegatedPermissions: JSON.stringify(initialPermissions),
        dateOfBirth,
        active: true,
        hostelHouseId: role === 'BOARDING_STAFF' ? hostelHouseId : null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isSuperAdmin: true,
        staffType: true,
        staffCode: true,
        jobTitle: true,
        departmentId: true,
        dateOfBirth: true,
        active: true,
        hostelHouseId: true,
        delegatedPermissions: true,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'STAFF_CREATE',
      targetType: 'Staff',
      targetId: created.id,
      summary: `Created ${role} account for ${created.name} (${created.email})`,
      metadata: { role, staffType, jobTitle, departmentId, hostelHouseId },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        staff: {
          ...created,
          delegatedPermissions: parsePermissionsJson(created.delegatedPermissions),
        },
        temporaryPassword: requestedPassword ? null : temporaryPassword,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create staff error:', err);
    return NextResponse.json({ error: 'Failed to create staff member' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_STAFF',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const staffId = typeof body?.staffId === 'string' ? body.staffId : '';
    if (!staffId) {
      return NextResponse.json({ error: 'Select a staff member.' }, { status: 400 });
    }

    const target = await prisma.staff.findUnique({
      where: { id: staffId },
      select: {
        id: true,
        name: true,
        email: true,
        schoolId: true,
        role: true,
        isSuperAdmin: true,
        active: true,
      },
    });

    if (!target || target.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Staff record not found' }, { status: 404 });
    }

    if (target.isSuperAdmin && !session.isSuperAdmin) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Ordinary administrators cannot modify, suspend, or demote the School Super Admin.',
        },
        { status: 403 }
      );
    }

    const active = typeof body?.active === 'boolean' ? body.active : undefined;
    const role =
      typeof body?.role === 'string' && ALLOWED_STAFF_ROLES.has(body.role)
        ? body.role
        : undefined;
    const name =
      typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : undefined;
    const staffType =
      typeof body?.staffType === 'string' && ALLOWED_STAFF_TYPES.has(body.staffType.toUpperCase())
        ? body.staffType.toUpperCase()
        : undefined;
    const jobTitle =
      body?.jobTitle !== undefined
        ? typeof body.jobTitle === 'string' && body.jobTitle.trim()
          ? body.jobTitle.trim()
          : null
        : undefined;
    const staffCode =
      body?.staffCode !== undefined
        ? typeof body.staffCode === 'string' && body.staffCode.trim()
          ? body.staffCode.trim().toUpperCase().slice(0, 40)
          : null
        : undefined;
    const departmentId =
      body?.departmentId !== undefined
        ? typeof body.departmentId === 'string' && body.departmentId.trim()
          ? body.departmentId.trim()
          : null
        : undefined;
    const hostelHouseId =
      body?.hostelHouseId !== undefined
        ? typeof body.hostelHouseId === 'string' && body.hostelHouseId.trim()
          ? body.hostelHouseId.trim()
          : null
        : undefined;
    let dateOfBirth: Date | null | undefined;
    if (body?.dateOfBirth !== undefined) {
      if (body.dateOfBirth === null || body.dateOfBirth === '') {
        dateOfBirth = null;
      } else {
        const parsedDob = new Date(body.dateOfBirth);
        if (Number.isNaN(parsedDob.getTime())) {
          return NextResponse.json({ error: 'Enter a valid date of birth.' }, { status: 400 });
        }
        dateOfBirth = parsedDob;
      }
    }

    if ((target.role === 'ADMIN' || role === 'ADMIN') && !hasPermission(session, 'MANAGE_ADMINS')) {
      return NextResponse.json(
        { error: 'Forbidden: Managing administrative accounts requires MANAGE_ADMINS permission.' },
        { status: 403 }
      );
    }

    const wantsGovernanceChange =
      Array.isArray(body?.delegatedPermissions) ||
      (body?.moduleOverrides !== undefined && typeof body.moduleOverrides === 'object') ||
      typeof body?.isSuperAdmin === 'boolean';

    if (wantsGovernanceChange && !session.isSuperAdmin) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Only the School Super Admin can delegate permissions, alter Super Admin status, or set module overrides.',
        },
        { status: 403 }
      );
    }

    // Protect admin against self-deactivation/self-demotion and keep >= 1 active ADMIN
    const willBeInactive = active === false;
    const willLoseAdmin = role !== undefined && role !== 'ADMIN';
    if (target.id === session.userId && (willBeInactive || willLoseAdmin)) {
      return NextResponse.json(
        { error: 'Administrators cannot deactivate or demote their own active account.' },
        { status: 400 }
      );
    }

    if (target.role === 'ADMIN' && (willBeInactive || willLoseAdmin)) {
      const otherAdmins = await prisma.staff.count({
        where: {
          schoolId: session.schoolId,
          role: 'ADMIN',
          active: true,
          id: { not: target.id },
        },
      });
      if (otherAdmins === 0) {
        return NextResponse.json(
          { error: 'At least one active school Administrator account must remain enabled.' },
          { status: 400 }
        );
      }
    }

    // Protect last active Super Admin from deactivation or demotion
    const willLoseSuperAdmin =
      body?.isSuperAdmin === false || (role !== undefined && role !== 'ADMIN');
    if (target.isSuperAdmin && (willBeInactive || willLoseSuperAdmin)) {
      const otherSuperAdmins = await prisma.staff.count({
        where: {
          schoolId: session.schoolId,
          isSuperAdmin: true,
          active: true,
          id: { not: target.id },
        },
      });
      if (otherSuperAdmins === 0) {
        return NextResponse.json(
          { error: 'At least one active School Super Admin account must remain enabled.' },
          { status: 400 }
        );
      }
    }

    if (departmentId) {
      const dept = await prisma.department.findFirst({
        where: { id: departmentId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!dept) {
        return NextResponse.json({ error: 'Invalid department.' }, { status: 400 });
      }
    }

    if (hostelHouseId) {
      const house = await prisma.hostelHouse.findFirst({
        where: { id: hostelHouseId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!house) {
        return NextResponse.json({ error: 'Invalid hostel house.' }, { status: 400 });
      }
    }

    let delegatedPermissionsStr: string | undefined;
    if (session.isSuperAdmin && Array.isArray(body?.delegatedPermissions)) {
      const cleanPerms = Array.from(
        new Set(
          body.delegatedPermissions.filter(
            (p: unknown): p is string => typeof p === 'string' && PERMISSION_KEY_SET.has(p)
          )
        )
      );
      delegatedPermissionsStr = JSON.stringify(cleanPerms);
    }

    let moduleOverridesStr: string | undefined;
    if (
      session.isSuperAdmin &&
      body?.moduleOverrides &&
      typeof body.moduleOverrides === 'object'
    ) {
      const cleaned: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(body.moduleOverrides)) {
        if (MODULE_KEY_SET.has(k) && typeof v === 'boolean') {
          cleaned[k] = v;
        }
      }
      moduleOverridesStr = JSON.stringify(cleaned);
    }

    const updated = await prisma.staff.update({
      where: { id: staffId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(active !== undefined ? { active } : {}),
        ...(role !== undefined ? { role } : {}),
        ...(staffType !== undefined ? { staffType } : {}),
        ...(staffCode !== undefined ? { staffCode } : {}),
        ...(jobTitle !== undefined ? { jobTitle } : {}),
        ...(departmentId !== undefined ? { departmentId } : {}),
        ...(hostelHouseId !== undefined ? { hostelHouseId } : {}),
        ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
        ...(delegatedPermissionsStr !== undefined
          ? { delegatedPermissions: delegatedPermissionsStr }
          : {}),
        ...(moduleOverridesStr !== undefined ? { moduleOverrides: moduleOverridesStr } : {}),
        ...(session.isSuperAdmin && typeof body?.isSuperAdmin === 'boolean'
          ? { isSuperAdmin: body.isSuperAdmin }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isSuperAdmin: true,
        staffType: true,
        staffCode: true,
        jobTitle: true,
        departmentId: true,
        delegatedPermissions: true,
        moduleOverrides: true,
        dateOfBirth: true,
        active: true,
        hostelHouseId: true,
      },
    });

    if (active === false && target.active) {
      await deactivateHolderIdCards(prisma, {
        schoolId: session.schoolId,
        holderType: 'STAFF',
        holderId: updated.id,
        mode: 'SUSPEND',
        reason: 'Automatic deactivation: staff account suspended',
        actorId: session.userId,
        actorName: session.name,
      });
    }

    const auditAction =
      active === false
        ? 'STAFF_SUSPEND'
        : active === true && !target.active
          ? 'STAFF_REACTIVATE'
          : delegatedPermissionsStr !== undefined
            ? 'PERMISSIONS_UPDATE'
            : 'STAFF_UPDATE';

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: auditAction,
      targetType: 'Staff',
      targetId: target.id,
      summary:
        auditAction === 'STAFF_SUSPEND'
          ? `Suspended staff account ${target.name} (${target.email})`
          : auditAction === 'STAFF_REACTIVATE'
            ? `Reactivated staff account ${target.name} (${target.email})`
            : auditAction === 'PERMISSIONS_UPDATE'
              ? `Updated delegated permissions for ${target.name}`
              : `Updated staff account ${target.name} (${target.role})`,
      metadata: {
        active,
        role,
        staffType,
        staffCode,
        jobTitle,
        departmentId,
        delegatedPermissionsUpdated: delegatedPermissionsStr !== undefined,
        moduleOverridesUpdated: moduleOverridesStr !== undefined,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      staff: {
        ...updated,
        delegatedPermissions: parsePermissionsJson(updated.delegatedPermissions),
        moduleOverrides: parseModuleOverridesJson(updated.moduleOverrides),
      },
    });
  } catch (err) {
    console.error('Update staff error:', err);
    return NextResponse.json({ error: 'Failed to update staff record' }, { status: 500 });
  }
}
