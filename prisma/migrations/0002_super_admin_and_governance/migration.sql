-- CreateTable: Department
CREATE TABLE IF NOT EXISTS "Department" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "category" TEXT NOT NULL DEFAULT 'ACADEMIC',
    "headStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable: SchoolModuleAccess
CREATE TABLE IF NOT EXISTS "SchoolModuleAccess" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "allowedRoles" TEXT NOT NULL DEFAULT '[]',
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolModuleAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AuditLog
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "summary" TEXT NOT NULL,
    "metadata" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- AlterTable: ClassArm
ALTER TABLE "ClassArm" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

-- AlterTable: Subject
ALTER TABLE "Subject" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

-- AlterTable: Student
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';

-- AlterTable: Guardian
ALTER TABLE "Guardian"
  ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

-- AlterTable: Staff
ALTER TABLE "Staff"
  ADD COLUMN IF NOT EXISTS "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "staffType" TEXT NOT NULL DEFAULT 'TEACHING',
  ADD COLUMN IF NOT EXISTS "jobTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "delegatedPermissions" TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "moduleOverrides" TEXT NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "Department_schoolId_name_key" ON "Department"("schoolId", "name");
CREATE INDEX IF NOT EXISTS "Department_schoolId_category_idx" ON "Department"("schoolId", "category");
CREATE UNIQUE INDEX IF NOT EXISTS "SchoolModuleAccess_schoolId_moduleKey_key" ON "SchoolModuleAccess"("schoolId", "moduleKey");
CREATE INDEX IF NOT EXISTS "SchoolModuleAccess_schoolId_idx" ON "SchoolModuleAccess"("schoolId");
CREATE INDEX IF NOT EXISTS "AuditLog_schoolId_createdAt_idx" ON "AuditLog"("schoolId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_schoolId_action_createdAt_idx" ON "AuditLog"("schoolId", "action", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- Foreign Keys (idempotent guards)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Department_schoolId_fkey') THEN
    ALTER TABLE "Department" ADD CONSTRAINT "Department_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Department_headStaffId_fkey') THEN
    ALTER TABLE "Department" ADD CONSTRAINT "Department_headStaffId_fkey" FOREIGN KEY ("headStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ClassArm_departmentId_fkey') THEN
    ALTER TABLE "ClassArm" ADD CONSTRAINT "ClassArm_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Subject_departmentId_fkey') THEN
    ALTER TABLE "Subject" ADD CONSTRAINT "Subject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Staff_departmentId_fkey') THEN
    ALTER TABLE "Staff" ADD CONSTRAINT "Staff_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SchoolModuleAccess_schoolId_fkey') THEN
    ALTER TABLE "SchoolModuleAccess" ADD CONSTRAINT "SchoolModuleAccess_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SchoolModuleAccess_updatedById_fkey') THEN
    ALTER TABLE "SchoolModuleAccess" ADD CONSTRAINT "SchoolModuleAccess_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AuditLog_schoolId_fkey') THEN
    ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Data Backfill: Preserve existing staff categories & operational admin permissions
UPDATE "Staff" SET "staffType" = 'ADMINISTRATION' WHERE "role" = 'ADMIN' AND "staffType" = 'TEACHING';
UPDATE "Staff" SET "staffType" = 'NON_TEACHING' WHERE "role" IN ('BOARDING_STAFF', 'MEDICAL_STAFF') AND "staffType" = 'TEACHING';
UPDATE "Staff"
SET "delegatedPermissions" = '["MANAGE_STUDENTS","MANAGE_PARENTS","MANAGE_STAFF","MANAGE_ACADEMICS","MANAGE_ATTENDANCE","MANAGE_EXAMS","MANAGE_RESULTS","MANAGE_FEES","MANAGE_BOARDING","MANAGE_MEDICAL","MANAGE_CONDUCT","MANAGE_COMMUNICATIONS","VIEW_ANALYTICS"]'
WHERE "role" = 'ADMIN' AND "isSuperAdmin" = false AND "delegatedPermissions" = '[]';
