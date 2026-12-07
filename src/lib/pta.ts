import crypto from 'crypto';
import type { PermissionKey } from '@/lib/governance-catalog';
import { hasPermission } from '@/lib/governance-catalog';
import { prisma } from '@/lib/prisma';
import { MAX_MEDICAL_MEDIA_BYTES } from '@/lib/media-storage';

export const PTA_PERMISSION_KEYS: PermissionKey[] = [
  'VIEW_PTA_MEETINGS',
  'CREATE_PTA_MEETINGS',
  'EDIT_PTA_MEETINGS',
  'PUBLISH_PTA_INVITATIONS',
  'MANAGE_PTA_RSVPS',
  'RECORD_PTA_ATTENDANCE',
  'CREATE_PTA_MINUTES',
  'APPROVE_PTA_MINUTES',
  'PUBLISH_PTA_MINUTES',
  'MANAGE_PTA_RESOLUTIONS',
  'ASSIGN_PTA_ACTIONS',
  'UPDATE_PTA_ACTIONS',
  'VIEW_PTA_REPORTS',
  'EXPORT_PTA_RECORDS',
  'MANAGE_PTA_SETTINGS',
];

export interface PtaPermissionFlags {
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
}

export function getPtaPermissionFlags(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): PtaPermissionFlags {
  const canViewMeetings = hasPermission(session, 'VIEW_PTA_MEETINGS');
  const canCreateMeetings = hasPermission(session, 'CREATE_PTA_MEETINGS');
  const canEditMeetings = hasPermission(session, 'EDIT_PTA_MEETINGS');
  const canPublishInvitations = hasPermission(session, 'PUBLISH_PTA_INVITATIONS');
  const canManageRsvps = hasPermission(session, 'MANAGE_PTA_RSVPS');
  const canRecordAttendance = hasPermission(session, 'RECORD_PTA_ATTENDANCE');
  const canCreateMinutes = hasPermission(session, 'CREATE_PTA_MINUTES');
  const canApproveMinutes = hasPermission(session, 'APPROVE_PTA_MINUTES');
  const canPublishMinutes = hasPermission(session, 'PUBLISH_PTA_MINUTES');
  const canManageResolutions = hasPermission(session, 'MANAGE_PTA_RESOLUTIONS');
  const canAssignActions = hasPermission(session, 'ASSIGN_PTA_ACTIONS');
  const canUpdateActions = hasPermission(session, 'UPDATE_PTA_ACTIONS');
  const canViewReports = hasPermission(session, 'VIEW_PTA_REPORTS');
  const canExportRecords = hasPermission(session, 'EXPORT_PTA_RECORDS');
  const canManageSettings = hasPermission(session, 'MANAGE_PTA_SETTINGS');

  return {
    canViewMeetings,
    canCreateMeetings,
    canEditMeetings,
    canPublishInvitations,
    canManageRsvps,
    canRecordAttendance,
    canCreateMinutes,
    canApproveMinutes,
    canPublishMinutes,
    canManageResolutions,
    canAssignActions,
    canUpdateActions,
    canViewReports,
    canExportRecords,
    canManageSettings,
    hasAny:
      canViewMeetings ||
      canCreateMeetings ||
      canEditMeetings ||
      canPublishInvitations ||
      canManageRsvps ||
      canRecordAttendance ||
      canCreateMinutes ||
      canApproveMinutes ||
      canPublishMinutes ||
      canManageResolutions ||
      canAssignActions ||
      canUpdateActions ||
      canViewReports ||
      canExportRecords ||
      canManageSettings,
  };
}

export function hasAnyPtaPermission(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): boolean {
  return getPtaPermissionFlags(session).hasAny;
}

export interface PtaSettings {
  guardianInvitationPolicy: 'ALL_LINKED_GUARDIANS' | 'PRIMARY_GUARDIAN_ONLY';
  allowProxyRepresentative: boolean;
  allowPreMeetingQuestions: boolean;
  allowPostMeetingFeedback: boolean;
  autoNotifyActionAssignees: boolean;
  defaultChannels: Array<'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP'>;
  overdueReminderDaysBefore: number;
}

