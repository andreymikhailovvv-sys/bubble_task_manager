CREATE TABLE "PlannerGoal" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "title" TEXT NOT NULL, "description" TEXT, "sphereId" TEXT, "dueDate" TIMESTAMP(3) NOT NULL, "kind" TEXT NOT NULL, "actionLabel" TEXT, "target" INTEGER, "count" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "PlannerGoal_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "PlannerGoal_kind_check" CHECK (("kind"='quantity' AND "target" IS NOT NULL AND "target">0 AND "count">=0 AND "count"<="target" AND "actionLabel" IS NOT NULL) OR ("kind"='stages' AND "target" IS NULL AND "count"=0 AND "actionLabel" IS NULL))
);
ALTER TABLE "Task" ADD COLUMN "goalId" TEXT;
CREATE INDEX "PlannerGoal_userId_createdAt_idx" ON "PlannerGoal"("userId","createdAt");
CREATE INDEX "PlannerGoal_sphereId_idx" ON "PlannerGoal"("sphereId");
CREATE INDEX "Task_goalId_idx" ON "Task"("goalId");
ALTER TABLE "PlannerGoal" ADD CONSTRAINT "PlannerGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerGoal" ADD CONSTRAINT "PlannerGoal_sphereId_fkey" FOREIGN KEY ("sphereId") REFERENCES "Sphere"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "PlannerGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
