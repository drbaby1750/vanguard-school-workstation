import type { PermissionKey } from '@/lib/governance-catalog';
import { hasPermission } from '@/lib/governance-catalog';
import { prisma } from '@/lib/prisma';

export type BirthdayDbClient = Pick<
  typeof prisma,
  'birthdayMessageTemplate' | 'birthdayCardTemplate'
>;

export const BIRTHDAY_PERMISSION_KEYS: PermissionKey[] = [
  'VIEW_BIRTHDAYS',
  'MANAGE_BIRTHDAY_TEMPLATES',
  'GENERATE_BIRTHDAY_CARDS',
  'APPROVE_BIRTHDAY_MESSAGES',
  'SCHEDULE_BIRTHDAY_MESSAGES',
  'SEND_BIRTHDAY_MESSAGES',
  'VIEW_BIRTHDAY_HISTORY',
  'MANAGE_BIRTHDAY_SETTINGS',
];

export interface BirthdayPermissionFlags {
  canView: boolean;
  canManageTemplates: boolean;
  canGenerateCards: boolean;
  canApproveMessages: boolean;
  canScheduleMessages: boolean;
  canSendMessages: boolean;
  canViewHistory: boolean;
  canManageSettings: boolean;
  hasAny: boolean;
}

export function getBirthdayPermissionFlags(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): BirthdayPermissionFlags {
  const canView = hasPermission(session, 'VIEW_BIRTHDAYS');
  const canManageTemplates = hasPermission(session, 'MANAGE_BIRTHDAY_TEMPLATES');
  const canGenerateCards = hasPermission(session, 'GENERATE_BIRTHDAY_CARDS');
  const canApproveMessages = hasPermission(session, 'APPROVE_BIRTHDAY_MESSAGES');
  const canScheduleMessages = hasPermission(session, 'SCHEDULE_BIRTHDAY_MESSAGES');
  const canSendMessages = hasPermission(session, 'SEND_BIRTHDAY_MESSAGES');
  const canViewHistory = hasPermission(session, 'VIEW_BIRTHDAY_HISTORY');
  const canManageSettings = hasPermission(session, 'MANAGE_BIRTHDAY_SETTINGS');

  return {
    canView,
    canManageTemplates,
    canGenerateCards,
    canApproveMessages,
    canScheduleMessages,
    canSendMessages,
    canViewHistory,
    canManageSettings,
    hasAny:
      canView ||
      canManageTemplates ||
      canGenerateCards ||
      canApproveMessages ||
      canScheduleMessages ||
      canSendMessages ||
      canViewHistory ||
      canManageSettings,
  };
}

export function hasAnyBirthdayPermission(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): boolean {
  return getBirthdayPermissionFlags(session).hasAny;
}

export type BirthdayChannel = 'IN_APP' | 'ANNOUNCEMENT' | 'EMAIL' | 'SMS' | 'WHATSAPP';

export interface BirthdayChannelStatus {
  channel: BirthdayChannel;
  label: string;
  configured: boolean;
  requiresExternalSetup: boolean;
  statusNote: string;
}

export function getBirthdayChannelStatuses(): BirthdayChannelStatus[] {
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
      label: 'In-App Notification & Direct Message',
      configured: true,
      requiresExternalSetup: false,
      statusNote: 'Live — delivers directly to user inbox and Notification Bell.',
    },
    {
      channel: 'ANNOUNCEMENT',
      label: 'Internal Birthday Announcement',
      configured: true,
      requiresExternalSetup: false,
      statusNote: 'Live — publishes to authorised school dashboards and noticeboard.',
    },
    {
      channel: 'EMAIL',
      label: 'External Email Delivery',
      configured: emailConfigured,
      requiresExternalSetup: true,
      statusNote: emailConfigured
        ? 'External email provider credentials detected.'
        : 'Requires SMTP_HOST or RESEND_API_KEY configuration in hosting environment.',
    },
    {
      channel: 'SMS',
      label: 'External SMS Gateway',
      configured: smsConfigured,
      requiresExternalSetup: true,
      statusNote: smsConfigured
        ? 'External SMS gateway credentials detected.'
        : 'Requires TERMII_API_KEY / SMS_API_KEY / TWILIO_ACCOUNT_SID configuration.',
    },
    {
      channel: 'WHATSAPP',
      label: 'WhatsApp Business Cloud',
      configured: whatsappConfigured,
      requiresExternalSetup: true,
      statusNote: whatsappConfigured
        ? 'WhatsApp Business API credentials detected.'
        : 'Not authorised/configured (requires approved WHATSAPP_CLOUD_TOKEN).',
    },
  ];
}

