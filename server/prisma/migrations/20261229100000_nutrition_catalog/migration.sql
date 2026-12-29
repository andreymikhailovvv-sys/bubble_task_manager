CREATE TABLE "NutritionCatalogProduct" (
    "fdcId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "categoryId" INTEGER,
    "category" TEXT,
    "searchKey" TEXT NOT NULL,
    "calories" DOUBLE PRECISION,
    "protein" DOUBLE PRECISION,
    "fat" DOUBLE PRECISION,
    "carbs" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'USDA SR Legacy',
    CONSTRAINT "NutritionCatalogProduct_pkey" PRIMARY KEY ("fdcId")
);
CREATE INDEX "NutritionCatalogProduct_name_idx" ON "NutritionCatalogProduct"("name");
