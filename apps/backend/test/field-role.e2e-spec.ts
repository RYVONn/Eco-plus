import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { todayIn } from '../src/common/dates.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, bagToPickup, createTestApp, login, registerCustomer, uniqueContact } from './helpers.js';

describe('Field role: a driver weighs at the customer', () => {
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
    petId = (await prisma.materialType.findUniqueOrThrow({ where: { name: 'PET plastic' } })).id;
    vehicleId = (await http().post('/vehicles').set(as(admin)).send({ plate: `F-${Date.now()}`, type: 'van', capacityKg: 800 }).expect(201)).body.id;
  });
  afterAll(() => app.close());

  async function driverOnRoute() {
    const contact = uniqueContact();
    const created = await http().post('/drivers').set(as(admin)).send({ name: 'Field Driver', ...contact, password: TEST_PASSWORD, licenseNo: 'LIC-77777' }).expect(201);
    const token = await login(app, contact.email);
    const customer = await registerCustomer(app);
    const { pickup } = await bagToPickup(app, customer, { fillLevel: 0.8, lat: 41, lng: 21 });
    const shipment = pickup.body.shipment as { id: number; qrCode: string };
    const route = await http()
      .post('/routes')
      .set(as(admin))
      .send({ driverId: created.body.userId, vehicleId, routeDate: todayIn('Africa/Cairo'), shipmentIds: [shipment.id], start: { lat: 41, lng: 21 } })
      .expect(201);
    await http().post(`/driver/routes/${route.body.id}/start`).set(as(token)).expect(200);
    return { token, customer, shipment, driverId: created.body.userId as number };
  }

  it('the customer sees where the driver is, only while the pickup is on the road', async () => {
    const { token, customer, shipment } = await driverOnRoute();
    const other = await registerCustomer(app);

    await http().post('/driver/location').set(as(token)).send({ lat: 41.01, lng: 21.02 }).expect(200);
    await http().post('/driver/location').set(as(token)).send({ lat: 999, lng: 21 }).expect(422);

    const seen = await http().get(`/shipments/${shipment.id}/tracking`).set(as(customer.token)).expect(200);
    expect(seen.body.driver).toMatchObject({ lat: 41.01, lng: 21.02 });
    expect(seen.body.destination).toEqual({ lat: 41, lng: 21 });
    await http().get(`/shipments/${shipment.id}/tracking`).set(as(other.token)).expect(403);
    await http().get(`/shipments/${shipment.id}/tracking`).set(as(token)).expect(403);
    await http().post('/driver/location').set(as(customer.token)).send({ lat: 1, lng: 1 }).expect(403);
  });

  it('collects with the code, weighs on the spot, and the customer gets points and a receipt', async () => {
    const { token, customer, shipment, driverId } = await driverOnRoute();
    const code = (await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).handoverCode!;

    const byQr = await http().get(`/shipments/by-qr/${shipment.qrCode}`).set(as(token)).expect(200);
    expect(byQr.body.id).toBe(shipment.id);
    expect(JSON.stringify(byQr.body)).not.toContain(code);
    const byId = await http().get(`/shipments/${shipment.id}`).set(as(token)).expect(200);
    expect(byId.body.handoverCode).toBeNull();
    // The weigh screen lists the materials before the driver can pick one.
    await http().get('/materials').set(as(token)).expect(200);

    await http().post(`/shipments/${shipment.id}/weigh`).set(as(token)).send({ scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 5, accepted: true, materialTypeId: petId }).expect(409);
    await http().post(`/driver/stops/${shipment.id}/collect`).set(as(token)).send({ handoverCode: code }).expect(200);

    const weigh = await http().post(`/shipments/${shipment.id}/weigh`).set(as(token)).send({ scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 5, accepted: true, materialTypeId: petId }).expect(201);
    expect(weigh.body.pointsAwarded).toBeGreaterThan(0);
    expect((await prisma.weighingRecord.findUniqueOrThrow({ where: { id: weigh.body.weighing.id } })).employeeId).toBe(driverId);

    const again = await http().post(`/shipments/${shipment.id}/weigh`).set(as(token)).send({ scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 5, accepted: true, materialTypeId: petId }).expect(200);
    expect(again.body.replay).toBe(true);

    const receipts = await http().get('/receipts').set(as(customer.token)).expect(200);
    expect(Number(receipts.body.items[0].weightKg)).toBe(5);
  });

  it('keeps the other rules: a driver cannot skip the code, a customer cannot weigh', async () => {
    const { token, customer, shipment } = await driverOnRoute();
    await http().post(`/shipments/${shipment.id}/collect`).set(as(token)).expect(403);
    await http().post(`/shipments/${shipment.id}/weigh`).set(as(customer.token)).send({ scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 5, accepted: true, materialTypeId: petId }).expect(403);
  });
});
