BEGIN;
CREATE TABLE "MarketingLink" (
  "slug" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingLink_pkey" PRIMARY KEY ("slug")
);
CREATE TABLE "MarketingDailyClick" (
  "slug" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "clicks" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "MarketingDailyClick_pkey" PRIMARY KEY ("slug","day","source"),
  CONSTRAINT "MarketingDailyClick_slug_fkey" FOREIGN KEY ("slug") REFERENCES "MarketingLink"("slug") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MarketingDailyClick_day_idx" ON "MarketingDailyClick"("day");
INSERT INTO "MarketingLink" ("slug","label") VALUES ('forum','Общая ссылка для форумов');
COMMIT;
