-- Repair habit-day capture without modifying the already applied levels migration.
CREATE OR REPLACE FUNCTION planner_achievement_capture_extra() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t RECORD; h RECORD; zone TEXT; local_day DATE; origin_day DATE; total INTEGER; goal INTEGER; launch TIMESTAMP(3); observed_at TIMESTAMP(3);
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
   -- CURRENT_TIMESTAMP is frozen at transaction start and has microsecond
   -- precision. HabitCompletion timestamps are stored to millisecond precision.
   -- Use the actual trigger time, rounded to the same precision as the columns.
   observed_at:=(clock_timestamp() AT TIME ZONE 'UTC')::TIMESTAMP(3);
   local_day:=((observed_at AT TIME ZONE 'UTC') AT TIME ZONE zone)::date;
   origin_day:=((h."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date;
   -- No future or retrospective manual marks qualify for new achievement counters.
   IF NEW."dateKey"<>local_day::text OR ((NEW."completedAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date<>local_day OR ((NEW."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE zone)::date<>local_day OR NEW."completedAt">observed_at OR local_day<origin_day THEN RETURN NEW; END IF;
   IF h."durationMode"='UNTIL_DATE' AND h."endDate" IS NOT NULL AND local_day>h."endDate"::date THEN RETURN NEW; END IF;
   IF h."recurrenceType"='WEEKDAYS' AND NOT (h."weekdays" @> to_jsonb(ARRAY[extract(dow FROM local_day)::integer])) THEN RETURN NEW; END IF;
   IF h."recurrenceType"='INTERVAL' AND mod(local_day-origin_day,greatest(1,coalesce(h."intervalDays",1)))<>0 THEN RETURN NEW; END IF;
   SELECT coalesce(sum("amount"),0),coalesce(max("targetAtCompletion"),1) INTO total,goal FROM "HabitCompletion"
      WHERE "habitId"=NEW."habitId" AND "userId"=NEW."userId" AND "dateKey"=NEW."dateKey" AND "source"='MANUAL'
        AND "createdAt">=launch AND "completedAt">=launch AND "completedAt"<=observed_at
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
