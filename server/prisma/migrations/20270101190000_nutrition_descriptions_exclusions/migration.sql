ALTER TABLE "NutritionEntry" ADD COLUMN "description" TEXT;
ALTER TABLE "NutritionDish" ADD COLUMN "description" TEXT;
CREATE TABLE "NutritionExclusion" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "nameKey" TEXT NOT NULL, "reason" TEXT NOT NULL, "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NutritionExclusion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NutritionExclusion_userId_nameKey_key" ON "NutritionExclusion"("userId","nameKey");
ALTER TABLE "NutritionExclusion" ADD CONSTRAINT "NutritionExclusion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
