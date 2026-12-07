import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  type BirthdayChannel,
  getBirthdayChannelStatuses,
  getBirthdayPermissionFlags,
  isValidTimeZone,
  parseBirthdaySettings,
} from '@/lib/birthdays';

const CHANNEL_SET = new Set<BirthdayChannel>([
  'IN_APP',
  'ANNOUNCEMENT',
  'EMAIL',
  'SMS',
  'WHATSAPP',
]);

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.hasAny) {
    return NextResponse.json(
      { error: 'Forbidden: Birthday permission is required.' },
      { status: 403 }
    );
  }

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { id: true, name: true, birthdaySettingsJson: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  }

  return NextResponse.json({
    settings: parseBirthdaySettings(school.birthdaySettingsJson),
    channelStatuses: getBirthdayChannelStatuses(),
  });
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_BIRTHDAY_SETTINGS',
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, birthdaySettingsJson: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School not found.' }, { status: 404 });
    }

    const current = parseBirthdaySettings(school.birthdaySettingsJson);

    const timezone =
      typeof body.timezone === 'string' && body.timezone.trim()
        ? body.timezone.trim()
        : current.timezone;
    if (!isValidTimeZone(timezone)) {
      return NextResponse.json(
        { error: `Invalid IANA timezone "${timezone}" (e.g. Africa/Lagos, UTC).` },
        { status: 400 }
      );
    }

    const reminderDaysBefore = Array.isArray(body.reminderDaysBefore)
      ? Array.from(
          new Set<number>(
            body.reminderDaysBefore
              .map((n: unknown) => Number(n))
              .filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 30)
          )
        ).sort((a, b) => b - a)
      : current.reminderDaysBefore;
    if (reminderDaysBefore.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one reminder schedule day (e.g., 0 for Day-Of).' },
        { status: 400 }
      );
    }

    const enabledChannels = Array.isArray(body.enabledChannels)
      ? Array.from(
          new Set<BirthdayChannel>(
            body.enabledChannels.filter(
              (c: unknown): c is BirthdayChannel =>
                typeof c === 'string' && CHANNEL_SET.has(c as BirthdayChannel)
            )
          )
        )
      : current.enabledChannels;

    const cronHourLocal =
      body.cronHourLocal !== undefined ? Number(body.cronHourLocal) : current.cronHourLocal;
    if (!Number.isInteger(cronHourLocal) || cronHourLocal < 0 || cronHourLocal > 23) {
      return NextResponse.json(
        { error: 'Daily automation run hour must be between 0 and 23.' },
        { status: 400 }
      );
    }

    const vis =
      body.announcementVisibility && typeof body.announcementVisibility === 'object'
        ? body.announcementVisibility
        : current.announcementVisibility;

    const nextSettings = {
      timezone,
      leapYearRule:
        body.leapYearRule === 'MAR_01'
          ? 'MAR_01'
          : body.leapYearRule === 'FEB_28'
            ? 'FEB_28'
            : current.leapYearRule,
      reminderDaysBefore,
      autoDetectEnabled:
        typeof body.autoDetectEnabled === 'boolean'
          ? body.autoDetectEnabled
          : current.autoDetectEnabled,
      autoApproveStudentMessages:
        typeof body.autoApproveStudentMessages === 'boolean'
          ? body.autoApproveStudentMessages
          : current.autoApproveStudentMessages,
      autoApproveStaffMessages:
        typeof body.autoApproveStaffMessages === 'boolean'
          ? body.autoApproveStaffMessages
          : current.autoApproveStaffMessages,
      autoSendInAppNotifications:
        typeof body.autoSendInAppNotifications === 'boolean'
          ? body.autoSendInAppNotifications
          : current.autoSendInAppNotifications,
      enabledChannels: enabledChannels.length > 0 ? enabledChannels : ['IN_APP'],
      requireGuardianPreferenceForStudents:
        typeof body.requireGuardianPreferenceForStudents === 'boolean'
          ? body.requireGuardianPreferenceForStudents
          : current.requireGuardianPreferenceForStudents,
      includeInactiveStudents:
        typeof body.includeInactiveStudents === 'boolean'
          ? body.includeInactiveStudents
          : current.includeInactiveStudents,
      includeFormerStaff:
        typeof body.includeFormerStaff === 'boolean'
          ? body.includeFormerStaff
          : current.includeFormerStaff,
      studentPrivacyMode:
        body.studentPrivacyMode === 'FIRST_NAME_ONLY'
          ? 'FIRST_NAME_ONLY'
          : body.studentPrivacyMode === 'MONTH_DAY_ONLY'
            ? 'MONTH_DAY_ONLY'
            : current.studentPrivacyMode,
      announcementVisibility: {
        adminDashboard:
          typeof vis.adminDashboard === 'boolean'
            ? vis.adminDashboard
            : current.announcementVisibility.adminDashboard,
        staffDashboard:
          typeof vis.staffDashboard === 'boolean'
            ? vis.staffDashboard
            : current.announcementVisibility.staffDashboard,
        parentDashboard:
          typeof vis.parentDashboard === 'boolean'
            ? vis.parentDashboard
            : current.announcementVisibility.parentDashboard,
        noticeboard:
          typeof vis.noticeboard === 'boolean'
            ? vis.noticeboard
            : current.announcementVisibility.noticeboard,
      },
      announcementAutoPublish:
        typeof body.announcementAutoPublish === 'boolean'
          ? body.announcementAutoPublish
          : current.announcementAutoPublish,
      cronHourLocal,
      defaultSignatoryName:
        typeof body.defaultSignatoryName === 'string' && body.defaultSignatoryName.trim()
          ? body.defaultSignatoryName.trim().slice(0, 80)
          : current.defaultSignatoryName,
      defaultSignatoryTitle:
        typeof body.defaultSignatoryTitle === 'string' && body.defaultSignatoryTitle.trim()
          ? body.defaultSignatoryTitle.trim().slice(0, 80)
          : current.defaultSignatoryTitle,
    };

    await prisma.school.update({
      where: { id: session.schoolId },
      data: { birthdaySettingsJson: JSON.stringify(nextSettings) },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'BIRTHDAY_SETTINGS_UPDATED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: `Updated birthday policy (TZ: ${nextSettings.timezone}, Leap: ${nextSettings.leapYearRule}, Run Hour: ${nextSettings.cronHourLocal}:00)`,
      metadata: nextSettings,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      settings: nextSettings,
      channelStatuses: getBirthdayChannelStatuses(),
    });
  } catch (err) {
    console.error('[PUT /api/birthdays/settings]', err);
    return NextResponse.json(
      { error: 'Failed to save birthday settings.' },
      { status: 500 }
    );
  }
}
