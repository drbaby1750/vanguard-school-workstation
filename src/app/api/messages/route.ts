import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';
import { logServerError } from '@/lib/logger';

async function resolveStaffAllowedGuardianIds(session: {
  userId: string;
  role: string;
  schoolId: string;
  hostelHouseId: string | null;
}): Promise<string[] | null> {
  // ADMIN and MEDICAL_STAFF may message any active guardian in their school
  if (session.role === 'ADMIN' || session.role === 'MEDICAL_STAFF') {
    return null;
  }

  if (session.role === 'TEACHER') {
    const armIds = await getTeacherClassArmIds(session.userId, session.schoolId);
    if (armIds.length === 0) return [];
    const links = await prisma.studentGuardian.findMany({
      where: {
        student: { schoolId: session.schoolId, classArmId: { in: armIds } },
      },
      select: { guardianId: true },
    });
    return Array.from(new Set(links.map((l) => l.guardianId)));
  }

  if (session.role === 'BOARDING_STAFF') {
    if (!session.hostelHouseId) return [];
    const links = await prisma.studentGuardian.findMany({
      where: {
        student: {
          schoolId: session.schoolId,
          isBoarder: true,
          hostelAssignment: { houseId: session.hostelHouseId },
        },
      },
      select: { guardianId: true },
    });
    return Array.from(new Set(links.map((l) => l.guardianId)));
  }

  return [];
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'COMMUNICATIONS' }
  );
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get('scope');

  if (scope === 'school' && !session.isSuperAdmin) {
    return NextResponse.json(
      {
        error:
          'Forbidden: delegated administrators cannot access messages not directed to them.',
      },
      { status: 403 }
    );
  }

  let messageWhere: Record<string, unknown> = {
    OR: [{ senderId: session.userId }, { recipientId: session.userId }],
  };

  if (scope === 'school' && session.isSuperAdmin) {
    const [schoolStaffIds, schoolGuardianIds] = await Promise.all([
      prisma.staff.findMany({
        where: { schoolId: session.schoolId },
        select: { id: true },
      }),
      prisma.guardian.findMany({
        where: { students: { some: { student: { schoolId: session.schoolId } } } },
        select: { id: true },
      }),
    ]);
    const validIds = [
      ...schoolStaffIds.map((s) => s.id),
      ...schoolGuardianIds.map((g) => g.id),
    ];
    messageWhere = {
      AND: [{ senderId: { in: validIds } }, { recipientId: { in: validIds } }],
    };
  }

  const allowedGuardianIds =
    session.role !== 'PARENT'
      ? await resolveStaffAllowedGuardianIds(session)
      : [];

  const [messages, unreadCount, staffContacts, guardianContacts] = await Promise.all([
    prisma.directMessage.findMany({
      where: messageWhere,
      orderBy: { createdAt: 'desc' },
      take: 80,
    }),
    prisma.directMessage.count({
      where: { recipientId: session.userId, read: false },
    }),
    prisma.staff.findMany({
      where: {
        schoolId: session.schoolId,
        active: true,
        NOT: { id: session.userId },
      },
      select: {
        id: true,
        name: true,
        role: true,
        email: true,
        isSuperAdmin: true,
        jobTitle: true,
      },
      orderBy: [{ isSuperAdmin: 'desc' }, { name: 'asc' }],
    }),
    session.role !== 'PARENT' &&
    (allowedGuardianIds === null || allowedGuardianIds.length > 0)
      ? prisma.guardian.findMany({
          where: {
            active: true,
            ...(allowedGuardianIds !== null
              ? { id: { in: allowedGuardianIds } }
              : {}),
            students: { some: { student: { schoolId: session.schoolId } } },
          },
          select: { id: true, name: true, email: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const contacts = [
    ...staffContacts.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.isSuperAdmin
        ? 'SUPER ADMIN'
        : s.role === 'ADMIN'
          ? 'DELEGATED ADMIN'
          : s.role,
      jobTitle: s.jobTitle,
      email: s.email,
    })),
    ...guardianContacts.map((g) => ({
      id: g.id,
      name: g.name,
      role: 'PARENT',
      jobTitle: null,
      email: g.email,
    })),
  ];

  return NextResponse.json({
    messages,
    contacts,
    currentUserId: session.userId,
    isSuperAdmin: session.isSuperAdmin,
    unreadCount,
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'COMMUNICATIONS' }
  );
  if (error) return error;

  try {
    const body = await request.json();
    const recipientId =
      typeof body?.recipientId === 'string' ? body.recipientId.trim() : '';
    const subject =
      typeof body?.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : null;
    const messageBody = typeof body?.body === 'string' ? body.body.trim() : '';
    const studentId =
      typeof body?.studentId === 'string' && body.studentId.trim()
        ? body.studentId.trim()
        : null;

    if (!recipientId || !messageBody) {
      return NextResponse.json(
        { error: 'Recipient and message text are required.' },
        { status: 400 }
      );
    }

    if (recipientId === session.userId) {
      return NextResponse.json(
        { error: 'Please select an intended recipient other than yourself.' },
        { status: 400 }
      );
    }

    const staffRecipient = await prisma.staff.findFirst({
      where: { id: recipientId, schoolId: session.schoolId, active: true },
      select: { id: true, name: true, role: true },
    });

    let recipientName = staffRecipient?.name ?? '';
    let recipientRole = staffRecipient?.role ?? '';

    if (!staffRecipient) {
      if (session.role === 'PARENT') {
        return NextResponse.json(
          { error: 'Forbidden: parents may only send direct messages to active school staff.' },
          { status: 403 }
        );
      }
      const guardianRecipient = await prisma.guardian.findFirst({
        where: {
          id: recipientId,
          active: true,
          students: { some: { student: { schoolId: session.schoolId } } },
        },
        select: { id: true, name: true },
      });
      if (!guardianRecipient) {
        return NextResponse.json({ error: 'Intended recipient not found or inactive.' }, { status: 404 });
      }
      const allowedGuardianIds = await resolveStaffAllowedGuardianIds(session);
      if (
        allowedGuardianIds !== null &&
        !allowedGuardianIds.includes(guardianRecipient.id)
      ) {
        return NextResponse.json(
          {
            error:
              'Forbidden: this guardian does not have a ward within your assigned class or hostel house.',
          },
          { status: 403 }
        );
      }
      recipientName = guardianRecipient.name;
      recipientRole = 'PARENT';
    }

    if (studentId) {
      const targetStudent = await prisma.student.findFirst({
        where: { id: studentId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!targetStudent) {
        return NextResponse.json(
          { error: 'Referenced student does not belong to your school.' },
          { status: 400 }
        );
      }
      if (session.role === 'PARENT') {
        const linked = await prisma.studentGuardian.findUnique({
          where: {
            studentId_guardianId: {
              studentId: targetStudent.id,
              guardianId: session.userId,
            },
          },
          select: { id: true },
        });
        if (!linked) {
          return NextResponse.json(
            { error: 'Forbidden: referenced student is not linked to your account.' },
            { status: 403 }
          );
        }
      }
    }

    const created = await prisma.directMessage.create({
      data: {
        senderId: session.userId,
        senderName: session.name,
        senderRole: session.role,
        recipientId,
        recipientName,
        recipientRole,
        studentId,
        subject,
        body: messageBody,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'DIRECT_MESSAGE_SENT',
      targetType: 'DirectMessage',
      targetId: created.id,
      summary: `${session.name} (${session.role}) dispatched a direct message notification to intended recipient ${recipientName} (${recipientRole})`,
      metadata: { recipientId, recipientRole },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ message: created }, { status: 201 });
  } catch (err) {
    logServerError('POST /api/messages', err);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'COMMUNICATIONS' }
  );
  if (error) return error;

  const body = await request.json().catch(() => null);
  if (body?.markAllRead === true) {
    await prisma.directMessage.updateMany({
      where: { recipientId: session.userId, read: false },
      data: { read: true },
    });
    return NextResponse.json({ ok: true });
  }

  const messageId = typeof body?.messageId === 'string' ? body.messageId : '';
  if (!messageId) {
    return NextResponse.json(
      { error: 'Please select a message to mark as read.' },
      { status: 400 }
    );
  }

  const target = await prisma.directMessage.findUnique({
    where: { id: messageId },
    select: { id: true, recipientId: true },
  });
  if (!target) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 });
  }
  if (target.recipientId !== session.userId) {
    return NextResponse.json(
      { error: 'Forbidden: you cannot update notifications not directed to you.' },
      { status: 403 }
    );
  }

  await prisma.directMessage.update({
    where: { id: target.id },
    data: { read: true },
  });

  return NextResponse.json({ ok: true });
}
