-- AlterTable
-- Rollback: ALTER TABLE "bag_scans" DROP COLUMN "extraContentTypes";
ALTER TABLE "bag_scans" ADD COLUMN     "extraContentTypes" TEXT[] DEFAULT ARRAY[]::TEXT[];
