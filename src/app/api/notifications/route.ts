import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

function getMessagesInboxHref(role: string): string {
  switch (role) {
    case 'ADMIN':
      return '/dashboard/admin#messages';
    case 'TEACHER':
      return '/dashboard/teacher#messages';
    case 'BOARDING_STAFF':
      return '/dashboard/boarding#messages';
    case 'MEDICAL_STAFF':
      return '/dashboard/medical#messages';
    case 'PARENT':
      return '/dashboard/parent#messages';
    default:
      return '/dashboard/admin#messages';
  }
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth([
    'ADMIN',
    'TEACHER',
    'BOARDING_STAFF',
    'MEDICAL_STAFF',
    'PARENT',
  ]);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedRecipientId = searchParams.get('recipientId');
  if (requestedRecipientId && requestedRecipientId !== session.userId && !session.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Forbidden: delegated administrators cannot view notifications not directed to them.' },
      { status: 403 }
    );
  }

  const targetUserId =
    requestedRecipientId && session.isSuperAdmin ? requestedRecipientId : session.userId;

  const [incoming, unreadCount] = await Promise.all([
    prisma.directMessage.findMany({
      where: { recipientId: targetUserId },
      orderBy: [{ read: 'asc' }, { createdAt: 'desc' }],
      take: 30,
      select: {
        id: true,
        senderId: true,
        senderName: true,
        senderRole: true,
        subject: true,
        body: true,
        read: true,
        createdAt: true,
      },
    }),
    prisma.directMessage.count({
      where: { recipientId: targetUserId, read: false },
    }),
  ]);

  return NextResponse.json({
    unreadCount,
    inboxHref: getMessagesInboxHref(session.role),
    notifications: incoming.map((m) => ({
      id: m.id,
      type: 'DIRECT_MESSAGE' as const,
      senderName: m.senderName,
      senderRole: m.senderRole,
      subject: m.subject,
      preview: m.body.length > 140 ? `${m.body.slice(0, 140)}...` : m.body,
      body: m.body,
      read: m.read,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth([
    'ADMIN',
    'TEACHER',
    'BOARDING_STAFF',
    'MEDICAL_STAFF',
    'PARENT',
  ]);
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (body?.markAllRead === true) {
      await prisma.directMessage.updateMany({
        where: { recipientId: session.userId, read: false },
        data: { read: true },
      });
    } else if (typeof body?.notificationId === 'string' && body.notificationId.trim()) {
      await prisma.directMessage.updateMany({
        where: { id: body.notificationId.trim(), recipientId: session.userId },
        data: { read: true },
      });
    } else {
      return NextResponse.json(
        { error: 'notificationId or markAllRead=true is required.' },
        { status: 400 }
      );
    }

    const unreadCount = await prisma.directMessage.count({
      where: { recipientId: session.userId, read: false },
    });

    return NextResponse.json({ ok: true, unreadCount });
  } catch (err) {
    console.error('Update notifications error:', err);
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 });
  }
}
