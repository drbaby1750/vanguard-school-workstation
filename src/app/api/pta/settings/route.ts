import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  getPtaChannelCapabilities,
  getPtaPermissionFlags,
  parsePtaSettings,
  type PtaChannel,
} from '@/lib/pta';

const VALID_CHANNELS = new Set<PtaChannel>(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP']);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const perms = getPtaPermissionFlags(session);
  if (!perms.hasAny) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { ptaSettingsJson: true },
  });

  return NextResponse.json({
    settings: parsePtaSettings(school?.ptaSettingsJson),
    channelCapabilities: getPtaChannelCapabilities(),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PTA_SETTINGS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { ptaSettingsJson: true },
    });
    const current = parsePtaSettings(school?.ptaSettingsJson);

    const channels = Array.isArray(body.defaultChannels)
      ? Array.from(
          new Set<PtaChannel>(
            body.defaultChannels.filter(
              (c: unknown): c is PtaChannel => typeof c === 'string' && VALID_CHANNELS.has(c as PtaChannel)
            )
          )
        )
      : current.defaultChannels;

    const remDays =
      body.overdueReminderDaysBefore !== undefined
        ? Number(body.overdueReminderDaysBefore)
        : current.overdueReminderDaysBefore;
    if (!Number.isInteger(remDays) || remDays < 0 || remDays > 14) {
      return NextResponse.json(
        { error: 'Overdue reminder days must be between 0 and 14.' },
        { status: 400 }
      );
    }

    const nextSettings = {
      guardianInvitationPolicy:
        body.guardianInvitationPolicy === 'PRIMARY_GUARDIAN_ONLY'
          ? 'PRIMARY_GUARDIAN_ONLY'
          : body.guardianInvitationPolicy === 'ALL_LINKED_GUARDIANS'
            ? 'ALL_LINKED_GUARDIANS'
            : current.guardianInvitationPolicy,
      allowProxyRepresentative:
        typeof body.allowProxyRepresentative === 'boolean'
          ? body.allowProxyRepresentative
          : current.allowProxyRepresentative,
      allowPreMeetingQuestions:
        typeof body.allowPreMeetingQuestions === 'boolean'
          ? body.allowPreMeetingQuestions
          : current.allowPreMeetingQuestions,
      allowPostMeetingFeedback:
        typeof body.allowPostMeetingFeedback === 'boolean'
          ? body.allowPostMeetingFeedback
          : current.allowPostMeetingFeedback,
      autoNotifyActionAssignees:
        typeof body.autoNotifyActionAssignees === 'boolean'
          ? body.autoNotifyActionAssignees
          : current.autoNotifyActionAssignees,
      defaultChannels: channels.length > 0 ? channels : ['IN_APP'],
      overdueReminderDaysBefore: remDays,
    };

    await prisma.school.update({
      where: { id: session.schoolId },
      data: { ptaSettingsJson: JSON.stringify(nextSettings) },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_SETTINGS_UPDATED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: `Updated PTA policy (${nextSettings.guardianInvitationPolicy}, proxy=${nextSettings.allowProxyRepresentative})`,
      metadata: nextSettings,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      settings: nextSettings,
      channelCapabilities: getPtaChannelCapabilities(),
    });
  } catch (err) {
    console.error('[PUT /api/pta/settings]', err);
    return NextResponse.json({ error: 'Failed to update PTA settings.' }, { status: 500 });
  }
}
