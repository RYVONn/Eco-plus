import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { todayIn } from '../src/common/dates.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  TEST_PASSWORD,
  bagToPickup,
  createTestApp,
  login,
  registerCustomer,
  uniqueContact,
} from './helpers.js';

describe('Shift history', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let vehicleId: number;
  let petId: number;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    petId = (
      await prisma.materialType.findUniqueOrThrow({
        where: { name: 'PET plastic' },
      })
    ).id;
    vehicleId = (
      await http()
        .post('/vehicles')
        .set(as(admin))
        .send({ plate: `S-${Date.now()}`, type: 'van', capacityKg: 800 })
        .expect(201)
    ).body.id;
  });
  afterAll(() => app.close());

  async function newDriver() {
    const contact = uniqueContact();
    const created = await http()
      .post('/drivers')
      .set(as(admin))
      .send({
        name: 'Shift Driver',
        ...contact,
        password: TEST_PASSWORD,
        licenseNo: 'LIC-31313',
      })
      .expect(201);
    return {
      token: await login(app, contact.email),
      userId: created.body.userId as number,
    };
  }

  it('records when the shift ran, who was met, what was collected and weighed, and what was left', async () => {
    const driver = await newDriver();
    const first = await registerCustomer(app);
    const second = await registerCustomer(app);
    const a = (
      await bagToPickup(app, first, { fillLevel: 0.8, lat: 42, lng: 22 })
    ).pickup.body.shipment as { id: number };
    const b = (
      await bagToPickup(app, second, { fillLevel: 0.6, lat: 42.01, lng: 22.01 })
    ).pickup.body.shipment as { id: number };
    const route = await http()
      .post('/routes')
      .set(as(admin))
      .send({
        driverId: driver.userId,
        vehicleId,
        routeDate: todayIn('Africa/Cairo'),
        shipmentIds: [a.id, b.id],
        start: { lat: 42, lng: 22 },
      })
      .expect(201);
    const routeId = route.body.id as number;

    expect(
      (await http().get('/driver/shifts').set(as(driver.token)).expect(200))
        .body.items,
    ).toEqual([]);

    await http()
      .post(`/driver/routes/${routeId}/start`)
      .set(as(driver.token))
      .expect(200);
    const code = (
      await prisma.shipment.findUniqueOrThrow({ where: { id: a.id } })
    ).handoverCode!;
    await http()
      .post(`/driver/stops/${a.id}/collect`)
      .set(as(driver.token))
      .send({ handoverCode: code })
      .expect(200);
    await http()
      .post(`/shipments/${a.id}/weigh`)
      .set(as(driver.token))
      .send({ scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 7.5, accepted: true, materialTypeId: petId })
      .expect(201);

    const running = (
      await http().get('/driver/shifts').set(as(driver.token)).expect(200)
    ).body.items[0];
    expect(running).toMatchObject({
      id: routeId,
      status: 'in_progress',
      finishedAt: null,
      durationMinutes: null,
    });
    expect(running.startedAt).toBeTruthy();

    await http()
      .post(`/driver/routes/${routeId}/finish`)
      .set(as(driver.token))
      .expect(200);

    const mine = (
      await http().get('/driver/shifts').set(as(driver.token)).expect(200)
    ).body.items;
    expect(mine).toHaveLength(1);
    const shift = mine[0];
    expect(shift).toMatchObject({
      id: routeId,
      status: 'done',
      vehicle: { id: vehicleId },
    });
    expect(shift.startedAt).toBeTruthy();
    expect(shift.finishedAt).toBeTruthy();
    expect(shift.durationMinutes).toBeGreaterThanOrEqual(0);
    expect(shift.totals).toEqual({
      stops: 1,
      collected: 1,
      notCollected: 0,
      weighedKg: 7.5,
    });
    expect(shift.stops).toHaveLength(1);
    expect(shift.stops[0]).toMatchObject({
      shipmentId: a.id,
      status: 'weighed',
      customer: { id: first.id },
      weighing: {
        weightKg: 7.5,
        accepted: true,
        material: 'PET plastic',
        weighedBy: 'Shift Driver',
      },
    });
    expect(shift.stops[0].collectedAt).toBeTruthy();
    expect(JSON.stringify(shift)).not.toContain(code);
    expect(shift.driver).toBeUndefined();

    const listed = (
      await http()
        .get(`/admin/shifts?driverId=${driver.userId}`)
        .set(as(admin))
        .expect(200)
    ).body.items;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      id: routeId,
      driver: { id: driver.userId, name: 'Shift Driver' },
      totals: { collected: 1, weighedKg: 7.5 },
    });

    const outsideDates = await http()
      .get(
        `/admin/shifts?driverId=${driver.userId}&from=2000-01-01&to=2000-01-02`,
      )
      .set(as(admin))
      .expect(200);
    expect(outsideDates.body.items).toEqual([]);
  });

  it('keeps each driver to their own shifts and the admin list to admins', async () => {
    const other = await newDriver();
    expect(
      (await http().get('/driver/shifts').set(as(other.token)).expect(200)).body
        .items,
    ).toEqual([]);
    const customer = await registerCustomer(app);
    await http().get('/admin/shifts').set(as(other.token)).expect(403);
    await http().get('/driver/shifts').set(as(customer.token)).expect(403);
    await http().get('/admin/shifts').set(as(customer.token)).expect(403);
    await http().get('/admin/shifts?from=yesterday').set(as(admin)).expect(422);
  });
});
