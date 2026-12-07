import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  type BirthdayChannel,
  buildBirthdayDedupeKey,
  computeBirthdayOccurrence,
  extractSafeDobParts,
  findUnresolvedPlaceholders,
  getBirthdayPermissionFlags,
  getZonedDateParts,
  parseBirthdaySettings,
  renderBirthdayTemplate,
} from '@/lib/birthdays';
import { deliverBirthdayNotification } from '@/lib/birthday-scheduler';
import { logServerError } from '@/lib/logger';

const CHANNEL_SET = new Set<BirthdayChannel>([
  'IN_APP',
  'ANNOUNCEMENT',
  'EMAIL',
  'SMS',
  'WHATSAPP',
]);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (
    !perms.canViewHistory &&
    !perms.canApproveMessages &&
    !perms.canScheduleMessages &&
    !perms.canSendMessages
  ) {
    return NextResponse.json(
      { error: 'You do not have permission to view birthday notifications.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const channel = searchParams.get('channel')?.trim().toUpperCase() || undefined;
  const deliveryStatus = searchParams.get('deliveryStatus')?.trim().toUpperCase() || undefined;
  const approvalStatus = searchParams.get('approvalStatus')?.trim().toUpperCase() || undefined;
  const recipientCategory =
    searchParams.get('recipientCategory')?.trim().toUpperCase() || undefined;
  const search = searchParams.get('search')?.trim() || '';

  const notifications = await prisma.birthdayNotification.findMany({
    where: {
      schoolId: session.schoolId,
      ...(channel && CHANNEL_SET.has(channel as BirthdayChannel) ? { channel } : {}),
      ...(deliveryStatus && deliveryStatus !== 'ALL' ? { deliveryStatus } : {}),
      ...(approvalStatus && approvalStatus !== 'ALL' ? { approvalStatus } : {}),
      ...(recipientCategory && recipientCategory !== 'ALL' ? { recipientCategory } : {}),
      ...(search
        ? {
            OR: [
              { recipientLabel: { contains: search, mode: 'insensitive' } },
              { subject: { contains: search, mode: 'insensitive' } },
              { templateName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 300,
    include: {
      approvedBy: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      ...n,
      scheduledFor: n.scheduledFor.toISOString(),
      sentAt: n.sentAt?.toISOString() ?? null,
      approvedAt: n.approvedAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canScheduleMessages && !perms.canSendMessages) {
    return NextResponse.json(
      { error: 'You do not have permission to schedule or send birthday messages.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const personType = body.personType === 'STAFF' ? 'STAFF' : 'STUDENT';
    const personId = typeof body.personId === 'string' ? body.personId.trim() : '';
    const templateId =
      typeof body.templateId === 'string' && body.templateId.trim() ? body.templateId.trim() : null;
    const cardId =
      typeof body.cardId === 'string' && body.cardId.trim() ? body.cardId.trim() : null;
    const channelRaw =
      typeof body.channel === 'string' ? body.channel.trim().toUpperCase() : 'IN_APP';
    const channel: BirthdayChannel = CHANNEL_SET.has(channelRaw as BirthdayChannel)
      ? (channelRaw as BirthdayChannel)
      : 'IN_APP';
    const sendNow = body.sendNow === true;
    const approveImmediately = sendNow || body.approveImmediately === true;
    const manualFollowUp = body.manualFollowUp === true;
    const scheduledFor = body.scheduledFor ? new Date(body.scheduledFor) : new Date();

    if (!personId) {
      return NextResponse.json({ error: 'Please select a recipient.' }, { status: 400 });
    }
    if (Number.isNaN(scheduledFor.getTime())) {
      return NextResponse.json({ error: 'Please enter a valid scheduled date and time.' }, { status: 400 });
    }

    if (approveImmediately && !perms.canApproveMessages) {
      return NextResponse.json(
        { error: 'You do not have permission to approve birthday messages.' },
        { status: 403 }
      );
    }
    if (sendNow && !perms.canSendMessages) {
      return NextResponse.json(
        { error: 'You do not have permission to send birthday messages immediately.' },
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
    const settings = parseBirthdaySettings(school.birthdaySettingsJson);
    const todayParts = getZonedDateParts(settings.timezone);

    const template = templateId
      ? await prisma.birthdayMessageTemplate.findFirst({
          where: { id: templateId, schoolId: session.schoolId },
        })
      : null;

    if (cardId) {
      const card = await prisma.birthdayCard.findFirst({
        where: { id: cardId, schoolId: session.schoolId },
        select: { id: true },
      });
      if (!card) {
        return NextResponse.json({ error: 'Linked birthday card not found.' }, { status: 404 });
      }
    }

    let firstName = '';
    let fullName = '';
    let classLabel = '';
    let department = '';
    let position = '';
    let birthdayDateLabel = 'Today';
    let celebrationYear = todayParts.year;
    let offsetDays = 0;
    let recipientCategory = 'SCHOOL_ADMIN';
    let recipientLabel = '';
    let guardianId: string | null = null;
    let recipientKey = personId;
    let optOutReason: string | null = null;

    if (personType === 'STUDENT') {
      const stu = await prisma.student.findFirst({
        where: { id: personId, schoolId: session.schoolId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          status: true,
          allowBirthdayNotice: true,
          classArm: { select: { label: true } },
          guardians: {
            include: {
              guardian: {
                select: {
                  id: true,
                  name: true,
                  active: true,
                  birthdayOptIn: true,
                  birthdayAnnouncementOptIn: true,
                },
              },
            },
          },
        },
      });
      if (!stu) {
        return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
      }
      firstName = stu.firstName;
      fullName = `${stu.firstName} ${stu.lastName}`;
      classLabel = stu.classArm.label;
      department = 'Student Body';
      position = 'Student';
      const dob = extractSafeDobParts(stu.dateOfBirth, todayParts.year);
      if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        celebrationYear = occ.celebrationYear;
        birthdayDateLabel = occ.observedLabel;
        offsetDays = occ.daysUntil;
      }

      const activeGuardians = stu.guardians.map((g) => g.guardian).filter((g) => g.active);
      const requestedGuardianId =
        typeof body.guardianId === 'string' && body.guardianId.trim()
          ? body.guardianId.trim()
          : null;
      const chosenGuardian =
        (requestedGuardianId
          ? activeGuardians.find((g) => g.id === requestedGuardianId)
          : null) ??
        activeGuardians.find((g) => g.birthdayOptIn) ??
        activeGuardians[0] ??
        null;

      guardianId = chosenGuardian?.id ?? null;
      recipientCategory = 'STUDENT_GUARDIAN';
      recipientLabel = chosenGuardian ? `${fullName} (${chosenGuardian.name})` : fullName;
      recipientKey = guardianId ?? personId;

      if (!stu.allowBirthdayNotice) {
        optOutReason = 'Student birthday communications opted out in profile.';
      } else if (
        channel === 'IN_APP' &&
        settings.requireGuardianPreferenceForStudents &&
        chosenGuardian &&
        !chosenGuardian.birthdayOptIn
      ) {
        optOutReason = `Guardian (${chosenGuardian.name}) opted out of birthday messages.`;
      } else if (
        channel === 'ANNOUNCEMENT' &&
        chosenGuardian &&
        !chosenGuardian.birthdayAnnouncementOptIn
      ) {
        optOutReason = `Guardian (${chosenGuardian.name}) opted out of birthday announcements.`;
      }
    } else {
      const st = await prisma.staff.findFirst({
        where: { id: personId, schoolId: session.schoolId },
        select: {
          id: true,
          name: true,
          role: true,
          staffType: true,
          jobTitle: true,
          dateOfBirth: true,
          active: true,
          department: { select: { name: true } },
        },
      });
      if (!st) {
        return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
      }
      firstName = st.name.split(/\s+/).filter(Boolean)[0] || st.name;
      fullName = st.name;
      classLabel = 'Faculty';
      department = st.department?.name ?? 'School Operations';
      position = st.jobTitle || st.role.replace('_', ' ');
      const dob = extractSafeDobParts(st.dateOfBirth, todayParts.year);
      if (dob.status === 'VALID' && dob.birthMonth && dob.birthDay) {
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        celebrationYear = occ.celebrationYear;
        birthdayDateLabel = occ.observedLabel;
        offsetDays = occ.daysUntil;
      }
      recipientCategory =
        st.role === 'TEACHER' || st.staffType === 'TEACHING'
          ? 'TEACHING_STAFF'
          : 'NON_TEACHING_STAFF';
      recipientLabel = st.name;
      recipientKey = st.id;
    }

    const rawSubject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : template?.subject ?? '';
    const rawMessageBody =
      typeof body.messageBody === 'string' && body.messageBody.trim()
        ? body.messageBody.trim()
        : template?.body ?? '';

    if (!rawSubject || !rawMessageBody) {
      return NextResponse.json(
        { error: 'Subject and message body (or a valid template) are required.' },
        { status: 400 }
      );
    }

    const rendered = renderBirthdayTemplate(rawSubject, rawMessageBody, {
      firstName,
      fullName,
      classLabel,
      department,
      position,
      birthdayDate: birthdayDateLabel,
      schoolName: school.name,
    });

    const unresolved = [
      ...findUnresolvedPlaceholders(rendered.subject),
      ...findUnresolvedPlaceholders(rendered.body),
    ];
    if (unresolved.length > 0) {
      return NextResponse.json(
        {
          error: `Message contains unresolved placeholders: ${unresolved.join(', ')}. Replace them before scheduling or sending.`,
        },
        { status: 400 }
      );
    }

    const dedupeKey = buildBirthdayDedupeKey({
      schoolId: session.schoolId,
      celebrationYear,
      personType,
      personId,
      reminderType: 'MANUAL',
      offsetDays: 0,
      channel,
      recipientKey,
      manualNonce: manualFollowUp ? crypto.randomBytes(4).toString('hex') : undefined,
    });

    let created;
    try {
      created = await prisma.birthdayNotification.create({
        data: {
          schoolId: session.schoolId,
          personType,
          studentId: personType === 'STUDENT' ? personId : null,
          staffId: personType === 'STAFF' ? personId : null,
          guardianId,
          celebrationYear,
          reminderType: 'MANUAL',
          offsetDays,
          recipientCategory,
          recipientLabel,
          templateId: template?.id ?? null,
          templateName: template?.name ?? 'Custom Personal Message',
          cardId,
          channel,
          subject: rendered.subject.slice(0, 200),
          messageBody: rendered.body.slice(0, 2000),
          approvalStatus: approveImmediately ? 'APPROVED' : 'PENDING_APPROVAL',
          deliveryStatus: optOutReason ? 'SKIPPED' : 'SCHEDULED',
          failureReason: optOutReason,
          scheduledFor,
          dedupeKey,
          createdById: session.userId,
          approvedById: approveImmediately ? session.userId : null,
          approvedAt: approveImmediately ? new Date() : null,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return NextResponse.json(
          {
            error: `Duplicate birthday notification blocked: a ${channel} celebration for ${fullName} (${celebrationYear}) is already queued or sent.`,
          },
          { status: 409 }
        );
      }
      throw err;
    }

    let deliveryResult = null;
    if (sendNow && !optOutReason && created.approvalStatus === 'APPROVED') {
      deliveryResult = await deliverBirthdayNotification(created.id, {
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        ignoreFutureSchedule: true,
      });
    }

    const finalNotif = await prisma.birthdayNotification.findUnique({
      where: { id: created.id },
      include: {
        approvedBy: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: sendNow ? 'BIRTHDAY_MESSAGE_SENT' : 'BIRTHDAY_MESSAGE_SCHEDULED',
      targetType: 'BirthdayNotification',
      targetId: created.id,
      summary: `${sendNow ? 'Dispatched' : 'Scheduled'} birthday message via ${channel} for ${recipientLabel} (${finalNotif?.deliveryStatus ?? created.deliveryStatus})`,
      metadata: {
        personType,
        channel,
        approvalStatus: finalNotif?.approvalStatus,
        deliveryStatus: finalNotif?.deliveryStatus,
        failureReason: deliveryResult?.failureReason ?? optOutReason,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ notification: finalNotif }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/birthdays/notifications]', err);
    return NextResponse.json(
      { error: 'Failed to process birthday notification.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);

  try {
    const body = await request.json().catch(() => null);
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';

    if (!id || !action) {
      return NextResponse.json({ error: 'Notification id and action are required.' }, { status: 400 });
    }

    const existing = await prisma.birthdayNotification.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Birthday notification not found.' }, { status: 404 });
    }

    if (action === 'APPROVE') {
      if (!perms.canApproveMessages) {
        return NextResponse.json(
          { error: 'You do not have permission to approve birthday messages.' },
          { status: 403 }
        );
      }
      const updated = await prisma.birthdayNotification.update({
        where: { id: existing.id },
        data: {
          approvalStatus: 'APPROVED',
          approvedById: session.userId,
          approvedAt: new Date(),
        },
        include: {
          approvedBy: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'BIRTHDAY_MESSAGE_APPROVED',
        targetType: 'BirthdayNotification',
        targetId: existing.id,
        summary: `Approved birthday notification for ${existing.recipientLabel}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ notification: updated });
    }

    if (action === 'REJECT') {
      if (!perms.canApproveMessages) {
        return NextResponse.json(
          { error: 'You do not have permission to approve birthday messages.' },
          { status: 403 }
        );
      }
      const reason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 240)
          : 'Rejected by birthday moderator';
      const updated = await prisma.birthdayNotification.update({
        where: { id: existing.id },
        data: {
          approvalStatus: 'REJECTED',
          deliveryStatus: 'SKIPPED',
          failureReason: reason,
          approvedById: session.userId,
          approvedAt: new Date(),
        },
      });
      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'BIRTHDAY_MESSAGE_REJECTED',
        targetType: 'BirthdayNotification',
        targetId: existing.id,
        summary: `Rejected birthday notification for ${existing.recipientLabel}: ${reason}`,
        ipAddress: getRequestIp(request),
      });
      return NextResponse.json({ notification: updated });
    }

    if (action === 'CANCEL') {
      if (!perms.canScheduleMessages && !perms.canApproveMessages) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (existing.deliveryStatus === 'SENT' || existing.deliveryStatus === 'DELIVERED') {
        return NextResponse.json(
          { error: 'Delivered notifications cannot be cancelled.' },
          { status: 400 }
        );
      }
      const updated = await prisma.birthdayNotification.update({
        where: { id: existing.id },
        data: {
          deliveryStatus: 'SKIPPED',
          failureReason: 'Cancelled by administrator before delivery.',
        },
      });
      return NextResponse.json({ notification: updated });
    }

    if (action === 'SEND' || action === 'RETRY' || action === 'APPROVE_AND_SEND') {
      if (!perms.canSendMessages) {
        return NextResponse.json(
          { error: 'You do not have permission to send birthday messages.' },
          { status: 403 }
        );
      }
      if (existing.approvalStatus !== 'APPROVED') {
        if (!perms.canApproveMessages) {
          return NextResponse.json(
            { error: 'Birthday messages must be approved before sending.' },
            { status: 403 }
          );
        }
        await prisma.birthdayNotification.update({
          where: { id: existing.id },
          data: {
            approvalStatus: 'APPROVED',
            approvedById: session.userId,
            approvedAt: new Date(),
          },
        });
      }

      const result = await deliverBirthdayNotification(existing.id, {
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        ignoreFutureSchedule: true,
      });

      const updated = await prisma.birthdayNotification.findUnique({
        where: { id: existing.id },
        include: {
          approvedBy: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
      });

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action:
          result.deliveryStatus === 'FAILED'
            ? 'BIRTHDAY_MESSAGE_FAILED'
            : 'BIRTHDAY_MESSAGE_SENT',
        targetType: 'BirthdayNotification',
        targetId: existing.id,
        summary: `${action} birthday notification for ${existing.recipientLabel}: ${result.deliveryStatus}${
          result.failureReason ? ` (${result.failureReason})` : ''
        }`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ notification: updated, deliveryResult: result });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    logServerError('[PATCH /api/birthdays/notifications]', err);
    return NextResponse.json(
      { error: 'Failed to update notification.' },
      { status: 500 }
    );
  }
}
