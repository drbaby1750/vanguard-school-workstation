import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

const ALLOWED_TYPES = new Set(['MERIT', 'DEMERIT', 'INCIDENT']);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_CONDUCT',
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get('studentId') || undefined;
  const type = searchParams.get('type') || undefined;

  const [logs, students] = await Promise.all([
    prisma.behaviorLog.findMany({
      where: {
        student: { schoolId: session.schoolId },
        ...(studentId ? { studentId } : {}),
        ...(type && ALLOWED_TYPES.has(type) ? { type } : {}),
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.student.findMany({
      where: { schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        regNumber: true,
        classArm: { select: { id: true, label: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ]);

  return NextResponse.json({ logs, students });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_CONDUCT',
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  try {
    const body = await request.json();
    const studentId = typeof body?.studentId === 'string' ? body.studentId : '';
    const type = typeof body?.type === 'string' ? body.type.trim().toUpperCase() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : 'General';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    const points = Number.isFinite(Number(body?.points)) ? Number(body.points) : 0;

    if (!studentId || !ALLOWED_TYPES.has(type) || !title || !description) {
      return NextResponse.json(
        { error: 'Student, entry type, title, and description are required.' },
        { status: 400 }
      );
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, schoolId: true },
    });
    if (!student || student.schoolId !== session.schoolId) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const log = await prisma.behaviorLog.create({
      data: {
        studentId,
        recordedById: session.userId,
        type,
        category,
        title,
        description,
        points,
      },
      include: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { id: true, label: true } },
          },
        },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BEHAVIOR_LOG_CREATE',
      targetType: 'BehaviorLog',
      targetId: log.id,
      summary: `Logged ${type} (${title}) for ${log.student.firstName} ${log.student.lastName}`,
      metadata: { studentId, type, category, points },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ log }, { status: 201 });
  } catch (err) {
    console.error('Create behavior log error:', err);
    return NextResponse.json({ error: 'Failed to save behaviour log.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_CONDUCT',
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id : '';
    const existing = await prisma.behaviorLog.findFirst({
      where: { id, student: { schoolId: session.schoolId } },
      include: { student: { select: { firstName: true, lastName: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Behaviour log not found.' }, { status: 404 });
    }

    const type =
      typeof body?.type === 'string' && ALLOWED_TYPES.has(body.type.trim().toUpperCase())
        ? body.type.trim().toUpperCase()
        : undefined;
    const category =
      typeof body?.category === 'string' && body.category.trim() ? body.category.trim() : undefined;
    const title =
      typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : undefined;
    const description =
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim()
        : undefined;
    const points =
      body?.points !== undefined && Number.isFinite(Number(body.points))
        ? Number(body.points)
        : undefined;

    const updated = await prisma.behaviorLog.update({
      where: { id: existing.id },
      data: {
        ...(type ? { type } : {}),
        ...(category ? { category } : {}),
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        ...(points !== undefined ? { points } : {}),
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BEHAVIOR_LOG_UPDATE',
      targetType: 'BehaviorLog',
      targetId: updated.id,
      summary: `Updated behavior log "${updated.title}" for ${existing.student.firstName} ${existing.student.lastName}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ log: updated });
  } catch (err) {
    console.error('Update behavior log error:', err);
    return NextResponse.json({ error: 'Failed to update behaviour log.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_CONDUCT',
    moduleKey: 'CONDUCT',
  });
  if (error) return error;

  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => null);
    const id =
      (typeof body?.id === 'string' && body.id.trim()) ||
      searchParams.get('id')?.trim() ||
      '';
    const existing = await prisma.behaviorLog.findFirst({
      where: { id, student: { schoolId: session.schoolId } },
      include: { student: { select: { firstName: true, lastName: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Behaviour log not found.' }, { status: 404 });
    }

    await prisma.behaviorLog.delete({ where: { id: existing.id } });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BEHAVIOR_LOG_DELETE',
      targetType: 'BehaviorLog',
      targetId: existing.id,
      summary: `Removed behavior log "${existing.title}" for ${existing.student.firstName} ${existing.student.lastName}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ deletedId: existing.id });
  } catch (err) {
    console.error('Delete behavior log error:', err);
    return NextResponse.json({ error: 'Failed to delete behaviour log.' }, { status: 500 });
  }
}
