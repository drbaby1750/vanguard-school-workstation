export const GATE_PASS_STATUSES = [
  'DRAFT',
  'PENDING_PARENT_AUTHORIZATION',
  'PENDING_SCHOOL_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'USED_FOR_DEPARTURE',
  'RETURNED',
  'CANCELLED',
  'REVOKED',
] as const;

export type GatePassStatus = (typeof GATE_PASS_STATUSES)[number];

export const GATE_PASS_CATEGORIES = [
  'MEDICAL_APPOINTMENT',
  'MEDICAL_EMERGENCY',
  'FAMILY_EMERGENCY',
  'PERSONAL_FAMILY',
  'SCHOOL_ACTIVITY',
  'EARLY_DISMISSAL',
  'GUARDIAN_PICKUP',
  'MEDICAL_EXIT',
  'OFFICIAL_ACTIVITY',
  'BOARDING_EXEAT',
  'OTHER',
] as const;

export type GatePassCategory = (typeof GATE_PASS_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<GatePassCategory, string> = {
  MEDICAL_APPOINTMENT: 'Medical appointment',
  MEDICAL_EMERGENCY: 'Medical emergency',
  FAMILY_EMERGENCY: 'Family emergency',
  PERSONAL_FAMILY: 'Personal or family matter',
  SCHOOL_ACTIVITY: 'Official school activity',
  EARLY_DISMISSAL: 'Early departure',
  GUARDIAN_PICKUP: 'Parent pickup',
  MEDICAL_EXIT: 'Clinic exit',
  OFFICIAL_ACTIVITY: 'School activity or errand',
  BOARDING_EXEAT: 'Boarding house exeat',
  OTHER: 'Other reason',
};

export interface GatePassPolicyConfig {
  mandatoryParentCategories: string[];
  allowEmergencyAdminOverride: boolean;
  defaultValidityHours: number;
  notifyGuardiansOnDeparture: boolean;
  notifyGuardiansOnReturn: boolean;
  notifyOnOverdue: boolean;
}

export const DEFAULT_GATE_PASS_POLICY: GatePassPolicyConfig = {
  mandatoryParentCategories: [
    'MEDICAL_APPOINTMENT',
    'PERSONAL_FAMILY',
    'EARLY_DISMISSAL',
    'GUARDIAN_PICKUP',
    'BOARDING_EXEAT',
    'OTHER',
  ],
  allowEmergencyAdminOverride: true,
  defaultValidityHours: 8,
  notifyGuardiansOnDeparture: true,
  notifyGuardiansOnReturn: true,
  notifyOnOverdue: true,
};

export function parseGatePassPolicy(raw: string | null | undefined): GatePassPolicyConfig {
  if (!raw) return { ...DEFAULT_GATE_PASS_POLICY };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_GATE_PASS_POLICY };
    }
    const categorySet = new Set<string>(GATE_PASS_CATEGORIES);
    const cats = Array.isArray(parsed.mandatoryParentCategories)
      ? parsed.mandatoryParentCategories.filter(
          (c: unknown): c is string => typeof c === 'string' && categorySet.has(c)
        )
      : DEFAULT_GATE_PASS_POLICY.mandatoryParentCategories;

    const hours = Number(parsed.defaultValidityHours);
    return {
      mandatoryParentCategories: cats,
      allowEmergencyAdminOverride:
        typeof parsed.allowEmergencyAdminOverride === 'boolean'
          ? parsed.allowEmergencyAdminOverride
          : DEFAULT_GATE_PASS_POLICY.allowEmergencyAdminOverride,
      defaultValidityHours:
        Number.isFinite(hours) && hours >= 1 && hours <= 168
          ? Math.round(hours)
          : DEFAULT_GATE_PASS_POLICY.defaultValidityHours,
      notifyGuardiansOnDeparture:
        typeof parsed.notifyGuardiansOnDeparture === 'boolean'
          ? parsed.notifyGuardiansOnDeparture
          : DEFAULT_GATE_PASS_POLICY.notifyGuardiansOnDeparture,
      notifyGuardiansOnReturn:
        typeof parsed.notifyGuardiansOnReturn === 'boolean'
          ? parsed.notifyGuardiansOnReturn
          : DEFAULT_GATE_PASS_POLICY.notifyGuardiansOnReturn,
      notifyOnOverdue:
        typeof parsed.notifyOnOverdue === 'boolean'
          ? parsed.notifyOnOverdue
          : DEFAULT_GATE_PASS_POLICY.notifyOnOverdue,
    };
  } catch {
    return { ...DEFAULT_GATE_PASS_POLICY };
  }
}

export function isStudentOutStatus(status: string): boolean {
  return status === 'USED_FOR_DEPARTURE' || status === 'CHECKED_OUT';
}

export function isPendingStatus(status: string): boolean {
  return (
    status === 'PENDING' ||
    status === 'PENDING_PARENT_AUTHORIZATION' ||
    status === 'PENDING_SCHOOL_APPROVAL'
  );
}

export function isGatePassOverdue(
  pass: {
    status: string;
    expectsReturn: boolean;
    expectedReturnAt: Date | string | null;
    returnedAt: Date | string | null;
  },
  now = new Date()
): boolean {
  if (!isStudentOutStatus(pass.status) || pass.returnedAt) return false;
  if (!pass.expectsReturn || !pass.expectedReturnAt) return false;
  return new Date(pass.expectedReturnAt).getTime() < now.getTime();
}

export function formatOverdueMinutes(
  expectedReturnAt: Date | string | null,
  now = new Date()
): string | null {
  if (!expectedReturnAt) return null;
  const diffMs = now.getTime() - new Date(expectedReturnAt).getTime();
  if (diffMs <= 0) return null;
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h overdue`;
  if (hours > 0) return `${hours}h ${mins}m overdue`;
  return `${Math.max(1, mins)}m overdue`;
}
