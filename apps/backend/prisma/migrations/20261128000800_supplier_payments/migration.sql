-- CreateEnum
CREATE TYPE "SupplierPaymentStatus" AS ENUM ('due', 'paid');

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" SERIAL NOT NULL,
    "supplierShipmentId" INTEGER NOT NULL,
    "businessUserId" INTEGER NOT NULL,
    "payableKg" DECIMAL(12,3) NOT NULL,
    "pricePerKg" DECIMAL(10,2) NOT NULL,
    "amountDue" DECIMAL(12,2) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "SupplierPaymentStatus" NOT NULL DEFAULT 'due',
    "paidAt" TIMESTAMP(3),
    "paidById" INTEGER,
    "method" TEXT,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_supplierShipmentId_key" ON "supplier_payments"("supplierShipmentId");

-- CreateIndex
CREATE INDEX "supplier_payments_businessUserId_idx" ON "supplier_payments"("businessUserId");

-- CreateIndex
CREATE INDEX "supplier_payments_status_dueAt_idx" ON "supplier_payments"("status", "dueAt");

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplierShipmentId_fkey" FOREIGN KEY ("supplierShipmentId") REFERENCES "supplier_shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_businessUserId_fkey" FOREIGN KEY ("businessUserId") REFERENCES "business_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_amounts_check" CHECK (
  "payableKg" > 0 AND "pricePerKg" >= 0 AND "amountDue" >= 0
  AND (("status" = 'paid') = ("paidAt" IS NOT NULL))
);

-- Amounts and dates are fixed once the row exists; a payment is marked paid once; nothing is deleted.
CREATE FUNCTION supplier_payments_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'supplier_payments rows are never deleted'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD."status" = 'paid' THEN
    RAISE EXCEPTION 'supplier_payments row is already paid and cannot change'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW."supplierShipmentId" IS DISTINCT FROM OLD."supplierShipmentId"
     OR NEW."businessUserId" IS DISTINCT FROM OLD."businessUserId"
     OR NEW."payableKg" IS DISTINCT FROM OLD."payableKg"
     OR NEW."pricePerKg" IS DISTINCT FROM OLD."pricePerKg"
     OR NEW."amountDue" IS DISTINCT FROM OLD."amountDue"
     OR NEW."dueAt" IS DISTINCT FROM OLD."dueAt" THEN
    RAISE EXCEPTION 'supplier_payments amounts are fixed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER supplier_payments_guard
  BEFORE UPDATE OR DELETE ON "supplier_payments"
  FOR EACH ROW EXECUTE FUNCTION supplier_payments_guard();
