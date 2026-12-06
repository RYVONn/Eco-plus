import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  TEST_PASSWORD,
  createTestApp,
  login,
  uniqueContact,
} from './helpers.js';

describe('Factory payment proof on an invoice', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const photo = '/uploads/0123456789abcdef0123456789abcdef.jpg';

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  async function deliveredInvoice() {
    const warehouseId = (await prisma.warehouse.findFirstOrThrow()).id;
    const m = (
      await http()
        .post('/materials')
        .set(as(admin))
        .send({
          name: `Proof material ${Math.random().toString(36).slice(2, 10)}`,
          pointFactor: 1,
          pricePerKg: 10,
        })
        .expect(201)
    ).body.id as number;
    await prisma.batch.create({
      data: {
        warehouseId,
        materialTypeId: m,
        weightKg: 20,
        grade: 'A',
        status: 'in_stock',
      },
    });
    const f = await http()
      .post('/factories')
      .set(as(admin))
      .send({ name: 'Proof Co' })
      .expect(201);
    const contact = uniqueContact();
    await http()
      .post(`/factories/${f.body.id}/users`)
      .set(as(admin))
      .send({ name: 'Buyer', ...contact, password: TEST_PASSWORD })
      .expect(201);
    const token = await login(app, contact.email);
    const placed = await http()
      .post('/orders')
      .set(as(token))
      .send({ items: [{ materialTypeId: m, quantityKg: 5 }] })
      .expect(201);
    await http()
      .post(`/orders/${placed.body.id}/confirm`)
      .set(as(admin))
      .expect(200);
    await http()
      .post(`/orders/${placed.body.id}/dispatch`)
      .set(as(admin))
      .expect(200);
    const delivered = await http()
      .post(`/orders/${placed.body.id}/deliver`)
      .set(as(admin))
      .expect(200);
    return { token, invoiceId: delivered.body.invoice.id as number };
  }

  it('needs a receipt photo for transfer and wallet, not for cash; staff confirm', async () => {
    const { token, invoiceId } = await deliveredInvoice();
    await http()
      .post(`/invoices/${invoiceId}/proof`)
      .set(as(token))
      .send({ method: 'transfer' })
      .expect(422);
    await http()
      .post(`/invoices/${invoiceId}/proof`)
      .set(as(token))
      .send({ method: 'wallet', proofUrl: 'https://evil.test/x.jpg' })
      .expect(422);
    await http()
      .post(`/invoices/${invoiceId}/proof`)
      .set(as(admin))
      .send({ method: 'cash' })
      .expect(403);

    const sent = await http()
      .post(`/invoices/${invoiceId}/proof`)
      .set(as(token))
      .send({ method: 'transfer', proofUrl: photo })
      .expect(200);
    expect(sent.body.status).toBe('issued');
    expect(sent.body.paymentMethod).toBe('transfer');
    expect(sent.body.proofUrl).toBe(photo);

    await http().post(`/invoices/${invoiceId}/pay`).set(as(token)).expect(403);
    await http().post(`/invoices/${invoiceId}/pay`).set(as(admin)).expect(200);
    const seen = await http()
      .get(`/invoices/${invoiceId}`)
      .set(as(token))
      .expect(200);
    expect(seen.body.status).toBe('paid');
    await http()
      .post(`/invoices/${invoiceId}/proof`)
      .set(as(token))
      .send({ method: 'cash' })
      .expect(409);
  });
});
