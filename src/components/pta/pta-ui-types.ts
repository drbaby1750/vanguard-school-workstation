export interface PtaAttachmentItem {
  id: string;
  meetingId: string;
  scope: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  visibleToParents: boolean;
  uploadedByName: string;
  url: string;
  createdAt: string;
}

export interface PtaAgendaItemRecord {
  id: string;
  sortOrder: number;
  title: string;
  description: string | null;
  presenterStaffId: string | null;
  presenterName: string | null;
  durationMinutes: number | null;
  status: string;
  publishedVersion: number | null;
}

export interface PtaMinutesRevisionRecord {
  id: string;
  version: number;
  revisionType: string;
  amendmentReason: string | null;
  authorName: string;
  createdAt: string;
}

export interface PtaMinutesRecord {
  id: string;
  meetingId: string;
  presidingOfficerName: string | null;
  minuteTakerName: string | null;
  attendeesSummary: string | null;
  openingRemarks: string | null;
  agendaDiscussions: string | null;
  keyObservations: string | null;
  parentContributions: string | null;
  decisionsSummary: string | null;
  resolutionsSummary: string | null;
  closingRemarks: string | null;
  nextMeetingDate: string | null;
  status: string;
  version: number;
  submittedAt: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  publishedByName: string | null;
  publishedAt: string | null;
  revisions: PtaMinutesRevisionRecord[];
  attachments: PtaAttachmentItem[];
}

export interface PtaMeetingRevisionRecord {
  id: string;
  versionNumber: number;
  changeType: string;
  changeSummary: string;
  changedByName: string;
  createdAt: string;
}

export interface PtaMeetingRecord {
  id: string;
  meetingCode: string;
  title: string;
  description: string | null;
  category: string;
  format: string;
  venue: string;
  virtualMeetingLink: string | null;
  additionalInstructions: string | null;
  sessionId: string | null;
  session: { id: string; label: string } | null;
  termId: string | null;
  term: { id: string; label: string } | null;
  targetClassArmId: string | null;
  targetClassArm: { id: string; label: string } | null;
  audienceType: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  status: string;
  organizerId: string | null;
  organizerName: string;
  publishedAt: string | null;
  publishedVersion: number;
  rescheduledFrom: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  agendaItems: PtaAgendaItemRecord[];
  revisions: PtaMeetingRevisionRecord[];
  minutes: PtaMinutesRecord | null;
  attachments: PtaAttachmentItem[];
  _count: {
    invitations: number;
    attendances: number;
    resolutions: number;
    followUpActions: number;
    feedbacks: number;
  };
}

export interface PtaInvitationRecord {
  id: string;
  meetingId: string;
  guardianId: string;
  studentId: string | null;
  classArmLabel: string | null;
  channel: string;
  deliveryStatus: string;
  deliveryFailureReason: string | null;
  deliveredAt: string | null;
  rsvpStatus: string;
  proxyAttendeeName: string | null;
  proxyRelationship: string | null;
  rsvpNote: string | null;
  rsvpRespondedAt: string | null;
  invitedAt: string;
  meeting: { id: string; title: string; meetingCode: string; scheduledDate: string };
  guardian: { id: string; name: string; active: boolean };
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { id: string; label: string };
  } | null;
}

export interface PtaAttendanceRecord {
  id: string;
  meetingId: string;
  attendeeCategory: string;
  guardianId: string | null;
  staffId: string | null;
  studentId: string | null;
  attendeeName: string;
  classArmLabel: string | null;
  status: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  recordedByName: string;
  remarks: string | null;
  correctionHistoryJson: string;
  meeting: { id: string; title: string; meetingCode: string; scheduledDate: string };
}

export interface PtaResolutionRecord {
  id: string;
  meetingId: string;
  referenceCode: string;
  title: string;
  description: string;
  decisionDate: string;
  responsibleStaffId: string | null;
  responsibleDepartmentId: string | null;
  responsibleName: string | null;
  targetCompletionDate: string | null;
  status: string;
  supportingNotes: string | null;
  visibleToParents: boolean;
  meeting: { id: string; title: string; meetingCode: string; scheduledDate: string };
  attachments: PtaAttachmentItem[];
}

export interface PtaActionRecord {
  id: string;
  meetingId: string;
  resolutionId: string | null;
  title: string;
  description: string | null;
  assignedStaffId: string | null;
  assignedDepartmentId: string | null;
  assignedToName: string;
  dueDate: string;
  priority: string;
  status: string;
  effectiveStatus: string;
  isOverdue: boolean;
  progressNotes: string | null;
  progressHistoryJson: string;
  completedAt: string | null;
  lastNotifiedAt: string | null;
  visibleToParents: boolean;
  meeting: { id: string; title: string; meetingCode: string };
  resolution: { id: string; referenceCode: string; title: string } | null;
  attachments: PtaAttachmentItem[];
}

