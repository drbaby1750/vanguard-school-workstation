import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import {
  type BirthdayChannel,
  type BirthdaySettings,
  buildBirthdayDedupeKey,
  computeBirthdayOccurrence,
  ensureDefaultBirthdayTemplates,
  extractSafeDobParts,
  findUnresolvedPlaceholders,
  getBirthdayChannelStatuses,
  getZonedDateParts,
  parseBirthdaySettings,
  renderBirthdayTemplate,
} from '@/lib/birthdays';

export interface DeliverResult {
  id: string;
  deliveryStatus: string;
  failureReason: string | null;
  directMessageId: string | null;
  announcementId: string | null;
}

export async function deliverBirthdayNotification(
  notificationId: string,
  options?: {
    actorId?: string | null;
    actorName?: string;
    actorRole?: string;
    ignoreFutureSchedule?: boolean;
  }
): Promise<DeliverResult> {
  const row = await prisma.birthdayNotification.findUnique({
    where: { id: notificationId },
    include: {
      school: {
        select: { id: true, name: true, birthdaySettingsJson: true },
      },
      student: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          status: true,
          allowBirthdayNotice: true,
          classArm: { select: { id: true, label: true } },
          guardians: {
            include: {
              guardian: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  active: true,
                  birthdayOptIn: true,
                  birthdayAnnouncementOptIn: true,
                },
              },
            },
          },
        },
      },
      staff: {
        select: {
          id: true,
          name: true,
          role: true,
          staffType: true,
          jobTitle: true,
          active: true,
        },
      },
      guardian: {
        select: {
          id: true,
          name: true,
          email: true,
          active: true,
          birthdayOptIn: true,
          birthdayAnnouncementOptIn: true,
        },
      },
    },
  });

  if (!row) {
    throw new Error('Birthday notification not found.');
  }

  if (row.deliveryStatus === 'SENT' || row.deliveryStatus === 'DELIVERED') {
    return {
      id: row.id,
      deliveryStatus: row.deliveryStatus,
      failureReason: row.failureReason,
      directMessageId: row.directMessageId,
      announcementId: row.announcementId,
    };
  }

  if (row.approvalStatus !== 'APPROVED') {
    throw new Error('Only APPROVED birthday messages can be dispatched.');
  }

  const now = new Date();
  if (!options?.ignoreFutureSchedule && row.scheduledFor.getTime() > now.getTime()) {
    return {
      id: row.id,
      deliveryStatus: row.deliveryStatus,
      failureReason: null,
      directMessageId: row.directMessageId,
      announcementId: row.announcementId,
    };
  }

  const unresolved = [
    ...findUnresolvedPlaceholders(row.subject),
    ...findUnresolvedPlaceholders(row.messageBody),
  ];
  if (unresolved.length > 0) {
    const reason = `Blocked unresolved placeholders: ${unresolved.join(', ')}`;
    await prisma.birthdayNotification.update({
      where: { id: row.id },
      data: {
        deliveryStatus: 'FAILED',
        failureReason: reason,
        retryCount: { increment: 1 },
      },
    });
    return {
      id: row.id,
      deliveryStatus: 'FAILED',
      failureReason: reason,
      directMessageId: row.directMessageId,
      announcementId: row.announcementId,
    };
  }

  const settings = parseBirthdaySettings(row.school.birthdaySettingsJson);
  const channel = row.channel as BirthdayChannel;

  // Enforce student guardian privacy & opt-out checks before delivery
  if (row.personType === 'STUDENT' && row.student) {
    if (!row.student.allowBirthdayNotice) {
      const reason = 'Skipped: Student birthday communications are disabled in profile preferences.';
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: { deliveryStatus: 'SKIPPED', failureReason: reason },
      });
      return {
        id: row.id,
        deliveryStatus: 'SKIPPED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }

    const activeGuardians = row.student.guardians
      .map((g) => g.guardian)
      .filter((g) => g.active);
    const targetGuardian =
      row.guardian && row.guardian.active
        ? row.guardian
        : activeGuardians.find((g) => g.birthdayOptIn) ?? activeGuardians[0] ?? null;

    if (
      channel === 'IN_APP' &&
      settings.requireGuardianPreferenceForStudents &&
      targetGuardian &&
      !targetGuardian.birthdayOptIn
    ) {
      const reason = `Skipped: Parent (${targetGuardian.name}) opted out of birthday notifications.`;
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: { deliveryStatus: 'SKIPPED', failureReason: reason },
      });
      return {
        id: row.id,
        deliveryStatus: 'SKIPPED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }

    if (channel === 'ANNOUNCEMENT' && targetGuardian && !targetGuardian.birthdayAnnouncementOptIn) {
      const reason = `Skipped: Parent (${targetGuardian.name}) opted out of birthday announcements.`;
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: { deliveryStatus: 'SKIPPED', failureReason: reason },
      });
      return {
        id: row.id,
        deliveryStatus: 'SKIPPED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }
  }

  // External channels: verify live runtime configuration honestly
  if (channel === 'EMAIL' || channel === 'SMS' || channel === 'WHATSAPP') {
    const channelMeta = getBirthdayChannelStatuses().find((c) => c.channel === channel);
    if (!channelMeta?.configured) {
      const reason =
        channelMeta?.statusNote ??
        `External ${channel} provider is not configured in this deployment.`;
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: {
          deliveryStatus: 'FAILED',
          failureReason: reason,
          retryCount: { increment: 1 },
        },
      });
      return {
        id: row.id,
        deliveryStatus: 'FAILED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }

    // Even if env vars exist in future, do not fabricate transport delivery without provider SDK
    const reason = `${channel} transport credentials detected, but external ${channel} webhook/transport adapter is not enabled in v1.`;
    await prisma.birthdayNotification.update({
      where: { id: row.id },
      data: {
        deliveryStatus: 'FAILED',
        failureReason: reason,
        retryCount: { increment: 1 },
      },
    });
    return {
      id: row.id,
      deliveryStatus: 'FAILED',
      failureReason: reason,
      directMessageId: null,
      announcementId: null,
    };
  }

  const senderStaff =
    (options?.actorId
      ? await prisma.staff.findFirst({
          where: { id: options.actorId, schoolId: row.schoolId, active: true },
          select: { id: true, name: true, role: true },
        })
      : null) ??
    (await prisma.staff.findFirst({
      where: { schoolId: row.schoolId, active: true, isSuperAdmin: true },
      select: { id: true, name: true, role: true },
    })) ??
    (await prisma.staff.findFirst({
      where: { schoolId: row.schoolId, active: true, role: 'ADMIN' },
      select: { id: true, name: true, role: true },
    }));

  if (!senderStaff) {
    const reason = 'No active school sender account found to dispatch in-app notification.';
    await prisma.birthdayNotification.update({
      where: { id: row.id },
      data: {
        deliveryStatus: 'FAILED',
        failureReason: reason,
        retryCount: { increment: 1 },
      },
    });
    return {
      id: row.id,
      deliveryStatus: 'FAILED',
      failureReason: reason,
      directMessageId: null,
      announcementId: null,
    };
  }

  if (channel === 'ANNOUNCEMENT') {
    const todayParts = getZonedDateParts(settings.timezone, now);
    const createdAnnouncement = await prisma.$transaction(
      async (tx) => {
        const noticeRow = settings.announcementVisibility.noticeboard
          ? await tx.announcement.create({
              data: {
                schoolId: row.schoolId,
                title: row.subject,
                body: row.messageBody,
                authorName: senderStaff.name,
              },
            })
          : null;

        const bdayAnn = await tx.birthdayAnnouncement.create({
          data: {
            schoolId: row.schoolId,
            announcementType: row.personType === 'STAFF' ? 'STAFF' : 'STUDENT',
            audienceScope: 'ALL',
            title: row.subject,
            body: row.messageBody,
            celebrationDateKey: todayParts.dateKey,
            showOnAdminDashboard: settings.announcementVisibility.adminDashboard,
            showOnStaffDashboard: settings.announcementVisibility.staffDashboard,
            showOnParentDashboard: settings.announcementVisibility.parentDashboard,
            showOnNoticeboard: Boolean(noticeRow),
            status: 'PUBLISHED',
            linkedAnnouncementId: noticeRow?.id ?? null,
            createdById: senderStaff.id,
            approvedById: row.approvedById ?? senderStaff.id,
            approvedAt: row.approvedAt ?? now,
            publishedAt: now,
          },
        });

        await tx.birthdayNotification.update({
          where: { id: row.id },
          data: {
            deliveryStatus: 'SENT',
            sentAt: now,
            failureReason: null,
            announcementId: bdayAnn.id,
          },
        });

        return bdayAnn;
      },
      { maxWait: 10000, timeout: 20000 }
    );

    return {
      id: row.id,
      deliveryStatus: 'SENT',
      failureReason: null,
      directMessageId: null,
      announcementId: createdAnnouncement.id,
    };
  }

  // Channel: IN_APP (DirectMessage + NotificationBell)
  let recipientId: string | null = null;
  let recipientName = '';
  let recipientRole = 'PARENT';
  let dmStudentId: string | null = null;

  if (row.personType === 'STAFF' && row.staff) {
    if (!row.staff.active) {
      const reason = 'Skipped: Staff account is inactive.';
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: { deliveryStatus: 'SKIPPED', failureReason: reason },
      });
      return {
        id: row.id,
        deliveryStatus: 'SKIPPED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }
    recipientId = row.staff.id;
    recipientName = row.staff.name;
    recipientRole = row.staff.role;
  } else if (row.personType === 'STUDENT' && row.student) {
    dmStudentId = row.student.id;
    const activeGuardians = row.student.guardians
      .map((g) => g.guardian)
      .filter((g) => g.active);
    const chosenGuardian =
      row.guardian && row.guardian.active
        ? row.guardian
        : activeGuardians.find((g) => g.birthdayOptIn) ?? activeGuardians[0] ?? null;

    if (!chosenGuardian) {
      const reason = 'No active linked guardian account available for student in-app delivery.';
      await prisma.birthdayNotification.update({
        where: { id: row.id },
        data: {
          deliveryStatus: 'FAILED',
          failureReason: reason,
          retryCount: { increment: 1 },
        },
      });
      return {
        id: row.id,
        deliveryStatus: 'FAILED',
        failureReason: reason,
        directMessageId: null,
        announcementId: null,
      };
    }

    recipientId = chosenGuardian.id;
    recipientName = chosenGuardian.name;
    recipientRole = 'PARENT';
  }

  if (!recipientId) {
    const reason = 'Target recipient profile not found.';
    await prisma.birthdayNotification.update({
      where: { id: row.id },
      data: {
        deliveryStatus: 'FAILED',
        failureReason: reason,
        retryCount: { increment: 1 },
      },
    });
    return {
      id: row.id,
      deliveryStatus: 'FAILED',
      failureReason: reason,
      directMessageId: null,
      announcementId: null,
    };
  }

  const dm = await prisma.$transaction(
    async (tx) => {
      const msg = await tx.directMessage.create({
        data: {
          senderId: senderStaff.id,
          senderName: options?.actorName || senderStaff.name,
          senderRole: options?.actorRole || senderStaff.role,
          recipientId,
          recipientName,
          recipientRole,
          studentId: dmStudentId,
          subject: row.subject,
          body: row.messageBody,
          read: false,
        },
      });

      await tx.birthdayNotification.update({
        where: { id: row.id },
        data: {
          deliveryStatus: 'SENT',
          sentAt: now,
          failureReason: null,
          directMessageId: msg.id,
        },
      });

      return msg;
    },
    { maxWait: 10000, timeout: 20000 }
  );

  return {
    id: row.id,
    deliveryStatus: 'SENT',
    failureReason: null,
    directMessageId: dm.id,
    announcementId: null,
  };
}

