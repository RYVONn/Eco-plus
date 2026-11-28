-- CreateEnum
CREATE TYPE "PriceKind" AS ENUM ('buy', 'sell');

-- CreateTable
CREATE TABLE "material_prices" (
    "id" SERIAL NOT NULL,
    "materialTypeId" INTEGER NOT NULL,
    "kind" "PriceKind" NOT NULL,
    "pricePerKg" DECIMAL(10,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "factoryId" INTEGER,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "material_prices_materialTypeId_kind_effectiveFrom_idx" ON "material_prices"("materialTypeId", "kind", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "material_prices" ADD CONSTRAINT "material_prices_materialTypeId_fkey" FOREIGN KEY ("materialTypeId") REFERENCES "material_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_prices" ADD CONSTRAINT "material_prices_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "factories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_prices" ADD CONSTRAINT "material_prices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: one initial sell price per material, taken from the old column.
-- createdById: the oldest admin, else the oldest user. A fresh database has no materials, so nothing is inserted.
INSERT INTO "material_prices" ("materialTypeId", "kind", "pricePerKg", "effectiveFrom", "createdById")
SELECT m."id", 'sell', m."pricePerKg", TIMESTAMP '2000-01-01 00:00:00',
       (SELECT u."id" FROM "users" u ORDER BY (u."role" = 'admin') DESC, u."id" ASC LIMIT 1)
FROM "material_types" m
WHERE EXISTS (SELECT 1 FROM "users");

-- Append-only: a price is never changed or removed; a new price is a new row.
CREATE FUNCTION material_prices_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'material_prices is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER material_prices_no_update_delete
BEFORE UPDATE OR DELETE ON "material_prices"
FOR EACH ROW EXECUTE FUNCTION material_prices_append_only();
