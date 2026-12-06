import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

describe('Tips for citizens and cafes', () => {
  let app: INestApplication;
  let admin: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  it('publishes a tip, pushes it as a notification and can hide it again', async () => {
    const citizen = await registerCustomer(app);
    await http()
      .post('/admin/tips')
      .set(as(citizen.token))
      .send({ title: 'Rinse bottles', body: 'Rinse before you hand over.' })
      .expect(403);
    await http()
      .post('/admin/tips')
      .set(as(admin))
      .send({ title: 'x', body: 'y' })
      .expect(422);

    const made = await http()
      .post('/admin/tips')
      .set(as(admin))
      .send({
        title: 'Rinse bottles',
        body: 'Rinse before you hand over.',
        audience: 'citizen',
        notify: true,
      })
      .expect(201);
    expect(made.body.notified).toBeGreaterThan(0);

    const mine = await http().get('/tips').set(as(citizen.token)).expect(200);
    expect(mine.body.some((t: { id: number }) => t.id === made.body.id)).toBe(
      true,
    );
    const inbox = await http()
      .get('/notifications')
      .set(as(citizen.token))
      .expect(200);
    expect(
      inbox.body.items.some(
        (n: { title: string }) => n.title === 'Rinse bottles',
      ),
    ).toBe(true);

    await http()
      .patch(`/admin/tips/${made.body.id}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    const after = await http().get('/tips').set(as(citizen.token)).expect(200);
    expect(after.body.some((t: { id: number }) => t.id === made.body.id)).toBe(
      false,
    );
    await http()
      .patch('/admin/tips/999999')
      .set(as(admin))
      .send({ isActive: true })
      .expect(404);
  });

  it('shows cafe-only tips to cafes and nobody else', async () => {
    const cafe = await registerCustomer(app, 'business');
    const shop = await registerCustomer(app, 'business');
    const citizen = await registerCustomer(app);
    await app
      .get(PrismaService)
      .businessProfile.update({
        where: { userId: shop.id },
        data: { businessType: 'supermarket' },
      });
    const made = await http()
      .post('/admin/tips')
      .set(as(admin))
      .send({
        title: 'Coffee grounds',
        body: 'Keep grounds apart from plastic.',
        audience: 'cafe',
        notify: true,
      })
      .expect(201);
    expect(made.body.notified).toBeGreaterThanOrEqual(1);
    const sees = async (token: string) =>
      (
        (await http().get('/tips').set(as(token)).expect(200)).body as {
          id: number;
        }[]
      ).some((t) => t.id === made.body.id);
    expect(await sees(cafe.token)).toBe(true);
    expect(await sees(shop.token)).toBe(false);
    expect(await sees(citizen.token)).toBe(false);
    const inbox = await http()
      .get('/notifications')
      .set(as(shop.token))
      .expect(200);
    expect(
      inbox.body.items.some(
        (n: { title: string }) => n.title === 'Coffee grounds',
      ),
    ).toBe(false);
  });
});
