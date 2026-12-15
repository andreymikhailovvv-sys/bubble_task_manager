CREATE TABLE "PersonalStoragePolicy" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "guestMiB" INTEGER NOT NULL DEFAULT 5,
  "freeMiB" INTEGER NOT NULL DEFAULT 50,
  "startMiB" INTEGER NOT NULL DEFAULT 100,
  "proMiB" INTEGER NOT NULL DEFAULT 200,
  "maxMiB" INTEGER NOT NULL DEFAULT 400,
  "capacityBytes" BIGINT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "personal_storage_policy_limits" CHECK (
    "guestMiB" >= 1 AND "guestMiB" <= "freeMiB" AND "freeMiB" <= "startMiB" AND "startMiB" <= "proMiB" AND "proMiB" <= "maxMiB" AND "maxMiB" <= 1048576 AND ("capacityBytes" IS NULL OR "capacityBytes" > 0)
  )
);
