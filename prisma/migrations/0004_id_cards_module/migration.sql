-- CreateTable: IdCard
CREATE TABLE IF NOT EXISTS "IdCard" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "holderType" TEXT NOT NULL,
    "studentId" TEXT,
    "staffId" TEXT,
    "cardNumber" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenCiphertext" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "issuedById" TEXT NOT NULL,
    "revokedById" TEXT,
    "photoStorageKey" TEXT,
    "photoMimeType" TEXT,
    "verificationCount" INTEGER NOT NULL DEFAULT 0,
    "lastVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_cardNumber_key" ON "IdCard"("cardNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "IdCard_tokenHash_key" ON "IdCard"("tokenHash");
CREATE INDEX IF NOT EXISTS "IdCard_schoolId_holderType_status_idx" ON "IdCard"("schoolId", "holderType", "status");
CREATE INDEX IF NOT EXISTS "IdCard_studentId_status_idx" ON "IdCard"("studentId", "status");
CREATE INDEX IF NOT EXISTS "IdCard_staffId_status_idx" ON "IdCard"("staffId", "status");

-- AddForeignKey (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_schoolId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_studentId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_staffId_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_issuedById_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IdCard_revokedById_fkey') THEN
    ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
