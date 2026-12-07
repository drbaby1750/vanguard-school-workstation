import { prisma } from '@/lib/prisma';
import {
  MODULE_CATALOG,
  ModuleStateView,
  parseAllowedRolesJson,
} from '@/lib/governance-catalog';

export * from '@/lib/governance-catalog';

export async function ensureSchoolModules(schoolId: string): Promise<void> {
  const existing = await prisma.schoolModuleAccess.findMany({
    where: { schoolId },
    select: { moduleKey: true },
  });
  const existingKeys = new Set(existing.map((e) => e.moduleKey));
  const missing = MODULE_CATALOG.filter((m) => !existingKeys.has(m.key));

  if (missing.length > 0) {
    await prisma.schoolModuleAccess.createMany({
      data: missing.map((m) => ({
        schoolId,
        moduleKey: m.key,
        label: m.label,
        enabled: true,
        allowedRoles: JSON.stringify(m.defaultAllowedRoles),
      })),
      skipDuplicates: true,
    });
  }
}

export async function getSchoolModuleStates(schoolId: string): Promise<ModuleStateView[]> {
  await ensureSchoolModules(schoolId);
  const rows = await prisma.schoolModuleAccess.findMany({
    where: { schoolId },
  });
  const byKey = new Map(rows.map((r) => [r.moduleKey, r]));

  return MODULE_CATALOG.map((def) => {
    const row = byKey.get(def.key);
    return {
      moduleKey: def.key,
      label: row?.label ?? def.label,
      description: def.description,
      enabled: row ? row.enabled : true,
      allowedRoles: row
        ? parseAllowedRolesJson(row.allowedRoles, def.defaultAllowedRoles)
        : def.defaultAllowedRoles,
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    };
  });
}
