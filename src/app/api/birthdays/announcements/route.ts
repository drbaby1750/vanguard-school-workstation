import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getRequestIp, recordAuditLog } from '@/lib/audit';
import {
  computeBirthdayOccurrence,
  extractSafeDobParts,
  getBirthdayPermissionFlags,
  getZonedDateParts,
  parseBirthdaySettings,
} from '@/lib/birthdays';

export async function GET() {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.hasAny) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const announcements = await prisma.birthdayAnnouncement.findMany({
    where: { schoolId: session.schoolId },
    orderBy: { createdAt: 'desc' },
    take: 80,
    include: {
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json({ announcements });
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canScheduleMessages && !perms.canApproveMessages && !perms.canSendMessages) {
    return NextResponse.json(
      { error: 'Forbidden: Birthday announcement permission required.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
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

    const announcementType = ['TODAY', 'WEEKLY', 'STAFF', 'STUDENT'].includes(
      String(body.announcementType || '').toUpperCase()
    )
      ? String(body.announcementType).toUpperCase()
      : 'TODAY';
    const audienceScope = ['ALL', 'STAFF_ONLY', 'CLASS_ARM'].includes(
      String(body.audienceScope || '').toUpperCase()
    )
      ? String(body.audienceScope).toUpperCase()
      : announcementType === 'STAFF'
        ? 'STAFF_ONLY'
        : 'ALL';
    const classArmId =
      audienceScope === 'CLASS_ARM' && typeof body.classArmId === 'string' && body.classArmId.trim()
        ? body.classArmId.trim()
        : null;

    let title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : '';
    let contentBody = typeof body.body === 'string' ? body.body.trim().slice(0, 2000) : '';

    if (body.action === 'GENERATE_ROUNDUP') {
      const [students, staff] = await Promise.all([
        announcementType === 'STAFF' || audienceScope === 'STAFF_ONLY'
          ? Promise.resolve([])
          : prisma.student.findMany({
              where: {
                schoolId: session.schoolId,
                status: 'ACTIVE',
                allowBirthdayNotice: true,
                ...(classArmId ? { classArmId } : {}),
              },
              select: {
                firstName: true,
                lastName: true,
                dateOfBirth: true,
                classArm: { select: { label: true } },
                guardians: {
                  select: {
                    guardian: { select: { active: true, birthdayAnnouncementOptIn: true } },
                  },
                },
              },
            }),
        announcementType === 'STUDENT'
          ? Promise.resolve([])
          : prisma.staff.findMany({
              where: { schoolId: session.schoolId, active: true },
              select: {
                name: true,
                role: true,
                jobTitle: true,
                dateOfBirth: true,
                department: { select: { name: true } },
              },
            }),
      ]);

      const matchesWindow = (daysUntil: number) =>
        announcementType === 'WEEKLY' ? daysUntil >= 0 && daysUntil <= 7 : daysUntil === 0;

      const studentCelebrants: string[] = [];
      for (const s of students) {
        const guardians = s.guardians.map((g) => g.guardian).filter((g) => g.active);
        if (guardians.length > 0 && !guardians.some((g) => g.birthdayAnnouncementOptIn)) {
          continue;
        }
        const dob = extractSafeDobParts(s.dateOfBirth, todayParts.year);
        if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) continue;
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        if (!matchesWindow(occ.daysUntil)) continue;
        const label =
          settings.studentPrivacyMode === 'FIRST_NAME_ONLY'
            ? `${s.firstName} (${s.classArm.label})`
            : `${s.firstName} ${s.lastName} (${s.classArm.label}, ${occ.observedLabel})`;
        studentCelebrants.push(label);
      }

      const staffCelebrants: string[] = [];
      for (const st of staff) {
        const dob = extractSafeDobParts(st.dateOfBirth, todayParts.year);
        if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) continue;
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        if (!matchesWindow(occ.daysUntil)) continue;
        staffCelebrants.push(
          `${st.name} (${st.jobTitle || st.role}${
            st.department ? `, ${st.department.name}` : ''
          } — ${occ.observedLabel})`
        );
      }

      if (studentCelebrants.length === 0 && staffCelebrants.length === 0) {
        return NextResponse.json(
          { error: 'No eligible celebrants matched this announcement window (or families opted out).' },
          { status: 400 }
        );
      }

      title =
        announcementType === 'WEEKLY'
          ? `Weekly Birthday Roll of Honour — ${school.name}`
          : announcementType === 'STAFF'
            ? `Staff Birthday Celebration — ${school.name}`
            : announcementType === 'STUDENT'
              ? `Student Birthday Celebration — ${school.name}`
              : `Today's Birthday Celebrations — ${school.name}`;

      const parts: string[] = [];
      if (staffCelebrants.length > 0) {
        parts.push(`Faculty & Staff Celebrants: ${staffCelebrants.join('; ')}.`);
      }
      if (studentCelebrants.length > 0) {
        parts.push(`Student Celebrants: ${studentCelebrants.join('; ')}.`);
      }
      parts.push(`Warm birthday wishes from the entire ${school.name} community!`);
      contentBody = parts.join('\n\n');
    }

    if (!title || !contentBody) {
      return NextResponse.json(
        { error: 'Announcement title and body are required.' },
        { status: 400 }
      );
    }

    const showOnAdminDashboard =
      typeof body.showOnAdminDashboard === 'boolean'
        ? body.showOnAdminDashboard
        : settings.announcementVisibility.adminDashboard;
    const showOnStaffDashboard =
      typeof body.showOnStaffDashboard === 'boolean'
        ? body.showOnStaffDashboard
        : settings.announcementVisibility.staffDashboard;
    const showOnParentDashboard =
      audienceScope !== 'STAFF_ONLY' &&
      (typeof body.showOnParentDashboard === 'boolean'
        ? body.showOnParentDashboard
        : settings.announcementVisibility.parentDashboard);
    const showOnNoticeboard =
      audienceScope !== 'STAFF_ONLY' &&
      (typeof body.showOnNoticeboard === 'boolean'
        ? body.showOnNoticeboard
        : settings.announcementVisibility.noticeboard);

    const publishNow = body.publishNow === true;
    if (publishNow && (!perms.canApproveMessages || !perms.canSendMessages)) {
      return NextResponse.json(
        { error: 'You do not have permission to approve and publish birthday notices immediately.' },
        { status: 403 }
      );
    }

    const created = await prisma.$transaction(
      async (tx) => {
        const noticeboardRow =
          publishNow && showOnNoticeboard
            ? await tx.announcement.create({
                data: {
                  schoolId: session.schoolId,
                  title,
                  body: contentBody,
                  classArmId,
                  authorName: session.name,
                },
              })
            : null;

        return tx.birthdayAnnouncement.create({
          data: {
            schoolId: session.schoolId,
            announcementType,
            audienceScope,
            classArmId,
            title,
            body: contentBody,
            celebrationDateKey: todayParts.dateKey,
            showOnAdminDashboard,
            showOnStaffDashboard,
            showOnParentDashboard,
            showOnNoticeboard,
            status: publishNow ? 'PUBLISHED' : 'DRAFT',
            linkedAnnouncementId: noticeboardRow?.id ?? null,
            createdById: session.userId,
            approvedById: publishNow ? session.userId : null,
            approvedAt: publishNow ? new Date() : null,
            publishedAt: publishNow ? new Date() : null,
          },
        });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    await recordAuditLog({
      schoolId: session.schoolId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: publishNow ? 'BIRTHDAY_ANNOUNCEMENT_PUBLISHED' : 'BIRTHDAY_ANNOUNCEMENT_DRAFTED',
      targetType: 'BirthdayAnnouncement',
      targetId: created.id,
      summary: `${publishNow ? 'Published' : 'Drafted'} birthday announcement "${created.title}"`,
      ipAddress: getRequestIp(request),
    });

    return NextResponse.json({ announcement: created }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/birthdays/announcements]', err);
    return NextResponse.json(
      { error: 'Failed to create birthday announcement.' },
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
      return NextResponse.json({ error: 'Announcement id and action required.' }, { status: 400 });
    }

    const existing = await prisma.birthdayAnnouncement.findFirst({
      where: { id, schoolId: session.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Birthday announcement not found.' }, { status: 404 });
    }

    if (action === 'APPROVE') {
      if (!perms.canApproveMessages) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const updated = await prisma.birthdayAnnouncement.update({
        where: { id: existing.id },
        data: { status: 'APPROVED', approvedById: session.userId, approvedAt: new Date() },
      });
      return NextResponse.json({ announcement: updated });
    }

    if (action === 'PUBLISH') {
      if (!perms.canSendMessages || (!perms.canApproveMessages && existing.status === 'DRAFT')) {
        return NextResponse.json(
          { error: 'You do not have permission to approve and publish birthday notices.' },
          { status: 403 }
        );
      }
      const updated = await prisma.$transaction(
        async (tx) => {
          let linkedAnnouncementId = existing.linkedAnnouncementId;
          if (existing.showOnNoticeboard && !linkedAnnouncementId && existing.audienceScope !== 'STAFF_ONLY') {
            const notice = await tx.announcement.create({
              data: {
                schoolId: session.schoolId,
                title: existing.title,
                body: existing.body,
                classArmId: existing.classArmId,
                authorName: session.name,
              },
            });
            linkedAnnouncementId = notice.id;
          }
          return tx.birthdayAnnouncement.update({
            where: { id: existing.id },
            data: {
              status: 'PUBLISHED',
              linkedAnnouncementId,
              approvedById: existing.approvedById ?? session.userId,
              approvedAt: existing.approvedAt ?? new Date(),
              publishedAt: new Date(),
            },
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      await recordAuditLog({
        schoolId: session.schoolId,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'BIRTHDAY_ANNOUNCEMENT_PUBLISHED',
        targetType: 'BirthdayAnnouncement',
        targetId: updated.id,
        summary: `Published birthday announcement "${updated.title}"`,
        ipAddress: getRequestIp(request),
      });

      return NextResponse.json({ announcement: updated });
    }

    if (action === 'ARCHIVE') {
      if (!perms.canApproveMessages && !perms.canManageSettings) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const updated = await prisma.birthdayAnnouncement.update({
        where: { id: existing.id },
        data: { status: 'ARCHIVED' },
      });
      return NextResponse.json({ announcement: updated });
    }

    return NextResponse.json({ error: 'Unsupported announcement action.' }, { status: 400 });
  } catch (err) {
    console.error('[PATCH /api/birthdays/announcements]', err);
    return NextResponse.json({ error: 'Failed to update announcement.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.canApproveMessages && !perms.canManageSettings) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() || '';
  if (!id) {
    return NextResponse.json({ error: 'Announcement id required.' }, { status: 400 });
  }

  const existing = await prisma.birthdayAnnouncement.findFirst({
    where: { id, schoolId: session.schoolId },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  await prisma.birthdayAnnouncement.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
