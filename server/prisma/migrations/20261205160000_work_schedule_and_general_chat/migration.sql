BEGIN;

ALTER TABLE "Organization" ALTER COLUMN "enabledModules" SET DEFAULT ARRAY['projects']::TEXT[];
ALTER TABLE "Organization" ALTER COLUMN "hiddenTabs" SET DEFAULT ARRAY['ai']::TEXT[];
UPDATE "Organization" SET "enabledModules"=array_remove("enabledModules",'ai'), "hiddenTabs"=array_append(array_remove("hiddenTabs",'ai'),'ai');
UPDATE "OrganizationWorkTask" SET "aiMonitoringEnabled"=false,"aiMonitoringRevision"="aiMonitoringRevision"+1 WHERE "aiMonitoringEnabled"=true;
UPDATE "OrganizationAiMonitoringJob" SET "state"='CANCELLED' WHERE "state"='PENDING';
UPDATE "OrganizationCustomRole" SET "permissions"=array_remove("permissions",'ai.dispatch') WHERE 'ai.dispatch'=ANY("permissions");
CREATE TYPE "WorkScheduleStatus" AS ENUM ('SCHEDULED','HELD','MOVED','CANCELLED');
CREATE TABLE "OrganizationScheduleResource" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,"venueItemId" TEXT,"capacity" INTEGER,"archivedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "WorkScheduleResource_capacity_check" CHECK ("capacity" IS NULL OR "capacity">0)
);
CREATE UNIQUE INDEX "OrganizationScheduleResource_organizationId_name_key" ON "OrganizationScheduleResource"("organizationId","name");
CREATE INDEX "OrganizationScheduleResource_organizationId_archivedAt_idx" ON "OrganizationScheduleResource"("organizationId","archivedAt");
CREATE TABLE "OrganizationScheduleEvent" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "title" TEXT NOT NULL,"kind" TEXT NOT NULL DEFAULT 'excursion',"startsAt" TIMESTAMP(3) NOT NULL,"endsAt" TIMESTAMP(3) NOT NULL,
 "timeZone" TEXT NOT NULL DEFAULT 'Europe/Moscow',"status" "WorkScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
 "resourceId" TEXT REFERENCES "OrganizationScheduleResource"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "venueItemId" TEXT,"typeItemId" TEXT,"paymentItemId" TEXT,"sourceItemId" TEXT,"customerName" TEXT,"customerPhone" TEXT,
 "plannedParticipants" INTEGER,"actualParticipants" INTEGER,"guideMemberIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
 "notes" TEXT,"customValues" JSONB NOT NULL DEFAULT '{}',"seriesId" TEXT,"occurrence" INTEGER,"movedFromId" TEXT,
 "revision" INTEGER NOT NULL DEFAULT 1,"createdByUserId" TEXT NOT NULL,"updatedByUserId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "WorkScheduleEvent_time_check" CHECK ("endsAt">"startsAt"),
 CONSTRAINT "WorkScheduleEvent_participants_check" CHECK (("plannedParticipants" IS NULL OR "plannedParticipants">=0) AND ("actualParticipants" IS NULL OR "actualParticipants">=0))
);
CREATE UNIQUE INDEX "OrganizationScheduleEvent_movedFromId_key" ON "OrganizationScheduleEvent"("movedFromId");
CREATE INDEX "OrganizationScheduleEvent_organizationId_startsAt_endsAt_idx" ON "OrganizationScheduleEvent"("organizationId","startsAt","endsAt");
CREATE INDEX "OrganizationScheduleEvent_organizationId_resourceId_startsAt_idx" ON "OrganizationScheduleEvent"("organizationId","resourceId","startsAt");
CREATE INDEX "OrganizationScheduleEvent_organizationId_seriesId_idx" ON "OrganizationScheduleEvent"("organizationId","seriesId");
CREATE INDEX "OrganizationScheduleEvent_organizationId_status_startsAt_idx" ON "OrganizationScheduleEvent"("organizationId","status","startsAt");

COMMIT;
