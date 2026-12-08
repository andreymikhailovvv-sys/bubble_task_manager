BEGIN;
ALTER TABLE "Organization" ADD COLUMN "socialVisualPackage" TEXT NOT NULL DEFAULT '';
ALTER TABLE "OrganizationSocialPost" ADD COLUMN "rubric" TEXT NOT NULL DEFAULT '', ADD COLUMN "visual" JSONB;
CREATE TABLE "OrganizationSocialRubric" (
 "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "key" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 PRIMARY KEY ("organizationId","key")
);
COMMIT;
