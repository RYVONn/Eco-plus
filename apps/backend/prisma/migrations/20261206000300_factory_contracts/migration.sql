-- CreateEnum
CREATE TYPE "ContractPeriod" AS ENUM ('weekly', 'monthly');

-- CreateTable
CREATE TABLE "factory_contracts" (
    "id" SERIAL NOT NULL,
    "factoryId" INTEGER NOT NULL,
    "materialTypeId" INTEGER NOT NULL,
    "kgPerPeriod" DECIMAL(12,3) NOT NULL,
    "period" "ContractPeriod" NOT NULL,
    "pricePerKg" DECIMAL(10,2) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "factory_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "factory_contracts_factoryId_isActive_idx" ON "factory_contracts"("factoryId", "isActive");

-- AddForeignKey
ALTER TABLE "factory_contracts" ADD CONSTRAINT "factory_contracts_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "factories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factory_contracts" ADD CONSTRAINT "factory_contracts_materialTypeId_fkey" FOREIGN KEY ("materialTypeId") REFERENCES "material_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rollback: DROP TABLE "factory_contracts"; DROP TYPE "ContractPeriod";
