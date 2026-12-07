import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { hasPermission } from '@/lib/governance';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { recordGatePassEvent } from '@/lib/gate-passes';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'GATE_PASS' }
  );
  if (error) return error;

  if (session.role === 'ADMIN' && !hasPermission(session, 'MANAGE_GATE_PASSES')) {
    return NextResponse.json(
      { error: 'You do not have permission to view gate movements.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('studentId')?.trim() || null;
  const classArmId = searchParams.get('classArmId')?.trim() || undefined;
  const sessionId = searchParams.get('sessionId')?.trim() || undefined;
  const direction = searchParams.get('direction')?.trim().toUpperCase() || undefined;
  const fromRaw = searchParams.get('from')?.trim() || undefined;
  const toRaw = searchParams.get('to')?.trim() || undefined;
  const search = searchParams.get('search')?.trim() || undefined;

  let studentScopeWhere: Record<string, unknown> = { schoolId: session.schoolId };
  if (session.role === 'PARENT') {
    const scope = await resolveParentAccessibleStudentIds(session, studentId);
    if (scope.error) return scope.error;
    studentScopeWhere = { schoolId: session.schoolId, id: { in: scope.targetIds } };
  } else if (session.role === 'BOARDING_STAFF') {
    if (!session.hostelHouseId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    studentScopeWhere = {
      schoolId: session.schoolId,
      isBoarder: true,
      hostelAssignment: { houseId: session.hostelHouseId },
    };
  } else if (session.role === 'TEACHER') {
    const armIds = await getTeacherClassArmIds(session.userId, session.schoolId);
    studentScopeWhere = { schoolId: session.schoolId, classArmId: { in: armIds } };
  }

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (fromRaw) {
    const d = new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
  }
  if (toRaw) {
    const d = new Date(toRaw);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      dateFilter.lte = d;
    }
  }

  const movements = await prisma.gateMovementLog.findMany({
    where: {
      schoolId: session.schoolId,
      student: {
        ...studentScopeWhere,
        ...(classArmId ? { classArmId } : {}),
        ...(studentId && session.role !== 'PARENT' ? { id: studentId } : {}),
      },
      ...(sessionId ? { gatePass: { sessionId } } : {}),
      ...(direction === 'OUT' || direction === 'IN' ? { direction } : {}),
      ...(Object.keys(dateFilter).length > 0 ? { recordedAt: dateFilter } : {}),
      ...(search
        ? {
            OR: [
              { gatePass: { passNumber: { contains: search, mode: 'insensitive' } } },
              { gatePass: { reason: { contains: search, mode: 'insensitive' } } },
              { student: { firstName: { contains: search, mode: 'insensitive' } } },
              { student: { lastName: { contains: search, mode: 'insensitive' } } },
              { student: { regNumber: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    },
    include: {
      gatePass: {
        select: {
          passNumber: true,
          category: true,
          reason: true,
          expectedReturnAt: true,
          approvedBy: { select: { name: true } },
        },
      },
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
          isBoarder: true,
          classArm: { select: { label: true } },
        },
      },
      recordedBy: { select: { id: true, name: true, role: true } },
    },
    orderBy: { recordedAt: 'desc' },
    take: 300,
  });

  return NextResponse.json({ movements });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_GATE_PASSES',
    moduleKey: 'GATE_PASS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const movementId = typeof body?.movementId === 'string' ? body.movementId.trim() : '';
    const correctionNote =
      typeof body?.correctionNote === 'string' ? body.correctionNote.trim().slice(0, 300) : '';

    if (!movementId || !correctionNote) {
      return NextResponse.json(
        { error: 'A movement record and correction note are required.' },
        { status: 400 }
      );
    }

    const logRow = await prisma.gateMovementLog.findFirst({
      where: { id: movementId, schoolId: session.schoolId },
      include: {
        gatePass: { select: { id: true, passNumber: true, status: true } },
        student: { select: { firstName: true, lastName: true, regNumber: true } },
      },
    });
    if (!logRow) {
      return NextResponse.json({ error: 'Movement log not found.' }, { status: 404 });
    }

    const now = new Date();
    const updated = await prisma.gateMovementLog.update({
      where: { id: logRow.id },
      data: {
        correctionNote,
        correctedByName: session.name,
        correctedAt: now,
      },
    });

    await recordGatePassEvent(prisma, {
      schoolId: session.schoolId,
      gatePassId: logRow.gatePassId,
      eventType: 'MOVEMENT_NOTE_CORRECTED',
      fromStatus: logRow.gatePass.status,
      toStatus: logRow.gatePass.status,
      reason: `Authorized correction on ${logRow.direction} movement log: ${correctionNote}`,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'GATE_MOVEMENT_NOTE_CORRECTED',
      targetType: 'GateMovementLog',
      targetId: logRow.id,
      summary: `Appended administrative correction note to ${logRow.direction} log for ${logRow.gatePass.passNumber} (${logRow.student.firstName} ${logRow.student.lastName}): ${correctionNote}`,
      metadata: {
        movementId: logRow.id,
        passNumber: logRow.gatePass.passNumber,
        correctionNote,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ movement: updated });
  } catch (err) {
    console.error('[PATCH /api/gate-passes/movements]', err);
    return NextResponse.json({ error: 'Failed to append correction note.' }, { status: 500 });
  }
}