export interface AutomationRunSummary {
  schoolId: string;
  schoolName: string;
  runDateKey: string;
  skippedReason?: string;
  jobRunId?: string;
  studentsDetected: number;
  staffDetected: number;
  missingDobCount: number;
  remindersPrepared: number;
  notificationsSent: number;
  notificationsFailed: number;
  notificationsSkipped: number;
}

/**
 * Claim a daily scheduled BirthdayJobRun without triggering Prisma P2002 error logs.
 * Returns null if CRON/STARTUP_CATCHUP already claimed today's cronLockKey.
 */
async function claimDailyBirthdayJobRun(params: {
  schoolId: string;
  runDateKey: string;
  triggerSource: 'CRON' | 'STARTUP_CATCHUP' | 'MANUAL';
  cronLockKey: string | null;
  triggeredById: string | null;
}): Promise<string | null> {
  const { schoolId, runDateKey, triggerSource, cronLockKey, triggeredById } = params;
  if (!cronLockKey) {
    const createdJob = await prisma.birthdayJobRun.create({
      data: {
        schoolId,
        runDateKey,
        triggerSource,
        cronLockKey: null,
        status: 'RUNNING',
        triggeredById,
      },
      select: { id: true },
    });
    return createdJob.id;
  }

  // ON CONFLICT DO NOTHING avoids noisy P2002 stderr logs when another instance/tick already ran today
  const claimed = await prisma.birthdayJobRun.createMany({
    data: [
      {
        schoolId,
        runDateKey,
        triggerSource,
        cronLockKey,
        status: 'RUNNING',
        triggeredById,
      },
    ],
    skipDuplicates: true,
  });
  if (claimed.count === 0) {
    return null;
  }

  const createdJob = await prisma.birthdayJobRun.findUnique({
    where: { cronLockKey },
    select: { id: true },
  });
  return createdJob?.id ?? null;
}

