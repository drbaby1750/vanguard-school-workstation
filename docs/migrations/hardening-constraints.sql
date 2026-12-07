-- The Vanguard School Work Station — Security & Data Integrity Hardening Runbook
-- Apply during an authorized PostgreSQL maintenance window (review duplicates first).
-- Note: Do NOT run automatically against live Railway production DB without authorization.

-- 1. Optional persistent schema columns for explicit flag tracking (app already enforces JWT pwRev & AuditLog consent/reset tracking):
ALTER TABLE "Staff"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Guardian"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "consentAcceptedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "consentPolicyVersion" TEXT;

ALTER TABLE "StudentGuardian"
  ADD COLUMN IF NOT EXISTS "relationship" TEXT NOT NULL DEFAULT 'Guardian',
  ADD COLUMN IF NOT EXISTS "canAccessMedical" BOOLEAN NOT NULL DEFAULT true;

-- 2. Unique & foreign-key performance indexes (verify zero duplicates before adding UNIQUE constraints):
-- Prevent duplicate term fee invoices per student
CREATE UNIQUE INDEX IF NOT EXISTS "FeeInvoice_studentId_termId_key"
  ON "FeeInvoice" ("studentId", "termId");

-- Prevent double-booked hostel beds in the same house/room/bed
CREATE UNIQUE INDEX IF NOT EXISTS "HostelAssignment_house_room_bed_key"
  ON "HostelAssignment" ("houseId", LOWER("roomLabel"), LOWER("bedLabel"));

-- Prevent duplicate school registration numbers within the same school
CREATE INDEX IF NOT EXISTS "Student_schoolId_classArmId_idx"
  ON "Student" ("schoolId", "classArmId");
CREATE INDEX IF NOT EXISTS "FeeInvoice_termId_idx"
  ON "FeeInvoice" ("termId");
CREATE INDEX IF NOT EXISTS "Payment_invoiceId_recordedAt_idx"
  ON "Payment" ("invoiceId", "recordedAt");
CREATE INDEX IF NOT EXISTS "DirectMessage_recipientId_read_idx"
  ON "DirectMessage" ("recipientId", "read", "createdAt");

-- 3. Domain integrity CHECK constraints:
ALTER TABLE "Term"
  DROP CONSTRAINT IF EXISTS "Term_endDate_after_startDate",
  ADD CONSTRAINT "Term_endDate_after_startDate" CHECK ("endDate" > "startDate");

ALTER TABLE "School"
  DROP CONSTRAINT IF EXISTS "School_weights_sum_100",
  ADD CONSTRAINT "School_weights_sum_100" CHECK ("caWeight" >= 0 AND "examWeight" >= 0 AND ABS(("caWeight" + "examWeight") - 100.0) < 0.01);

ALTER TABLE "Result"
  DROP CONSTRAINT IF EXISTS "Result_non_negative_scores",
  ADD CONSTRAINT "Result_non_negative_scores" CHECK ("continuousScore" >= 0 AND "examScore" >= 0);

ALTER TABLE "FeeInvoice"
  DROP CONSTRAINT IF EXISTS "FeeInvoice_positive_amount",
  ADD CONSTRAINT "FeeInvoice_positive_amount" CHECK ("amountDue" > 0);

ALTER TABLE "Payment"
  DROP CONSTRAINT IF EXISTS "Payment_positive_amount",
  ADD CONSTRAINT "Payment_positive_amount" CHECK ("amountPaid" > 0);

ALTER TABLE "Exeat"
  DROP CONSTRAINT IF EXISTS "Exeat_return_after_departure",
  ADD CONSTRAINT "Exeat_return_after_departure" CHECK ("expectedReturnAt" > "departedAt");
