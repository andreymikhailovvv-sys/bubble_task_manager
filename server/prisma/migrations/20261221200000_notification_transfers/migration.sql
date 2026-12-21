CREATE TABLE "NotificationTransfer" (
  "eventKey" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "fingerprint" TEXT NOT NULL,
  "incoming" BOOLEAN NOT NULL,
  "postedAt" TIMESTAMP(3) NOT NULL,
  "counterpart" TEXT
);
CREATE UNIQUE INDEX "NotificationTransfer_counterpart_key" ON "NotificationTransfer"("counterpart");
CREATE INDEX "NotificationTransfer_userId_postedAt_idx" ON "NotificationTransfer"("userId","postedAt");
