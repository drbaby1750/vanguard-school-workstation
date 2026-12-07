-- Alter School for Locker & Inventory Settings
ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "inventorySettingsJson" TEXT NOT NULL DEFAULT '{}';

-- CreateTable StudentLocker
CREATE TABLE IF NOT EXISTS "StudentLocker" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "lockerNumber" TEXT NOT NULL,
    "lockerName" TEXT,
    "building" TEXT NOT NULL,
    "block" TEXT,
    "floor" TEXT,
    "roomOrLocation" TEXT,
    "locationKey" TEXT NOT NULL,
    "hostelHouseId" TEXT,
    "lockerType" TEXT NOT NULL DEFAULT 'GENERAL',
    "physicalCondition" TEXT NOT NULL DEFAULT 'GOOD',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "maintenanceNotes" TEXT,
    "dateRegistered" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentLocker_pkey" PRIMARY KEY ("id")
);

-- CreateTable LockerAssignment
CREATE TABLE IF NOT EXISTS "LockerAssignment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "lockerId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classArmLabel" TEXT NOT NULL,
    "hostelHouseLabel" TEXT,
    "sessionId" TEXT,
    "termId" TEXT,
    "keyTag" TEXT,
    "assignmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedEndDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "assignmentReason" TEXT,
    "endReason" TEXT,
    "notes" TEXT,
    "assignedById" TEXT,
    "assignedByName" TEXT NOT NULL,
    "endedById" TEXT,
    "endedByName" TEXT,
    "transferredToLockerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LockerAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable LockerInspection
CREATE TABLE IF NOT EXISTS "LockerInspection" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "lockerId" TEXT NOT NULL,
    "studentId" TEXT,
    "assignmentId" TEXT,
    "inspectionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inspectorId" TEXT,
    "inspectorName" TEXT NOT NULL,
    "conditionObserved" TEXT NOT NULL DEFAULT 'GOOD',
    "findings" TEXT NOT NULL,
    "maintenanceRequired" BOOLEAN NOT NULL DEFAULT false,
    "maintenanceDetails" TEXT,
    "followUpAction" TEXT,
    "policyAcknowledged" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LockerInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable InventoryCategory
CREATE TABLE IF NOT EXISTS "InventoryCategory" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT,
    "defaultTrackingMode" TEXT NOT NULL DEFAULT 'CONSUMABLE',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable InventoryItem
CREATE TABLE IF NOT EXISTS "InventoryItem" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trackingType" TEXT NOT NULL DEFAULT 'CONSUMABLE',
    "assetReference" TEXT,
    "description" TEXT,
    "location" TEXT,
    "hostelHouseId" TEXT,
    "totalQuantity" INTEGER NOT NULL DEFAULT 1,
    "availableQuantity" INTEGER NOT NULL DEFAULT 1,
    "minimumAlertQuantity" INTEGER NOT NULL DEFAULT 0,
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable StudentInventoryAllocation
CREATE TABLE IF NOT EXISTS "StudentInventoryAllocation" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "quantityIssued" INTEGER NOT NULL,
    "quantityReturned" INTEGER NOT NULL DEFAULT 0,
    "quantityDamaged" INTEGER NOT NULL DEFAULT 0,
    "quantityMissing" INTEGER NOT NULL DEFAULT 0,
    "issueCondition" TEXT NOT NULL DEFAULT 'GOOD',
    "issueDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReturnDate" TIMESTAMP(3),
    "actualReturnDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "issuedById" TEXT,
    "issuedByName" TEXT NOT NULL,
    "recipientAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedByName" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "issueNotes" TEXT,
    "idempotencyKey" TEXT,
    "lastRemindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentInventoryAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable InventoryTransaction
CREATE TABLE IF NOT EXISTS "InventoryTransaction" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "allocationId" TEXT,
    "studentId" TEXT,
    "lockerId" TEXT,
    "transactionType" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "conditionBefore" TEXT,
    "conditionAfter" TEXT,
    "notes" TEXT,
    "performedById" TEXT,
    "performedByName" TEXT NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable DamagedMissingReport
