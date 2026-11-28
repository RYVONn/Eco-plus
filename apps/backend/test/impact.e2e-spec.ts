import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bagToWeighed, createTestApp, login, registerCustomer } from './helpers.js';

describe('Impact (GET /me/impact)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const material = (extra: object = {}) => prisma.materialType.create({ data: { name: `Impact ${randomUUID().slice(0, 6)}`, pointFactor: 1, pricePerKg: 1, ...extra } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  it('sums accepted kg per material and estimates CO2 only where the factor has a source', async () => {
    const c = await registerCustomer(app);
    const sourced = await material({ co2KgPerKg: 0.5, co2Source: 'Example study 2020, table 3' });
    const unsourced = await material({ co2KgPerKg: 9 });
    await bagToWeighed(app, c, employee, sourced.id);
    await bagToWeighed(app, c, employee, sourced.id);
    await bagToWeighed(app, c, employee, unsourced.id);

    const res = await http().get('/me/impact').set(as(c.token)).expect(200);
    expect(res.body.isEstimate).toBe(true);
    expect(res.body.disclaimer).toMatch(/estimate/i);
    const rows = Object.fromEntries(res.body.byMaterial.map((m: { materialTypeId: number }) => [m.materialTypeId, m]));
    expect(rows[sourced.id]).toMatchObject({ weightKg: '20.000', co2Factor: '0.5', co2Kg: '10.000', co2Source: 'Example study 2020, table 3' });
    expect(rows[unsourced.id]).toMatchObject({ weightKg: '10.000', co2Factor: null, co2Kg: null, co2Source: null });
    expect(res.body.totals).toEqual({ weightKg: '30.000', co2Kg: '10.000', co2Complete: false });
  });

  it('only counts my own bags and respects the date range', async () => {
    const mine = await registerCustomer(app);
    const other = await registerCustomer(app);
    const m = await material();
    await bagToWeighed(app, mine, employee, m.id);
    await bagToWeighed(app, other, employee, m.id);

    const all = await http().get('/me/impact').set(as(mine.token)).expect(200);
    expect(all.body.totals.weightKg).toBe('10.000');
    const future = await http().get('/me/impact?from=2099-01-01').set(as(mine.token)).expect(200);
    expect(future.body).toMatchObject({ byMaterial: [], totals: { weightKg: '0.000', co2Kg: null } });
    const today = new Date().toISOString().slice(0, 10);
    const inRange = await http().get(`/me/impact?from=${today}&to=${today}`).set(as(mine.token)).expect(200);
    expect(inRange.body.totals.weightKg).toBe('10.000');
  });

  it('rejects a bad range and staff accounts', async () => {
    const c = await registerCustomer(app);
    await http().get('/me/impact?from=2026-12-02&to=2026-12-01').set(as(c.token)).expect(422);
    await http().get('/me/impact?from=yesterday').set(as(c.token)).expect(422);
    await http().get('/me/impact').set(as(admin)).expect(403);
    await http().get('/me/impact').expect(401);
  });

  it('a business also gets the payable kg of its supplier shipments', async () => {
    const b = await registerCustomer(app, 'business');
    const m = await material({ co2KgPerKg: 2, co2Source: 'Example 2021' });
    const adminUser = await prisma.user.findFirstOrThrow({ where: { email: 'admin@ecoplus.test' } });
    const contract = await prisma.supplierContract.create({
      data: { businessUserId: b.id, materialTypeId: m.id, tolerancePct: 2, expectedMonthlyKg: 5000, pickupSchedule: 'weekly', paymentTermsDays: 30, startsAt: new Date('2026-01-01') },
    });
    await prisma.supplierShipment.create({
      data: { contractId: contract.id, status: 'closed', plannedDate: new Date(), pickedUpAt: new Date(), payableKg: '5000', payableBasis: 'pickup', createdById: adminUser.id },
    });
    await prisma.supplierShipment.create({ data: { contractId: contract.id, status: 'scheduled', plannedDate: new Date(), createdById: adminUser.id } });

    const res = await http().get('/me/impact').set(as(b.token)).expect(200);
    expect(res.body.byMaterial).toEqual([expect.objectContaining({ materialTypeId: m.id, weightKg: '5000.000', co2Kg: '10000.000' })]);
    expect(res.body.totals).toEqual({ weightKg: '5000.000', co2Kg: '10000.000', co2Complete: true });
  });

  describe('PDF statement', () => {
    it('is a PDF for a business and lists period, totals and sources', async () => {
      const b = await registerCustomer(app, 'business');
      const m = await material({ co2KgPerKg: 0.5, co2Source: 'Example study 2020' });
      await bagToWeighed(app, b, employee, m.id);

      const res = await http().get('/me/impact/pdf?from=2026-01-01').set(as(b.token)).buffer(true).parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (d: Buffer) => chunks.push(d));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toContain('attachment');
      const text = (res.body as Buffer).toString('latin1');
      expect(text.startsWith('%PDF-1.4')).toBe(true);
      expect(text).toContain('Corner Cafe');
      expect(text).toContain('2026-01-01 to today');
      expect(text).toContain('10.000');
      expect(text).toContain('5.000');
      expect(text).toContain('Example study 2020');
    });

    it('is refused for a citizen, staff and visitors', async () => {
      const c = await registerCustomer(app);
      await http().get('/me/impact/pdf').set(as(c.token)).expect(403);
      await http().get('/me/impact/pdf').set(as(admin)).expect(403);
      await http().get('/me/impact/pdf').expect(401);
    });
  });

  describe('material CO2 factor', () => {
    it('needs a source whenever a factor is set', async () => {
      const name = `Factor ${randomUUID().slice(0, 6)}`;
      await http().post('/materials').set(as(admin)).send({ name, pointFactor: 1, pricePerKg: 2, co2KgPerKg: 1.2 }).expect(422);
      const ok = await http().post('/materials').set(as(admin)).send({ name, pointFactor: 1, pricePerKg: 2, co2KgPerKg: 1.2, co2Source: 'Example 2022' }).expect(201);
      expect(ok.body).toMatchObject({ co2Source: 'Example 2022' });
      await http().patch(`/materials/${ok.body.id}`).set(as(admin)).send({ co2KgPerKg: 2 }).expect(422);
      await http().patch(`/materials/${ok.body.id}`).set(as(admin)).send({ co2KgPerKg: 2, co2Source: 'Example 2023' }).expect(200);
    });
  });
});
