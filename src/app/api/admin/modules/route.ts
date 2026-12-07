import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import {
  getSchoolModuleStates,
  MODULE_CATALOG,
  MODULE_KEY_SET,
  parseModuleOverridesJson,
} from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { UserRole } from '@/lib/auth';

const VALID_ROLES = new Set<UserRole>([
  'ADMIN',
  'TEACHER',
  'BOARDING_STAFF',
  'MEDICAL_STAFF',
  'PARENT',
]);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
  });
  if (error) return error;

  const [modules, staffOverrides] = await Promise.all([
    getSchoolModuleStates(session.schoolId),
    prisma.staff.findMany({
      where: { schoolId: session.schoolId, isSuperAdmin: false },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        staffType: true,
        jobTitle: true,
        active: true,
        moduleOverrides: true,
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    }),
  ]);

  return NextResponse.json({
    modules,
    staffOverrides: staffOverrides.map((s) => ({
      ...s,
      moduleOverrides: parseModuleOverridesJson(s.moduleOverrides),
    })),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    requireSuperAdmin: true,
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    // Mode 1: Update per-staff module overrides
    if (typeof body.staffId === 'string' && body.staffId.trim()) {
      const target = await prisma.staff.findFirst({
        where: { id: body.staffId.trim(), schoolId: session.schoolId },
        select: { id: true, name: true, isSuperAdmin: true, moduleOverrides: true },
      });
      if (!target) {
        return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
      }
      if (target.isSuperAdmin) {
        return NextResponse.json(
          { error: 'School Super Admin retains unrestricted module access.' },
          { status: 400 }
        );
      }

      const rawOverrides =
        body.moduleOverrides && typeof body.moduleOverrides === 'object'
          ? body.moduleOverrides
          : {};
      const cleaned: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(rawOverrides)) {
        if (MODULE_KEY_SET.has(k) && typeof v === 'boolean') {
          cleaned[k] = v;
        }
      }

      await prisma.staff.update({
        where: { id: target.id },
        data: { moduleOverrides: JSON.stringify(cleaned) },
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'STAFF_MODULE_OVERRIDE_UPDATE',
        targetType: 'Staff',
        targetId: target.id,
        summary: `Updated per-user module overrides for ${target.name}`,
        metadata: { moduleOverrides: cleaned },
        ipAddress: getRequestIp(request),
      });

      const modules = await getSchoolModuleStates(session.schoolId);
      return NextResponse.json({ modules, savedStaffOverrides: cleaned });
    }

    // Mode 2: Update school-wide SchoolModuleAccess policy
    const moduleKey = typeof body.moduleKey === 'string' ? body.moduleKey.trim().toUpperCase() : '';
    if (!MODULE_KEY_SET.has(moduleKey)) {
      return NextResponse.json({ error: 'Invalid moduleKey.' }, { status: 400 });
    }

    const def = MODULE_CATALOG.find((m) => m.key === moduleKey)!;
    const current = await prisma.schoolModuleAccess.findUnique({
      where: { schoolId_moduleKey: { schoolId: session.schoolId, moduleKey } },
    });

    const enabled =
      typeof body.enabled === 'boolean' ? body.enabled : (current?.enabled ?? true);

    let allowedRoles: UserRole[] = def.defaultAllowedRoles;
    if (Array.isArray(body.allowedRoles)) {
      const filtered = body.allowedRoles.filter(
        (r: unknown): r is UserRole => typeof r === 'string' && VALID_ROLES.has(r as UserRole)
      );
      allowedRoles = Array.from(new Set(filtered));
    } else if (current) {
      try {
        const parsed = JSON.parse(current.allowedRoles);
        if (Array.isArray(parsed)) {
          allowedRoles = parsed.filter((r: unknown): r is UserRole =>
            VALID_ROLES.has(r as UserRole)
          );
        }
      } catch {
        allowedRoles = def.defaultAllowedRoles;
      }
    }

    await prisma.schoolModuleAccess.upsert({
      where: { schoolId_moduleKey: { schoolId: session.schoolId, moduleKey } },
      update: {
        enabled,
        allowedRoles: JSON.stringify(allowedRoles),
        updatedById: session.userId,
      },
      create: {
        schoolId: session.schoolId,
        moduleKey,
        label: def.label,
        enabled,
        allowedRoles: JSON.stringify(allowedRoles),
        updatedById: session.userId,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'MODULE_ACCESS_UPDATE',
      targetType: 'SchoolModuleAccess',
      targetId: moduleKey,
      summary: `${enabled ? 'Enabled' : 'Disabled'} module ${def.label} (roles: ${allowedRoles.join(', ') || 'Super Admin only'})`,
      metadata: { moduleKey, enabled, allowedRoles },
      ipAddress: getRequestIp(request),
    });

    const modules = await getSchoolModuleStates(session.schoolId);
    return NextResponse.json({ modules });
  } catch (err) {
    console.error('[PUT /api/admin/modules]', err);
    return NextResponse.json({ error: 'Failed to update module access.' }, { status: 500 });
  }
}
