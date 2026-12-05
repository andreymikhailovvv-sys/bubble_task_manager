BEGIN;
ALTER TABLE "OrganizationScheduleEvent" ADD COLUMN "participantDetails" TEXT, ADD COLUMN "paymentComment" TEXT, ADD COLUMN "transport" TEXT, ADD COLUMN "recordedByMemberId" TEXT;
CREATE TABLE "OrganizationShiftPattern" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "memberId" TEXT NOT NULL,"teamName" TEXT NOT NULL,"anchorDay" TEXT NOT NULL,"workDays" INTEGER NOT NULL,"offDays" INTEGER NOT NULL,"startMinute" INTEGER NOT NULL,"endMinute" INTEGER NOT NULL,
 CHECK ("workDays" BETWEEN 1 AND 31 AND "offDays" BETWEEN 0 AND 31 AND "startMinute" BETWEEN 0 AND 1439 AND "endMinute" BETWEEN 1 AND 1440 AND "startMinute"<"endMinute")
);
CREATE UNIQUE INDEX "OrganizationShiftPattern_organizationId_memberId_key" ON "OrganizationShiftPattern"("organizationId","memberId");
CREATE TABLE "OrganizationShiftException" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "memberId" TEXT NOT NULL,"day" TEXT NOT NULL,"kind" TEXT NOT NULL,"startMinute" INTEGER,"endMinute" INTEGER,"note" TEXT,
 CHECK ("kind" IN ('WORK','OFF','LEAVE','SICK') AND (("kind"='WORK' AND "startMinute" IS NOT NULL AND "endMinute" IS NOT NULL AND "startMinute" BETWEEN 0 AND 1439 AND "endMinute" BETWEEN 1 AND 1440 AND "startMinute"<"endMinute") OR ("kind"<>'WORK' AND "startMinute" IS NULL AND "endMinute" IS NULL)))
);
CREATE UNIQUE INDEX "OrganizationShiftException_organizationId_memberId_day_key" ON "OrganizationShiftException"("organizationId","memberId","day");
CREATE INDEX "OrganizationShiftException_organizationId_day_idx" ON "OrganizationShiftException"("organizationId","day");
COMMIT;
