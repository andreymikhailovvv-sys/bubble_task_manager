BEGIN;
ALTER TABLE "Organization" ALTER COLUMN "storageQuotaMiB" SET DEFAULT 0;
ALTER TABLE "Organization" ADD COLUMN "scheduleLayouts" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "OrganizationScheduleEvent" ADD COLUMN "sheetText" JSONB NOT NULL DEFAULT '{}';
-- Preserve the familiar grid for existing organizations with scheduling enabled.
UPDATE "Organization" SET "scheduleLayouts"='{"all":{"preset":"cosmos"}}'::jsonb WHERE 'schedule'=ANY("enabledModules");
COMMIT;
