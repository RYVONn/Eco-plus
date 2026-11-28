import { Prisma } from '../generated/prisma/client.js';

export interface WeightRow {
  materialTypeId: number;
  material: string;
  weightKg: Prisma.Decimal;
  co2Factor: Prisma.Decimal | null;
  co2Source: string | null;
}

export interface MaterialImpact {
  materialTypeId: number;
  material: string;
  weightKg: string;
  co2Factor: string | null;
  co2Source: string | null;
  co2Kg: string | null;
}

export interface Impact {
  byMaterial: MaterialImpact[];
  totals: {
    weightKg: string;
    /** Sum over the materials that have a cited factor; null when none has one. */
    co2Kg: string | null;
    /** False when some weight has no factor, so the CO2 total covers only part of it. */
    co2Complete: boolean;
  };
}

const usable = (factor: Prisma.Decimal | null, source: string | null) => factor !== null && (source?.trim().length ?? 0) > 0;

/** Adds up kg per material. CO2 is weight x factor, only for materials whose factor has a cited source; the rest stay weight-only. */
export function computeImpact(rows: WeightRow[]): Impact {
  const merged = new Map<number, WeightRow>();
  for (const row of rows) {
    const known = merged.get(row.materialTypeId);
    merged.set(row.materialTypeId, known ? { ...known, weightKg: known.weightKg.plus(row.weightKg) } : row);
  }

  let totalKg = new Prisma.Decimal(0);
  let totalCo2 = new Prisma.Decimal(0);
  let anyFactor = false;
  let complete = true;

  const byMaterial = [...merged.values()]
    .filter((r) => r.weightKg.gt(0))
    .sort((a, b) => a.material.localeCompare(b.material))
    .map((r): MaterialImpact => {
      totalKg = totalKg.plus(r.weightKg);
      const hasFactor = usable(r.co2Factor, r.co2Source);
      const co2 = hasFactor ? r.weightKg.times(r.co2Factor!).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP) : null;
      if (co2) {
        totalCo2 = totalCo2.plus(co2);
        anyFactor = true;
      } else {
        complete = false;
      }
      return {
        materialTypeId: r.materialTypeId,
        material: r.material,
        weightKg: r.weightKg.toFixed(3),
        co2Factor: hasFactor ? r.co2Factor!.toString() : null,
        co2Source: hasFactor ? r.co2Source!.trim() : null,
        co2Kg: co2 ? co2.toFixed(3) : null,
      };
    });

  return { byMaterial, totals: { weightKg: totalKg.toFixed(3), co2Kg: anyFactor ? totalCo2.toFixed(3) : null, co2Complete: complete } };
}
