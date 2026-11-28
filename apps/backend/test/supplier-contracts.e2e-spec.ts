import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

describe('Supplier contracts', () => {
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

  async function setup() {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Contract test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    return { supplierId: supplier.id, supplierToken: supplier.token, materialTypeId: material.id };
  }

  const body = (supplierId: number, materialTypeId: number, extra: object = {}) => ({
    businessUserId: supplierId,
    materialTypeId,
    buyPricePerKg: 6,
    tolerancePct: 2,
    expectedMonthlyKg: 5000,
    pickupSchedule: 'Every Sunday',
    paymentTermsDays: 30,
    startsAt: '2027-01-01T00:00:00Z',
    ...extra,
  });

  it('admin creates, reads, lists and changes a contract; the audit log records it', async () => {
    const { supplierId, materialTypeId } = await setup();
    const created = await http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, materialTypeId)).expect(201);
    expect(created.body).toMatchObject({ isActive: true, paymentTermsDays: 30 });
    expect(Number(created.body.tolerancePct)).toBe(2);

    const one = await http().get(`/supplier-contracts/${created.body.id}`).set(as(admin)).expect(200);
    expect(one.body.business.businessName).toBe('Corner Cafe');

    const list = await http().get('/supplier-contracts').query({ businessUserId: supplierId }).set(as(admin)).expect(200);
    expect(list.body.items.map((c: { id: number }) => c.id)).toEqual([created.body.id]);

    const changed = await http().patch(`/supplier-contracts/${created.body.id}`).set(as(admin)).send({ tolerancePct: 3.5, notes: 'renegotiated' }).expect(200);
    expect(Number(changed.body.tolerancePct)).toBe(3.5);

    const audit = await prisma.auditLog.findMany({ where: { targetUserId: supplierId, action: { startsWith: 'supplier_contract_' } }, orderBy: { id: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['supplier_contract_created', 'supplier_contract_updated']);
  });

  it('rejects negative values, tolerance over 20, and an end before the start', async () => {
    const { supplierId, materialTypeId } = await setup();
    const post = (extra: object) => http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, materialTypeId, extra));
    await post({ tolerancePct: 20.5 }).expect(422);
    await post({ tolerancePct: -1 }).expect(422);
    await post({ buyPricePerKg: -1 }).expect(422);
    await post({ expectedMonthlyKg: -5 }).expect(422);
    await post({ paymentTermsDays: -1 }).expect(422);
    await post({ endsAt: '2026-01-01T00:00:00Z' }).expect(422);
    await post({ tolerancePct: 20 }).expect(201);
  });

  it('allows one active contract per supplier and material, and a new one after the old one ends', async () => {
    const { supplierId, materialTypeId } = await setup();
    const first = await http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, materialTypeId)).expect(201);
    await http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, materialTypeId)).expect(409);

    await http().patch(`/supplier-contracts/${first.body.id}`).set(as(admin)).send({ isActive: false }).expect(200);
    const second = await http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, materialTypeId)).expect(201);

    await http().patch(`/supplier-contracts/${first.body.id}`).set(as(admin)).send({ isActive: true }).expect(409);
    await http().patch(`/supplier-contracts/${second.body.id}`).set(as(admin)).send({ isActive: true, notes: 'still fine' }).expect(200);
  });

  it('a different material or a different supplier does not clash', async () => {
    const a = await setup();
    const b = await setup();
    await http().post('/supplier-contracts').set(as(admin)).send(body(a.supplierId, a.materialTypeId)).expect(201);
    await http().post('/supplier-contracts').set(as(admin)).send(body(a.supplierId, b.materialTypeId)).expect(201);
    await http().post('/supplier-contracts').set(as(admin)).send(body(b.supplierId, a.materialTypeId)).expect(201);
  });

  it('refuses a user who is not a business and an unknown material', async () => {
    const { supplierId, materialTypeId } = await setup();
    const citizen = await registerCustomer(app, 'citizen');
    await http().post('/supplier-contracts').set(as(admin)).send(body(citizen.id, materialTypeId)).expect(422);
    await http().post('/supplier-contracts').set(as(admin)).send(body(supplierId, 999999)).expect(422);
    await http().get('/supplier-contracts/999999').set(as(admin)).expect(404);
  });

  it('only an admin can use the contract endpoints', async () => {
    const { supplierId, supplierToken, materialTypeId } = await setup();
    await http().post('/supplier-contracts').set(as(supplierToken)).send(body(supplierId, materialTypeId)).expect(403);
    await http().get('/supplier-contracts').set(as(supplierToken)).expect(403);
    await http().get('/supplier-contracts').expect(401);
  });

  it('the seeded placeholder contract exists and is marked as a placeholder', async () => {
    const seeded = await prisma.supplierContract.findFirstOrThrow({ where: { business: { businessName: 'Defacto (placeholder)' } } });
    expect(Number(seeded.tolerancePct)).toBe(2);
    expect(Number(seeded.expectedMonthlyKg)).toBe(5000);
    expect(seeded.paymentTermsDays).toBe(30);
    expect(seeded.notes).toMatch(/PLACEHOLDER/);
  });
});
