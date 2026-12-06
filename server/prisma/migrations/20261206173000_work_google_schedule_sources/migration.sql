CREATE TABLE "OrganizationGoogleScheduleSource" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "venueItemId" TEXT NOT NULL, "spreadsheetId" TEXT NOT NULL, "sheetName" TEXT NOT NULL, "config" JSONB NOT NULL,
 "enabled" BOOLEAN NOT NULL DEFAULT false, "actorUserId" TEXT NOT NULL, "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "leaseToken" TEXT, "leaseUntil" TIMESTAMP(3), "lastRunAt" TIMESTAMP(3), "lastResult" JSONB, "previewAt" TIMESTAMP(3), "missingKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], "acknowledgedMissingKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "WorkGoogleSource_sheet_key" ON "OrganizationGoogleScheduleSource"("organizationId","spreadsheetId","sheetName");
CREATE INDEX "OrganizationGoogleScheduleSource_enabled_nextRunAt_idx" ON "OrganizationGoogleScheduleSource"("enabled","nextRunAt");
CREATE INDEX "OrganizationGoogleScheduleSource_organizationId_venueItemId_idx" ON "OrganizationGoogleScheduleSource"("organizationId","venueItemId");
CREATE TABLE "OrganizationGoogleScheduleRecord" (
 "id" TEXT PRIMARY KEY, "sourceId" TEXT NOT NULL REFERENCES "OrganizationGoogleScheduleSource"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "sourceKey" TEXT NOT NULL, "eventId" TEXT NOT NULL, "fingerprint" TEXT NOT NULL, "eventRevision" INTEGER NOT NULL
);
CREATE UNIQUE INDEX "OrganizationGoogleScheduleRecord_eventId_key" ON "OrganizationGoogleScheduleRecord"("eventId");
CREATE UNIQUE INDEX "OrganizationGoogleScheduleRecord_sourceId_sourceKey_key" ON "OrganizationGoogleScheduleRecord"("sourceId","sourceKey");
