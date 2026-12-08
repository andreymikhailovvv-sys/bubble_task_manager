-- Preserve all existing earned progress. Old reward identifiers remain stable
-- in the service (old level N now displayed as N+1). The completion ledger
-- still uses level 1 as its global namespace; do not shift it.
BEGIN;
UPDATE "PlannerAchievementProgress" SET "level"=-"level";
UPDATE "PlannerAchievementProgress" SET "level"=1-"level" WHERE "level"<0;
CREATE OR REPLACE FUNCTION planner_achievement_capture_rating() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."efficiencyScore">OLD."efficiencyScore" THEN
   UPDATE "PlannerAchievementProgress" SET "peakRating"=greatest("peakRating",NEW."efficiencyScore")
     WHERE "userId"=NEW."id" AND "completedAt" IS NULL AND "level" IN (6,9,11);
 END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION planner_achievement_capture_creation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='Task' THEN
   IF NEW."taskType"='TASK' AND NEW."parentTaskId" IS NULL AND NEW."title" NOT LIKE 'Обучение: %' AND NEW."id" NOT LIKE 'onboarding-entry:%' THEN
     INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt") VALUES (NEW."userId",'firstTask','first',NEW."createdAt") ON CONFLICT DO NOTHING;
   END IF;
 ELSIF TG_TABLE_NAME='Habit' THEN
   INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt") VALUES (NEW."userId",'firstHabit','first',NEW."createdAt") ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_task_creation AFTER INSERT ON "Task" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_creation();
CREATE TRIGGER planner_achievement_habit_creation AFTER INSERT ON "Habit" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_creation();
DELETE FROM "Task" WHERE "id"='onboarding-entry:' || "userId" AND "title"='Обучение: Зайти в Планировыч';
COMMIT;
