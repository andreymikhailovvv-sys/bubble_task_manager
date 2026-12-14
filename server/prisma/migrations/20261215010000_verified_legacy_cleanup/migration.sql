CREATE TABLE "PersonalStorageCleanup" (
  "id" TEXT PRIMARY KEY,
  "status" TEXT NOT NULL CHECK ("status" IN ('AUDITING','AUDITED','CLEARING','PAUSED','FAILED','COMPLETE')),
  "backupRunId" TEXT NOT NULL,
  "inventoryHash" TEXT NOT NULL,
  "totalCount" INTEGER NOT NULL,
  "auditedCount" INTEGER NOT NULL DEFAULT 0,
  "clearedCount" INTEGER NOT NULL DEFAULT 0,
  "clearedBytes" BIGINT NOT NULL DEFAULT 0,
  "lastKey" TEXT,
  "lastError" TEXT,
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "auditStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "auditedAt" TIMESTAMP(3),
  "cleanupStartedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
