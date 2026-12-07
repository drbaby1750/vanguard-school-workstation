import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiAuth } from '@/lib/session';
import { calculateGrade } from '@/lib/grading';
import { getSchoolModuleStates } from '@/lib/governance';
import {
  computeBirthdayOccurrence,
  extractSafeDobParts,
  getZonedDateParts,
  parseBirthdaySettings,
} from '@/lib/birthdays';

export async function GET(request: NextRequest) {
  const { session, error } = await requireApiAuth(['ADMIN'], {
    permission: 'VIEW_ANALYTICS',
  });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const requestedSessionId = searchParams.get('sessionId') || undefined;
  const requestedTermId = searchParams.get('termId') || undefined;

  const schoolId = session.schoolId;
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [school, sessions, terms, modules] = await Promise.all([
    prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        address: true,
        caWeight: true,
        examWeight: true,
        birthdaySettingsJson: true,
      },
    }),
    prisma.academicSession.findMany({
      where: { schoolId },
      select: { id: true, label: true },
      orderBy: { label: 'desc' },
    }),
    prisma.term.findMany({
      where: { session: { schoolId } },
      include: { session: { select: { id: true, label: true } } },
      orderBy: { startDate: 'desc' },
    }),
    getSchoolModuleStates(schoolId),
  ]);

  const activeTerm =
    (requestedTermId ? terms.find((t) => t.id === requestedTermId) : undefined) ??
    terms.find((t) => !requestedSessionId || t.sessionId === requestedSessionId) ??
    terms[0] ??
    null;

  const activeSessionId =
    requestedSessionId ?? activeTerm?.sessionId ?? sessions[0]?.id ?? undefined;

  const [
    students,
    staffMembers,
    guardians,
    departmentsCount,
    classArms,
    subjectsCount,
    hostelHouses,
    activeInvitesCount,
    pendingParentRequests,
    submittedQuestionBanks,
    unpublishedResults,
    pendingMedicalReports,
    draftConductReports,
    overdueExeats,
    activeExeatsCount,
    todayAttendance,
    recentAttendance7d,
    invoices,
    termResults,
    behaviorLogs,
    recentAuditLogs,
    failedLogins7d,
    idCardCounts,
    openGatePasses,
    birthdayNotificationCounts,
    ptaMeetingsRaw,
    ptaOpenResolutionsCount,
    ptaOpenActionsRaw,
    lockerStatusCounts,
    openAllocationsRaw,
    openDamageReportsCount,
  ] = await Promise.all([
    prisma.student.findMany({
      where: { schoolId },
      select: { id: true, status: true, isBoarder: true, classArmId: true, dateOfBirth: true },
    }),
    prisma.staff.findMany({
      where: { schoolId },
      select: {
        id: true,
        role: true,
        staffType: true,
        active: true,
        isSuperAdmin: true,
        dateOfBirth: true,
      },
    }),
    prisma.guardian.findMany({
      where: {
        OR: [
          { students: { some: { student: { schoolId } } } },
          { registrationRequests: { some: { schoolId } } },
          { redeemedInvites: { some: { schoolId } } },
        ],
      },
      select: { id: true, active: true },
    }),
    prisma.department.count({ where: { schoolId } }),
    prisma.classArm.findMany({
      where: { schoolId },
      select: {
        id: true,
        label: true,
        formTeacher: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        _count: { select: { students: true, subjects: true } },
      },
      orderBy: { label: 'asc' },
    }),
    prisma.subject.count({ where: { schoolId } }),
    prisma.hostelHouse.findMany({
      where: { schoolId },
      select: {
        id: true,
        name: true,
        _count: { select: { assignments: true, staff: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.parentInvite.count({
      where: {
        schoolId,
        redeemedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    }),
    prisma.parentRegistrationRequest.findMany({
      where: { schoolId, status: 'PENDING' },
      select: {
        id: true,
        guardianName: true,
        guardianEmail: true,
        submittedRegNumber: true,
        submittedStudentName: true,
        relationship: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.examQuestionBank.findMany({
      where: {
        status: { in: ['PENDING_REVIEW', 'SUBMITTED'] },
        classArmSubject: { classArm: { schoolId } },
      },
      select: {
        id: true,
        title: true,
        totalMarks: true,
        createdAt: true,
        createdBy: { select: { name: true } },
        term: { select: { label: true, session: { select: { label: true } } } },
        classArmSubject: {
          select: {
            classArm: { select: { label: true } },
            subject: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    prisma.result.findMany({
      where: {
        publishedAt: null,
        student: { schoolId },
      },
      select: {
        id: true,
        termId: true,
        term: { select: { label: true, session: { select: { label: true } } } },
        student: {
          select: {
            classArmId: true,
            classArm: { select: { label: true } },
          },
        },
      },
    }),
    prisma.medicalReport.findMany({
      where: { schoolId, status: { in: ['PENDING_APPROVAL', 'DRAFT'] } },
      select: {
        id: true,
        title: true,
        polarity: true,
        occurrenceType: true,
        status: true,
        occurredAt: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
        },
        submittedBy: { select: { name: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 30,
    }),
    prisma.conductReport.findMany({
      where: { schoolId, status: 'DRAFT' },
      select: {
        id: true,
        reportingPeriod: true,
        reportScope: true,
        generalConduct: true,
        reportDate: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            classArm: { select: { label: true } },
          },
        },
        author: { select: { name: true } },
      },
      orderBy: { reportDate: 'desc' },
      take: 30,
    }),
    prisma.exeat.findMany({
      where: {
        student: { schoolId },
        returnedAt: null,
        expectedReturnAt: { lt: now },
      },
      select: {
        id: true,
        requestedBy: true,
        departedAt: true,
        expectedReturnAt: true,
        student: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            regNumber: true,
            hostelAssignment: {
              select: { house: { select: { id: true, name: true } } },
            },
          },
        },
        approvingStaff: { select: { name: true } },
      },
      orderBy: { expectedReturnAt: 'asc' },
      take: 30,
    }),
    prisma.exeat.count({
      where: {
        student: { schoolId },
        returnedAt: null,
        expectedReturnAt: { gte: now },
      },
    }),
    prisma.attendance.findMany({
      where: {
        student: { schoolId },
        date: { gte: startOfToday },
      },
      select: { status: true, classArmSubjectId: true, recordedOffline: true },
    }),
    prisma.attendance.findMany({
      where: {
        student: { schoolId },
        date: { gte: sevenDaysAgo },
      },
      select: { date: true, status: true, classArmSubjectId: true, recordedOffline: true },
    }),
    prisma.feeInvoice.findMany({
      where: {
        student: { schoolId },
        ...(requestedTermId ? { termId: requestedTermId } : {}),
        ...(requestedSessionId ? { term: { sessionId: requestedSessionId } } : {}),
      },
      select: {
        id: true,
        amountDue: true,
        termId: true,
        term: { select: { label: true, session: { select: { label: true } } } },
        payments: { select: { amountPaid: true } },
      },
    }),
    prisma.result.findMany({
      where: {
        student: { schoolId },
        ...(activeTerm ? { termId: activeTerm.id } : {}),
      },
      select: {
        continuousScore: true,
        examScore: true,
        publishedAt: true,
        student: {
          select: {
            classArmId: true,
            classArm: { select: { label: true } },
          },
        },
      },
    }),
    prisma.behaviorLog.findMany({
      where: { student: { schoolId } },
      select: { type: true, points: true },
    }),
    prisma.auditLog.findMany({
      where: {
        schoolId,
        ...(!session.isSuperAdmin ? { action: { not: 'DIRECT_MESSAGE_SENT' } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    prisma.auditLog.count({
      where: {
        schoolId,
        action: { in: ['LOGIN_FAILED', 'LOGIN_BLOCKED_SUSPENDED'] },
        createdAt: { gte: sevenDaysAgo },
      },
    }),
    prisma.idCard.groupBy({
      by: ['status'],
      where: { schoolId },
      _count: { _all: true },
    }),
    prisma.gatePass.findMany({
      where: {
        schoolId,
        status: {
          in: [
            'PENDING',
            'PENDING_PARENT_AUTHORIZATION',
            'PENDING_SCHOOL_APPROVAL',
            'APPROVED',
            'USED_FOR_DEPARTURE',
            'CHECKED_OUT',
          ],
        },
      },
      select: {
        status: true,
        validUntil: true,
        expectedReturnAt: true,
      },
    }),
    prisma.birthdayNotification.groupBy({
      by: ['approvalStatus', 'deliveryStatus'],
      where: { schoolId },
      _count: { _all: true },
    }),
    prisma.ptaMeeting.findMany({
      where: { schoolId },
      select: {
        status: true,
        scheduledDate: true,
        minutes: { select: { status: true } },
      },
    }),
    prisma.ptaResolution.count({
      where: {
        schoolId,
        status: { notIn: ['COMPLETED', 'CANCELLED', 'REJECTED'] },
      },
    }),
    prisma.ptaFollowUpAction.findMany({
      where: {
        schoolId,
        status: { notIn: ['COMPLETED', 'CANCELLED'] },
      },
      select: { dueDate: true, completedAt: true },
    }),
    prisma.studentLocker.groupBy({
      by: ['status'],
      where: { schoolId },
      _count: { _all: true },
    }),
    prisma.studentInventoryAllocation.findMany({
      where: {
        schoolId,
        status: { in: ['ISSUED', 'PARTIALLY_RETURNED', 'PENDING_INSPECTION'] },
      },
      select: {
        expectedReturnDate: true,
        quantityIssued: true,
        quantityReturned: true,
        quantityDamaged: true,
        quantityMissing: true,
      },
    }),
    prisma.damagedMissingReport.count({
      where: {
        schoolId,
        investigationStatus: { notIn: ['RESOLVED', 'REPAIRED', 'REPLACED'] },
      },
    }),
  ]);

  // Summarize unpublished results by (termId, classArmId)
  const unpublishedGroupsMap = new Map<
    string,
    {
      termId: string;
      termLabel: string;
      sessionLabel: string;
      classArmId: string;
      classArmLabel: string;
      count: number;
    }
  >();
  for (const r of unpublishedResults) {
    const key = `${r.termId}::${r.student.classArmId}`;
    const prev = unpublishedGroupsMap.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      unpublishedGroupsMap.set(key, {
        termId: r.termId,
        termLabel: r.term.label,
        sessionLabel: r.term.session.label,
        classArmId: r.student.classArmId,
        classArmLabel: r.student.classArm.label,
        count: 1,
      });
    }
  }
  const unpublishedResultsByGroup = Array.from(unpublishedGroupsMap.values());

  // Attendance metrics
  const classroomToday = todayAttendance.filter((a) => a.classArmSubjectId !== null);
  const boardingToday = todayAttendance.filter((a) => a.classArmSubjectId === null);
  const calcRate = (rows: typeof todayAttendance) =>
    rows.length === 0
      ? null
      : Math.round((rows.filter((r) => r.status === 'PRESENT').length / rows.length) * 100);

  const attendanceDayMap = new Map<
    string,
    { date: string; present: number; absent: number; late: number; total: number }
  >();
  for (const row of recentAttendance7d) {
    const key = row.date.toISOString().slice(0, 10);
    const entry = attendanceDayMap.get(key) ?? {
      date: key,
      present: 0,
      absent: 0,
      late: 0,
      total: 0,
    };
    entry.total += 1;
    if (row.status === 'PRESENT') entry.present += 1;
    else if (row.status === 'ABSENT') entry.absent += 1;
    else entry.late += 1;
    attendanceDayMap.set(key, entry);
  }

  // Fees metrics
  let totalBilledKobo = 0;
  let totalCollectedKobo = 0;
  let unpaidOrPartialInvoicesCount = 0;
  const feesByTermMap = new Map<
    string,
    {
      termId: string;
      termLabel: string;
      sessionLabel: string;
      invoiceCount: number;
      billedKobo: number;
      collectedKobo: number;
    }
  >();
  for (const inv of invoices) {
    const paid = inv.payments.reduce((acc, p) => acc + p.amountPaid, 0);
    totalBilledKobo += inv.amountDue;
    totalCollectedKobo += paid;
    if (paid < inv.amountDue) unpaidOrPartialInvoicesCount += 1;

    const prev = feesByTermMap.get(inv.termId) ?? {
      termId: inv.termId,
      termLabel: inv.term.label,
      sessionLabel: inv.term.session.label,
      invoiceCount: 0,
      billedKobo: 0,
      collectedKobo: 0,
    };
    prev.invoiceCount += 1;
    prev.billedKobo += inv.amountDue;
    prev.collectedKobo += paid;
    feesByTermMap.set(inv.termId, prev);
  }

  // Academics by ClassArm for activeTerm
  const caWeight = school?.caWeight ?? 40;
  const examWeight = school?.examWeight ?? 60;
  const acadByArmMap = new Map<
    string,
    {
      classArmId: string;
      classArmLabel: string;
      entries: number;
      publishedEntries: number;
      totalPct: number;
      gradeDistribution: Record<string, number>;
    }
  >();
  for (const res of termResults) {
    const denom = caWeight + examWeight > 0 ? caWeight + examWeight : 100;
    const pct = Number((((res.continuousScore + res.examScore) / denom) * 100).toFixed(2));
    const { grade } = calculateGrade(pct);
    const prev = acadByArmMap.get(res.student.classArmId) ?? {
      classArmId: res.student.classArmId,
      classArmLabel: res.student.classArm.label,
      entries: 0,
      publishedEntries: 0,
      totalPct: 0,
      gradeDistribution: {},
    };
    prev.entries += 1;
    if (res.publishedAt) prev.publishedEntries += 1;
    prev.totalPct += pct;
    prev.gradeDistribution[grade] = (prev.gradeDistribution[grade] ?? 0) + 1;
    acadByArmMap.set(res.student.classArmId, prev);
  }

  // Medical & Conduct summary counts
  const [medicalCounts, conductCounts] = await Promise.all([
    prisma.medicalReport.groupBy({
      by: ['status', 'polarity'],
      where: {
        schoolId,
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
      },
      _count: { _all: true },
    }),
    prisma.conductReport.groupBy({
      by: ['status'],
      where: {
        schoolId,
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
      },
      _count: { _all: true },
    }),
  ]);

  const overdueByHouseMap = new Map<string, number>();
  for (const ex of overdueExeats) {
    const houseId = ex.student.hostelAssignment?.house?.id;
    if (houseId) {
      overdueByHouseMap.set(houseId, (overdueByHouseMap.get(houseId) ?? 0) + 1);
    }
  }

  const bdaySettings = parseBirthdaySettings(school?.birthdaySettingsJson);
  const bdayTodayParts = getZonedDateParts(bdaySettings.timezone, now);
  let bdayTodayCount = 0;
  let bdayThisWeekCount = 0;
  let bdayMissingDobCount = 0;

  for (const stu of students.filter((s) => s.status === 'ACTIVE')) {
    const dob = extractSafeDobParts(stu.dateOfBirth, bdayTodayParts.year);
    if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) {
      bdayMissingDobCount += 1;
      continue;
    }
    const occ = computeBirthdayOccurrence(
      { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
      bdayTodayParts,
      bdaySettings.leapYearRule
    );
    if (occ.isToday) bdayTodayCount += 1;
    if (occ.isThisWeek) bdayThisWeekCount += 1;
  }
  for (const st of staffMembers.filter((m) => m.active)) {
    const dob = extractSafeDobParts(st.dateOfBirth, bdayTodayParts.year);
    if (dob.status !== 'VALID' || !dob.birthMonth || !dob.birthDay) {
      bdayMissingDobCount += 1;
      continue;
    }
    const occ = computeBirthdayOccurrence(
      { birthMonth: dob.birthMonth, birthDay: dob.birthDay },
      bdayTodayParts,
      bdaySettings.leapYearRule
    );
    if (occ.isToday) bdayTodayCount += 1;
    if (occ.isThisWeek) bdayThisWeekCount += 1;
  }

  return NextResponse.json({
    school,
    activeSessionId,
    activeTermId: activeTerm?.id ?? null,
    sessions,
    terms: terms.map((t) => ({
      id: t.id,
      label: t.label,
      sessionId: t.sessionId,
      sessionLabel: t.session.label,
      startDate: t.startDate.toISOString(),
      endDate: t.endDate.toISOString(),
    })),
    modules,
    counts: {
      students: {
        total: students.length,
        active: students.filter((s) => s.status === 'ACTIVE').length,
        suspended: students.filter((s) => s.status === 'SUSPENDED').length,
        withdrawnOrGraduated: students.filter(
          (s) => s.status === 'WITHDRAWN' || s.status === 'GRADUATED'
        ).length,
        boarders: students.filter((s) => s.isBoarder).length,
        day: students.filter((s) => !s.isBoarder).length,
      },
      staff: {
        total: staffMembers.length,
        active: staffMembers.filter((s) => s.active).length,
        suspended: staffMembers.filter((s) => !s.active).length,
        teaching: staffMembers.filter((s) => s.role === 'TEACHER' || s.staffType === 'TEACHING').length,
        nonTeaching: staffMembers.filter(
          (s) => s.staffType === 'NON_TEACHING' || s.role === 'BOARDING_STAFF' || s.role === 'MEDICAL_STAFF'
        ).length,
        boarding: staffMembers.filter((s) => s.role === 'BOARDING_STAFF').length,
        medical: staffMembers.filter((s) => s.role === 'MEDICAL_STAFF').length,
        admins: staffMembers.filter((s) => s.role === 'ADMIN').length,
        superAdmins: staffMembers.filter((s) => s.isSuperAdmin).length,
      },
      guardians: {
        total: guardians.length,
        active: guardians.filter((g) => g.active).length,
        suspended: guardians.filter((g) => !g.active).length,
        activeInvites: activeInvitesCount,
      },
      structure: {
        departments: departmentsCount,
        classArms: classArms.length,
        subjects: subjectsCount,
        hostelHouses: hostelHouses.length,
      },
      idCards: {
        active: idCardCounts.find((c) => c.status === 'ACTIVE')?._count._all ?? 0,
        revoked: idCardCounts.find((c) => c.status === 'REVOKED')?._count._all ?? 0,
        expired: idCardCounts.find((c) => c.status === 'EXPIRED')?._count._all ?? 0,
      },
      gatePasses: {
        pending: openGatePasses.filter(
          (g) =>
            (g.status === 'PENDING' ||
              g.status === 'PENDING_PARENT_AUTHORIZATION' ||
              g.status === 'PENDING_SCHOOL_APPROVAL') &&
            g.validUntil >= now
        ).length,
        approved: openGatePasses.filter((g) => g.status === 'APPROVED' && g.validUntil >= now).length,
        checkedOut: openGatePasses.filter(
          (g) => g.status === 'USED_FOR_DEPARTURE' || g.status === 'CHECKED_OUT'
        ).length,
        overdue: openGatePasses.filter(
          (g) =>
            (g.status === 'USED_FOR_DEPARTURE' || g.status === 'CHECKED_OUT') &&
            Boolean(g.expectedReturnAt && g.expectedReturnAt < now)
        ).length,
      },
      birthdays: {
        today: bdayTodayCount,
        thisWeek: bdayThisWeekCount,
        missingDob: bdayMissingDobCount,
        awaitingApproval: birthdayNotificationCounts
          .filter(
            (b) => b.approvalStatus === 'PENDING_APPROVAL' && b.deliveryStatus === 'SCHEDULED'
          )
          .reduce((acc, b) => acc + b._count._all, 0),
        failedNotifications: birthdayNotificationCounts
          .filter((b) => b.deliveryStatus === 'FAILED')
          .reduce((acc, b) => acc + b._count._all, 0),
      },
      pta: {
        upcomingMeetings: ptaMeetingsRaw.filter(
          (m) =>
            m.scheduledDate >= new Date(now.getFullYear(), now.getMonth(), now.getDate()) &&
            m.status !== 'CANCELLED' &&
            m.status !== 'COMPLETED'
        ).length,
        awaitingMinutes: ptaMeetingsRaw.filter(
          (m) =>
            m.status === 'COMPLETED' &&
            (!m.minutes || (m.minutes.status !== 'APPROVED' && m.minutes.status !== 'PUBLISHED'))
        ).length,
        outstandingResolutions: ptaOpenResolutionsCount,
        overdueActions: ptaOpenActionsRaw.filter((a) => !a.completedAt && a.dueDate < now).length,
      },
      inventory: {
        totalLockers: lockerStatusCounts.reduce((acc, row) => acc + row._count._all, 0),
        assignedLockers:
          lockerStatusCounts.find((r) => r.status === 'ASSIGNED')?._count._all ?? 0,
        maintenanceLockers: lockerStatusCounts
          .filter((r) => r.status === 'MAINTENANCE' || r.status === 'DAMAGED')
          .reduce((acc, r) => acc + r._count._all, 0),
        outstandingItems: openAllocationsRaw.filter(
          (a) =>
            a.quantityIssued - a.quantityReturned - a.quantityDamaged - a.quantityMissing > 0
        ).length,
        overdueItems: openAllocationsRaw.filter(
          (a) =>
            a.quantityIssued - a.quantityReturned - a.quantityDamaged - a.quantityMissing > 0 &&
            Boolean(a.expectedReturnDate && a.expectedReturnDate < now)
        ).length,
        openDamageMissing: openDamageReportsCount,
      },
    },
    pendingApprovals: {
      totalCount:
        pendingParentRequests.length +
        submittedQuestionBanks.length +
        unpublishedResultsByGroup.length +
        pendingMedicalReports.length +
        draftConductReports.length +
        overdueExeats.length,
      parentRegistrations: pendingParentRequests,
      questionBanks: submittedQuestionBanks,
      unpublishedResultsByGroup,
      medicalReports: pendingMedicalReports,
      conductReports: draftConductReports,
      overdueExeats,
    },
    operationalMonitors: {
      todayAttendanceCount: todayAttendance.length,
      todayClassPresentRate: calcRate(classroomToday),
      todayBoardingPresentRate: calcRate(boardingToday),
      activeExeatsCount,
      overdueExeatsCount: overdueExeats.length,
      offlineQueuedAttendance7d: recentAttendance7d.filter((a) => a.recordedOffline).length,
      failedLogins7d,
      totalInvoicesCount: invoices.length,
      unpaidOrPartialInvoicesCount,
      totalBilledKobo,
      totalCollectedKobo,
      outstandingKobo: Math.max(0, totalBilledKobo - totalCollectedKobo),
      recentAuditLogs,
    },
    analytics: {
      academicsByClassArm: Array.from(acadByArmMap.values()).map((a) => ({
        classArmId: a.classArmId,
        classArmLabel: a.classArmLabel,
        entries: a.entries,
        publishedEntries: a.publishedEntries,
        averagePercentage: a.entries > 0 ? Math.round((a.totalPct / a.entries) * 10) / 10 : 0,
        gradeDistribution: a.gradeDistribution,
      })),
      attendance7dByDay: Array.from(attendanceDayMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
      ),
      feesByTerm: Array.from(feesByTermMap.values()).map((f) => ({
        ...f,
        outstandingKobo: Math.max(0, f.billedKobo - f.collectedKobo),
        collectionRatePct:
          f.billedKobo > 0 ? Math.round((f.collectedKobo / f.billedKobo) * 100) : 0,
      })),
      boardingByHouse: hostelHouses.map((h) => ({
        houseId: h.id,
        houseName: h.name,
        assignedBoarders: h._count.assignments,
        assignedStaff: h._count.staff,
        overdueExeats: overdueByHouseMap.get(h.id) ?? 0,
      })),
      classArmsOverview: classArms.map((c) => ({
        id: c.id,
        label: c.label,
        departmentName: c.department?.name ?? null,
        formTeacherName: c.formTeacher?.name ?? null,
        studentCount: c._count.students,
        subjectCount: c._count.subjects,
      })),
      conductAndMedicalSummary: {
        medicalCounts,
        conductCounts,
        behaviorMerits: behaviorLogs.filter((b) => b.type === 'MERIT').length,
        behaviorDemerits: behaviorLogs.filter((b) => b.type === 'DEMERIT').length,
      },
    },
  });
}
