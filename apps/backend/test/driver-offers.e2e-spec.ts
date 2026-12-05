import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, bagToPickup, createTestApp, login, registerCustomer, uniqueContact } from './helpers.js';

describe('Pickups offered to the drivers nearby', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    await http().post('/vehicles').set(as(admin)).send({ plate: `O-${Date.now()}`, type: 'van', capacityKg: 800 }).expect(201);
  });
  afterAll(() => app.close());

  async function newDriver(position?: { lat: number; lng: number }) {
    const contact = uniqueContact();
    const created = await http().post('/drivers').set(as(admin)).send({ name: 'Nearby Driver', ...contact, password: TEST_PASSWORD, licenseNo: 'LIC-55555' }).expect(201);
    const token = await login(app, contact.email);
    if (position) await http().post('/driver/location').set(as(token)).send(position).expect(200);
    return { token, userId: created.body.userId as number };
  }

  const waitingFor = async (token: string, shipmentId: number) => {
    const res = await http().get('/driver/offers').set(as(token)).expect(200);
    return { body: res.body as { items: { shipmentId: number }[]; locationNeeded: boolean }, found: (res.body.items as { shipmentId: number }[]).some((i) => i.shipmentId === shipmentId) };
  };

  it('shows a new pickup only to drivers close to it, and the first to accept gets it', async () => {
    const near = await newDriver({ lat: 36.01, lng: 25.01 });
    const alsoNear = await newDriver({ lat: 36.02, lng: 25.0 });
    const far = await newDriver({ lat: 38, lng: 25 });
    const unknown = await newDriver();
    const customer = await registerCustomer(app);
    const { pickup } = await bagToPickup(app, customer, { fillLevel: 0.8, lat: 36, lng: 25 });
    const shipmentId = pickup.body.shipment.id as number;

    expect((await waitingFor(near.token, shipmentId)).found).toBe(true);
    expect((await waitingFor(alsoNear.token, shipmentId)).found).toBe(true);
    expect((await waitingFor(far.token, shipmentId)).found).toBe(false);
    expect((await waitingFor(unknown.token, shipmentId)).body).toMatchObject({ items: [], locationNeeded: true });
    expect(await prisma.notification.count({ where: { userId: near.userId, title: 'New pickup near you' } })).toBeGreaterThanOrEqual(1);

    const offer = (await http().get('/driver/offers').set(as(near.token)).expect(200)).body.items.find((i: { shipmentId: number }) => i.shipmentId === shipmentId);
    expect(Object.keys(offer).sort()).toEqual(['distanceKm', 'estimatedKg', 'material', 'requestedAt', 'shipmentId']);

    await http().post(`/driver/offers/${shipmentId}/accept`).set(as(far.token)).expect(409).expect((r) => expect(r.body.code).toBe('too_far'));
    await http().post(`/driver/offers/${shipmentId}/accept`).set(as(unknown.token)).expect(409).expect((r) => expect(r.body.code).toBe('location_needed'));

    const taken = await http().post(`/driver/offers/${shipmentId}/accept`).set(as(near.token)).expect(200);
    expect(taken.body).toMatchObject({ shipmentId });
    await http().post(`/driver/offers/${shipmentId}/accept`).set(as(alsoNear.token)).expect(409).expect((r) => expect(r.body.code).toBe('taken'));
    expect((await waitingFor(alsoNear.token, shipmentId)).found).toBe(false);

    const shipment = await prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { stop: { include: { route: true } }, request: true } });
    expect(shipment.status).toBe('assigned');
    expect(shipment.handoverCode).toMatch(/^[0-9]{6}$/);
    expect(shipment.stop?.route.driverId).toBe(near.userId);
    expect(shipment.request.status).toBe('scheduled');
    const told = await prisma.notification.findFirstOrThrow({ where: { userId: customer.id, title: 'A driver accepted your pickup' } });
    expect(told.body).toContain(shipment.handoverCode!);

    // The driver does not get the handover code.
    const mine = await http().get('/driver/routes').set(as(near.token)).expect(200);
    expect(JSON.stringify(mine.body)).not.toContain(shipment.handoverCode!);
  });

  it('adds a second accepted pickup to the same route, and customers and staff cannot use the offers', async () => {
    const driver = await newDriver({ lat: 36.01, lng: 25.01 });
    const customer = await registerCustomer(app);
    const first = (await bagToPickup(app, customer, { fillLevel: 0.7, lat: 36, lng: 25 })).pickup.body.shipment.id as number;
    const second = (await bagToPickup(app, customer, { fillLevel: 0.7, lat: 36.005, lng: 25.005 })).pickup.body.shipment.id as number;

    const a = await http().post(`/driver/offers/${first}/accept`).set(as(driver.token)).expect(200);
    const b = await http().post(`/driver/offers/${second}/accept`).set(as(driver.token)).expect(200);
    expect(b.body.routeId).toBe(a.body.routeId);
    expect(await prisma.routeStop.count({ where: { routeId: a.body.routeId } })).toBe(2);

    await http().get('/driver/offers').set(as(customer.token)).expect(403);
    await http().post(`/driver/offers/${first}/accept`).set(as(customer.token)).expect(403);
  });
});
