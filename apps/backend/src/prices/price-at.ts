import type { Prisma } from '../generated/prisma/client.js';

export interface PriceRow {
  id: number;
  pricePerKg: Prisma.Decimal;
  effectiveFrom: Date;
  factoryId: number | null;
}

/** The price in force at `at`: a row for this factory beats a general row; within a group the newest effectiveFrom wins. */
export function pickPrice(rows: PriceRow[], at: Date, factoryId?: number | null): Prisma.Decimal | null {
  const inForce = rows.filter((r) => r.effectiveFrom.getTime() <= at.getTime());
  const newest = (list: PriceRow[]) =>
    list.reduce<PriceRow | null>(
      (best, r) =>
        !best || r.effectiveFrom.getTime() > best.effectiveFrom.getTime() || (r.effectiveFrom.getTime() === best.effectiveFrom.getTime() && r.id > best.id)
          ? r
          : best,
      null,
    );
  const own = factoryId ? newest(inForce.filter((r) => r.factoryId === factoryId)) : null;
  return (own ?? newest(inForce.filter((r) => r.factoryId === null)))?.pricePerKg ?? null;
}
