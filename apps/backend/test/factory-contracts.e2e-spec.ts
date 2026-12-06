import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  TEST_PASSWORD,
  createTestApp,
  login,
  uniqueContact,
} from './helpers.js';

describe('Factory contracts: admin creates, the factory only reads', () => {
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

  async function newFactory() {
    const f = await http()
      .post('/factories')
      .set(as(admin))
      .send({ name: 'Contract Co' })
      .expect(201);
    const contact = uniqueContact();
    await http()
      .post(`/factories/${f.body.id}/users`)
      .set(as(admin))
      .send({ name: 'Buyer', ...contact, password: TEST_PASSWORD })
      .expect(201);
    return { id: f.body.id as number, token: await login(app, contact.email) };
  }

  it('only the admin creates and ends; each factory sees only its own', async () => {
    const a = await newFactory();
    const b = await newFactory();
    const material = (await prisma.materialType.findFirstOrThrow()).id;
    const body = {
      factoryId: a.id,
      materialTypeId: material,
      kgPerPeriod: 2000,
      period: 'monthly',
      pricePerKg: 11.5,
      startsAt: '2026-12-01',
    };

    await http()
      .post('/factory-contracts')
      .set(as(a.token))
      .send(body)
      .expect(403);
    await http()
      .post('/factory-contracts')
      .set(as(admin))
      .send({ ...body, kgPerPeriod: 0 })
      .expect(422);
    await http()
      .post('/factory-contracts')
      .set(as(admin))
      .send({ ...body, factoryId: 999999 })
      .expect(404);
    const created = await http()
      .post('/factory-contracts')
      .set(as(admin))
      .send(body)
      .expect(201);
    expect(created.body.isActive).toBe(true);

    expect(
      (await http().get('/factory-contracts').set(as(a.token)).expect(200)).body
        .items,
    ).toHaveLength(1);
    expect(
      (await http().get('/factory-contracts').set(as(b.token)).expect(200)).body
        .items,
    ).toEqual([]);
    expect(
      (
        await http()
          .get(`/factory-contracts?factoryId=${a.id}`)
          .set(as(admin))
          .expect(200)
      ).body.items,
    ).toHaveLength(1);

    await http()
      .post(`/factory-contracts/${created.body.id}/end`)
      .set(as(a.token))
      .expect(403);
    const ended = await http()
      .post(`/factory-contracts/${created.body.id}/end`)
      .set(as(admin))
      .expect(200);
    expect(ended.body.isActive).toBe(false);
    await http()
      .post(`/factory-contracts/${created.body.id}/end`)
      .set(as(admin))
      .expect(404);
  });

  it('summarises what a factory bought and owes', async () => {
    const a = await newFactory();
    const s = await http()
      .get(`/factories/${a.id}/summary`)
      .set(as(admin))
      .expect(200);
    expect(s.body).toEqual({
      orders: 0,
      openOrders: 0,
      deliveredKg: 0,
      boughtAmount: 0,
      paidAmount: 0,
      unpaidAmount: 0,
    });
    await http().get(`/factories/${a.id}/summary`).set(as(a.token)).expect(403);
  });
});
