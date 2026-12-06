-- Independent iOS outbox: never replay existing Android/web history.
ALTER TABLE "SystemNotification"
  ADD COLUMN "iosPushDispatchedAt" TIMESTAMP(3),
  ADD COLUMN "iosPushClaimedAt" TIMESTAMP(3),
  ADD COLUMN "iosPushAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "iosPushNextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "SystemNotification" SET "iosPushDispatchedAt" = CURRENT_TIMESTAMP;
CREATE INDEX "SystemNotification_iosPushDispatchedAt_iosPushNextAttemptAt_idx"
  ON "SystemNotification"("iosPushDispatchedAt", "iosPushNextAttemptAt");
CREATE TABLE "IosPushDevice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "environment" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IosPushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "IosPushDevice_installationId_key" ON "IosPushDevice"("installationId");
CREATE UNIQUE INDEX "IosPushDevice_token_key" ON "IosPushDevice"("token");
CREATE INDEX "IosPushDevice_userId_lastSeenAt_idx" ON "IosPushDevice"("userId", "lastSeenAt");
