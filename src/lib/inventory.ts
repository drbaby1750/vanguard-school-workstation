import crypto from 'crypto';
import type { PermissionKey } from '@/lib/governance-catalog';
import { hasPermission } from '@/lib/governance-catalog';
import { prisma } from '@/lib/prisma';
import { MAX_MEDICAL_MEDIA_BYTES } from '@/lib/media-storage';

export const INVENTORY_PERMISSION_KEYS: PermissionKey[] = [
  'VIEW_LOCKERS',
  'REGISTER_LOCKERS',
  'EDIT_LOCKERS',
  'ASSIGN_LOCKERS',
  'TRANSFER_LOCKERS',
  'ISSUE_INVENTORY',
  'RETURN_INVENTORY',
  'RECORD_INVENTORY_DAMAGE',
  'RECORD_INVENTORY_MISSING',
  'CONDUCT_LOCKER_INSPECTIONS',
  'VIEW_INVENTORY_REPORTS',
  'EXPORT_INVENTORY_RECORDS',
  'MANAGE_INVENTORY_SETTINGS',
];

export interface InventoryPermissionFlags {
  canViewLockers: boolean;
  canRegisterLockers: boolean;
  canEditLockers: boolean;
  canAssignLockers: boolean;
  canTransferLockers: boolean;
  canIssueInventory: boolean;
  canReturnInventory: boolean;
  canRecordDamage: boolean;
  canRecordMissing: boolean;
  canConductInspections: boolean;
  canViewReports: boolean;
  canExportRecords: boolean;
  canManageSettings: boolean;
  hasAny: boolean;
}

export function getInventoryPermissionFlags(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): InventoryPermissionFlags {
  const canViewLockers = hasPermission(session, 'VIEW_LOCKERS');
  const canRegisterLockers = hasPermission(session, 'REGISTER_LOCKERS');
  const canEditLockers = hasPermission(session, 'EDIT_LOCKERS');
  const canAssignLockers = hasPermission(session, 'ASSIGN_LOCKERS');
  const canTransferLockers = hasPermission(session, 'TRANSFER_LOCKERS');
  const canIssueInventory = hasPermission(session, 'ISSUE_INVENTORY');
  const canReturnInventory = hasPermission(session, 'RETURN_INVENTORY');
  const canRecordDamage = hasPermission(session, 'RECORD_INVENTORY_DAMAGE');
  const canRecordMissing = hasPermission(session, 'RECORD_INVENTORY_MISSING');
  const canConductInspections = hasPermission(session, 'CONDUCT_LOCKER_INSPECTIONS');
  const canViewReports = hasPermission(session, 'VIEW_INVENTORY_REPORTS');
  const canExportRecords = hasPermission(session, 'EXPORT_INVENTORY_RECORDS');
  const canManageSettings = hasPermission(session, 'MANAGE_INVENTORY_SETTINGS');

  return {
    canViewLockers,
    canRegisterLockers,
    canEditLockers,
    canAssignLockers,
    canTransferLockers,
    canIssueInventory,
    canReturnInventory,
    canRecordDamage,
    canRecordMissing,
    canConductInspections,
    canViewReports,
    canExportRecords,
    canManageSettings,
    hasAny:
      canViewLockers ||
      canRegisterLockers ||
      canEditLockers ||
      canAssignLockers ||
      canTransferLockers ||
      canIssueInventory ||
      canReturnInventory ||
      canRecordDamage ||
      canRecordMissing ||
      canConductInspections ||
      canViewReports ||
      canExportRecords ||
      canManageSettings,
  };
}

export function hasAnyInventoryPermission(session: {
  isSuperAdmin?: boolean;
  permissions?: string[];
}): boolean {
  return getInventoryPermissionFlags(session).hasAny;
}

export interface InventorySettings {
  allowSharedLockers: boolean;
  allowMultipleLockersPerStudent: boolean;
  requireRecipientAcknowledgement: boolean;
  allowTeacherViewClassInventory: boolean;
  allowParentViewWardInventory: boolean;
  returnReminderDaysBefore: number;
  inspectionPolicyNote: string;
}

