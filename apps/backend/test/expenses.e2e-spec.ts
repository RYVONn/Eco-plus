import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, login, registerCustomer } from './helpers.js';

describe('Expenses and the finance summary', () => {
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

  it('records expenses for a day and shows them in the summary', async () => {
    const day = '2031-03-15';
    const citizen = await registerCustomer(app);
    await http()
      .post('/admin/expenses')
      .set(as(citizen.token))
      .send({ category: 'rent', amount: 100 })
      .expect(403);
    await http()
      .post('/admin/expenses')
      .set(as(admin))
      .send({ category: 'rent', amount: -5 })
      .expect(422);
    await http()
      .post('/admin/expenses')
      .set(as(admin))
      .send({
        category: 'rent',
        amount: 100,
        receiptUrl: 'https://x.test/a.jpg',
      })
      .expect(422);

    await http()
      .post('/admin/expenses')
      .set(as(admin))
      .send({
        category: 'electricity',
        amount: 250.5,
        spentOn: day,
        method: 'transfer',
        note: 'November bill',
      })
      .expect(201);
    await http()
      .post('/admin/expenses')
      .set(as(admin))
      .send({ category: 'fuel', amount: 100, spentOn: day })
      .expect(201);

    const list = await http()
      .get(`/admin/expenses?from=${day}&to=${day}`)
      .set(as(admin))
      .expect(200);
    expect(
      list.body.items.map((e: { category: string }) => e.category).sort(),
    ).toEqual(['electricity', 'fuel']);

    const fin = await http()
      .get(`/admin/finance?from=${day}&to=${day}`)
      .set(as(admin))
      .expect(200);
    expect(fin.body.costs.expenses).toBe(350.5);
    expect(fin.body.income).toBe(0);
    expect(fin.body.profit).toBe(-350.5);
    expect(fin.body.expensesByCategory[0]).toEqual({
      category: 'electricity',
      total: 250.5,
    });
  });
});
