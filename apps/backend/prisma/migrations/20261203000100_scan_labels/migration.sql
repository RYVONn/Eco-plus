-- Human labels and a fixed train/val/test split for the AI dataset.
CREATE TYPE "DatasetSplit" AS ENUM ('train', 'val', 'test');

ALTER TABLE "bag_scans"
  ADD COLUMN "labelContentType" TEXT,
  ADD COLUMN "labelFillLevel" DOUBLE PRECISION,
  ADD COLUMN "labelContamination" DOUBLE PRECISION,
  ADD COLUMN "labeledById" INTEGER,
  ADD COLUMN "labeledAt" TIMESTAMP(3),
  ADD COLUMN "datasetSplit" "DatasetSplit";

ALTER TABLE "bag_scans" ADD CONSTRAINT "bag_scans_labeledById_fkey" FOREIGN KEY ("labeledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bag_scans" ADD CONSTRAINT "bag_scans_label_fill_range" CHECK ("labelFillLevel" IS NULL OR ("labelFillLevel" >= 0 AND "labelFillLevel" <= 1));
ALTER TABLE "bag_scans" ADD CONSTRAINT "bag_scans_label_contamination_range" CHECK ("labelContamination" IS NULL OR ("labelContamination" >= 0 AND "labelContamination" <= 1));

CREATE INDEX "bag_scans_datasetSplit_idx" ON "bag_scans"("datasetSplit");
