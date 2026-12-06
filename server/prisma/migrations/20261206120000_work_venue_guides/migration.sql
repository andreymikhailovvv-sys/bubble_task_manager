BEGIN;
ALTER TABLE "OrganizationShiftPattern" ADD COLUMN "venueItemId" TEXT;
CREATE TABLE "OrganizationScheduleGuide" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "venueItemId" TEXT NOT NULL, "name" TEXT NOT NULL, "normalizedName" TEXT NOT NULL, "memberId" TEXT
);
CREATE UNIQUE INDEX "OrganizationScheduleGuide_org_venue_name_key" ON "OrganizationScheduleGuide"("organizationId","venueItemId","normalizedName");
CREATE INDEX "OrganizationScheduleGuide_organizationId_venueItemId_idx" ON "OrganizationScheduleGuide"("organizationId","venueItemId");
INSERT INTO "OrganizationScheduleGuide" ("id","organizationId","venueItemId","name","normalizedName","memberId")
SELECT DISTINCT ON (e."organizationId", e."venueItemId", lower(trim(g.name))) 'guide_' || md5(e."organizationId" || ':' || e."venueItemId" || ':' || lower(trim(g.name))), e."organizationId", e."venueItemId", trim(g.name), lower(trim(g.name)), NULL
FROM "OrganizationScheduleEvent" e CROSS JOIN LATERAL regexp_split_to_table(COALESCE(e."sheetText"->>'guideMemberIds',''), E'[;\\n]+') AS g(name)
WHERE e."venueItemId" IS NOT NULL AND length(trim(g.name)) BETWEEN 1 AND 160
ON CONFLICT DO NOTHING;
COMMIT;