export interface BirthdaySettings {
  timezone: string;
  leapYearRule: 'FEB_28' | 'MAR_01';
  reminderDaysBefore: number[];
  autoDetectEnabled: boolean;
  autoApproveStudentMessages: boolean;
  autoApproveStaffMessages: boolean;
  autoSendInAppNotifications: boolean;
  enabledChannels: BirthdayChannel[];
  requireGuardianPreferenceForStudents: boolean;
  includeInactiveStudents: boolean;
  includeFormerStaff: boolean;
  studentPrivacyMode: 'MONTH_DAY_ONLY' | 'FIRST_NAME_ONLY';
  announcementVisibility: {
    adminDashboard: boolean;
    staffDashboard: boolean;
    parentDashboard: boolean;
    noticeboard: boolean;
  };
  announcementAutoPublish: boolean;
  cronHourLocal: number;
  defaultSignatoryName: string;
  defaultSignatoryTitle: string;
}

export const DEFAULT_BIRTHDAY_SETTINGS: BirthdaySettings = {
  timezone: 'Africa/Lagos',
  leapYearRule: 'FEB_28',
  reminderDaysBefore: [7, 3, 1, 0],
  autoDetectEnabled: true,
  autoApproveStudentMessages: false,
  autoApproveStaffMessages: false,
  autoSendInAppNotifications: true,
  enabledChannels: ['IN_APP', 'ANNOUNCEMENT'],
  requireGuardianPreferenceForStudents: true,
  includeInactiveStudents: false,
  includeFormerStaff: false,
  studentPrivacyMode: 'MONTH_DAY_ONLY',
  announcementVisibility: {
    adminDashboard: true,
    staffDashboard: true,
    parentDashboard: true,
    noticeboard: false,
  },
  announcementAutoPublish: false,
  cronHourLocal: 7,
  defaultSignatoryName: 'Office of the Principal',
  defaultSignatoryTitle: 'Principal / Head of School',
};

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function parseBirthdaySettings(raw: string | null | undefined): BirthdaySettings {
  if (!raw) return DEFAULT_BIRTHDAY_SETTINGS;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_BIRTHDAY_SETTINGS;
    const validChannels = new Set<BirthdayChannel>([
      'IN_APP',
      'ANNOUNCEMENT',
      'EMAIL',
      'SMS',
      'WHATSAPP',
    ]);
    const tz =
      typeof parsed.timezone === 'string' && isValidTimeZone(parsed.timezone.trim())
        ? parsed.timezone.trim()
        : DEFAULT_BIRTHDAY_SETTINGS.timezone;
    const offsets = Array.isArray(parsed.reminderDaysBefore)
      ? Array.from(
          new Set<number>(
            parsed.reminderDaysBefore
              .map((n: unknown) => Number(n))
              .filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 30)
          )
        ).sort((a, b) => b - a)
      : DEFAULT_BIRTHDAY_SETTINGS.reminderDaysBefore;
    const channels = Array.isArray(parsed.enabledChannels)
      ? Array.from(
          new Set<BirthdayChannel>(
            parsed.enabledChannels.filter(
              (c: unknown): c is BirthdayChannel =>
                typeof c === 'string' && validChannels.has(c as BirthdayChannel)
            )
          )
        )
      : DEFAULT_BIRTHDAY_SETTINGS.enabledChannels;
    const vis =
      parsed.announcementVisibility && typeof parsed.announcementVisibility === 'object'
        ? parsed.announcementVisibility
        : {};
    const hourRaw = Number(parsed.cronHourLocal);

    return {
      timezone: tz,
      leapYearRule: parsed.leapYearRule === 'MAR_01' ? 'MAR_01' : 'FEB_28',
      reminderDaysBefore: offsets.length > 0 ? offsets : [0],
      autoDetectEnabled:
        typeof parsed.autoDetectEnabled === 'boolean'
          ? parsed.autoDetectEnabled
          : DEFAULT_BIRTHDAY_SETTINGS.autoDetectEnabled,
      autoApproveStudentMessages:
        typeof parsed.autoApproveStudentMessages === 'boolean'
          ? parsed.autoApproveStudentMessages
          : DEFAULT_BIRTHDAY_SETTINGS.autoApproveStudentMessages,
      autoApproveStaffMessages:
        typeof parsed.autoApproveStaffMessages === 'boolean'
          ? parsed.autoApproveStaffMessages
          : DEFAULT_BIRTHDAY_SETTINGS.autoApproveStaffMessages,
      autoSendInAppNotifications:
        typeof parsed.autoSendInAppNotifications === 'boolean'
          ? parsed.autoSendInAppNotifications
          : DEFAULT_BIRTHDAY_SETTINGS.autoSendInAppNotifications,
      enabledChannels: channels.length > 0 ? channels : ['IN_APP'],
      requireGuardianPreferenceForStudents:
        typeof parsed.requireGuardianPreferenceForStudents === 'boolean'
          ? parsed.requireGuardianPreferenceForStudents
          : DEFAULT_BIRTHDAY_SETTINGS.requireGuardianPreferenceForStudents,
      includeInactiveStudents:
        typeof parsed.includeInactiveStudents === 'boolean'
          ? parsed.includeInactiveStudents
          : DEFAULT_BIRTHDAY_SETTINGS.includeInactiveStudents,
      includeFormerStaff:
        typeof parsed.includeFormerStaff === 'boolean'
          ? parsed.includeFormerStaff
          : DEFAULT_BIRTHDAY_SETTINGS.includeFormerStaff,
      studentPrivacyMode:
        parsed.studentPrivacyMode === 'FIRST_NAME_ONLY' ? 'FIRST_NAME_ONLY' : 'MONTH_DAY_ONLY',
      announcementVisibility: {
        adminDashboard:
          typeof vis.adminDashboard === 'boolean'
            ? vis.adminDashboard
            : DEFAULT_BIRTHDAY_SETTINGS.announcementVisibility.adminDashboard,
        staffDashboard:
          typeof vis.staffDashboard === 'boolean'
            ? vis.staffDashboard
            : DEFAULT_BIRTHDAY_SETTINGS.announcementVisibility.staffDashboard,
        parentDashboard:
          typeof vis.parentDashboard === 'boolean'
            ? vis.parentDashboard
            : DEFAULT_BIRTHDAY_SETTINGS.announcementVisibility.parentDashboard,
        noticeboard:
          typeof vis.noticeboard === 'boolean'
            ? vis.noticeboard
            : DEFAULT_BIRTHDAY_SETTINGS.announcementVisibility.noticeboard,
      },
      announcementAutoPublish:
        typeof parsed.announcementAutoPublish === 'boolean'
          ? parsed.announcementAutoPublish
          : DEFAULT_BIRTHDAY_SETTINGS.announcementAutoPublish,
      cronHourLocal:
        Number.isInteger(hourRaw) && hourRaw >= 0 && hourRaw <= 23
          ? hourRaw
          : DEFAULT_BIRTHDAY_SETTINGS.cronHourLocal,
      defaultSignatoryName:
        typeof parsed.defaultSignatoryName === 'string' && parsed.defaultSignatoryName.trim()
          ? parsed.defaultSignatoryName.trim().slice(0, 80)
          : DEFAULT_BIRTHDAY_SETTINGS.defaultSignatoryName,
      defaultSignatoryTitle:
        typeof parsed.defaultSignatoryTitle === 'string' && parsed.defaultSignatoryTitle.trim()
          ? parsed.defaultSignatoryTitle.trim().slice(0, 80)
          : DEFAULT_BIRTHDAY_SETTINGS.defaultSignatoryTitle,
    };
  } catch {
    return DEFAULT_BIRTHDAY_SETTINGS;
  }
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getZonedDateParts(
  timeZone: string,
  referenceDate: Date = new Date()
): { year: number; month: number; day: number; hour: number; dateKey: string } {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'Africa/Lagos';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(referenceDate);
  const getNum = (type: string, fallback: number) => {
    const val = Number(parts.find((p) => p.type === type)?.value);
    return Number.isFinite(val) ? val : fallback;
  };
  const year = getNum('year', referenceDate.getUTCFullYear());
  const month = getNum('month', referenceDate.getUTCMonth() + 1);
  const day = getNum('day', referenceDate.getUTCDate());
  let hour = getNum('hour', referenceDate.getUTCHours());
  if (hour === 24) hour = 0;

  return {
    year,
    month,
    day,
    hour,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export type DobValidityStatus = 'VALID' | 'MISSING_DOB' | 'INVALID_DOB';

export interface ParsedDobInfo {
  status: DobValidityStatus;
  birthMonth: number | null;
  birthDay: number | null;
  isLeapDay: boolean;
  birthdayLabel: string | null;
}

export function extractSafeDobParts(
  dob: Date | null | undefined,
  currentYear: number
): ParsedDobInfo {
  if (!dob) {
    return {
      status: 'MISSING_DOB',
      birthMonth: null,
      birthDay: null,
      isLeapDay: false,
      birthdayLabel: null,
    };
  }
  if (Number.isNaN(dob.getTime())) {
    return {
      status: 'INVALID_DOB',
      birthMonth: null,
      birthDay: null,
      isLeapDay: false,
      birthdayLabel: null,
    };
  }
  const y = dob.getUTCFullYear();
  const m = dob.getUTCMonth() + 1;
  const d = dob.getUTCDate();
  if (y < 1920 || y > currentYear || m < 1 || m > 12 || d < 1 || d > 31) {
    return {
      status: 'INVALID_DOB',
      birthMonth: null,
      birthDay: null,
      isLeapDay: false,
      birthdayLabel: null,
    };
  }

  return {
    status: 'VALID',
    birthMonth: m,
    birthDay: d,
    isLeapDay: m === 2 && d === 29,
    birthdayLabel: `${String(d).padStart(2, '0')} ${MONTH_SHORT[m - 1]}`,
  };
}

export interface BirthdayOccurrence {
  celebrationYear: number;
  observedMonth: number;
  observedDay: number;
  observedDateKey: string;
  observedLabel: string;
  daysUntil: number;
  isToday: boolean;
  isThisWeek: boolean;
  isThisMonth: boolean;
  isLeapAdjusted: boolean;
}

function resolveObservedMonthDayForYear(
  birthMonth: number,
  birthDay: number,
  targetYear: number,
  leapYearRule: 'FEB_28' | 'MAR_01'
): { month: number; day: number; leapAdjusted: boolean } {
  if (birthMonth === 2 && birthDay === 29 && !isLeapYear(targetYear)) {
    return leapYearRule === 'MAR_01'
      ? { month: 3, day: 1, leapAdjusted: true }
      : { month: 2, day: 28, leapAdjusted: true };
  }
  return { month: birthMonth, day: birthDay, leapAdjusted: false };
}

export function computeBirthdayOccurrence(
  dob: { birthMonth: number; birthDay: number },
  todayParts: { year: number; month: number; day: number },
  leapYearRule: 'FEB_28' | 'MAR_01'
): BirthdayOccurrence {
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day);
  let targetYear = todayParts.year;
  let resolved = resolveObservedMonthDayForYear(
    dob.birthMonth,
    dob.birthDay,
    targetYear,
    leapYearRule
  );
  let targetUtc = Date.UTC(targetYear, resolved.month - 1, resolved.day);

  if (targetUtc < todayUtc) {
    targetYear += 1;
    resolved = resolveObservedMonthDayForYear(
      dob.birthMonth,
      dob.birthDay,
      targetYear,
      leapYearRule
    );
    targetUtc = Date.UTC(targetYear, resolved.month - 1, resolved.day);
  }

  const daysUntil = Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
  const observedDateKey = `${targetYear}-${String(resolved.month).padStart(2, '0')}-${String(
    resolved.day
  ).padStart(2, '0')}`;
  const observedLabel = resolved.leapAdjusted
    ? `${String(resolved.day).padStart(2, '0')} ${MONTH_SHORT[resolved.month - 1]} (Feb 29 Leap)`
    : `${String(resolved.day).padStart(2, '0')} ${MONTH_SHORT[resolved.month - 1]}`;

  return {
    celebrationYear: targetYear,
    observedMonth: resolved.month,
    observedDay: resolved.day,
    observedDateKey,
    observedLabel,
    daysUntil,
    isToday: daysUntil === 0,
    isThisWeek: daysUntil >= 0 && daysUntil <= 7,
    isThisMonth: resolved.month === todayParts.month,
    isLeapAdjusted: resolved.leapAdjusted,
  };
}

export interface BirthdayPlaceholderValues {
  firstName: string;
  fullName: string;
  classLabel?: string | null;
  department?: string | null;
  position?: string | null;
  birthdayDate: string;
  schoolName: string;
}

export function renderBirthdayTemplate(
  subjectTemplate: string,
  bodyTemplate: string,
  vars: BirthdayPlaceholderValues
): { subject: string; body: string; unresolvedTokens: string[] } {
  const replacements: Record<string, string> = {
    firstName: vars.firstName?.trim() || 'Celebrant',
    fullName: vars.fullName?.trim() || 'School Member',
    class: vars.classLabel?.trim() || 'School Community',
    department: vars.department?.trim() || 'School Team',
    position: vars.position?.trim() || 'Member',
    birthdayDate: vars.birthdayDate?.trim() || 'Today',
    schoolName: vars.schoolName?.trim() || 'Pearlville Secondary School',
  };

  const replaceText = (input: string) =>
    input.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, token: string) => {
      if (Object.prototype.hasOwnProperty.call(replacements, token)) {
        return replacements[token];
      }
      return match;
    });

  const subject = replaceText(subjectTemplate).trim();
  const body = replaceText(bodyTemplate).trim();
  const unresolvedTokens = Array.from(
    new Set([
      ...(subject.match(/\{\{[^}]+\}\}/g) ?? []),
      ...(body.match(/\{\{[^}]+\}\}/g) ?? []),
    ])
  );

  return { subject, body, unresolvedTokens };
}

