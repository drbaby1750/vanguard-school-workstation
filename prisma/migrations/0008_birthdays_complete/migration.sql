-- Alter existing tables non-destructively to support Batch 5 Birthday Management
ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "birthdaySettingsJson" TEXT NOT NULL DEFAULT '{}';

ALTER TABLE "Student"
  ALTER COLUMN "dateOfBirth" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "allowBirthdayNotice" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Guardian"
  ADD COLUMN IF NOT EXISTS "birthdayOptIn" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "birthdayAnnouncementOptIn" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "birthdayChannelPref" TEXT NOT NULL DEFAULT 'IN_APP';

ALTER TABLE "Staff"
  ADD COLUMN IF NOT EXISTS "dateOfBirth" TIMESTAMP(3);

-- CreateTable BirthdayMessageTemplate
CREATE TABLE IF NOT EXISTS "BirthdayMessageTemplate" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BirthdayMessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable BirthdayCardTemplate
CREATE TABLE IF NOT EXISTS "BirthdayCardTemplate" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "themeKey" TEXT NOT NULL DEFAULT 'VANGUARD_ROYAL',
    "primaryColor" TEXT NOT NULL DEFAULT '#0d3091',
    "accentColor" TEXT NOT NULL DEFAULT '#d97706',
    "backgroundColor" TEXT NOT NULL DEFAULT '#ffffff',
    "textColor" TEXT NOT NULL DEFAULT '#0f172a',
    "fontFamily" TEXT NOT NULL DEFAULT 'SERIF',
    "photoPlacement" TEXT NOT NULL DEFAULT 'TOP_CENTER',
    "mottoOrBadge" TEXT,
    "defaultSignatory" TEXT NOT NULL DEFAULT 'Office of the Principal',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BirthdayCardTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable BirthdayCard
CREATE TABLE IF NOT EXISTS "BirthdayCard" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "personType" TEXT NOT NULL,
    "studentId" TEXT,
    "staffId" TEXT,
    "celebrationYear" INTEGER NOT NULL,
    "cardTemplateId" TEXT,
    "templateName" TEXT NOT NULL,
    "recipientDisplayName" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "messageText" TEXT NOT NULL,
    "signatoryName" TEXT,
    "signatoryTitle" TEXT,
    "designJson" TEXT NOT NULL DEFAULT '{}',
    "photoStorageKey" TEXT,
    "photoMimeType" TEXT,
    "cardAssetStorageKey" TEXT,
    "cardAssetMimeType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BirthdayCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable BirthdayNotification
CREATE TABLE IF NOT EXISTS "BirthdayNotification" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "personType" TEXT NOT NULL,
    "studentId" TEXT,
    "staffId" TEXT,
    "guardianId" TEXT,
    "celebrationYear" INTEGER NOT NULL,
    "reminderType" TEXT NOT NULL DEFAULT 'DAY_OF',
    "offsetDays" INTEGER NOT NULL DEFAULT 0,
    "recipientCategory" TEXT NOT NULL,
    "recipientLabel" TEXT NOT NULL,
    "recipientContactMask" TEXT,
    "templateId" TEXT,
    "templateName" TEXT,
    "cardId" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "subject" TEXT NOT NULL,
    "messageBody" TEXT NOT NULL,
    "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "deliveryStatus" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "dedupeKey" TEXT NOT NULL,
    "directMessageId" TEXT,
    "announcementId" TEXT,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BirthdayNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable BirthdayAnnouncement
CREATE TABLE IF NOT EXISTS "BirthdayAnnouncement" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "announcementType" TEXT NOT NULL,
    "audienceScope" TEXT NOT NULL DEFAULT 'ALL',
    "classArmId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "celebrationDateKey" TEXT NOT NULL,
    "showOnAdminDashboard" BOOLEAN NOT NULL DEFAULT true,
    "showOnStaffDashboard" BOOLEAN NOT NULL DEFAULT true,
    "showOnParentDashboard" BOOLEAN NOT NULL DEFAULT false,
    "showOnNoticeboard" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "linkedAnnouncementId" TEXT,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BirthdayAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable BirthdayJobRun
