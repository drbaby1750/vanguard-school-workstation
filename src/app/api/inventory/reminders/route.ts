import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { getPtaChannelCapabilities, type PtaChannel } from '@/lib/pta';
import {
  getInventoryPermissionFlags,
  isAllocationOverdue,
  parseInventorySettings,
} from '@/lib/inventory';

const VALID_CHANNELS = new Set<PtaChannel>(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP']);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'INVENTORY',
  });
  if (error) return error;

  const perms = getInventoryPermissionFlags(session);
  if (
    !perms.canIssueInventory &&
    !perms.canReturnInventory &&
    !perms.canEditLockers &&
    !perms.canRecordDamage &&
    !perms.canRecordMissing &&
    !perms.canViewReports
  ) {
    return NextResponse.json(
      { error: 'Forbidden: inventory management permission required.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const channelRaw =
      typeof body?.channel === 'string' ? body.channel.trim().toUpperCase() : 'IN_APP';
    const channel: PtaChannel = VALID_CHANNELS.has(channelRaw as PtaChannel)
      ? (channelRaw as PtaChannel)
      : 'IN_APP';

    const channelCap = getPtaChannelCapabilities().find((c) => c.channel === channel);
    const isInAppLive = channel === 'IN_APP';
    const failureNote = isInAppLive
      ? null
      : channelCap?.note || `External ${channel} transport is not configured.`;

    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { name: true, inventorySettingsJson: true },
    });
    const settings = parseInventorySettings(school?.inventorySettingsJson);

    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const approachCutoff = new Date(now.getTime() + settings.returnReminderDaysBefore * 86400_000);

    const [openAllocations, maintenanceLockers, openDamageReports] = await Promise.all([
      prisma.studentInventoryAllocation.findMany({
        where: {
          schoolId: session.schoolId,
          status: { in: ['ISSUED', 'PARTIALLY_RETURNED', 'PENDING_INSPECTION'] },
          expectedReturnDate: { not: null },
        },
        include: {
          item: { select: { name: true } },
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              regNumber: true,
              guardians: {
                where: { guardian: { active: true } },
                select: { guardian: { select: { id: true, name: true } } },
              },
            },
          },
        },
      }),
      prisma.studentLocker.findMany({
        where: {
          schoolId: session.schoolId,
          status: { in: ['MAINTENANCE', 'DAMAGED'] },
        },
        select: { id: true, lockerNumber: true, building: true, status: true, createdById: true },
      }),
      prisma.damagedMissingReport.findMany({
        where: {
          schoolId: session.schoolId,
          investigationStatus: { in: ['REPORTED', 'UNDER_REVIEW', 'CONFIRMED_DAMAGED', 'CONFIRMED_MISSING'] },
        },
        include: {
          item: { select: { name: true } },
          student: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    let sentCount = 0;
    let failedCount = 0;
    let skippedDuplicateCount = 0;

    // 1. Guardian reminders for overdue or approaching-return student property
    for (const alloc of openAllocations) {
      if (!alloc.expectedReturnDate) continue;
      const overdue = isAllocationOverdue(alloc, now);
      const approaching = !overdue && alloc.expectedReturnDate <= approachCutoff;
      if (!overdue && !approaching) continue;

      const reminderType = overdue ? 'OVERDUE_RETURN' : 'APPROACHING_RETURN';
      for (const link of alloc.student.guardians) {
        const dedupeKey = `${reminderType}:${alloc.id}:${link.guardian.id}:${channel}:${todayKey}`;
        const exists = await prisma.inventoryReminderNotification.findUnique({
          where: { dedupeKey },
          select: { id: true },
        });
        if (exists) {
          skippedDuplicateCount += 1;
          continue;
        }

        let dmId: string | null = null;
        if (isInAppLive) {
          const msg = await prisma.directMessage.create({
            data: {
              senderId: session.userId,
              senderName: session.name,
              senderRole: session.role,
              recipientId: link.guardian.id,
              recipientName: link.guardian.name,
              recipientRole: 'PARENT',
              studentId: alloc.student.id,
              subject: `${overdue ? 'Overdue' : 'Upcoming'} School Property Return (${alloc.receiptNumber})`,
              body: `Reminder regarding ${alloc.item.name} issued to ${alloc.student.firstName} ${alloc.student.lastName} (${alloc.student.regNumber}).\nExpected Return Date: ${alloc.expectedReturnDate.toLocaleDateString()}.`,
              read: false,
            },
            select: { id: true },
          });
          dmId = msg.id;
          sentCount += 1;
        } else {
          failedCount += 1;
        }

        await prisma.inventoryReminderNotification.create({
          data: {
            schoolId: session.schoolId,
            reminderType,
            referenceId: alloc.id,
            recipientType: 'PARENT',
            recipientId: link.guardian.id,
            recipientName: link.guardian.name,
            channel,
            deliveryStatus: isInAppLive ? 'SENT' : 'FAILED',
            deliveryFailureReason: isInAppLive ? null : failureNote,
            directMessageId: dmId,
            dedupeKey,
          },
        });
      }

      if (isInAppLive && alloc.student.guardians.length > 0) {
        await prisma.studentInventoryAllocation.update({
          where: { id: alloc.id },
          data: { lastRemindedAt: now },
        });
      }
    }

    // 2. Staff reminders for maintenance-flagged lockers & open damaged/missing items
    for (const lk of maintenanceLockers) {
      const targetStaffId = lk.createdById || session.userId;
      const dedupeKey = `LOCKER_MAINTENANCE:${lk.id}:${targetStaffId}:${channel}:${todayKey}`;
      const exists = await prisma.inventoryReminderNotification.findUnique({
        where: { dedupeKey },
        select: { id: true },
      });
      if (exists) {
        skippedDuplicateCount += 1;
        continue;
      }

      const staffRow = await prisma.staff.findFirst({
        where: { id: targetStaffId, schoolId: session.schoolId, active: true },
        select: { id: true, name: true, role: true },
      });
      if (!staffRow) continue;

      let dmId: string | null = null;
      if (isInAppLive) {
        const msg = await prisma.directMessage.create({
          data: {
            senderId: session.userId,
            senderName: session.name,
            senderRole: session.role,
            recipientId: staffRow.id,
            recipientName: staffRow.name,
            recipientRole: staffRow.role,
            subject: `Locker Maintenance Alert: ${lk.lockerNumber} (${lk.building})`,
            body: `Locker ${lk.lockerNumber} in ${lk.building} is currently marked ${lk.status} and requires maintenance follow-up.`,
            read: false,
          },
          select: { id: true },
        });
        dmId = msg.id;
        sentCount += 1;
      } else {
        failedCount += 1;
      }

      await prisma.inventoryReminderNotification.create({
        data: {
          schoolId: session.schoolId,
          reminderType: 'LOCKER_MAINTENANCE',
          referenceId: lk.id,
          recipientType: 'STAFF',
          recipientId: staffRow.id,
          recipientName: staffRow.name,
          channel,
          deliveryStatus: isInAppLive ? 'SENT' : 'FAILED',
          deliveryFailureReason: isInAppLive ? null : failureNote,
          directMessageId: dmId,
          dedupeKey,
        },
      });
    }

    for (const rep of openDamageReports) {
      const targetStaffId = rep.reportedById || session.userId;
      const dedupeKey = `DAMAGED_MISSING_FOLLOWUP:${rep.id}:${targetStaffId}:${channel}:${todayKey}`;
      const exists = await prisma.inventoryReminderNotification.findUnique({
        where: { dedupeKey },
        select: { id: true },
      });
      if (exists) {
        skippedDuplicateCount += 1;
        continue;
      }

      const staffRow = await prisma.staff.findFirst({
        where: { id: targetStaffId, schoolId: session.schoolId, active: true },
        select: { id: true, name: true, role: true },
      });
      if (!staffRow) continue;

      let dmId: string | null = null;
      if (isInAppLive) {
        const msg = await prisma.directMessage.create({
          data: {
            senderId: session.userId,
            senderName: session.name,
            senderRole: session.role,
            recipientId: staffRow.id,
            recipientName: staffRow.name,
            recipientRole: staffRow.role,
            studentId: rep.studentId,
            subject: `Inventory Case Follow-Up: ${rep.reportCode} (${rep.reportType})`,
            body: `Open ${rep.reportType.toLowerCase()} report ${rep.reportCode} for ${rep.item.name} (${rep.student.firstName} ${rep.student.lastName}) remains ${rep.investigationStatus}.`,
            read: false,
          },
          select: { id: true },
        });
        dmId = msg.id;
        sentCount += 1;
      } else {
        failedCount += 1;
      }

      await prisma.inventoryReminderNotification.create({
        data: {
          schoolId: session.schoolId,
          reminderType: 'DAMAGED_MISSING_FOLLOWUP',
          referenceId: rep.id,
          recipientType: 'STAFF',
          recipientId: staffRow.id,
          recipientName: staffRow.name,
          channel,
          deliveryStatus: isInAppLive ? 'SENT' : 'FAILED',
          deliveryFailureReason: isInAppLive ? null : failureNote,
          directMessageId: dmId,
          dedupeKey,
        },
      });
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'INVENTORY_REMINDERS_DISPATCHED',
      targetType: 'School',
      targetId: session.schoolId,
      summary: `Dispatched inventory reminders via ${channel}: ${sentCount} sent, ${failedCount} failed, ${skippedDuplicateCount} duplicate(s) skipped`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      channel,
      sentCount,
      failedCount,
      skippedDuplicateCount,
    });
  } catch (err) {
    console.error('[POST /api/inventory/reminders]', err);
    return NextResponse.json({ error: 'Failed to dispatch reminders.' }, { status: 500 });
  }
}
