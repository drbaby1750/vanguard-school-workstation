import type { UserRole } from '@/lib/auth';

export type PermissionKey =
  | 'MANAGE_STUDENTS'
  | 'MANAGE_PARENTS'
  | 'MANAGE_STAFF'
  | 'MANAGE_ADMINS'
  | 'MANAGE_ACADEMICS'
  | 'MANAGE_ATTENDANCE'
  | 'MANAGE_EXAMS'
  | 'MANAGE_RESULTS'
  | 'MANAGE_FEES'
  | 'MANAGE_BOARDING'
  | 'MANAGE_MEDICAL'
  | 'MANAGE_CONDUCT'
  | 'MANAGE_COMMUNICATIONS'
  | 'MANAGE_ID_CARDS'
  | 'MANAGE_GATE_PASSES'
  | 'VIEW_BIRTHDAYS'
  | 'MANAGE_BIRTHDAY_TEMPLATES'
  | 'GENERATE_BIRTHDAY_CARDS'
  | 'APPROVE_BIRTHDAY_MESSAGES'
  | 'SCHEDULE_BIRTHDAY_MESSAGES'
  | 'SEND_BIRTHDAY_MESSAGES'
  | 'VIEW_BIRTHDAY_HISTORY'
  | 'MANAGE_BIRTHDAY_SETTINGS'
  | 'VIEW_PTA_MEETINGS'
  | 'CREATE_PTA_MEETINGS'
  | 'EDIT_PTA_MEETINGS'
  | 'PUBLISH_PTA_INVITATIONS'
  | 'MANAGE_PTA_RSVPS'
  | 'RECORD_PTA_ATTENDANCE'
  | 'CREATE_PTA_MINUTES'
  | 'APPROVE_PTA_MINUTES'
  | 'PUBLISH_PTA_MINUTES'
  | 'MANAGE_PTA_RESOLUTIONS'
  | 'ASSIGN_PTA_ACTIONS'
  | 'UPDATE_PTA_ACTIONS'
  | 'VIEW_PTA_REPORTS'
  | 'EXPORT_PTA_RECORDS'
  | 'MANAGE_PTA_SETTINGS'
  | 'VIEW_LOCKERS'
  | 'REGISTER_LOCKERS'
  | 'EDIT_LOCKERS'
  | 'ASSIGN_LOCKERS'
  | 'TRANSFER_LOCKERS'
  | 'ISSUE_INVENTORY'
  | 'RETURN_INVENTORY'
  | 'RECORD_INVENTORY_DAMAGE'
  | 'RECORD_INVENTORY_MISSING'
  | 'CONDUCT_LOCKER_INSPECTIONS'
  | 'VIEW_INVENTORY_REPORTS'
  | 'EXPORT_INVENTORY_RECORDS'
  | 'MANAGE_INVENTORY_SETTINGS'
  | 'VIEW_AUDIT_LOGS'
  | 'VIEW_ANALYTICS'
  | 'CONFIGURE_SCHOOL'
  | 'MANAGE_AUTHORITY_STAMPS'
  | 'ISSUE_OFFICIAL_DOCUMENTS'
  | 'REVIEW_OFFICIAL_DOCUMENTS'
  | 'APPROVE_OFFICIAL_DOCUMENTS'
  | 'VIEW_STAMP_HISTORY';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  category: 'Governance' | 'Academics' | 'People' | 'Operations' | 'Finance';
  description: string;
  superAdminOnlyByDefault?: boolean;
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  {
    key: 'MANAGE_STUDENTS',
    label: 'Students & Enrolment',
    category: 'People',
    description: 'Enroll, transfer, and update student records.',
  },
  {
    key: 'MANAGE_PARENTS',
    label: 'Parent Accounts & Approvals',
    category: 'People',
    description: 'Approve guardians, issue invites, and link wards.',
  },
  {
    key: 'MANAGE_STAFF',
    label: 'Teachers & Non-Teaching Staff',
    category: 'People',
    description: 'Create staff accounts, reset passwords, and set status.',
  },
  {
    key: 'MANAGE_ADMINS',
    label: 'Administrative Accounts',
    category: 'Governance',
    description: 'Create or suspend delegated admin accounts.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'MANAGE_ACADEMICS',
    label: 'Classes, Departments & Curriculum',
    category: 'Academics',
    description: 'Manage sessions, classes, subjects, and timetables.',
  },
  {
    key: 'MANAGE_ATTENDANCE',
    label: 'Attendance Oversight',
    category: 'Operations',
    description: 'Audit classroom and hostel attendance logs.',
  },
  {
    key: 'MANAGE_EXAMS',
    label: 'Examinations & Question Banks',
    category: 'Academics',
    description: 'Review and approve exam question banks.',
  },
  {
    key: 'MANAGE_RESULTS',
    label: 'Assessments & Report Cards',
    category: 'Academics',
    description: 'Publish report card snapshots and review scores.',
  },
  {
    key: 'MANAGE_FEES',
    label: 'Fees & Financial Operations',
    category: 'Finance',
    description: 'Create term invoices and record payments.',
  },
  {
    key: 'MANAGE_BOARDING',
    label: 'Boarding & Exeats',
    category: 'Operations',
    description: 'Manage hostels, bed allocations, and exeats.',
  },
  {
    key: 'MANAGE_MEDICAL',
    label: 'Clinic & Medical Governance',
    category: 'Operations',
    description: 'Review and publish clinic medical reports.',
  },
  {
    key: 'MANAGE_CONDUCT',
    label: 'Conduct & Behaviour Moderation',
    category: 'Operations',
    description: 'Publish conduct reports and moderate behaviour logs.',
  },
  {
    key: 'MANAGE_COMMUNICATIONS',
    label: 'School Communications',
    category: 'Operations',
    description: 'Post announcements and oversee messages.',
  },
  {
    key: 'MANAGE_ID_CARDS',
    label: 'Student & Staff ID Cards',
    category: 'Operations',
    description: 'Issue, verify, print, and revoke QR ID cards.',
  },
  {
    key: 'MANAGE_GATE_PASSES',
    label: 'Digital Gate Pass & Movement',
    category: 'Operations',
    description: 'Approve student departures, verify QR passes & log returns.',
  },
  {
    key: 'VIEW_BIRTHDAYS',
    label: 'View Birthday Records',
    category: 'Operations',
    description: 'View student & staff birthday dashboards and calendar.',
  },
  {
    key: 'MANAGE_BIRTHDAY_TEMPLATES',
    label: 'Manage Birthday Templates',
    category: 'Operations',
    description: 'Create and edit reusable birthday message templates.',
  },
  {
    key: 'GENERATE_BIRTHDAY_CARDS',
    label: 'Generate Birthday Cards',
    category: 'Operations',
    description: 'Design, personalize, download, and print birthday cards.',
  },
  {
    key: 'APPROVE_BIRTHDAY_MESSAGES',
    label: 'Approve Birthday Messages',
    category: 'Operations',
    description: 'Approve scheduled birthday messages and announcements.',
  },
  {
    key: 'SCHEDULE_BIRTHDAY_MESSAGES',
    label: 'Schedule Birthday Messages',
    category: 'Operations',
    description: 'Schedule upcoming birthday greetings and reminders.',
  },
  {
    key: 'SEND_BIRTHDAY_MESSAGES',
    label: 'Send Birthday Messages',
    category: 'Operations',
    description: 'Dispatch approved birthday messages & announcements.',
  },
  {
    key: 'VIEW_BIRTHDAY_HISTORY',
    label: 'View Birthday Communication History',
    category: 'Operations',
    description: 'Inspect birthday notification logs and delivery records.',
  },
  {
    key: 'MANAGE_BIRTHDAY_SETTINGS',
    label: 'Manage Birthday Automation Settings',
    category: 'Governance',
    description: 'Configure birthday timezone, leap-year policy, channels & scheduler.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'VIEW_PTA_MEETINGS',
    label: 'View PTA Meetings & Calendar',
    category: 'Operations',
    description: 'View PTA meeting schedules, agendas, and history.',
  },
  {
    key: 'CREATE_PTA_MEETINGS',
    label: 'Create PTA Meetings',
    category: 'Operations',
    description: 'Schedule new PTA general, class-specific, or emergency meetings.',
  },
  {
    key: 'EDIT_PTA_MEETINGS',
    label: 'Edit & Reschedule PTA Meetings',
    category: 'Operations',
    description: 'Modify, reschedule, publish, or cancel PTA meetings.',
  },
  {
    key: 'PUBLISH_PTA_INVITATIONS',
    label: 'Publish PTA Parent Invitations',
    category: 'Operations',
    description: 'Send PTA meeting invitations and notices to guardians.',
  },
  {
    key: 'MANAGE_PTA_RSVPS',
    label: 'Manage PTA Parent RSVPs',
    category: 'Operations',
    description: 'Review and update guardian RSVP and proxy representative records.',
  },
  {
    key: 'RECORD_PTA_ATTENDANCE',
    label: 'Record PTA Attendance Register',
    category: 'Operations',
    description: 'Check in attendees and apply audited attendance corrections.',
  },
  {
    key: 'CREATE_PTA_MINUTES',
    label: 'Draft PTA Agendas & Minutes',
    category: 'Operations',
    description: 'Create and edit draft PTA agendas and meeting minutes.',
  },
  {
    key: 'APPROVE_PTA_MINUTES',
    label: 'Approve PTA Minutes',
    category: 'Governance',
    description: 'Review and lock approved PTA meeting minutes.',
  },
  {
    key: 'PUBLISH_PTA_MINUTES',
    label: 'Publish & Amend PTA Minutes',
    category: 'Governance',
    description: 'Publish approved minutes and record audited amendments.',
  },
  {
    key: 'MANAGE_PTA_RESOLUTIONS',
    label: 'Manage PTA Resolutions',
    category: 'Operations',
    description: 'Record and track formal PTA decisions and resolutions.',
  },
  {
    key: 'ASSIGN_PTA_ACTIONS',
    label: 'Assign PTA Follow-up Actions',
    category: 'Operations',
    description: 'Delegate PTA action items to staff or departments.',
  },
  {
    key: 'UPDATE_PTA_ACTIONS',
    label: 'Update PTA Action Progress',
    category: 'Operations',
    description: 'Log progress and mark assigned PTA follow-up actions complete.',
  },
  {
    key: 'VIEW_PTA_REPORTS',
    label: 'View PTA Reports & Feedback',
    category: 'Operations',
    description: 'View PTA attendance, participation, and resolution reports.',
  },
  {
    key: 'EXPORT_PTA_RECORDS',
    label: 'Export PTA Records',
    category: 'Operations',
    description: 'Download PTA attendance, resolutions, and action CSV reports.',
  },
  {
    key: 'MANAGE_PTA_SETTINGS',
    label: 'Manage PTA Policies & Settings',
    category: 'Governance',
    description: 'Configure multi-guardian invitation rules, proxies & feedback settings.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'VIEW_LOCKERS',
    label: 'View Lockers & Student Inventory',
    category: 'Operations',
    description: 'View school lockers, active assignments, and student inventory profiles.',
  },
  {
    key: 'REGISTER_LOCKERS',
    label: 'Register School Lockers',
    category: 'Operations',
    description: 'Register new student lockers with location and boarding details.',
  },
  {
    key: 'EDIT_LOCKERS',
    label: 'Edit Lockers & Maintenance State',
    category: 'Operations',
    description: 'Update locker metadata, physical condition, and availability status.',
  },
  {
    key: 'ASSIGN_LOCKERS',
    label: 'Assign & End Locker Allocations',
    category: 'Operations',
    description: 'Assign available lockers to students and end locker assignments.',
  },
  {
    key: 'TRANSFER_LOCKERS',
    label: 'Transfer Locker Assignments',
    category: 'Operations',
    description: 'Transfer an active student locker allocation to another available locker.',
  },
  {
    key: 'ISSUE_INVENTORY',
    label: 'Issue School Inventory Items',
    category: 'Operations',
    description: 'Manage item categories/assets and issue school property to students.',
  },
  {
    key: 'RETURN_INVENTORY',
    label: 'Record Inventory Returns',
    category: 'Operations',
    description: 'Process full, partial, damaged, missing, or pending-inspection returns.',
  },
  {
    key: 'RECORD_INVENTORY_DAMAGE',
    label: 'Record & Manage Damaged Items',
    category: 'Operations',
    description: 'Log damaged student-held items, evidence, and repair/resolution notes.',
  },
  {
    key: 'RECORD_INVENTORY_MISSING',
    label: 'Record & Manage Missing Items',
    category: 'Operations',
    description: 'Log missing student-held items, investigation status, and replacements.',
  },
  {
    key: 'CONDUCT_LOCKER_INSPECTIONS',
    label: 'Conduct Locker Inspections',
    category: 'Operations',
    description: 'Perform structural/maintenance locker inspections and upload evidence.',
  },
  {
    key: 'VIEW_INVENTORY_REPORTS',
    label: 'View Locker & Inventory Reports',
    category: 'Operations',
    description: 'View locker utilization, issuance, overdue return, and loss reports.',
  },
  {
    key: 'EXPORT_INVENTORY_RECORDS',
    label: 'Export Locker & Inventory Records',
    category: 'Operations',
    description: 'Download locker, issuance, transaction, and loss CSV reports.',
  },
  {
    key: 'MANAGE_INVENTORY_SETTINGS',
    label: 'Manage Locker & Inventory Policies',
    category: 'Governance',
    description: 'Configure shared locker, acknowledgement, inspection, and parent view rules.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'VIEW_AUDIT_LOGS',
    label: 'System & Admin Activity Logs',
    category: 'Governance',
    description: 'View security and operational audit logs.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'VIEW_ANALYTICS',
    label: 'Reports & Analytics',
    category: 'Governance',
    description: 'View school-wide operational analytics.',
  },
  {
    key: 'CONFIGURE_SCHOOL',
    label: 'School-Wide Configuration',
    category: 'Governance',
    description: 'Edit school profile and grading weights.',
  },
  {
    key: 'MANAGE_AUTHORITY_STAMPS',
    label: 'Manage Authority Stamps & Signatories',
    category: 'Governance',
    description: 'Configure official school name, stamps, seals, signatories, and approval workflows.',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'ISSUE_OFFICIAL_DOCUMENTS',
    label: 'Generate & Submit Official Documents',
    category: 'Operations',
    description: 'Draft official letters, certificates, and submit records for stamping.',
  },
  {
    key: 'REVIEW_OFFICIAL_DOCUMENTS',
    label: 'Review Pending Official Documents',
    category: 'Governance',
    description: 'Review submitted documents before signatory approval (requires signatory role).',
  },
  {
    key: 'APPROVE_OFFICIAL_DOCUMENTS',
    label: 'Approve & Stamp Official Documents',
    category: 'Governance',
    description: 'Approve and apply assigned authority stamps (strictly constrained by signatory matrix).',
    superAdminOnlyByDefault: true,
  },
  {
    key: 'VIEW_STAMP_HISTORY',
    label: 'View Authority Stamp Audit History',
    category: 'Governance',
    description: 'Inspect stamped documents, version history, and immutable authority logs.',
    superAdminOnlyByDefault: true,
  },
];

