BEGIN;
LOCK TABLE "Task" IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE "PlannerTaskCounter" ("scope" TEXT NOT NULL,"key" TEXT NOT NULL,"count" INTEGER NOT NULL,CONSTRAINT "PlannerTaskCounter_pkey" PRIMARY KEY ("scope","key"));
CREATE INDEX "PlannerTaskCounter_scope_count_idx" ON "PlannerTaskCounter"("scope","count");
INSERT INTO "PlannerTaskCounter" ("scope","key","count")
SELECT 'owner',"userId",count(*)::integer FROM "Task" GROUP BY "userId"
UNION ALL SELECT 'parent',"parentTaskId",count(*)::integer FROM "Task" WHERE "parentTaskId" IS NOT NULL GROUP BY "parentTaskId";
-- AFTER triggers count only successful writes, including bulk inserts and upserts.
CREATE FUNCTION btm_adjust_planner_task_counter(counter_scope text,counter_key text,delta integer,cap integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF counter_key IS NULL THEN RETURN; END IF;
 IF delta > 0 THEN
  INSERT INTO "PlannerTaskCounter" ("scope","key","count") VALUES (counter_scope,counter_key,1)
  ON CONFLICT ("scope","key") DO UPDATE SET "count"="PlannerTaskCounter"."count"+1 WHERE "PlannerTaskCounter"."count"<cap;
  IF NOT FOUND THEN
   IF counter_scope='owner' THEN RAISE EXCEPTION 'BTM_TASK_COUNT_LIMIT' USING ERRCODE='23514';
   ELSE RAISE EXCEPTION 'BTM_SUBTASK_COUNT_LIMIT' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  UPDATE "PlannerTaskCounter" SET "count"="count"-1 WHERE "scope"=counter_scope AND "key"=counter_key;
  DELETE FROM "PlannerTaskCounter" WHERE "scope"=counter_scope AND "key"=counter_key AND "count"=0;
 END IF;
END $$;
CREATE FUNCTION btm_count_planner_tasks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM btm_adjust_planner_task_counter('owner',NEW."userId",1,3000);
  PERFORM btm_adjust_planner_task_counter('parent',NEW."parentTaskId",1,500);
 ELSIF TG_OP='DELETE' THEN
  PERFORM btm_adjust_planner_task_counter('owner',OLD."userId",-1,3000);
  PERFORM btm_adjust_planner_task_counter('parent',OLD."parentTaskId",-1,500);
 ELSE
  IF NEW."userId" IS DISTINCT FROM OLD."userId" THEN
   PERFORM btm_adjust_planner_task_counter('owner',NEW."userId",1,3000);
   PERFORM btm_adjust_planner_task_counter('owner',OLD."userId",-1,3000);
  END IF;
  IF NEW."parentTaskId" IS DISTINCT FROM OLD."parentTaskId" THEN
   PERFORM btm_adjust_planner_task_counter('parent',NEW."parentTaskId",1,500);
   PERFORM btm_adjust_planner_task_counter('parent',OLD."parentTaskId",-1,500);
  END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER btm_planner_task_counter AFTER INSERT OR DELETE OR UPDATE OF "userId","parentTaskId" ON "Task" FOR EACH ROW EXECUTE FUNCTION btm_count_planner_tasks();
CREATE FUNCTION btm_reset_planner_task_counter() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN DELETE FROM "PlannerTaskCounter"; RETURN NULL; END $$;
CREATE TRIGGER btm_planner_task_counter_truncate AFTER TRUNCATE ON "Task" FOR EACH STATEMENT EXECUTE FUNCTION btm_reset_planner_task_counter();
-- Preserve historical oversized values; allow unchanged or shorter legacy text.
CREATE FUNCTION btm_guard_planner_text(value text,previous text,cap integer,field_label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF value IS DISTINCT FROM previous AND char_length(value)>cap AND (previous IS NULL OR char_length(value)>char_length(previous)) THEN
  RAISE EXCEPTION 'BTM_TEXT_LIMIT:%:%',field_label,cap USING ERRCODE='23514';
 END IF;
END $$;

CREATE FUNCTION btm_text_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."title",NULL,1000,'Task.title');
 ELSIF NEW."title" IS DISTINCT FROM OLD."title" THEN PERFORM btm_guard_planner_text(NEW."title",OLD."title",1000,'Task.title'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."description",NULL,120000,'Task.description');
 ELSIF NEW."description" IS DISTINCT FROM OLD."description" THEN PERFORM btm_guard_planner_text(NEW."description",OLD."description",120000,'Task.description'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."location",NULL,4000,'Task.location');
 ELSIF NEW."location" IS DISTINCT FROM OLD."location" THEN PERFORM btm_guard_planner_text(NEW."location",OLD."location",4000,'Task.location'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."recurrenceText",NULL,12000,'Task.recurrenceText');
 ELSIF NEW."recurrenceText" IS DISTINCT FROM OLD."recurrenceText" THEN PERFORM btm_guard_planner_text(NEW."recurrenceText",OLD."recurrenceText",12000,'Task.recurrenceText'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."recurrenceSummary",NULL,12000,'Task.recurrenceSummary');
 ELSIF NEW."recurrenceSummary" IS DISTINCT FROM OLD."recurrenceSummary" THEN PERFORM btm_guard_planner_text(NEW."recurrenceSummary",OLD."recurrenceSummary",12000,'Task.recurrenceSummary'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_task BEFORE INSERT OR UPDATE OF "title","description","location","recurrenceText","recurrenceSummary" ON "Task" FOR EACH ROW EXECUTE FUNCTION btm_text_task();

CREATE FUNCTION btm_text_taskcomment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,3000,'TaskComment.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",3000,'TaskComment.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_taskcomment BEFORE INSERT OR UPDATE OF "content" ON "TaskComment" FOR EACH ROW EXECUTE FUNCTION btm_text_taskcomment();

CREATE FUNCTION btm_text_taskaimessage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,250000,'TaskAiMessage.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",250000,'TaskAiMessage.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_taskaimessage BEFORE INSERT OR UPDATE OF "content" ON "TaskAiMessage" FOR EACH ROW EXECUTE FUNCTION btm_text_taskaimessage();

CREATE FUNCTION btm_text_generalaimessage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,250000,'GeneralAiMessage.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",250000,'GeneralAiMessage.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_generalaimessage BEFORE INSERT OR UPDATE OF "content" ON "GeneralAiMessage" FOR EACH ROW EXECUTE FUNCTION btm_text_generalaimessage();

CREATE FUNCTION btm_text_standalonenote() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."title",NULL,160,'StandaloneNote.title');
 ELSIF NEW."title" IS DISTINCT FROM OLD."title" THEN PERFORM btm_guard_planner_text(NEW."title",OLD."title",160,'StandaloneNote.title'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,120000,'StandaloneNote.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",120000,'StandaloneNote.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_standalonenote BEFORE INSERT OR UPDATE OF "title","content" ON "StandaloneNote" FOR EACH ROW EXECUTE FUNCTION btm_text_standalonenote();

CREATE FUNCTION btm_text_standalonenotegroup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."name",NULL,1000,'StandaloneNoteGroup.name');
 ELSIF NEW."name" IS DISTINCT FROM OLD."name" THEN PERFORM btm_guard_planner_text(NEW."name",OLD."name",1000,'StandaloneNoteGroup.name'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_standalonenotegroup BEFORE INSERT OR UPDATE OF "name" ON "StandaloneNoteGroup" FOR EACH ROW EXECUTE FUNCTION btm_text_standalonenotegroup();

CREATE FUNCTION btm_text_sphere() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."name",NULL,1000,'Sphere.name');
 ELSIF NEW."name" IS DISTINCT FROM OLD."name" THEN PERFORM btm_guard_planner_text(NEW."name",OLD."name",1000,'Sphere.name'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."generalPrompt",NULL,120000,'Sphere.generalPrompt');
 ELSIF NEW."generalPrompt" IS DISTINCT FROM OLD."generalPrompt" THEN PERFORM btm_guard_planner_text(NEW."generalPrompt",OLD."generalPrompt",120000,'Sphere.generalPrompt'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_sphere BEFORE INSERT OR UPDATE OF "name","generalPrompt" ON "Sphere" FOR EACH ROW EXECUTE FUNCTION btm_text_sphere();

CREATE FUNCTION btm_text_habit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."name",NULL,1000,'Habit.name');
 ELSIF NEW."name" IS DISTINCT FROM OLD."name" THEN PERFORM btm_guard_planner_text(NEW."name",OLD."name",1000,'Habit.name'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_habit BEFORE INSERT OR UPDATE OF "name" ON "Habit" FOR EACH ROW EXECUTE FUNCTION btm_text_habit();

CREATE FUNCTION btm_text_plannergoal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."title",NULL,1000,'PlannerGoal.title');
 ELSIF NEW."title" IS DISTINCT FROM OLD."title" THEN PERFORM btm_guard_planner_text(NEW."title",OLD."title",1000,'PlannerGoal.title'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."description",NULL,120000,'PlannerGoal.description');
 ELSIF NEW."description" IS DISTINCT FROM OLD."description" THEN PERFORM btm_guard_planner_text(NEW."description",OLD."description",120000,'PlannerGoal.description'); END IF;
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."actionLabel",NULL,1000,'PlannerGoal.actionLabel');
 ELSIF NEW."actionLabel" IS DISTINCT FROM OLD."actionLabel" THEN PERFORM btm_guard_planner_text(NEW."actionLabel",OLD."actionLabel",1000,'PlannerGoal.actionLabel'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_plannergoal BEFORE INSERT OR UPDATE OF "title","description","actionLabel" ON "PlannerGoal" FOR EACH ROW EXECUTE FUNCTION btm_text_plannergoal();

CREATE FUNCTION btm_text_aipinnedchatmemory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,120000,'AiPinnedChatMemory.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",120000,'AiPinnedChatMemory.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_aipinnedchatmemory BEFORE INSERT OR UPDATE OF "content" ON "AiPinnedChatMemory" FOR EACH ROW EXECUTE FUNCTION btm_text_aipinnedchatmemory();

CREATE FUNCTION btm_text_economicassistantmessage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM btm_guard_planner_text(NEW."content",NULL,250000,'EconomicAssistantMessage.content');
 ELSIF NEW."content" IS DISTINCT FROM OLD."content" THEN PERFORM btm_guard_planner_text(NEW."content",OLD."content",250000,'EconomicAssistantMessage.content'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER btm_text_economicassistantmessage BEFORE INSERT OR UPDATE OF "content" ON "EconomicAssistantMessage" FOR EACH ROW EXECUTE FUNCTION btm_text_economicassistantmessage();
CREATE TABLE "DatabaseSizeSample" ("day" TEXT NOT NULL,"bytes" BIGINT NOT NULL,"sampledAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "DatabaseSizeSample_pkey" PRIMARY KEY ("day"));
COMMIT;
