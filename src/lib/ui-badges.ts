export function formatNairaFromKobo(amountKobo: number): string {
  const naira = (amountKobo || 0) / 100;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(naira);
}

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const DISPLAY_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DISPLAY_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatDisplayDate(
  value: Date | string | number | null | undefined
): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DISPLAY_DATE_FORMATTER.format(date);
}

export function formatDisplayDateTime(
  value: Date | string | number | null | undefined
): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DISPLAY_DATE_TIME_FORMATTER.format(date);
}

export function formatDisplayTime(
  value: Date | string | number | null | undefined
): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DISPLAY_TIME_FORMATTER.format(date);
}

export function pluralise(
  count: number,
  singular: string,
  plural?: string
): string {
  const unit = count === 1 ? singular : plural ?? `${singular}s`;
  return `${count} ${unit}`;
}

export function getRoleDisplayLabel(
  role: string,
  isSuperAdmin = false
): string {
  if (isSuperAdmin) return 'Super Admin';
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'TEACHER':
      return 'Teacher';
    case 'BOARDING_STAFF':
      return 'Boarding Staff';
    case 'MEDICAL_STAFF':
      return 'Clinic Staff';
    case 'PARENT':
      return 'Parent';
    default:
      return role
        .toLowerCase()
        .split('_')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
        .join(' ');
  }
}

export function getPortalDisplayLabel(
  role: string,
  isSuperAdmin = false
): string {
  if (isSuperAdmin) return 'Super Admin Portal';
  switch (role) {
    case 'ADMIN':
      return 'Admin Portal';
    case 'TEACHER':
      return 'Teacher Portal';
    case 'BOARDING_STAFF':
      return 'Boarding Portal';
    case 'MEDICAL_STAFF':
      return 'Clinic Portal';
    case 'PARENT':
      return 'Parent Portal';
    default:
      return `${getRoleDisplayLabel(role)} Portal`;
  }
}

export function getPortalShortLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'TEACHER':
      return 'Teacher';
    case 'BOARDING_STAFF':
      return 'Boarding';
    case 'MEDICAL_STAFF':
      return 'Clinic';
    case 'PARENT':
      return 'Parent';
    default:
      return getRoleDisplayLabel(role);
  }
}

const STATUS_LABEL_MAP: Record<string, string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  ABSENT: 'Absent',
  EXCUSED: 'Excused',
  MERIT: 'Merit',
  DEMERIT: 'Demerit',
  INCIDENT: 'Incident',
  DRAFT: 'Draft',
  PENDING: 'Pending',
  PENDING_REVIEW: 'Pending review',
  PENDING_APPROVAL: 'Pending approval',
  REVISION_REQUESTED: 'Needs revision',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Draft',
  PAID: 'Paid',
  PARTIAL: 'Part paid',
  UNPAID: 'Unpaid',
  OVERDUE: 'Overdue',
  OUT: 'Out on exeat',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  SUSPENDED: 'Suspended',
  REVOKED: 'Revoked',
  STAMPED: 'Stamped',
  NOT_YET_STAMPED: 'Not stamped',
  UNASSIGNED: 'No stamp rule',
  ATTENDING: 'Attending',
  MAYBE: 'Tentative',
  NOT_ATTENDING: 'Not attending',
  MCQ: 'Multiple choice',
};

export function getStatusLabel(status: string): string {
  const mapped = STATUS_LABEL_MAP[status];
  if (mapped) return mapped;
  const cleaned = status.toLowerCase().replace(/_/g, ' ').trim();
  return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : status;
}

export function getAuditActionLabel(action: string): string {
  const cleaned = action.toLowerCase().replace(/_/g, ' ').trim();
  return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : action;
}

export function getAttendanceBadgeClass(status: string): string {
  switch (status) {
    case 'PRESENT':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'LATE':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    case 'ABSENT':
    default:
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800';
  }
}

export function getBankStatusBadgeClass(status: string): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'PENDING_REVIEW':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800';
    case 'REVISION_REQUESTED':
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800';
    case 'DRAFT':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function getBehaviorBadgeClass(type: string): string {
  switch (type) {
    case 'MERIT':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'DEMERIT':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    case 'INCIDENT':
    default:
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800';
  }
}

export function isExeatOverdue(
  returnedAt: Date | string | null | undefined,
  expectedReturnAt: Date | string
): boolean {
  if (returnedAt) return false;
  return new Date(expectedReturnAt).getTime() < Date.now();
}

export function getMedicalPolarityBadgeClass(polarity: string): string {
  if (polarity === 'POSITIVE') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
}

export function getPublishStatusBadgeClass(status: string): string {
  switch (status) {
    case 'PUBLISHED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'PENDING_APPROVAL':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    case 'DRAFT':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function getConductScopeLabel(scope: string): string {
  switch (scope) {
    case 'SESSION_CONSOLIDATED':
      return 'Consolidated Session Report';
    case 'TERM':
      return 'End-of-Term Report';
    case 'CONTINUOUS':
    default:
      return 'Continuous Report';
  }
}
