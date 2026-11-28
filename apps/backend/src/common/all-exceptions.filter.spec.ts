import { HttpException, Logger, NotFoundException, type ArgumentsHost } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { initSentry } from './sentry.js';

function host(requestId: string) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const req = { requestId, method: 'GET', originalUrl: '/x', route: { path: '/x' } };
  const argumentsHost = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
  return { argumentsHost, res };
}

describe('AllExceptionsFilter and Sentry', () => {
  const sent: ErrorEvent[] = [];
  beforeEach(() => {
    sent.length = 0;
    initSentry({ SENTRY_DSN: 'https://public@sentry.example.test/1' }, { beforeSend: (e) => (sent.push(e), null) });
  });
  afterEach(async () => {
    await Sentry.close();
  });

  it('reports a bug once, tagged with the request id, and still answers 500 without leaking the message', async () => {
    const { argumentsHost, res } = host('req-aaaaaaaa');
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    new AllExceptionsFilter().catch(new Error('secret internal detail'), argumentsHost);
    await Sentry.flush(2000);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('secret internal detail');
    expect(sent).toHaveLength(1);
    expect(sent[0].tags).toMatchObject({ request_id: 'req-aaaaaaaa' });
  });

  it('does not report normal client errors', async () => {
    const { argumentsHost, res } = host('req-bbbbbbbb');
    new AllExceptionsFilter().catch(new NotFoundException(), argumentsHost);
    new AllExceptionsFilter().catch(new HttpException('Service Unavailable', 503), argumentsHost);
    await Sentry.flush(2000);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(sent).toHaveLength(0);
  });
});
