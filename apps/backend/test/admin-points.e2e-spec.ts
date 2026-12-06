import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, login, registerCustomer } from './helpers.js';

describe('Admin adds or takes points with a reason', () => {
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

  it('writes a correction row with the note, never goes below zero, and is audited', async () => {
    const citizen = await registerCustomer(app);
    const id = citizen.id;
    await http()
      .post(`/admin/users/${id}/points`)
      .set(as(citizen.token))
      .send({ points: 10, reason: 'gift' })
      .expect(403);
    await http()
      .post(`/admin/users/${id}/points`)
      .set(as(admin))
      .send({ points: 0, reason: 'nothing' })
      .expect(422);
    await http()
      .post(`/admin/users/${id}/points`)
      .set(as(admin))
      .send({ points: 5 })
      .expect(422);

    const added = await http()
      .post(`/admin/users/${id}/points`)
      .set(as(admin))
      .send({ points: 40, reason: 'Campaign bonus' })
      .expect(200);
    expect(added.body.points).toBe(40);
    await http()
      .post(`/admin/users/${id}/points`)
      .set(as(admin))
      .send({ points: -100, reason: 'Too much' })
      .expect(422);
    const taken = await http()
      .post(`/admin/users/${id}/points`)
      .set(as(admin))
      .send({ points: -15, reason: 'Wrong scan' })
      .expect(200);
    expect(taken.body.points).toBe(25);

    const rows = await prisma.pointsLedger.findMany({
      where: { userId: id },
      orderBy: { id: 'asc' },
    });
    expect(rows.map((r) => [r.points, r.reason, r.note])).toEqual([
      [40, 'correction', 'Campaign bonus'],
      [-15, 'correction', 'Wrong scan'],
    ]);
    expect(
      await prisma.auditLog.count({
        where: { targetUserId: id, action: 'points_adjusted' },
      }),
    ).toBe(2);
  });
});
