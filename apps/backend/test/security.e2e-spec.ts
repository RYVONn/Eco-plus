import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, createTestApp, login, registerCustomer, uniqueContact } from './helpers.js';

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('JWT secret rotation', () => {
  const OLD = 'old-secret-0123456789-0123456789-0123456789';
  let rotating: INestApplication;
  let plain: INestApplication;

  beforeAll(async () => {
    rotating = await createTestApp([], { JWT_ACCESS_SECRET_PREVIOUS: OLD });
    plain = await createTestApp();
  });
  afterAll(async () => {
    await rotating.close();
    await plain.close();
  });

  it('accepts a token signed with the previous secret while rotating, and refuses any other secret', async () => {
    const customer = await registerCustomer(rotating);
    const sign = (secret: string) => new JwtService({ secret }).signAsync({ sub: customer.id, role: 'citizen' }, { expiresIn: '5m' });
    const http = () => request(rotating.getHttpServer());
    await http().get('/me').set(bearer(customer.token)).expect(200);
    await http().get('/me').set(bearer(await sign(OLD))).expect(200);
    await http().get('/me').set(bearer(await sign('another-secret-0123456789-0123456789-0123'))).expect(401);
  });

  it('refuses the old secret once no previous secret is configured', async () => {
    const customer = await registerCustomer(plain);
    const token = await new JwtService({ secret: OLD }).signAsync({ sub: customer.id, role: 'citizen' }, { expiresIn: '5m' });
    await request(plain.getHttpServer()).get('/me').set(bearer(token)).expect(401);
  });
});

describe('Daily budget for codes', () => {
  it('refuses new codes once the day is full and works again when it is not', async () => {
    const app = await createTestApp();
    const prisma = app.get(PrismaService);
    const contact = uniqueContact();
    await request(app.getHttpServer()).post('/auth/register').send({ name: 'Budget User', ...contact, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
    const expiresAt = new Date(Date.now() + 60_000);
    await prisma.otpCode.createMany({
      data: Array.from({ length: 200 }, (_, i) => ({ phone: `reset:filler-${i}`, codeHash: 'x', expiresAt })),
    });
    try {
      const full = await request(app.getHttpServer()).post('/auth/password/forgot').send({ identifier: contact.email }).expect(503);
      expect(full.body.code).toBe('otp_daily_limit');
    } finally {
      await prisma.otpCode.deleteMany({ where: { phone: { startsWith: 'reset:filler-' } } });
    }
    await request(app.getHttpServer()).post('/auth/password/forgot').send({ identifier: contact.email }).expect(200);
    await app.close();
  });
});

describe('A failing mail webhook', () => {
  let gateway: Server;
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    gateway = createServer((_req, res) => {
      res.statusCode = 500;
      res.end('down');
    });
    await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
    const { port } = gateway.address() as AddressInfo;
    app = await createTestApp([], { OTP_DEV_CODE: '', SMS_WEBHOOK_URL: `http://127.0.0.1:${port}/mail` });
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
    gateway.close();
  });

  const failures = async () => {
    const res = await http().get('/admin/alerts').set(bearer(admin)).expect(200);
    return (res.body.items.find((i: { type: string }) => i.type === 'code_failures')?.count ?? 0) as number;
  };

  it('answers 502, does not use up the allowance, and shows up in the admin alerts', async () => {
    const contact = uniqueContact();
    const reg = await http().post('/auth/register').send({ name: 'Mail Down', ...contact, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
    const key = `reset:${reg.body.user.id}`;
    const before = await failures();

    const first = await http().post('/auth/password/forgot').send({ identifier: contact.email }).expect(502);
    expect(first.body.code).toBe('mail_failed');
    // A code that was never sent does not start the resend wait.
    await http().post('/auth/password/forgot').send({ identifier: contact.email }).expect(502);

    expect(await prisma.otpCode.count({ where: { phone: key, failedAt: { not: null } } })).toBe(2);
    expect(await failures()).toBe(before + 2);
    // A code that never reached the inbox cannot reset the password.
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: '123456', newPassword: 'Brand9New!' }).expect(400);
  });
});
