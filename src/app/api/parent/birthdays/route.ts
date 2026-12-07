import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { resolveParentAccessibleStudentIds } from '@/lib/parent-scope';
import { getRequestIp, recordAuditLog } from '@/lib/audit';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedStudentId = searchParams.get('studentId');
  const scope = await resolveParentAccessibleStudentIds(session, requestedStudentId);
  if (scope.error) return scope.error;

  const [guardian, wards, cards, announcements] = await Promise.all([
    prisma.guardian.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        birthdayOptIn: true,
        birthdayAnnouncementOptIn: true,
        birthdayChannelPref: true,
      },
    }),
    scope.targetIds.length > 0
      ? prisma.student.findMany({
          where: { id: { in: scope.targetIds }, schoolId: session.schoolId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            allowBirthdayNotice: true,
            classArm: { select: { id: true, label: true } },
          },
        })
      : Promise.resolve([]),
    scope.targetIds.length > 0
      ? prisma.birthdayCard.findMany({
          where: {
            schoolId: session.schoolId,
            personType: 'STUDENT',
            studentId: { in: scope.targetIds },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            studentId: true,
            celebrationYear: true,
            templateName: true,
            recipientDisplayName: true,
            headline: true,
            messageText: true,
            signatoryName: true,
            signatoryTitle: true,
            cardAssetStorageKey: true,
            photoStorageKey: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.birthdayAnnouncement.findMany({
      where: {
        schoolId: session.schoolId,
        status: 'PUBLISHED',
        showOnParentDashboard: true,
        audienceScope: { not: 'STAFF_ONLY' },
      },
      orderBy: { publishedAt: 'desc' },
      take: 10,
      select: {
        id: true,
        announcementType: true,
        title: true,
        body: true,
        celebrationDateKey: true,
        publishedAt: true,
      },
    }),
  ]);

  return NextResponse.json({
    preferences: guardian,
    wards,
    cards: cards.map((c) => ({
      ...c,
      photoUrl: c.photoStorageKey ? `/api/birthdays/cards/${c.id}/image?type=photo` : null,
      cardAssetUrl: c.cardAssetStorageKey
        ? `/api/birthdays/cards/${c.id}/image?type=card`
        : null,
      createdAt: c.createdAt.toISOString(),
    })),
    announcements,
  });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const validChannels = new Set(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP']);
    const guardianUpdates: Record<string, unknown> = {};
    if (typeof body.birthdayOptIn === 'boolean') {
      guardianUpdates.birthdayOptIn = body.birthdayOptIn;
    }
    if (typeof body.birthdayAnnouncementOptIn === 'boolean') {
      guardianUpdates.birthdayAnnouncementOptIn = body.birthdayAnnouncementOptIn;
    }
    if (
      typeof body.birthdayChannelPref === 'string' &&
      validChannels.has(body.birthdayChannelPref.trim().toUpperCase())
    ) {
      guardianUpdates.birthdayChannelPref = body.birthdayChannelPref.trim().toUpperCase();
    }

    if (Object.keys(guardianUpdates).length > 0) {
      await prisma.guardian.update({
        where: { id: session.userId },
        data: guardianUpdates,
      });
    }

    if (typeof body.studentId === 'string' && typeof body.allowBirthdayNotice === 'boolean') {
      const linked = await prisma.studentGuardian.findUnique({
        where: {
          studentId_guardianId: {
            studentId: body.studentId.trim(),
            guardianId: session.userId,
          },
        },
      });
      if (!linked) {
        return NextResponse.json(
          { error: 'You do not have access to this child.' },
          { status: 403 }
        );
      }
      await prisma.student.update({
        where: { id: linked.studentId },
        data: { allowBirthdayNotice: body.allowBirthdayNotice },
      });
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: 'PARENT',
      action: 'GUARDIAN_BIRTHDAY_PREFS_UPDATED',
      targetType: 'Guardian',
      targetId: session.userId,
      summary: `${session.name} updated guardian birthday communication preferences`,
      ipAddress: getRequestIp(request),
    });

    const updatedGuardian = await prisma.guardian.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        birthdayOptIn: true,
        birthdayAnnouncementOptIn: true,
        birthdayChannelPref: true,
      },
    });

    return NextResponse.json({ preferences: updatedGuardian });
  } catch (err) {
    console.error('[PATCH /api/parent/birthdays]', err);
    return NextResponse.json(
      { error: 'Failed to update birthday communication preferences.' },
      { status: 500 }
    );
  }
}
