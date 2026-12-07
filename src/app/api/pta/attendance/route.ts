import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { PTA_ATTENDANCE_STATUSES } from '@/lib/pta';

const STATUS_SET = new Set<string>(PTA_ATTENDANCE_STATUSES);
const CATEGORY_SET = new Set<string>([
  'PARENT',
  'GUARDIAN',
  'STAFF',
  'ORGANIZER',
  'REPRESENTATIVE',
]);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'RECORD_PTA_ATTENDANCE',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const attendeeCategory =
      typeof body.attendeeCategory === 'string' &&
      CATEGORY_SET.has(body.attendeeCategory.trim().toUpperCase())
        ? body.attendeeCategory.trim().toUpperCase()
        : 'PARENT';
    const guardianId =
      typeof body.guardianId === 'string' && body.guardianId.trim() ? body.guardianId.trim() : null;
    const staffId =
      typeof body.staffId === 'string' && body.staffId.trim() ? body.staffId.trim() : null;
    const studentId =
      typeof body.studentId === 'string' && body.studentId.trim() ? body.studentId.trim() : null;
    const status =
      typeof body.status === 'string' && STATUS_SET.has(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : 'PRESENT';
    const remarks =
      typeof body.remarks === 'string' && body.remarks.trim()
        ? body.remarks.trim().slice(0, 300)
        : null;

    if (!meetingId) {
      return NextResponse.json({ error: 'Please select a PTA meeting.' }, { status: 400 });
    }

    const meeting = await prisma.ptaMeeting.findFirst({
      where: { id: meetingId, schoolId: session.schoolId },
      select: { id: true, meetingCode: true, status: true },
    });
    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }
    if (meeting.status === 'CANCELLED') {
      return NextResponse.json(
        { error: 'Cannot record attendance on a cancelled PTA meeting.' },
        { status: 400 }
      );
    }

    let resolvedName =
      typeof body.attendeeName === 'string' ? body.attendeeName.trim().slice(0, 120) : '';
    let resolvedClassLabel =
      typeof body.classArmLabel === 'string' && body.classArmLabel.trim()
        ? body.classArmLabel.trim().slice(0, 40)
        : null;

    if (guardianId) {
      const guardian = await prisma.guardian.findFirst({
        where: {
          id: guardianId,
          students: { some: { student: { schoolId: session.schoolId } } },
        },
        select: {
          id: true,
          name: true,
          students: {
            where: { student: { schoolId: session.schoolId } },
            take: 1,
            select: { student: { select: { id: true, classArm: { select: { label: true } } } } },
          },
        },
      });
      if (!guardian) {
        return NextResponse.json({ error: 'Parent not found in this school.' }, { status: 404 });
      }
      if (!resolvedName) resolvedName = guardian.name;
      if (!resolvedClassLabel) {
        resolvedClassLabel = guardian.students[0]?.student.classArm.label ?? null;
      }
    }

    if (staffId) {
      const staff = await prisma.staff.findFirst({
        where: { id: staffId, schoolId: session.schoolId },
        select: { id: true, name: true },
      });
      if (!staff) {
        return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
      }
      if (!resolvedName) resolvedName = staff.name;
    }

    if (!resolvedName) {
      return NextResponse.json({ error: 'Attendee name is required.' }, { status: 400 });
    }

    const now = new Date();
    const checkInTime =
      status === 'PRESENT' || status === 'LATE'
        ? body.checkInTime
          ? new Date(body.checkInTime)
          : now
        : null;

    let created;
    try {
      created = await prisma.ptaAttendance.create({
        data: {
          schoolId: session.schoolId,
          meetingId: meeting.id,
          attendeeCategory,
          guardianId,
          staffId,
          studentId,
          attendeeName: resolvedName,
          classArmLabel: resolvedClassLabel,
          status,
          checkInTime,
          recordedById: session.userId,
          recordedByName: session.name,
          remarks,
          correctionHistoryJson: '[]',
        },
      });
    } catch (dupErr) {
      if (dupErr instanceof Prisma.PrismaClientKnownRequestError && dupErr.code === 'P2002') {
        return NextResponse.json(
          {
            error: `Attendance already recorded for ${resolvedName} in this meeting. Use attendance correction instead.`,
          },
          { status: 409 }
        );
      }
      throw dupErr;
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ATTENDANCE_RECORDED',
      targetType: 'PtaAttendance',
      targetId: created.id,
      summary: `Recorded ${status} (${attendeeCategory}) for ${resolvedName} at ${meeting.meetingCode}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ attendance: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/pta/attendance]', err);
    return NextResponse.json({ error: 'Failed to record attendance.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'RECORD_PTA_ATTENDANCE',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Attendance id is required.' }, { status: 400 });
    }

    const existing = await prisma.ptaAttendance.findFirst({
      where: { id, schoolId: session.schoolId },
      include: { meeting: { select: { meetingCode: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Attendance record not found.' }, { status: 404 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'CORRECT';

    if (action === 'CHECK_OUT') {
      const checkOutTime = body.checkOutTime ? new Date(body.checkOutTime) : new Date();
      const updated = await prisma.ptaAttendance.update({
        where: { id: existing.id },
        data: { checkOutTime },
      });
      return NextResponse.json({ attendance: updated });
    }

    const nextStatus =
      typeof body.status === 'string' && STATUS_SET.has(body.status.trim().toUpperCase())
        ? body.status.trim().toUpperCase()
        : existing.status;
    const correctionReason =
      typeof body.correctionReason === 'string' ? body.correctionReason.trim().slice(0, 300) : '';

    if (nextStatus !== existing.status && !correctionReason) {
      return NextResponse.json(
        { error: 'A correction reason is mandatory when altering recorded PTA attendance.' },
        { status: 400 }
      );
    }

    let history: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(existing.correctionHistoryJson);
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      history = [];
    }

    if (nextStatus !== existing.status || correctionReason) {
      history.push({
        previousStatus: existing.status,
        nextStatus,
        reason: correctionReason || 'Updated remarks',
        correctedById: session.userId,
        correctedByName: session.name,
        correctedAt: new Date().toISOString(),
      });
    }

    const updated = await prisma.ptaAttendance.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        remarks:
          typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 300) : existing.remarks,
        correctionHistoryJson: JSON.stringify(history),
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_ATTENDANCE_CORRECTED',
      targetType: 'PtaAttendance',
      targetId: existing.id,
      summary: `Corrected PTA attendance for ${existing.attendeeName} (${existing.status} -> ${nextStatus}) on ${existing.meeting.meetingCode}: ${correctionReason}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ attendance: updated });
  } catch (err) {
    console.error('[PATCH /api/pta/attendance]', err);
    return NextResponse.json({ error: 'Failed to update attendance.' }, { status: 500 });
  }
}
