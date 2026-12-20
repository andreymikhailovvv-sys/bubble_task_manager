CREATE TABLE "NotificationAnalysis" (
  "id" TEXT PRIMARY KEY,
  "batchKey" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished" BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "NotificationAnalysis_userId_createdAt_idx" ON "NotificationAnalysis"("userId","createdAt");
CREATE TABLE "NotificationAnalysisSettings" ("id" INTEGER PRIMARY KEY, "model" TEXT NOT NULL);
