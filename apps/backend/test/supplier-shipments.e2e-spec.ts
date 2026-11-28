import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

describe('Supplier shipments', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;
  let driver: string;
  let driverId: number;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
    driver = await login(app, 'driver@ecoplus.test');
    driverId = (await prisma.user.findFirstOrThrow({ where: { email: 'driver@ecoplus.test' } })).id;
  });
  afterAll(async () => {
    await app.close();
  });

  async function newContract() {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Shipment test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    const res = await http()
      .post('/supplier-contracts')
      .set(as(admin))
      .send({
        businessUserId: supplier.id,
        materialTypeId: material.id,
        tolerancePct: 2,
        expectedMonthlyKg: 5000,
        pickupSchedule: 'Weekly',
        paymentTermsDays: 30,
        startsAt: '2027-01-01T00:00:00Z',
      })
      .expect(201);
    return res.body.id as number;
  }

  const plan = (token: string, contractId: number, extra: object = {}) =>
    http().post('/supplier-shipments').set(as(token)).send({ contractId, plannedDate: '2027-02-01T08:00:00Z', ...extra });
  const status = (token: string, id: number, to: string, extra: object = {}) =>
    http().patch(`/supplier-shipments/${id}/status`).set(as(token)).send({ status: to, ...extra });

  it('plans a shipment and walks it to picked_up and cancelled', async () => {
    const contractId = await newContract();
    const vehicle = await prisma.vehicle.findFirstOrThrow();
    const created = await plan(admin, contractId, { driverId, vehicleId: vehicle.id, transportCost: 600 }).expect(201);
    expect(created.body).toMatchObject({ status: 'scheduled', driverId, pickedUpAt: null });

    const picked = await status(admin, created.body.id, 'picked_up').expect(200);
    expect(picked.body.status).toBe('picked_up');
    expect(picked.body.pickedUpAt).not.toBeNull();

    await status(admin, created.body.id, 'scheduled').expect(409);
    const cancelled = await status(admin, created.body.id, 'cancelled').expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    await status(admin, created.body.id, 'picked_up').expect(409);
  });

  it('refuses an unknown or inactive contract, driver, vehicle or factory', async () => {
    const contractId = await newContract();
    await plan(admin, 999999).expect(422);
    await plan(admin, contractId, { driverId: 999999 }).expect(422);
    await plan(admin, contractId, { vehicleId: 999999 }).expect(422);
    await plan(admin, contractId, { factoryId: 999999 }).expect(422);
    await plan(admin, contractId, { transportCost: -1 }).expect(422);
    await http().patch(`/supplier-contracts/${contractId}`).set(as(admin)).send({ isActive: false }).expect(200);
    await plan(admin, contractId).expect(422);
  });

  it('weighed states cannot be set by hand, only by a signed slip', async () => {
    const contractId = await newContract();
    const s = await plan(admin, contractId).expect(201);
    await status(admin, s.body.id, 'picked_up').expect(200);
    const res = await status(admin, s.body.id, 'weighed_at_pickup').expect(409);
    expect(res.body.code ?? res.body.message?.code).toBe('set_by_slip');
  });

  it('role scoping: admin sees all, employee and driver only their own', async () => {
    const contractId = await newContract();
    const byAdminForDriver = await plan(admin, contractId, { driverId }).expect(201);
    const byEmployee = await plan(employee, contractId).expect(201);

    const ids = async (token: string) =>
      (await http().get('/supplier-shipments').query({ contractId }).set(as(token)).expect(200)).body.items.map((i: { id: number }) => i.id).sort((a: number, b: number) => a - b);

    expect(await ids(admin)).toEqual([byAdminForDriver.body.id, byEmployee.body.id].sort((a: number, b: number) => a - b));
    expect(await ids(employee)).toEqual([byEmployee.body.id]);
    expect(await ids(driver)).toEqual([byAdminForDriver.body.id]);

    await http().get(`/supplier-shipments/${byAdminForDriver.body.id}`).set(as(employee)).expect(404);
    await http().get(`/supplier-shipments/${byEmployee.body.id}`).set(as(driver)).expect(404);
    await http().get(`/supplier-shipments/${byAdminForDriver.body.id}`).set(as(driver)).expect(200);
    await status(employee, byAdminForDriver.body.id, 'picked_up').expect(404);
    await status(driver, byAdminForDriver.body.id, 'picked_up').expect(200);
  });

  it('only admin and employee can plan; only admin can cancel; others are refused', async () => {
    const contractId = await newContract();
    const customer = await registerCustomer(app, 'citizen');
    await plan(driver, contractId).expect(403);
    await plan(customer.token, contractId).expect(403);
    await http().get('/supplier-shipments').set(as(customer.token)).expect(403);

    const s = await plan(employee, contractId).expect(201);
    await status(employee, s.body.id, 'cancelled').expect(403);
    await status(admin, s.body.id, 'cancelled').expect(200);
  });
});
