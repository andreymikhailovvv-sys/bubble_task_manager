ALTER TABLE "User" ADD COLUMN "plannerMascotAccessories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "economicMascotAccessories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
