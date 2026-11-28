-- CreateEnum
CREATE TYPE "PayableBasis" AS ENUM ('pickup', 'factory', 'manual');

-- AlterTable
ALTER TABLE "supplier_shipments" ADD COLUMN     "diffKg" DECIMAL(12,3),
ADD COLUMN     "diffPct" DECIMAL(8,3),
ADD COLUMN     "flagged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payableBasis" "PayableBasis",
ADD COLUMN     "payableKg" DECIMAL(12,3),
ADD COLUMN     "payableReason" TEXT,
ADD COLUMN     "withinTolerance" BOOLEAN;

ALTER TABLE "supplier_shipments" ADD CONSTRAINT "supplier_shipments_payable_check" CHECK (
  ("payableKg" IS NULL AND "payableBasis" IS NULL) OR ("payableKg" IS NOT NULL AND "payableBasis" IS NOT NULL AND "payableKg" > 0)
);

-- The payable weight is decided once. After that it cannot be changed or cleared.
CREATE FUNCTION supplier_shipments_payable_once() RETURNS trigger AS $$
BEGIN
  IF OLD."payableKg" IS NOT NULL AND (
       NEW."payableKg" IS DISTINCT FROM OLD."payableKg"
    OR NEW."payableBasis" IS DISTINCT FROM OLD."payableBasis"
    OR NEW."payableReason" IS DISTINCT FROM OLD."payableReason") THEN
    RAISE EXCEPTION 'supplier_shipments payable weight is already decided'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER supplier_shipments_payable_once
  BEFORE UPDATE ON "supplier_shipments"
  FOR EACH ROW EXECUTE FUNCTION supplier_shipments_payable_once();