/**
 * Insert a BirthdayNotification idempotently via ON CONFLICT DO NOTHING
 * so duplicate dedupeKey attempts stay quiet under Prisma error logging.
 */
async function claimBirthdayNotificationIfNew(
  data: Prisma.BirthdayNotificationCreateManyInput
): Promise<{ id: string; approvalStatus: string; deliveryStatus: string } | null> {
  const result = await prisma.birthdayNotification.createMany({
    data: [data],
    skipDuplicates: true,
  });
  if (result.count === 0) {
    return null;
  }

  return prisma.birthdayNotification.findUnique({
    where: { dedupeKey: data.dedupeKey },
    select: { id: true, approvalStatus: true, deliveryStatus: true },
  });
}

export async function runDailyBirthdayAutomation(params?: {
  schoolId?: string;
  triggerSource?: 'CRON' | 'STARTUP_CATCHUP' | 'MANUAL';
  triggeredBy?: { id: string; name: string; role: string } | null;
  referenceDate?: Date;
  ignoreHourGate?: boolean;
}): Promise<AutomationRunSummary[]> {
  const triggerSource = params?.triggerSource ?? 'MANUAL';
  const referenceNow = params?.referenceDate ?? new Date();

  const schools = await prisma.school.findMany({
    where: params?.schoolId ? { id: params.schoolId } : undefined,
    select: {
      id: true,
      name: true,
      code: true,
      birthdaySettingsJson: true,
    },
  });

  const summaries: AutomationRunSummary[] = [];

  for (const school of schools) {
    const settings: BirthdaySettings = parseBirthdaySettings(school.birthdaySettingsJson);
    const todayParts = getZonedDateParts(settings.timezone, referenceNow);

    if (triggerSource !== 'MANUAL' && !settings.autoDetectEnabled) {
      summaries.push({
        schoolId: school.id,
        schoolName: school.name,
        runDateKey: todayParts.dateKey,
        skippedReason: 'Auto-detection disabled in school birthday settings.',
        studentsDetected: 0,
        staffDetected: 0,
        missingDobCount: 0,
        remindersPrepared: 0,
        notificationsSent: 0,
        notificationsFailed: 0,
        notificationsSkipped: 0,
      });
      continue;
    }

    if (
      triggerSource === 'STARTUP_CATCHUP' &&
      !params?.ignoreHourGate &&
      todayParts.hour < settings.cronHourLocal
    ) {
      summaries.push({
        schoolId: school.id,
        schoolName: school.name,
        runDateKey: todayParts.dateKey,
        skippedReason: `Waiting until local run hour ${String(settings.cronHourLocal).padStart(2, '0')}:00 (${settings.timezone}).`,
        studentsDetected: 0,
        staffDetected: 0,
        missingDobCount: 0,
        remindersPrepared: 0,
        notificationsSent: 0,
        notificationsFailed: 0,
        notificationsSkipped: 0,
      });
      continue;
    }

    // Acquire atomic daily lock for CRON / STARTUP_CATCHUP so duplicate scheduled jobs never run on the same school day
    const cronLockKey =
      triggerSource === 'CRON' || triggerSource === 'STARTUP_CATCHUP'
        ? `${school.id}:${todayParts.dateKey}`
        : null;

    const claimedJobRunId = await claimDailyBirthdayJobRun({
      schoolId: school.id,
      runDateKey: todayParts.dateKey,
      triggerSource,
      cronLockKey,
      triggeredById: params?.triggeredBy?.id ?? null,
    });

    if (!claimedJobRunId) {
      summaries.push({
        schoolId: school.id,
        schoolName: school.name,
        runDateKey: todayParts.dateKey,
        skippedReason: `Scheduled automation already ran today (${todayParts.dateKey}).`,
        studentsDetected: 0,
        staffDetected: 0,
        missingDobCount: 0,
        remindersPrepared: 0,
        notificationsSent: 0,
        notificationsFailed: 0,
        notificationsSkipped: 0,
      });
      continue;
    }

    const jobRunId = claimedJobRunId;

    try {
      await ensureDefaultBirthdayTemplates(prisma, school.id);

      const [templates, students, staffMembers, admins] = await Promise.all([
        prisma.birthdayMessageTemplate.findMany({
          where: { schoolId: school.id, active: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        }),
        prisma.student.findMany({
          where: {
            schoolId: school.id,
            ...(settings.includeInactiveStudents ? {} : { status: 'ACTIVE' }),
          },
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
                  },
                },
              },
            },
          },
        }),
        prisma.staff.findMany({
          where: {
            schoolId: school.id,
            ...(settings.includeFormerStaff ? {} : { active: true }),
          },
          select: {
            id: true,
            name: true,
            role: true,
            staffType: true,
            jobTitle: true,
            active: true,
            dateOfBirth: true,
            department: { select: { name: true } },
          },
        }),
        prisma.staff.findMany({
          where: {
            schoolId: school.id,
            active: true,
            role: 'ADMIN',
          },
          select: { id: true, name: true, isSuperAdmin: true, delegatedPermissions: true },
        }),
      ]);

      const defaultStudentTpl =
        templates.find((t) => t.category === 'STUDENT' && t.isDefault) ??
        templates.find((t) => t.category === 'STUDENT');
      const defaultTeacherTpl =
        templates.find((t) => t.category === 'TEACHER' && t.isDefault) ??
        templates.find((t) => t.category === 'TEACHER');
      const defaultNonTeachTpl =
        templates.find((t) => t.category === 'NON_TEACHING' && t.isDefault) ??
        templates.find((t) => t.category === 'NON_TEACHING') ??
        defaultTeacherTpl;
      const defaultAdminApprover = admins.find((a) => a.isSuperAdmin) ?? admins[0] ?? null;

      let studentsDetected = 0;
      let staffDetected = 0;
      let missingDobCount = 0;
      let remindersPrepared = 0;
      let notificationsSent = 0;
      let notificationsFailed = 0;
      let notificationsSkipped = 0;

      const offsetSet = new Set(settings.reminderDaysBefore);
      const pendingCreatedIds: string[] = [];

      // Process students
      for (const s of students) {
        const dob = extractSafeDobParts(s.dateOfBirth, todayParts.year);
        if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) {
          missingDobCount += 1;
          continue;
        }
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        if (!offsetSet.has(occ.daysUntil)) continue;
        studentsDetected += 1;

        if (!defaultStudentTpl || !settings.enabledChannels.includes('IN_APP')) continue;

        const isDayOf = occ.daysUntil === 0;
        const reminderType = isDayOf ? 'DAY_OF' : 'UPCOMING_REMINDER';
        const activeGuardians = s.guardians.map((g) => g.guardian).filter((g) => g.active);
        const optedInGuardian = activeGuardians.find((g) => g.birthdayOptIn) ?? activeGuardians[0] ?? null;
        const recipientKey = optedInGuardian?.id ?? 'ADMIN_REMINDER';

        const dedupeKey = buildBirthdayDedupeKey({
          schoolId: school.id,
          celebrationYear: occ.celebrationYear,
          personType: 'STUDENT',
          personId: s.id,
          reminderType,
          offsetDays: occ.daysUntil,
          channel: 'IN_APP',
          recipientKey,
        });

        const fullName = `${s.firstName} ${s.lastName}`;
        const rendered = isDayOf
          ? renderBirthdayTemplate(defaultStudentTpl.subject, defaultStudentTpl.body, {
              firstName: s.firstName,
              fullName,
              classLabel: s.classArm.label,
              department: 'Student Body',
              position: 'Student',
              birthdayDate: occ.observedLabel,
              schoolName: school.name,
            })
          : {
              subject: `Upcoming student birthday in ${occ.daysUntil === 1 ? '1 day' : `${occ.daysUntil} days`}: ${fullName} (${s.classArm.label})`,
              body: `Reminder from ${school.name}: ${fullName} (${s.classArm.label}) has a birthday in ${occ.daysUntil === 1 ? '1 day' : `${occ.daysUntil} days`} on ${occ.observedLabel}. Open Birthdays to prepare a card or greeting.`,
              unresolvedTokens: [] as string[],
            };

        const autoApprove = settings.autoApproveStudentMessages;
        const optOutSkip =
          !s.allowBirthdayNotice ||
          (settings.requireGuardianPreferenceForStudents &&
            optedInGuardian !== null &&
            !optedInGuardian.birthdayOptIn);

        const createdNotif = await claimBirthdayNotificationIfNew({
          schoolId: school.id,
          personType: 'STUDENT',
          studentId: s.id,
          guardianId: isDayOf ? optedInGuardian?.id ?? null : null,
          celebrationYear: occ.celebrationYear,
          reminderType,
          offsetDays: occ.daysUntil,
          recipientCategory: isDayOf ? 'STUDENT_GUARDIAN' : 'SCHOOL_ADMIN',
          recipientLabel: isDayOf
            ? `${fullName}${optedInGuardian ? ` (${optedInGuardian.name})` : ''}`
            : `${fullName} (${s.classArm.label})`,
          templateId: isDayOf ? defaultStudentTpl.id : null,
          templateName: isDayOf ? defaultStudentTpl.name : 'Upcoming Birthday Reminder',
          channel: 'IN_APP',
          subject: rendered.subject,
          messageBody: rendered.body,
          approvalStatus: autoApprove ? 'APPROVED' : 'PENDING_APPROVAL',
          deliveryStatus: optOutSkip ? 'SKIPPED' : 'SCHEDULED',
          failureReason: optOutSkip
            ? 'Skipped per guardian/student birthday communication preference.'
            : null,
          scheduledFor: referenceNow,
          dedupeKey,
          approvedById: autoApprove ? defaultAdminApprover?.id ?? null : null,
          approvedAt: autoApprove ? referenceNow : null,
        });
        if (createdNotif) {
          remindersPrepared += 1;
          if (createdNotif.deliveryStatus === 'SKIPPED') {
            notificationsSkipped += 1;
          } else if (
            createdNotif.approvalStatus === 'APPROVED' &&
            settings.autoSendInAppNotifications &&
            rendered.unresolvedTokens.length === 0
          ) {
            pendingCreatedIds.push(createdNotif.id);
          }
        }
      }

      // Process staff (Teaching, Non-Teaching & Administration)
      for (const st of staffMembers) {
        const dob = extractSafeDobParts(st.dateOfBirth, todayParts.year);
        if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) {
          missingDobCount += 1;
          continue;
        }
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        if (!offsetSet.has(occ.daysUntil)) continue;
        staffDetected += 1;

        if (!settings.enabledChannels.includes('IN_APP')) continue;

        const isTeacher = st.role === 'TEACHER' || st.staffType === 'TEACHING';
        const tpl = isTeacher ? defaultTeacherTpl : defaultNonTeachTpl;
        if (!tpl) continue;

        const isDayOf = occ.daysUntil === 0;
        const reminderType = isDayOf ? 'DAY_OF' : 'UPCOMING_REMINDER';
        const firstName = st.name.split(/\s+/).filter(Boolean)[0] || st.name;

        const dedupeKey = buildBirthdayDedupeKey({
          schoolId: school.id,
          celebrationYear: occ.celebrationYear,
          personType: 'STAFF',
          personId: st.id,
          reminderType,
          offsetDays: occ.daysUntil,
          channel: 'IN_APP',
          recipientKey: isDayOf ? st.id : 'ADMIN_REMINDER',
        });

        const rendered = isDayOf
          ? renderBirthdayTemplate(tpl.subject, tpl.body, {
              firstName,
              fullName: st.name,
              classLabel: 'Faculty',
              department: st.department?.name ?? 'School Operations',
              position: st.jobTitle ?? st.role,
              birthdayDate: occ.observedLabel,
              schoolName: school.name,
            })
          : {
              subject: `Upcoming staff birthday in ${occ.daysUntil === 1 ? '1 day' : `${occ.daysUntil} days`}: ${st.name}`,
              body: `Reminder from ${school.name}: ${st.name} (${st.jobTitle ?? st.role}${
                st.department ? ` • ${st.department.name}` : ''
              }) celebrates a birthday in ${occ.daysUntil === 1 ? '1 day' : `${occ.daysUntil} days`} on ${occ.observedLabel}.`,
              unresolvedTokens: [] as string[],
            };

        const autoApprove = settings.autoApproveStaffMessages;
        const createdNotif = await claimBirthdayNotificationIfNew({
          schoolId: school.id,
          personType: 'STAFF',
          staffId: st.id,
          celebrationYear: occ.celebrationYear,
          reminderType,
          offsetDays: occ.daysUntil,
          recipientCategory: isTeacher ? 'TEACHING_STAFF' : 'NON_TEACHING_STAFF',
          recipientLabel: st.name,
          templateId: isDayOf ? tpl.id : null,
          templateName: isDayOf ? tpl.name : 'Upcoming Birthday Reminder',
          channel: 'IN_APP',
          subject: rendered.subject,
          messageBody: rendered.body,
          approvalStatus: autoApprove ? 'APPROVED' : 'PENDING_APPROVAL',
          deliveryStatus: 'SCHEDULED',
          scheduledFor: referenceNow,
          dedupeKey,
          approvedById: autoApprove ? defaultAdminApprover?.id ?? null : null,
          approvedAt: autoApprove ? referenceNow : null,
        });
        if (createdNotif) {
          remindersPrepared += 1;
          if (
            createdNotif.approvalStatus === 'APPROVED' &&
            settings.autoSendInAppNotifications &&
            rendered.unresolvedTokens.length === 0
          ) {
            pendingCreatedIds.push(createdNotif.id);
          }
        }
      }

      // Also pick up any previously approved & scheduled due IN_APP/ANNOUNCEMENT items or transient failed retries (< 2 retries)
      const dueQueued = await prisma.birthdayNotification.findMany({
        where: {
          schoolId: school.id,
          approvalStatus: 'APPROVED',
          channel: { in: ['IN_APP', 'ANNOUNCEMENT'] },
          OR: [
            { deliveryStatus: 'SCHEDULED', scheduledFor: { lte: referenceNow } },
            {
              deliveryStatus: 'FAILED',
              retryCount: { lt: 2 },
              failureReason: { not: { startsWith: 'Blocked unresolved' } },
            },
          ],
        },
        select: { id: true },
        take: 100,
      });

      const dispatchIds = Array.from(
        new Set([...pendingCreatedIds, ...dueQueued.map((d) => d.id)])
      );

      for (const notifId of dispatchIds) {
        try {
          const res = await deliverBirthdayNotification(notifId, {
            actorId: params?.triggeredBy?.id ?? defaultAdminApprover?.id ?? null,
            actorName: params?.triggeredBy?.name ?? school.name,
            actorRole: params?.triggeredBy?.role ?? 'ADMIN',
            ignoreFutureSchedule: false,
          });
          if (res.deliveryStatus === 'SENT' || res.deliveryStatus === 'DELIVERED') {
            notificationsSent += 1;
          } else if (res.deliveryStatus === 'SKIPPED') {
            notificationsSkipped += 1;
          } else if (res.deliveryStatus === 'FAILED') {
            notificationsFailed += 1;
          }
        } catch {
          notificationsFailed += 1;
        }
      }

      await prisma.birthdayJobRun.update({
        where: { id: jobRunId },
        data: {
          status: 'COMPLETED',
          studentsDetected,
          staffDetected,
          missingDobCount,
          remindersPrepared,
          notificationsSent,
          notificationsFailed,
          notificationsSkipped,
          finishedAt: new Date(),
        },
      });

      await recordAuditLog({
        schoolId: school.id,
        actorId: params?.triggeredBy?.id ?? null,
        actorName: params?.triggeredBy?.name ?? 'Birthday Scheduler',
        actorRole: params?.triggeredBy?.role ?? 'SYSTEM',
        action: 'BIRTHDAY_AUTOMATION_RUN',
        targetType: 'BirthdayJobRun',
        targetId: jobRunId,
        summary: `Birthday automation (${triggerSource}) for ${todayParts.dateKey}: ${studentsDetected} ${studentsDetected === 1 ? 'student' : 'students'}, ${staffDetected} staff detected; ${remindersPrepared} prepared, ${notificationsSent} sent, ${notificationsSkipped} skipped, ${notificationsFailed} failed.`,
        metadata: {
          runDateKey: todayParts.dateKey,
          triggerSource,
          studentsDetected,
          staffDetected,
          missingDobCount,
          remindersPrepared,
          notificationsSent,
          notificationsFailed,
          notificationsSkipped,
        },
      });

      summaries.push({
        schoolId: school.id,
        schoolName: school.name,
        runDateKey: todayParts.dateKey,
        jobRunId,
        studentsDetected,
        staffDetected,
        missingDobCount,
        remindersPrepared,
        notificationsSent,
        notificationsFailed,
        notificationsSkipped,
      });
    } catch (jobErr) {
      await prisma.birthdayJobRun
        .update({
          where: { id: jobRunId },
          data: {
            status: 'FAILED',
            errorMessage: jobErr instanceof Error ? jobErr.message.slice(0, 300) : 'Unknown error',
            finishedAt: new Date(),
          },
        })
        .catch(() => undefined);
      throw jobErr;
    }
  }

  return summaries;
}
