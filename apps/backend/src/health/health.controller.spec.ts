import { HttpException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

// The real service pulls in the generated Prisma client, which a unit test has no need for.
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));

function controllerWith(queryRaw: () => Promise<unknown>) {
  return new HealthController({ $queryRaw: queryRaw } as unknown as PrismaService);
}

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const res = await controllerWith(() => Promise.resolve([{ '?column?': 1 }])).check();
    expect(res).toMatchObject({ status: 'ok', db: 'up' });
  });

  it('answers 503 with db_unavailable when the database is down, and leaks no detail', async () => {
    const down = controllerWith(() => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:5432')));
    const err = await down.check().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    const http = err as HttpException;
    expect(http.getStatus()).toBe(503);
    expect(JSON.stringify(http.getResponse())).not.toContain('ECONNREFUSED');
    expect(http.getResponse()).toMatchObject({ code: 'db_unavailable' });
  });
});
