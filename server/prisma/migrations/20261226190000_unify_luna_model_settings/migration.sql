-- Model choices are now server-managed. Historical AI usage and messages remain unchanged.
ALTER TABLE "Organization" ALTER COLUMN "aiModel" SET DEFAULT 'gpt-6-luna';
UPDATE "Organization" SET "aiModel" = 'gpt-6-luna' WHERE "aiModel" <> 'gpt-6-luna';
UPDATE "Task" SET "aiMonitoringModel" = 'gpt-6-luna' WHERE "aiMonitoringModel" <> 'gpt-6-luna';
UPDATE "TelegramAiChatPolicy" SET "monitorModel" = 'gpt-6-luna' WHERE "monitorModel" <> 'gpt-6-luna';
UPDATE "EmailMailbox" SET "monitorModel" = 'gpt-6-luna' WHERE "monitorModel" <> 'gpt-6-luna';
UPDATE "NotificationAnalysisSettings" SET "model" = 'gpt-6-luna' WHERE "model" <> 'gpt-6-luna';
UPDATE "User" SET "professionalAiModelSelection" = false WHERE "professionalAiModelSelection" = true;
