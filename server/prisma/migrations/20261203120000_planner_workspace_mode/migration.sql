ALTER TABLE "User" ADD COLUMN "plannerWorkspaceMode" TEXT NOT NULL DEFAULT 'simple';
ALTER TABLE "User" ADD CONSTRAINT "User_plannerWorkspaceMode_check" CHECK ("plannerWorkspaceMode" IN ('simple', 'professional'));
