-- Batch 4: Complete Student Gate Pass Workflow, Notifications, Policy & Lifecycle History

ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "gatePassPolicyJson" TEXT NOT NULL DEFAULT '{}';

ALTER TABLE "GatePass"
  ADD COLUMN IF NOT EXISTS "sessionId" TEXT,
  ADD COLUMN IF NOT EXISTS "additionalDetails" TEXT,
  ADD COLUMN IF NOT EXISTS "requiresGuardianAuth" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "guardianDeclined" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "guardianDeclinedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "guardianConsentWaived" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "consentWaiverReason" TEXT,
  ADD COLUMN IF NOT EXISTS "consentWaivedById" TEXT,
  ADD COLUMN IF NOT EXISTS "consentWaivedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "infoRequestedNote" TEXT,
  ADD COLUMN IF NOT EXISTS "infoRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "decisionComment" TEXT,
  ADD COLUMN IF NOT EXISTS "revokedById" TEXT,
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "revocationReason" TEXT,
  ADD COLUMN IF NOT EXISTS "followUpNotes" TEXT,
  ADD COLUMN IF NOT EXISTS "followUpUpdatedAt" TIMESTAMP(3);

ALTER TABLE "GatePass"
  ALTER COLUMN "status" SET DEFAULT 'PENDING_SCHOOL_APPROVAL';

-- Normalize any legacy pre-Batch-4 statuses cleanly
UPDATE "GatePass" SET "status" = 'PENDING_SCHOOL_APPROVAL' WHERE "status" = 'PENDING';
UPDATE "GatePass" SET "status" = 'USED_FOR_DEPARTURE' WHERE "status" = 'CHECKED_OUT';

ALTER TABLE "GateMovementLog"
  ADD COLUMN IF NOT EXISTS "correctionNote" TEXT,
  ADD COLUMN IF NOT EXISTS "correctedByName" TEXT,
  ADD COLUMN IF NOT EXISTS "correctedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "GatePassEvent" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "gatePassId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "reason" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatePassEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "GatePassNotification" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "gatePassId" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "recipientRole" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP_DIRECT_MESSAGE',
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "directMessageId" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatePassNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "GatePass_sessionId_idx" ON "GatePass"("sessionId");
CREATE INDEX IF NOT EXISTS "GatePassEvent_schoolId_createdAt_idx" ON "GatePassEvent"("schoolId", "createdAt");
CREATE INDEX IF NOT EXISTS "GatePassEvent_gatePassId_createdAt_idx" ON "GatePassEvent"("gatePassId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "GatePassNotification_gatePassId_eventKey_recipientId_key"
  ON "GatePassNotification"("gatePassId", "eventKey", "recipientId");
CREATE INDEX IF NOT EXISTS "GatePassNotification_schoolId_sentAt_idx" ON "GatePassNotification"("schoolId", "sentAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_sessionId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_consentWaivedById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_consentWaivedById_fkey" FOREIGN KEY ("consentWaivedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_revokedById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePassEvent_schoolId_fkey') THEN
    ALTER TABLE "GatePassEvent" ADD CONSTRAINT "GatePassEvent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePassEvent_gatePassId_fkey') THEN
    ALTER TABLE "GatePassEvent" ADD CONSTRAINT "GatePassEvent_gatePassId_fkey" FOREIGN KEY ("gatePassId") REFERENCES "GatePass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePassNotification_schoolId_fkey') THEN
    ALTER TABLE "GatePassNotification" ADD CONSTRAINT "GatePassNotification_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePassNotification_gatePassId_fkey') THEN
    ALTER TABLE "GatePassNotification" ADD CONSTRAINT "GatePassNotification_gatePassId_fkey" FOREIGN KEY ("gatePassId") REFERENCES "GatePass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
