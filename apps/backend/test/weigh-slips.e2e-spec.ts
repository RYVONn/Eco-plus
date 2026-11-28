import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TINY_PNG, createTestApp, login, registerCustomer } from './helpers.js';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');

describe('Signed weigh slips', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let employee: string;
  let driver: string;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await login(app, 'admin@ecoplus.test');
    employee = await login(app, 'employee@ecoplus.test');
    driver = await login(app, 'driver@ecoplus.test');
  });
  afterAll(async () => {
    await app.close();
  });

  async function pickedUpShipment() {
    const supplier = await registerCustomer(app, 'business');
    const material = await prisma.materialType.create({
      data: { name: `Slip test ${Math.random().toString(36).slice(2, 10)}`, pointFactor: 1, pricePerKg: 5 },
    });
    const contract = await http()
      .post('/supplier-contracts')
      .set(as(admin))
      .send({
        businessUserId: supplier.id,
        materialTypeId: material.id,
        tolerancePct: 2,
        expectedMonthlyKg: 5000,
        pickupSchedule: 'Weekly',
        paymentTermsDays: 30,
        startsAt: '2027-01-01T00:00:00Z',
      })
      .expect(201);
    const shipment = await http().post('/supplier-shipments').set(as(admin)).send({ contractId: contract.body.id, plannedDate: '2027-02-01T08:00:00Z' }).expect(201);
    await http().patch(`/supplier-shipments/${shipment.body.id}/status`).set(as(admin)).send({ status: 'picked_up' }).expect(200);
    return shipment.body.id as number;
  }

  const slip = (token: string, id: number, fields: Record<string, string>, file: { buf: Buffer; name: string } | null = { buf: PDF, name: 'slip.pdf' }) => {
    const req = http().post(`/supplier-shipments/${id}/slips`).set(as(token));
    for (const [k, v] of Object.entries(fields)) req.field(k, v);
    return file ? req.attach('file', file.buf, file.name) : req;
  };
  const pickupFields = { side: 'pickup', weightKg: '5000', signedByName: 'Mona Adel', signedByRole: 'supplier warehouse' };

  it('accepts a PDF pickup slip, moves the shipment on and serves the file back', async () => {
    const id = await pickedUpShipment();
    const res = await slip(admin, id, { ...pickupFields, slipNumber: 'W-1001', grossKg: '5400', tareKg: '400' }).expect(201);
    expect(res.body).toMatchObject({ side: 'pickup', slipNumber: 'W-1001', signedByName: 'Mona Adel' });
    expect(Number(res.body.weightKg)).toBe(5000);
    expect(res.body.fileUrl).toBe(`/supplier-shipments/${id}/slips/${res.body.id}/file`);

    const shipment = await http().get(`/supplier-shipments/${id}`).set(as(admin)).expect(200);
    expect(shipment.body.status).toBe('weighed_at_pickup');

    const file = await http().get(res.body.fileUrl).set(as(admin)).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);

    const list = await http().get(`/supplier-shipments/${id}/slips`).set(as(admin)).expect(200);
    expect(list.body.items).toHaveLength(1);
  });

  it('accepts a photo slip too', async () => {
    const id = await pickedUpShipment();
    await slip(admin, id, pickupFields, { buf: TINY_PNG, name: 'slip.png' }).expect(201);
  });

  it('a second slip for the same side is a 409 and leaves the first untouched', async () => {
    const id = await pickedUpShipment();
    await slip(admin, id, pickupFields).expect(201);
    await slip(admin, id, { ...pickupFields, weightKg: '4000' }).expect(409);
    const list = await http().get(`/supplier-shipments/${id}/slips`).set(as(admin)).expect(200);
    expect(Number(list.body.items[0].weightKg)).toBe(5000);
  });

  it('rejects other file types by their content, a missing file, and a file that is too big', async () => {
    const id = await pickedUpShipment();
    await slip(admin, id, pickupFields, { buf: Buffer.from('<html>not a slip</html>'), name: 'slip.pdf' }).expect(422);
    await slip(admin, id, pickupFields, { buf: Buffer.from('PK\x03\x04 zip'), name: 'slip.png' }).expect(422);
    await slip(admin, id, pickupFields, null).expect(422);
    const big = Buffer.concat([PDF, Buffer.alloc(6 * 1024 * 1024)]);
    await slip(admin, id, pickupFields, { buf: big, name: 'big.pdf' }).expect(413);
    const list = await http().get(`/supplier-shipments/${id}/slips`).set(as(admin)).expect(200);
    expect(list.body.items).toHaveLength(0);
  });

  it('checks the fields: weight above 0, gross minus tare equals the weight, names present', async () => {
    const id = await pickedUpShipment();
    await slip(admin, id, { ...pickupFields, weightKg: '0' }).expect(422);
    await slip(admin, id, { ...pickupFields, weightKg: 'abc' }).expect(422);
    await slip(admin, id, { ...pickupFields, weightKg: '-5' }).expect(422);
    await slip(admin, id, { ...pickupFields, grossKg: '5400', tareKg: '300' }).expect(422);
    await slip(admin, id, { ...pickupFields, signedByName: '' }).expect(422);
    await slip(admin, id, { ...pickupFields, side: 'middle' }).expect(422);
  });

  it('a factory slip needs a delivered shipment', async () => {
    const id = await pickedUpShipment();
    await slip(admin, id, { ...pickupFields, side: 'factory', weightKg: '4950' }).expect(409);
    await slip(admin, id, pickupFields).expect(201);
    await http().patch(`/supplier-shipments/${id}/status`).set(as(admin)).send({ status: 'delivered' }).expect(200);
    await slip(admin, id, pickupFields).expect(409);
    await slip(admin, id, { ...pickupFields, side: 'factory', weightKg: '4950', signedByRole: 'factory scale' }).expect(201);
    const shipment = await http().get(`/supplier-shipments/${id}`).set(as(admin)).expect(200);
    expect(shipment.body.status).toBe('weighed_at_factory');
  });

  it('a saved slip cannot be changed or deleted, even straight in the database', async () => {
    const id = await pickedUpShipment();
    const res = await slip(admin, id, pickupFields).expect(201);
    await expect(prisma.weighSlip.update({ where: { id: res.body.id }, data: { weightKg: 1 } })).rejects.toThrow(/append-only/);
    await expect(prisma.weighSlip.delete({ where: { id: res.body.id } })).rejects.toThrow(/append-only/);
  });

  it('only people who may see the shipment can upload or read its slips', async () => {
    const id = await pickedUpShipment();
    const customer = await registerCustomer(app, 'citizen');
    await slip(customer.token, id, pickupFields).expect(403);
    await slip(driver, id, pickupFields).expect(404);
    await slip(employee, id, pickupFields).expect(404);
    const res = await slip(admin, id, pickupFields).expect(201);
    await http().get(`/supplier-shipments/${id}/slips`).set(as(driver)).expect(404);
    await http().get(res.body.fileUrl).set(as(employee)).expect(404);
    await http().get(res.body.fileUrl).set(as(customer.token)).expect(403);
    await http().get(res.body.fileUrl).expect(401);
  });

  it('slip files are not reachable through the public photo route', async () => {
    const id = await pickedUpShipment();
    const res = await slip(admin, id, pickupFields).expect(201);
    const key = (await prisma.weighSlip.findUniqueOrThrow({ where: { id: res.body.id } })).fileUrl;
    await http().get(`/uploads/${key.replace('slips/', '')}`).set(as(admin)).expect(404);
    await http().get(`/uploads/${key}`).set(as(admin)).expect(404);
  });
});
