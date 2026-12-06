import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  bagToWeighed,
  createTestApp,
  login,
  registerCustomer,
} from './helpers.js';

describe('Receipts', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;
  let petId: number;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
    petId = (
      await prisma.materialType.findUniqueOrThrow({
        where: { name: 'PET plastic' },
      })
    ).id;
  });
  afterAll(() => app.close());

  it('gives the customer a read-only receipt with a number and QR payload for each weighing', async () => {
    const citizen = await registerCustomer(app, 'citizen');
    const { weighingId } = await bagToWeighed(
      app,
      citizen,
      employee,
      petId,
      {},
    );

    const list = await http()
      .get('/receipts')
      .set(as(citizen.token))
      .expect(200);
    expect(list.body.items).toHaveLength(1);
    const r = list.body.items[0];
    expect(r.id).toBe(weighingId);
    expect(r.number).toMatch(/^RC-\d{6,}$/);
    expect(r.qrPayload).toBe(`ecoplus://receipt/${r.number}`);
    expect(Number(r.weightKg)).toBe(10);
    expect(r.points).toBeGreaterThan(0);

    const one = await http()
      .get(`/receipts/${r.number}`)
      .set(as(citizen.token))
      .expect(200);
    expect(one.body.shipmentCode).toBe(r.shipmentCode);
    await http()
      .put(`/receipts/${r.number}`)
      .set(as(citizen.token))
      .send({ weightKg: '99' })
      .expect(404);
  });

  it('shows a cash receipt to a business with the payout and paid state', async () => {
    const biz = await registerCustomer(app, 'business');
    const { weighingId } = await bagToWeighed(app, biz, employee, petId, {
      reward: 'cash',
    });
    let r = (await http().get('/receipts').set(as(biz.token)).expect(200)).body
      .items[0];
    expect(Number(r.payoutEgp)).toBeGreaterThan(0);
    expect(r.paidAt).toBeNull();
    expect(r.customer.commercialRegNo).toBeTruthy();

    await http()
      .post(`/admin/payouts/${weighingId}/pay`)
      .set(as(admin))
      .expect(200);
    r = (
      await http().get(`/receipts/${r.number}`).set(as(biz.token)).expect(200)
    ).body;
    expect(r.paidAt).toBeTruthy();
  });

  it("hides other customers' receipts, lets staff see them, and rejects bad numbers", async () => {
    const a = await registerCustomer(app, 'citizen');
    const b = await registerCustomer(app, 'citizen');
    await bagToWeighed(app, a, employee, petId, {});
    const number = (await http().get('/receipts').set(as(a.token)).expect(200))
      .body.items[0].number;

    await http().get(`/receipts/${number}`).set(as(b.token)).expect(404);
    await http().get(`/receipts/${number}`).set(as(admin)).expect(200);
    await http().get(`/receipts/${number}`).set(as(employee)).expect(200);
    await http().get('/receipts/RC-abc').set(as(a.token)).expect(404);
    await http().get('/receipts').expect(401);
    const all = await http()
      .get('/receipts?limit=50')
      .set(as(admin))
      .expect(200);
    expect(all.body.items.length).toBeGreaterThanOrEqual(1);
  });

  it('filters receipts by Cairo day and builds one multi-payment statement with a QR', async () => {
    const biz = await registerCustomer(app, 'business');
    const w1 = await bagToWeighed(app, biz, employee, petId, {
      reward: 'cash',
    });
    await bagToWeighed(app, biz, employee, petId, { reward: 'cash' });
    await http()
      .post(`/admin/payouts/${w1.weighingId}/pay`)
      .set(as(admin))
      .expect(200);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());

    const day = await http()
      .get(`/receipts?from=${today}&to=${today}&customerId=${biz.id}`)
      .set(as(admin))
      .expect(200);
    expect(day.body.items).toHaveLength(2);
    const old = await http()
      .get(`/receipts?from=2020-01-01&to=2020-01-02&customerId=${biz.id}`)
      .set(as(admin))
      .expect(200);
    expect(old.body.items).toHaveLength(0);
    await http()
      .get('/receipts?from=2026-02-02&to=2026-01-01')
      .set(as(admin))
      .expect(400);

    const st = await http()
      .get(`/receipts/statement?from=${today}&to=${today}`)
      .set(as(biz.token))
      .expect(200);
    expect(st.body.receipts).toBe(2);
    expect(st.body.qrPayload).toBe(
      `ecoplus://statement/${biz.id}/${today}/${today}`,
    );
    expect(st.body.payments).toHaveLength(1);
    const t = st.body.totals;
    expect(Number(t.weightKg)).toBe(20);
    expect(Number(t.paidEgp) + Number(t.owedEgp)).toBeCloseTo(
      Number(t.payoutEgp),
      2,
    );
    expect(Number(t.paidEgp)).toBeGreaterThan(0);
    expect(Number(t.owedEgp)).toBeGreaterThan(0);

    await http().get('/receipts/statement').set(as(admin)).expect(400);
    await http()
      .get(`/receipts/statement?customerId=${biz.id}`)
      .set(as(admin))
      .expect(200);
    const other = await registerCustomer(app, 'citizen');
    const mine = await http()
      .get(`/receipts/statement?from=${today}&to=${today}&customerId=${biz.id}`)
      .set(as(other.token))
      .expect(200);
    expect(mine.body.receipts).toBe(0);
    await http().get('/receipts/statement').expect(401);
  });
});
