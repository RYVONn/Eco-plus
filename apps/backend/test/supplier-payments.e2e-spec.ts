import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Supplier payments', () => {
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

  /** A supplier with a material, a buy price of 6.00 on the price list, and a delivered shipment with its pickup slip. */
  async function setup(opts: { contract?: object; buyPrice?: number | null; pickupKg?: string } = {}) {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Payment test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    if (opts.buyPrice !== null) {
      await http().post('/material-prices').set(as(admin)).send({ materialTypeId: material.id, kind: 'buy', pricePerKg: opts.buyPrice ?? 6, effectiveFrom: '2020-01-01T00:00:00Z' }).expect(201);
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
        ...opts.contract,
      })
      .expect(201);
    const shipment = await http().post('/supplier-shipments').set(as(admin)).send({ contractId: contract.body.id, plannedDate: '2027-02-01T08:00:00Z' }).expect(201);
    const id = shipment.body.id as number;
    const move = (status: string) => http().patch(`/supplier-shipments/${id}/status`).set(as(admin)).send({ status }).expect(200);
    await move('picked_up');
    await slip(id, 'pickup', opts.pickupKg ?? '5000').expect(201);
    await move('delivered');
    return { id, supplierId: supplier.id, materialTypeId: material.id };
  }
  const paymentOf = (shipmentId: number) => prisma.supplierPayment.findUnique({ where: { supplierShipmentId: shipmentId } });

  it('within tolerance a payment is created by itself: weight x frozen buy price, due after the payment terms', async () => {
    const s = await setup();
    expect(await paymentOf(s.id)).toBeNull();
    await slip(s.id, 'factory', '4950').expect(201);

    const payment = (await paymentOf(s.id))!;
    expect(payment).toMatchObject({ status: 'due', businessUserId: s.supplierId });
    expect(payment.payableKg.toString()).toBe('5000');
    expect(payment.pricePerKg.toFixed(2)).toBe('6.00');
    expect(payment.amountDue.toFixed(2)).toBe('30000.00');

    const shipment = await prisma.supplierShipment.findUniqueOrThrow({ where: { id: s.id } });
    expect(payment.dueAt.getTime()).toBe(shipment.pickedUpAt!.getTime() + 30 * 24 * 60 * 60 * 1000);
  });

  it('the price is frozen: a later price change does not touch an existing payment', async () => {
    const s = await setup();
    await slip(s.id, 'factory', '5000').expect(201);
    await http().post('/material-prices').set(as(admin)).send({ materialTypeId: s.materialTypeId, kind: 'buy', pricePerKg: 9 }).expect(201);
    const payment = (await paymentOf(s.id))!;
    expect(payment.amountDue.toFixed(2)).toBe('30000.00');
  });

  it("the contract's own buy price beats the price list; with neither, the material's old price is the fallback", async () => {
    const own = await setup({ contract: { buyPricePerKg: 7.25 } });
    await slip(own.id, 'factory', '5000').expect(201);
    expect((await paymentOf(own.id))!.amountDue.toFixed(2)).toBe('36250.00');

    const fallback = await setup({ buyPrice: null });
    await slip(fallback.id, 'factory', '5000').expect(201);
    expect((await paymentOf(fallback.id))!.pricePerKg.toFixed(2)).toBe('5.00');
  });

  it('a flagged shipment has no payment until an admin decides the weight, then it is made from that weight', async () => {
    const s = await setup();
    await slip(s.id, 'factory', '4800').expect(201);
    expect(await paymentOf(s.id)).toBeNull();

    await http().patch(`/supplier-shipments/${s.id}/payable`).set(as(admin)).send({ basis: 'factory', reason: 'Factory scale was checked' }).expect(200);
    const payment = (await paymentOf(s.id))!;
    expect(payment.payableKg.toString()).toBe('4800');
    expect(payment.amountDue.toFixed(2)).toBe('28800.00');
  });

  it('lists payments with filters, and only for an admin', async () => {
    const a = await setup();
    const b = await setup();
    await slip(a.id, 'factory', '5000').expect(201);
    await slip(b.id, 'factory', '5000').expect(201);

    const mine = await http().get('/supplier-payments').query({ supplierId: a.supplierId }).set(as(admin)).expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({ supplierShipmentId: a.id, overdue: false, status: 'due' });
    expect(mine.body.items[0].business.businessName).toBe('Corner Cafe');

    const paidOnes = await http().get('/supplier-payments').query({ supplierId: a.supplierId, status: 'paid' }).set(as(admin)).expect(200);
    expect(paidOnes.body.items).toHaveLength(0);

    await http().get('/supplier-payments').set(as(employee)).expect(403);
    await http().get('/supplier-payments').expect(401);
  });

  it('pay marks it paid once, records who, how and a reference; a second pay is a 409', async () => {
    const s = await setup();
    await slip(s.id, 'factory', '5000').expect(201);
    const payment = (await paymentOf(s.id))!;

    await http().post(`/supplier-payments/${payment.id}/pay`).set(as(employee)).send({ method: 'cash' }).expect(403);
    await http().post(`/supplier-payments/${payment.id}/pay`).set(as(admin)).send({ method: 'barter' }).expect(422);
    const paid = await http().post(`/supplier-payments/${payment.id}/pay`).set(as(admin)).send({ method: 'bank_transfer', reference: 'TRX-778' }).expect(200);
    expect(paid.body).toMatchObject({ status: 'paid', method: 'bank_transfer', reference: 'TRX-778', overdue: false });
    expect(paid.body.paidAt).not.toBeNull();

    await http().post(`/supplier-payments/${payment.id}/pay`).set(as(admin)).send({ method: 'cash' }).expect(409);
    await http().post('/supplier-payments/999999/pay').set(as(admin)).send({ method: 'cash' }).expect(404);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'supplier_payment_paid', targetUserId: s.supplierId } });
    expect(audit!.details).toMatchObject({ paymentId: payment.id, amountEgp: '30000', method: 'bank_transfer', reference: 'TRX-778' });
    const paidList = await http().get('/supplier-payments').query({ supplierId: s.supplierId, status: 'paid' }).set(as(admin)).expect(200);
    expect(paidList.body.items).toHaveLength(1);
  });

  it('overdue is computed from the due date, not stored', async () => {
    const s = await setup({ contract: { paymentTermsDays: 0 } });
    await slip(s.id, 'factory', '5000').expect(201);
    await new Promise((r) => setTimeout(r, 20));

    const overdue = await http().get('/supplier-payments').query({ supplierId: s.supplierId, status: 'overdue' }).set(as(admin)).expect(200);
    expect(overdue.body.items).toHaveLength(1);
    expect(overdue.body.items[0].overdue).toBe(true);

    await http().post(`/supplier-payments/${overdue.body.items[0].id}/pay`).set(as(admin)).send({ method: 'cash' }).expect(200);
    const after = await http().get('/supplier-payments').query({ supplierId: s.supplierId, status: 'overdue' }).set(as(admin)).expect(200);
    expect(after.body.items).toHaveLength(0);
  });

  it('the database keeps the amounts fixed, allows one pay, and never deletes', async () => {
    const s = await setup();
    await slip(s.id, 'factory', '5000').expect(201);
    const payment = (await paymentOf(s.id))!;
    await expect(prisma.supplierPayment.update({ where: { id: payment.id }, data: { amountDue: 1 } })).rejects.toThrow(/amounts are fixed/);
    await expect(prisma.supplierPayment.update({ where: { id: payment.id }, data: { dueAt: new Date() } })).rejects.toThrow(/amounts are fixed/);
    await expect(prisma.supplierPayment.delete({ where: { id: payment.id } })).rejects.toThrow(/never deleted/);

    await http().post(`/supplier-payments/${payment.id}/pay`).set(as(admin)).send({ method: 'cash' }).expect(200);
    await expect(prisma.supplierPayment.update({ where: { id: payment.id }, data: { reference: 'edited' } })).rejects.toThrow(/already paid/);
  });
});
