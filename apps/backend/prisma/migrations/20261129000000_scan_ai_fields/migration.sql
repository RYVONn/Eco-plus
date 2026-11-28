-- AlterTable
ALTER TABLE "bag_scans" ADD COLUMN     "aiFillLevel" DOUBLE PRECISION,
ADD COLUMN     "correctedContentType" TEXT,
ADD COLUMN     "modelVersion" TEXT,
ADD COLUMN     "userCorrected" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "trainingConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trainingConsentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "bag_scans_scannedAt_contentType_idx" ON "bag_scans"("scannedAt", "contentType");

-- A confident number must be a real fraction, and consent without a date is not allowed.
ALTER TABLE "bag_scans" ADD CONSTRAINT "bag_scans_ai_fill_level_range" CHECK ("aiFillLevel" IS NULL OR ("aiFillLevel" >= 0 AND "aiFillLevel" <= 1));
ALTER TABLE "users" ADD CONSTRAINT "users_training_consent_dated" CHECK ("trainingConsent" = false OR "trainingConsentAt" IS NOT NULL);
