ALTER TABLE "EconomicOperation" ADD COLUMN "loanId" TEXT;
CREATE INDEX "EconomicOperation_userId_loanId_idx" ON "EconomicOperation"("userId", "loanId");
ALTER TABLE "EconomicOperation" ADD CONSTRAINT "EconomicOperation_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "EconomicLoan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
