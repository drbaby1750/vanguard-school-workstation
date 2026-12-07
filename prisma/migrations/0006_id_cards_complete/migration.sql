-- Batch 3: Complete QR-Enabled Student & Staff ID Card Generator Schema Extensions

-- 1. Extend School with logo & ID card defaults
ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "logoStorageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "logoMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "idCardDefaultValidityDays" INTEGER NOT NULL DEFAULT 365,
  ADD COLUMN IF NOT EXISTS "autoDeactivateCardsOnExit" BOOLEAN NOT NULL DEFAULT true;

-- 2. Extend Staff with optional unique institutional staffCode
ALTER TABLE "Staff"
  ADD COLUMN IF NOT EXISTS "staffCode" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Staff_schoolId_staffCode_key"
  ON "Staff"("schoolId", "staffCode")
  WHERE "staffCode" IS NOT NULL;

-- 3. Create IdCardTemplate
CREATE TABLE IF NOT EXISTS "IdCardTemplate" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "holderType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "schoolName" TEXT NOT NULL,
    "subtitle" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#0d3091',
    "accentColor" TEXT NOT NULL DEFAULT '#d97706',
    "backgroundColor" TEXT NOT NULL DEFAULT '#ffffff',
    "textColor" TEXT NOT NULL DEFAULT '#0f172a',
    "fontFamily" TEXT NOT NULL DEFAULT 'SANS',
    "photoPlacement" TEXT NOT NULL DEFAULT 'LEFT',
    "qrPlacement" TEXT NOT NULL DEFAULT 'BACK_RIGHT',
    "fieldsConfigJson" TEXT NOT NULL DEFAULT '{}',
    "backHeader" TEXT NOT NULL DEFAULT 'OFFICIAL VERIFICATION',
    "backFooterNote" TEXT NOT NULL DEFAULT 'Property of the school. Present for official campus verification.',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdCardTemplate_pkey" PRIMARY KEY ("id")
);

-- 4. Create IdCardGenerationBatch
CREATE TABLE IF NOT EXISTS "IdCardGenerationBatch" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "holderType" TEXT NOT NULL,
    "sessionId" TEXT,
    "filterSummary" TEXT,
    "totalSelected" INTEGER NOT NULL DEFAULT 0,
    "generatedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "missingPhotoCount" INTEGER NOT NULL DEFAULT 0,
    "missingInfoCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "reportJson" TEXT NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdCardGenerationBatch_pkey" PRIMARY KEY ("id")
);

-- 5. Extend IdCard with sessionId, templateId, batchId, version chain & suspension fields
ALTER TABLE "IdCard"
  ADD COLUMN IF NOT EXISTS "sessionId" TEXT,
  ADD COLUMN IF NOT EXISTS "templateId" TEXT,
  ADD COLUMN IF NOT EXISTS "batchId" TEXT,
  ADD COLUMN IF NOT EXISTS "replacedFromCardId" TEXT,
  ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "suspendedReason" TEXT,
  ADD COLUMN IF NOT EXISTS "suspendedById" TEXT;

-- Clean any duplicate ACTIVE rows before adding partial unique indexes
WITH ranked_stu AS (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "schoolId", "studentId" ORDER BY "issuedAt" DESC) AS rn
  FROM "IdCard"
  WHERE "studentId" IS NOT NULL AND "status" = 'ACTIVE'
)
UPDATE "IdCard" SET "status" = 'REPLACED', "revokedAt" = NOW(), "revokedReason" = 'Normalized prior duplicate active card'
WHERE "id" IN (SELECT "id" FROM ranked_stu WHERE rn > 1);

WITH ranked_stf AS (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "schoolId", "staffId" ORDER BY "issuedAt" DESC) AS rn
  FROM "IdCard"
  WHERE "staffId" IS NOT NULL AND "status" = 'ACTIVE'
)
UPDATE "IdCard" SET "status" = 'REPLACED', "revokedAt" = NOW(), "revokedReason" = 'Normalized prior duplicate active card'
WHERE "id" IN (SELECT "id" FROM ranked_stf WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_active_student_uniq"
  ON "IdCard"("schoolId", "studentId")
  WHERE "studentId" IS NOT NULL AND "status" = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_active_staff_uniq"
  ON "IdCard"("schoolId", "staffId")
  WHERE "staffId" IS NOT NULL AND "status" = 'ACTIVE';

-- 6. Create IdCardEvent
CREATE TABLE IF NOT EXISTS "IdCardEvent" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "reason" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdCardEvent_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX IF NOT EXISTS "IdCardTemplate_schoolId_holderType_isDefault_idx" ON "IdCardTemplate"("schoolId", "holderType", "isDefault");
CREATE INDEX IF NOT EXISTS "IdCardGenerationBatch_schoolId_createdAt_idx" ON "IdCardGenerationBatch"("schoolId", "createdAt");
CREATE INDEX IF NOT EXISTS "IdCard_sessionId_idx" ON "IdCard"("sessionId");
CREATE INDEX IF NOT EXISTS "IdCardEvent_schoolId_createdAt_idx" ON "IdCardEvent"("schoolId", "createdAt");
CREATE INDEX IF NOT EXISTS "IdCardEvent_cardId_createdAt_idx" ON "IdCardEvent"("cardId", "createdAt");

-- Foreign Keys (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardTemplate_schoolId_fkey') THEN
    ALTER TABLE "IdCardTemplate" ADD CONSTRAINT "IdCardTemplate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardTemplate_updatedById_fkey') THEN
    ALTER TABLE "IdCardTemplate" ADD CONSTRAINT "IdCardTemplate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardGenerationBatch_schoolId_fkey') THEN
    ALTER TABLE "IdCardGenerationBatch" ADD CONSTRAINT "IdCardGenerationBatch_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardGenerationBatch_createdById_fkey') THEN
    ALTER TABLE "IdCardGenerationBatch" ADD CONSTRAINT "IdCardGenerationBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_sessionId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_templateId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "IdCardTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_batchId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IdCardGenerationBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_replacedFromCardId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_replacedFromCardId_fkey" FOREIGN KEY ("replacedFromCardId") REFERENCES "IdCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_suspendedById_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_suspendedById_fkey" FOREIGN KEY ("suspendedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardEvent_schoolId_fkey') THEN
    ALTER TABLE "IdCardEvent" ADD CONSTRAINT "IdCardEvent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCardEvent_cardId_fkey') THEN
    ALTER TABLE "IdCardEvent" ADD CONSTRAINT "IdCardEvent_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "IdCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