export const PERMISSION_KEY_SET: ReadonlySet<string> = new Set(
  PERMISSION_CATALOG.map((p) => p.key)
);

export const DEFAULT_ADMIN_PERMISSIONS: PermissionKey[] = PERMISSION_CATALOG.filter(
  (p) => !p.superAdminOnlyByDefault
).map((p) => p.key);

export type ModuleKey =
  | 'ADMISSIONS'
  | 'ACADEMICS'
  | 'ATTENDANCE'
  | 'EXAMINATIONS'
  | 'RESULTS'
  | 'FEES'
  | 'BOARDING'
  | 'MEDICAL'
  | 'CONDUCT'
  | 'COMMUNICATIONS'
  | 'ID_CARDS'
  | 'GATE_PASS'
  | 'BIRTHDAYS'
  | 'PTA'
  | 'INVENTORY'
  | 'AUTHORITY_STAMPS';

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  description: string;
  defaultAllowedRoles: UserRole[];
}

export const MODULE_CATALOG: ModuleDefinition[] = [
  {
    key: 'ADMISSIONS',
    label: 'Admissions & Enrolment',
    description: 'Student signup, CSV imports & parent approvals',
    defaultAllowedRoles: ['ADMIN'],
  },
  {
    key: 'ACADEMICS',
    label: 'Classes, Departments & Timetable',
    description: 'Sessions, classes, subjects & timetables',
    defaultAllowedRoles: ['ADMIN', 'TEACHER'],
  },
  {
    key: 'ATTENDANCE',
    label: 'Classroom & Boarding Attendance',
    description: 'Class attendance & hostel roll call',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'PARENT'],
  },
  {
    key: 'EXAMINATIONS',
    label: 'Notes, Assignments & Exam Banks',
    description: 'Lesson notes, assignments & exam banks',
    defaultAllowedRoles: ['ADMIN', 'TEACHER'],
  },
  {
    key: 'RESULTS',
    label: 'Assessments & Report Cards',
    description: 'CA/Exam scores & published report cards',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'PARENT'],
  },
  {
    key: 'FEES',
    label: 'Fees & Financial Reconciliation',
    description: 'Tuition billing, payments & statements',
    defaultAllowedRoles: ['ADMIN', 'PARENT'],
  },
  {
    key: 'BOARDING',
    label: 'Boarding Houses & Exeats',
    description: 'Hostels, beds, exeats & return tracking',
    defaultAllowedRoles: ['ADMIN', 'BOARDING_STAFF', 'PARENT'],
  },
  {
    key: 'MEDICAL',
    label: 'School Clinic & Medical Reports',
    description: 'Clinic reports, attachments & parent remarks',
    defaultAllowedRoles: ['ADMIN', 'MEDICAL_STAFF', 'BOARDING_STAFF', 'PARENT'],
  },
  {
    key: 'CONDUCT',
    label: 'Conduct & Behaviour Logs',
    description: 'Merits, incidents & conduct summaries',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'PARENT'],
  },
  {
    key: 'COMMUNICATIONS',
    label: 'Announcements & Direct Messaging',
    description: 'School notices & direct messaging',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
  },
  {
    key: 'ID_CARDS',
    label: 'QR Student & Staff ID Cards',
    description: 'QR-verified ID cards and gate check verification',
    defaultAllowedRoles: ['ADMIN'],
  },
  {
    key: 'GATE_PASS',
    label: 'Digital Gate Pass & Movement',
    description: 'Student departures, approvals & gate tracking',
    defaultAllowedRoles: ['ADMIN', 'PARENT'],
  },
  {
    key: 'BIRTHDAYS',
    label: 'Staff & Student Birthdays',
    description: 'Birthday calendar, greeting cards, reminders & announcements',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'BOARDING_STAFF', 'MEDICAL_STAFF', 'PARENT'],
  },
  {
    key: 'PTA',
    label: 'PTA Meetings & Records',
    description: 'PTA scheduling, RSVPs, attendance, minutes, resolutions & actions',
    defaultAllowedRoles: ['ADMIN', 'TEACHER', 'PARENT'],
  },
  {
    key: 'INVENTORY',
    label: 'Student Lockers & Inventory',
    description: 'Student locker allocations, property issuance, returns & inspections',
    defaultAllowedRoles: ['ADMIN', 'BOARDING_STAFF', 'TEACHER', 'PARENT'],
  },
  {
    key: 'AUTHORITY_STAMPS',
    label: 'Authority Stamps & Document Verification',
    description: 'Central official school seals, dynamic stamp designer, signatories & document verification',
    defaultAllowedRoles: ['ADMIN'],
  },
];

