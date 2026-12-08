BEGIN;
CREATE TABLE "OrganizationSocialPlan" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "weekStart" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'draft',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK ("status" IN ('draft','ready_for_review','reviewed'))
);
CREATE UNIQUE INDEX "OrganizationSocialPlan_organizationId_weekStart_key" ON "OrganizationSocialPlan"("organizationId","weekStart");
CREATE UNIQUE INDEX "OrganizationSocialPlan_organizationId_id_key" ON "OrganizationSocialPlan"("organizationId","id");
CREATE TABLE "OrganizationSocialPost" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "planId" TEXT NOT NULL,
 "authorUserId" TEXT NOT NULL, "authorName" TEXT NOT NULL, "postDate" TEXT NOT NULL,
 "postTime" TEXT NOT NULL DEFAULT '', "title" TEXT NOT NULL, "body" TEXT NOT NULL,
 "source" TEXT NOT NULL DEFAULT '', "channel" TEXT NOT NULL DEFAULT '',
 "status" TEXT NOT NULL DEFAULT 'draft', "revision" INTEGER NOT NULL DEFAULT 1, "contentRevision" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 FOREIGN KEY ("organizationId","planId") REFERENCES "OrganizationSocialPlan"("organizationId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 CHECK ("status" IN ('draft','in_review','needs_fixes','rejected','approved','published')),
 CHECK ("revision">0 AND "contentRevision">0)
);
CREATE UNIQUE INDEX "OrganizationSocialPost_organizationId_id_key" ON "OrganizationSocialPost"("organizationId","id");
CREATE INDEX "OrganizationSocialPost_organizationId_postDate_postTime_idx" ON "OrganizationSocialPost"("organizationId","postDate","postTime");
CREATE INDEX "OrganizationSocialPost_organizationId_planId_idx" ON "OrganizationSocialPost"("organizationId","planId");
CREATE TABLE "OrganizationSocialComment" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "postId" TEXT NOT NULL,
 "authorUserId" TEXT NOT NULL, "authorName" TEXT NOT NULL, "parentId" TEXT,
 "selectedText" TEXT NOT NULL DEFAULT '', "selectionStart" INTEGER, "selectionEnd" INTEGER,
 "contentRevision" INTEGER NOT NULL, "text" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("organizationId","postId") REFERENCES "OrganizationSocialPost"("organizationId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "OrganizationSocialComment_organizationId_postId_createdAt_idx" ON "OrganizationSocialComment"("organizationId","postId","createdAt");
COMMIT;
