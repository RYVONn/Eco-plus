import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, login } from './helpers.js';

describe('Admin overview for a day or a range', () => {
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

  it('defaults to today and returns every figure', async () => {
    const res = await http().get('/admin/overview').set(as(admin)).expect(200);
    expect(res.body.from).toBe(res.body.to);
    for (const key of [
      'shipments',
      'customers',
      'totalKg',
      'driversWorked',
      'moneyIn',
      'moneyOut',
      'profit',
    ])
      expect(typeof res.body[key]).toBe('number');
    expect(Array.isArray(res.body.kgByMaterial)).toBe(true);
  });

  it('accepts a range and refuses a reversed or malformed one', async () => {
    const ok = await http()
      .get('/admin/overview?from=2026-01-01&to=2026-12-31')
      .set(as(admin))
      .expect(200);
    expect(ok.body.from).toBe('2026-01-01');
    await http()
      .get('/admin/overview?from=2026-12-31&to=2026-01-01')
      .set(as(admin))
      .expect(422);
    await http()
      .get('/admin/overview?from=yesterday')
      .set(as(admin))
      .expect(422);
  });

  it('lists live drivers and the pickups of today', async () => {
    const live = await http().get('/admin/live').set(as(admin)).expect(200);
    expect(Array.isArray(live.body.items)).toBe(true);
    const pickups = await http()
      .get('/admin/pickups')
      .set(as(admin))
      .expect(200);
    expect(pickups.body.from).toBe(pickups.body.to);
    expect(Array.isArray(pickups.body.items)).toBe(true);
  });
});
