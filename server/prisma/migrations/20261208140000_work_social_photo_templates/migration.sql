BEGIN;
ALTER TABLE "OrganizationSocialPost" ADD COLUMN "visualPhotos" JSONB;
UPDATE "OrganizationSocialPost" SET "rubric"='Интересные детали' WHERE lower(trim("rubric"))='три детали' AND "organizationId" IN (SELECT "id" FROM "Organization" WHERE "socialVisualPackage"='space-v1');
INSERT INTO "OrganizationSocialRubric" ("organizationId","key","name")
SELECT "organizationId",'интересные детали','Интересные детали' FROM "OrganizationSocialRubric" WHERE "key"='три детали' AND "organizationId" IN (SELECT "id" FROM "Organization" WHERE "socialVisualPackage"='space-v1')
ON CONFLICT ("organizationId","key") DO NOTHING;
DELETE FROM "OrganizationSocialRubric" WHERE "key"='три детали' AND "organizationId" IN (SELECT "id" FROM "Organization" WHERE "socialVisualPackage"='space-v1');
COMMIT;
