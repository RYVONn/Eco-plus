-- AlterTable
ALTER TABLE "factory_orders" ADD COLUMN     "supplierShipmentId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "factory_orders_supplierShipmentId_key" ON "factory_orders"("supplierShipmentId");

-- AddForeignKey
ALTER TABLE "factory_orders" ADD CONSTRAINT "factory_orders_supplierShipmentId_fkey" FOREIGN KEY ("supplierShipmentId") REFERENCES "supplier_shipments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
