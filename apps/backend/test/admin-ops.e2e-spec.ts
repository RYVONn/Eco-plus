import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, login } from './helpers.js';

describe('Admin test error', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('lets an admin raise one unexpected error and answers in the common error shape with a request id', async () => {
    const admin = await login(app, 'admin@ecoplus.test');
    const res = await http().post('/admin/ops/test-error').set('Authorization', `Bearer ${admin}`).expect(500);
    expect(res.body).toMatchObject({ code: 'internal_error' });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
    expect(JSON.stringify(res.body)).not.toContain('Sentry test error');
  });

  it('refuses everyone else', async () => {
    const citizen = await login(app, 'citizen@ecoplus.test');
    await http().post('/admin/ops/test-error').set('Authorization', `Bearer ${citizen}`).expect(403);
    await http().post('/admin/ops/test-error').expect(401);
  });
});
