-- AlterEnum
ALTER TYPE "TipAudience" ADD VALUE 'cafe';

-- Rollback: values cannot be dropped from a Postgres enum; hide the tips instead
-- (UPDATE "tips" SET "isActive" = false WHERE "audience" = 'cafe'), then recreate the type without 'cafe' if it must go.