CREATE TABLE IF NOT EXISTS "DamagedMissingReport" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "reportCode" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "allocationId" TEXT,
    "lockerId" TEXT,
    "assetReference" TEXT,
    "quantityAffected" INTEGER NOT NULL DEFAULT 1,
    "reportedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedCondition" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reportedById" TEXT,
    "reportedByName" TEXT NOT NULL,
    "investigationStatus" TEXT NOT NULL DEFAULT 'REPORTED',
    "resolution" TEXT,
    "repairOrReplacementDetails" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolvedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DamagedMissingReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable InventoryMediaAttachment
CREATE TABLE IF NOT EXISTS "InventoryMediaAttachment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "damageReportId" TEXT,
    "inspectionId" TEXT,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "caption" TEXT,
    "uploadedById" TEXT,
    "uploadedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMediaAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable InventoryReminderNotification
CREATE TABLE IF NOT EXISTS "InventoryReminderNotification" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "reminderType" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "recipientType" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "deliveryStatus" TEXT NOT NULL DEFAULT 'SENT',
    "deliveryFailureReason" TEXT,
    "directMessageId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryReminderNotification_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX IF NOT EXISTS "StudentLocker_schoolId_locationKey_lockerNumber_key" ON "StudentLocker"("schoolId", "locationKey", "lockerNumber");
CREATE INDEX IF NOT EXISTS "StudentLocker_schoolId_status_idx" ON "StudentLocker"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "StudentLocker_schoolId_hostelHouseId_idx" ON "StudentLocker"("schoolId", "hostelHouseId");
CREATE INDEX IF NOT EXISTS "StudentLocker_schoolId_building_idx" ON "StudentLocker"("schoolId", "building");

CREATE INDEX IF NOT EXISTS "LockerAssignment_schoolId_lockerId_status_idx" ON "LockerAssignment"("schoolId", "lockerId", "status");
CREATE INDEX IF NOT EXISTS "LockerAssignment_schoolId_studentId_status_idx" ON "LockerAssignment"("schoolId", "studentId", "status");
CREATE INDEX IF NOT EXISTS "LockerAssignment_schoolId_status_assignmentDate_idx" ON "LockerAssignment"("schoolId", "status", "assignmentDate");

