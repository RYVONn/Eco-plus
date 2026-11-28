-- CreateTable
CREATE TABLE "supplier_contracts" (
    "id" SERIAL NOT NULL,
    "businessUserId" INTEGER NOT NULL,
    "materialTypeId" INTEGER NOT NULL,
    "buyPricePerKg" DECIMAL(10,2),
    "tolerancePct" DECIMAL(5,2) NOT NULL,
    "expectedMonthlyKg" DECIMAL(12,3) NOT NULL,
    "pickupSchedule" TEXT NOT NULL,
    "paymentTermsDays" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_contracts_businessUserId_materialTypeId_idx" ON "supplier_contracts"("businessUserId", "materialTypeId");

-- AddForeignKey
ALTER TABLE "supplier_contracts" ADD CONSTRAINT "supplier_contracts_businessUserId_fkey" FOREIGN KEY ("businessUserId") REFERENCES "business_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_contracts" ADD CONSTRAINT "supplier_contracts_materialTypeId_fkey" FOREIGN KEY ("materialTypeId") REFERENCES "material_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Values that make no sense are rejected by the database as well as by the API.
ALTER TABLE "supplier_contracts" ADD CONSTRAINT "supplier_contracts_values_check" CHECK (
  "tolerancePct" >= 0 AND "tolerancePct" <= 20
  AND "expectedMonthlyKg" >= 0
  AND "paymentTermsDays" >= 0
  AND ("buyPricePerKg" IS NULL OR "buyPricePerKg" >= 0)
);
