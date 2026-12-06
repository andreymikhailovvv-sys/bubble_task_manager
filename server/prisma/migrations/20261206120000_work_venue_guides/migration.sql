BEGIN;
ALTER TABLE "OrganizationShiftPattern" ADD COLUMN "venueItemId" TEXT;
CREATE TABLE "OrganizationScheduleGuide" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "venueItemId" TEXT NOT NULL, "name" TEXT NOT NULL, "normalizedName" TEXT NOT NULL, "memberId" TEXT
);
CREATE UNIQUE INDEX "OrganizationScheduleGuide_org_venue_name_key" ON "OrganizationScheduleGuide"("organizationId","venueItemId","normalizedName");
CREATE INDEX "OrganizationScheduleGuide_organizationId_venueItemId_idx" ON "OrganizationScheduleGuide"("organizationId","venueItemId");
COMMIT;