export const DEFAULT_INVENTORY_SETTINGS: InventorySettings = {
  allowSharedLockers: false,
  allowMultipleLockersPerStudent: false,
  requireRecipientAcknowledgement: true,
  allowTeacherViewClassInventory: true,
  allowParentViewWardInventory: false,
  returnReminderDaysBefore: 2,
  inspectionPolicyNote:
    'Inspections assess structural condition, cleanliness, and maintenance needs in accordance with school policy without invasive personal-property searches.',
};

export function parseInventorySettings(raw: string | null | undefined): InventorySettings {
  if (!raw) return DEFAULT_INVENTORY_SETTINGS;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_INVENTORY_SETTINGS;
    const remDays = Number(parsed.returnReminderDaysBefore);
    return {
      allowSharedLockers:
        typeof parsed.allowSharedLockers === 'boolean'
          ? parsed.allowSharedLockers
          : DEFAULT_INVENTORY_SETTINGS.allowSharedLockers,
      allowMultipleLockersPerStudent:
        typeof parsed.allowMultipleLockersPerStudent === 'boolean'
          ? parsed.allowMultipleLockersPerStudent
          : DEFAULT_INVENTORY_SETTINGS.allowMultipleLockersPerStudent,
      requireRecipientAcknowledgement:
        typeof parsed.requireRecipientAcknowledgement === 'boolean'
          ? parsed.requireRecipientAcknowledgement
          : DEFAULT_INVENTORY_SETTINGS.requireRecipientAcknowledgement,
      allowTeacherViewClassInventory:
        typeof parsed.allowTeacherViewClassInventory === 'boolean'
          ? parsed.allowTeacherViewClassInventory
          : DEFAULT_INVENTORY_SETTINGS.allowTeacherViewClassInventory,
      allowParentViewWardInventory:
        typeof parsed.allowParentViewWardInventory === 'boolean'
          ? parsed.allowParentViewWardInventory
          : DEFAULT_INVENTORY_SETTINGS.allowParentViewWardInventory,
      returnReminderDaysBefore:
        Number.isInteger(remDays) && remDays >= 0 && remDays <= 30
          ? remDays
          : DEFAULT_INVENTORY_SETTINGS.returnReminderDaysBefore,
      inspectionPolicyNote:
        typeof parsed.inspectionPolicyNote === 'string' && parsed.inspectionPolicyNote.trim()
          ? parsed.inspectionPolicyNote.trim().slice(0, 600)
          : DEFAULT_INVENTORY_SETTINGS.inspectionPolicyNote,
    };
  } catch {
    return DEFAULT_INVENTORY_SETTINGS;
  }
}

export const LOCKER_TYPES = [
  'GENERAL',
  'DAY_LOCKER',
  'BOARDING_LOCKER',
  'LAB_LOCKER',
  'SPORTS_LOCKER',
] as const;

export const LOCKER_CONDITIONS = [
  'EXCELLENT',
  'GOOD',
  'FAIR',
  'NEEDS_REPAIR',
  'DAMAGED',
] as const;

export const LOCKER_STATUSES = [
  'AVAILABLE',
  'ASSIGNED',
  'MAINTENANCE',
  'DAMAGED',
  'DECOMMISSIONED',
] as const;

export const INVENTORY_CONDITIONS = [
  'NEW',
  'GOOD',
  'FAIR',
  'WORN',
  'DAMAGED',
  'MISSING',
  'RETIRED',
] as const;

export const DAMAGE_INVESTIGATION_STATUSES = [
  'REPORTED',
  'UNDER_REVIEW',
  'CONFIRMED_DAMAGED',
  'CONFIRMED_MISSING',
  'REPAIRED',
  'REPLACED',
  'RESOLVED',
] as const;

