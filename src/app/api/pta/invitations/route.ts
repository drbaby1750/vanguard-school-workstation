import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  getPtaChannelCapabilities,
  parsePtaSettings,
  type PtaChannel,
  PTA_RSVP_STATUSES,
} from '@/lib/pta';

const CHANNEL_SET = new Set<PtaChannel>(['IN_APP', 'EMAIL', 'SMS', 'WHATSAPP']);
const RSVP_SET = new Set<string>(PTA_RSVP_STATUSES);

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'PUBLISH_PTA_INVITATIONS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const targetScope =
      typeof body.targetScope === 'string'
        ? body.targetScope.trim().toUpperCase()
        : 'ALL_ELIGIBLE';
    const channelRaw =
      typeof body.channel === 'string' ? body.channel.trim().toUpperCase() : 'IN_APP';
    const channel: PtaChannel = CHANNEL_SET.has(channelRaw as PtaChannel)
      ? (channelRaw as PtaChannel)
      : 'IN_APP';

    const classArmIds = Array.isArray(body.classArmIds)
      ? body.classArmIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const studentIds = Array.isArray(body.studentIds)
      ? body.studentIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const guardianIds = Array.isArray(body.guardianIds)
      ? body.guardianIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];

    if (!meetingId) {
      return NextResponse.json({ error: 'Please select a PTA meeting.' }, { status: 400 });
    }

    const [meeting, school] = await Promise.all([
      prisma.ptaMeeting.findFirst({
        where: { id: meetingId, schoolId: session.schoolId },
        include: {
          invitations: { select: { guardianId: true } },
        },
      }),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { name: true, ptaSettingsJson: true },
      }),
    ]);

    if (!meeting) {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }
    if (meeting.status === 'CANCELLED') {
      return NextResponse.json(
        { error: 'Cannot publish invitations for a cancelled PTA meeting.' },
        { status: 400 }
      );
    }

    const settings = parsePtaSettings(school?.ptaSettingsJson);
    const channelMeta = getPtaChannelCapabilities().find((c) => c.channel === channel);

    // Resolve eligible target guardians from existing active students/guardians without duplicates
    type TargetInviteCandidate = {
      guardianId: string;
      guardianName: string;
      studentId: string | null;
      classArmLabel: string | null;
    };

    const candidateByGuardian = new Map<string, TargetInviteCandidate>();

    if (targetScope === 'GUARDIANS' && guardianIds.length > 0) {
      const guardians = await prisma.guardian.findMany({
        where: {
          id: { in: guardianIds },
          active: true,
          students: { some: { student: { schoolId: session.schoolId } } },
        },
        select: {
          id: true,
          name: true,
          students: {
            where: { student: { schoolId: session.schoolId, status: 'ACTIVE' } },
            take: 1,
            select: {
              student: {
                select: { id: true, classArm: { select: { label: true } } },
              },
            },
          },
        },
      });
      for (const g of guardians) {
        const firstStu = g.students[0]?.student;
        candidateByGuardian.set(g.id, {
          guardianId: g.id,
          guardianName: g.name,
          studentId: firstStu?.id ?? null,
          classArmLabel: firstStu?.classArm.label ?? null,
        });
      }
    } else {
      const stuWhere: Record<string, unknown> = {
        schoolId: session.schoolId,
        status: 'ACTIVE',
      };
      if (targetScope === 'CLASS_ARMS') {
        if (classArmIds.length === 0) {
          return NextResponse.json(
            { error: 'Select at least one class arm for CLASS_ARMS invitations.' },
            { status: 400 }
          );
        }
        stuWhere.classArmId = { in: classArmIds };
      } else if (targetScope === 'STUDENTS') {
        if (studentIds.length === 0) {
          return NextResponse.json(
            { error: 'Select at least one student for STUDENTS invitations.' },
            { status: 400 }
          );
        }
        stuWhere.id = { in: studentIds };
      }

      const students = await prisma.student.findMany({
        where: stuWhere,
        select: {
          id: true,
          classArm: { select: { label: true } },
          guardians: {
            include: {
              guardian: { select: { id: true, name: true, active: true } },
            },
            orderBy: { id: 'asc' },
          },
        },
      });

      for (const s of students) {
        const activeLinks = s.guardians
          .map((l) => l.guardian)
          .filter((g) => g.active);
        const chosen =
          settings.guardianInvitationPolicy === 'PRIMARY_GUARDIAN_ONLY'
            ? activeLinks.slice(0, 1)
            : activeLinks;

        for (const g of chosen) {
          if (!candidateByGuardian.has(g.id)) {
            candidateByGuardian.set(g.id, {
              guardianId: g.id,
              guardianName: g.name,
              studentId: s.id,
              classArmLabel: s.classArm.label,
            });
          }
        }
      }
    }

    const alreadyInvited = new Set(meeting.invitations.map((i) => i.guardianId));
    const toCreate: TargetInviteCandidate[] = [];
    let skippedDuplicateCount = 0;

    for (const item of Array.from(candidateByGuardian.values())) {
      if (alreadyInvited.has(item.guardianId)) {
        skippedDuplicateCount += 1;
      } else {
        toCreate.push(item);
      }
    }

    if (toCreate.length === 0 && skippedDuplicateCount === 0) {
      return NextResponse.json(
        { error: 'No active eligible parent accounts matched this selection.' },
        { status: 400 }
      );
    }

    const isInAppLive = channel === 'IN_APP';
    const isExternalUnconfigured = channel !== 'IN_APP' && !channelMeta?.configured;
    const failureNote = isInAppLive
      ? null
      : channelMeta?.note || `External ${channel} provider is not configured.`;

    const resultSummary = await prisma.$transaction(
      async (tx) => {
        let sentCount = 0;
        let failedCount = 0;

        for (const target of toCreate) {
          let directMessageId: string | null = null;
          let deliveryStatus = 'PENDING';
          let deliveryFailureReason: string | null = null;

          if (isInAppLive) {
            const msg = await tx.directMessage.create({
              data: {
                senderId: session.userId,
                senderName: session.name,
                senderRole: session.role,
                recipientId: target.guardianId,
                recipientName: target.guardianName,
                recipientRole: 'PARENT',
                studentId: target.studentId,
                subject: `PTA Invitation: ${meeting.title} (${meeting.meetingCode})`,
                body: `You are invited to the ${meeting.title} (${meeting.category.replace('_', ' ')}).\nDate: ${meeting.scheduledDate.toLocaleDateString()} (${meeting.startTime} - ${meeting.endTime})\nVenue: ${meeting.venue}${
                  meeting.additionalInstructions ? `\nInstructions: ${meeting.additionalInstructions}` : ''
                }\n\nPlease confirm your RSVP in the Parent Portal > PTA Meetings tab.`,
                read: false,
              },
              select: { id: true },
            });
            directMessageId = msg.id;
            // Recorded as SENT (never claims DELIVERED until opened/confirmed)
            deliveryStatus = 'SENT';
            sentCount += 1;
          } else {
            // Unconfigured or unverified external transport cannot claim delivery
            deliveryStatus = 'FAILED';
            deliveryFailureReason = isExternalUnconfigured
              ? failureNote
              : `${channel} external webhook confirmation not enabled in v1.`;
            failedCount += 1;
          }

          await tx.ptaInvitation.create({
            data: {
              schoolId: session.schoolId,
              meetingId: meeting.id,
              guardianId: target.guardianId,
              studentId: target.studentId,
              classArmLabel: target.classArmLabel,
              channel,
              deliveryStatus,
              deliveryFailureReason,
              directMessageId,
              rsvpStatus: 'INVITED',
            },
          });
        }

        // Automatically mark DRAFT or SCHEDULED meeting as PUBLISHED when invitations go out
        if (meeting.status === 'DRAFT' || meeting.status === 'SCHEDULED') {
          const nextVer = Math.max(meeting.publishedVersion + 1, 1);
          await tx.ptaMeeting.update({
            where: { id: meeting.id },
            data: {
              status: 'PUBLISHED',
              publishedAt: meeting.publishedAt ?? new Date(),
              publishedVersion: nextVer,
            },
          });
          await tx.ptaMeetingRevision.create({
            data: {
              schoolId: session.schoolId,
              meetingId: meeting.id,
              versionNumber: nextVer,
              changeType: 'PUBLISHED',
              changeSummary: `Published meeting and issued ${toCreate.length} invitation(s) via ${channel}`,
              changedById: session.userId,
              changedByName: session.name,
            },
          });
        }

        return { createdCount: toCreate.length, sentCount, failedCount };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_INVITATIONS_PUBLISHED',
      targetType: 'PtaMeeting',
      targetId: meeting.id,
      summary: `Issued ${resultSummary.createdCount} PTA invitation(s) via ${channel} for ${meeting.meetingCode} (${skippedDuplicateCount} duplicate(s) skipped)`,
      metadata: {
        targetScope,
        channel,
        ...resultSummary,
        skippedDuplicateCount,
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        ...resultSummary,
        skippedDuplicateCount,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/pta/invitations]', err);
    return NextResponse.json(
      { error: 'Failed to publish PTA invitations.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'MANAGE_PTA_RSVPS',
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    const invitationId =
      typeof body?.invitationId === 'string' ? body.invitationId.trim() : '';
    const rsvpStatus =
      typeof body?.rsvpStatus === 'string' && RSVP_SET.has(body.rsvpStatus.trim().toUpperCase())
        ? body.rsvpStatus.trim().toUpperCase()
        : '';

    if (!invitationId || !rsvpStatus) {
      return NextResponse.json(
        { error: 'Invitation record and a valid RSVP status are required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.ptaInvitation.findFirst({
      where: { id: invitationId, schoolId: session.schoolId },
      include: { guardian: { select: { name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
    }

    const updated = await prisma.ptaInvitation.update({
      where: { id: existing.id },
      data: {
        rsvpStatus,
        proxyAttendeeName:
          typeof body.proxyAttendeeName === 'string' && body.proxyAttendeeName.trim()
            ? body.proxyAttendeeName.trim().slice(0, 120)
            : body.proxyAttendeeName === null || body.proxyAttendeeName === ''
              ? null
              : existing.proxyAttendeeName,
        proxyRelationship:
          typeof body.proxyRelationship === 'string' && body.proxyRelationship.trim()
            ? body.proxyRelationship.trim().slice(0, 80)
            : body.proxyRelationship === null || body.proxyRelationship === ''
              ? null
              : existing.proxyRelationship,
        rsvpNote:
          typeof body.rsvpNote === 'string' ? body.rsvpNote.trim().slice(0, 400) : existing.rsvpNote,
        rsvpRespondedAt: new Date(),
        rsvpUpdatedByStaffId: session.userId,
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'PTA_RSVP_UPDATED_BY_ADMIN',
      targetType: 'PtaInvitation',
      targetId: existing.id,
      summary: `Updated PTA RSVP for ${existing.guardian.name} to ${rsvpStatus}`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ invitation: updated });
  } catch (err) {
    console.error('[PATCH /api/pta/invitations]', err);
    return NextResponse.json({ error: 'Failed to update RSVP.' }, { status: 500 });
  }
}
