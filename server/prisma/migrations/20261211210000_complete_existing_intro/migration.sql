-- Existing accounts have already been introduced to the product. Complete only
-- level one, without resetting or granting fresh rating for historical actions.
-- New accounts created after this migration still complete the normal intro.
INSERT INTO "PlannerAchievementProgress" ("userId","level","startedAt","completedAt","values","catalogVersion")
SELECT u."id",1,u."createdAt",COALESCE(
  (SELECT min(p."startedAt") FROM "PlannerAchievementProgress" p WHERE p."userId"=u."id" AND p."level">1),
  CURRENT_TIMESTAMP), '{"workspaceEntry":1,"firstTask":1,"firstHabit":1}'::jsonb,0
FROM "User" u
ON CONFLICT ("userId","level") DO UPDATE SET
  "completedAt"=EXCLUDED."completedAt","values"=EXCLUDED."values","catalogVersion"=0
WHERE "PlannerAchievementProgress"."completedAt" IS NULL;
-- Start level two only for accounts without any higher progress; preserve all
-- existing starts, metrics and completed levels.
INSERT INTO "PlannerAchievementProgress" ("userId","level","startedAt","catalogVersion")
SELECT u."id",2,CURRENT_TIMESTAMP,2 FROM "User" u
WHERE NOT EXISTS (SELECT 1 FROM "PlannerAchievementProgress" p WHERE p."userId"=u."id" AND p."level">1)
ON CONFLICT ("userId","level") DO NOTHING;