CREATE TABLE IF NOT EXISTS "BirthdayJobRun" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "runDateKey" TEXT NOT NULL,
    "triggerSource" TEXT NOT NULL,
    "cronLockKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "studentsDetected" INTEGER NOT NULL DEFAULT 0,
    "staffDetected" INTEGER NOT NULL DEFAULT 0,
    "missingDobCount" INTEGER NOT NULL DEFAULT 0,
    "remindersPrepared" INTEGER NOT NULL DEFAULT 0,
    "notificationsSent" INTEGER NOT NULL DEFAULT 0,
    "notificationsFailed" INTEGER NOT NULL DEFAULT 0,
    "notificationsSkipped" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "triggeredById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "BirthdayJobRun_pkey" PRIMARY KEY ("id")
);

-- Indexes & Uniques
CREATE INDEX IF NOT EXISTS "BirthdayMessageTemplate_schoolId_category_active_idx" ON "BirthdayMessageTemplate"("schoolId", "category", "active");
CREATE INDEX IF NOT EXISTS "BirthdayCardTemplate_schoolId_audience_isDefault_idx" ON "BirthdayCardTemplate"("schoolId", "audience", "isDefault");
CREATE INDEX IF NOT EXISTS "BirthdayCard_schoolId_celebrationYear_personType_idx" ON "BirthdayCard"("schoolId", "celebrationYear", "personType");
CREATE INDEX IF NOT EXISTS "BirthdayCard_studentId_idx" ON "BirthdayCard"("studentId");
CREATE INDEX IF NOT EXISTS "BirthdayCard_staffId_idx" ON "BirthdayCard"("staffId");
CREATE UNIQUE INDEX IF NOT EXISTS "BirthdayNotification_dedupeKey_key" ON "BirthdayNotification"("dedupeKey");
CREATE INDEX IF NOT EXISTS "BirthdayNotification_schoolId_deliveryStatus_scheduledFor_idx" ON "BirthdayNotification"("schoolId", "deliveryStatus", "scheduledFor");
CREATE INDEX IF NOT EXISTS "BirthdayNotification_schoolId_approvalStatus_idx" ON "BirthdayNotification"("schoolId", "approvalStatus");
CREATE INDEX IF NOT EXISTS "BirthdayNotification_studentId_celebrationYear_idx" ON "BirthdayNotification"("studentId", "celebrationYear");
CREATE INDEX IF NOT EXISTS "BirthdayNotification_staffId_celebrationYear_idx" ON "BirthdayNotification"("staffId", "celebrationYear");
CREATE INDEX IF NOT EXISTS "BirthdayAnnouncement_schoolId_status_celebrationDateKey_idx" ON "BirthdayAnnouncement"("schoolId", "status", "celebrationDateKey");
CREATE UNIQUE INDEX IF NOT EXISTS "BirthdayJobRun_cronLockKey_key" ON "BirthdayJobRun"("cronLockKey");
CREATE INDEX IF NOT EXISTS "BirthdayJobRun_schoolId_startedAt_idx" ON "BirthdayJobRun"("schoolId", "startedAt");

-- Foreign Keys (idempotent)
DO $$ BEGIN
  ALTER TABLE "BirthdayMessageTemplate" ADD CONSTRAINT "BirthdayMessageTemplate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayMessageTemplate" ADD CONSTRAINT "BirthdayMessageTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "BirthdayCardTemplate" ADD CONSTRAINT "BirthdayCardTemplate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "BirthdayCard" ADD CONSTRAINT "BirthdayCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayCard" ADD CONSTRAINT "BirthdayCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayCard" ADD CONSTRAINT "BirthdayCard_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayCard" ADD CONSTRAINT "BirthdayCard_cardTemplateId_fkey" FOREIGN KEY ("cardTemplateId") REFERENCES "BirthdayCardTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayCard" ADD CONSTRAINT "BirthdayCard_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "Guardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "BirthdayMessageTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "BirthdayCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayNotification" ADD CONSTRAINT "BirthdayNotification_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "BirthdayAnnouncement" ADD CONSTRAINT "BirthdayAnnouncement_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayAnnouncement" ADD CONSTRAINT "BirthdayAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayAnnouncement" ADD CONSTRAINT "BirthdayAnnouncement_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "BirthdayJobRun" ADD CONSTRAINT "BirthdayJobRun_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BirthdayJobRun" ADD CONSTRAINT "BirthdayJobRun_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
