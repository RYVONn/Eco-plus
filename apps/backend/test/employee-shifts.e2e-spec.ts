import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  bagToPickup,
  createTestApp,
  login,
  registerCustomer,
} from './helpers.js';

describe('Employee shifts, profile and the scale photo', () => {
  let app: INestApplication;
  let employee: string;
  let petId: number;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    employee = await login(app, 'employee@ecoplus.test');
    const mats = await http().get('/materials').set(as(employee));
    petId = (mats.body.items ?? mats.body).find((m: { name: string }) =>
      /pet/i.test(m.name),
    ).id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('opens one shift at a time, closes it and keeps a history', async () => {
    await http().post('/employee/shifts/end').set(as(employee)).expect(409);
    await http().post('/employee/shifts/start').set(as(employee)).expect(201);
    await http().post('/employee/shifts/start').set(as(employee)).expect(409);
    const me = await http().get('/employee/me').set(as(employee)).expect(200);
    expect(me.body.openShift).not.toBeNull();
    expect(me.body.hiredAt).toBeTruthy();

    await http().post('/employee/shifts/end').set(as(employee)).expect(200);
    const hist = await http()
      .get('/employee/shifts')
      .set(as(employee))
      .expect(200);
    expect(hist.body.items[0].endedAt).not.toBeNull();
    expect(hist.body.items[0]).toHaveProperty('kg');
    const citizen = await registerCustomer(app);
    await http().get('/employee/me').set(as(citizen.token)).expect(403);
  });

  it('refuses a weighing without the photo of the scale', async () => {
    const customer = await registerCustomer(app);
    const { pickup } = await bagToPickup(app, customer, { fillLevel: 0.9 });
    const id = pickup.body.shipment.id as number;
    await http().post(`/shipments/${id}/collect`).set(as(employee)).expect(200);
    await http()
      .post(`/shipments/${id}/weigh`)
      .set(as(employee))
      .send({ materialTypeId: petId, actualWeightKg: 4, accepted: true })
      .expect(422);
    const ok = await http()
      .post(`/shipments/${id}/weigh`)
      .set(as(employee))
      .send({
        materialTypeId: petId,
        actualWeightKg: 4,
        accepted: true,
        scalePhotoUrl: '/uploads/11111111111111111111111111111111.jpg',
      })
      .expect(201);
    expect(ok.body.weighing.scalePhotoUrl).toBe(
      '/uploads/11111111111111111111111111111111.jpg',
    );
  });
});
