import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TINY_PNG, createTestApp, login, registerCustomer } from './helpers.js';

describe('A scan with several photos', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = async (token: string) => (await http().post('/uploads/image').set(as(token)).attach('file', TINY_PNG, 'bag.png').expect(201)).body.url as string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
  });
  afterAll(() => app.close());

  it('keeps the extra photos next to the main one and removes them all with the account', async () => {
    const c = await registerCustomer(app);
    const [main, a, b] = [await upload(c.token), await upload(c.token), await upload(c.token)];
    const scan = await http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', fillLevel: 0.8, imageUrl: main, extraImageUrls: [a, b] }).expect(201);
    expect(scan.body).toMatchObject({ imageUrl: main, extraImageUrls: [a, b] });
    await http().get(a).set(as(admin)).expect(200);

    await http().delete('/me').set(as(c.token)).expect(204);
    expect(await prisma.bagScan.findUniqueOrThrow({ where: { id: scan.body.id } })).toMatchObject({ imageUrl: null, extraImageUrls: [], extraContentTypes: [] });
    await http().get(a).set(as(admin)).expect(404);
    await http().get(b).set(as(admin)).expect(404);
  });

  it('keeps a material for each extra photo, and uses the main one when none is sent', async () => {
    const c = await registerCustomer(app);
    const [main, a, b] = [await upload(c.token), await upload(c.token), await upload(c.token)];
    const typed = await http().post('/scans').set(as(c.token)).send({ contentType: 'plastic', imageUrl: main, extraImageUrls: [a, b], extraContentTypes: ['glass', 'paper'] }).expect(201);
    expect(typed.body).toMatchObject({ contentType: 'plastic', extraImageUrls: [a, b], extraContentTypes: ['glass', 'paper'] });

    const untyped = await http().post('/scans').set(as(c.token)).send({ contentType: 'metal', imageUrl: main, extraImageUrls: [a, b] }).expect(201);
    expect(untyped.body.extraContentTypes).toEqual(['metal', 'metal']);

    await http().post('/scans').set(as(c.token)).send({ contentType: 'metal', imageUrl: main, extraImageUrls: [a, b], extraContentTypes: ['glass'] }).expect(422);
  });

  it('keeps a scan without extra photos working and refuses bad extras', async () => {
    const c = await registerCustomer(app);
    const main = await upload(c.token);
    const plain = await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', imageUrl: main }).expect(201);
    expect(plain.body.extraImageUrls).toEqual([]);

    await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', extraImageUrls: [main] }).expect(422);
    await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', imageUrl: main, extraImageUrls: ['https://evil.example/x.png'] }).expect(422);
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => upload(c.token)));
    await http().post('/scans').set(as(c.token)).send({ contentType: 'paper', imageUrl: main, extraImageUrls: five }).expect(422);
  });
});
