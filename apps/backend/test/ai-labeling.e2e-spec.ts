import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { splitFor } from '../src/admin/dataset.js';
import { type Customer, TINY_PNG, createTestApp, login, registerCustomer } from './helpers.js';

describe('AI dataset labeling', () => {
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

  async function scanWithPhoto(c: Customer, body: object = {}) {
    const url = (await http().post('/uploads/image').set(as(c.token)).attach('file', TINY_PNG, 'bag.png').expect(201)).body.url as string;
    return (await http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', source: 'ai', modelVersion: 'v1', aiFillLevel: 0.5, confidence: 0.9, imageUrl: url, ...body }).expect(201)).body as { id: number };
  }
  const consent = (c: Customer) => http().put('/me/training-consent').set(as(c.token)).send({ consent: true }).expect(200);
  const label = { contentType: 'paper', fillLevel: 0.7, contamination: 0.1 };

  it('is admin only', async () => {
    await http().get('/admin/ai/labeling-queue').set(as(employee)).expect(403);
    await http().get('/admin/ai/dataset').set(as(employee)).expect(403);
    await http().put('/admin/ai/scans/1/label').set(as(employee)).send(label).expect(403);
  });

  it('only offers photos of users who agreed, and hides the AI guess by default', async () => {
    const agreed = await registerCustomer(app);
    const refused = await registerCustomer(app);
    await consent(agreed);
    const mine = await scanWithPhoto(agreed);
    const theirs = await scanWithPhoto(refused);

    const queue = await http().get('/admin/ai/labeling-queue?limit=100').set(as(admin)).expect(200);
    const ids = queue.body.map((s: { id: number }) => s.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
    const item = queue.body.find((s: { id: number }) => s.id === mine.id);
    expect(item.photoUrl).toMatch(/^\/uploads\//);
    expect(item.guess).toBeUndefined();

    const open = await http().get('/admin/ai/labeling-queue?limit=100&blind=false').set(as(admin)).expect(200);
    expect(open.body.find((s: { id: number }) => s.id === mine.id).guess).toMatchObject({ source: 'ai', contentType: 'plastic', aiFillLevel: 0.5 });
  });

  it('saves a label, fixes the split on the first label and keeps it when relabelled', async () => {
    const c = await registerCustomer(app);
    await consent(c);
    const scan = await scanWithPhoto(c);

    const first = await http().put(`/admin/ai/scans/${scan.id}/label`).set(as(admin)).send(label).expect(200);
    expect(first.body).toMatchObject({ scanId: scan.id, contentType: 'paper', fillLevel: 0.7, contamination: 0.1, split: splitFor(scan.id) });

    const again = await http().put(`/admin/ai/scans/${scan.id}/label`).set(as(admin)).send({ ...label, contentType: 'glass' }).expect(200);
    expect(again.body).toMatchObject({ contentType: 'glass', split: first.body.split });

    const row = await prisma.bagScan.findUniqueOrThrow({ where: { id: scan.id } });
    expect(row.labelContentType).toBe('glass');
    expect(row.datasetSplit).toBe(first.body.split);
    expect(await prisma.auditLog.count({ where: { action: 'scan_labeled', details: { path: ['scanId'], equals: scan.id } } })).toBe(2);

    const labeled = await http().get('/admin/ai/labeling-queue?status=labeled&limit=100').set(as(admin)).expect(200);
    expect(labeled.body.find((s: { id: number }) => s.id === scan.id).label).toMatchObject({ contentType: 'glass', split: first.body.split });
    const unlabeled = await http().get('/admin/ai/labeling-queue?limit=100').set(as(admin)).expect(200);
    expect(unlabeled.body.map((s: { id: number }) => s.id)).not.toContain(scan.id);
  });

  it('refuses a bad label, a missing photo and a photo whose owner did not agree', async () => {
    const c = await registerCustomer(app);
    await consent(c);
    const ok = await scanWithPhoto(c);
    const noConsent = await scanWithPhoto(await registerCustomer(app));

    await http().put(`/admin/ai/scans/${ok.id}/label`).set(as(admin)).send({ ...label, contentType: 'banana' }).expect(422);
    await http().put(`/admin/ai/scans/${ok.id}/label`).set(as(admin)).send({ ...label, fillLevel: 1.5 }).expect(422);
    await http().put(`/admin/ai/scans/${ok.id}/label`).set(as(admin)).send({ contentType: 'paper' }).expect(422);
    await http().put(`/admin/ai/scans/${noConsent.id}/label`).set(as(admin)).send(label).expect(404);
    await http().put('/admin/ai/scans/999999999/label').set(as(admin)).send(label).expect(404);
  });

  it('reports the dataset size and how often the AI matched the label', async () => {
    const before = (await http().get('/admin/ai/dataset').set(as(admin)).expect(200)).body;
    const c = await registerCustomer(app);
    await consent(c);
    const hit = await scanWithPhoto(c, { contentType: 'plastic' });
    const miss = await scanWithPhoto(c, { contentType: 'plastic' });
    await http().put(`/admin/ai/scans/${hit.id}/label`).set(as(admin)).send({ ...label, contentType: 'plastic' }).expect(200);
    await http().put(`/admin/ai/scans/${miss.id}/label`).set(as(admin)).send({ ...label, contentType: 'paper' }).expect(200);

    const after = (await http().get('/admin/ai/dataset').set(as(admin)).expect(200)).body;
    expect(after.labeled).toBe(before.labeled + 2);
    expect(after.photos).toBe(before.photos + 2);
    expect(after.aiAgreement.samples).toBe(before.aiAgreement.samples + 2);
    expect(after.aiAgreement.matches).toBe(before.aiAgreement.matches + 1);
    expect(after.perClass).toHaveLength(7);
    expect(after.targets.perClass).toBeGreaterThan(0);
  });

  it('puts the label and split in the training CSV', async () => {
    const c = await registerCustomer(app);
    await consent(c);
    const scan = await scanWithPhoto(c);
    await http().put(`/admin/ai/scans/${scan.id}/label`).set(as(admin)).send(label).expect(200);

    const res = await http().get('/admin/reports/training-data.csv').set(as(admin)).expect(200);
    const [header, ...lines] = res.text.trim().split('\n');
    expect(header).toContain('label_content_type,label_fill_level,label_contamination,dataset_split');
    const line = lines.find((l) => l.startsWith(`${scan.id},`));
    expect(line?.endsWith(`,paper,0.7,0.1,${splitFor(scan.id)}`)).toBe(true);
  });
});
