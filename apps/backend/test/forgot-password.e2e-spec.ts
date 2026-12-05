import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TEST_PASSWORD, createTestApp, uniqueContact } from './helpers.js';

const DEV_CODE = '123456';
const NEW_PASSWORD = 'Brand9New!';

async function register(app: INestApplication, contact: { email: string; phone: string }) {
  const res = await request(app.getHttpServer()).post('/auth/register').send({ name: 'Forgetful User', ...contact, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
  return { id: res.body.user.id as number, refreshToken: res.body.refreshToken as string };
}

describe('Forgot password', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  it('sets a new password with the code, signs out every device and writes an audit row', async () => {
    const contact = uniqueContact();
    const user = await register(app, contact);

    await http().post('/auth/password/forgot').send({ identifier: contact.email }).expect(200);
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: DEV_CODE, newPassword: NEW_PASSWORD }).expect(200);

    await http().post('/auth/login').send({ identifier: contact.email, password: TEST_PASSWORD }).expect(401);
    await http().post('/auth/login').send({ identifier: contact.email, password: NEW_PASSWORD }).expect(200);
    await http().post('/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
    expect(await prisma.auditLog.count({ where: { action: 'password_reset', targetUserId: user.id } })).toBe(1);

    // A code works once.
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: DEV_CODE, newPassword: 'Another9Pass!' }).expect(400);
  });

  it('answers the same for an unknown account and sends nothing', async () => {
    const known = uniqueContact();
    await register(app, known);
    const a = await http().post('/auth/password/forgot').send({ identifier: known.email }).expect(200);
    const missing = `nobody-${Date.now()}@example.test`;
    const b = await http().post('/auth/password/forgot').send({ identifier: missing }).expect(200);
    expect(b.body).toEqual(a.body);
    expect(await prisma.otpCode.count({ where: { phone: `reset:${missing}` } })).toBe(0);
    await http().post('/auth/password/reset').send({ identifier: missing, code: DEV_CODE, newPassword: NEW_PASSWORD }).expect(400);
  });

  it('refuses a wrong code and a weak password, then accepts the right code', async () => {
    const contact = uniqueContact();
    await register(app, contact);
    await http().post('/auth/password/forgot').send({ identifier: contact.email }).expect(200);
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: '000000', newPassword: NEW_PASSWORD }).expect(400);
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: DEV_CODE, newPassword: 'short' }).expect(422);
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: DEV_CODE, newPassword: NEW_PASSWORD }).expect(200);
  });

  it('works by email only: a phone number is refused and there is no phone sign-in', async () => {
    const contact = uniqueContact();
    await register(app, contact);
    await http().post('/auth/password/forgot').send({ identifier: contact.phone }).expect(422);
    await http().post('/auth/password/reset').send({ identifier: contact.phone, code: DEV_CODE, newPassword: NEW_PASSWORD }).expect(422);
    await http().post('/auth/otp/request').send({ phone: contact.phone }).expect(404);
    await http().post('/auth/otp/verify').send({ phone: contact.phone, code: DEV_CODE }).expect(404);
  });

  it('needs an email to sign up', async () => {
    const { phone } = uniqueContact();
    await http().post('/auth/register').send({ name: 'No Email', phone, password: TEST_PASSWORD, role: 'citizen' }).expect(422);
  });

  it('does not reset a disabled account', async () => {
    const contact = uniqueContact();
    const user = await register(app, contact);
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await http().post('/auth/password/forgot').send({ identifier: contact.email }).expect(200);
    await http().post('/auth/password/reset').send({ identifier: contact.email, code: DEV_CODE, newPassword: NEW_PASSWORD }).expect(400);
  });
});

describe('Forgot password delivery through the webhook (n8n)', () => {
  let gateway: Server;
  let app: INestApplication;
  const received: { authorization?: string; body: { channel: string; to: string; text: string; subject?: string } }[] = [];

  beforeAll(async () => {
    gateway = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        received.push({ authorization: req.headers.authorization, body: JSON.parse(raw) });
        res.statusCode = 200;
        res.end('ok');
      });
    });
    await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
    const { port } = gateway.address() as AddressInfo;
    app = await createTestApp([], { OTP_DEV_CODE: '', SMS_WEBHOOK_URL: `http://127.0.0.1:${port}/ecoplus-otp`, SMS_WEBHOOK_TOKEN: 'n8n-secret' });
  });
  afterAll(async () => {
    await app.close();
    gateway.close();
  });

  it('posts channel, recipient and the code, and the code from the message resets the password', async () => {
    const contact = uniqueContact();
    const user = await register(app, contact);
    const resets = () => received.filter((r) => r.body.to.toLowerCase() === contact.email && r.body.subject === 'EcoPlus password reset code');
    await request(app.getHttpServer()).post('/auth/password/forgot').send({ identifier: contact.email }).expect(200);

    expect(resets()).toHaveLength(1);
    expect(resets()[0]!.authorization).toBe('Bearer n8n-secret');
    expect(resets()[0]!.body).toMatchObject({ channel: 'email', to: contact.email, subject: 'EcoPlus password reset code' });
    const code = /([0-9]{6})/.exec(resets()[0]!.body.text)![1]!;
    await request(app.getHttpServer()).post('/auth/password/reset').send({ identifier: contact.email, code, newPassword: NEW_PASSWORD }).expect(200);

    // One code per account, so a second request within the resend window is refused; clear it to simulate the wait.
    await app.get(PrismaService).otpCode.deleteMany({ where: { phone: `reset:${user.id}` } });
    await request(app.getHttpServer()).post('/auth/password/forgot').send({ identifier: contact.email.toUpperCase() }).expect(200);
    expect(resets()).toHaveLength(2);
  });

  it('emails the address when an account is made with it', async () => {
    const contact = uniqueContact();
    await register(app, contact);
    const welcome = received.filter((r) => r.body.to === contact.email && r.body.subject === 'Welcome to EcoPlus');
    expect(welcome).toHaveLength(1);
    expect(welcome[0]!.body.channel).toBe('email');
  });
});
