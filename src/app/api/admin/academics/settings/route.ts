import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'CONFIGURE_SCHOOL',
  });
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      caWeight: true,
      examWeight: true,
    },
  });

  return NextResponse.json({ school });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'CONFIGURE_SCHOOL',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : undefined;
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : undefined;
    const address = typeof body?.address === 'string' ? body.address.trim() : undefined;
    const caWeight = body?.caWeight !== undefined ? Number(body.caWeight) : undefined;
    const examWeight = body?.examWeight !== undefined ? Number(body.examWeight) : undefined;

    if (caWeight !== undefined || examWeight !== undefined) {
      if (
        caWeight === undefined ||
        examWeight === undefined ||
        Number.isNaN(caWeight) ||
        Number.isNaN(examWeight) ||
        caWeight < 0 ||
        examWeight < 0 ||
        Math.abs(caWeight + examWeight - 100) > 0.001
      ) {
        return NextResponse.json(
          { error: 'Continuous assessment weight and exam weight must be non-negative and sum to 100.' },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.school.update({
      where: { id: session.schoolId },
      data: {
        ...(name ? { name } : {}),
        ...(code ? { code } : {}),
        ...(address ? { address } : {}),
        ...(caWeight !== undefined ? { caWeight } : {}),
        ...(examWeight !== undefined ? { examWeight } : {}),
      },
      select: {
        id: true,
        name: true,
        code: true,
        address: true,
        caWeight: true,
        examWeight: true,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'SCHOOL_SETTINGS_UPDATE',
      targetType: 'School',
      targetId: updated.id,
      summary: `Updated school configuration (${updated.name}, ${updated.caWeight}/${updated.examWeight} grading split)`,
      metadata: { name: updated.name, code: updated.code, caWeight: updated.caWeight, examWeight: updated.examWeight },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ school: updated });
  } catch (err) {
    console.error('Update school settings error:', err);
    return NextResponse.json({ error: 'Failed to update school settings' }, { status: 500 });
  }
}

export const PATCH = PUT;
