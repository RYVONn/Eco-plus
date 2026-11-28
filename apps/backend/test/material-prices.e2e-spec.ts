import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, createTestApp, login, uniqueContact } from './helpers.js';

describe('Material price history', () => {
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

  async function newMaterial(pricePerKg = 10) {
    const res = await http()
      .post('/materials')
      .set(as(admin))
      .send({ name: `Price test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg })
      .expect(201);
    return res.body.id as number;
  }

  async function newFactory() {
    const f = await http().post('/factories').set(as(admin)).send({ name: 'Price Test Co' }).expect(201);
    const contact = uniqueContact();
    await http().post(`/factories/${f.body.id}/users`).set(as(admin)).send({ name: 'Buyer', ...contact, password: TEST_PASSWORD }).expect(201);
    return { id: f.body.id as number, token: await login(app, contact.email) };
  }

  const current = async (at?: string, factoryId?: number) => {
    const res = await http()
      .get('/material-prices/current')
      .query({ ...(at ? { at } : {}), ...(factoryId ? { factoryId } : {}) })
      .set(as(admin))
      .expect(200);
    return res.body.items as { materialTypeId: number; buyPricePerKg: string; sellPricePerKg: string }[];
  };

  it('admin adds a price, current returns it, history lists it, and the audit log has a row', async () => {
    const materialTypeId = await newMaterial(10);
    const added = await http()
      .post('/material-prices')
      .set(as(admin))
      .send({ materialTypeId, kind: 'buy', pricePerKg: 6, effectiveFrom: '2020-01-01T00:00:00Z' })
      .expect(201);
    expect(Number(added.body.pricePerKg)).toBe(6);

    const row = (await current()).find((i) => i.materialTypeId === materialTypeId)!;
    expect(Number(row.buyPricePerKg)).toBe(6);
    expect(Number(row.sellPricePerKg)).toBe(10);

    const history = await http().get('/material-prices').query({ materialTypeId, kind: 'buy' }).set(as(admin)).expect(200);
    expect(history.body.items.map((p: { id: number }) => p.id)).toEqual([added.body.id]);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'material_price_set' }, orderBy: { id: 'desc' } });
    expect((audit!.details as { priceId: number }).priceId).toBe(added.body.id);
  });

  it('a price that starts later does not apply yet, and a factory price applies only to that factory', async () => {
    const materialTypeId = await newMaterial(10);
    const factory = await newFactory();
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId, kind: 'sell', pricePerKg: 12, effectiveFrom: '2999-01-01T00:00:00Z' }).expect(201);
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId, kind: 'sell', pricePerKg: 9, factoryId: factory.id, effectiveFrom: '2020-01-01T00:00:00Z' }).expect(201);

    const pick = (items: { materialTypeId: number; sellPricePerKg: string }[]) => Number(items.find((i) => i.materialTypeId === materialTypeId)!.sellPricePerKg);
    expect(pick(await current())).toBe(10);
    expect(pick(await current('2999-06-01T00:00:00Z'))).toBe(12);
    expect(pick(await current(undefined, factory.id))).toBe(9);
  });

  it('only an admin can add or read prices', async () => {
    const materialTypeId = await newMaterial();
    const factory = await newFactory();
    await http().post('/material-prices').set(as(factory.token)).send({ materialTypeId, kind: 'sell', pricePerKg: 1 }).expect(403);
    await http().get('/material-prices').set(as(factory.token)).expect(403);
    await http().get('/material-prices/current').set(as(factory.token)).expect(403);
    await http().post('/material-prices').send({ materialTypeId, kind: 'sell', pricePerKg: 1 }).expect(401);
  });

  it('rejects a negative price, a bad kind and an unknown material', async () => {
    const materialTypeId = await newMaterial();
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId, kind: 'sell', pricePerKg: -1 }).expect(422);
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId, kind: 'rent', pricePerKg: 1 }).expect(422);
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId: 999999, kind: 'sell', pricePerKg: 1 }).expect(404);
  });

  it('is append-only in the database', async () => {
    const materialTypeId = await newMaterial();
    const row = await prisma.materialPrice.findFirstOrThrow({ where: { materialTypeId } });
    await expect(prisma.materialPrice.update({ where: { id: row.id }, data: { pricePerKg: 1 } })).rejects.toThrow(/append-only/);
    await expect(prisma.materialPrice.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
  });

  it('a new price changes later orders only; the old order keeps its unit price', async () => {
    const materialTypeId = await newMaterial(10);
    const factory = await newFactory();
    const warehouse = await prisma.warehouse.findFirstOrThrow();
    await prisma.batch.create({ data: { warehouseId: warehouse.id, materialTypeId, weightKg: 100, grade: 'A', status: 'in_stock' } });

    const first = await http().post('/orders').set(as(factory.token)).send({ items: [{ materialTypeId, quantityKg: 10 }] }).expect(201);
    expect(Number(first.body.items[0].unitPrice)).toBe(10);

    await http().post('/material-prices').set(as(admin)).send({ materialTypeId, kind: 'sell', pricePerKg: 15 }).expect(201);

    const second = await http().post('/orders').set(as(factory.token)).send({ items: [{ materialTypeId, quantityKg: 10 }] }).expect(201);
    expect(Number(second.body.items[0].unitPrice)).toBe(15);

    const again = await http().get(`/orders/${first.body.id}`).set(as(factory.token)).expect(200);
    expect(Number(again.body.items[0].unitPrice)).toBe(10);

    const catalog = await http().get('/catalog').set(as(factory.token)).expect(200);
    expect(Number(catalog.body.items.find((i: { materialTypeId: number }) => i.materialTypeId === materialTypeId).pricePerKg)).toBe(15);
  });
});
