ALTER TABLE "OrganizationSocialPost" ADD COLUMN "contentFileId" TEXT;
CREATE INDEX "OrganizationSocialPost_contentFileId_idx" ON "OrganizationSocialPost" ("contentFileId");
