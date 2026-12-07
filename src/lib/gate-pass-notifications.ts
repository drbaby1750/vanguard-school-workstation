import { prisma } from '@/lib/prisma';

interface RecipientTarget {
  id: string;
  name: string;
  role: 'ADMIN' | 'TEACHER' | 'BOARDING_STAFF' | 'MEDICAL_STAFF' | 'PARENT';
  active?: boolean;
}

/**
 * Dispatches deduplicated in-app notifications via existing DirectMessage + NotificationBell
 * and logs delivery status in GatePassNotification. Never uses external SMS/email without approval.
 */
export async function dispatchGatePassNotifications(params: {
  schoolId: string;
  gatePassId: string;
  eventKey: string;
  studentId: string;
  subject: string;
  body: string;
  sender: { id: string; name: string; role: string };
  recipients: RecipientTarget[];
}): Promise<number> {
  let sentCount = 0;

  for (const recipient of params.recipients) {
    if (recipient.id === params.sender.id) continue;

    const alreadySent = await prisma.gatePassNotification.findUnique({
      where: {
        gatePassId_eventKey_recipientId: {
          gatePassId: params.gatePassId,
          eventKey: params.eventKey,
          recipientId: recipient.id,
        },
      },
      select: { id: true },
    });
    if (alreadySent) continue;

    if (recipient.active === false) {
      await prisma.gatePassNotification
        .create({
          data: {
            schoolId: params.schoolId,
            gatePassId: params.gatePassId,
            eventKey: params.eventKey,
            recipientId: recipient.id,
            recipientRole: recipient.role,
            recipientName: recipient.name,
            channel: 'IN_APP_DIRECT_MESSAGE',
            status: 'SKIPPED_NO_ACCOUNT',
          },
        })
        .catch(() => undefined);
      continue;
    }

    try {
      const dm = await prisma.directMessage.create({
        data: {
          senderId: params.sender.id,
          senderName: params.sender.name.slice(0, 120),
          senderRole: params.sender.role,
          recipientId: recipient.id,
          recipientName: recipient.name.slice(0, 120),
          recipientRole: recipient.role,
          studentId: params.studentId,
          subject: params.subject.slice(0, 140),
          body: params.body.slice(0, 1500),
          read: false,
        },
        select: { id: true },
      });

      await prisma.gatePassNotification.create({
        data: {
          schoolId: params.schoolId,
          gatePassId: params.gatePassId,
          eventKey: params.eventKey,
          recipientId: recipient.id,
          recipientRole: recipient.role,
          recipientName: recipient.name,
          channel: 'IN_APP_DIRECT_MESSAGE',
          status: 'SENT',
          directMessageId: dm.id,
        },
      });
      sentCount++;
    } catch {
      // Unique constraint or transient error — remain idempotent & non-blocking
    }
  }

  return sentCount;
}

export async function getGatePassAdminRecipients(schoolId: string): Promise<RecipientTarget[]> {
  const admins = await prisma.staff.findMany({
    where: {
      schoolId,
      active: true,
      role: 'ADMIN',
    },
    select: {
      id: true,
      name: true,
      isSuperAdmin: true,
      delegatedPermissions: true,
    },
  });

  return admins
    .filter((a) => {
      if (a.isSuperAdmin) return true;
      try {
        const parsed = JSON.parse(a.delegatedPermissions || '[]');
        return Array.isArray(parsed) && parsed.includes('MANAGE_GATE_PASSES');
      } catch {
        return false;
      }
    })
    .map((a) => ({
      id: a.id,
      name: a.name,
      role: 'ADMIN' as const,
      active: true,
    }));
}

export async function getLinkedGuardianRecipients(studentId: string): Promise<RecipientTarget[]> {
  const links = await prisma.studentGuardian.findMany({
    where: { studentId },
    select: {
      guardian: { select: { id: true, name: true, active: true } },
    },
  });

  return links.map((l) => ({
    id: l.guardian.id,
    name: l.guardian.name,
    role: 'PARENT' as const,
    active: l.guardian.active,
  }));
}
