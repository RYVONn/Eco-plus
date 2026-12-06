import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { type Customer, TINY_PNG, createTestApp, login, registerCustomer } from './helpers.js';

describe('AI scans, training consent and AI reports', () => {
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

  const photo = async (c: Customer) => (await http().post('/uploads/image').set(as(c.token)).attach('file', TINY_PNG, 'bag.png').expect(201)).body.url as string;
  const aiScan = (c: Customer, body: object) =>
    http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', source: 'ai', modelVersion: 'v1', ...body });

  describe('POST /scans', () => {
    it('keeps a manual scan working as before', async () => {
      const c = await registerCustomer(app);
      const res = await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', fillLevel: 0.7 }).expect(201);
      expect(res.body).toMatchObject({ source: 'manual', fillLevel: 0.7, aiFillLevel: null, userCorrected: false, correctedContentType: null });
    });

    it('saves a free note with the scan and refuses an over-long one', async () => {
      const c = await registerCustomer(app);
      const res = await http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', fillLevel: 0.6, notes: '  about 8 kg, two bottles are not empty ' }).expect(201);
      expect(res.body.notes).toBe('about 8 kg, two bottles are not empty');
      await http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', notes: 'x'.repeat(301) }).expect(422);
    });

    it('uses the AI fill level when the model is at least 0.8 sure', async () => {
      const c = await registerCustomer(app);
      const res = await aiScan(c, { aiFillLevel: 0.9, confidence: 0.8, contamination: 0.1, fillLevel: 0.2 }).expect(201);
      expect(res.body).toMatchObject({ source: 'ai', fillLevel: 0.9, aiFillLevel: 0.9, confidence: 0.8, contamination: 0.1, modelVersion: 'v1' });
    });

    it('falls back to the user fill level when the model is unsure, and to nothing when the user said nothing', async () => {
      const c = await registerCustomer(app);
      const withManual = await aiScan(c, { aiFillLevel: 0.9, confidence: 0.79, fillLevel: 0.5 }).expect(201);
      expect(withManual.body).toMatchObject({ fillLevel: 0.5, aiFillLevel: 0.9 });
      const alone = await aiScan(c, { aiFillLevel: 0.9, confidence: 0.3 }).expect(201);
      expect(alone.body.fillLevel).toBeNull();
      expect(alone.body.aiFillLevel).toBe(0.9);
      await http().post('/pickup-requests').set(as(c.token)).send({ scanId: alone.body.id }).expect(422);
    });

    it('records the user correction only when it differs', async () => {
      const c = await registerCustomer(app);
      const fixed = await aiScan(c, { aiFillLevel: 0.9, confidence: 0.9, correctedContentType: 'Glass' }).expect(201);
      expect(fixed.body).toMatchObject({ contentType: 'plastic', userCorrected: true, correctedContentType: 'glass' });
      const same = await aiScan(c, { aiFillLevel: 0.9, confidence: 0.9, correctedContentType: 'plastic' }).expect(201);
      expect(same.body).toMatchObject({ userCorrected: false, correctedContentType: null });
    });

    it('rejects AI fields on a manual scan, an AI scan without a model version, and out-of-range numbers', async () => {
      const c = await registerCustomer(app);
      await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', confidence: 0.9 }).expect(422);
      await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', source: 'ai', aiFillLevel: 0.5, confidence: 0.9 }).expect(422);
      await aiScan(c, { aiFillLevel: 1.5, confidence: 0.9 }).expect(422);
      await aiScan(c, { aiFillLevel: 0.5, confidence: -0.1 }).expect(422);
    });
  });

  describe('training consent', () => {
    it('is off by default, can be turned on and off, and is for citizens and businesses only', async () => {
      const c = await registerCustomer(app);
      const before = await prisma.user.findUniqueOrThrow({ where: { id: c.id } });
      expect(before).toMatchObject({ trainingConsent: false, trainingConsentAt: null });

      const on = await http().put('/me/training-consent').set(as(c.token)).send({ consent: true }).expect(200);
      expect(on.body.trainingConsent).toBe(true);
      expect(on.body.trainingConsentAt).toBeTruthy();

      const off = await http().put('/me/training-consent').set(as(c.token)).send({ consent: false }).expect(200);
      expect(off.body).toMatchObject({ trainingConsent: false, trainingConsentAt: null });

      await http().put('/me/training-consent').set(as(c.token)).send({ consent: 'yes' }).expect(422);
      await http().put('/me/training-consent').set(as(admin)).send({ consent: true }).expect(403);
    });

    it('the database refuses consent without a date', async () => {
      const c = await registerCustomer(app);
      await expect(prisma.user.update({ where: { id: c.id }, data: { trainingConsent: true } })).rejects.toThrow();
    });
  });

  describe('admin reports', () => {
    /** A bag sized by the AI, collected and weighed as the given material. */
    async function weighedAiBag(c: Customer, materialTypeId: number, aiFillLevel: number, kg: number) {
      const imageUrl = await photo(c);
      const scan = await aiScan(c, { imageUrl, aiFillLevel, confidence: 0.95, lat: 30.05, lng: 31.23 }).expect(201);
      const pickup = await http().post('/pickup-requests').set(as(c.token)).send({ scanId: scan.body.id }).expect(201);
      const shipmentId = pickup.body.shipment.id as number;
      await http().post(`/shipments/${shipmentId}/collect`).set(as(employee)).expect(200);
      await http().post(`/shipments/${shipmentId}/weigh`).set(as(employee)).send({ materialTypeId, scalePhotoUrl: '/uploads/00000000000000000000000000000000.jpg', actualWeightKg: kg, accepted: true }).expect(201);
      return scan.body as { id: number };
    }

    it('accuracy report compares the AI estimate with the scale, per material and week', async () => {
      const c = await registerCustomer(app);
      const material = await prisma.materialType.create({ data: { name: `AI test ${randomUUID().slice(0, 6)}`, pointFactor: 1, pricePerKg: 1 } });
      await weighedAiBag(c, material.id, 0.65, 4);
      await weighedAiBag(c, material.id, 0.8, 10);

      const res = await http().get('/admin/reports/ai-accuracy').set(as(admin)).expect(200);
      expect(res.body.bagCapacityKg).toBeGreaterThan(0);
      const row = res.body.byMaterial.find((m: { material: string }) => m.material === material.name);
      const cap = res.body.bagCapacityKg as number;
      expect(row.samples).toBe(2);
      expect(row.actualKg).toBe(14);
      expect(row.estimatedKg).toBeCloseTo(1.45 * cap, 3);
      expect(row.weeks).toHaveLength(1);
      expect(row.weeks[0].samples).toBe(2);
    });

    it('accuracy report is admin only and checks the range', async () => {
      await http().get('/admin/reports/ai-accuracy').set(as(employee)).expect(403);
      await http().get('/admin/reports/ai-accuracy?from=2026-12-02&to=2026-12-01').set(as(admin)).expect(422);
    });

    it('training export only holds scans of users who agreed, and writes an audit row', async () => {
      const agreed = await registerCustomer(app);
      const refused = await registerCustomer(app);
      await http().put('/me/training-consent').set(as(agreed.token)).send({ consent: true }).expect(200);
      const material = await prisma.materialType.create({ data: { name: `AI export ${randomUUID().slice(0, 6)}`, pointFactor: 1, pricePerKg: 1 } });

      const mine = await weighedAiBag(agreed, material.id, 0.6, 5);
      const theirs = await weighedAiBag(refused, material.id, 0.6, 5);
      const noPhoto = await aiScan(agreed, { aiFillLevel: 0.6, confidence: 0.95 }).expect(201);

      const before = await prisma.auditLog.count({ where: { action: 'training_data_exported' } });
      const res = await http().get('/admin/reports/training-data.csv').set(as(admin)).expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      const ids = res.text.split('\n').slice(1).filter(Boolean).map((line) => Number(line.split(',')[0]));
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(theirs.id);
      expect(ids).not.toContain(noPhoto.body.id);
      const line = res.text.split('\n').find((l) => l.startsWith(`${mine.id},`))!;
      expect(line).toContain(`,v1,ai,plastic,0.6,0.95,`);
      expect(line).toContain(`,${material.name},5.000`);
      expect(await prisma.auditLog.count({ where: { action: 'training_data_exported' } })).toBe(before + 1);
    });

    it('training export is admin only', async () => {
      await http().get('/admin/reports/training-data.csv').set(as(employee)).expect(403);
    });
  });
});

describe('GET /ai/config', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('tells the app there is no model yet, with the classes and the threshold', async () => {
    const c = await registerCustomer(app);
    const res = await request(app.getHttpServer()).get('/ai/config').set({ Authorization: `Bearer ${c.token}` }).expect(200);
    expect(res.body).toMatchObject({ enabled: false, modelVersion: null, fallback: 'manual' });
    expect(res.body.confidenceThreshold).toBeGreaterThan(0);
    expect(res.body.classes).toEqual(expect.arrayContaining(['plastic', 'paper', 'glass', 'mixed']));
  });

  it('needs a login', async () => {
    await request(app.getHttpServer()).get('/ai/config').expect(401);
  });
});
