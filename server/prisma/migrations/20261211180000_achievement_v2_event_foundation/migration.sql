-- Additive event capture only. Do not change the active achievement catalog or
-- existing progress/grants until all v2 metrics and the transition are ready.
CREATE FUNCTION planner_achievement_capture_goal_v2() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt")
   VALUES (NEW."userId",'goalCreated',NEW."id",NEW."createdAt") ON CONFLICT DO NOTHING;
 ELSIF NEW."kind"='quantity' AND NEW."count">OLD."count" AND NEW."target"=OLD."target" THEN
   INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt","data")
   VALUES (NEW."userId",'goalProgress',NEW."id"||':'||gen_random_uuid()::text,clock_timestamp() AT TIME ZONE 'UTC',
     jsonb_build_object('goalId',NEW."id",'before',100.0*OLD."count"/NEW."target",'after',100.0*NEW."count"/NEW."target"))
   ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_goal_v2 AFTER INSERT OR UPDATE OF "count" ON "PlannerGoal"
 FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_goal_v2();

CREATE FUNCTION planner_achievement_capture_stage_v2() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total INTEGER; done INTEGER; owner_id TEXT;
BEGIN
 IF NEW."status"='DONE' AND OLD."status"<>'DONE' AND NEW."goalId" IS NOT NULL AND NEW."goalId"=OLD."goalId" THEN
   SELECT "userId" INTO owner_id FROM "PlannerGoal" WHERE "id"=NEW."goalId" AND "kind"='stages';
   IF owner_id IS NULL OR owner_id<>NEW."userId" THEN RETURN NEW; END IF;
   SELECT count(*)::integer,count(*) FILTER (WHERE "status"='DONE')::integer INTO total,done
     FROM "Task" WHERE "goalId"=NEW."goalId" AND "userId"=owner_id;
   IF total>0 AND done>0 THEN
     INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt","data")
     VALUES (owner_id,'goalProgress',NEW."goalId"||':'||gen_random_uuid()::text,clock_timestamp() AT TIME ZONE 'UTC',
       jsonb_build_object('goalId',NEW."goalId",'before',100.0*(done-1)/total,'after',100.0*done/total))
     ON CONFLICT DO NOTHING;
   END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_stage_v2 AFTER UPDATE OF "status" ON "Task"
 FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_stage_v2();

-- Only applied proposals with a real, newly created root task count.
CREATE FUNCTION planner_achievement_capture_ai_task_v2() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."status"<>'APPLIED' THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(
   CASE WHEN jsonb_typeof(NEW."operations")='array' THEN NEW."operations" ELSE '[]'::jsonb END
 ) a WHERE a->>'operation'='create_task') THEN RETURN NEW; END IF;
 INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt")
 SELECT NEW."userId",'aiTaskCreated',t."id",clock_timestamp() AT TIME ZONE 'UTC'
 FROM jsonb_array_elements_text(
   CASE WHEN jsonb_typeof(NEW."result"->'createdIds')='array' THEN NEW."result"->'createdIds' ELSE '[]'::jsonb END
 ) AS ids(id)
 JOIN "Task" t ON t."id"=ids.id AND t."userId"=NEW."userId"
 WHERE t."taskType"='TASK' AND t."parentTaskId" IS NULL
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_ai_task_v2 AFTER INSERT OR UPDATE OF "status","result" ON "AiTaskProposal"
 FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_ai_task_v2();

-- Preserve score and activity transitions for a future continuous threshold
-- calculation, including periods without persisted updates. No polling grants.
CREATE FUNCTION planner_achievement_capture_rating_history_v2() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."efficiencyScore" IS DISTINCT FROM OLD."efficiencyScore" OR
    NEW."efficiencyLastActivityAt" IS DISTINCT FROM OLD."efficiencyLastActivityAt" OR
    NEW."timeZone" IS DISTINCT FROM OLD."timeZone" THEN
   INSERT INTO "PlannerAchievementEvent" ("userId","kind","key","occurredAt","data")
   VALUES (NEW."id",'ratingHistory',gen_random_uuid()::text,clock_timestamp() AT TIME ZONE 'UTC',
     jsonb_build_object('before',OLD."efficiencyScore",'after',NEW."efficiencyScore",
       'beforeActivity',OLD."efficiencyLastActivityAt",'afterActivity',NEW."efficiencyLastActivityAt",
       'beforeZone',OLD."timeZone",'afterZone',NEW."timeZone"))
   ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER planner_achievement_rating_history_v2 AFTER UPDATE OF "efficiencyScore","efficiencyLastActivityAt","timeZone" ON "User"
 FOR EACH ROW EXECUTE FUNCTION planner_achievement_capture_rating_history_v2();
