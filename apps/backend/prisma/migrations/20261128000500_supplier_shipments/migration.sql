-- CreateEnum
CREATE TYPE "SupplierShipmentStatus" AS ENUM ('scheduled', 'picked_up', 'weighed_at_pickup', 'delivered', 'weighed_at_factory', 'closed', 'cancelled');

-- CreateTable
CREATE TABLE "supplier_shipments" (
    "id" SERIAL NOT NULL,
    "contractId" INTEGER NOT NULL,
    "factoryId" INTEGER,
    "driverId" INTEGER,
    "vehicleId" INTEGER,
    "status" "SupplierShipmentStatus" NOT NULL DEFAULT 'scheduled',
    "plannedDate" TIMESTAMP(3) NOT NULL,
    "pickedUpAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "transportCost" DECIMAL(12,2),
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_shipments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_shipments_contractId_idx" ON "supplier_shipments"("contractId");

-- CreateIndex
CREATE INDEX "supplier_shipments_status_idx" ON "supplier_shipments"("status");

-- CreateIndex
CREATE INDEX "supplier_shipments_driverId_idx" ON "supplier_shipments"("driverId");

-- AddForeignKey
ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "supplier_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "factories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("userId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_transport_cost_check" CHECK ("transportCost" IS NULL OR "transportCost" >= 0);
