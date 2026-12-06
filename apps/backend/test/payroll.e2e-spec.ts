import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  TEST_PASSWORD,
  createTestApp,
  login,
  registerCustomer,
} from './helpers.js';

describe('Payroll: pay terms, bonuses, deductions and payments', () => {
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

  it('works out what an employee is owed and what is left to pay', async () => {
    const email = `pay-${Date.now()}@ecoplus.test`;
    const made = await http()
      .post('/admin/users')
      .set(as(admin))
      .send({
        name: 'Pay Test',
        email,
        password: TEST_PASSWORD,
        role: 'employee',
      })
      .expect(201);
    const id = made.body.id as number;
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());

    const citizen = await registerCustomer(app);
    await http()
      .put(`/admin/pay/${id}`)
      .set(as(citizen.token))
      .send({ mode: 'monthly', monthlySalary: 100 })
      .expect(403);
    await http()
      .put(`/admin/pay/${id}`)
      .set(as(admin))
      .send({ mode: 'monthly' })
      .expect(422);
    await http()
      .put(`/admin/pay/${id}`)
      .set(as(admin))
      .send({ mode: 'monthly', monthlySalary: 5000 })
      .expect(200);

    await http()
      .post(`/admin/pay/${id}/adjustments`)
      .set(as(admin))
      .send({ kind: 'bonus', amount: 100, reason: 'Extra shift' })
      .expect(201);
    await http()
      .post(`/admin/pay/${id}/adjustments`)
      .set(as(admin))
      .send({ kind: 'deduction', amount: 40, reason: 'Late twice' })
      .expect(201);
    await http()
      .post(`/admin/pay/${id}/adjustments`)
      .set(as(admin))
      .send({ kind: 'bonus', amount: 5, reason: 'x' })
      .expect(422);

    await http()
      .post(`/admin/pay/${id}/payments`)
      .set(as(admin))
      .send({ amount: 1000, method: 'cash', from: day, to: day })
      .expect(201);

    const res = await http()
      .get(`/admin/payroll?from=${day}&to=${day}`)
      .set(as(admin))
      .expect(200);
    const row = res.body.rows.find((r: { userId: number }) => r.userId === id);
    expect(row).toMatchObject({
      mode: 'monthly',
      base: 5000,
      bonus: 100,
      deduction: 40,
      due: 5060,
      paid: 1000,
      remaining: 4060,
    });

    const token = await login(app, email);
    const mine = await http().get('/me/pay').set(as(token)).expect(200);
    expect(mine.body.thisMonth.due).toBeGreaterThanOrEqual(5060);
    expect(mine.body.payments).toHaveLength(1);
    await http().get('/me/pay').set(as(citizen.token)).expect(403);

    await http()
      .put(`/admin/pay/999999`)
      .set(as(admin))
      .send({ mode: 'monthly', monthlySalary: 1 })
      .expect(404);
  });
});
