CREATE TABLE "AiPinnedChatMemory" (
"id" TEXT NOT NULL, "userId" TEXT NOT NULL, "scope" TEXT NOT NULL, "taskId" TEXT,
"content" TEXT NOT NULL, "fingerprint" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "AiPinnedChatMemory_pkey" PRIMARY KEY ("id"),
CONSTRAINT "AiPinnedChatMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
CONSTRAINT "AiPinnedChatMemory_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE UNIQUE INDEX "AiPinnedChatMemory_userId_scope_fingerprint_key" ON "AiPinnedChatMemory"("userId","scope","fingerprint");
CREATE INDEX "AiPinnedChatMemory_userId_scope_createdAt_idx" ON "AiPinnedChatMemory"("userId","scope","createdAt");
CREATE INDEX "AiPinnedChatMemory_taskId_idx" ON "AiPinnedChatMemory"("taskId");
