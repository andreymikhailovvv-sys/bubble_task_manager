CREATE TABLE "NutritionProfile" (
  "userId" TEXT NOT NULL, "calories" INTEGER, "protein" INTEGER, "fat" INTEGER, "carbs" INTEGER, "waterMl" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NutritionProfile_pkey" PRIMARY KEY ("userId")
);
CREATE TABLE "NutritionEntry" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "day" TEXT NOT NULL, "kind" TEXT NOT NULL,
  "meal" TEXT, "name" TEXT, "grams" DOUBLE PRECISION, "calories" DOUBLE PRECISION,
  "protein" DOUBLE PRECISION, "fat" DOUBLE PRECISION, "carbs" DOUBLE PRECISION, "waterMl" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NutritionEntry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "NutritionEntry_userId_day_createdAt_idx" ON "NutritionEntry"("userId","day","createdAt");
ALTER TABLE "NutritionProfile" ADD CONSTRAINT "NutritionProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NutritionEntry" ADD CONSTRAINT "NutritionEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
