import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import { parsePtaSettings } from '@/lib/pta';

const FEEDBACK_TYPES = new Set([
  'PRE_MEETING_QUESTION',
  'MEETING_FEEDBACK',
  'ANNOUNCEMENT_RESPONSE',
]);

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const acknowledge = searchParams.get('acknowledge') === '1';

  const [school, guardian, wardLinks] = await Promise.all([
    prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { id: true, name: true, code: true, ptaSettingsJson: true },
    }),
    prisma.guardian.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, active: true },
    }),
    prisma.studentGuardian.findMany({
      where: {
        guardianId: session.userId,
        student: { schoolId: session.schoolId, status: 'ACTIVE' },
      },
      select: {
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArmId: true,
            classArm: { select: { id: true, label: true } },
          },
        },
      },
    }),
  ]);

  if (!school || !guardian || !guardian.active) {
    return NextResponse.json({ error: 'Active parent profile not found.' }, { status: 404 });
  }

  const settings = parsePtaSettings(school.ptaSettingsJson);
  const wards = wardLinks.map((w) => w.student);
  const wardClassArmIds = Array.from(new Set(wards.map((w) => w.classArmId)));

  // Check and sync genuine IN_APP delivery receipts (if DirectMessage read OR parent acknowledges portal view)
  const mySentInAppInvites = await prisma.ptaInvitation.findMany({
    where: {
      schoolId: school.id,
      guardianId: guardian.id,
      channel: 'IN_APP',
      deliveryStatus: 'SENT',
    },
    select: { id: true, directMessageId: true, rsvpStatus: true },
  });

  if (mySentInAppInvites.length > 0) {
    const dmIds = mySentInAppInvites
      .map((i) => i.directMessageId)
      .filter((x): x is string => Boolean(x));

    const readDmIds = new Set<string>();
    if (acknowledge) {
      if (dmIds.length > 0) {
        await prisma.directMessage.updateMany({
          where: { id: { in: dmIds }, recipientId: guardian.id },
          data: { read: true },
        });
        dmIds.forEach((d) => readDmIds.add(d));
      }
    } else if (dmIds.length > 0) {
      const readRows = await prisma.directMessage.findMany({
        where: { id: { in: dmIds }, recipientId: guardian.id, read: true },
        select: { id: true },
      });
      readRows.forEach((r) => readDmIds.add(r.id));
    }

    const toMarkDelivered = mySentInAppInvites.filter(
      (i) => acknowledge || (i.directMessageId && readDmIds.has(i.directMessageId))
    );

    if (toMarkDelivered.length > 0) {
      const now = new Date();
      for (const inv of toMarkDelivered) {
        await prisma.ptaInvitation.update({
          where: { id: inv.id },
          data: {
            deliveryStatus: 'DELIVERED',
            deliveredAt: now,
            ...(inv.rsvpStatus === 'INVITED' ? { rsvpStatus: 'DELIVERED' } : {}),
          },
        });
      }
    }
  }

  const [invitations, meetingsRaw, myFeedbacks, publicFeedbacks] = await Promise.all([
    prisma.ptaInvitation.findMany({
      where: { schoolId: school.id, guardianId: guardian.id },
      include: {
        student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
      },
    }),
    prisma.ptaMeeting.findMany({
      where: {
        schoolId: school.id,
        status: { not: 'DRAFT' },
        OR: [
          { invitations: { some: { guardianId: guardian.id } } },
          ...(wards.length > 0 ? [{ audienceType: 'ALL_PARENTS' }] : []),
          ...(wardClassArmIds.length > 0
            ? [{ targetClassArmId: { in: wardClassArmIds } }]
            : []),
        ],
      },
      include: {
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        targetClassArm: { select: { id: true, label: true } },
        agendaItems: { orderBy: { sortOrder: 'asc' } },
        // STRICT GATE: Only return minutes when officially PUBLISHED
        minutes: {
          where: { status: 'PUBLISHED' },
          include: {
            attachments: { where: { visibleToParents: true } },
          },
        },
        resolutions: {
          where: { visibleToParents: true },
          include: {
            responsibleStaff: { select: { name: true } },
            responsibleDepartment: { select: { name: true } },
            attachments: { where: { visibleToParents: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        followUpActions: {
          where: { visibleToParents: true },
          select: {
            id: true,
            title: true,
            description: true,
            assignedToName: true,
            dueDate: true,
            priority: true,
            status: true,
            completedAt: true,
          },
          orderBy: { dueDate: 'asc' },
        },
        attachments: {
          where: { visibleToParents: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ scheduledDate: 'desc' }],
      take: 100,
    }),
    prisma.ptaParentFeedback.findMany({
      where: { schoolId: school.id, guardianId: guardian.id },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.ptaParentFeedback.findMany({
      where: { schoolId: school.id, isApprovedPublic: true },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  const inviteByMeetingId = new Map(invitations.map((inv) => [inv.meetingId, inv]));

  return NextResponse.json({
    schoolName: school.name,
    guardianName: guardian.name,
    settings: {
      allowProxyRepresentative: settings.allowProxyRepresentative,
      allowPreMeetingQuestions: settings.allowPreMeetingQuestions,
      allowPostMeetingFeedback: settings.allowPostMeetingFeedback,
    },
    wards,
    meetings: meetingsRaw.map((m) => {
      const invite = inviteByMeetingId.get(m.id) ?? null;
      const publishedMinutes = m.minutes ?? null;
      return {
        id: m.id,
        meetingCode: m.meetingCode,
        title: m.title,
        description: m.description,
        category: m.category,
        format: m.format,
        venue: m.venue,
        virtualMeetingLink: m.virtualMeetingLink,
        additionalInstructions: m.additionalInstructions,
        session: m.session,
        term: m.term,
        targetClassArm: m.targetClassArm,
        audienceType: m.audienceType,
        scheduledDate: m.scheduledDate.toISOString(),
        startTime: m.startTime,
        endTime: m.endTime,
        status: m.status,
        organizerName: m.organizerName,
        publishedAt: m.publishedAt?.toISOString() ?? null,
        rescheduledFrom: m.rescheduledFrom?.toISOString() ?? null,
        cancelledAt: m.cancelledAt?.toISOString() ?? null,
        cancelReason: m.cancelReason,
        invitation: invite
          ? {
              id: invite.id,
              channel: invite.channel,
              deliveryStatus: invite.deliveryStatus,
              deliveredAt: invite.deliveredAt?.toISOString() ?? null,
              rsvpStatus: invite.rsvpStatus,
              proxyAttendeeName: invite.proxyAttendeeName,
              proxyRelationship: invite.proxyRelationship,
              rsvpNote: invite.rsvpNote,
              rsvpRespondedAt: invite.rsvpRespondedAt?.toISOString() ?? null,
              student: invite.student,
            }
          : null,
        agendaItems: m.agendaItems.map((ag) => ({
          id: ag.id,
          sortOrder: ag.sortOrder,
          title: ag.title,
          description: ag.description,
          presenterName: ag.presenterName,
          durationMinutes: ag.durationMinutes,
          status: ag.status,
        })),
        minutes: publishedMinutes
          ? {
              id: publishedMinutes.id,
              presidingOfficerName: publishedMinutes.presidingOfficerName,
              minuteTakerName: publishedMinutes.minuteTakerName,
              attendeesSummary: publishedMinutes.attendeesSummary,
              openingRemarks: publishedMinutes.openingRemarks,
              agendaDiscussions: publishedMinutes.agendaDiscussions,
              keyObservations: publishedMinutes.keyObservations,
              parentContributions: publishedMinutes.parentContributions,
              decisionsSummary: publishedMinutes.decisionsSummary,
              resolutionsSummary: publishedMinutes.resolutionsSummary,
              closingRemarks: publishedMinutes.closingRemarks,
              nextMeetingDate: publishedMinutes.nextMeetingDate?.toISOString() ?? null,
              version: publishedMinutes.version,
              publishedAt: publishedMinutes.publishedAt?.toISOString() ?? null,
              attachments: publishedMinutes.attachments.map((att) => ({
                id: att.id,
                originalName: att.originalName,
                mimeType: att.mimeType,
                sizeBytes: att.sizeBytes,
                caption: att.caption,
                url: `/api/pta/attachments/${att.id}`,
              })),
            }
          : null,
        resolutions: m.resolutions.map((r) => ({
          id: r.id,
          referenceCode: r.referenceCode,
          title: r.title,
          description: r.description,
          decisionDate: r.decisionDate.toISOString(),
          targetCompletionDate: r.targetCompletionDate?.toISOString() ?? null,
          responsibleName:
            r.responsibleStaff?.name || r.responsibleDepartment?.name || r.responsibleName,
          status: r.status,
          attachments: r.attachments.map((att) => ({
            id: att.id,
            originalName: att.originalName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            caption: att.caption,
            url: `/api/pta/attachments/${att.id}`,
          })),
        })),
        followUpActions: m.followUpActions.map((act) => ({
          ...act,
          dueDate: act.dueDate.toISOString(),
          completedAt: act.completedAt?.toISOString() ?? null,
        })),
        attachments: m.attachments
          .filter((att) => att.scope !== 'MINUTES' || publishedMinutes !== null)
          .map((att) => ({
            id: att.id,
            scope: att.scope,
            originalName: att.originalName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
            caption: att.caption,
            url: `/api/pta/attachments/${att.id}`,
          })),
      };
    }),
    myFeedbacks: myFeedbacks.map((f) => ({
      id: f.id,
      meetingId: f.meetingId,
      meeting: f.meeting,
      student: f.student,
      feedbackType: f.feedbackType,
      subject: f.subject,
      message: f.message,
      adminReply: f.adminReply,
      repliedByName: f.repliedByName,
      repliedAt: f.repliedAt?.toISOString() ?? null,
      isApprovedPublic: f.isApprovedPublic,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
    })),
    publicQuestions: publicFeedbacks.map((q) => ({
      id: q.id,
      meetingId: q.meetingId,
      meeting: q.meeting,
      feedbackType: q.feedbackType,
      subject: q.subject,
      message: q.message,
      adminReply: q.adminReply,
      repliedByName: q.repliedByName,
      repliedAt: q.repliedAt?.toISOString() ?? null,
      authorLabel: q.guardianId === guardian.id ? 'You' : 'Parent Question',
      createdAt: q.createdAt.toISOString(),
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'RSVP';

    if (action === 'MARK_DELIVERED') {
      const now = new Date();
      const sentInvites = await prisma.ptaInvitation.findMany({
        where: {
          schoolId: session.schoolId,
          guardianId: session.userId,
          channel: 'IN_APP',
          deliveryStatus: 'SENT',
        },
        select: { id: true, directMessageId: true, rsvpStatus: true },
      });

      const dmIds = sentInvites
        .map((i) => i.directMessageId)
        .filter((x): x is string => Boolean(x));

      if (dmIds.length > 0) {
        await prisma.directMessage.updateMany({
          where: { id: { in: dmIds }, recipientId: session.userId },
          data: { read: true },
        });
      }

      for (const inv of sentInvites) {
        await prisma.ptaInvitation.update({
          where: { id: inv.id },
          data: {
            deliveryStatus: 'DELIVERED',
            deliveredAt: now,
            ...(inv.rsvpStatus === 'INVITED' ? { rsvpStatus: 'DELIVERED' } : {}),
          },
        });
      }

      return NextResponse.json({ ok: true, deliveredCount: sentInvites.length });
    }

    const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
    const rsvpStatusRaw =
      typeof body.rsvpStatus === 'string' ? body.rsvpStatus.trim().toUpperCase() : '';
    const proxyAttendeeName =
      typeof body.proxyAttendeeName === 'string' && body.proxyAttendeeName.trim()
        ? body.proxyAttendeeName.trim().slice(0, 120)
        : null;
    const proxyRelationship =
      typeof body.proxyRelationship === 'string' && body.proxyRelationship.trim()
        ? body.proxyRelationship.trim().slice(0, 80)
        : null;
    const rsvpNote =
      typeof body.rsvpNote === 'string' && body.rsvpNote.trim()
        ? body.rsvpNote.trim().slice(0, 500)
        : null;

    if (!meetingId || (rsvpStatusRaw !== 'ATTENDING' && rsvpStatusRaw !== 'NOT_ATTENDING')) {
      return NextResponse.json(
        { error: 'Please select a meeting and RSVP response.' },
        { status: 400 }
      );
    }

    const [school, meeting, wardLinks, existingInvite] = await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { ptaSettingsJson: true },
      }),
      prisma.ptaMeeting.findFirst({
        where: { id: meetingId, schoolId: session.schoolId },
      }),
      prisma.studentGuardian.findMany({
        where: {
          guardianId: session.userId,
          student: { schoolId: session.schoolId, status: 'ACTIVE' },
        },
        select: {
          student: {
            select: { id: true, classArmId: true, classArm: { select: { label: true } } },
          },
        },
      }),
      prisma.ptaInvitation.findUnique({
        where: {
          meetingId_guardianId: {
            meetingId,
            guardianId: session.userId,
          },
        },
      }),
    ]);

    if (!meeting || meeting.status === 'DRAFT') {
      return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
    }
    if (meeting.status === 'CANCELLED') {
      return NextResponse.json(
        { error: 'Cannot submit RSVP for a cancelled meeting.' },
        { status: 400 }
      );
    }

    const settings = parsePtaSettings(school?.ptaSettingsJson);
    if ((proxyAttendeeName || proxyRelationship) && !settings.allowProxyRepresentative) {
      return NextResponse.json(
        { error: 'Proxy representative nominations are disabled by school PTA policy.' },
        { status: 400 }
      );
    }

    const wardClassIds = new Set(wardLinks.map((l) => l.student.classArmId));
    const eligible =
      Boolean(existingInvite) ||
      (meeting.audienceType === 'ALL_PARENTS' && wardLinks.length > 0) ||
      (Boolean(meeting.targetClassArmId) && wardClassIds.has(meeting.targetClassArmId!));

    if (!eligible) {
      return NextResponse.json(
        { error: 'Forbidden: you are not eligible to RSVP for this PTA meeting.' },
        { status: 403 }
      );
    }

    const now = new Date();
    const firstWard = wardLinks[0]?.student;

    // Note: Intentionally NEVER touches PtaAttendance (manual check-in only!)
    const updated = existingInvite
      ? await prisma.ptaInvitation.update({
          where: { id: existingInvite.id },
          data: {
            rsvpStatus: rsvpStatusRaw,
            proxyAttendeeName,
            proxyRelationship,
            rsvpNote,
            rsvpRespondedAt: now,
            ...(existingInvite.channel === 'IN_APP' && existingInvite.deliveryStatus !== 'DELIVERED'
              ? { deliveryStatus: 'DELIVERED', deliveredAt: existingInvite.deliveredAt ?? now }
              : {}),
          },
        })
      : await prisma.ptaInvitation.create({
          data: {
            schoolId: session.schoolId,
            meetingId: meeting.id,
            guardianId: session.userId,
            studentId: firstWard?.id ?? null,
            classArmLabel: firstWard?.classArm?.label ?? null,
            channel: 'IN_APP',
            deliveryStatus: 'DELIVERED',
            deliveredAt: now,
            rsvpStatus: rsvpStatusRaw,
            proxyAttendeeName,
            proxyRelationship,
            rsvpNote,
            rsvpRespondedAt: now,
          },
        });

    if (existingInvite?.directMessageId) {
      await prisma.directMessage.updateMany({
        where: { id: existingInvite.directMessageId, recipientId: session.userId },
        data: { read: true },
      });
    }

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: 'PARENT',
      action: 'PTA_PARENT_RSVP',
      targetType: 'PtaInvitation',
      targetId: updated.id,
      summary: `Parent ${session.name} submitted PTA RSVP (${rsvpStatusRaw}) for ${meeting.meetingCode}`,
      metadata: {
        meetingId: meeting.id,
        rsvpStatus: rsvpStatusRaw,
        hasProxy: Boolean(proxyAttendeeName),
      },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({
      invitation: {
        ...updated,
        invitedAt: updated.invitedAt.toISOString(),
        deliveredAt: updated.deliveredAt?.toISOString() ?? null,
        rsvpRespondedAt: updated.rsvpRespondedAt?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('[PATCH /api/parent/pta]', err);
    return NextResponse.json({ error: 'Failed to submit PTA RSVP.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['PARENT'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const feedbackTypeRaw =
      typeof body.feedbackType === 'string'
        ? body.feedbackType.trim().toUpperCase()
        : 'PRE_MEETING_QUESTION';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const meetingId =
      typeof body.meetingId === 'string' && body.meetingId.trim() ? body.meetingId.trim() : null;
    const studentId =
      typeof body.studentId === 'string' && body.studentId.trim() ? body.studentId.trim() : null;

    if (!FEEDBACK_TYPES.has(feedbackTypeRaw)) {
      return NextResponse.json({ error: 'Please select a valid feedback type.' }, { status: 400 });
    }
    if (!subject || !message) {
      return NextResponse.json(
        { error: 'Subject and message are required.' },
        { status: 400 }
      );
    }

    const [school, wardLinks] = await Promise.all([
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { ptaSettingsJson: true },
      }),
      prisma.studentGuardian.findMany({
        where: {
          guardianId: session.userId,
          student: { schoolId: session.schoolId, status: 'ACTIVE' },
        },
        select: { studentId: true, student: { select: { classArmId: true } } },
      }),
    ]);

    const settings = parsePtaSettings(school?.ptaSettingsJson);
    if (feedbackTypeRaw === 'PRE_MEETING_QUESTION' && !settings.allowPreMeetingQuestions) {
      return NextResponse.json(
        { error: 'Pre-meeting questions are currently disabled by PTA settings.' },
        { status: 403 }
      );
    }
    if (feedbackTypeRaw !== 'PRE_MEETING_QUESTION' && !settings.allowPostMeetingFeedback) {
      return NextResponse.json(
        { error: 'PTA feedback submissions are currently disabled by PTA settings.' },
        { status: 403 }
      );
    }

    if (studentId && !wardLinks.some((w) => w.studentId === studentId)) {
      return NextResponse.json(
        { error: 'You do not have access to this child.' },
        { status: 403 }
      );
    }

    if (meetingId) {
      const [meeting, invite] = await Promise.all([
        prisma.ptaMeeting.findFirst({
          where: { id: meetingId, schoolId: session.schoolId, status: { not: 'DRAFT' } },
          select: { id: true, audienceType: true, targetClassArmId: true },
        }),
        prisma.ptaInvitation.findUnique({
          where: { meetingId_guardianId: { meetingId, guardianId: session.userId } },
          select: { id: true },
        }),
      ]);

      if (!meeting) {
        return NextResponse.json({ error: 'PTA meeting not found.' }, { status: 404 });
      }

      const wardClassIds = new Set(wardLinks.map((l) => l.student.classArmId));
      const allowedMeeting =
        Boolean(invite) ||
        (meeting.audienceType === 'ALL_PARENTS' && wardLinks.length > 0) ||
        (Boolean(meeting.targetClassArmId) && wardClassIds.has(meeting.targetClassArmId!));

      if (!allowedMeeting) {
        return NextResponse.json(
          { error: 'Forbidden: you do not have access to this PTA meeting.' },
          { status: 403 }
        );
      }
    }

    const created = await prisma.ptaParentFeedback.create({
      data: {
        schoolId: session.schoolId,
        meetingId,
        guardianId: session.userId,
        studentId: studentId ?? wardLinks[0]?.studentId ?? null,
        feedbackType: feedbackTypeRaw,
        subject: subject.slice(0, 200),
        message: message.slice(0, 4000),
        isApprovedPublic: false,
        status: 'OPEN',
      },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
      },
    });

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: 'PARENT',
      action: 'PTA_PARENT_FEEDBACK_SUBMITTED',
      targetType: 'PtaParentFeedback',
      targetId: created.id,
      summary: `Parent ${session.name} submitted PTA ${feedbackTypeRaw}: ${created.subject}`,
      metadata: { meetingId, feedbackType: feedbackTypeRaw },
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json(
      {
        feedback: {
          ...created,
          repliedAt: null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/parent/pta]', err);
    return NextResponse.json({ error: 'Failed to submit PTA feedback.' }, { status: 500 });
  }
}
