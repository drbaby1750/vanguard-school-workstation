import type { ModuleStateView, PermissionKey } from '@/lib/governance-catalog';

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  metadata: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface SuperAdminOverviewPayload {
  school: {
    id: string;
    name: string;
    code: string;
    address: string;
    caWeight: number;
    examWeight: number;
  } | null;
  activeSessionId?: string;
  activeTermId: string | null;
  sessions: Array<{ id: string; label: string }>;
  terms: Array<{
    id: string;
    label: string;
    sessionId: string;
    sessionLabel: string;
    startDate: string;
    endDate: string;
  }>;
  modules: ModuleStateView[];
  counts: {
    students: {
      total: number;
      active: number;
      suspended: number;
      withdrawnOrGraduated: number;
      boarders: number;
      day: number;
    };
    staff: {
      total: number;
      active: number;
      suspended: number;
      teaching: number;
      nonTeaching: number;
      boarding: number;
      medical: number;
      admins: number;
      superAdmins: number;
    };
    guardians: {
      total: number;
      active: number;
      suspended: number;
      activeInvites: number;
    };
    structure: {
      departments: number;
      classArms: number;
      subjects: number;
      hostelHouses: number;
    };
    idCards?: {
      active: number;
      revoked: number;
      expired: number;
    };
    gatePasses?: {
      pending: number;
      approved: number;
      checkedOut: number;
      overdue: number;
    };
    birthdays?: {
      today: number;
      thisWeek: number;
      missingDob: number;
      awaitingApproval: number;
      failedNotifications: number;
    };
    pta?: {
      upcomingMeetings: number;
      awaitingMinutes: number;
      outstandingResolutions: number;
      overdueActions: number;
    };
    inventory?: {
      totalLockers: number;
      assignedLockers: number;
      maintenanceLockers: number;
      outstandingItems: number;
      overdueItems: number;
      openDamageMissing: number;
    };
  };
  pendingApprovals: {
    totalCount: number;
    parentRegistrations: Array<{
      id: string;
      guardianName: string;
      guardianEmail: string;
      submittedRegNumber: string;
      submittedStudentName: string;
      relationship: string;
      createdAt: string;
    }>;
    questionBanks: Array<{
      id: string;
      title: string;
      totalMarks: number;
      createdAt: string;
      createdBy: { name: string };
      term: { label: string; session: { label: string } };
      classArmSubject: {
        classArm: { label: string };
        subject: { name: string };
      };
    }>;
    unpublishedResultsByGroup: Array<{
      termId: string;
      termLabel: string;
      sessionLabel: string;
      classArmId: string;
      classArmLabel: string;
      count: number;
    }>;
    medicalReports: Array<{
      id: string;
      title: string;
      polarity: string;
      occurrenceType: string;
      status: string;
      occurredAt: string;
      student: {
        id: string;
        firstName: string;
        lastName: string;
        regNumber: string;
        classArm: { label: string };
      };
      submittedBy: { name: string };
    }>;
    conductReports: Array<{
      id: string;
      reportingPeriod: string;
      reportScope: string;
      generalConduct: string;
      reportDate: string;
      student: {
        id: string;
        firstName: string;
        lastName: string;
        regNumber: string;
        classArm: { label: string };
      };
      author: { name: string };
    }>;
    overdueExeats: Array<{
      id: string;
      requestedBy: string;
      departedAt: string;
      expectedReturnAt: string;
      student: {
        id: string;
        firstName: string;
        lastName: string;
        regNumber: string;
        hostelAssignment: { house: { id: string; name: string } } | null;
      };
      approvingStaff: { name: string };
    }>;
  };
  operationalMonitors: {
    todayAttendanceCount: number;
    todayClassPresentRate: number | null;
    todayBoardingPresentRate: number | null;
    activeExeatsCount: number;
    overdueExeatsCount: number;
    offlineQueuedAttendance7d: number;
    failedLogins7d: number;
    totalInvoicesCount: number;
    unpaidOrPartialInvoicesCount: number;
    totalBilledKobo: number;
    totalCollectedKobo: number;
    outstandingKobo: number;
    recentAuditLogs: AuditLogItem[];
  };
  analytics: {
    academicsByClassArm: Array<{
      classArmId: string;
      classArmLabel: string;
      entries: number;
      publishedEntries: number;
      averagePercentage: number;
      gradeDistribution: Record<string, number>;
    }>;
    attendance7dByDay: Array<{
      date: string;
      present: number;
      absent: number;
      late: number;
      total: number;
    }>;
    feesByTerm: Array<{
      termId: string;
      termLabel: string;
      sessionLabel: string;
      invoiceCount: number;
      billedKobo: number;
      collectedKobo: number;
      outstandingKobo: number;
      collectionRatePct: number;
    }>;
    boardingByHouse: Array<{
      houseId: string;
      houseName: string;
      assignedBoarders: number;
      assignedStaff: number;
      overdueExeats: number;
    }>;
    classArmsOverview: Array<{
      id: string;
      label: string;
      departmentName: string | null;
      formTeacherName: string | null;
      studentCount: number;
      subjectCount: number;
    }>;
    conductAndMedicalSummary: {
      medicalCounts: Array<{ status: string; polarity: string; _count: { _all: number } }>;
      conductCounts: Array<{ status: string; _count: { _all: number } }>;
      behaviorMerits: number;
      behaviorDemerits: number;
    };
  };
}

export interface StaffMemberItem {
  id: string;
  name: string;
  email: string;
  role: string;
  isSuperAdmin: boolean;
  staffType: string;
  jobTitle: string | null;
  departmentId: string | null;
  department?: { id: string; name: string; category?: string } | null;
  delegatedPermissions: PermissionKey[];
  moduleOverrides: Record<string, boolean>;
  active: boolean;
  lastLoginAt: string | null;
  hostelHouseId: string | null;
  hostelHouse?: { id: string; name: string } | null;
}

export interface GuardianAccountItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  active: boolean;
  suspendedAt: string | null;
  lastLoginAt: string | null;
  wards: Array<{
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    status: string;
    classArm: { id: string; label: string };
  }>;
}

export interface StudentAccountItem {
  id: string;
  firstName: string;
  lastName: string;
  regNumber: string;
  status: string;
  isBoarder: boolean;
  classArmId: string;
  classArm: { id: string; label: string };
  hostelAssignment?: { house: { id: string; name: string } } | null;
  guardians?: Array<{
    guardian: { id: string; name: string; email: string };
  }>;
}

export interface DepartmentItem {
  id: string;
  name: string;
  code: string | null;
  category: string;
  headStaffId: string | null;
  headStaff?: { id: string; name: string; email: string; role: string; jobTitle: string | null } | null;
  classArms: Array<{ id: string; label: string }>;
  subjects: Array<{ id: string; name: string; code: string | null }>;
  staff: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    staffType: string;
    jobTitle: string | null;
    active: boolean;
  }>;
}
