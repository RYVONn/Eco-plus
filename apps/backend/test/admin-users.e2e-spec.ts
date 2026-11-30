import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TEST_PASSWORD, createTestApp, login, registerCustomer } from './helpers.js';

describe('Admin users and levels', () => {
  let app: INestApplication;
  let admin: string;
  let citizen: string;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@ecoplus.test');
    citizen = await login(app, 'citizen@ecoplus.test');
  });
  afterAll(() => app.close());

  it('is for admins only', async () => {
    await http().get('/admin/users').set(as(citizen)).expect(403);
    await http().get('/admin/levels').set(as(citizen)).expect(403);
  });

  it('creates an employee and an admin, audits it, and refuses a duplicate or a non-admin', async () => {
    const mk = (role: string) => ({ name: `New ${role}`, email: `new-${role}-${Date.now()}@ecoplus.test`, password: TEST_PASSWORD, role });
    const emp = mk('employee');
    const made = await http().post('/admin/users').set(as(admin)).send(emp).expect(201);
    expect(made.body).toMatchObject({ role: 'employee', isActive: true });
    expect(made.body).not.toHaveProperty('passwordHash');
    await login(app, emp.email);
    const adm = mk('admin');
    await http().post('/admin/users').set(as(admin)).send(adm).expect(201);
    await http().post('/admin/users').set(as(admin)).send(emp).expect(409);
    await http().post('/admin/users').set(as(admin)).send({ ...mk('citizen') }).expect(400);
    await http().post('/admin/users').set(as(citizen)).send(mk('employee')).expect(403);
    const audit = await http().get('/admin/audit').set(as(admin)).expect(200);
    expect(JSON.stringify(audit.body)).toContain('user_created');
  });

  it('searches users', async () => {
    const res = await http().get('/admin/users?q=ADMIN@ecoplus&role=admin').set(as(admin)).expect(200);
    expect(res.body.items.map((u: { email: string }) => u.email)).toContain('admin@ecoplus.test');
    expect(res.body.items[0]).not.toHaveProperty('passwordHash');
  });

  it('disables a user, revokes the session, writes an audit entry, and allows enabling again', async () => {
    const email = `disable-${Date.now()}@example.test`;
    const reg = await http().post('/auth/register').send({ name: 'Mona Test', email, password: TEST_PASSWORD, role: 'citizen' }).expect(201);
    const customer = { id: reg.body.user.id as number, token: reg.body.accessToken as string };
    const phoneOrEmail = email;

    await http().patch(`/admin/users/${customer.id}`).set(as(admin)).send({ isActive: false }).expect(200);
    await http().get('/notifications').set(as(customer.token)).expect(401);
    await http().post('/auth/login').send({ identifier: phoneOrEmail, password: TEST_PASSWORD }).expect(401);

    const audit = await http().get('/admin/audit').set(as(admin)).expect(200);
    const entry = audit.body.items.find((a: { action: string; targetUserId: number }) => a.action === 'user_updated' && a.targetUserId === customer.id);
    expect(entry.details.old.isActive).toBe(true);
    expect(entry.details.new.isActive).toBe(false);

    await http().patch(`/admin/users/${customer.id}`).set(as(admin)).send({ isActive: true }).expect(200);
    await http().post('/auth/login').send({ identifier: phoneOrEmail, password: TEST_PASSWORD }).expect(200);
  });

  it('refuses to touch your own account, a citizen role change, and an empty body', async () => {
    const customer = await registerCustomer(app);
    const self = await http().get('/admin/users?q=admin@ecoplus.test').set(as(admin)).expect(200);
    await http().patch(`/admin/users/${self.body.items[0].id}`).set(as(admin)).send({ isActive: false }).expect(409);
    await http().patch(`/admin/users/${customer.id}`).set(as(admin)).send({ role: 'admin' }).expect(422);
    await http().patch(`/admin/users/${customer.id}`).set(as(admin)).send({}).expect(422);
  });

  it('validates level changes, applies a valid one, and audits it', async () => {
    const levels = await http().get('/admin/levels').set(as(admin)).expect(200);
    const silver = levels.body.find((l: { name: string }) => l.name === 'Silver');
    const bronze = levels.body.find((l: { name: string }) => l.name === 'Bronze');

    await http().patch(`/admin/levels/${silver.id}`).set(as(admin)).send({ multiplier: 0.5 }).expect(422);
    await http().patch(`/admin/levels/${silver.id}`).set(as(admin)).send({ minPoints: 0 }).expect(422);
    await http().patch(`/admin/levels/${bronze.id}`).set(as(admin)).send({ minPoints: 10 }).expect(422);

    const res = await http().patch(`/admin/levels/${silver.id}`).set(as(admin)).send({ multiplier: 1.15 }).expect(200);
    expect(Number(res.body.multiplier)).toBeCloseTo(1.15);

    const audit = await http().get('/admin/audit').set(as(admin)).expect(200);
    const entry = audit.body.items.find((a: { action: string; details: { levelId: number } }) => a.action === 'level_updated' && a.details.levelId === silver.id);
    expect(Number(entry.details.old.multiplier)).toBeCloseTo(1.1);
    expect(Number(entry.details.new.multiplier)).toBeCloseTo(1.15);

    await http().patch(`/admin/levels/${silver.id}`).set(as(admin)).send({ multiplier: 1.1 }).expect(200);
  });
});
