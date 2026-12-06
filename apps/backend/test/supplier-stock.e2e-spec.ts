import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Buying from a supplier into a warehouse', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  it('adds the weighed goods to stock at the pickup slip', async () => {
    const supplier = await registerCustomer(app, 'business');
    const warehouse = await prisma.warehouse.findFirstOrThrow();
    const material = await prisma.materialType.create({
      data: {
        name: `Stock test ${Math.random().toString(36).slice(2, 10)}`,
        pointFactor: 1,
        pricePerKg: 5,
      },
    });
    const contract = await http()
      .post('/supplier-contracts')
      .set(as(admin))
      .send({
        businessUserId: supplier.id,
        materialTypeId: material.id,
        tolerancePct: 2,
        expectedMonthlyKg: 1000,
        pickupSchedule: 'Weekly',
        paymentTermsDays: 30,
        startsAt: '2027-01-01T00:00:00Z',
      })
      .expect(201);

    await http()
      .post('/supplier-shipments')
      .set(as(admin))
      .send({
        contractId: contract.body.id,
        plannedDate: '2027-02-01T08:00:00Z',
        warehouseId: 999999,
      })
      .expect(422);
    const made = await http()
      .post('/supplier-shipments')
      .set(as(admin))
      .send({
        contractId: contract.body.id,
        plannedDate: '2027-02-01T08:00:00Z',
        warehouseId: warehouse.id,
      })
      .expect(201);
    const id = made.body.id as number;
    await http()
      .patch(`/supplier-shipments/${id}/status`)
      .set(as(admin))
      .send({ status: 'picked_up' })
      .expect(200);
    await http()
      .post(`/supplier-shipments/${id}/slips`)
      .set(as(admin))
      .field('side', 'pickup')
      .field('weightKg', '800')
      .field('signedByName', 'Scale operator')
      .field('signedByRole', 'supplier')
      .attach('file', PDF, 'slip.pdf')
      .expect(201);

    const row = await prisma.supplierShipment.findUniqueOrThrow({
      where: { id },
    });
    expect(row.stockBatchId).not.toBeNull();
    const batch = await prisma.batch.findUniqueOrThrow({
      where: { id: row.stockBatchId! },
    });
    expect(batch.materialTypeId).toBe(material.id);
    expect(Number(batch.weightKg)).toBe(800);
    expect(batch.status).toBe('in_stock');
  });
});
