-- Populate the directory from existing excursion records without rewriting their history.
WITH candidates AS (
 SELECT DISTINCT ON ("organizationId", lower(btrim("customerName")), coalesce(nullif(btrim("customerPhone"), ''), ''))
   "organizationId", btrim("customerName") AS name, nullif(btrim("customerPhone"), '') AS phone
 FROM "OrganizationScheduleEvent"
 WHERE kind = 'excursion' AND length(btrim("customerName")) BETWEEN 2 AND 240
   AND coalesce(length(btrim("customerPhone")), 0) <= 80
 ORDER BY "organizationId", lower(btrim("customerName")), coalesce(nullif(btrim("customerPhone"), ''), ''), "updatedAt" DESC, id
)
INSERT INTO "OrganizationScheduleCustomer" (id, "organizationId", name, phone, revision, "createdAt", "updatedAt")
SELECT 'work-customer-' || md5(json_build_array(c."organizationId", lower(c.name), c.phone)::text), c."organizationId", c.name, c.phone, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM candidates c
WHERE NOT EXISTS (
 SELECT 1 FROM "OrganizationScheduleCustomer" existing
 WHERE existing."organizationId" = c."organizationId" AND lower(btrim(existing.name)) = lower(c.name)
   AND coalesce(nullif(btrim(existing.phone), ''), '') = coalesce(c.phone, '')
)
ON CONFLICT (id) DO NOTHING;
