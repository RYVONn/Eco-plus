import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PricesService } from './prices.service.js';

const D = (v: string) => new Prisma.Decimal(v);

function fakeDb(rows: { id: number; pricePerKg: Prisma.Decimal; effectiveFrom: Date; factoryId: number | null }[], column = '3.00') {
  return {
    materialPrice: {
      findMany: ({ where }: { where: { effectiveFrom: { lte: Date } } }) => Promise.resolve(rows.filter((r) => r.effectiveFrom <= where.effectiveFrom.lte)),
    },
    materialType: { findUnique: () => Promise.resolve({ pricePerKg: D(column) }) },
  } as unknown as PrismaService;
}

describe('PricesService.priceAt', () => {
  const service = new PricesService({} as PrismaService);
  const rows = [
    { id: 1, pricePerKg: D('5.00'), effectiveFrom: new Date('2026-01-01'), factoryId: null },
    { id: 2, pricePerKg: D('6.00'), effectiveFrom: new Date('2026-06-01'), factoryId: null },
    { id: 3, pricePerKg: D('8.00'), effectiveFrom: new Date('2026-02-01'), factoryId: 4 },
  ];

  it('uses the row in force before and after a change', async () => {
    const db = fakeDb(rows);
    expect((await service.priceAt(db, 1, 'sell', new Date('2026-05-01'))).toString()).toBe('5');
    expect((await service.priceAt(db, 1, 'sell', new Date('2026-06-01'))).toString()).toBe('6');
  });

  it('prefers the factory row for that factory only', async () => {
    const db = fakeDb(rows);
    expect((await service.priceAt(db, 1, 'sell', new Date('2026-07-01'), 4)).toString()).toBe('8');
    expect((await service.priceAt(db, 1, 'sell', new Date('2026-07-01'), 5)).toString()).toBe('6');
  });

  it('falls back to the material column when no history applies yet', async () => {
    expect((await service.priceAt(fakeDb(rows), 1, 'sell', new Date('2025-01-01'))).toString()).toBe('3');
    expect((await service.priceAt(fakeDb([]), 1, 'buy', new Date())).toString()).toBe('3');
  });
});
