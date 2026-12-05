ALTER TABLE "Organization" ADD COLUMN "enabledModules" TEXT[] NOT NULL DEFAULT ARRAY['projects','ai']::TEXT[];
ALTER TABLE "Organization" ADD COLUMN "hiddenTabs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
