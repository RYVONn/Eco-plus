-- AlterTable
ALTER TABLE "supplier_shipments" ADD COLUMN "warehouseId" INTEGER, ADD COLUMN "stockBatchId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "supplier_shipments_stockBatchId_key" ON "supplier_shipments"("stockBatchId");

-- Rollback: DROP INDEX "supplier_shipments_stockBatchId_key"; ALTER TABLE "supplier_shipments" DROP COLUMN "stockBatchId", DROP COLUMN "warehouseId";