export function findUnresolvedPlaceholders(text: string): string[] {
  return Array.from(new Set(text.match(/\{\{[^}]+\}\}/g) ?? []));
}

export function buildBirthdayDedupeKey(parts: {
  schoolId: string;
  celebrationYear: number;
  personType: 'STUDENT' | 'STAFF';
  personId: string;
  reminderType: 'DAY_OF' | 'UPCOMING_REMINDER' | 'MANUAL';
  offsetDays: number;
  channel: BirthdayChannel;
  recipientKey: string;
  manualNonce?: string;
}): string {
  const base = [
    parts.schoolId,
    String(parts.celebrationYear),
    parts.personType,
    parts.personId,
    parts.reminderType,
    String(parts.offsetDays),
    parts.channel,
    parts.recipientKey,
  ].join(':');
  return parts.manualNonce ? `${base}:${parts.manualNonce}` : base;
}

export const SYSTEM_MESSAGE_TEMPLATES: Array<{
  name: string;
  category: 'STUDENT' | 'TEACHER' | 'NON_TEACHING' | 'SCHOOL_ANNOUNCEMENT';
  subject: string;
  body: string;
  isDefault?: boolean;
}> = [
  {
    name: 'Student Warm Milestone Wish',
    category: 'STUDENT',
    isDefault: true,
    subject: 'Happy Birthday, {{firstName}}! — {{schoolName}}',
    body: 'Warm birthday wishes to {{fullName}} of {{class}} on {{birthdayDate}}! From all of us at {{schoolName}}, we celebrate your curiosity, character, and growth. May this new year bring joyful learning, confidence, and bright achievements.',
  },
  {
    name: 'Student Honour & Growth Greeting',
    category: 'STUDENT',
    isDefault: false,
    subject: 'Celebrating {{firstName}} on Your Birthday!',
    body: 'Happy Birthday {{firstName}}! Your teachers and school family in {{class}} at {{schoolName}} appreciate the kindness and dedication you bring every day. Wishing you a wonderful celebration on {{birthdayDate}} and a successful academic year ahead.',
  },
  {
    name: 'Parent-Facing Student Birthday Note',
    category: 'STUDENT',
    isDefault: false,
    subject: 'Birthday Greetings for {{firstName}} ({{class}})',
    body: 'Dear Family, {{schoolName}} joyfully celebrates {{fullName}} ({{class}}) on {{birthdayDate}}. Thank you for partnering with us in nurturing excellence and good character. Wishing {{firstName}} a happy and blessed new year!',
  },
  {
    name: 'Teacher Appreciation Birthday Note',
    category: 'TEACHER',
    isDefault: true,
    subject: 'Happy Birthday, {{fullName}} — Thank You for Inspiring Excellence',
    body: 'Happy Birthday to {{fullName}} ({{position}}, {{department}}) on {{birthdayDate}}! Everyone at {{schoolName}} is grateful for your commitment, mentorship, and patience in shaping our students. Wishing you good health, peace, and continued fulfilment.',
  },
  {
    name: 'Faculty Colleague Celebration',
    category: 'TEACHER',
    isDefault: false,
    subject: 'Warm Birthday Wishes to {{firstName}} ({{department}})',
    body: 'Sending warm birthday greetings to {{fullName}} on {{birthdayDate}}. Your passion in the classroom enriches {{schoolName}} every single day. Enjoy a restful, joyful celebration!',
  },
  {
    name: 'Non-Teaching Staff Appreciation Tribute',
    category: 'NON_TEACHING',
    isDefault: true,
    subject: 'Happy Birthday, {{fullName}} — {{schoolName}} Appreciates You',
    body: 'Warmest birthday wishes to {{fullName}} ({{position}}, {{department}}) on {{birthdayDate}}! Thank you for the steady care, reliability, and service that keeps {{schoolName}} running smoothly for our learners and staff every day.',
  },
  {
    name: 'Support Team Milestone Wish',
    category: 'NON_TEACHING',
    isDefault: false,
    subject: 'Celebrating {{firstName}} on {{birthdayDate}}!',
    body: 'Happy Birthday {{firstName}}! Our entire {{schoolName}} community thanks you for your dedication in {{department}}. Wishing you joy, good health, and a wonderful new chapter.',
  },
  {
    name: 'School-Wide Birthday Spotlight',
    category: 'SCHOOL_ANNOUNCEMENT',
    isDefault: true,
    subject: '{{schoolName}} Birthday Celebrations — {{birthdayDate}}',
    body: 'Join {{schoolName}} in wishing our birthday celebrants a joyful day on {{birthdayDate}}! We celebrate the students and staff marking their birthdays with us and wish them happiness and excellence.',
  },
];

