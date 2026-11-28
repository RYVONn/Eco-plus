import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Profit report', () => {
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

  /** One supplier, buy 6.00, sell 7.50, and a helper that runs a shipment to the factory slip. */
  async function world() {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Profit test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    for (const [kind, price] of [['buy', 6], ['sell', 7.5]] as const) {
      await http().post('/material-prices').set(as(admin)).send({ materialTypeId: material.id, kind, pricePerKg: price, effectiveFrom: '2020-01-01T00:00:00Z' }).expect(201);
    }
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
    const factory = (await http().post('/factories').set(as(admin)).send({ name: 'Profit Test Plastics' }).expect(201)).body.id as number;

    async function shipment(pickupKg: string, factoryKg: string | null, transportCost: number | null) {
      const created = await http()
        .post('/supplier-shipments')
        .set(as(admin))
        .send({ contractId: contract.body.id, plannedDate: '2027-02-01T08:00:00Z', ...(transportCost === null ? {} : { transportCost }) })
        .expect(201);
      const id = created.body.id as number;
      const move = (status: string) => http().patch(`/supplier-shipments/${id}/status`).set(as(admin)).send({ status }).expect(200);
      await move('picked_up');
      await slip(id, 'pickup', pickupKg).expect(201);
      await move('delivered');
      if (factoryKg) await slip(id, 'factory', factoryKg).expect(201);
      return id;
    }
    const sell = (id: number) => http().post(`/supplier-shipments/${id}/sell`).set(as(admin)).send({ factoryId: factory, materialTypeId: material.id }).expect(201);
    return { supplierId: supplier.id, factory, shipment, sell };
  }
  const report = (query: object, token = admin) => http().get('/admin/reports/profit').query(query).set(as(token));

  it('worked example through the whole flow: cost 30000.00, revenue 37125.00, profit 6525.00', async () => {
    const w = await world();
    const id = await w.shipment('5000', '4950', 600);
    await w.sell(id);

    const res = await report({ supplierId: w.supplierId }).expect(200);
    expect(res.body.shipments).toHaveLength(1);
    expect(res.body.shipments[0]).toMatchObject({
      shipmentId: id,
      supplierName: 'Corner Cafe',
      factoryId: w.factory,
      supplierCost: '30000.00',
      revenue: '37125.00',
      transportCost: '600.00',
      transportCostMissing: false,
      profit: '6525.00',
      marginPct: '17.58',
    });
    expect(res.body.total).toMatchObject({ shipments: 1, revenue: '37125.00', supplierCost: '30000.00', transportCost: '600.00', profit: '6525.00' });
    expect(res.body.monthly).toHaveLength(1);
    expect(res.body.incomplete).toEqual([]);
  });

  it('unsold and uncosted shipments are listed as incomplete and are not counted', async () => {
    const w = await world();
    const sold = await w.shipment('5000', '4950', 600);
    await w.sell(sold);
    const unsold = await w.shipment('1000', '1000', 50);
    const flagged = await w.shipment('1000', '500', 50);
    await w.sell(flagged);
    const noFactorySlip = await w.shipment('1000', null, 50);

    const res = await report({ supplierId: w.supplierId }).expect(200);
    expect(res.body.total.shipments).toBe(1);
    expect(res.body.total.profit).toBe('6525.00');
    const byId = Object.fromEntries(res.body.incomplete.map((i: { shipmentId: number; missing: string[] }) => [i.shipmentId, i.missing]));
    expect(byId).toEqual({ [unsold]: ['sale'], [flagged]: ['supplier_cost'], [noFactorySlip]: ['sale', 'supplier_cost'] });
  });

  it('filters by supplier, factory and dates', async () => {
    const a = await world();
    const b = await world();
    await a.sell(await a.shipment('5000', '4950', 600));
    await b.sell(await b.shipment('2000', '2000', 100));

    const onlyA = await report({ supplierId: a.supplierId }).expect(200);
    expect(onlyA.body.total.shipments).toBe(1);
    expect(onlyA.body.shipments[0].supplierId).toBe(a.supplierId);

    const byFactory = await report({ factoryId: b.factory }).expect(200);
    expect(byFactory.body.shipments.map((s: { supplierId: number }) => s.supplierId)).toEqual([b.supplierId]);

    const today = new Date().toISOString().slice(0, 10);
    expect((await report({ supplierId: a.supplierId, from: today, to: today }).expect(200)).body.total.shipments).toBe(1);
    expect((await report({ supplierId: a.supplierId, to: '2020-01-01' }).expect(200)).body.total.shipments).toBe(0);
    expect((await report({ supplierId: a.supplierId, from: '2999-01-01' }).expect(200)).body.total.shipments).toBe(0);
  });

  it('a shipment with no transport cost counts it as 0 and says so', async () => {
    const w = await world();
    await w.sell(await w.shipment('5000', '4950', null));
    const res = await report({ supplierId: w.supplierId }).expect(200);
    expect(res.body.shipments[0]).toMatchObject({ transportCost: '0.00', transportCostMissing: true, profit: '7125.00' });
  });

  it('scheduled and cancelled shipments are not in the report at all', async () => {
    const w = await world();
    const contractId = (await prisma.supplierContract.findFirstOrThrow({ where: { businessUserId: w.supplierId } })).id;
    await http().post('/supplier-shipments').set(as(admin)).send({ contractId, plannedDate: '2027-02-01T08:00:00Z' }).expect(201);
    const cancelled = await http().post('/supplier-shipments').set(as(admin)).send({ contractId, plannedDate: '2027-02-01T08:00:00Z' }).expect(201);
    await http().patch(`/supplier-shipments/${cancelled.body.id}/status`).set(as(admin)).send({ status: 'cancelled' }).expect(200);
    const res = await report({ supplierId: w.supplierId }).expect(200);
    expect(res.body.shipments).toEqual([]);
    expect(res.body.incomplete).toEqual([]);
  });

  it('CSV: same numbers, a CSV content type and a download name', async () => {
    const w = await world();
    const id = await w.shipment('5000', '4950', 600);
    await w.sell(id);
    const res = await http().get('/admin/reports/profit.csv').query({ supplierId: w.supplierId }).set(as(admin)).expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('profit-report.csv');
    const lines = res.text.trimEnd().split('\r\n');
    expect(lines[0]).toMatch(/^row_type,month,shipment_id/);
    expect(lines).toContain(`shipment,${new Date().toISOString().slice(0, 7)},${id},${new Date().toISOString().slice(0, 10)},Corner Cafe,${w.factory},5000,37125.00,30000.00,600.00,6525.00,17.58,`);
    expect(lines.at(-1)).toMatch(/^grand_total,.*6525\.00,17\.58,shipments: 1$/);
  });

  it('only an admin, and bad queries are refused', async () => {
    await report({}, employee).expect(403);
    await http().get('/admin/reports/profit.csv').set(as(employee)).expect(403);
    await http().get('/admin/reports/profit').expect(401);
    await report({ from: '2027-13-45x' }).expect(422);
    await report({ from: '2027-05-02', to: '2027-05-01' }).expect(422);
    await report({ supplierId: 'abc' }).expect(422);
  });
});
