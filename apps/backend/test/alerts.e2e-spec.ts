import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, bagToPickup, createTestApp, login, registerCustomer, uniqueContact } from './helpers.js';

describe('Admin alerts (every 15 minutes, once per event)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const run = async () => (await http().post('/admin/alerts/run').set(as(admin)).expect(200)).body as { skipped: boolean; active: number; raised: number; resolved: number };
  const tag = () => randomUUID().slice(0, 8);
  /** Admin notifications whose text mentions `text`. */
  const noticesAbout = (text: string) => prisma.notification.findMany({ where: { user: { role: 'admin' }, body: { contains: text } } });
  const adminCount = () => prisma.user.count({ where: { role: 'admin', isActive: true } });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
    // Take in whatever earlier tests left behind, so each test below sees only its own change.
    await run();
  });
  afterAll(async () => {
    await app.close();
  });

  it('is for admins only', async () => {
    await http().post('/admin/alerts/run').set(as(employee)).expect(403);
    await http().post('/admin/alerts/run').expect(401);
  });

  it('a second run with nothing new raises nothing and resolves nothing', async () => {
    const again = await run();
    expect(again).toMatchObject({ skipped: false, raised: 0, resolved: 0 });
  });

  it('warehouse above 80% alerts once, again only after it dropped and came back', async () => {
    const name = `Alert WH ${tag()}`;
    const wh = await prisma.warehouse.create({ data: { name, capacityKg: 1000 } });
    const material = await prisma.materialType.create({ data: { name: `Alert mat ${tag()}`, pointFactor: 1, pricePerKg: 1 } });
    const batch = await prisma.batch.create({ data: { warehouseId: wh.id, materialTypeId: material.id, weightKg: 800, grade: 'A' } });

    expect((await run()).raised).toBe(0); // exactly 80% is not above the limit
    await prisma.batch.update({ where: { id: batch.id }, data: { weightKg: 900 } });

    const first = await run();
    expect(first.raised).toBe(1);
    const notes = await noticesAbout(name);
    expect(notes).toHaveLength(await adminCount());
    expect(notes[0].title).toBe('Warehouse almost full');
    expect(notes[0].body).toContain('90%');

    expect((await run()).raised).toBe(0);
    expect(await noticesAbout(name)).toHaveLength(notes.length);

    await prisma.batch.update({ where: { id: batch.id }, data: { weightKg: 100 } });
    expect((await run()).resolved).toBe(1);
    await prisma.batch.update({ where: { id: batch.id }, data: { weightKg: 950 } });
    expect((await run()).raised).toBe(1);
    expect(await noticesAbout(name)).toHaveLength(notes.length * 2);
  });

  it('low stock alerts only while an order for the material waits to be dispatched', async () => {
    const warehouse = await prisma.warehouse.create({ data: { name: `Alert WH ${tag()}`, capacityKg: 1_000_000 } });
    const material = await prisma.materialType.create({ data: { name: `Alert low ${tag()}`, pointFactor: 1, pricePerKg: 1 } });
    const factory = await prisma.factory.create({ data: { name: 'Alert Factory' } });
    await prisma.batch.create({ data: { warehouseId: warehouse.id, materialTypeId: material.id, weightKg: 50, grade: 'A' } });

    expect((await run()).raised).toBe(0); // thin stock, but nobody is waiting
    const order = await prisma.factoryOrder.create({
      data: { factoryId: factory.id, status: 'placed', items: { create: { materialTypeId: material.id, quantityKg: 10, unitPrice: 1 } } },
    });
    expect((await run()).raised).toBe(1);
    const notes = await noticesAbout(material.name);
    expect(notes).toHaveLength(await adminCount());
    expect(notes[0].title).toBe('Material nearly out of stock');

    expect((await run()).raised).toBe(0);
    await prisma.factoryOrder.update({ where: { id: order.id }, data: { status: 'dispatched' } });
    expect((await run()).resolved).toBe(1);
  });

  it('a shipment collected more than 24 hours ago and not weighed alerts, then stops once weighed', async () => {
    const customer = await registerCustomer(app);
    const { pickup } = await bagToPickup(app, customer, { fillLevel: 0.9 });
    const shipmentId = pickup.body.shipment.id as number;
    await http().post(`/shipments/${shipmentId}/collect`).set(as(employee)).expect(200);

    expect((await run()).raised).toBe(0); // collected just now
    await prisma.$executeRaw`UPDATE shipments SET "updatedAt" = (now() AT TIME ZONE 'UTC') - interval '25 hours' WHERE id = ${shipmentId}`;
    expect((await run()).raised).toBe(1);
    const notes = await prisma.notification.findMany({ where: { user: { role: 'admin' }, shipmentId } });
    expect(notes).toHaveLength(await adminCount());
    expect(notes[0].title).toBe('Shipment not weighed');

    expect((await run()).raised).toBe(0);
    const material = await prisma.materialType.findFirstOrThrow({ where: { isActive: true } });
    await http().post(`/shipments/${shipmentId}/weigh`).set(as(employee)).send({ materialTypeId: material.id, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: 3, accepted: true }).expect(201);
    expect((await run()).resolved).toBe(1);
  });

  it('a route still open after its day alerts, a finished one or one for tomorrow does not', async () => {
    const vehicle = await prisma.vehicle.create({ data: { plate: `AL-${tag()}`, type: 'van', capacityKg: 500 } });
    const contact = uniqueContact();
    const created = await http().post('/drivers').set(as(admin)).send({ name: 'Alert Driver', ...contact, password: TEST_PASSWORD, licenseNo: 'LIC-99999' }).expect(201);
    const driverId = created.body.userId as number;
    const day = (offset: number) => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime() + offset * 86_400_000;

    await prisma.route.create({ data: { driverId, vehicleId: vehicle.id, routeDate: new Date(day(1)), status: 'planned' } });
    await prisma.route.create({ data: { driverId, vehicleId: vehicle.id, routeDate: new Date(day(-3)), status: 'done' } });
    expect((await run()).raised).toBe(0);

    const late = await prisma.route.create({ data: { driverId, vehicleId: vehicle.id, routeDate: new Date(day(-3)), status: 'in_progress' } });
    expect((await run()).raised).toBe(1);
    const notes = await noticesAbout(`Route #${late.id} `);
    expect(notes).toHaveLength(await adminCount());
    expect(notes[0].title).toBe('Route not finished');

    expect((await run()).raised).toBe(0);
    await prisma.route.update({ where: { id: late.id }, data: { status: 'done' } });
    expect((await run()).resolved).toBe(1);
  });

  it('an unpaid invoice past its due date alerts, a paid or not-yet-due one does not', async () => {
    const factory = await prisma.factory.create({ data: { name: 'Alert Invoice Factory' } });
    const pay = (n: string) => ({ factoryId: factory.id, status: 'delivered' as const, deliveredAt: new Date(), invoice: { create: { number: `ALERT-${n}-${tag()}`, total: 100, dueAt: new Date(Date.now() + 5 * 86_400_000) } } });
    const notDue = await prisma.factoryOrder.create({ data: pay('NOTDUE'), include: { invoice: true } });
    const overdue = await prisma.factoryOrder.create({ data: pay('LATE'), include: { invoice: true } });
    expect(notDue.invoice).toBeTruthy();
    expect((await run()).raised).toBe(0);

    await prisma.invoice.update({ where: { id: overdue.invoice!.id }, data: { dueAt: new Date(Date.now() - 86_400_000) } });
    expect((await run()).raised).toBe(1);
    const notes = await noticesAbout(overdue.invoice!.number);
    expect(notes).toHaveLength(await adminCount());
    expect(notes[0].title).toBe('Invoice overdue');

    expect((await run()).raised).toBe(0);
    await prisma.invoice.update({ where: { id: overdue.invoice!.id }, data: { status: 'paid', paidAt: new Date() } });
    expect((await run()).resolved).toBe(1);
  });

  it('only admins are notified', async () => {
    const staff = await prisma.notification.count({ where: { user: { role: { not: 'admin' } }, title: { in: ['Warehouse almost full', 'Material nearly out of stock', 'Shipment not weighed', 'Route not finished', 'Invoice overdue'] } } });
    expect(staff).toBe(0);
  });

  describe('settings the admin controls from the dashboard', () => {
    const put = (rule: string, body: object, token = admin) => http().put(`/admin/alert-settings/${rule}`).set(as(token)).send(body);
    afterEach(async () => {
      await prisma.alertSetting.deleteMany();
    });

    it('lists every rule with its default, and is for admins only', async () => {
      const res = await http().get('/admin/alert-settings').set(as(admin)).expect(200);
      expect(res.body.map((r: { rule: string }) => r.rule)).toEqual(['warehouse_capacity', 'low_stock', 'shipment_unweighed', 'route_unfinished', 'invoice_overdue']);
      expect(res.body[0]).toMatchObject({ rule: 'warehouse_capacity', enabled: true, threshold: 80, defaultThreshold: 80, isDefault: true, unit: '%' });
      expect(res.body[4]).toMatchObject({ rule: 'invoice_overdue', threshold: null, unit: null });
      await http().get('/admin/alert-settings').set(as(employee)).expect(403);
      await put('low_stock', { threshold: 5 }, employee).expect(403);
    });

    it('a new number takes effect on the next check, and null goes back to the default', async () => {
      const name = `Alert WH ${tag()}`;
      const wh = await prisma.warehouse.create({ data: { name, capacityKg: 1000 } });
      const material = await prisma.materialType.create({ data: { name: `Alert mat ${tag()}`, pointFactor: 1, pricePerKg: 1 } });
      await prisma.batch.create({ data: { warehouseId: wh.id, materialTypeId: material.id, weightKg: 600, grade: 'A' } });
      expect((await run()).raised).toBe(0); // 60% is under the default 80

      const changed = await put('warehouse_capacity', { threshold: 50 }).expect(200);
      expect(changed.body).toMatchObject({ threshold: 50, defaultThreshold: 80, isDefault: false });
      expect((await run()).raised).toBe(1);
      expect(await noticesAbout(name)).toHaveLength(await adminCount());

      const reset = await put('warehouse_capacity', { threshold: null }).expect(200);
      expect(reset.body).toMatchObject({ threshold: 80, isDefault: true });
      expect((await run()).resolved).toBe(1);
    });

    it('a rule that is switched off raises nothing, and its open alert is forgotten', async () => {
      const name = `Alert WH ${tag()}`;
      const wh = await prisma.warehouse.create({ data: { name, capacityKg: 1000 } });
      const material = await prisma.materialType.create({ data: { name: `Alert mat ${tag()}`, pointFactor: 1, pricePerKg: 1 } });
      await prisma.batch.create({ data: { warehouseId: wh.id, materialTypeId: material.id, weightKg: 950, grade: 'A' } });
      expect((await run()).raised).toBe(1);
      const told = (await noticesAbout(name)).length;

      // Earlier tests left full warehouses behind, so more than this one alert is forgotten.
      await put('warehouse_capacity', { enabled: false }).expect(200);
      const off = await run();
      expect(off.raised).toBe(0);
      expect(off.resolved).toBeGreaterThanOrEqual(1);
      expect((await run()).raised).toBe(0);
      expect(await noticesAbout(name)).toHaveLength(told);

      await put('warehouse_capacity', { enabled: true }).expect(200);
      expect((await run()).raised).toBeGreaterThanOrEqual(1);
      expect(await noticesAbout(name)).toHaveLength(told * 2);
    });

    it('refuses numbers out of range, unknown rules and empty bodies, and audits a change', async () => {
      await put('warehouse_capacity', { threshold: 0 }).expect(422);
      await put('warehouse_capacity', { threshold: 101 }).expect(422);
      await put('route_unfinished', { threshold: 20.5 }).expect(422);
      await put('invoice_overdue', { threshold: 3 }).expect(422);
      await put('made_up_rule', { enabled: false }).expect(404);
      await put('low_stock', {}).expect(422);
      const before = await prisma.auditLog.count({ where: { action: 'alert_setting_changed' } });
      await put('low_stock', { threshold: 250 }).expect(200);
      expect(await prisma.auditLog.count({ where: { action: 'alert_setting_changed' } })).toBe(before + 1);
    });
  });

  describe('GET /alerts/cron (for a scheduler that cannot hold a timer)', () => {
    const secret = 'cron-secret-for-tests-1234';
    let cronApp: INestApplication;

    beforeAll(async () => {
      cronApp = await createTestApp([], { CRON_SECRET: secret });
    });
    afterAll(async () => {
      await cronApp.close();
    });

    it('is switched off (404) when no CRON_SECRET is set', async () => {
      await http().get('/alerts/cron').set('Authorization', `Bearer ${secret}`).expect(404);
    });

    it('runs the check with the right secret and refuses anything else', async () => {
      const cron = () => request(cronApp.getHttpServer()).get('/alerts/cron');
      await cron().expect(401);
      await cron().set('Authorization', 'Bearer wrong-secret-wrong-secret').expect(401);
      await cron().set('Authorization', `Bearer ${secret}`).expect(200);
    });
  });
});
