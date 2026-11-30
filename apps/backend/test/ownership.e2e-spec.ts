import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, registerCustomer } from './helpers.js';

describe('Ownership: nobody can act on another account\'s records (MOA-265)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  it("a user cannot mark another user's notification as read", async () => {
    const owner = await registerCustomer(app);
    const other = await registerCustomer(app);
    const note = await prisma.notification.create({ data: { userId: owner.id, title: 'Private', body: 'Only for the owner' } });

    await http().patch(`/notifications/${note.id}/read`).set(as(other.token)).expect(404);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: note.id } })).isRead).toBe(false);
    await http().patch(`/notifications/${note.id}/read`).set(as(owner.token)).expect(204);
  });

  it("a user cannot remove another user's push device token", async () => {
    const owner = await registerCustomer(app);
    const other = await registerCustomer(app);
    const token = `test-device-token-${Math.random().toString(36).slice(2)}-0123456789`;
    await http().post('/me/device-tokens').set(as(owner.token)).send({ token, platform: 'android' }).expect(204);

    await http().delete(`/me/device-tokens/${token}`).set(as(other.token)).expect(204);
    expect(await prisma.deviceToken.count({ where: { token, userId: owner.id } })).toBe(1);
    await http().delete(`/me/device-tokens/${token}`).set(as(owner.token)).expect(204);
    expect(await prisma.deviceToken.count({ where: { token } })).toBe(0);
  });
});
