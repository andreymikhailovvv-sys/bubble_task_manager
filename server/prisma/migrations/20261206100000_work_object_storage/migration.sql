BEGIN;
ALTER TABLE "Organization" ADD COLUMN "storageQuotaMiB" INTEGER NOT NULL DEFAULT 25600;
ALTER TABLE "Organization" ADD CONSTRAINT "WorkStorageQuota_check" CHECK ("storageQuotaMiB" BETWEEN 0 AND 1048576);
CREATE TABLE "OrganizationStorageFolder" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "parentId" TEXT, "name" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "OrganizationStorageFolder_organizationId_parentId_idx" ON "OrganizationStorageFolder"("organizationId","parentId");
CREATE TABLE "OrganizationStorageFile" (
 "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "folderId" TEXT, "name" TEXT NOT NULL, "objectKey" TEXT NOT NULL, "sizeBytes" INTEGER NOT NULL,
 "sha256" TEXT NOT NULL,"state" TEXT NOT NULL DEFAULT 'PENDING',"createdByUserId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK ("sizeBytes" BETWEEN 1 AND 26214400 AND "state" IN ('PENDING','READY','DELETING'))
);
CREATE UNIQUE INDEX "OrganizationStorageFile_objectKey_key" ON "OrganizationStorageFile"("objectKey");
CREATE INDEX "OrganizationStorageFile_organizationId_folderId_state_idx" ON "OrganizationStorageFile"("organizationId","folderId","state");
COMMIT;
