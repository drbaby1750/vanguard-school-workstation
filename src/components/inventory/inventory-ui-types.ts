export { downloadCsv } from '@/components/pta/pta-ui-types';

export interface LockerRecord {
  id: string;
  lockerNumber: string;
  lockerName: string | null;
  building: string;
  block: string | null;
  floor: string | null;
  roomOrLocation: string | null;
  hostelHouseId: string | null;
  hostelHouse: { id: string; name: string } | null;
  lockerType: string;
  physicalCondition: string;
  status: string;
  maintenanceNotes: string | null;
  dateRegistered: string;
  assignments: Array<{
    id: string;
    studentId: string;
    classArmLabel: string;
    keyTag: string | null;
    assignmentDate: string;
    student: {
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
      isBoarder: boolean;
      classArm: { label: string };
    };
  }>;
  _count: { assignments: number; inspections: number };
}

export interface LockerAssignmentRecord {
  id: string;
  lockerId: string;
  studentId: string;
  classArmLabel: string;
  hostelHouseLabel: string | null;
  keyTag: string | null;
  assignmentDate: string;
  expectedEndDate: string | null;
  actualEndDate: string | null;
  status: string;
  assignmentReason: string | null;
  endReason: string | null;
  notes: string | null;
  assignedByName: string;
  endedByName: string | null;
  locker: {
    id: string;
    lockerNumber: string;
    lockerName: string | null;
    building: string;
    block: string | null;
    floor: string | null;
    roomOrLocation: string | null;
    status: string;
  };
  transferredToLocker: { id: string; lockerNumber: string; building: string } | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    classArm: { label: string };
    hostelAssignment: {
      roomLabel: string;
      bedLabel: string;
      house: { name: string };
    } | null;
  };
  session: { id: string; label: string } | null;
  term: { id: string; label: string } | null;
}

export interface InventoryAttachmentRecord {
  id: string;
  scope: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  url: string;
  createdAt: string;
}

export interface LockerInspectionRecord {
  id: string;
  lockerId: string;
  studentId: string | null;
  inspectionDate: string;
  inspectorName: string;
  conditionObserved: string;
  findings: string;
  maintenanceRequired: boolean;
  maintenanceDetails: string | null;
  followUpAction: string | null;
  status: string;
  locker: { id: string; lockerNumber: string; building: string };
  student: { id: string; firstName: string; lastName: string; regNumber: string } | null;
  attachments: InventoryAttachmentRecord[];
}

export interface InventoryCategoryRecord {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  defaultTrackingMode: string;
  active: boolean;
  _count: { items: number };
}

export interface InventoryItemRecord {
  id: string;
  categoryId: string;
  name: string;
  trackingType: string;
  assetReference: string | null;
  description: string | null;
  location: string | null;
  hostelHouseId: string | null;
  totalQuantity: number;
  availableQuantity: number;
  minimumAlertQuantity: number;
  condition: string;
  status: string;
  category: { id: string; name: string; code: string | null };
  hostelHouse: { id: string; name: string } | null;
}

export interface InventoryAllocationRecord {
  id: string;
  receiptNumber: string;
  studentId: string;
  itemId: string;
  categoryId: string;
  quantityIssued: number;
  quantityReturned: number;
  quantityDamaged: number;
  quantityMissing: number;
  remainingQty: number;
  isOverdue: boolean;
  issueCondition: string;
  issueDate: string;
  expectedReturnDate: string | null;
  actualReturnDate: string | null;
  status: string;
  issuedByName: string;
  recipientAcknowledged: boolean;
  acknowledgedByName: string | null;
  issueNotes: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    isBoarder: boolean;
    classArm: { label: string };
    hostelAssignment: { house: { name: string }; roomLabel: string } | null;
  };
  item: { id: string; name: string; trackingType: string; assetReference: string | null };
  category: { id: string; name: string };
}

export interface InventoryTransactionRecord {
  id: string;
  itemId: string;
  studentId: string | null;
  lockerId: string | null;
  transactionType: string;
  quantity: number;
  conditionBefore: string | null;
  conditionAfter: string | null;
  notes: string | null;
  performedByName: string;
  transactionDate: string;
  item: { id: string; name: string; assetReference: string | null };
  student: { id: string; firstName: string; lastName: string; regNumber: string } | null;
}

