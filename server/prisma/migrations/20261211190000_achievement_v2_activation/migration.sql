-- Completed levels/grants remain on their original catalog. Only the unfinished
-- current level adopts the new criteria. Preserve even retired level 11 history.
ALTER TABLE "PlannerAchievementProgress" ADD COLUMN "catalogVersion" INTEGER NOT NULL DEFAULT 1;
UPDATE "PlannerAchievementProgress" SET "catalogVersion"=2 WHERE "completedAt" IS NULL AND "level"<=10;
ALTER TABLE "PlannerAchievementProgress" ALTER COLUMN "catalogVersion" SET DEFAULT 2;
INSERT INTO "PlannerAchievementLevel" ("level") VALUES (2) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION planner_achievement_capture_rating() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."efficiencyScore">OLD."efficiencyScore" THEN
   UPDATE "PlannerAchievementProgress" SET "peakRating"=greatest("peakRating",NEW."efficiencyScore")
     WHERE "userId"=NEW."id" AND "completedAt" IS NULL AND "catalogVersion"=2 AND "level" IN (5,6,7,8);
 END IF;
 RETURN NEW;
END;
$$;
