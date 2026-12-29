ALTER TABLE "GeneralAiMessage" ADD COLUMN "nutritionProposalIds" JSONB;
ALTER TABLE "NutritionEntry" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';
CREATE TABLE "NutritionAiProposal" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "payload" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "entryId" TEXT, "entryUpdatedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "NutritionAiProposal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NutritionAiProposal_userId_createdAt_idx" ON "NutritionAiProposal"("userId","createdAt");
ALTER TABLE "NutritionAiProposal" ADD CONSTRAINT "NutritionAiProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "NutritionChatMessage" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "role" TEXT NOT NULL, "content" TEXT NOT NULL, "creditsSpentMilli" INTEGER,
 "webSearchUsed" BOOLEAN NOT NULL DEFAULT false, "webSources" JSONB, "webCitations" JSONB, "proposalIds" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "NutritionChatMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NutritionChatMessage_userId_createdAt_idx" ON "NutritionChatMessage"("userId","createdAt");
ALTER TABLE "NutritionChatMessage" ADD CONSTRAINT "NutritionChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
