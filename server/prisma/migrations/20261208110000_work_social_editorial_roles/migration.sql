BEGIN;
ALTER TABLE "OrganizationMember" ADD COLUMN "socialRole" TEXT NOT NULL DEFAULT 'viewer';
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_socialRole_check" CHECK ("socialRole" IN ('viewer','author','editor'));
COMMIT;
