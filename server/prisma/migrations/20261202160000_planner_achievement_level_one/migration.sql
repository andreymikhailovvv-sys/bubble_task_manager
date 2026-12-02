-- Activate only when this migration is actually applied. Never backfill.
CREATE TABLE "PlannerAchievementLevel" ("level" INTEGER NOT NULL PRIMARY KEY, "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO "PlannerAchievementLevel" ("level") VALUES (1);
CREATE TABLE "PlannerAchievementTask" ("userId" TEXT NOT NULL, "level" INTEGER NOT NULL, "taskId" TEXT NOT NULL, "isSubtask" BOOLEAN NOT NULL, "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PlannerAchievementTask_pkey" PRIMARY KEY ("userId","level","taskId"),
 CONSTRAINT "PlannerAchievementTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE INDEX "PlannerAchievementTask_userId_level_isSubtask_idx" ON "PlannerAchievementTask"("userId","level","isSubtask");
CREATE TABLE "PlannerAchievementProgress" ("userId" TEXT NOT NULL, "level" INTEGER NOT NULL, "bestHabitStreak" INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT "PlannerAchievementProgress_pkey" PRIMARY KEY ("userId","level"),
 CONSTRAINT "PlannerAchievementProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE);
-- The existing activity event is written transactionally by the task service.
-- Capture all platforms, deduplicate task IDs and keep earned completions after deletion.
CREATE FUNCTION planner_achievement_capture_task() RETURNS trigger LANGUAGE plpgsql AS $achievement$
BEGIN
 IF NEW."type" = 'status_changed' AND NEW."details"->>'afterStatus' = 'DONE'
    AND COALESCE(NEW."details"->>'beforeStatus','') <> 'DONE' THEN
   INSERT INTO "PlannerAchievementTask" ("userId","level","taskId","isSubtask","completedAt")
   SELECT NEW."actorId",1,t."id",t."parentTaskId" IS NOT NULL,NEW."createdAt"
   FROM "Task" t JOIN "PlannerAchievementLevel" l ON l."level"=1
   WHERE t."id"=NEW."taskId" AND t."taskType"='TASK' AND NEW."createdAt">=l."activatedAt"
   ON CONFLICT ("userId","level","taskId") DO NOTHING;
 END IF;
 RETURN NEW;
END;
$achievement$;
CREATE TRIGGER planner_achievement_task_event AFTER INSERT ON "TaskActivityEvent"
FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_task();