CREATE INDEX IF NOT EXISTS "LockerInspection_schoolId_lockerId_inspectionDate_idx" ON "LockerInspection"("schoolId", "lockerId", "inspectionDate");
CREATE INDEX IF NOT EXISTS "LockerInspection_schoolId_status_idx" ON "LockerInspection"("schoolId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryCategory_schoolId_name_key" ON "InventoryCategory"("schoolId", "name");
CREATE INDEX IF NOT EXISTS "InventoryCategory_schoolId_active_idx" ON "InventoryCategory"("schoolId", "active");

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_schoolId_assetReference_key" ON "InventoryItem"("schoolId", "assetReference");
CREATE INDEX IF NOT EXISTS "InventoryItem_schoolId_categoryId_idx" ON "InventoryItem"("schoolId", "categoryId");
CREATE INDEX IF NOT EXISTS "InventoryItem_schoolId_status_idx" ON "InventoryItem"("schoolId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "StudentInventoryAllocation_receiptNumber_key" ON "StudentInventoryAllocation"("receiptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "StudentInventoryAllocation_idempotencyKey_key" ON "StudentInventoryAllocation"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "StudentInventoryAllocation_schoolId_studentId_status_idx" ON "StudentInventoryAllocation"("schoolId", "studentId", "status");
CREATE INDEX IF NOT EXISTS "StudentInventoryAllocation_schoolId_itemId_status_idx" ON "StudentInventoryAllocation"("schoolId", "itemId", "status");
CREATE INDEX IF NOT EXISTS "StudentInventoryAllocation_schoolId_expectedReturnDate_idx" ON "StudentInventoryAllocation"("schoolId", "expectedReturnDate");

CREATE INDEX IF NOT EXISTS "InventoryTransaction_schoolId_transactionDate_idx" ON "InventoryTransaction"("schoolId", "transactionDate");
CREATE INDEX IF NOT EXISTS "InventoryTransaction_schoolId_studentId_idx" ON "InventoryTransaction"("schoolId", "studentId");
CREATE INDEX IF NOT EXISTS "InventoryTransaction_schoolId_itemId_idx" ON "InventoryTransaction"("schoolId", "itemId");

CREATE UNIQUE INDEX IF NOT EXISTS "DamagedMissingReport_reportCode_key" ON "DamagedMissingReport"("reportCode");
CREATE INDEX IF NOT EXISTS "DamagedMissingReport_schoolId_reportType_investigationStatus_idx" ON "DamagedMissingReport"("schoolId", "reportType", "investigationStatus");
CREATE INDEX IF NOT EXISTS "DamagedMissingReport_schoolId_studentId_idx" ON "DamagedMissingReport"("schoolId", "studentId");

CREATE INDEX IF NOT EXISTS "InventoryMediaAttachment_schoolId_scope_idx" ON "InventoryMediaAttachment"("schoolId", "scope");

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryReminderNotification_dedupeKey_key" ON "InventoryReminderNotification"("dedupeKey");
CREATE INDEX IF NOT EXISTS "InventoryReminderNotification_schoolId_reminderType_sentAt_idx" ON "InventoryReminderNotification"("schoolId", "reminderType", "sentAt");

-- Foreign Keys (Idempotent)
DO $$ BEGIN ALTER TABLE "StudentLocker" ADD CONSTRAINT "StudentLocker_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentLocker" ADD CONSTRAINT "StudentLocker_hostelHouseId_fkey" FOREIGN KEY ("hostelHouseId") REFERENCES "HostelHouse"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentLocker" ADD CONSTRAINT "StudentLocker_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "StudentLocker"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerAssignment" ADD CONSTRAINT "LockerAssignment_transferredToLockerId_fkey" FOREIGN KEY ("transferredToLockerId") REFERENCES "StudentLocker"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "LockerInspection" ADD CONSTRAINT "LockerInspection_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerInspection" ADD CONSTRAINT "LockerInspection_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "StudentLocker"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerInspection" ADD CONSTRAINT "LockerInspection_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerInspection" ADD CONSTRAINT "LockerInspection_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "LockerAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "LockerInspection" ADD CONSTRAINT "LockerInspection_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "InventoryCategory" ADD CONSTRAINT "InventoryCategory_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryCategory" ADD CONSTRAINT "InventoryCategory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "InventoryCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_hostelHouseId_fkey" FOREIGN KEY ("hostelHouseId") REFERENCES "HostelHouse"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "StudentInventoryAllocation" ADD CONSTRAINT "StudentInventoryAllocation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentInventoryAllocation" ADD CONSTRAINT "StudentInventoryAllocation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentInventoryAllocation" ADD CONSTRAINT "StudentInventoryAllocation_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentInventoryAllocation" ADD CONSTRAINT "StudentInventoryAllocation_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "InventoryCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "StudentInventoryAllocation" ADD CONSTRAINT "StudentInventoryAllocation_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "StudentInventoryAllocation"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "StudentLocker"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "StudentInventoryAllocation"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "StudentLocker"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "DamagedMissingReport" ADD CONSTRAINT "DamagedMissingReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "InventoryMediaAttachment" ADD CONSTRAINT "InventoryMediaAttachment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryMediaAttachment" ADD CONSTRAINT "InventoryMediaAttachment_damageReportId_fkey" FOREIGN KEY ("damageReportId") REFERENCES "DamagedMissingReport"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryMediaAttachment" ADD CONSTRAINT "InventoryMediaAttachment_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "LockerInspection"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "InventoryMediaAttachment" ADD CONSTRAINT "InventoryMediaAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN ALTER TABLE "InventoryReminderNotification" ADD CONSTRAINT "InventoryReminderNotification_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;
