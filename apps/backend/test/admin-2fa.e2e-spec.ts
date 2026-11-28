import type { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { stepAt, totpAt } from '../src/auth/totp.js';
import { TEST_PASSWORD, createTestApp } from './helpers.js';

describe('Admin two-factor sign-in', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const email = `admin2fa-${Date.now()}@ecoplus.test`;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  let step: number;
  const code = (secret: string, offset = 0) => totpAt(secret, step + offset);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await prisma.user.create({ data: { name: 'Admin Two', email, role: 'admin', passwordHash: await bcrypt.hash(TEST_PASSWORD, 4) } });
    // Only the clock is frozen, so a 30 second step cannot change in the middle of the test.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    step = stepAt(Date.now());
  });
  afterAll(async () => {
    vi.useRealTimers();
    await app.close();
  });

  it('turns on with a code from the app, asks for a code at login, and refuses a code twice', async () => {
    const first = await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD }).expect(200);
    const token = first.body.accessToken as string;

    const setup = await http().post('/auth/2fa/setup').set(as(token)).expect(200);
    expect(setup.body.otpauthUrl).toContain('otpauth://totp/');
    const secret = setup.body.secret as string;
    const stored = await prisma.user.findFirstOrThrow({ where: { email } });
    expect(stored.totpSecret).not.toContain(secret);
    expect(stored.totpEnabledAt).toBeNull();

    // Not on yet: the password alone still works.
    await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD }).expect(200);

    await http().post('/auth/2fa/enable').set(as(token)).send({ code: '000000' }).expect(401);
    await http().post('/auth/2fa/enable').set(as(token)).send({ code: code(secret, -1) }).expect(200);

    const noCode = await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD }).expect(401);
    expect(noCode.body.code).toBe('totp_required');
    await http().post('/auth/login').send({ identifier: email, password: 'wrong-password', totpCode: code(secret) }).expect(401);
    // The code that turned it on is spent.
    await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD, totpCode: code(secret, -1) }).expect(401);
    await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD, totpCode: code(secret) }).expect(200);
    await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD, totpCode: code(secret) }).expect(401);

    // Turning it off needs a fresh valid code.
    await http().post('/auth/2fa/disable').set(as(token)).send({ code: '000000' }).expect(401);
    await http().post('/auth/2fa/disable').set(as(token)).send({ code: code(secret, 1) }).expect(200);
    await http().post('/auth/login').send({ identifier: email, password: TEST_PASSWORD }).expect(200);

    const actions = await prisma.auditLog.findMany({ where: { targetUserId: stored.id }, select: { action: true }, orderBy: { id: 'asc' } });
    expect(actions.map((a) => a.action)).toEqual(['totp_enabled', 'totp_disabled']);
  });

  it('is for admins only', async () => {
    const reg = await http().post('/auth/register').send({ name: 'Sara', email: `s-${Date.now()}@example.test`, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
    await http().post('/auth/2fa/setup').set(as(reg.body.accessToken)).expect(403);
  });
});
