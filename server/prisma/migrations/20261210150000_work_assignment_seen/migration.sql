ALTER TABLE "OrganizationWorkTask" ADD COLUMN "assignmentSeenAt" TIMESTAMP(3);
-- Existing assignments are considered already delivered; new or reassigned work is unread.
UPDATE "OrganizationWorkTask" SET "assignmentSeenAt" = "createdAt" WHERE "assignedMemberId" IS NOT NULL;
CREATE INDEX "WorkTask_assignee_unread_idx" ON "OrganizationWorkTask" ("assignedMemberId") WHERE "assignmentSeenAt" IS NULL;
CREATE FUNCTION work_reset_assignment_seen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."assignedMemberId" IS DISTINCT FROM OLD."assignedMemberId" THEN
  NEW."assignmentSeenAt" := NULL;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER work_reset_assignment_seen BEFORE UPDATE OF "assignedMemberId" ON "OrganizationWorkTask"
FOR EACH ROW EXECUTE FUNCTION work_reset_assignment_seen();
