-- Preserve existing level-one completions and grants; new counters start at unlock.
ALTER TABLE "PlannerAchievementProgress" ADD COLUMN "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ADD COLUMN "completedAt" TIMESTAMP(3), ADD COLUMN "values" JSONB NOT NULL DEFAULT '{}', ADD COLUMN "peakRating" DOUBLE PRECISION NOT NULL DEFAULT 0;
UPDATE "PlannerAchievementProgress" p SET "startedAt"=l."activatedAt" FROM "PlannerAchievementLevel" l WHERE p."level"=l."level";
CREATE TABLE "PlannerAchievementEvent" (
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
 "kind" TEXT NOT NULL, "key" TEXT NOT NULL, "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "data" JSONB,
 PRIMARY KEY ("userId","kind","key")
);
CREATE INDEX "PlannerAchievementEvent_userId_kind_occurredAt_idx" ON "PlannerAchievementEvent"("userId","kind","occurredAt");
-- Normal task IDs remain globally deduplicated by the existing level-one ledger.
-- For recurrence, each already-due server-side occurrence can be credited only once.
CREATE FUNCTION planner_achievement_capture_extra() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t RECORD; h RECORD; zone TEXT; local_day DATE; origin_day DATE; total INTEGER; goal INTEGER; launch TIMESTAMP(3);
BEGIN
 IF TG_TABLE_NAME='StandaloneNote' THEN
   IF length(btrim(NEW."title"))>0 OR length(btrim(NEW."content"))>0 THEN
     INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt") VALUES (NEW."userId",'notes',NEW."id",NEW."createdAt") ON CONFLICT DO NOTHING;
   END IF;
 ELSIF TG_TABLE_NAME='AiTaskProposal' THEN
   IF NEW."status"='APPLIED' THEN
     INSERT INTO "PlannerAchievementEvent" ("userId","kind","key") VALUES (NEW."userId",'aiProposals',NEW."id") ON CONFLICT DO NOTHING;
   END IF;
 ELSIF TG_TABLE_NAME='TaskActivityEvent' THEN
   IF NEW."type"='status_changed' AND NEW."details"->>'afterStatus'='DONE' AND COALESCE(NEW."details"->>'beforeStatus','')<>'DONE' THEN
     SELECT * INTO t FROM "Task" WHERE "id"=NEW."taskId";
     IF t."taskType"='TASK' AND t."isRecurring" AND t."parentTaskId" IS NULL AND t."collaborationId" IS NULL AND NOT t."aiMonitoringEnabled"
        AND t."dueDate" IS NOT NULL AND t."dueDate"<=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' THEN
       INSERT INTO "PlannerAchievementEvent" ("userId","kind","key") VALUES (NEW."actorId",'recurrences',t."id"||':'||t."dueDate"::text) ON CONFLICT DO NOTHING;
     END IF;
   END IF;
 ELSIF TG_TABLE_NAME='HabitCompletion' THEN
   IF NEW."source"<>'MANUAL' THEN RETURN NEW; END IF;
   SELECT "activatedAt" INTO launch FROM "PlannerAchievementLevel" WHERE "level"=1;
   IF launch IS NULL OR NEW."createdAt"<launch OR NEW."completedAt"<launch THEN RETURN NEW; END IF;
   SELECT * INTO h FROM "Habit" WHERE "id"=NEW."habitId" AND "userId"=NEW."userId";
   IF NOT FOUND THEN RETURN NEW; END IF;
   SELECT "timeZone" INTO zone FROM "User" WHERE "id"=NEW."userId";
   IF zone IS NULL OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=zone) THEN zone:='UTC'; END IF;
   local_day:=(CURRENT_TIMESTAMP AT TIME ZONE zone)::date;
   origin_day:=((h."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date;
   -- No future or retrospective manual marks qualify for new achievement counters.
   IF NEW."dateKey"<>local_day::text OR ((NEW."completedAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date<>local_day OR ((NEW."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date<>local_day OR NEW."completedAt">CURRENT_TIMESTAMP AT TIME ZONE 'UTC' OR local_day<origin_day THEN RETURN NEW; END IF;
   IF h."durationMode"='UNTIL_DATE' AND h."endDate" IS NOT NULL AND local_day>h."endDate"::date THEN RETURN NEW; END IF;
   IF h."recurrenceType"='WEEKDAYS' AND NOT (h."weekdays" @> to_jsonb(ARRAY[extract(dow FROM local_day)::integer])) THEN RETURN NEW; END IF;
   IF h."recurrenceType"='INTERVAL' AND mod(local_day-origin_day,greatest(1,coalesce(h."intervalDays",1)))<>0 THEN RETURN NEW; END IF;
   SELECT coalesce(sum("amount"),0),coalesce(max("targetAtCompletion"),1) INTO total,goal FROM "HabitCompletion"
      WHERE "habitId"=NEW."habitId" AND "userId"=NEW."userId" AND "dateKey"=NEW."dateKey" AND "source"='MANUAL'
        AND "createdAt">=launch AND "completedAt">=launch AND "completedAt"<=CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
        AND (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date=local_day
        AND (("completedAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date=local_day;
   IF total>=goal THEN
     INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","data") VALUES
      (NEW."userId",'habitDays',NEW."habitId"||':'||NEW."dateKey",jsonb_build_object('habitId',NEW."habitId",'dateKey',NEW."dateKey",'recurrenceType',h."recurrenceType",'weekdays',h."weekdays",'intervalDays',h."intervalDays",'origin',origin_day::text)) ON CONFLICT DO NOTHING;
   END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_note AFTER INSERT OR UPDATE OF "title","content" ON "StandaloneNote" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_extra();
CREATE TRIGGER planner_achievement_ai AFTER INSERT OR UPDATE OF "status" ON "AiTaskProposal" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_extra();
CREATE TRIGGER planner_achievement_recurrence AFTER INSERT ON "TaskActivityEvent" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_extra();
CREATE TRIGGER planner_achievement_habit AFTER INSERT OR UPDATE OF "amount" ON "HabitCompletion" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_extra();
-- Peak rating is recorded at the actual server update, not at an arbitrary client poll.
CREATE FUNCTION planner_achievement_capture_rating() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."efficiencyScore">OLD."efficiencyScore" THEN
   UPDATE "PlannerAchievementProgress" SET "peakRating"=greatest("peakRating",NEW."efficiencyScore")
     WHERE "userId"=NEW."id" AND "completedAt" IS NULL AND "level" IN (5,8,10);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_rating AFTER UPDATE OF "efficiencyScore" ON "User" FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_rating();