export const SYSTEM_CARD_TEMPLATES: Array<{
  name: string;
  audience: 'STUDENT' | 'STAFF';
  themeKey: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily: 'SERIF' | 'SANS' | 'DISPLAY';
  photoPlacement: 'TOP_CENTER' | 'LEFT_FRAME' | 'CIRCLE_CENTER';
  mottoOrBadge: string;
  defaultSignatory: string;
  isDefault: boolean;
}> = [
  {
    name: 'Pearlville Royal Student Keepsake',
    audience: 'STUDENT',
    themeKey: 'VANGUARD_ROYAL',
    primaryColor: '#0d3091',
    accentColor: '#d97706',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    fontFamily: 'SERIF',
    photoPlacement: 'TOP_CENTER',
    mottoOrBadge: 'SCHOLAR & CHARACTER CELEBRATION',
    defaultSignatory: 'Office of the Principal',
    isDefault: true,
  },
  {
    name: 'Emerald Honour Student Card',
    audience: 'STUDENT',
    themeKey: 'EMERALD_HONOUR',
    primaryColor: '#065f46',
    accentColor: '#f59e0b',
    backgroundColor: '#f8fafc',
    textColor: '#0f172a',
    fontFamily: 'SANS',
    photoPlacement: 'CIRCLE_CENTER',
    mottoOrBadge: 'YOUNG SCHOLARS MILESTONE',
    defaultSignatory: 'Pastoral & Student Life Office',
    isDefault: false,
  },
  {
    name: 'Pearlville Royal Staff Recognition',
    audience: 'STAFF',
    themeKey: 'VANGUARD_ROYAL',
    primaryColor: '#0d3091',
    accentColor: '#b45309',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    fontFamily: 'SERIF',
    photoPlacement: 'LEFT_FRAME',
    mottoOrBadge: 'FACULTY & STAFF APPRECIATION',
    defaultSignatory: 'Management & School Leadership',
    isDefault: true,
  },
  {
    name: 'Gold Crest Faculty Tribute',
    audience: 'STAFF',
    themeKey: 'GOLD_CELEBRATION',
    primaryColor: '#1e293b',
    accentColor: '#d97706',
    backgroundColor: '#fffbeb',
    textColor: '#0f172a',
    fontFamily: 'SERIF',
    photoPlacement: 'CIRCLE_CENTER',
    mottoOrBadge: 'EXCELLENCE IN SERVICE',
    defaultSignatory: 'Office of the Principal',
    isDefault: false,
  },
];

