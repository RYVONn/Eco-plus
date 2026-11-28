-- CreateEnum
CREATE TYPE "SlipSide" AS ENUM ('pickup', 'factory');

-- CreateTable
CREATE TABLE "weigh_slips" (
    "id" SERIAL NOT NULL,
    "supplierShipmentId" INTEGER NOT NULL,
    "side" "SlipSide" NOT NULL,
    "weightKg" DECIMAL(12,3) NOT NULL,
    "grossKg" DECIMAL(12,3),
    "tareKg" DECIMAL(12,3),
    "signedByName" TEXT NOT NULL,
    "signedByRole" TEXT NOT NULL,
    "slipNumber" TEXT,
    "fileUrl" TEXT NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weigh_slips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weigh_slips_supplierShipmentId_side_key" ON "weigh_slips"("supplierShipmentId", "side");

-- AddForeignKey
ALTER TABLE "weigh_slips" ADD CONSTRAINT "weigh_slips_supplierShipmentId_fkey" FOREIGN KEY ("supplierShipmentId") REFERENCES "supplier_shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_slips" ADD CONSTRAINT "weigh_slips_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "weigh_slips" ADD CONSTRAINT "weigh_slips_weights_check" CHECK (
  "weightKg" > 0
  AND ("grossKg" IS NULL OR "grossKg" >= 0)
  AND ("tareKg" IS NULL OR "tareKg" >= 0)
);

-- Immutable: a signed slip is never changed or removed.
CREATE FUNCTION weigh_slips_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'weigh_slips is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER weigh_slips_no_update_delete
  BEFORE UPDATE OR DELETE ON "weigh_slips"
  FOR EACH ROW EXECUTE FUNCTION weigh_slips_append_only();
