BEGIN;
DROP INDEX "OrganizationScheduleGuide_org_venue_name_key";
ALTER TABLE "OrganizationScheduleGuide" ALTER COLUMN "venueItemId" DROP NOT NULL;
UPDATE "OrganizationScheduleGuide" SET "normalizedName"=lower(regexp_replace(trim("name"), '[[:space:]]+', ' ', 'g'));
-- Prefer records with existing shifts, exceptions or linked accounts. Never delete
-- a distinct linked account or a guide that still owns shift data.
CREATE TEMP TABLE work_guide_duplicates ON COMMIT DROP AS
SELECT g."id", g."organizationId", g."memberId",
 first_value(g."id") OVER w AS primary_id,
 row_number() OVER w AS pos
FROM "OrganizationScheduleGuide" g
WINDOW w AS (PARTITION BY g."organizationId",g."normalizedName" ORDER BY
 (EXISTS(SELECT 1 FROM "OrganizationShiftPattern" p WHERE p."organizationId"=g."organizationId" AND p."memberId"='guide:'||g."id") OR EXISTS(SELECT 1 FROM "OrganizationShiftException" e WHERE e."organizationId"=g."organizationId" AND e."memberId"='guide:'||g."id")) DESC,
 (g."memberId" IS NOT NULL) DESC,g."id");
DELETE FROM "OrganizationScheduleGuide" g USING work_guide_duplicates d, "OrganizationScheduleGuide" p
WHERE d.pos>1 AND g."id"=d."id" AND p."id"=d.primary_id
 AND (g."memberId" IS NULL OR g."memberId"=p."memberId")
 AND NOT EXISTS(SELECT 1 FROM "OrganizationShiftPattern" s WHERE s."organizationId"=g."organizationId" AND s."memberId"='guide:'||g."id")
 AND NOT EXISTS(SELECT 1 FROM "OrganizationShiftException" s WHERE s."organizationId"=g."organizationId" AND s."memberId"='guide:'||g."id");
UPDATE "OrganizationScheduleGuide" g SET "normalizedName"=g."normalizedName"||'#legacy:'||g."id"
FROM work_guide_duplicates d WHERE d.pos>1 AND g."id"=d."id";
CREATE UNIQUE INDEX "WorkScheduleGuide_org_name_key" ON "OrganizationScheduleGuide"("organizationId","normalizedName");
-- Include names from existing records, including records without a venue.
INSERT INTO "OrganizationScheduleGuide" ("id","organizationId","name","normalizedName")
SELECT DISTINCT ON (e."organizationId",lower(regexp_replace(trim(n.name),'[[:space:]]+',' ','g')))
 'global_'||md5(e."organizationId"||':'||lower(regexp_replace(trim(n.name),'[[:space:]]+',' ','g'))),
 e."organizationId",regexp_replace(trim(n.name),'[[:space:]]+',' ','g'),lower(regexp_replace(trim(n.name),'[[:space:]]+',' ','g'))
FROM "OrganizationScheduleEvent" e CROSS JOIN LATERAL regexp_split_to_table(COALESCE(e."sheetText"->>'guideMemberIds',''), E'[;\\n]+') n(name)
WHERE length(trim(n.name)) BETWEEN 1 AND 160
ON CONFLICT DO NOTHING;
INSERT INTO "OrganizationScheduleGuide" ("id","organizationId","name","normalizedName","memberId")
SELECT DISTINCT ON (m."id") 'member_'||md5(m."organizationId"||':'||m."id"),m."organizationId",
 left(COALESCE(NULLIF(u."name",''),NULLIF(u."username",''),m."id"),160),
 lower(left(COALESCE(NULLIF(u."name",''),NULLIF(u."username",''),m."id"),160))||'#member:'||m."id",m."id"
FROM "OrganizationScheduleEvent" e JOIN "OrganizationMember" m ON m."organizationId"=e."organizationId" AND m."id"=ANY(e."guideMemberIds")
JOIN "User" u ON u."id"=m."userId"
WHERE NOT EXISTS(SELECT 1 FROM "OrganizationScheduleGuide" g WHERE g."organizationId"=m."organizationId" AND g."memberId"=m."id")
ON CONFLICT DO NOTHING;
COMMIT;