export async function ensureDefaultBirthdayTemplates(
  db: BirthdayDbClient,
  schoolId: string
): Promise<void> {
  const [msgCount, cardTplCount] = await Promise.all([
    db.birthdayMessageTemplate.count({ where: { schoolId } }),
    db.birthdayCardTemplate.count({ where: { schoolId } }),
  ]);

  if (msgCount === 0) {
    await db.birthdayMessageTemplate.createMany({
      data: SYSTEM_MESSAGE_TEMPLATES.map((t) => ({
        schoolId,
        name: t.name,
        category: t.category,
        subject: t.subject,
        body: t.body,
        isDefault: Boolean(t.isDefault),
        isSystem: true,
        active: true,
      })),
    });
  }

  if (cardTplCount === 0) {
    await db.birthdayCardTemplate.createMany({
      data: SYSTEM_CARD_TEMPLATES.map((t) => ({
        schoolId,
        name: t.name,
        audience: t.audience,
        themeKey: t.themeKey,
        primaryColor: t.primaryColor,
        accentColor: t.accentColor,
        backgroundColor: t.backgroundColor,
        textColor: t.textColor,
        fontFamily: t.fontFamily,
        photoPlacement: t.photoPlacement,
        mottoOrBadge: t.mottoOrBadge,
        defaultSignatory: t.defaultSignatory,
        isDefault: t.isDefault,
      })),
    });
  }
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxCharsPerLine);
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function buildBirthdayCardSvg(params: {
  schoolName: string;
  officialSchoolName?: string | null;
  schoolCode: string;
  recipientName: string;
  subtitle: string;
  headline: string;
  messageText: string;
  birthdayLabel: string;
  signatoryName: string;
  signatoryTitle: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  mottoOrBadge?: string;
  sealDataUrl?: string | null;
  sealOpacity?: number;
}): string {
  const safeHex = (hex: string, fallback: string) =>
    /^#[0-9a-fA-F]{3,8}$/.test(hex.trim()) ? hex.trim() : fallback;
  const primary = safeHex(params.primaryColor, '#0d3091');
  const accent = safeHex(params.accentColor, '#d97706');
  const bg = safeHex(params.backgroundColor, '#ffffff');
  const ink = safeHex(params.textColor, '#0f172a');

  const headerTitle = params.officialSchoolName?.trim() || params.schoolName;
  const headerFontSize = headerTitle.length > 36 ? 17 : headerTitle.length > 28 ? 19 : 22;

  const safeSealUrl =
    params.sealDataUrl &&
    /^data:image\/(png|jpeg|jpg|webp|svg\+xml);/i.test(params.sealDataUrl) &&
    !params.sealDataUrl.includes('"')
      ? params.sealDataUrl
      : null;
  const safeSealOpacity =
    typeof params.sealOpacity === 'number'
      ? Math.min(1, Math.max(0.2, params.sealOpacity))
      : 0.88;

  const lines = wrapLines(params.messageText, 64, 5);
  const bodyTspans = lines
    .map(
      (line, idx) =>
        `<tspan x="400" dy="${idx === 0 ? 0 : 28}">${escapeXml(line)}</tspan>`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560">
  <rect width="800" height="560" rx="20" fill="${bg}" />
  <rect x="16" y="16" width="768" height="528" rx="16" fill="none" stroke="${primary}" stroke-width="4" />
  <rect x="26" y="26" width="748" height="508" rx="12" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="6 4" />
  <rect x="16" y="16" width="768" height="96" rx="16" fill="${primary}" />
  <rect x="16" y="96" width="768" height="16" fill="${primary}" />
  <rect x="16" y="110" width="768" height="5" fill="${accent}" />
  <circle cx="84" cy="64" r="28" fill="${accent}" />
  <text x="84" y="71" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#ffffff">${escapeXml(params.schoolCode || 'VSW')}</text>
  <text x="400" y="56" text-anchor="middle" font-family="Georgia, serif" font-size="${headerFontSize}" font-weight="bold" fill="#ffffff">${escapeXml(headerTitle)}</text>
  <text x="400" y="84" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" letter-spacing="2.5" fill="#fde68a">${escapeXml(params.mottoOrBadge || 'BIRTHDAY CELEBRATION CARD')}</text>
  <text x="400" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" letter-spacing="2" fill="${accent}">${escapeXml(params.headline.toUpperCase())}</text>
  <text x="400" y="206" text-anchor="middle" font-family="Georgia, serif" font-size="32" font-weight="bold" fill="${ink}">${escapeXml(params.recipientName)}</text>
  <text x="400" y="234" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" fill="${primary}">${escapeXml(params.subtitle)} • ${escapeXml(params.birthdayLabel)}</text>
  <line x1="220" y1="254" x2="580" y2="254" stroke="${accent}" stroke-width="2" />
  <text x="400" y="294" text-anchor="middle" font-family="Georgia, serif" font-size="17" fill="${ink}">${bodyTspans}</text>
  <line x1="120" y1="458" x2="680" y2="458" stroke="#cbd5e1" stroke-width="1" />
  <text x="400" y="486" text-anchor="middle" font-family="Georgia, serif" font-size="15" font-weight="bold" fill="${primary}">${escapeXml(params.signatoryName)}</text>
  <text x="400" y="508" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#475569">${escapeXml(params.signatoryTitle)}</text>${
    safeSealUrl
      ? `\n  <image href="${escapeXml(safeSealUrl)}" x="690" y="454" width="72" height="72" preserveAspectRatio="xMidYMid meet" opacity="${safeSealOpacity}" />`
      : ''
  }
</svg>`;
}
