import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bagToPickup, createTestApp, login, registerCustomer } from './helpers.js';

describe('Points or cash for business pickups', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let employee: string;
  let petId: number;
  let price: number;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    employee = await login(app, 'employee@ecoplus.test');
    const pet = await prisma.materialType.findUniqueOrThrow({ where: { name: 'PET plastic' } });
    petId = pet.id;
    price = Number(pet.pricePerKg);
  });
  afterAll(async () => {
    await app.close();
  });

  async function weighed(customer: Awaited<ReturnType<typeof registerCustomer>>, reward?: 'points' | 'cash') {
    const { pickup } = await bagToPickup(app, customer, { fillLevel: 0.9, reward });
    expect(pickup.status).toBe(201);
    const id = pickup.body.shipment.id;
    await http().post(`/shipments/${id}/collect`).set(as(employee)).expect(200);
    const res = await http().post(`/shipments/${id}/weigh`).set(as(employee)).send({ materialTypeId: petId, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 10, accepted: true }).expect(201);
    return { pickup: pickup.body, res: res.body };
  }

  it('pays a business that chose cash, with no points entries', async () => {
    const biz = await registerCustomer(app, 'business');
    const { pickup, res } = await weighed(biz, 'cash');
    expect(pickup.request.reward).toBe('cash');
    expect(res.pointsAwarded).toBe(0);
    expect(Number(res.payout)).toBeCloseTo(10 * price, 2);
    expect(await prisma.pointsLedger.count({ where: { userId: biz.id } })).toBe(0);
    const stored = await prisma.weighingRecord.findUniqueOrThrow({ where: { id: res.weighing.id } });
    expect(Number(stored.payout)).toBeCloseTo(10 * price, 2);
  });

  it('gives no payout when a business does not pick cash', async () => {
    const biz = await registerCustomer(app, 'business');
    const { pickup, res } = await weighed(biz);
    expect(pickup.request.reward).toBe('points');
    expect(res.payout).toBeNull();
  });

  it('ignores cash for a citizen: points are earned and nothing is paid', async () => {
    const citizen = await registerCustomer(app);
    const { pickup, res } = await weighed(citizen, 'cash');
    expect(pickup.request.reward).toBe('points');
    expect(res.payout).toBeNull();
    expect(res.pointsAwarded).toBeGreaterThan(0);
  });
});
