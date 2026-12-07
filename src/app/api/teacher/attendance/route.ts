import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { verifyTeacherSubjectAccess } from '@/lib/teacher-guard';
import { logServerError } from '@/lib/logger';

const ALLOWED_STATUSES = new Set(['PRESENT', 'ABSENT', 'LATE']);

interface IncomingAttendanceRecord {
  studentId: string;
  classArmSubjectId?: string;
  date?: string;
  status: string;
  recordedOffline?: boolean;
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'ATTENDANCE' });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const classArmSubjectId = searchParams.get('classArmSubjectId') || '';

  if (classArmSubjectId) {
    const guard = await verifyTeacherSubjectAccess(session, classArmSubjectId);
    if (!guard.allowed) {
      return NextResponse.json(
        { error: 'Forbidden: outside assigned subject scope' },
        { status: guard.status }
      );
    }
  }

  const records = await prisma.attendance.findMany({
    where: {
      classArmSubjectId: classArmSubjectId
        ? classArmSubjectId
        : { not: null },
      classArmSubject: {
        classArm: { schoolId: session.schoolId },
        ...(session.role === 'TEACHER' ? { teacherId: session.userId } : {}),
      },
    },
    include: {
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          regNumber: true,
        },
      },
      classArmSubject: {
        include: {
          classArm: { select: { label: true } },
          subject: { select: { name: true, code: true } },
        },
      },
    },
    orderBy: { date: 'desc' },
    take: 100,
  });

  return NextResponse.json({ records });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['TEACHER', 'ADMIN'], { moduleKey: 'ATTENDANCE' });
  if (error) return error;

  try {
    const body = await request.json();
    const topClassArmSubjectId =
      typeof body?.classArmSubjectId === 'string' ? body.classArmSubjectId : '';
    const topDate = typeof body?.date === 'string' ? body.date : undefined;
    const topOffline = Boolean(body?.recordedOffline);

    const rawRecords: IncomingAttendanceRecord[] = Array.isArray(body?.records)
      ? body.records
      : [];

    if (rawRecords.length === 0) {
      return NextResponse.json(
        { error: 'Attendance records array is required' },
        { status: 400 }
      );
    }

    if (rawRecords.length > 200) {
      return NextResponse.json(
        { error: 'Attendance sync is limited to 200 records per batch.' },
        { status: 400 }
      );
    }

    const subjectIdSet = new Set<string>();
    for (const r of rawRecords) {
      const cid = r.classArmSubjectId || topClassArmSubjectId;
      if (!cid) {
        return NextResponse.json(
          { error: 'Select a class subject for classroom attendance.' },
          { status: 400 }
        );
      }
      subjectIdSet.add(cid);
    }

    const subjectClassArmMap = new Map<string, string>();
    for (const cid of Array.from(subjectIdSet)) {
      const guard = await verifyTeacherSubjectAccess(session, cid);
      if (!guard.allowed || !guard.assignment) {
        return NextResponse.json(
          { error: 'Forbidden: you are not assigned to this class subject' },
          { status: guard.status }
        );
      }
      subjectClassArmMap.set(cid, guard.assignment.classArmId);
    }

    const studentIds = Array.from(
      new Set(
        rawRecords
          .map((r) => (typeof r?.studentId === 'string' ? r.studentId : ''))
          .filter(Boolean)
      )
    );

    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: studentIds },
        schoolId: session.schoolId,
      },
      select: { id: true, classArmId: true },
    });

    const studentArmMap = new Map(validStudents.map((s) => [s.id, s.classArmId]));

    for (const rec of rawRecords) {
      const cid = rec.classArmSubjectId || topClassArmSubjectId;
      const expectedArmId = subjectClassArmMap.get(cid);
      const actualArmId = studentArmMap.get(rec.studentId);
      if (!actualArmId || actualArmId !== expectedArmId) {
        return NextResponse.json(
          { error: 'Forbidden: one or more students do not belong to the assigned class arm' },
          { status: 403 }
        );
      }
      const status = typeof rec.status === 'string' ? rec.status.toUpperCase() : '';
      if (!ALLOWED_STATUSES.has(status)) {
        return NextResponse.json(
          { error: 'Attendance status must be Present, Absent, or Late.' },
          { status: 400 }
        );
      }
    }

    const syncedCount = await prisma.$transaction(async (tx) => {
      let count = 0;
      for (const rec of rawRecords) {
        const cid = rec.classArmSubjectId || topClassArmSubjectId;
        const status = rec.status.toUpperCase();
        const dateStr = (rec.date || topDate || new Date().toISOString()).slice(0, 10);
        const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
        const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
        const canonicalDate = new Date(`${dateStr}T08:30:00.000Z`);
        const recordedOffline = Boolean(rec.recordedOffline ?? topOffline);

        const existing = await tx.attendance.findFirst({
          where: {
            studentId: rec.studentId,
            classArmSubjectId: cid,
            date: { gte: dayStart, lte: dayEnd },
          },
          select: { id: true },
        });

        if (existing) {
          await tx.attendance.update({
            where: { id: existing.id },
            data: { status, recordedOffline },
          });
        } else {
          await tx.attendance.create({
            data: {
              studentId: rec.studentId,
              classArmSubjectId: cid,
              date: canonicalDate,
              status,
              recordedOffline,
            },
          });
        }
        count++;
      }
      return count;
    });

    return NextResponse.json({ ok: true, syncedCount });
  } catch (err) {
    logServerError('POST /api/teacher/attendance', err);
    return NextResponse.json({ error: 'Failed to sync classroom attendance' }, { status: 500 });
  }
}