export const DEFAULT_INVENTORY_CATEGORIES = [
  {
    name: 'Textbooks',
    code: 'TXT',
    description: 'School-issued course textbooks',
    defaultTrackingMode: 'CONSUMABLE',
  },
  {
    name: 'Exercise Books',
    code: 'EXB',
    description: 'Ruled, graph, and subject exercise notebooks',
    defaultTrackingMode: 'CONSUMABLE',
  },
  {
    name: 'School Uniforms',
    code: 'UNI',
    description: 'Ceremonial blazers, PE kits, and house wear',
    defaultTrackingMode: 'CONSUMABLE',
  },
  {
    name: 'Sports Equipment',
    code: 'SPT',
    description: 'Track gear, racquets, kits, and balls',
    defaultTrackingMode: 'SERIALIZED_ASSET',
  },
  {
    name: 'Laboratory Equipment',
    code: 'LAB',
    description: 'Lab coats, goggles, glassware, and apparatus',
    defaultTrackingMode: 'SERIALIZED_ASSET',
  },
  {
    name: 'Electronic Devices',
    code: 'ELE',
    description: 'Tablets, laptops, calculators, and headsets',
    defaultTrackingMode: 'SERIALIZED_ASSET',
  },
  {
    name: 'Boarding Materials',
    code: 'BRD',
    description: 'Mattresses, bedding kits, lanterns, and storage trunks',
    defaultTrackingMode: 'CONSUMABLE',
  },
  {
    name: 'Other School Property',
    code: 'OTH',
    description: 'Musical instruments and general school property',
    defaultTrackingMode: 'SERIALIZED_ASSET',
  },
] as const;

export function normalizeLockerLocationKey(input: {
  building: string;
  block?: string | null;
  floor?: string | null;
  roomOrLocation?: string | null;
  hostelHouseId?: string | null;
}): string {
  const norm = (s: string | null | undefined) =>
    (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return [
    norm(input.building),
    norm(input.block),
    norm(input.floor),
    norm(input.roomOrLocation),
    input.hostelHouseId?.trim() || 'school',
  ].join('|');
}

export function isAllocationOverdue(
  allocation: {
    status: string;
    expectedReturnDate: Date | null;
    quantityIssued: number;
    quantityReturned: number;
    quantityDamaged: number;
    quantityMissing: number;
  },
  now: Date = new Date()
): boolean {
  const remaining =
    allocation.quantityIssued -
    allocation.quantityReturned -
    allocation.quantityDamaged -
    allocation.quantityMissing;
  if (remaining <= 0 || allocation.status === 'FULLY_RETURNED') {
    return false;
  }
  return Boolean(allocation.expectedReturnDate && allocation.expectedReturnDate < now);
}

export async function allocateInventoryReceiptCode(
  schoolId: string,
  schoolCode: string
): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.studentInventoryAllocation.count({ where: { schoolId } });
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seq = String(count + 1).padStart(4, '0');
  return `INV-${schoolCode || 'VSW'}-${year}-${seq}-${rand}`;
}

export async function allocateDamageReportCode(
  schoolId: string,
  schoolCode: string
): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.damagedMissingReport.count({ where: { schoolId } });
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seq = String(count + 1).padStart(3, '0');
  return `DMG-${schoolCode || 'VSW'}-${year}-${seq}-${rand}`;
}

const INVENTORY_ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const INVENTORY_EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateInventoryAttachmentFile(
  mimeType: string,
  sizeBytes: number,
  bytes: Buffer
): { valid: true } | { valid: false; error: string } {
  if (!INVENTORY_ALLOWED_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: 'Unsupported file type. Allowed: PDF, PNG, JPEG, or WebP.',
    };
  }
  if (sizeBytes <= 0 || sizeBytes > MAX_MEDICAL_MEDIA_BYTES) {
    return {
      valid: false,
      error: 'Attachment size must be between 1 byte and 10 MB.',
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
  }
  return { valid: true };
}

export function buildInventoryAttachmentKey(
  schoolId: string,
  scope: string,
  mimeType: string
): string {
  const ext = INVENTORY_EXT_BY_MIME[mimeType] || 'bin';
  return `inventory/${schoolId}/${scope.toLowerCase()}/${crypto.randomUUID()}.${ext}`;
}
