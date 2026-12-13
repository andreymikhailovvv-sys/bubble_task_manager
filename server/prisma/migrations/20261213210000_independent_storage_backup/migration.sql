CREATE TABLE "StorageBackupRun" (
  "id" TEXT PRIMARY KEY,
  "status" TEXT NOT NULL DEFAULT 'RUNNING' CHECK ("status" IN ('RUNNING','COMPLETE','FAILED','PAUSED')),
  "targetHash" TEXT NOT NULL,
  "sourceHash" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "lastError" TEXT,
  "manifestKey" TEXT,
  "manifestHash" TEXT,
  "manifestSize" INTEGER
);
CREATE INDEX "StorageBackupRun_startedAt_idx" ON "StorageBackupRun"("startedAt");
CREATE TABLE "StorageBackupItem" (
  "runId" TEXT NOT NULL REFERENCES "StorageBackupRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sourceKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  PRIMARY KEY ("runId","sourceKey")
);
CREATE INDEX "StorageBackupItem_runId_verifiedAt_idx" ON "StorageBackupItem"("runId","verifiedAt");
-- Independent protection against concurrent manual and automatic starts.
CREATE UNIQUE INDEX "StorageBackupRun_single_active" ON "StorageBackupRun" ((1)) WHERE "status" IN ('RUNNING','PAUSED');
