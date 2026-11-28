import { Prisma } from '../generated/prisma/client.js';

type Num = Prisma.Decimal | number | string;

export interface ToleranceResult {
  /** factory weight minus pickup weight: negative means weight was lost on the way */
  diffKg: Prisma.Decimal;
  /** diffKg as a percentage of the pickup weight, 3 decimals, same sign */
  diffPct: Prisma.Decimal;
  withinTolerance: boolean;
}

/**
 * Compares the factory weight with the pickup weight. Exactly on the limit counts as within.
 * The limit is tested on exact decimals (|diff| x 100 <= tolerance x pickup), not on the rounded percentage.
 */
export function checkTolerance(
  pickupKg: Num,
  factoryKg: Num,
  tolerancePct: Num,
): ToleranceResult {
  const pickup = new Prisma.Decimal(pickupKg);
  const factory = new Prisma.Decimal(factoryKg);
  const tolerance = new Prisma.Decimal(tolerancePct);
  if (pickup.lte(0)) throw new RangeError('The pickup weight must be more than 0.');
  if (factory.lt(0)) throw new RangeError('The factory weight cannot be negative.');
  if (tolerance.lt(0)) throw new RangeError('The tolerance cannot be negative.');

  const diffKg = factory.sub(pickup);
  const diffPct = diffKg.mul(100).div(pickup).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
  return { diffKg, diffPct, withinTolerance: diffKg.abs().mul(100).lte(tolerance.mul(pickup)) };
}
