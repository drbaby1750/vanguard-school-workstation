import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

const VALID_ATTENDANCE_STATUSES = new Set(['PRESENT', 'ABSENT', 'LATE']);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ATTENDANCE',
    moduleKey: 'ATTENDANCE',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmId = searchParams.get('classArmId') || undefined;
  const hostelHouseId = searchParams.get('hostelHouseId') || undefined;
  const studentId = searchParams.get('studentId') || undefined;
  const mode = searchParams.get('mode') || undefined; // 'classroom' | 'boarding'
  const from = searchParams.get('from');
  const to = searchParams.get('to');

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      dateFilter.lte = d;
    }
  }

  const [records, classArms, hostelHouses] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          ...(classArmId ? { classArmId } : {}),
          ...(hostelHouseId ? { hostelAssignment: { houseId: hostelHouseId } } : {}),
        },
        ...(studentId ? { studentId } : {}),
        ...(mode === 'classroom'
          ? { classArmSubjectId: { not: null } }
          : mode === 'boarding'
          ? { classArmSubjectId: null }
          : {}),
        ...(Object.keys(dateFilter).length > 0 ? { date: dateFilter } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            isBoarder: true,
            classArm: { select: { id: true, label: true } },
            hostelAssignment: {
              include: { house: { select: { id: true, name: true } } },
            },
          },
        },
        classArmSubject: {
          include: {
            classArm: { select: { id: true, label: true } },
            subject: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: { date: 'desc' },
      take: 200,
    }),
    prisma.classArm.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.hostelHouse.findMany({
      where: { schoolId: session.schoolId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return NextResponse.json({ records, classArms, hostelHouses });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_ATTENDANCE',
    moduleKey: 'ATTENDANCE',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const status = typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';

    if (!id || !VALID_ATTENDANCE_STATUSES.has(status)) {
      return NextResponse.json(
        { error: 'Select an attendance record and a valid status (Present, Absent, or Late).' },
        { status: 400 }
      );
    }

    const existing = await prisma.attendance.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, schoolId: true, firstName: true, lastName: true, regNumber: true } },
      },
    });

    if (!existing || existing.student.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Attendance record not found.' }, { status: 404 });
    }

    const updated = await prisma.attendance.update({
      where: { id: existing.id },
      data: { status },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'ATTENDANCE_CORRECT',
      targetType: 'Attendance',
      targetId: updated.id,
      summary: `Updated attendance for ${existing.student.firstName} ${existing.student.lastName} (${existing.student.regNumber}) from ${existing.status} to ${status}`,
      metadata: {
        previousStatus: existing.status,
        newStatus: status,
        date: existing.date.toISOString(),
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ record: updated });
  } catch (err) {
    console.error('Correct attendance error:', err);
    return NextResponse.json({ error: 'Failed to update attendance record' }, { status: 500 });
  }
}
