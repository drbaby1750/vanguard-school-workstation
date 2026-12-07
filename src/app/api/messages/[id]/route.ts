import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';

async function messageBelongsToSchool(
  senderId: string,
  recipientId: string,
  schoolId: string
): Promise<boolean> {
  const [staffMatch, studentGuardianMatch] = await Promise.all([
    prisma.staff.count({
      where: {
        id: { in: [senderId, recipientId] },
        schoolId,
      },
    }),
    prisma.guardian.count({
      where: {
        id: { in: [senderId, recipientId] },
        students: { some: { student: { schoolId } } },
      },
    }),
  ]);
  return staffMatch > 0 && (staffMatch >= 2 || studentGuardianMatch > 0);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'COMMUNICATIONS' }
  );
  if (error) return error;

  const { id } = await context.params;
  const message = await prisma.directMessage.findUnique({
    where: { id },
  });

  if (!message) {
    return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
  }

  const inSchool = await messageBelongsToSchool(
    message.senderId,
    message.recipientId,
    session.schoolId
  );
  if (!inSchool) {
    return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
  }

  const isParticipant =
    message.recipientId === session.userId || message.senderId === session.userId;

  // Strictly block Delegated Admins and all other users from opening messages not directed to/from them.
  // Only the School Super Admin holds school-wide audit oversight.
  if (!isParticipant && !session.isSuperAdmin) {
    return NextResponse.json(
      {
        error:
          'Forbidden: delegated administrators and staff cannot open messages not directed to them.',
      },
      { status: 403 }
    );
  }

  // Only the intended recipient marks the message as read on open.
  let updatedMessage = message;
  if (message.recipientId === session.userId && !message.read) {
    updatedMessage = await prisma.directMessage.update({
      where: { id: message.id },
      data: { read: true },
    });
  }

  return NextResponse.json({ message: updatedMessage });
}
