ALTER TABLE "NutritionEntry" ADD COLUMN "plannedAt" TIMESTAMP(3), ADD COLUMN "reminderProposalId" TEXT;
CREATE INDEX "NutritionEntry_plannedAt_reminderProposalId_idx" ON "NutritionEntry"("plannedAt", "reminderProposalId");