export const DEFAULT_PTA_SETTINGS: PtaSettings = {
  guardianInvitationPolicy: 'ALL_LINKED_GUARDIANS',
  allowProxyRepresentative: true,
  allowPreMeetingQuestions: true,
  allowPostMeetingFeedback: true,
  autoNotifyActionAssignees: true,
  defaultChannels: ['IN_APP'],
  overdueReminderDaysBefore: 2,
};

export function parsePtaSettings(raw: string | null | undefined): PtaSettings {
  if (!raw) return DEFAULT_PTA_SETTINGS;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PTA_SETTINGS;
    const validCh = new Set<'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP'>([
      'IN_APP',
      'EMAIL',
      'SMS',
      'WHATSAPP',
    ]);
    const channels = Array.isArray(parsed.defaultChannels)
      ? Array.from(
          new Set<'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP'>(
            parsed.defaultChannels.filter(
              (c: unknown): c is 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP' =>
                typeof c === 'string' && validCh.has(c as 'IN_APP')
            )
          )
        )
      : DEFAULT_PTA_SETTINGS.defaultChannels;

    const remDays = Number(parsed.overdueReminderDaysBefore);
    return {
      guardianInvitationPolicy:
        parsed.guardianInvitationPolicy === 'PRIMARY_GUARDIAN_ONLY'
          ? 'PRIMARY_GUARDIAN_ONLY'
          : 'ALL_LINKED_GUARDIANS',
      allowProxyRepresentative:
        typeof parsed.allowProxyRepresentative === 'boolean'
          ? parsed.allowProxyRepresentative
          : DEFAULT_PTA_SETTINGS.allowProxyRepresentative,
      allowPreMeetingQuestions:
        typeof parsed.allowPreMeetingQuestions === 'boolean'
          ? parsed.allowPreMeetingQuestions
          : DEFAULT_PTA_SETTINGS.allowPreMeetingQuestions,
      allowPostMeetingFeedback:
        typeof parsed.allowPostMeetingFeedback === 'boolean'
          ? parsed.allowPostMeetingFeedback
          : DEFAULT_PTA_SETTINGS.allowPostMeetingFeedback,
      autoNotifyActionAssignees:
        typeof parsed.autoNotifyActionAssignees === 'boolean'
          ? parsed.autoNotifyActionAssignees
          : DEFAULT_PTA_SETTINGS.autoNotifyActionAssignees,
      defaultChannels: channels.length > 0 ? channels : ['IN_APP'],
      overdueReminderDaysBefore:
        Number.isInteger(remDays) && remDays >= 0 && remDays <= 14
          ? remDays
          : DEFAULT_PTA_SETTINGS.overdueReminderDaysBefore,
    };
  } catch {
    return DEFAULT_PTA_SETTINGS;
  }
}

export type PtaChannel = 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';

export interface PtaChannelCapability {
  channel: PtaChannel;
  label: string;
  configured: boolean;
  supportsDeliveryReceipts: boolean;
  note: string;
}

export function getPtaChannelCapabilities(): PtaChannelCapability[] {
  const emailConfigured = Boolean(
    process.env.SMTP_HOST?.trim() || process.env.RESEND_API_KEY?.trim()
  );
  const smsConfigured = Boolean(
    process.env.SMS_API_KEY?.trim() ||
      process.env.TERMII_API_KEY?.trim() ||
      process.env.TWILIO_ACCOUNT_SID?.trim()
  );
  const whatsappConfigured = Boolean(
    process.env.WHATSAPP_API_TOKEN?.trim() || process.env.WHATSAPP_CLOUD_TOKEN?.trim()
  );

  return [
    {
      channel: 'IN_APP',
      label: 'In-App Parent/Staff Inbox & Notification Bell',
      configured: true,
      supportsDeliveryReceipts: true,
      note: 'Live — sends authenticated DirectMessage records; delivery confirmed when opened/read.',
    },
    {
      channel: 'EMAIL',
      label: 'External Email Delivery',
      configured: emailConfigured,
      supportsDeliveryReceipts: false,
      note: emailConfigured
        ? 'Provider env variables present (requires external transport webhook confirmation).'
        : 'Requires SMTP_HOST / RESEND_API_KEY configuration in hosting environment.',
    },
    {
      channel: 'SMS',
      label: 'External SMS Gateway',
      configured: smsConfigured,
      supportsDeliveryReceipts: false,
      note: smsConfigured
        ? 'Gateway env variables present.'
        : 'Requires TERMII_API_KEY / SMS_API_KEY / TWILIO_ACCOUNT_SID configuration.',
    },
    {
      channel: 'WHATSAPP',
      label: 'WhatsApp Business Cloud',
      configured: whatsappConfigured,
      supportsDeliveryReceipts: false,
      note: whatsappConfigured
        ? 'WhatsApp Business credentials present.'
        : 'Not authorised/configured in this deployment.',
    },
  ];
}

