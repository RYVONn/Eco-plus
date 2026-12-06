-- How a factory paid an invoice and the transfer receipt photo. Nullable: old invoices keep empty values.
ALTER TABLE "invoices" ADD COLUMN "paymentMethod" TEXT,
ADD COLUMN "proofUrl" TEXT,
ADD COLUMN "proofAt" TIMESTAMP(3);

-- Rollback: ALTER TABLE "invoices" DROP COLUMN "paymentMethod", DROP COLUMN "proofUrl", DROP COLUMN "proofAt";