export interface DamagedMissingRecord {
  id: string;
  reportCode: string;
  reportType: string;
  studentId: string;
  itemId: string;
  allocationId: string | null;
  lockerId: string | null;
  assetReference: string | null;
  quantityAffected: number;
  reportedDate: string;
  reportedCondition: string;
  description: string;
  reportedByName: string;
  investigationStatus: string;
  resolution: string | null;
  repairOrReplacementDetails: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    regNumber: string;
    classArm: { label: string };
  };
  item: { id: string; name: string; trackingType: string; assetReference: string | null };
  locker: { id: string; lockerNumber: string; building: string } | null;
  attachments: InventoryAttachmentRecord[];
}

export interface InventoryDashboardPayload {
  school: { id: string; name: string; code: string };
  roleScope: 'ADMIN' | 'BOARDING_STAFF' | 'TEACHER';
  permissions: {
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
  };
  settings: {
    allowSharedLockers: boolean;
    allowMultipleLockersPerStudent: boolean;
    requireRecipientAcknowledgement: boolean;
    allowTeacherViewClassInventory: boolean;
    allowParentViewWardInventory: boolean;
    returnReminderDaysBefore: number;
    inspectionPolicyNote: string;
  };
  channelCapabilities: Array<{
    channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
    label: string;
    configured: boolean;
    supportsDeliveryReceipts: boolean;
    note: string;
  }>;
  stats: {
    totalLockers: number;
    availableLockers: number;
    assignedLockers: number;
    maintenanceLockers: number;
    damagedLockers: number;
    decommissionedLockers: number;
    totalCatalogItems: number;
    lowStockItems: number;
    outstandingAllocations: number;
    overdueAllocations: number;
    returnedAllocations: number;
    openDamageMissing: number;
    damagedItemsCount: number;
    missingItemsCount: number;
    pendingInspections: number;
  };
  lockers: LockerRecord[];
  assignments: LockerAssignmentRecord[];
  inspections: LockerInspectionRecord[];
  categories: InventoryCategoryRecord[];
  items: InventoryItemRecord[];
  allocations: InventoryAllocationRecord[];
  transactions: InventoryTransactionRecord[];
  damageReports: DamagedMissingRecord[];
  reminders: Array<{
    id: string;
    reminderType: string;
    recipientType: string;
    recipientName: string;
    channel: string;
    deliveryStatus: string;
    deliveryFailureReason: string | null;
    sentAt: string;
  }>;
  reports: {
    lockersByClass: Array<{ classArmLabel: string; count: number }>;
    lockersByHostelHouse: Array<{
      houseName: string;
      total: number;
      assigned: number;
      available: number;
    }>;
  } | null;
  referenceData: {
    students: Array<{
      id: string;
      firstName: string;
      lastName: string;
      regNumber: string;
      isBoarder: boolean;
      classArm: { id: string; label: string };
      hostelAssignment: {
        houseId: string;
        roomLabel: string;
        bedLabel: string;
        house: { id: string; name: string };
      } | null;
    }>;
    hostelHouses: Array<{ id: string; name: string }>;
    sessions: Array<{ id: string; label: string }>;
    terms: Array<{ id: string; label: string; sessionId: string }>;
  };
}

export function formatInvDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function inventoryBadgeClass(status: string): string {
  switch (status) {
    case 'AVAILABLE':
    case 'FULLY_RETURNED':
    case 'ACTIVE':
    case 'COMPLETED':
    case 'REPAIRED':
    case 'REPLACED':
    case 'RESOLVED':
    case 'EXCELLENT':
    case 'GOOD':
    case 'NEW':
    case 'SENT':
    case 'DELIVERED':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'ASSIGNED':
    case 'ISSUED':
    case 'PARTIALLY_RETURNED':
    case 'TRANSFERRED':
    case 'UNDER_REVIEW':
    case 'FAIR':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'MAINTENANCE':
    case 'NEEDS_REPAIR':
    case 'PENDING_INSPECTION':
    case 'ACTION_REQUIRED':
    case 'REPORTED':
    case 'WORN':
    case 'ENDED':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'DAMAGED':
    case 'MISSING':
    case 'CONFIRMED_DAMAGED':
    case 'CONFIRMED_MISSING':
    case 'DECOMMISSIONED':
    case 'OUT_OF_STOCK':
    case 'FAILED':
    case 'OVERDUE':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}
