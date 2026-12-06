-- When a shift started and ended. Nullable: routes finished before this migration keep empty times.
ALTER TABLE "routes" ADD COLUMN "startedAt" TIMESTAMP(3),
ADD COLUMN "finishedAt" TIMESTAMP(3);

-- Rollback: ALTER TABLE "routes" DROP COLUMN "startedAt", DROP COLUMN "finishedAt";
