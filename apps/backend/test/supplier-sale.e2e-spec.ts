import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, createTestApp, login, registerCustomer, uniqueContact } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Selling a supplier shipment to a factory', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  const slip = (id: number, side: string, weightKg: string) =>
    http()
      .post(`/supplier-shipments/${id}/slips`)
      .set(as(admin))
      .field('side', side)
      .field('weightKg', weightKg)
      .field('signedByName', 'Scale operator')
      .field('signedByRole', side === 'pickup' ? 'supplier' : 'factory')
      .attach('file', PDF, 'slip.pdf');

  async function newFactory() {
    const f = await http().post('/factories').set(as(admin)).send({ name: 'Sale Test Plastics' }).expect(201);
    const contact = uniqueContact();
    await http().post(`/factories/${f.body.id}/users`).set(as(admin)).send({ name: 'Buyer', ...contact, password: TEST_PASSWORD }).expect(201);
    return { id: f.body.id as number, token: await login(app, contact.email) };
  }

  /** Buy price 6.00 and sell price 7.50 on the price list; a shipment picked up (5000 kg) and delivered. */
  async function delivered() {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Sale test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    const price = (kind: string, pricePerKg: number, extra: object = {}) =>
      http().post('/material-prices').set(as(admin)).send({ materialTypeId: material.id, kind, pricePerKg, effectiveFrom: '2020-01-01T00:00:00Z', ...extra }).expect(201);
    await price('buy', 6);
    await price('sell', 7.5);
    const contract = await http()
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
    const shipment = await http().post('/supplier-shipments').set(as(admin)).send({ contractId: contract.body.id, plannedDate: '2027-02-01T08:00:00Z', transportCost: 600 }).expect(201);
    const id = shipment.body.id as number;
    const move = (status: string) => http().patch(`/supplier-shipments/${id}/status`).set(as(admin)).send({ status }).expect(200);
    await move('picked_up');
    await slip(id, 'pickup', '5000').expect(201);
    await move('delivered');
    return { id, materialTypeId: material.id, price };
  }
  const sell = (token: string, id: number, body: object) => http().post(`/supplier-shipments/${id}/sell`).set(as(token)).send(body);

  it('worked example: 4950 kg at 7.50 gives an order line and an invoice of 37125.00', async () => {
    const s = await delivered();
    await slip(s.id, 'factory', '4950').expect(201);
    const factory = await newFactory();

    const res = await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(201);
    expect(res.body.order).toMatchObject({ status: 'delivered', factoryId: factory.id, supplierShipmentId: s.id });
    expect(res.body.order.items).toHaveLength(1);
    expect(res.body.order.items[0]).toMatchObject({ materialTypeId: s.materialTypeId, batchId: null });
    expect(Number(res.body.order.items[0].quantityKg)).toBe(4950);
    expect(Number(res.body.order.items[0].unitPrice)).toBe(7.5);
    expect(res.body.invoice.total).toBe('37125');
    expect(res.body.invoice.number).toMatch(/^ECO-INV-\d{4}-\d{6}$/);
    expect(res.body.invoice.orderId).toBe(res.body.order.id);

    const shipment = await prisma.supplierShipment.findUniqueOrThrow({ where: { id: s.id } });
    expect(shipment.factoryId).toBe(factory.id);
    expect(res.body.order.deliveredAt).toBe(shipment.deliveredAt!.toISOString());

    const invoices = await http().get('/invoices').set(as(factory.token)).expect(200);
    expect(invoices.body.items.map((i: { id: number }) => i.id)).toContain(res.body.invoice.id);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'supplier_shipment_sold' }, orderBy: { id: 'desc' } });
    expect(audit!.details).toMatchObject({ shipmentId: s.id, quantityKg: '4950', total: '37125' });
  });

  it('a shipment can be sold once; the second sell is a 409 and makes no second order or invoice', async () => {
    const s = await delivered();
    await slip(s.id, 'factory', '4950').expect(201);
    const factory = await newFactory();
    await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(201);
    const again = await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(409);
    expect(again.body.code ?? again.body.message?.code).toBe('already_sold');
    expect(await prisma.factoryOrder.count({ where: { supplierShipmentId: s.id } })).toBe(1);
  });

  it('cannot be sold before the factory slip exists', async () => {
    const s = await delivered();
    const factory = await newFactory();
    await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(409);
    expect(await prisma.factoryOrder.count({ where: { supplierShipmentId: s.id } })).toBe(0);
  });

  it("the factory's own sell price wins, and later price changes never touch the sold order or its invoice", async () => {
    const s = await delivered();
    await slip(s.id, 'factory', '5000').expect(201);
    const factory = await newFactory();
    await s.price('sell', 8, { factoryId: factory.id });
    const res = await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(201);
    expect(res.body.invoice.total).toBe('40000');

    await s.price('sell', 20, { factoryId: factory.id, effectiveFrom: new Date().toISOString() });
    const order = await prisma.factoryOrder.findUniqueOrThrow({ where: { id: res.body.order.id }, include: { items: true, invoice: true } });
    expect(Number(order.items[0]!.unitPrice)).toBe(8);
    expect(order.invoice!.total.toString()).toBe('40000');
  });

  it('uses the sell price in force at the delivery date, not today', async () => {
    const s = await delivered();
    await slip(s.id, 'factory', '5000').expect(201);
    const factory = await newFactory();
    await s.price('sell', 99, { effectiveFrom: '2999-01-01T00:00:00Z' });
    const res = await sell(admin, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(201);
    expect(Number(res.body.order.items[0].unitPrice)).toBe(7.5);
  });

  it('refuses an unknown factory or material and anyone who is not an admin', async () => {
    const s = await delivered();
    await slip(s.id, 'factory', '5000').expect(201);
    const factory = await newFactory();
    await sell(admin, s.id, { factoryId: 999999, materialTypeId: s.materialTypeId }).expect(422);
    await sell(admin, s.id, { factoryId: factory.id, materialTypeId: 999999 }).expect(422);
    await sell(admin, s.id, { factoryId: factory.id }).expect(422);
    await sell(employee, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(403);
    await sell(factory.token, s.id, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(403);
    await sell(admin, 999999, { factoryId: factory.id, materialTypeId: s.materialTypeId }).expect(404);
    expect(await prisma.factoryOrder.count({ where: { supplierShipmentId: s.id } })).toBe(0);
  });
});
