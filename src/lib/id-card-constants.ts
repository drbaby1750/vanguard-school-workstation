export const ID_CARD_STATUSES = [
  'DRAFT',
  'GENERATED',
  'ACTIVE',
  'EXPIRED',
  'SUSPENDED',
  'REVOKED',
  'REPLACED',
] as const;

export type IdCardStatus = (typeof ID_CARD_STATUSES)[number];

export interface IdCardTemplateFieldsConfig {
  showLogo: boolean;
  showSession: boolean;
  showClassArm: boolean;
  showCategory: boolean;
  showDepartment: boolean;
  showDesignation: boolean;
  showIssueDate: boolean;
  showExpiryDate: boolean;
  showSchoolAddress: boolean;
  showQrOnFront: boolean;
}

export interface IdCardTemplateView {
  id: string;
  holderType: string;
  name: string;
  isDefault: boolean;
  schoolName: string;
  subtitle: string | null;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: string;
  photoPlacement: string;
  qrPlacement: string;
  fieldsConfig: IdCardTemplateFieldsConfig;
  backHeader: string;
  backFooterNote: string;
  showAuthoritySeal: boolean;
  authorityStampId: string | null;
  sealPlacement: string;
  updatedAt: string;
}

export const DEFAULT_STUDENT_FIELDS: IdCardTemplateFieldsConfig = {
  showLogo: true,
  showSession: true,
  showClassArm: true,
  showCategory: true,
  showDepartment: false,
  showDesignation: false,
  showIssueDate: true,
  showExpiryDate: true,
  showSchoolAddress: true,
  showQrOnFront: false,
};

export const DEFAULT_STAFF_FIELDS: IdCardTemplateFieldsConfig = {
  showLogo: true,
  showSession: false,
  showClassArm: false,
  showCategory: false,
  showDepartment: true,
  showDesignation: true,
  showIssueDate: true,
  showExpiryDate: true,
  showSchoolAddress: true,
  showQrOnFront: false,
};

export function parseTemplateFieldsConfig(
  raw: string | null | undefined,
  holderType: 'STUDENT' | 'STAFF'
): IdCardTemplateFieldsConfig {
  const fallback = holderType === 'STUDENT' ? DEFAULT_STUDENT_FIELDS : DEFAULT_STAFF_FIELDS;
  if (!raw) return { ...fallback };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...fallback };
    }
    return {
      showLogo: typeof parsed.showLogo === 'boolean' ? parsed.showLogo : fallback.showLogo,
      showSession:
        typeof parsed.showSession === 'boolean' ? parsed.showSession : fallback.showSession,
      showClassArm:
        typeof parsed.showClassArm === 'boolean' ? parsed.showClassArm : fallback.showClassArm,
      showCategory:
        typeof parsed.showCategory === 'boolean' ? parsed.showCategory : fallback.showCategory,
      showDepartment:
        typeof parsed.showDepartment === 'boolean'
          ? parsed.showDepartment
          : fallback.showDepartment,
      showDesignation:
        typeof parsed.showDesignation === 'boolean'
          ? parsed.showDesignation
          : fallback.showDesignation,
      showIssueDate:
        typeof parsed.showIssueDate === 'boolean' ? parsed.showIssueDate : fallback.showIssueDate,
      showExpiryDate:
        typeof parsed.showExpiryDate === 'boolean' ? parsed.showExpiryDate : fallback.showExpiryDate,
      showSchoolAddress:
        typeof parsed.showSchoolAddress === 'boolean'
          ? parsed.showSchoolAddress
          : fallback.showSchoolAddress,
      showQrOnFront:
        typeof parsed.showQrOnFront === 'boolean' ? parsed.showQrOnFront : fallback.showQrOnFront,
    };
  } catch {
    return { ...fallback };
  }
}

export function normalizeSchoolCode(schoolCode: string | null | undefined): string {
  const clean = (schoolCode || 'VSW').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  return clean || 'VSW';
}

export function parseClassFromArmLabel(armLabel: string): string {
  const trimmed = armLabel.trim();
  const match = /^([A-Za-z]+\s*\d+)/.exec(trimmed);
  return match ? match[1].replace(/\s+/g, ' ').trim().toUpperCase() : trimmed.toUpperCase();
}

export function deriveStaffIdentifier(
  staff: { id: string; staffCode?: string | null },
  schoolCode?: string | null
): string {
  if (staff.staffCode && staff.staffCode.trim()) {
    return staff.staffCode.trim().toUpperCase();
  }
  const code = normalizeSchoolCode(schoolCode);
  return `${code}-EMP-${staff.id.slice(-6).toUpperCase()}`;
}
