import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { GATE_PASS_CATEGORIES, parseGatePassPolicy } from '@/lib/gate-passes';

const CATEGORY_SET = new Set<string>(GATE_PASS_CATEGORIES);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_GATE_PASSES',
    moduleKey: 'GATE_PASS',
  });
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { id: true, name: true, gatePassPolicyJson: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  return NextResponse.json({
    policy: parseGatePassPolicy(school.gatePassPolicyJson),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_GATE_PASSES',
    moduleKey: 'GATE_PASS',
  });
  if (error) return error;

  if (!session.isSuperAdmin && !session.permissions.includes('CONFIGURE_SCHOOL') && !session.permissions.includes('MANAGE_GATE_PASSES')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { gatePassPolicyJson: true },
    });
    const current = parseGatePassPolicy(school?.gatePassPolicyJson);

    const mandatoryCats = Array.isArray(body.mandatoryParentCategories)
      ? Array.from(
          new Set(
            body.mandatoryParentCategories.filter(
              (c: unknown): c is string => typeof c === 'string' && CATEGORY_SET.has(c)
            )
          )
        )
      : current.mandatoryParentCategories;

    const hoursRaw =
      body.defaultValidityHours !== undefined
        ? Number(body.defaultValidityHours)
        : current.defaultValidityHours;
    if (!Number.isFinite(hoursRaw) || hoursRaw < 1 || hoursRaw > 168) {
      return NextResponse.json(
        { error: 'Default gate pass validity window must be between 1 and 168 hours.' },
        { status: 400 }
      );
    }

    const nextPolicy = {
      mandatoryParentCategories: mandatoryCats,
      allowEmergencyAdminOverride:
        typeof body.allowEmergencyAdminOverride === 'boolean'
          ? body.allowEmergencyAdminOverride
          : current.allowEmergencyAdminOverride,
      defaultValidityHours: Math.round(hoursRaw),
      notifyGuardiansOnDeparture:
        typeof body.notifyGuardiansOnDeparture === 'boolean'
          ? body.notifyGuardiansOnDeparture
          : current.notifyGuardiansOnDeparture,
      notifyGuardiansOnReturn:
        typeof body.notifyGuardiansOnReturn === 'boolean'
          ? body.notifyGuardiansOnReturn
          : current.notifyGuardiansOnReturn,
      notifyOnOverdue:
        typeof body.notifyOnOverdue === 'boolean'
          ? body.notifyOnOverdue
          : current.notifyOnOverdue,
    };

    await prisma.school.update({
      where: { id: session.schoolId },
      data: { gatePassPolicyJson: JSON.stringify(nextPolicy) },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'GATE_PASS_SETTINGS_UPDATED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: `Updated gate pass policy (${nextPolicy.mandatoryParentCategories.length} categories require guardian auth, emergency override: ${nextPolicy.allowEmergencyAdminOverride})`,
      metadata: nextPolicy,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ policy: nextPolicy });
  } catch (err) {
    console.error('[PUT /api/gate-passes/settings]', err);
    return NextResponse.json({ error: 'Failed to update gate pass policy.' }, { status: 500 });
  }
}