export const MODULE_KEY_SET: ReadonlySet<string> = new Set(
  MODULE_CATALOG.map((m) => m.key)
);

export interface ModuleStateView {
  moduleKey: ModuleKey;
  label: string;
  description: string;
  enabled: boolean;
  allowedRoles: UserRole[];
  updatedAt: string | null;
}

export function parsePermissionsJson(raw: string | null | undefined): PermissionKey[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PermissionKey =>
        typeof item === 'string' && PERMISSION_KEY_SET.has(item)
    );
  } catch {
    return [];
  }
}

export function parseModuleOverridesJson(
  raw: string | null | undefined
): Record<string, boolean> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (MODULE_KEY_SET.has(key) && typeof val === 'boolean') {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function parseAllowedRolesJson(
  raw: string | null | undefined,
  fallback: UserRole[]
): UserRole[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const valid = new Set<UserRole>([
      'ADMIN',
      'TEACHER',
      'BOARDING_STAFF',
      'MEDICAL_STAFF',
      'PARENT',
    ]);
    return parsed.filter((r): r is UserRole => typeof r === 'string' && valid.has(r as UserRole));
  } catch {
    return fallback;
  }
}

export function hasPermission(
  session: { isSuperAdmin?: boolean; permissions?: string[] },
  permission: PermissionKey
): boolean {
  if (session.isSuperAdmin) return true;
  return Array.isArray(session.permissions) && session.permissions.includes(permission);
}

export function isModuleAllowedForSession(
  session: {
    role: UserRole;
    isSuperAdmin?: boolean;
    moduleOverrides?: Record<string, boolean>;
  },
  moduleKey: ModuleKey,
  moduleStates: ModuleStateView[]
): boolean {
  if (session.isSuperAdmin) return true;

  const target = moduleStates.find((m) => m.moduleKey === moduleKey);
  if (target && !target.enabled) {
    return false;
  }

  const override = session.moduleOverrides?.[moduleKey];
  if (override === false) return false;
  if (override === true) return true;

  if (!target) return true;
  return target.allowedRoles.includes(session.role);
}
