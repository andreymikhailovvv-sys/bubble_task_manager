ALTER TABLE "NutritionEntry" ADD COLUMN "positions" JSONB;
CREATE TABLE "NutritionDish" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "name" TEXT NOT NULL, "nameKey" TEXT NOT NULL,
  "grams" DOUBLE PRECISION NOT NULL, "calories" DOUBLE PRECISION, "protein" DOUBLE PRECISION,
  "fat" DOUBLE PRECISION, "carbs" DOUBLE PRECISION, "positions" JSONB, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NutritionDish_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NutritionDish_userId_nameKey_key" ON "NutritionDish"("userId","nameKey");
CREATE INDEX "NutritionDish_userId_updatedAt_idx" ON "NutritionDish"("userId","updatedAt");
ALTER TABLE "NutritionDish" ADD CONSTRAINT "NutritionDish_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
