import { Prisma } from '../generated/prisma/client.js';
import { type PriceRow, pickPrice } from './price-at.js';

const row = (id: number, price: string, from: string, factoryId: number | null = null): PriceRow => ({
  id,
  pricePerKg: new Prisma.Decimal(price),
  effectiveFrom: new Date(from),
  factoryId,
});

describe('pickPrice', () => {
  const rows = [row(1, '5.00', '2026-01-01'), row(2, '6.00', '2026-06-01'), row(3, '9.00', '2026-03-01', 7)];

  it('returns nothing before the first effectiveFrom', () => {
    expect(pickPrice(rows, new Date('2025-12-31T23:59:59Z'))).toBeNull();
  });

  it('switches exactly at effectiveFrom', () => {
    expect(pickPrice(rows, new Date('2026-05-31T23:59:59Z'))!.toString()).toBe('5');
    expect(pickPrice(rows, new Date('2026-06-01T00:00:00Z'))!.toString()).toBe('6');
  });

  it('a factory row beats the general row, but only for that factory and only once in force', () => {
    expect(pickPrice(rows, new Date('2026-07-01'), 7)!.toString()).toBe('9');
    expect(pickPrice(rows, new Date('2026-07-01'), 8)!.toString()).toBe('6');
    expect(pickPrice(rows, new Date('2026-02-01'), 7)!.toString()).toBe('5');
  });

  it('on equal effectiveFrom the later row wins', () => {
    expect(pickPrice([row(1, '5', '2026-01-01'), row(2, '8', '2026-01-01')], new Date('2026-02-01'))!.toString()).toBe('8');
  });
});
