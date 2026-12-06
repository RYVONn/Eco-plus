import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bagToPickup, createTestApp, login, registerCustomer, TEST_PASSWORD } from './helpers.js';

// Scenarios from docs/qa/e2e-plan.md that no other e2e file covers on its own.
describe('QA scenarios', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;
  let pet: { id: number; pointFactor: unknown };

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
    pet = await prisma.materialType.findUniqueOrThrow({ where: { name: 'PET plastic' } });
  });
  afterAll(async () => {
    await app.close();
  });

  const weighBag = async (customer: Awaited<ReturnType<typeof registerCustomer>>, body: object, fillLevel = 0.9) => {
    const { pickup } = await bagToPickup(app, customer, { fillLevel });
    const id = pickup.body.shipment.id as number;
    await http().post(`/shipments/${id}/collect`).set(as(employee)).expect(200);
    return http().post(`/shipments/${id}/weigh`).set(as(employee)).send(body);
  };

  it('business big load: rejected for contamination gives no points and no stock, an accepted one gives no points either', async () => {
    const business = await registerCustomer(app, 'business');
    const stockBefore = (await prisma.batch.aggregate({ _sum: { weightKg: true } }))._sum.weightKg;

    const rejected = await weighBag(business, { materialTypeId: pet.id, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 80, accepted: false, rejectReason: 'Contaminated with food waste' });
    expect(rejected.status).toBe(201);
    expect(rejected.body.pointsAwarded ?? 0).toBe(0);
    expect((await prisma.batch.aggregate({ _sum: { weightKg: true } }))._sum.weightKg?.toString()).toBe(stockBefore?.toString());

    const accepted = await weighBag(business, { materialTypeId: pet.id, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 120, accepted: true });
    expect(accepted.status).toBe(201);
    expect(await prisma.pointsLedger.count({ where: { userId: business.id } })).toBe(0);
    expect((await prisma.batch.aggregate({ _sum: { weightKg: true } }))._sum.weightKg?.toNumber()).toBeCloseTo((stockBefore?.toNumber() ?? 0) + 120, 3);
  });

  it('an admin level change applies to new weighings only; points already earned stay as they were', async () => {
    const silver = await prisma.level.findUniqueOrThrow({ where: { name: 'Silver' } });
    const citizen = await registerCustomer(app);
    await prisma.citizenProfile.update({ where: { userId: citizen.id }, data: { totalPoints: silver.minPoints, levelId: silver.id } });
    const factor = Number(pet.pointFactor);
    try {
      const first = await weighBag(citizen, { materialTypeId: pet.id, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 10, accepted: true });
      expect(first.status).toBe(201);
      expect(first.body.pointsAwarded).toBe(Math.round(10 * factor * Number(silver.multiplier)));
      const earned = await prisma.pointsLedger.findFirstOrThrow({ where: { userId: citizen.id } });

      await http().patch(`/admin/levels/${silver.id}`).set(as(admin)).send({ multiplier: 1.2 }).expect(200);
      expect((await prisma.pointsLedger.findUniqueOrThrow({ where: { id: earned.id } })).points).toBe(earned.points);

      const second = await weighBag(citizen, { materialTypeId: pet.id, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 10, accepted: true });
      expect(second.body.pointsAwarded).toBe(Math.round(10 * factor * 1.2));
    } finally {
      await prisma.level.update({ where: { id: silver.id }, data: { multiplier: silver.multiplier } });
    }
  });

  it('an expired access token is refused, and the refresh token gets a working one', async () => {
    const short = await createTestApp([], { JWT_ACCESS_TTL: '1s' });
    try {
      const email = `qa-${randomUUID().slice(0, 8)}@example.test`;
      const reg = await request(short.getHttpServer()).post('/auth/register').send({ name: 'Expiry Test', email, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
      await request(short.getHttpServer()).get('/me/points').set(as(reg.body.accessToken)).expect(200);
      await new Promise((resolve) => setTimeout(resolve, 2100));
      await request(short.getHttpServer()).get('/me/points').set(as(reg.body.accessToken)).expect(401);
      const refreshed = await request(short.getHttpServer()).post('/auth/refresh').send({ refreshToken: reg.body.refreshToken }).expect(200);
      await request(short.getHttpServer()).get('/me/points').set(as(refreshed.body.accessToken)).expect(200);
    } finally {
      await short.close();
    }
  });
});
