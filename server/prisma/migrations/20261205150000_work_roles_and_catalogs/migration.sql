CREATE TABLE "OrganizationCustomRole" (
 "id" TEXT NOT NULL PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL, "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], "archivedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrganizationCustomRole_organizationId_name_key" ON "OrganizationCustomRole"("organizationId","name");
CREATE INDEX "OrganizationCustomRole_organizationId_archivedAt_idx" ON "OrganizationCustomRole"("organizationId","archivedAt");
ALTER TABLE "OrganizationMember" ADD COLUMN "customRoleId" TEXT;
ALTER TABLE "OrganizationInvitation" ADD COLUMN "customRoleId" TEXT;
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_customRoleId_fkey" FOREIGN KEY ("customRoleId") REFERENCES "OrganizationCustomRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_customRoleId_fkey" FOREIGN KEY ("customRoleId") REFERENCES "OrganizationCustomRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_custom_role_safe" CHECK ("customRoleId" IS NULL OR "role"='VIEWER');
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_custom_role_safe" CHECK ("customRoleId" IS NULL OR "role"='VIEWER');
CREATE INDEX "OrganizationMember_customRoleId_idx" ON "OrganizationMember"("customRoleId");
CREATE INDEX "OrganizationInvitation_customRoleId_idx" ON "OrganizationInvitation"("customRoleId");
CREATE TABLE "OrganizationDictionary" (
 "id" TEXT NOT NULL PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,"code" TEXT NOT NULL,"archivedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrganizationDictionary_organizationId_code_key" ON "OrganizationDictionary"("organizationId","code");
CREATE INDEX "OrganizationDictionary_organizationId_archivedAt_idx" ON "OrganizationDictionary"("organizationId","archivedAt");
CREATE TABLE "OrganizationDictionaryItem" (
 "id" TEXT NOT NULL PRIMARY KEY,"dictionaryId" TEXT NOT NULL REFERENCES "OrganizationDictionary"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "label" TEXT NOT NULL,"sortOrder" INTEGER NOT NULL DEFAULT 0,"color" TEXT,"archivedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrganizationDictionaryItem_dictionaryId_label_key" ON "OrganizationDictionaryItem"("dictionaryId","label");
CREATE INDEX "OrganizationDictionaryItem_dictionaryId_archivedAt_sortOrder_idx" ON "OrganizationDictionaryItem"("dictionaryId","archivedAt","sortOrder");
CREATE TABLE "OrganizationFieldDefinition" (
 "id" TEXT NOT NULL PRIMARY KEY,"organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "scope" TEXT NOT NULL,"name" TEXT NOT NULL,"kind" TEXT NOT NULL,"required" BOOLEAN NOT NULL DEFAULT false,"visible" BOOLEAN NOT NULL DEFAULT true,
 "sortOrder" INTEGER NOT NULL DEFAULT 0,"dictionaryId" TEXT REFERENCES "OrganizationDictionary"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "archivedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "OrganizationFieldDefinition_organizationId_scope_name_key" ON "OrganizationFieldDefinition"("organizationId","scope","name");
CREATE INDEX "OrganizationFieldDefinition_organizationId_scope_archivedAt_sortOrder_idx" ON "OrganizationFieldDefinition"("organizationId","scope","archivedAt","sortOrder");
CREATE INDEX "OrganizationFieldDefinition_dictionaryId_idx" ON "OrganizationFieldDefinition"("dictionaryId");
