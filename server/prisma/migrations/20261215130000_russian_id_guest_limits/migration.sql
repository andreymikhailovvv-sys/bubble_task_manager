ALTER TABLE "User" ADD COLUMN "yandexSub" TEXT, ADD COLUMN "vkSub" TEXT;
CREATE UNIQUE INDEX "User_yandexSub_key" ON "User"("yandexSub");
CREATE UNIQUE INDEX "User_vkSub_key" ON "User"("vkSub");
ALTER TABLE "Task" ADD COLUMN "onboardingSample" BOOLEAN NOT NULL DEFAULT false;
-- Historical tutorial rows were created with this fixed prefix. New rows carry an explicit flag.
UPDATE "Task" SET "onboardingSample" = true WHERE title LIKE 'Обучение: %';
CREATE FUNCTION btm_enforce_guest_creation_limit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE limited boolean; quota integer; used bigint;
BEGIN
  IF TG_TABLE_NAME = 'Task' THEN
    IF NEW."onboardingSample" THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD."userId" = NEW."userId" AND (OLD."parentTaskId" IS NULL) = (NEW."parentTaskId" IS NULL) AND NOT OLD."onboardingSample" THEN RETURN NEW; END IF;
    END IF;
  END IF;
  -- Serialize all quota-affecting inserts for a user, including bulk and assistant paths.
  SELECT (("deviceId" IS NOT NULL AND "username" IS NULL AND "passwordHash" IS NULL AND "email" IS NULL AND "googleSub" IS NULL AND "telegramChatId" IS NULL AND "yandexSub" IS NULL AND "vkSub" IS NULL)
    OR ("trialCreditsPendingEmailVerification" AND "emailVerifiedAt" IS NULL AND "yandexSub" IS NULL AND "vkSub" IS NULL))
    INTO limited FROM "User" WHERE id = NEW."userId" FOR UPDATE;
  IF NOT COALESCE(limited,false) THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'Habit' THEN
    quota := 1;
    SELECT count(*) INTO used FROM "Habit" WHERE "userId" = NEW."userId" AND id <> NEW.id;
  ELSIF NEW."parentTaskId" IS NULL THEN
    quota := 5;
    SELECT count(*) INTO used FROM "Task" WHERE "userId" = NEW."userId" AND "parentTaskId" IS NULL AND NOT "onboardingSample" AND id <> NEW.id;
  ELSE
    quota := 20;
    SELECT count(*) INTO used FROM "Task" WHERE "userId" = NEW."userId" AND "parentTaskId" IS NOT NULL AND NOT "onboardingSample" AND id <> NEW.id;
  END IF;
  IF used >= quota THEN RAISE EXCEPTION 'BTM_GUEST_CREATION_LIMIT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER btm_task_guest_quota BEFORE INSERT OR UPDATE OF "userId","parentTaskId","onboardingSample" ON "Task" FOR EACH ROW EXECUTE FUNCTION btm_enforce_guest_creation_limit();
CREATE TRIGGER btm_habit_guest_quota BEFORE INSERT OR UPDATE OF "userId" ON "Habit" FOR EACH ROW EXECUTE FUNCTION btm_enforce_guest_creation_limit();
