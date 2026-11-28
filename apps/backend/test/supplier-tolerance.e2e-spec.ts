import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('Weight tolerance on supplier shipments', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;
  let supplierId: number;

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

  /** A shipment that is delivered and has its pickup slip, under a 2 % contract. */
  async function delivered(pickupKg = '5000') {
    const supplier = await registerCustomer(app, 'business');
    supplierId = supplier.id;
    const material = await prisma.materialType.create({
      data: { name: `Tolerance test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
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
    const shipment = await http().post('/supplier-shipments').set(as(admin)).send({ contractId: contract.body.id, plannedDate: '2027-02-01T08:00:00Z' }).expect(201);
    const id = shipment.body.id as number;
    const move = (status: string) => http().patch(`/supplier-shipments/${id}/status`).set(as(admin)).send({ status }).expect(200);
    await move('picked_up');
    await slip(id, 'pickup', pickupKg).expect(201);
    await move('delivered');
    return id;
  }
  const get = async (id: number) => (await http().get(`/supplier-shipments/${id}`).set(as(admin)).expect(200)).body;

  it('within tolerance: the payable weight is the pickup weight, nothing is flagged', async () => {
    const id = await delivered();
    await slip(id, 'factory', '4950').expect(201);
    const s = await get(id);
    expect(s).toMatchObject({ status: 'weighed_at_factory', withinTolerance: true, flagged: false, payableBasis: 'pickup' });
    expect(Number(s.diffKg)).toBe(-50);
    expect(Number(s.diffPct)).toBe(-1);
    expect(Number(s.payableKg)).toBe(5000);
  });

  it('exactly on the limit is still within', async () => {
    const id = await delivered();
    await slip(id, 'factory', '4900').expect(201);
    const s = await get(id);
    expect(s).toMatchObject({ withinTolerance: true, flagged: false });
    expect(Number(s.payableKg)).toBe(5000);
  });

  it('over tolerance: flagged, no payable weight, admins are notified and it is audited', async () => {
    const id = await delivered();
    await slip(id, 'factory', '4899.5').expect(201);
    const s = await get(id);
    expect(s).toMatchObject({ withinTolerance: false, flagged: true, payableKg: null, payableBasis: null });
    expect(Number(s.diffKg)).toBe(-100.5);

    const adminUser = await prisma.user.findFirstOrThrow({ where: { email: 'admin@ecoplus.test' } });
    const note = await prisma.notification.findFirst({ where: { userId: adminUser.id, body: { contains: `Supplier shipment ${id} ` } } });
    expect(note?.title).toBe('Supplier shipment needs a decision');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'supplier_shipment_flagged', targetUserId: supplierId } });
    expect((audit!.details as { shipmentId: number }).shipmentId).toBe(id);
  });

  it('an admin decides: basis factory, then it cannot be decided again', async () => {
    const id = await delivered();
    await slip(id, 'factory', '4800').expect(201);
    await http().patch(`/supplier-shipments/${id}/payable`).set(as(employee)).send({ basis: 'factory', reason: 'Scale checked' }).expect(403);
    await http().patch(`/supplier-shipments/${id}/payable`).set(as(admin)).send({ basis: 'factory' }).expect(422);

    const done = await http().patch(`/supplier-shipments/${id}/payable`).set(as(admin)).send({ basis: 'factory', reason: 'Factory scale was calibrated that day' }).expect(200);
    expect(Number(done.body.payableKg)).toBe(4800);
    expect(done.body).toMatchObject({ payableBasis: 'factory', payableReason: 'Factory scale was calibrated that day' });

    await http().patch(`/supplier-shipments/${id}/payable`).set(as(admin)).send({ basis: 'pickup', reason: 'Changed my mind' }).expect(409);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'supplier_payable_set', targetUserId: supplierId } });
    expect(audit!.details).toMatchObject({ shipmentId: id, basis: 'factory', payableKg: '4800', reason: 'Factory scale was calibrated that day' });
  });

  it('a manual decision needs a weight inside the two slips; the database also refuses a second decision', async () => {
    const id = await delivered();
    await slip(id, 'factory', '4800').expect(201);
    const decide = (body: object) => http().patch(`/supplier-shipments/${id}/payable`).set(as(admin)).send({ reason: 'Agreed with supplier', ...body });
    await decide({ basis: 'manual' }).expect(422);
    await decide({ basis: 'pickup', payableKg: '4900' }).expect(422);
    await decide({ basis: 'manual', payableKg: '5000.5' }).expect(422);
    await decide({ basis: 'manual', payableKg: '0' }).expect(422);
    const ok = await decide({ basis: 'manual', payableKg: '4900' }).expect(200);
    expect(Number(ok.body.payableKg)).toBe(4900);
    await expect(prisma.supplierShipment.update({ where: { id }, data: { payableKg: 1 } })).rejects.toThrow(/already decided/);
  });

  it('a shipment that is within tolerance cannot be given a decision', async () => {
    const id = await delivered();
    await slip(id, 'factory', '5000').expect(201);
    await http().patch(`/supplier-shipments/${id}/payable`).set(as(admin)).send({ basis: 'manual', payableKg: '4000', reason: 'No reason needed' }).expect(409);
  });
});
