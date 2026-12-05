BEGIN;
CREATE TABLE "OrganizationScheduleCustomer" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,"phone" TEXT,"email" TEXT,"notes" TEXT,"archivedAt" TIMESTAMP(3),"revision" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "OrganizationScheduleCustomer_organizationId_archivedAt_name_idx" ON "OrganizationScheduleCustomer"("organizationId","archivedAt","name");
ALTER TABLE "OrganizationScheduleEvent" ADD COLUMN "isDraft" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "sheetColumn" INTEGER, ADD COLUMN "customerId" TEXT REFERENCES "OrganizationScheduleCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrganizationScheduleEvent" ADD CONSTRAINT "WorkScheduleEvent_sheet_column_check" CHECK ("sheetColumn" IS NULL OR "sheetColumn" BETWEEN 0 AND 1999);
CREATE TABLE "OrganizationScheduleAnnotation" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "month" TEXT NOT NULL,"venueScope" TEXT NOT NULL,"cellKey" TEXT NOT NULL,"style" JSONB NOT NULL DEFAULT '{}',"comments" JSONB NOT NULL DEFAULT '[]',"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "WorkScheduleAnnotation_scope_key" ON "OrganizationScheduleAnnotation"("organizationId","month","venueScope","cellKey");
CREATE TABLE "OrganizationScheduleTaskLink" (
 "id" TEXT PRIMARY KEY,"eventId" TEXT NOT NULL REFERENCES "OrganizationScheduleEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "taskId" TEXT NOT NULL REFERENCES "OrganizationWorkTask"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OrganizationScheduleTaskLink_eventId_taskId_key" ON "OrganizationScheduleTaskLink"("eventId","taskId");
CREATE TABLE "OrganizationScheduleNotice" (
 "id" TEXT PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "recipientMemberId" TEXT NOT NULL,"eventId" TEXT NOT NULL,"kind" TEXT NOT NULL,"title" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"readAt" TIMESTAMP(3)
);
CREATE INDEX "WorkScheduleNotice_recipient_idx" ON "OrganizationScheduleNotice"("organizationId","recipientMemberId","readAt","createdAt");
COMMIT;