export interface PtaFeedbackRecord {
  id: string;
  meetingId: string | null;
  guardianId: string;
  studentId: string | null;
  feedbackType: string;
  subject: string;
  message: string;
  adminReply: string | null;
  repliedByName: string | null;
  repliedAt: string | null;
  isApprovedPublic: boolean;
  status: string;
  createdAt: string;
  meeting: { id: string; title: string; meetingCode: string } | null;
  guardian: { id: string; name: string };
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { label: string };
  } | null;
}

export interface PtaDashboardPayload {
  school: { id: string; name: string; code: string; hasLogo: boolean };
  isTeacherScoped: boolean;
  permissions: {
    canViewMeetings: boolean;
    canCreateMeetings: boolean;
    canEditMeetings: boolean;
    canPublishInvitations: boolean;
    canManageRsvps: boolean;
    canRecordAttendance: boolean;
    canCreateMinutes: boolean;
    canApproveMinutes: boolean;
    canPublishMinutes: boolean;
    canManageResolutions: boolean;
    canAssignActions: boolean;
    canUpdateActions: boolean;
    canViewReports: boolean;
    canExportRecords: boolean;
    canManageSettings: boolean;
    hasAny: boolean;
  };
  settings: {
    guardianInvitationPolicy: 'ALL_LINKED_GUARDIANS' | 'PRIMARY_GUARDIAN_ONLY';
    allowProxyRepresentative: boolean;
    allowPreMeetingQuestions: boolean;
    allowPostMeetingFeedback: boolean;
    autoNotifyActionAssignees: boolean;
    defaultChannels: Array<'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP'>;
    overdueReminderDaysBefore: number;
  };
  channelCapabilities: Array<{
    channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
    label: string;
    configured: boolean;
    supportsDeliveryReceipts: boolean;
    note: string;
  }>;
  stats: {
    totalScheduled: number;
    upcomingMeetings: number;
    completedMeetings: number;
    awaitingMinutes: number;
    totalInvited: number;
    attendingRsvps: number;
    checkedInParents: number;
    parentAttendanceRatePct: number | null;
    outstandingResolutions: number;
    pendingActions: number;
    overdueActions: number;
    completedActions: number;
  };
  meetings: PtaMeetingRecord[];
  invitations: PtaInvitationRecord[];
  attendances: PtaAttendanceRecord[];
  resolutions: PtaResolutionRecord[];
  actions: PtaActionRecord[];
  feedbacks: PtaFeedbackRecord[];
  reports: {
    meetingsByTerm: Array<{ label: string; total: number; completed: number }>;
    attendanceByClass: Array<{
      classArmLabel: string;
      present: number;
      late: number;
      absent: number;
    }>;
    rsvpBreakdown: Record<string, number>;
  };
  referenceData: {
    sessions: Array<{ id: string; label: string }>;
    terms: Array<{
      id: string;
      label: string;
      sessionId: string;
      startDate: string;
      endDate: string;
    }>;
    classArms: Array<{ id: string; label: string }>;
    departments: Array<{ id: string; name: string; category: string }>;
    staff: Array<{
      id: string;
      name: string;
      role: string;
      jobTitle: string | null;
      departmentId: string | null;
    }>;
    guardians: Array<{
      id: string;
      name: string;
      students: Array<{
        student: {
          id: string;
          firstName: string;
          lastName: string;
          regNumber: string;
          classArm: { id: string; label: string };
        };
      }>;
    }>;
  };
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function ptaBadgeClass(status: string): string {
  switch (status) {
    case 'PUBLISHED':
    case 'APPROVED':
    case 'COMPLETED':
    case 'PRESENT':
    case 'DELIVERED':
    case 'ATTENDING':
    case 'RESOLVED':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'IN_PROGRESS':
    case 'SCHEDULED':
    case 'UNDER_REVIEW':
    case 'SENT':
    case 'REVIEWED':
    case 'LATE':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'RESCHEDULED':
    case 'PROPOSED':
    case 'PENDING':
    case 'INVITED':
    case 'OPEN':
    case 'DEFERRED':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'CANCELLED':
    case 'REJECTED':
    case 'FAILED':
    case 'OVERDUE':
    case 'ABSENT':
    case 'NOT_ATTENDING':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escape = (v: unknown) => {
    const str = v == null ? '' : String(v);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
