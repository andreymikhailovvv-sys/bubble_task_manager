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

CREATE UNIQUE INDEX "PersonalStorageCleanup_one_active" ON "PersonalStorageCleanup" ((1)) WHERE "status" IN ('AUDITING','AUDITED','CLEARING');
CREATE TABLE "PersonalStorageCleanupItem" (
  "runId" TEXT NOT NULL REFERENCES "PersonalStorageCleanup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL,
  "fileId" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "auditedAt" TIMESTAMP(3),
  "clearedAt" TIMESTAMP(3),
  PRIMARY KEY ("runId","sourceKey")
);
CREATE INDEX "PersonalStorageCleanupItem_runId_auditedAt_idx" ON "PersonalStorageCleanupItem"("runId","auditedAt");
CREATE INDEX "PersonalStorageCleanupItem_runId_clearedAt_idx" ON "PersonalStorageCleanupItem"("runId","clearedAt");
