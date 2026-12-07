import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { getTeacherClassArmIds } from '@/lib/teacher-guard';
import {
  computeBirthdayOccurrence,
  extractSafeDobParts,
  getZonedDateParts,
  parseBirthdaySettings,
} from '@/lib/birthdays';

export async function GET() {
  const { session, error } = await requireApiAuth(
    ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
    { moduleKey: 'BIRTHDAYS' }
  );
  if (error) return error;

  const school = await prisma.school.findUnique({
    where: { id: session.schoolId },
    select: { id: true, name: true, birthdaySettingsJson: true },
  });
  if (!school) {
    return NextResponse.json({ visible: false, spotlights: [], announcements: [] });
  }

  const settings = parseBirthdaySettings(school.birthdaySettingsJson);
  const todayParts = getZonedDateParts(settings.timezone);

  const isVisibleForRole =
    session.isSuperAdmin ||
    (session.role === 'ADMIN' && settings.announcementVisibility.adminDashboard) ||
    ((session.role === 'TEACHER' ||
      session.role === 'BOARDING_STAFF' ||
      session.role === 'MEDICAL_STAFF') &&
      settings.announcementVisibility.staffDashboard) ||
    (session.role === 'PARENT' && settings.announcementVisibility.parentDashboard);

  if (!isVisibleForRole) {
    return NextResponse.json({ visible: false, spotlights: [], announcements: [] });
  }

  // Gather class/house scope for announcements and spotlights
  let allowedClassArmIds: string[] | null = null;
  let parentWardIds: string[] = [];
  if (session.role === 'TEACHER' && !session.isSuperAdmin) {
    allowedClassArmIds = await getTeacherClassArmIds(session.userId, session.schoolId);
  } else if (session.role === 'PARENT') {
    const links = await prisma.studentGuardian.findMany({
      where: { guardianId: session.userId },
      select: { studentId: true, student: { select: { classArmId: true } } },
    });
    parentWardIds = links.map((l) => l.studentId);
    allowedClassArmIds = Array.from(new Set(links.map((l) => l.student.classArmId)));
  }

  const publishedAnnouncements = await prisma.birthdayAnnouncement.findMany({
    where: {
      schoolId: session.schoolId,
      status: 'PUBLISHED',
      ...(session.role === 'ADMIN' ? { showOnAdminDashboard: true } : {}),
      ...(session.role === 'TEACHER' ||
      session.role === 'BOARDING_STAFF' ||
      session.role === 'MEDICAL_STAFF'
        ? { showOnStaffDashboard: true }
        : {}),
      ...(session.role === 'PARENT'
        ? {
            showOnParentDashboard: true,
            audienceScope: { not: 'STAFF_ONLY' },
            OR: [
              { classArmId: null },
              ...(allowedClassArmIds && allowedClassArmIds.length > 0
                ? [{ classArmId: { in: allowedClassArmIds } }]
                : []),
            ],
          }
        : {}),
    },
    orderBy: { publishedAt: 'desc' },
    take: 5,
    select: {
      id: true,
      announcementType: true,
      title: true,
      body: true,
      celebrationDateKey: true,
      publishedAt: true,
    },
  });

  // Never expose other families' student birth dates directly to PARENT role
  if (session.role === 'PARENT') {
    const wards =
      parentWardIds.length > 0
        ? await prisma.student.findMany({
            where: { id: { in: parentWardIds }, schoolId: session.schoolId, status: 'ACTIVE' },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              classArm: { select: { label: true } },
            },
          })
        : [];

    const spotlights = wards
      .map((w) => {
        const dob = extractSafeDobParts(w.dateOfBirth, todayParts.year);
        if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) return null;
        const occ = computeBirthdayOccurrence(
          { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
          todayParts,
          settings.leapYearRule
        );
        if (occ.daysUntil > 14) return null;
        return {
          id: w.id,
          personType: 'STUDENT' as const,
          displayName: `${w.firstName} ${w.lastName}`,
          subtitle: w.classArm.label,
          dateLabel: occ.observedLabel,
          daysUntil: occ.daysUntil,
          isToday: occ.isToday,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return NextResponse.json({
      visible: true,
      spotlights,
      announcements: publishedAnnouncements,
    });
  }

  // Scoped staff & admin spotlights (no birth year, no private guardian contacts)
  const studentWhere: Record<string, unknown> = {
    schoolId: session.schoolId,
    status: 'ACTIVE',
    allowBirthdayNotice: true,
  };
  if (session.role === 'TEACHER' && !session.isSuperAdmin) {
    studentWhere.classArmId = { in: allowedClassArmIds ?? [] };
  } else if (session.role === 'BOARDING_STAFF' && !session.isSuperAdmin) {
    if (!session.hostelHouseId) {
      studentWhere.id = '__none__';
    } else {
      studentWhere.isBoarder = true;
      studentWhere.hostelAssignment = { houseId: session.hostelHouseId };
    }
  }

  const [students, staff] = await Promise.all([
    prisma.student.findMany({
      where: studentWhere,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        classArm: { select: { label: true } },
      },
    }),
    prisma.staff.findMany({
      where: { schoolId: session.schoolId, active: true },
      select: {
        id: true,
        name: true,
        role: true,
        jobTitle: true,
        dateOfBirth: true,
        department: { select: { name: true } },
      },
    }),
  ]);

  const spotlights: Array<{
    id: string;
    personType: 'STUDENT' | 'STAFF';
    displayName: string;
    subtitle: string;
    dateLabel: string;
    daysUntil: number;
    isToday: boolean;
  }> = [];

  for (const s of students) {
    const dob = extractSafeDobParts(s.dateOfBirth, todayParts.year);
    if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) continue;
    const occ = computeBirthdayOccurrence(
      { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
      todayParts,
      settings.leapYearRule
    );
    if (occ.daysUntil > 7) continue;
    spotlights.push({
      id: s.id,
      personType: 'STUDENT',
      displayName:
        settings.studentPrivacyMode === 'FIRST_NAME_ONLY' && !session.isSuperAdmin
          ? s.firstName
          : `${s.firstName} ${s.lastName}`,
      subtitle: s.classArm.label,
      dateLabel: occ.observedLabel,
      daysUntil: occ.daysUntil,
      isToday: occ.isToday,
    });
  }

  for (const st of staff) {
    const dob = extractSafeDobParts(st.dateOfBirth, todayParts.year);
    if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) continue;
    const occ = computeBirthdayOccurrence(
      { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
      todayParts,
      settings.leapYearRule
    );
    if (occ.daysUntil > 7) continue;
    spotlights.push({
      id: st.id,
      personType: 'STAFF',
      displayName: st.name,
      subtitle: [st.jobTitle || st.role, st.department?.name].filter(Boolean).join(' • '),
      dateLabel: occ.observedLabel,
      daysUntil: occ.daysUntil,
      isToday: occ.isToday,
    });
  }

  spotlights.sort((a, b) => a.daysUntil - b.daysUntil || a.displayName.localeCompare(b.displayName));

  return NextResponse.json({
    visible: true,
    spotlights: spotlights.slice(0, 12),
    announcements: publishedAnnouncements,
  });
}
