CREATE TABLE "PersonalTaskObjectReservation" (
  "objectKey" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "size" INTEGER NOT NULL CHECK ("size" > 0),
  "state" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("state" IN ('PENDING','CLEANUP')),
  "nextAttemptAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PersonalTaskObjectReservation_state_nextAttemptAt_idx" ON "PersonalTaskObjectReservation"("state","nextAttemptAt");
CREATE INDEX "PersonalTaskObjectReservation_userId_state_idx" ON "PersonalTaskObjectReservation"("userId","state");

-- Also runs for database-side cascades (task, subtask, collaboration, user).
-- The deletion and durable cleanup intent commit together.
CREATE FUNCTION enqueue_personal_task_object_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."objectKey" IS NOT NULL THEN
    INSERT INTO "PersonalTaskObjectReservation" ("objectKey","userId","size","state","nextAttemptAt")
    VALUES (OLD."objectKey",OLD."userId",OLD."size",'CLEANUP',CURRENT_TIMESTAMP)
    ON CONFLICT ("objectKey") DO NOTHING;
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER personal_task_object_delete
AFTER DELETE ON "TaskAttachment"
FOR EACH ROW EXECUTE FUNCTION enqueue_personal_task_object_delete();
