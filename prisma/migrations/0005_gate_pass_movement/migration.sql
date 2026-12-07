-- CreateTable: GatePass (Student movement only)
CREATE TABLE IF NOT EXISTS "GatePass" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "exeatId" TEXT,
    "passNumber" TEXT NOT NULL,
    "tokenHash" TEXT,
    "tokenCiphertext" TEXT,
    "category" TEXT NOT NULL DEFAULT 'EARLY_DISMISSAL',
    "reason" TEXT NOT NULL,
    "destination" TEXT,
    "expectsReturn" BOOLEAN NOT NULL DEFAULT true,
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "expectedReturnAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedByRole" TEXT NOT NULL,
    "requestedByStaffId" TEXT,
    "requestedByGuardianId" TEXT,
    "guardianAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "guardianAuthorizedAt" TIMESTAMP(3),
    "authorizingGuardianId" TEXT,
    "guardianAuthNote" TEXT,
    "pickupPersonName" TEXT,
    "pickupPersonPhone" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "internalSecurityNotes" TEXT,
    "departedAt" TIMESTAMP(3),
    "checkedOutById" TEXT,
    "returnedAt" TIMESTAMP(3),
    "checkedInById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatePass_pkey" PRIMARY KEY ("id")
);

-- CreateTable: GateMovementLog (Immutable departure/return events)
CREATE TABLE IF NOT EXISTS "GateMovementLog" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "gatePassId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "checkpoint" TEXT NOT NULL DEFAULT 'Main Gate',
    "verificationMethod" TEXT NOT NULL DEFAULT 'QR_SCAN',
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GateMovementLog_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "GatePass_passNumber_key" ON "GatePass"("passNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "GatePass_tokenHash_key" ON "GatePass"("tokenHash");
CREATE INDEX IF NOT EXISTS "GatePass_schoolId_status_validUntil_idx" ON "GatePass"("schoolId", "status", "validUntil");
CREATE INDEX IF NOT EXISTS "GatePass_studentId_status_idx" ON "GatePass"("studentId", "status");
CREATE INDEX IF NOT EXISTS "GatePass_schoolId_expectedReturnAt_idx" ON "GatePass"("schoolId", "expectedReturnAt");
CREATE INDEX IF NOT EXISTS "GateMovementLog_schoolId_recordedAt_idx" ON "GateMovementLog"("schoolId", "recordedAt");
CREATE INDEX IF NOT EXISTS "GateMovementLog_studentId_recordedAt_idx" ON "GateMovementLog"("studentId", "recordedAt");
CREATE INDEX IF NOT EXISTS "GateMovementLog_gatePassId_idx" ON "GateMovementLog"("gatePassId");

-- Foreign Keys (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_schoolId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_studentId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_exeatId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_exeatId_fkey" FOREIGN KEY ("exeatId") REFERENCES "Exeat"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_requestedByStaffId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_requestedByStaffId_fkey" FOREIGN KEY ("requestedByStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_requestedByGuardianId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_requestedByGuardianId_fkey" FOREIGN KEY ("requestedByGuardianId") REFERENCES "Guardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_authorizingGuardianId_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_authorizingGuardianId_fkey" FOREIGN KEY ("authorizingGuardianId") REFERENCES "Guardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_approvedById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_rejectedById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_checkedOutById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_checkedOutById_fkey" FOREIGN KEY ("checkedOutById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GatePass_checkedInById_fkey') THEN
    ALTER TABLE "GatePass" ADD CONSTRAINT "GatePass_checkedInById_fkey" FOREIGN KEY ("checkedInById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GateMovementLog_schoolId_fkey') THEN
    ALTER TABLE "GateMovementLog" ADD CONSTRAINT "GateMovementLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GateMovementLog_gatePassId_fkey') THEN
    ALTER TABLE "GateMovementLog" ADD CONSTRAINT "GateMovementLog_gatePassId_fkey" FOREIGN KEY ("gatePassId") REFERENCES "GatePass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GateMovementLog_studentId_fkey') THEN
    ALTER TABLE "GateMovementLog" ADD CONSTRAINT "GateMovementLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GateMovementLog_recordedById_fkey') THEN
    ALTER TABLE "GateMovementLog" ADD CONSTRAINT "GateMovementLog_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