export const PTA_MEETING_CATEGORIES = [
  'GENERAL_PTA',
  'CLASS_SPECIFIC',
  'EMERGENCY',
  'ACADEMIC_PROGRESS',
  'SPECIAL',
  'OTHER',
] as const;

export const PTA_MEETING_FORMATS = ['IN_PERSON', 'VIRTUAL', 'HYBRID'] as const;

export const PTA_MEETING_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'PUBLISHED',
  'RESCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;

export const PTA_RSVP_STATUSES = [
  'INVITED',
  'DELIVERED',
  'ATTENDING',
  'NOT_ATTENDING',
  'NO_RESPONSE',
  'CANCELLED',
] as const;

export const PTA_ATTENDANCE_STATUSES = [
  'PRESENT',
  'LATE',
  'ABSENT',
  'EXCUSED',
] as const;

export const PTA_RESOLUTION_STATUSES = [
  'PROPOSED',
  'APPROVED',
  'REJECTED',
  'IN_PROGRESS',
  'COMPLETED',
  'DEFERRED',
  'CANCELLED',
] as const;

export const PTA_ACTION_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'OVERDUE',
  'CANCELLED',
] as const;

export const PTA_ACTION_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

export function isPtaActionOverdue(
  action: { status: string; dueDate: Date; completedAt: Date | null },
  now: Date = new Date()
): boolean {
  if (action.completedAt || action.status === 'COMPLETED' || action.status === 'CANCELLED') {
    return false;
  }
  return action.dueDate.getTime() < now.getTime();
}

export async function allocatePtaMeetingCode(
  schoolId: string,
  schoolCode: string
): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.ptaMeeting.count({ where: { schoolId } });
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seq = String(count + 1).padStart(3, '0');
  return `${schoolCode || 'VSW'}-PTA-${year}-${seq}-${rand}`;
}

export async function allocatePtaResolutionCode(
  schoolId: string,
  schoolCode: string
): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.ptaResolution.count({ where: { schoolId } });
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seq = String(count + 1).padStart(3, '0');
  return `RES-${schoolCode || 'VSW'}-${year}-${seq}-${rand}`;
}

const PTA_ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const PTA_EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

export function validatePtaAttachmentFile(
  mimeType: string,
  sizeBytes: number,
  bytes: Buffer
): { valid: true } | { valid: false; error: string } {
  if (!PTA_ALLOWED_DOC_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: 'Unsupported PTA attachment type. Allowed: PDF, DOCX, PNG, JPEG, WebP, CSV, or TXT.',
    };
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_MEDICAL_MEDIA_BYTES) {
    return {
      valid: false,
      error: 'PTA attachment size must be between 1 byte and 10 MB.',
    };
  }
  if (mimeType === 'application/pdf') {
    if (bytes.subarray(0, 4).toString('ascii') !== '%PDF') {
      return { valid: false, error: 'Invalid PDF file header.' };
    }
  } else if (mimeType === 'image/jpeg') {
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return { valid: false, error: 'Invalid JPEG header.' };
    }
  } else if (mimeType === 'image/png') {
    if (
      bytes.length < 4 ||
      bytes[0] !== 0x89 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x4e ||
      bytes[3] !== 0x47
    ) {
      return { valid: false, error: 'Invalid PNG header.' };
    }
  } else if (mimeType === 'image/webp') {
    if (
      bytes.length < 12 ||
      bytes.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      bytes.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return { valid: false, error: 'Invalid WebP header.' };
    }
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    if (bytes.length < 2 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      return { valid: false, error: 'Invalid DOCX document signature.' };
    }
  }
  return { valid: true };
}

export function buildPtaAttachmentKey(
  schoolId: string,
  meetingId: string,
  mimeType: string
): string {
  const ext = PTA_EXT_BY_MIME[mimeType] || 'bin';
  return `pta/${schoolId}/${meetingId}/${crypto.randomUUID()}.${ext}`;
}
