ALTER TABLE "PersonalTaskObjectReservation" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'upload';
CREATE TABLE "PersonalStorageMigration" (
  "id" TEXT PRIMARY KEY,
  "status" TEXT NOT NULL DEFAULT 'IDLE' CHECK ("status" IN ('IDLE','RUNNING','PAUSED','FAILED','COMPLETE')),
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "copiedCount" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "lastKind" TEXT,
  "lastFileId" TEXT,
  "startedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
