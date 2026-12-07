import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import {
  getConfiguredOfficialSchoolName,
  resolveStampVisualForCategory,
} from '@/lib/authority-stamps';
import {
  computeBirthdayOccurrence,
  ensureDefaultBirthdayTemplates,
  extractSafeDobParts,
  getBirthdayChannelStatuses,
  getBirthdayPermissionFlags,
  getZonedDateParts,
  parseBirthdaySettings,
} from '@/lib/birthdays';

function safeParseJson(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    moduleKey: 'BIRTHDAYS',
  });
  if (error) return error;

  const perms = getBirthdayPermissionFlags(session);
  if (!perms.hasAny) {
    return NextResponse.json(
      { error: 'Forbidden: Birthday module permission is required.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const personTypeFilter = searchParams.get('personType')?.trim().toUpperCase() || 'ALL';
  const staffCategoryFilter = searchParams.get('staffCategory')?.trim().toUpperCase() || 'ALL';
  const monthRaw = searchParams.get('month')?.trim() || '';
  const monthFilter = monthRaw && Number(monthRaw) >= 1 && Number(monthRaw) <= 12 ? Number(monthRaw) : null;
  const dateFilter = searchParams.get('date')?.trim() || '';
  const classArmIdFilter = searchParams.get('classArmId')?.trim() || '';
  const departmentIdFilter = searchParams.get('departmentId')?.trim() || '';
  const sessionIdFilter = searchParams.get('sessionId')?.trim() || '';
  const dobFilter = searchParams.get('dobFilter')?.trim().toUpperCase() || 'ALL';
  const search = searchParams.get('search')?.trim().toLowerCase() || '';
  const includeHistorical = searchParams.get('includeHistorical') === '1';

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      logoStorageKey: true,
      birthdaySettingsJson: true,
    },
  });

  if (!school) {
    return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  }

  await ensureDefaultBirthdayTemplates(prisma, school.id);

  const settings = parseBirthdaySettings(school.birthdaySettingsJson);
  const todayParts = getZonedDateParts(settings.timezone);

  const canSeePeople =
    perms.canView ||
    perms.canGenerateCards ||
    perms.canScheduleMessages ||
    perms.canApproveMessages ||
    perms.canSendMessages;

  const canSeeHistory =
    perms.canViewHistory ||
    perms.canApproveMessages ||
    perms.canScheduleMessages ||
    perms.canSendMessages ||
    perms.canManageSettings;

  const showInactiveStudents = settings.includeInactiveStudents || includeHistorical;
  const showFormerStaff = settings.includeFormerStaff || includeHistorical;

  const [
    studentsRaw,
    staffRaw,
    classArms,
    departments,
    sessions,
    templates,
    cardTemplates,
    cards,
    notifications,
    announcements,
    jobRuns,
  ] = await Promise.all([
    canSeePeople && personTypeFilter !== 'STAFF'
      ? prisma.student.findMany({
          where: {
            schoolId: school.id,
            ...(showInactiveStudents ? {} : { status: 'ACTIVE' }),
            ...(classArmIdFilter ? { classArmId: classArmIdFilter } : {}),
            ...(departmentIdFilter ? { classArm: { departmentId: departmentIdFilter } } : {}),
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            status: true,
            isBoarder: true,
            allowBirthdayNotice: true,
            dateOfBirth: true,
            classArmId: true,
            classArm: { select: { id: true, label: true, departmentId: true } },
            idCards: {
              where: { photoStorageKey: { not: null } },
              orderBy: { issuedAt: 'desc' },
              take: 1,
              select: { id: true },
            },
            guardians: {
              select: {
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
          orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        })
      : Promise.resolve([]),
    canSeePeople && personTypeFilter !== 'STUDENT' && !classArmIdFilter
      ? prisma.staff.findMany({
          where: {
            schoolId: school.id,
            ...(showFormerStaff ? {} : { active: true }),
            ...(departmentIdFilter ? { departmentId: departmentIdFilter } : {}),
          },
          select: {
            id: true,
            name: true,
            role: true,
            staffType: true,
            staffCode: true,
            jobTitle: true,
            active: true,
            dateOfBirth: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
            idCards: {
              where: { photoStorageKey: { not: null } },
              orderBy: { issuedAt: 'desc' },
              take: 1,
              select: { id: true },
            },
          },
          orderBy: [{ name: 'asc' }],
        })
      : Promise.resolve([]),
    prisma.classArm.findMany({
      where: { schoolId: school.id },
      select: { id: true, label: true, departmentId: true },
      orderBy: { label: 'asc' },
    }),
    prisma.department.findMany({
      where: { schoolId: school.id },
      select: { id: true, name: true, category: true },
      orderBy: { name: 'asc' },
    }),
    prisma.academicSession.findMany({
      where: { schoolId: school.id },
      select: { id: true, label: true },
      orderBy: { label: 'desc' },
    }),
    perms.canView || perms.canManageTemplates || perms.canScheduleMessages
      ? prisma.birthdayMessageTemplate.findMany({
          where: { schoolId: school.id },
          orderBy: [{ category: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
        })
      : Promise.resolve([]),
    perms.canView || perms.canGenerateCards
      ? prisma.birthdayCardTemplate.findMany({
          where: { schoolId: school.id },
          orderBy: [{ audience: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
        })
      : Promise.resolve([]),
    perms.canView || perms.canGenerateCards
      ? prisma.birthdayCard.findMany({
          where: { schoolId: school.id },
          orderBy: { createdAt: 'desc' },
          take: 120,
          select: {
            id: true,
            personType: true,
            studentId: true,
            staffId: true,
            celebrationYear: true,
            cardTemplateId: true,
            templateName: true,
            recipientDisplayName: true,
            headline: true,
            messageText: true,
            signatoryName: true,
            signatoryTitle: true,
            designJson: true,
            photoStorageKey: true,
            cardAssetStorageKey: true,
            authorityStampSnapshotJson: true,
            status: true,
            createdAt: true,
            createdBy: { select: { id: true, name: true } },
            student: { select: { classArm: { select: { label: true } } } },
            staff: { select: { jobTitle: true, department: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    canSeeHistory
      ? prisma.birthdayNotification.findMany({
          where: { schoolId: school.id },
          orderBy: { createdAt: 'desc' },
          take: 250,
          select: {
            id: true,
            personType: true,
            studentId: true,
            staffId: true,
            guardianId: true,
            celebrationYear: true,
            reminderType: true,
            offsetDays: true,
            recipientCategory: true,
            recipientLabel: true,
            recipientContactMask: true,
            templateId: true,
            templateName: true,
            cardId: true,
            channel: true,
            subject: true,
            messageBody: true,
            approvalStatus: true,
            deliveryStatus: true,
            scheduledFor: true,
            sentAt: true,
            failureReason: true,
            retryCount: true,
            approvedAt: true,
            createdAt: true,
            approvedBy: { select: { id: true, name: true } },
            createdBy: { select: { id: true, name: true } },
          },
        })
      : Promise.resolve([]),
    prisma.birthdayAnnouncement.findMany({
      where: { schoolId: school.id },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: {
        id: true,
        announcementType: true,
        audienceScope: true,
        classArmId: true,
        title: true,
        body: true,
        celebrationDateKey: true,
        showOnAdminDashboard: true,
        showOnStaffDashboard: true,
        showOnParentDashboard: true,
        showOnNoticeboard: true,
        status: true,
        linkedAnnouncementId: true,
        publishedAt: true,
        createdAt: true,
        approvedBy: { select: { id: true, name: true } },
      },
    }),
    canSeeHistory || perms.canManageSettings
      ? prisma.birthdayJobRun.findMany({
          where: { schoolId: school.id },
          orderBy: { startedAt: 'desc' },
          take: 30,
          select: {
            id: true,
            runDateKey: true,
            triggerSource: true,
            status: true,
            studentsDetected: true,
            staffDetected: true,
            missingDobCount: true,
            remindersPrepared: true,
            notificationsSent: true,
            notificationsFailed: true,
            notificationsSkipped: true,
            errorMessage: true,
            startedAt: true,
            finishedAt: true,
            triggeredBy: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  // Index notifications and cards for current celebration year by person
  const notifStatusByPerson = new Map<string, string>();
  for (const n of notifications) {
    const key =
      n.personType === 'STUDENT' && n.studentId
        ? `STUDENT:${n.studentId}`
        : n.personType === 'STAFF' && n.staffId
          ? `STAFF:${n.staffId}`
          : '';
    if (key && !notifStatusByPerson.has(key)) {
      notifStatusByPerson.set(key, `${n.approvalStatus} / ${n.deliveryStatus}`);
    }
  }

  const cardIdByPerson = new Map<string, string>();
  for (const c of cards) {
    const key =
      c.personType === 'STUDENT' && c.studentId
        ? `STUDENT:${c.studentId}`
        : c.personType === 'STAFF' && c.staffId
          ? `STAFF:${c.staffId}`
          : '';
    if (key && !cardIdByPerson.has(key)) {
      cardIdByPerson.set(key, c.id);
    }
  }

  // Optional session year matching (e.g. "2025/2026" -> matches year 2025 or 2026)
  const selectedSession = sessions.find((s) => s.id === sessionIdFilter) ?? null;
  const sessionYears = new Set<number>();
  if (selectedSession) {
    const matches = selectedSession.label.match(/\d{4}/g);
    if (matches) {
      for (const y of matches) sessionYears.add(Number(y));
    }
  }

  type NormalizedPerson = {
    personType: 'STUDENT' | 'STAFF';
    id: string;
    firstName: string;
    fullName: string;
    code: string | null;
    category: string;
    classArmId: string | null;
    classArmLabel: string | null;
    departmentId: string | null;
    departmentName: string | null;
    position: string;
    isActive: boolean;
    profileStatus: string;
    isBoarder: boolean;
    hasPhoto: boolean;
    photoUrl: string | null;
    dobStatus: 'VALID' | 'MISSING_DOB' | 'INVALID_DOB';
    birthMonth: number | null;
    birthDay: number | null;
    isLeapDay: boolean;
    birthdayLabel: string | null;
    celebrationYear: number | null;
    observedMonth: number | null;
    observedDay: number | null;
    observedDateKey: string | null;
    observedLabel: string | null;
    daysUntil: number | null;
    isToday: boolean;
    isThisWeek: boolean;
    isThisMonth: boolean;
    guardianOptIn: boolean;
    guardianAnnouncementOptIn: boolean;
    allowBirthdayNotice: boolean;
    guardianCount: number;
    guardianNames: string[];
    messageStatus: string | null;
    latestCardId: string | null;
  };

  const peopleAll: NormalizedPerson[] = [];

  for (const s of studentsRaw) {
    const dob = extractSafeDobParts(s.dateOfBirth, todayParts.year);
    const occ =
      dob.status === 'VALID' && dob.birthMonth && dob.birthDay
        ? computeBirthdayOccurrence(
            { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
            todayParts,
            settings.leapYearRule
          )
        : null;
    const activeGuardians = s.guardians.map((g) => g.guardian).filter((g) => g.active);
    const fullName = `${s.firstName} ${s.lastName}`;
    const hasPhoto = s.idCards.length > 0;

    peopleAll.push({
      personType: 'STUDENT',
      id: s.id,
      firstName: s.firstName,
      fullName,
      code: s.regNumber,
      category: s.isBoarder ? 'BOARDING_STUDENT' : 'DAY_STUDENT',
      classArmId: s.classArmId,
      classArmLabel: s.classArm.label,
      departmentId: s.classArm.departmentId ?? null,
      departmentName: null,
      position: s.isBoarder ? 'Boarding Student' : 'Day Student',
      isActive: s.status === 'ACTIVE',
      profileStatus: s.status,
      isBoarder: s.isBoarder,
      hasPhoto,
      photoUrl: hasPhoto ? `/api/birthdays/person-photo/STUDENT/${s.id}` : null,
      dobStatus: dob.status,
      birthMonth: dob.birthMonth,
      birthDay: dob.birthDay,
      isLeapDay: dob.isLeapDay,
      birthdayLabel: dob.birthdayLabel,
      celebrationYear: occ?.celebrationYear ?? null,
      observedMonth: occ?.observedMonth ?? null,
      observedDay: occ?.observedDay ?? null,
      observedDateKey: occ?.observedDateKey ?? null,
      observedLabel: occ?.observedLabel ?? null,
      daysUntil: occ?.daysUntil ?? null,
      isToday: occ?.isToday ?? false,
      isThisWeek: occ?.isThisWeek ?? false,
      isThisMonth: occ?.isThisMonth ?? false,
      guardianOptIn: activeGuardians.some((g) => g.birthdayOptIn),
      guardianAnnouncementOptIn: activeGuardians.some((g) => g.birthdayAnnouncementOptIn),
      allowBirthdayNotice: s.allowBirthdayNotice,
      guardianCount: activeGuardians.length,
      guardianNames: activeGuardians.map((g) => g.name),
      messageStatus: notifStatusByPerson.get(`STUDENT:${s.id}`) ?? null,
      latestCardId: cardIdByPerson.get(`STUDENT:${s.id}`) ?? null,
    });
  }

  for (const st of staffRaw) {
    const normalizedStaffCategory =
      st.role === 'ADMIN' || st.staffType === 'ADMINISTRATION'
        ? 'ADMINISTRATION'
        : st.staffType === 'NON_TEACHING' ||
            st.role === 'BOARDING_STAFF' ||
            st.role === 'MEDICAL_STAFF'
          ? 'NON_TEACHING'
          : 'TEACHING';
    if (staffCategoryFilter !== 'ALL' && normalizedStaffCategory !== staffCategoryFilter) {
      continue;
    }

    const dob = extractSafeDobParts(st.dateOfBirth, todayParts.year);
    const occ =
      dob.status === 'VALID' && dob.birthMonth && dob.birthDay
        ? computeBirthdayOccurrence(
            { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
            todayParts,
            settings.leapYearRule
          )
        : null;
    const firstName = st.name.split(/\s+/).filter(Boolean)[0] || st.name;
    const hasPhoto = st.idCards.length > 0;

    peopleAll.push({
      personType: 'STAFF',
      id: st.id,
      firstName,
      fullName: st.name,
      code: st.staffCode,
      category: normalizedStaffCategory,
      classArmId: null,
      classArmLabel: null,
      departmentId: st.departmentId ?? null,
      departmentName: st.department?.name ?? null,
      position: st.jobTitle || st.role.replace('_', ' '),
      isActive: st.active,
      profileStatus: st.active ? 'ACTIVE' : 'INACTIVE',
      isBoarder: false,
      hasPhoto,
      photoUrl: hasPhoto ? `/api/birthdays/person-photo/STAFF/${st.id}` : null,
      dobStatus: dob.status,
      birthMonth: dob.birthMonth,
      birthDay: dob.birthDay,
      isLeapDay: dob.isLeapDay,
      birthdayLabel: dob.birthdayLabel,
      celebrationYear: occ?.celebrationYear ?? null,
      observedMonth: occ?.observedMonth ?? null,
      observedDay: occ?.observedDay ?? null,
      observedDateKey: occ?.observedDateKey ?? null,
      observedLabel: occ?.observedLabel ?? null,
      daysUntil: occ?.daysUntil ?? null,
      isToday: occ?.isToday ?? false,
      isThisWeek: occ?.isThisWeek ?? false,
      isThisMonth: occ?.isThisMonth ?? false,
      guardianOptIn: true,
      guardianAnnouncementOptIn: true,
      allowBirthdayNotice: true,
      guardianCount: 0,
      guardianNames: [],
      messageStatus: notifStatusByPerson.get(`STAFF:${st.id}`) ?? null,
      latestCardId: cardIdByPerson.get(`STAFF:${st.id}`) ?? null,
    });
  }

  // Stats across full scoped school dataset before narrow calendar/search filtering
  const activeValidPeople = peopleAll.filter((p) => p.dobStatus === 'VALID');
  const todayList = activeValidPeople.filter((p) => p.isToday);
  const weekList = activeValidPeople.filter((p) => p.isThisWeek);
  const monthList = activeValidPeople.filter((p) => p.isThisMonth);
  const missingDobPeople = peopleAll.filter((p) => p.dobStatus !== 'VALID');

  const parsedDateSuffix = dateFilter
    ? dateFilter.length === 10
      ? dateFilter.slice(5)
      : dateFilter
    : '';

  const filteredPeople = peopleAll
    .filter((p) => {
      if (dobFilter === 'VALID' && p.dobStatus !== 'VALID') return false;
      if (dobFilter === 'MISSING' && p.dobStatus !== 'MISSING_DOB') return false;
      if (dobFilter === 'INVALID' && p.dobStatus !== 'INVALID_DOB') return false;

      if (monthFilter && p.observedMonth !== monthFilter && p.birthMonth !== monthFilter) {
        return false;
      }
      if (parsedDateSuffix) {
        const targetMmDd = p.observedDateKey ? p.observedDateKey.slice(5) : '';
        const birthMmDd =
          p.birthMonth && p.birthDay
            ? `${String(p.birthMonth).padStart(2, '0')}-${String(p.birthDay).padStart(2, '0')}`
            : '';
        if (targetMmDd !== parsedDateSuffix && birthMmDd !== parsedDateSuffix) {
          return false;
        }
      }
      if (search) {
        const haystack = [
          p.fullName,
          p.code ?? '',
          p.classArmLabel ?? '',
          p.departmentName ?? '',
          p.position,
          p.category,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.daysUntil === null && b.daysUntil === null) return a.fullName.localeCompare(b.fullName);
      if (a.daysUntil === null) return 1;
      if (b.daysUntil === null) return -1;
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return a.fullName.localeCompare(b.fullName);
    });

  const filteredCards =
    sessionYears.size > 0
      ? cards.filter((c) => sessionYears.has(c.celebrationYear))
      : cards;
  const filteredNotifications =
    sessionYears.size > 0
      ? notifications.filter((n) => sessionYears.has(n.celebrationYear))
      : notifications;

  const [schoolInfo, defaultStudentSeal, defaultStaffSeal] = await Promise.all([
    getConfiguredOfficialSchoolName(school.id),
    resolveStampVisualForCategory(school.id, 'BIRTHDAY_CARD_STUDENT'),
    resolveStampVisualForCategory(school.id, 'BIRTHDAY_CARD_STAFF'),
  ]);

  return NextResponse.json({
    school: {
      id: school.id,
      name: school.name,
      officialSchoolName: schoolInfo.officialSchoolName,
      code: school.code,
      hasLogo: Boolean(school.logoStorageKey),
      logoUrl: school.logoStorageKey ? '/api/school/logo' : null,
    },
    authoritySeals: {
      defaultStudentSeal,
      defaultStaffSeal,
    },
    today: todayParts,
    permissions: perms,
    settings,
    channelStatuses: getBirthdayChannelStatuses(),
    stats: {
      todayCount: todayList.length,
      thisWeekCount: weekList.length,
      thisMonthCount: monthList.length,
      studentTodayCount: todayList.filter((p) => p.personType === 'STUDENT').length,
      staffTodayCount: todayList.filter((p) => p.personType === 'STAFF').length,
      studentTotalCount: peopleAll.filter((p) => p.personType === 'STUDENT').length,
      staffTotalCount: peopleAll.filter((p) => p.personType === 'STAFF').length,
      missingDobCount: missingDobPeople.length,
      scheduledCount: notifications.filter(
        (n) => n.deliveryStatus === 'SCHEDULED' && n.approvalStatus === 'APPROVED'
      ).length,
      awaitingApprovalCount: notifications.filter(
        (n) => n.approvalStatus === 'PENDING_APPROVAL' && n.deliveryStatus === 'SCHEDULED'
      ).length,
      sentCount: notifications.filter(
        (n) => n.deliveryStatus === 'SENT' || n.deliveryStatus === 'DELIVERED'
      ).length,
      failedCount: notifications.filter((n) => n.deliveryStatus === 'FAILED').length,
    },
    people: filteredPeople,
    classArms,
    departments,
    sessions,
    templates,
    cardTemplates,
    cards: filteredCards.map((c) => {
      const { authorityStampSnapshotJson, ...rest } = c;
      return {
        ...rest,
        authoritySeal: safeParseJson(authorityStampSnapshotJson),
        photoUrl: c.photoStorageKey
          ? `/api/birthdays/cards/${c.id}/image?type=photo`
          : c.personType === 'STUDENT' && c.studentId
            ? `/api/birthdays/person-photo/STUDENT/${c.studentId}`
            : c.personType === 'STAFF' && c.staffId
              ? `/api/birthdays/person-photo/STAFF/${c.staffId}`
              : null,
        cardAssetUrl: c.cardAssetStorageKey
          ? `/api/birthdays/cards/${c.id}/image?type=card`
          : null,
        createdAt: c.createdAt.toISOString(),
      };
    }),
    notifications: filteredNotifications.map((n) => ({
      ...n,
      scheduledFor: n.scheduledFor.toISOString(),
      sentAt: n.sentAt?.toISOString() ?? null,
      approvedAt: n.approvedAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    })),
    announcements: announcements.map((a) => ({
      ...a,
      publishedAt: a.publishedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    })),
    jobRuns: jobRuns.map((j) => ({
      ...j,
      startedAt: j.startedAt.toISOString(),
      finishedAt: j.finishedAt?.toISOString() ?? null,
    })),
  });
}
