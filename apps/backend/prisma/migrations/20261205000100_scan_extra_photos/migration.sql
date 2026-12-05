-- AlterTable
-- Rollback: ALTER TABLE "bag_scans" DROP COLUMN "extraImageUrls";
ALTER TABLE "bag_scans" ADD COLUMN     "extraImageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
