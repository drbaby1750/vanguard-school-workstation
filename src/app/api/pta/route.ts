import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import {
  getPtaChannelCapabilities,
  getPtaPermissionFlags,
  isPtaActionOverdue,
  parsePtaSettings,
} from '@/lib/pta';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN', 'TEACHER'], {
    moduleKey: 'PTA',
  });
  if (error) return error;

  const isTeacher = session.role === 'TEACHER' && !session.isSuperAdmin;
  const perms = getPtaPermissionFlags(session);
  if (!isTeacher && !perms.hasAny) {
    return NextResponse.json(
      { error: 'Forbidden: PTA permission is required.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get('sessionId')?.trim() || undefined;
  const termId = searchParams.get('termId')?.trim() || undefined;
  const status = searchParams.get('status')?.trim().toUpperCase() || undefined;
  const category = searchParams.get('category')?.trim().toUpperCase() || undefined;
  const dateFilter = searchParams.get('date')?.trim() || undefined;
  const search = searchParams.get('search')?.trim() || '';

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      logoStorageKey: true,
      ptaSettingsJson: true,
    },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  }

  const settings = parsePtaSettings(school.ptaSettingsJson);
  const now = new Date();

  const dateRangeFilter: { gte?: Date; lte?: Date } = {};
  if (dateFilter) {
    const start = new Date(`${dateFilter}T00:00:00.000Z`);
    const end = new Date(`${dateFilter}T23:59:59.999Z`);
    if (!Number.isNaN(start.getTime())) {
      dateRangeFilter.gte = start;
      dateRangeFilter.lte = end;
    }
  }

  const meetingWhere: Record<string, unknown> = {
    schoolId: school.id,
    ...(isTeacher ? { status: { not: 'DRAFT' } } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(termId ? { termId } : {}),
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(category && category !== 'ALL' ? { category } : {}),
    ...(Object.keys(dateRangeFilter).length > 0 ? { scheduledDate: dateRangeFilter } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { meetingCode: { contains: search, mode: 'insensitive' } },
            { venue: { contains: search, mode: 'insensitive' } },
            { organizerName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const canSeeMeetings =
    isTeacher ||
    perms.canViewMeetings ||
    perms.canCreateMeetings ||
    perms.canEditMeetings ||
    perms.canPublishInvitations ||
    perms.canManageRsvps ||
    perms.canRecordAttendance ||
    perms.canCreateMinutes ||
    perms.canApproveMinutes ||
    perms.canPublishMinutes ||
    perms.canViewReports;

  const canSeeInvites =
    !isTeacher &&
    (perms.canViewMeetings ||
      perms.canPublishInvitations ||
      perms.canManageRsvps ||
      perms.canRecordAttendance ||
      perms.canViewReports);

  const canSeeAttendance =
    !isTeacher &&
    (perms.canRecordAttendance || perms.canViewMeetings || perms.canViewReports);

  const canSeeFeedback =
    !isTeacher &&
    (perms.canViewReports || perms.canManageRsvps || perms.canEditMeetings);

  const [
    meetingsRaw,
    allSchoolMeetingsStats,
    invitationsRaw,
    attendancesRaw,
    resolutionsRaw,
    actionsRaw,
    feedbacksRaw,
    sessions,
    terms,
    classArms,
    departments,
    staffList,
    guardiansList,
  ] = await Promise.all([
    canSeeMeetings
      ? prisma.ptaMeeting.findMany({
          where: meetingWhere,
          include: {
            session: { select: { id: true, label: true } },
            term: { select: { id: true, label: true } },
            targetClassArm: { select: { id: true, label: true } },
            organizer: { select: { id: true, name: true, role: true, jobTitle: true } },
            agendaItems: { orderBy: { sortOrder: 'asc' } },
            revisions: { orderBy: { createdAt: 'desc' }, take: 20 },
            minutes: isTeacher
              ? {
                  where: { status: 'PUBLISHED' },
                  include: {
                    revisions: { orderBy: { version: 'desc' }, take: 10 },
                    attachments: true,
                  },
                }
              : {
                  include: {
                    revisions: { orderBy: { version: 'desc' }, take: 20 },
                    attachments: true,
                  },
                },
            attachments: { orderBy: { createdAt: 'desc' } },
            _count: {
              select: {
                invitations: true,
                attendances: true,
                resolutions: true,
                followUpActions: true,
                feedbacks: true,
              },
            },
          },
          orderBy: [{ scheduledDate: 'desc' }],
          take: 150,
        })
      : Promise.resolve([]),
    prisma.ptaMeeting.findMany({
      where: {
        schoolId: school.id,
        ...(sessionId ? { sessionId } : {}),
        ...(termId ? { termId } : {}),
      },
      select: {
        id: true,
        status: true,
        category: true,
        scheduledDate: true,
        session: { select: { id: true, label: true } },
        term: { select: { id: true, label: true } },
        minutes: { select: { id: true, status: true } },
      },
    }),
    canSeeInvites
      ? prisma.ptaInvitation.findMany({
          where: {
            schoolId: school.id,
            ...(sessionId || termId
              ? {
                  meeting: {
                    ...(sessionId ? { sessionId } : {}),
                    ...(termId ? { termId } : {}),
                  },
                }
              : {}),
          },
          include: {
            meeting: { select: { id: true, title: true, meetingCode: true, scheduledDate: true } },
            guardian: { select: { id: true, name: true, active: true } },
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                classArm: { select: { id: true, label: true } },
              },
            },
          },
          orderBy: { invitedAt: 'desc' },
          take: 500,
        })
      : Promise.resolve([]),
    canSeeAttendance
      ? prisma.ptaAttendance.findMany({
          where: {
            schoolId: school.id,
            ...(sessionId || termId
              ? {
                  meeting: {
                    ...(sessionId ? { sessionId } : {}),
                    ...(termId ? { termId } : {}),
                  },
                }
              : {}),
          },
          include: {
            meeting: { select: { id: true, title: true, meetingCode: true, scheduledDate: true } },
            guardian: { select: { id: true, name: true } },
            staff: { select: { id: true, name: true, role: true } },
            student: { select: { id: true, firstName: true, lastName: true, regNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 500,
        })
      : Promise.resolve([]),
    prisma.ptaResolution.findMany({
      where: {
        schoolId: school.id,
        ...(isTeacher ? { visibleToParents: true } : {}),
      },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true, scheduledDate: true } },
        responsibleStaff: { select: { id: true, name: true } },
        responsibleDepartment: { select: { id: true, name: true } },
        attachments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
    prisma.ptaFollowUpAction.findMany({
      where: {
        schoolId: school.id,
        ...(isTeacher ? { assignedStaffId: session.userId } : {}),
      },
      include: {
        meeting: { select: { id: true, title: true, meetingCode: true } },
        resolution: { select: { id: true, referenceCode: true, title: true } },
        assignedStaff: { select: { id: true, name: true } },
        assignedDepartment: { select: { id: true, name: true } },
        completedBy: { select: { id: true, name: true } },
        attachments: true,
      },
      orderBy: [{ dueDate: 'asc' }],
      take: 300,
    }),
    canSeeFeedback
      ? prisma.ptaParentFeedback.findMany({
          where: { schoolId: school.id },
          include: {
            meeting: { select: { id: true, title: true, meetingCode: true } },
            guardian: { select: { id: true, name: true } },
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                regNumber: true,
                classArm: { select: { label: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 250,
        })
      : Promise.resolve([]),
    prisma.academicSession.findMany({
      where: { schoolId: school.id },
      select: { id: true, label: true },
      orderBy: { label: 'desc' },
    }),
    prisma.term.findMany({
      where: { session: { schoolId: school.id } },
      select: { id: true, label: true, sessionId: true, startDate: true, endDate: true },
      orderBy: { startDate: 'desc' },
    }),
    prisma.classArm.findMany({
      where: { schoolId: school.id },
      select: { id: true, label: true },
      orderBy: { label: 'asc' },
    }),
    prisma.department.findMany({
      where: { schoolId: school.id },
      select: { id: true, name: true, category: true },
      orderBy: { name: 'asc' },
    }),
    prisma.staff.findMany({
      where: { schoolId: school.id, active: true },
      select: { id: true, name: true, role: true, jobTitle: true, departmentId: true },
      orderBy: { name: 'asc' },
    }),
    !isTeacher
      ? prisma.guardian.findMany({
          where: {
            active: true,
            students: { some: { student: { schoolId: school.id, status: 'ACTIVE' } } },
          },
          select: {
            id: true,
            name: true,
            students: {
              where: { student: { schoolId: school.id, status: 'ACTIVE' } },
              select: {
                student: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    regNumber: true,
                    classArm: { select: { id: true, label: true } },
                  },
                },
              },
            },
          },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const enrichedActions = actionsRaw.map((a) => {
    const overdue = isPtaActionOverdue(a, now);
    return {
      ...a,
      isOverdue: overdue,
      effectiveStatus: overdue ? 'OVERDUE' : a.status,
      dueDate: a.dueDate.toISOString(),
      completedAt: a.completedAt?.toISOString() ?? null,
      lastNotifiedAt: a.lastNotifiedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
      attachments: a.attachments.map((att) => ({
        ...att,
        url: `/api/pta/attachments/${att.id}`,
        createdAt: att.createdAt.toISOString(),
      })),
    };
  });

  // Compute genuine statistics strictly from database records
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);

  const upcomingMeetingsCount = allSchoolMeetingsStats.filter(
    (m) =>
      m.scheduledDate >= startToday &&
      m.status !== 'CANCELLED' &&
      m.status !== 'COMPLETED'
  ).length;
  const completedMeetingsCount = allSchoolMeetingsStats.filter(
    (m) => m.status === 'COMPLETED'
  ).length;
  const awaitingMinutesCount = allSchoolMeetingsStats.filter(
    (m) =>
      m.status === 'COMPLETED' &&
      (!m.minutes || (m.minutes.status !== 'APPROVED' && m.minutes.status !== 'PUBLISHED'))
  ).length;

  const parentAttendanceRows = attendancesRaw.filter(
    (a) =>
      a.attendeeCategory === 'PARENT' ||
      a.attendeeCategory === 'GUARDIAN' ||
      a.attendeeCategory === 'REPRESENTATIVE'
  );
  const presentParentCount = parentAttendanceRows.filter(
    (a) => a.status === 'PRESENT' || a.status === 'LATE'
  ).length;

  const outstandingResolutionsCount = resolutionsRaw.filter(
    (r) => r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && r.status !== 'REJECTED'
  ).length;
  const pendingActionsCount = enrichedActions.filter(
    (a) => a.status === 'PENDING' || a.status === 'IN_PROGRESS'
  ).length;
  const overdueActionsCount = enrichedActions.filter((a) => a.isOverdue).length;

  // Compute real reporting breakdowns
  const meetingsByTermMap = new Map<string, { label: string; total: number; completed: number }>();
  for (const m of allSchoolMeetingsStats) {
    const key = m.term ? `${m.session?.label ?? ''} • ${m.term.label}` : 'Unassigned Term';
    const cur = meetingsByTermMap.get(key) ?? { label: key, total: 0, completed: 0 };
    cur.total += 1;
    if (m.status === 'COMPLETED') cur.completed += 1;
    meetingsByTermMap.set(key, cur);
  }

  const attendanceByClassMap = new Map<string, { classArmLabel: string; present: number; late: number; absent: number }>();
  for (const a of parentAttendanceRows) {
    const lbl = a.classArmLabel || 'Unassigned';
    const cur = attendanceByClassMap.get(lbl) ?? { classArmLabel: lbl, present: 0, late: 0, absent: 0 };
    if (a.status === 'PRESENT') cur.present += 1;
    else if (a.status === 'LATE') cur.late += 1;
    else if (a.status === 'ABSENT') cur.absent += 1;
    attendanceByClassMap.set(lbl, cur);
  }

  return NextResponse.json({
    school: {
      id: school.id,
      name: school.name,
      code: school.code,
      hasLogo: Boolean(school.logoStorageKey),
    },
    isTeacherScoped: isTeacher,
    permissions: perms,
    settings,
    channelCapabilities: getPtaChannelCapabilities(),
    stats: {
      totalScheduled: allSchoolMeetingsStats.filter((m) => m.status !== 'CANCELLED').length,
      upcomingMeetings: upcomingMeetingsCount,
      completedMeetings: completedMeetingsCount,
      awaitingMinutes: awaitingMinutesCount,
      totalInvited: invitationsRaw.length,
      attendingRsvps: invitationsRaw.filter((i) => i.rsvpStatus === 'ATTENDING').length,
      checkedInParents: presentParentCount,
      parentAttendanceRatePct:
        invitationsRaw.length > 0
          ? Math.round((presentParentCount / invitationsRaw.length) * 100)
          : null,
      outstandingResolutions: outstandingResolutionsCount,
      pendingActions: pendingActionsCount,
      overdueActions: overdueActionsCount,
      completedActions: enrichedActions.filter((a) => a.status === 'COMPLETED').length,
    },
    meetings: meetingsRaw.map((m) => ({
      ...m,
      scheduledDate: m.scheduledDate.toISOString(),
      publishedAt: m.publishedAt?.toISOString() ?? null,
      rescheduledFrom: m.rescheduledFrom?.toISOString() ?? null,
      cancelledAt: m.cancelledAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      attachments: m.attachments.map((att) => ({
        ...att,
        url: `/api/pta/attachments/${att.id}`,
        createdAt: att.createdAt.toISOString(),
      })),
      minutes: m.minutes
        ? {
            ...m.minutes,
            nextMeetingDate: m.minutes.nextMeetingDate?.toISOString() ?? null,
            submittedAt: m.minutes.submittedAt?.toISOString() ?? null,
            approvedAt: m.minutes.approvedAt?.toISOString() ?? null,
            publishedAt: m.minutes.publishedAt?.toISOString() ?? null,
            createdAt: m.minutes.createdAt.toISOString(),
            updatedAt: m.minutes.updatedAt.toISOString(),
            attachments: m.minutes.attachments.map((att) => ({
              ...att,
              url: `/api/pta/attachments/${att.id}`,
              createdAt: att.createdAt.toISOString(),
            })),
            revisions: m.minutes.revisions.map((rev) => ({
              ...rev,
              createdAt: rev.createdAt.toISOString(),
            })),
          }
        : null,
      revisions: m.revisions.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    })),
    invitations: invitationsRaw.map((inv) => ({
      ...inv,
      invitedAt: inv.invitedAt.toISOString(),
      deliveredAt: inv.deliveredAt?.toISOString() ?? null,
      rsvpRespondedAt: inv.rsvpRespondedAt?.toISOString() ?? null,
      createdAt: inv.createdAt.toISOString(),
    })),
    attendances: attendancesRaw.map((att) => ({
      ...att,
      checkInTime: att.checkInTime?.toISOString() ?? null,
      checkOutTime: att.checkOutTime?.toISOString() ?? null,
      createdAt: att.createdAt.toISOString(),
      updatedAt: att.updatedAt.toISOString(),
    })),
    resolutions: resolutionsRaw.map((r) => ({
      ...r,
      decisionDate: r.decisionDate.toISOString(),
      targetCompletionDate: r.targetCompletionDate?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      attachments: r.attachments.map((att) => ({
        ...att,
        url: `/api/pta/attachments/${att.id}`,
        createdAt: att.createdAt.toISOString(),
      })),
    })),
    actions: enrichedActions,
    feedbacks: feedbacksRaw.map((f) => ({
      ...f,
      repliedAt: f.repliedAt?.toISOString() ?? null,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
    })),
    reports: {
      meetingsByTerm: Array.from(meetingsByTermMap.values()),
      attendanceByClass: Array.from(attendanceByClassMap.values()),
      rsvpBreakdown: {
        INVITED: invitationsRaw.filter((i) => i.rsvpStatus === 'INVITED').length,
        DELIVERED: invitationsRaw.filter((i) => i.rsvpStatus === 'DELIVERED').length,
        ATTENDING: invitationsRaw.filter((i) => i.rsvpStatus === 'ATTENDING').length,
        NOT_ATTENDING: invitationsRaw.filter((i) => i.rsvpStatus === 'NOT_ATTENDING').length,
        NO_RESPONSE: invitationsRaw.filter((i) => i.rsvpStatus === 'NO_RESPONSE').length,
        CANCELLED: invitationsRaw.filter((i) => i.rsvpStatus === 'CANCELLED').length,
      },
    },
    referenceData: {
      sessions,
      terms: terms.map((t) => ({
        ...t,
        startDate: t.startDate.toISOString(),
        endDate: t.endDate.toISOString(),
      })),
      classArms,
      departments,
      staff: staffList,
      guardians: guardiansList,
    },
  });
}
