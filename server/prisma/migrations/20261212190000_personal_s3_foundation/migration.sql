ALTER TABLE "TaskAttachment" ADD COLUMN "objectKey" TEXT, ADD COLUMN "objectSha256" TEXT;
CREATE UNIQUE INDEX "TaskAttachment_objectKey_key" ON "TaskAttachment"("objectKey");

ALTER TABLE "AiConversationAttachment" ADD COLUMN "objectKey" TEXT, ADD COLUMN "objectSha256" TEXT;
CREATE UNIQUE INDEX "AiConversationAttachment_objectKey_key" ON "AiConversationAttachment"("objectKey");

ALTER TABLE "AiGeneratedDocument" ADD COLUMN "objectKey" TEXT, ADD COLUMN "objectSha256" TEXT;
CREATE UNIQUE INDEX "AiGeneratedDocument_objectKey_key" ON "AiGeneratedDocument"("objectKey");
