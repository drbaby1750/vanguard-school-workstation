-- Add schoolId column to Subject (nullable initially for safe backfill)
ALTER TABLE "Subject"
  ADD COLUMN IF NOT EXISTS "schoolId" TEXT;

-- Backfill Subject.schoolId from linked Department
UPDATE "Subject" s
SET "schoolId" = d."schoolId"
FROM "Department" d
WHERE s."departmentId" = d."id"
  AND s."schoolId" IS NULL;

-- Backfill remaining Subject.schoolId from linked ClassArmSubject -> ClassArm
UPDATE "Subject" s
SET "schoolId" = ca."schoolId"
FROM "ClassArmSubject" cas
JOIN "ClassArm" ca ON ca."id" = cas."classArmId"
WHERE cas."subjectId" = s."id"
  AND s."schoolId" IS NULL;

-- Fallback backfill for any unlinked subjects to the primary School
UPDATE "Subject" s
SET "schoolId" = (SELECT "id" FROM "School" ORDER BY "createdAt" ASC LIMIT 1)
WHERE s."schoolId" IS NULL
  AND EXISTS (SELECT 1 FROM "School");

ALTER TABLE "Subject"
  ALTER COLUMN "schoolId" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "Subject_schoolId_idx" ON "Subject"("schoolId");

DO $$ BEGIN
  ALTER TABLE "Subject"
    ADD CONSTRAINT "Subject_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
